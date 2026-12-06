import {
  beforeEach,
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
const mail = vi.hoisted(() => vi.fn());
const sessionInsert = vi.hoisted(() => ({
  pause: undefined as undefined | (() => Promise<void>),
}));
vi.mock("better-auth/adapters/drizzle", async (original) => {
  const actual =
    await original<typeof import("better-auth/adapters/drizzle")>();
  return {
    ...actual,
    drizzleAdapter: (...args: Parameters<typeof actual.drizzleAdapter>) => {
      const factory = actual.drizzleAdapter(...args);
      return (...options: Parameters<typeof factory>) => {
        const adapter = factory(...options);
        const create: typeof adapter.create = async (input) => {
          if (input.model === "session") await sessionInsert.pause?.();
          return adapter.create(input);
        };
        return { ...adapter, create };
      };
    },
  };
});
vi.mock("../src/server/notifications", async (original) => ({
  ...(await original<typeof import("../src/server/notifications")>()),
  sendEmail: (...args: unknown[]) => mail(...args),
}));
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("verified account email change", () => {
  let storage: typeof import("../src/server/db"),
    app: Awaited<ReturnType<(typeof import("../src/server/app"))["makeApp"]>>;
  const origin = "http://localhost:3198";
  const oldEmail = "email-member@example.test",
    nextEmail = "new-address@example.test";
  let cookie = "",
    otherCookie = "";
  const post = (path: string, body: unknown, auth = cookie) =>
    app.inject({
      method: "POST",
      url: `/api/auth/${path}`,
      headers: { origin, cookie: auth },
      payload: body as any,
    });
  const code = () => mail.mock.calls.at(-1)![1].code as string;
  async function signIn(email: string) {
    expect(
      (
        await post(
          "email-otp/send-verification-otp",
          { email, type: "sign-in" },
          "",
        )
      ).statusCode,
    ).toBe(200);
    const response = await post(
      "sign-in/email-otp",
      { email, otp: code() },
      "",
    );
    expect(response.statusCode, response.body).toBe(200);
    return ([response.headers["set-cookie"]].flat() as string[])
      .map((c) => c.split(";")[0])
      .join("; ");
  }
  beforeAll(async () => {
    if (new URL(url!).pathname !== "/little_hint_test")
      throw new Error("Use isolated little_hint_test.");
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv(
      "BETTER_AUTH_SECRET",
      "email-change-test-secret-at-least-32-characters",
    );
    storage = await import("../src/server/db");
    await storage.migrate();
    await storage.pool.query(
      'TRUNCATE app_record, session, account, verification, passkey, "user" CASCADE',
    );
    await storage.pool.query(
      'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true), ($4,$5,$6,true)',
      [
        "email-member",
        "Member",
        oldEmail,
        "occupied",
        "Other",
        "occupied@example.test",
      ],
    );
    await storage.transact((s) =>
      s.people.push({
        id: "email-person",
        revision: 1,
        createdAt: new Date().toISOString(),
        userId: "email-member",
        name: "Member",
        guardians: [],
      }),
    );
    app = await (await import("../src/server/app")).makeApp();
    cookie = await signIn(oldEmail);
    otherCookie = await signIn(oldEmail);
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + 61_000));
  });
  afterAll(async () => {
    vi.useRealTimers();
    await app?.close();
    await storage?.pool.end();
    vi.unstubAllEnvs();
  });
  it("uses verified account records to reject redundant invitations and revoke grants during removal", async () => {
    const { command, stamp } = await import("../src/server/domain");
    const occupiedEmail = "occupied@example.test";
    const { groupId, invitationId } = await storage.transact((s) => {
      const owner = { id: "email-member", email: oldEmail, name: "Member" };
      s.people.push({
        ...stamp(),
        name: "Other",
        userId: "occupied",
        guardians: [],
      });
      const groupId = (
        command(s, owner, "groups.create", { name: "Family" }) as { id: string }
      ).id;
      const invitationId = (
        command(s, owner, "groups.invite", {
          groupId,
          email: occupiedEmail,
        }) as { id: string }
      ).id;
      s.groups.find((g) => g.id === groupId)!.memberIds.push("occupied");
      return { groupId, invitationId };
    });
    const mutate = (
      path: string,
      payload: Record<string, string>,
      auth = cookie,
    ) =>
      app.inject({
        method: "POST",
        url: `/api/v1/${path}`,
        headers: { origin, cookie: auth, "idempotency-key": stamp().id },
        payload,
      });
    expect(
      (
        await mutate("groups/invite", {
          groupId,
          email: occupiedEmail.toUpperCase(),
        })
      ).statusCode,
    ).toBe(409);

    const removed = await mutate("groups/remove", {
      groupId,
      userId: "occupied",
    });
    expect(removed.statusCode, removed.body).toBe(200);
    const state = await storage.readState();
    expect(state.invitations.find((i) => i.id === invitationId)?.revoked).toBe(
      true,
    );
    expect(state.groups.find((g) => g.id === groupId)?.memberIds).not.toContain(
      "occupied",
    );

    const recipientCookie = await signIn(occupiedEmail);
    const stale = await mutate(
      "invitations/accept",
      { id: invitationId },
      recipientCookie,
    );
    expect(stale.statusCode, stale.body).toBe(404);

    const replacement = await mutate("groups/invite", {
      groupId,
      email: occupiedEmail,
    });
    expect(replacement.statusCode, replacement.body).toBe(200);
    const accepted = await mutate(
      "invitations/accept",
      { id: replacement.json().id },
      recipientCookie,
    );
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(
      (await storage.readState()).groups.find((g) => g.id === groupId)
        ?.memberIds,
    ).toContain("occupied");
  });
  it("requires authentication and current-address verification, without sending to an unverified target", async () => {
    expect(
      (
        await post(
          "email-otp/request-email-change",
          { newEmail: nextEmail },
          "",
        )
      ).statusCode,
    ).toBe(401);
    const sent = mail.mock.calls.length;
    expect(
      (await post("email-otp/request-email-change", { newEmail: nextEmail }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: nextEmail,
          otp: "000000",
        })
      ).statusCode,
    ).toBe(400);
    expect(mail).toHaveBeenCalledTimes(sent);
    expect(
      (await post("change-email", { newEmail: nextEmail })).statusCode,
    ).not.toBe(200);
  });
  it("requires a second single-use code, preserves identity, and revokes all devices", async () => {
    await post("email-otp/send-verification-otp", {
      email: oldEmail,
      type: "email-verification",
    });
    const currentCode = code();
    expect(mail.mock.calls.at(-1)![1].purpose).toBe("email-change");
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: nextEmail,
          otp: currentCode,
        })
      ).statusCode,
    ).toBe(200);
    const newCode = code();
    expect(mail.mock.calls.at(-1)![0]).toBe(nextEmail);
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: "third@example.test",
          otp: currentCode,
        })
      ).statusCode,
    ).toBe(400);
    const wrong = newCode === "000000" ? "000001" : "000000";
    expect(
      (
        await post("email-otp/change-email", {
          newEmail: nextEmail,
          otp: wrong,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await storage.pool.query('SELECT email FROM "user" WHERE id=$1', [
          "email-member",
        ])
      ).rows[0].email,
    ).toBe(oldEmail);
    const changed = await post("email-otp/change-email", {
      newEmail: nextEmail,
      otp: newCode,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(
      (
        await storage.pool.query(
          'SELECT id,email,email_verified FROM "user" WHERE id=$1',
          ["email-member"],
        )
      ).rows[0],
    ).toEqual({ id: "email-member", email: nextEmail, email_verified: true });
    expect(
      (await storage.readState()).people.find((p) => p.id === "email-person")
        ?.userId,
    ).toBe("email-member");
    for (const oldCookie of [cookie, otherCookie]) {
      for (const format of ["json", "csv"]) {
        const exported = await app.inject({
          method: "POST",
          url: "/api/v1/account/export",
          headers: { origin, cookie: oldCookie },
          payload: { format, table: "wishes" },
        });
        expect(exported.statusCode, exported.body).toBe(401);
        expect(exported.body).not.toContain(nextEmail);
      }
      expect(
        (
          await app.inject({
            url: "/api/v1/world",
            headers: { cookie: oldCookie },
          })
        ).statusCode,
      ).toBe(401);
    }
    cookie = await signIn(nextEmail);
    const exported = await app.inject({
      method: "POST",
      url: "/api/v1/account/export",
      headers: { origin, cookie },
      payload: { format: "json" },
    });
    expect(exported.statusCode, exported.body).toBe(200);
    expect(exported.headers["cache-control"]).toBe("no-store");
    expect(exported.json().account).toMatchObject({
      id: "email-member",
      email: nextEmail,
    });
    expect(exported.json().profiles).toContainEqual(
      expect.objectContaining({ id: "email-person" }),
    );
    expect(
      (await app.inject({ url: "/api/v1/world", headers: { cookie } }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await post("email-otp/change-email", {
          newEmail: nextEmail,
          otp: newCode,
        })
      ).statusCode,
    ).not.toBe(200);
  });
  it("does not send a change code to an occupied address or alter either account", async () => {
    await post("email-otp/send-verification-otp", {
      email: nextEmail,
      type: "email-verification",
    });
    const currentCode = code(),
      sent = mail.mock.calls.length;
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: "occupied@example.test",
          otp: currentCode,
        })
      ).statusCode,
    ).toBe(200);
    expect(mail).toHaveBeenCalledTimes(sent);
    expect(
      (
        await storage.pool.query('SELECT email FROM "user" WHERE id=$1', [
          "email-member",
        ])
      ).rows[0].email,
    ).toBe(nextEmail);
  });
  it("rejects expired verification and keeps invitation-only signup intact", async () => {
    await post("email-otp/send-verification-otp", {
      email: nextEmail,
      type: "email-verification",
    });
    const expired = code();
    vi.setSystemTime(new Date(Date.now() + 601_000));
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: "unused@example.test",
          otp: expired,
        })
      ).statusCode,
    ).toBe(400);
    const sent = mail.mock.calls.length;
    await post(
      "email-otp/send-verification-otp",
      { email: "uninvited@example.test", type: "sign-in" },
      "",
    );
    await post(
      "email-otp/send-verification-otp",
      { email: oldEmail, type: "sign-in" },
      "",
    );
    expect(mail).toHaveBeenCalledTimes(sent);
  });
  it("rejects an old-mailbox login inserted after email-change revocation", async () => {
    const finalEmail = "race-change@example.test";
    await post(
      "email-otp/send-verification-otp",
      { email: nextEmail, type: "sign-in" },
      "",
    );
    const loginCode = code();
    await post("email-otp/send-verification-otp", {
      email: nextEmail,
      type: "email-verification",
    });
    expect(
      (
        await post("email-otp/request-email-change", {
          newEmail: finalEmail,
          otp: code(),
        })
      ).statusCode,
    ).toBe(200);
    const changeCode = code();
    function deferred() {
      let resolve!: () => void;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    }
    const entered = deferred();
    const release = deferred();
    sessionInsert.pause = async () => {
      entered.resolve();
      await release.promise;
    };
    const login = post(
      "sign-in/email-otp",
      { email: nextEmail, otp: loginCode },
      "",
    ).then((r) => r);
    try {
      await entered.promise;
      const changed = await post("email-otp/change-email", {
        newEmail: finalEmail,
        otp: changeCode,
      });
      expect(changed.statusCode, changed.body).toBe(200);
    } finally {
      sessionInsert.pause = undefined;
      release.resolve();
    }
    const denied = await login;
    expect(denied.statusCode, denied.body).toBe(403);
    expect(denied.json()).not.toHaveProperty("token");
    expect(
      (
        await storage.pool.query("SELECT id FROM session WHERE user_id=$1", [
          "email-member",
        ])
      ).rowCount,
    ).toBe(0);
    const fresh = await signIn(finalEmail);
    expect(
      (await app.inject({ url: "/api/v1/world", headers: { cookie: fresh } }))
        .statusCode,
    ).toBe(200);
  });
});
