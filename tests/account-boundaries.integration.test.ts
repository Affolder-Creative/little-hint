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
vi.mock("../src/server/notifications", async (original) => ({
  ...(await original<typeof import("../src/server/notifications")>()),
  sendEmail: (...args: unknown[]) => mail(...args),
}));
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("browser account-bound writes", () => {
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
  it("identifies browser sessions without exposing authentication tokens", async () => {
    const first = (
      await app.inject({ url: "/api/v1/world", headers: { cookie } })
    ).json();
    const second = (
      await app.inject({
        url: "/api/v1/world",
        headers: { cookie: otherCookie },
      })
    ).json();
    expect(first.browserSessionId).toEqual(expect.any(String));
    expect(second.browserSessionId).not.toBe(first.browserSessionId);
    const { rows } = await storage.pool.query("SELECT token FROM session");
    for (const row of rows)
      expect(JSON.stringify(first)).not.toContain(row.token);
  });
  it("rejects writes and uploads from an old browser session for the same account", async () => {
    const oldWorld = (
      await app.inject({ url: "/api/v1/world", headers: { cookie } })
    ).json();
    const newWorld = (
      await app.inject({
        url: "/api/v1/world",
        headers: { cookie: otherCookie },
      })
    ).json();
    const headers = {
      origin,
      cookie: otherCookie,
      "x-little-hint-account": "email-member",
      "x-little-hint-session": oldWorld.browserSessionId,
      "idempotency-key": crypto.randomUUID(),
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/groups",
          headers,
          payload: { name: "Old session draft" },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/media",
          headers: { ...headers, "content-type": "application/octet-stream" },
          payload: Buffer.from("private photo"),
        })
      ).statusCode,
    ).toBe(409);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/preferences/archive-privacy",
      headers: {
        ...headers,
        "x-little-hint-session": newWorld.browserSessionId,
      },
      payload: { hideArchivedItems: true },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect((await storage.readState()).groups).toHaveLength(0);
  });
  it("rejects stale-tab writes and uploads before changing the new account", async () => {
    const headers = {
      origin,
      cookie,
      "x-little-hint-account": "occupied",
      "idempotency-key": crypto.randomUUID(),
    };
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/groups",
      headers,
      payload: { name: "Old account private draft" },
    });
    expect(response.statusCode, response.body).toBe(409);
    const upload = await app.inject({
      method: "POST",
      url: "/api/v1/media",
      headers: { ...headers, "content-type": "application/octet-stream" },
      payload: Buffer.from("old private image"),
    });
    expect(upload.statusCode, upload.body).toBe(409);
    const state = await storage.readState();
    expect(state.groups).toHaveLength(0);
    const allowed = await app.inject({
      method: "POST",
      url: "/api/v1/groups",
      headers: { ...headers, "x-little-hint-account": "email-member" },
      payload: { name: "Current account group" },
    });
    expect(allowed.statusCode, allowed.body).toBe(200);
  });
});
