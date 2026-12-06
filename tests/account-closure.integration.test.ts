import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { stamp } from "../src/server/domain-common";
import type { Exchange } from "../src/shared/model";
import { sql } from "drizzle-orm";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const mail = vi.hoisted(() => vi.fn());
vi.mock("../src/server/notifications", async (original) => ({
  ...(await original<typeof import("../src/server/notifications")>()),
  sendEmail: (...args: unknown[]) => mail(...args),
}));
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("atomic account closure", () => {
  let storage: typeof import("../src/server/db"),
    app: Awaited<ReturnType<(typeof import("../src/server/app"))["makeApp"]>>;
  let cookie = "",
    otherCookie = "",
    clock = Date.now(),
    n = 0;
  let id: string, email: string, personId: string;
  const origin = "http://localhost:3197";
  const post = (
    path: string,
    body: unknown = {},
    auth = cookie,
    requestOrigin = origin,
  ) =>
    app.inject({
      method: "POST",
      url: path,
      headers: {
        origin: requestOrigin,
        cookie: auth,
        "idempotency-key": stamp().id,
      },
      payload: body as any,
    });
  async function signIn(address = email) {
    const sent = await post(
      "/api/auth/email-otp/send-verification-otp",
      { email: address, type: "sign-in" },
      "",
    );
    expect(sent.statusCode, sent.body).toBe(200);
    const response = await post(
      "/api/auth/sign-in/email-otp",
      { email: address, otp: mail.mock.calls.at(-1)![1].code },
      "",
    );
    expect(response.statusCode, response.body).toBe(200);
    return ([response.headers["set-cookie"]].flat() as string[])
      .map((c) => c.split(";")[0])
      .join("; ");
  }
  async function start() {
    const response = await post("/api/v1/account/closure/start");
    expect(response.statusCode, response.body).toBe(200);
    return {
      challenge: response.json().challenge as string,
      code: mail.mock.calls.at(-1)![1].text.match(/\b\d{6}\b/)[0] as string,
      confirmation: "DELETE",
    };
  }
  const exists = async () =>
    (await storage.pool.query('SELECT id FROM "user" WHERE id=$1', [id]))
      .rowCount;
  beforeAll(async () => {
    if (new URL(url!).pathname !== "/little_hint_test")
      throw new Error("Use isolated little_hint_test.");
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv(
      "BETTER_AUTH_SECRET",
      "closure-test-secret-with-at-least-32-characters",
    );
    storage = await import("../src/server/db");
    await storage.migrate();
    app = await (await import("../src/server/app")).makeApp();
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock += 3_601_000;
    vi.setSystemTime(clock);
    id = `closure-${++n}`;
    email = `closure-${n}@example.test`;
    personId = stamp().id;
    await storage.pool.query(
      'TRUNCATE app_record, session, account, verification, passkey, "user", closed_account CASCADE',
    );
    await storage.pool.query(
      'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true)',
      [id, "Closing Member", email],
    );
    await storage.transact((s) =>
      s.people.push({
        ...stamp(),
        id: personId,
        name: "Closing Member",
        userId: id,
        guardians: [],
      }),
    );
    cookie = await signIn();
    otherCookie = await signIn();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await app?.close();
    await storage?.pool.end();
    vi.unstubAllEnvs();
  });
  it("completes first-sign-in names once and synchronizes later profile edits", async () => {
    await storage.transact((s) => {
      s.people.find((p) => p.id === personId)!.nameSetupRequired = true;
    });
    expect(
      (await post("/api/v1/account/name", { firstName: " ", lastName: "Last" }))
        .statusCode,
    ).toBe(400);
    const saved = await post("/api/v1/account/name", {
      firstName: "  First ",
      lastName: " Last  ",
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const profile = (await storage.readState()).people.find(
      (p) => p.id === personId,
    )!;
    expect(profile.name).toBe("First Last");
    expect(profile.nameSetupRequired).toBe(false);
    expect(
      (
        await post("/api/v1/account/name", {
          firstName: "Again",
          lastName: "Last",
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await post("/api/v1/people/update", {
          id: personId,
          revision: profile.revision,
          name: "Updated Name",
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await storage.pool.query('SELECT name FROM "user" WHERE id=$1', [id]))
        .rows[0].name,
    ).toBe("Updated Name");
  });
  it("migrates ownership idempotently and refuses orphaned manager references", async () => {
    const childId = stamp().id;
    await storage.transact((s) =>
      s.people.push({
        ...stamp(),
        id: childId,
        name: "Legacy child",
        guardians: [id],
      }),
    );
    await storage.pool.query("DELETE FROM schema_migration WHERE version=8");
    await storage.migrate();
    await storage.migrate();
    expect(
      (await storage.readState()).people.find((p) => p.id === childId)
        ?.managedOwnerId,
    ).toBe(id);
    const orphanId = stamp().id;
    await storage.transact((s) =>
      s.people.push({
        ...stamp(),
        id: orphanId,
        name: "Orphan",
        guardians: ["missing-account"],
      }),
    );
    await storage.pool.query("DELETE FROM schema_migration WHERE version=8");
    await expect(storage.migrate()).rejects.toThrow(orphanId);
    await storage.pool.query("DELETE FROM app_record WHERE id=$1", [orphanId]);
    await storage.migrate();
  });
  it("rejects stale concurrent manager edits without partial profile writes", async () => {
    const created = await post("/api/v1/people", { name: "Child" });
    const child = created.json();
    const results = await Promise.all(
      ["First", "Second"].map((name) =>
        post("/api/v1/people/update", {
          id: child.id,
          revision: child.revision,
          name,
          managerUserIds: [id],
        }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const saved = (await storage.readState()).people.find(
      (p) => p.id === child.id,
    )!;
    expect(saved.managedOwnerId).toBe(id);
    expect(saved.guardians).toEqual([id]);
    expect((await post("/api/v1/account/closure/start")).statusCode).toBe(409);
  });
  it("enforces co-manager permissions through HTTP and transfers ownership on acceptance", async () => {
    const nextId = `co-manager-${n}`,
      nextEmail = `co-manager-${n}@example.test`;
    await storage.pool.query(
      'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true)',
      [nextId, "Co-manager", nextEmail],
    );
    await storage.transact((s) => {
      s.people.push({
        ...stamp(),
        userId: nextId,
        name: "Co-manager",
        guardians: [],
      });
      s.groups.push({
        ...stamp(),
        name: "Family",
        ownerId: id,
        memberIds: [id, nextId],
      });
    });
    const originalEmail = email;
    email = nextEmail;
    const nextCookie = await signIn();
    email = originalEmail;
    const child = (await post("/api/v1/people", { name: "Child" })).json();
    const added = await post("/api/v1/people/update", {
      id: child.id,
      revision: child.revision,
      name: child.name,
      managerUserIds: [id, nextId],
    });
    expect(added.statusCode, added.body).toBe(200);
    const details = await app.inject({
      url: `/api/v1/people/${child.id}/management`,
      headers: { cookie: nextCookie },
    });
    expect(details.statusCode).toBe(200);
    expect(details.json().candidates).toEqual([]);
    const denied = await post(
      "/api/v1/people/update",
      {
        id: child.id,
        revision: added.json().revision,
        name: "Unauthorized",
        managerUserIds: [nextId],
      },
      nextCookie,
    );
    expect(denied.statusCode).toBe(403);
    const renamed = await post(
      "/api/v1/people/update",
      { id: child.id, revision: added.json().revision, name: "Renamed" },
      nextCookie,
    );
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(
      (
        await post(
          "/api/v1/people/link",
          { id: child.id, email: "recipient@example.test" },
          nextCookie,
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await post("/api/v1/account/handoff", {
          kind: "guardian",
          personId: child.id,
          userId: nextId,
          keepPreviousOwner: true,
        })
      ).statusCode,
    ).toBe(200);
    const link = (await storage.readState()).links.find(
      (l) => l.kind === "guardian" && l.targetId === child.id,
    )!;
    expect(
      (
        await post(
          "/api/v1/account/handoff/respond",
          { id: link.id, accept: true },
          nextCookie,
        )
      ).statusCode,
    ).toBe(200);
    const saved = (await storage.readState()).people.find(
      (p) => p.id === child.id,
    )!;
    expect(saved.managedOwnerId).toBe(nextId);
    expect(saved.guardians).toEqual([id, nextId]);
  });
  it("backfills existing managed sharing while preserving explicit private profiles", async () => {
    const groupId = stamp().id,
      legacyId = stamp().id,
      privateId = stamp().id;
    await storage.transact((s) => {
      s.groups.push({
        ...stamp(),
        id: groupId,
        name: "Existing family",
        ownerId: id,
        memberIds: [id],
      });
      s.people.push(
        { ...stamp(), id: legacyId, name: "Legacy managed", guardians: [id] },
        {
          ...stamp(),
          id: privateId,
          name: "Private managed",
          guardians: [id],
          managedGroupIds: [],
        },
      );
    });
    await storage.pool.query("DELETE FROM schema_migration WHERE version=7");
    await storage.migrate();
    const people = (await storage.readState()).people;
    expect(people.find((p) => p.id === legacyId)?.managedGroupIds).toEqual([
      groupId,
    ]);
    expect(people.find((p) => p.id === privateId)?.managedGroupIds).toEqual([]);
    expect(people.find((p) => p.id === personId)?.nameSetupRequired).not.toBe(
      true,
    );
  });
  async function adminSession() {
    const adminId = `admin-${n}`;
    const adminEmail = `admin-${n}@example.test`;
    await storage.pool.query(
      'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true)',
      [adminId, "Administrator", adminEmail],
    );
    await storage.transact((s) =>
      s.people.push({
        ...stamp(),
        name: "Administrator",
        userId: adminId,
        guardians: [],
        admin: true,
      }),
    );
    const targetEmail = email;
    email = adminEmail;
    const auth = await signIn();
    email = targetEmail;
    return { auth, adminId };
  }
  async function review(auth: string) {
    return app.inject({
      method: "GET",
      url: `/api/v1/admin/accounts/${id}/deletion`,
      headers: { cookie: auth },
    });
  }
  it("keeps exchange responsibilities private unless the reviewing admin belongs to the family group", async () => {
    const { auth, adminId } = await adminSession();
    const group = {
      ...stamp(),
      name: "Family",
      ownerId: id,
      memberIds: [id],
    };
    const exchanges = ["Winter exchange", "Summer exchange"].map<Exchange>(
      (name) => ({
        ...stamp(),
        name,
        groupId: group.id,
        organizerId: id,
        participantIds: [personId],
        count: 1,
        excludeHousehold: false,
        exclusions: [],
        status: "draft",
        assignments: [],
      }),
    );
    await storage.transact((s) => {
      s.groups.push(group);
      s.exchanges.push(...exchanges);
    });

    const outside = await review(auth);
    expect(outside.statusCode, outside.body).toBe(200);
    const { blockers, token } = outside.json();
    expect(blockers).toEqual([
      {
        kind: "private-responsibilities",
        id: "private-responsibilities",
        title: "Resolve private responsibilities",
        detail:
          "Ask the account holder to resolve their remaining responsibilities before deletion.",
      },
    ]);
    const deletion = await post(
      `/api/v1/admin/accounts/${id}/delete`,
      { token, mode: "remove-content", confirmation: "DELETE" },
      auth,
    );
    expect(deletion.statusCode, deletion.body).toBe(409);
    expect(deletion.body).toContain("Resolve the listed responsibilities");
    expect(await exists()).toBe(1);

    await storage.transact((s) => {
      s.groups.find((g) => g.id === group.id)!.memberIds.push(adminId);
    });
    const inside = await review(auth);
    expect(inside.statusCode, inside.body).toBe(200);
    const visible = inside.json().blockers;
    expect(visible.map((b: { kind: string }) => b.kind)).not.toContain(
      "private-responsibilities",
    );
    for (const e of exchanges)
      expect(visible).toContainEqual(
        expect.objectContaining({
          kind: "exchange",
          id: e.id,
          title: `Resolve ${e.name}`,
          href: `/exchanges/${e.id}`,
        }),
      );
  });
  it("searches a large directory without listing everyone on arrival", async () => {
    const { auth } = await adminSession();
    await storage.transact((s) => {
      for (let n = 0; n < 120; n++)
        s.people.push({
          ...stamp(),
          name: `Searchable Person ${String(n).padStart(3, "0")}`,
          guardians: [id],
        });
    });
    const get = (search: string, page = 1) =>
      app.inject({
        method: "GET",
        url: `/api/v1/admin/profiles?${new URLSearchParams({ search, page: String(page) })}`,
        headers: { cookie: auth },
      });
    expect((await get(" ")).json()).toEqual({ rows: [], total: 0 });
    const first = (await get("Searchable")).json();
    const last = (await get("Searchable", 5)).json();
    expect(first.total).toBe(120);
    expect(first.rows).toHaveLength(24);
    expect(last.rows).toHaveLength(24);
    expect(last.rows[23].name).toBe("Searchable Person 119");
    expect((await get("Searchable Person 119")).json().total).toBe(1);
  });
  it("limits administrator profile edits and atomically synchronizes the account name", async () => {
    const { auth } = await adminSession();
    const profile = (await storage.readState()).people.find(
      (p) => p.id === personId,
    )!;
    const body = {
      id: personId,
      revision: profile.revision,
      name: "First Last",
    };
    expect((await post("/api/v1/admin/profiles/update", body)).statusCode).toBe(
      403,
    );
    const updated = await post("/api/v1/admin/profiles/update", body, auth);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      id: personId,
      name: "First Last",
      revision: profile.revision + 1,
    });
    expect(
      (await storage.pool.query('SELECT name FROM "user" WHERE id=$1', [id]))
        .rows[0].name,
    ).toBe("First Last");
    expect(
      (await storage.readState()).people.find((p) => p.id === personId)?.name,
    ).toBe("First Last");
    expect(
      (
        await post(
          "/api/v1/admin/profiles/update",
          { ...body, name: "Stale" },
          auth,
        )
      ).statusCode,
    ).toBe(409);
  });
  it.each(["keep-shared", "remove-content"])(
    "requires an exact confirmation and data choice, revokes sessions, and audits %s deletion",
    async (mode) => {
      const { auth, adminId } = await adminSession();
      expect((await review(cookie)).statusCode).toBe(403);
      const reviewed = await review(auth);
      expect(reviewed.statusCode, reviewed.body).toBe(200);
      const token = reviewed.json().token;
      const route = `/api/v1/admin/accounts/${id}/delete`;
      expect(
        (await post(route, { token, mode, confirmation: "delete" }, auth))
          .statusCode,
      ).toBe(400);
      expect(
        (await post(route, { token, confirmation: "DELETE" }, auth)).statusCode,
      ).toBe(400);
      expect(
        (await post(route, { token, mode, confirmation: "DELETE" }, cookie))
          .statusCode,
      ).toBe(403);
      expect(await exists()).toBe(1);
      const response = await post(
        route,
        { token, mode, confirmation: "DELETE" },
        auth,
      );
      expect(response.statusCode, response.body).toBe(200);
      expect(await exists()).toBe(0);
      expect(
        (
          await storage.pool.query("SELECT id FROM session WHERE user_id=$1", [
            id,
          ])
        ).rowCount,
      ).toBe(0);
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/api/v1/world",
            headers: { cookie: otherCookie },
          })
        ).statusCode,
      ).toBe(401);
      const audit = (
        await storage.pool.query(
          "SELECT actor_hash,target_hash,action FROM admin_account_audit ORDER BY id DESC LIMIT 1",
        )
      ).rows[0];
      expect(audit.action).toBe(`delete:${mode}`);
      expect(audit.actor_hash).not.toBe(adminId);
      expect(audit.target_hash).not.toBe(id);
    },
  );
  it("requires the managed profile owner to initiate a handoff before admin deletion", async () => {
    const { auth, adminId } = await adminSession();
    const child = stamp();
    const legacy = stamp();
    await storage.transact((s) => {
      s.groups.push({
        ...stamp(),
        name: "Family",
        ownerId: adminId,
        memberIds: [adminId, id],
      });
      s.people.push({
        ...child,
        name: "Private managed profile",
        guardians: [id],
        managedOwnerId: id,
        managedGroupIds: [],
      });
      s.links.push({
        ...legacy,
        kind: "guardian",
        targetId: child.id,
        requestedBy: id,
        userId: adminId,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        consumed: false,
      });
    });

    const route = `/api/v1/admin/accounts/${id}`;
    const reviewed = (await review(auth)).json();
    expect(reviewed.blockers).toEqual([
      expect.objectContaining({
        kind: "guardian",
        candidates: [],
        detail: expect.stringContaining("current profile owner"),
      }),
    ]);
    const denied = await post(
      `${route}/resolve`,
      {
        kind: "guardian",
        targetId: child.id,
        userId: adminId,
        confirmation: "RESOLVE",
      },
      auth,
    );
    expect(denied.statusCode, denied.body).toBe(403);

    const closure = async () =>
      (
        await app.inject({
          url: "/api/v1/account/closure",
          headers: { cookie: auth },
        })
      ).json();
    const respond = (id: string) =>
      post("/api/v1/account/handoff/respond", { id, accept: true }, auth);
    expect((await closure()).requests).toEqual([]);
    expect((await respond(legacy.id)).statusCode).toBe(404);
    const unchanged = await storage.readState();
    expect(unchanged.links.map((l) => l.id)).toEqual([legacy.id]);
    expect(unchanged.people.find((p) => p.id === child.id)).toMatchObject({
      managedOwnerId: id,
      guardians: [id],
    });
    const deletion = await post(
      `${route}/delete`,
      { token: reviewed.token, mode: "keep-shared", confirmation: "DELETE" },
      auth,
    );
    expect(deletion.statusCode, deletion.body).toBe(409);

    const requested = await post("/api/v1/account/handoff", {
      kind: "guardian",
      personId: child.id,
      userId: adminId,
    });
    expect(requested.statusCode, requested.body).toBe(200);
    const [request] = (await closure()).requests;
    expect(request).toMatchObject({ from: "Closing Member", incoming: true });
    const accepted = await respond(request.id);
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(
      (await storage.readState()).people.find((p) => p.id === child.id),
    ).toMatchObject({ managedOwnerId: adminId, guardians: [adminId] });
    expect((await review(auth)).json().blockers).toEqual([]);
  });
  it("rejects a stale administrator review and resolves only unpurchased commitments", async () => {
    const { auth } = await adminSession();
    const token = (await review(auth)).json().token;
    await storage.transact((s) =>
      s.reservations.push({
        ...stamp(),
        itemId: stamp().id,
        buyerId: id,
        quantity: 2,
        purchased: 1,
        former: false,
        titleSnapshot: "Gift plan",
      }),
    );
    const route = `/api/v1/admin/accounts/${id}`;
    expect(
      (
        await post(
          `${route}/delete`,
          { token, mode: "remove-content", confirmation: "DELETE" },
          auth,
        )
      ).statusCode,
    ).toBe(409);
    const blocked = (await review(auth)).json();
    expect(blocked.blockers.some((b: any) => b.kind === "commitments")).toBe(
      true,
    );
    expect(
      (
        await post(
          `${route}/delete`,
          {
            token: blocked.token,
            mode: "remove-content",
            confirmation: "DELETE",
          },
          auth,
        )
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await post(
          `${route}/resolve`,
          { kind: "commitments", confirmation: "RESOLVE" },
          auth,
        )
      ).statusCode,
    ).toBe(200);
    const reservation = (await storage.readState()).reservations[0];
    expect(reservation.quantity).toBe(1);
    expect(reservation.purchased).toBe(1);
    const fresh = (await review(auth)).json();
    expect(fresh.blockers).toEqual([]);
    expect(
      (
        await post(
          `${route}/delete`,
          {
            token: fresh.token,
            mode: "remove-content",
            confirmation: "DELETE",
          },
          auth,
        )
      ).statusCode,
    ).toBe(200);
  });
  it("requires authentication, same origin, and the exact destructive confirmation", async () => {
    expect(
      (await post("/api/v1/account/closure/start", {}, "")).statusCode,
    ).toBe(401);
    expect(
      (
        await post(
          "/api/v1/account/closure/start",
          {},
          cookie,
          "https://untrusted.example",
        )
      ).statusCode,
    ).toBe(403);
    const body = await start();
    expect(
      (
        await post("/api/v1/account/closure/confirm", {
          ...body,
          confirmation: "delete",
        })
      ).statusCode,
    ).toBe(400);
    expect(await exists()).toBe(1);
    const row = (
      await storage.pool.query("SELECT value FROM verification WHERE id=$1", [
        body.challenge,
      ])
    ).rows[0];
    expect(row.value).not.toContain(body.code);
  });
  it("persists wrong-code attempts and locks out after five failures", async () => {
    const body = await start();
    for (let attempt = 0; attempt < 5; attempt++)
      expect(
        (
          await post("/api/v1/account/closure/confirm", {
            ...body,
            code: body.code === "000000" ? "000001" : "000000",
          })
        ).statusCode,
      ).toBe(409);
    const blocked = await post("/api/v1/account/closure/confirm", body);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.body).toContain("no longer available");
    expect(await exists()).toBe(1);
  });
  it("binds a code to its device, rejects expiry, and replaces previous challenges", async () => {
    const body = await start();
    expect(
      (await post("/api/v1/account/closure/confirm", body, otherCookie))
        .statusCode,
    ).toBe(409);
    vi.setSystemTime(Date.now() + 601000);
    expect(
      (await post("/api/v1/account/closure/confirm", body)).statusCode,
    ).toBe(409);
    const next = await start();
    expect(next.challenge).not.toBe(body.challenge);
    expect(
      (await post("/api/v1/account/closure/confirm", body)).statusCode,
    ).toBe(409);
    expect(await exists()).toBe(1);
  });
  it("rechecks commitments introduced after the review/code was issued", async () => {
    const body = await start();
    await storage.transact((s) =>
      s.reservations.push({
        ...stamp(),
        itemId: stamp().id,
        buyerId: id,
        quantity: 1,
        purchased: 0,
        former: false,
        titleSnapshot: "New commitment",
      }),
    );
    const response = await post("/api/v1/account/closure/confirm", body);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain("responsibilities changed");
    expect(await exists()).toBe(1);
    expect((await storage.readState()).reservations[0].quantity).toBe(1);
  });
  it("rolls back private data, challenge consumption, and the write barrier when auth deletion fails", async () => {
    const body = await start();
    const before = await storage.readState();
    await storage.pool.query(
      "CREATE OR REPLACE FUNCTION reject_test_closure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END $$",
    );
    await storage.pool.query(
      'CREATE TRIGGER reject_test_closure BEFORE DELETE ON "user" FOR EACH ROW EXECUTE FUNCTION reject_test_closure()',
    );
    try {
      expect(
        (await post("/api/v1/account/closure/confirm", body)).statusCode,
      ).toBe(500);
      expect(await exists()).toBe(1);
      expect(await storage.readState()).toEqual(before);
      expect(
        (
          await storage.pool.query("SELECT id FROM verification WHERE id=$1", [
            body.challenge,
          ])
        ).rowCount,
      ).toBe(1);
      expect(
        (await storage.pool.query("SELECT * FROM closed_account")).rowCount,
      ).toBe(0);
    } finally {
      await storage.pool.query('DROP TRIGGER reject_test_closure ON "user"');
      await storage.pool.query("DROP FUNCTION reject_test_closure()");
    }
  });
  it("retains a nested recovered photo for its draft author after the uploader closes", async () => {
    const authorId = "draft-author";
    const outsiderId = "draft-outsider";
    const authorEmail = "draft-author@example.test";
    const outsiderEmail = "draft-outsider@example.test";
    await storage.pool.query(
      'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true), ($4,$5,$6,true)',
      [
        authorId,
        "Draft Author",
        authorEmail,
        outsiderId,
        "Outsider",
        outsiderEmail,
      ],
    );
    const media = {
      ...stamp(),
      createdAt: "2020-01-01T00:00:00Z",
      userId: id,
      file: "product.webp",
    };
    const url = `/api/v1/media/${media.id}`;
    const accessUrl = `/api/v1/media/access?ids=${media.id}`;
    const content = {
      title: "Recovered draft",
      description: "",
      url: "",
      image: "",
      priceCents: null,
      currency: "USD" as const,
      quantity: 1,
      tags: [],
    };
    await storage.transact((s) => {
      s.people.push(
        { ...stamp(), userId: authorId, name: "Draft Author", guardians: [] },
        { ...stamp(), userId: outsiderId, name: "Outsider", guardians: [] },
      );
      s.media.push(media);
      s.recoveredDrafts.push({
        ...content,
        ...stamp(),
        sourceId: stamp().id,
        userId: authorId,
        kind: "group",
        products: [{ ...content, title: "Product", images: [url] }],
      });
    });
    const authorHeaders = { cookie: await signIn(authorEmail) };
    // The fourth sign-in from the same test client needs a fresh OTP window.
    clock += 61_000;
    vi.setSystemTime(clock);
    const outsiderHeaders = { cookie: await signIn(outsiderEmail) };
    const directory = await mkdtemp(path.join(tmpdir(), "hint-closure-media-"));
    const previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = directory;
    try {
      const image = Buffer.from("stored product image");
      await writeFile(path.join(directory, media.file), image);
      const closed = await post(
        "/api/v1/account/closure/confirm",
        await start(),
      );
      expect(closed.statusCode, closed.body).toBe(200);
      const retained = (await storage.readState()).media.find(
        (m) => m.id === media.id,
      );
      expect(retained?.userId).toBeTruthy();
      expect(retained?.userId).not.toBe(id);
      expect(retained?.deletedAt).toBeUndefined();
      expect(retained?.purgeAfterAccountClosure).toBeUndefined();

      const { removeDeletedMedia } = await import("../src/server/media");
      await removeDeletedMedia();
      const access = await app.inject({
        url: accessUrl,
        headers: authorHeaders,
      });
      expect(access.statusCode).toBe(200);
      expect(access.json()).toEqual([media.id]);
      const photo = await app.inject({ url, headers: authorHeaders });
      expect(photo.statusCode, photo.body).toBe(200);
      expect(photo.rawPayload).toEqual(image);
      const outsiderAccess = await app.inject({
        url: accessUrl,
        headers: outsiderHeaders,
      });
      expect(outsiderAccess.statusCode).toBe(200);
      expect(outsiderAccess.json()).toEqual([]);
      expect(
        (await app.inject({ url, headers: outsiderHeaders })).statusCode,
      ).toBe(404);
    } finally {
      if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = previousUploadDir;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("commits closure once, cascades credentials, and rejects late writes and old devices", async () => {
    await storage.pool.query(
      "INSERT INTO passkey (id,public_key,user_id,credential_id,counter,device_type,backed_up) VALUES ($1,$2,$3,$4,0,$5,false)",
      [stamp().id, "synthetic", id, stamp().id, "singleDevice"],
    );
    await storage.pool.query(
      "INSERT INTO account (id,account_id,provider_id,user_id) VALUES ($1,$2,$3,$4)",
      [stamp().id, id, "test", id],
    );
    await storage.transact((s) => {
      s.imports.push({
        ...stamp(),
        userId: id,
        url: "https://private.example",
        status: "pending",
      });
      s.media.push({ ...stamp(), userId: id, file: "closure-test.webp" });
    });
    const body = await start();
    const results = await Promise.all([
      post("/api/v1/account/closure/confirm", body),
      post("/api/v1/account/closure/confirm", body),
    ]);
    expect(
      results.map((r) => r.statusCode).filter((s) => s === 200),
    ).toHaveLength(1);
    expect(await exists()).toBe(0);
    for (const table of ["session", "passkey", "account"])
      expect(
        (
          await storage.pool.query(`SELECT * FROM ${table} WHERE user_id=$1`, [
            id,
          ])
        ).rowCount,
      ).toBe(0);
    expect(
      (
        await storage.pool.query("SELECT id FROM verification WHERE id=$1", [
          body.challenge,
        ])
      ).rowCount,
    ).toBe(0);
    for (const auth of [cookie, otherCookie]) {
      for (const format of ["json", "csv"]) {
        const exported = await post(
          "/api/v1/account/export",
          { format, table: "wishes" },
          auth,
        );
        expect(exported.statusCode, exported.body).toBe(401);
        expect(exported.body).not.toContain(email);
      }
      expect(
        (await app.inject({ url: "/api/v1/world", headers: { cookie: auth } }))
          .statusCode,
      ).toBe(401);
    }
    const state = await storage.readState();
    expect(state.imports).toEqual([]);
    expect(state.media[0].deletedAt).toBeTruthy();
    expect(state.people[0].name).toBe("Former member");
    expect(JSON.stringify(state)).not.toContain(id);
    await expect(
      storage.transact((s) =>
        s.imports.push({
          ...stamp(),
          userId: id,
          url: "https://late.example",
          status: "pending",
        }),
      ),
    ).rejects.toThrow(/closed/);
    expect((await storage.readState()).imports).toEqual([]);
    // Transaction callbacks can use the same connection for domain/auth work.
    await expect(
      storage.transact(async (s, tx) => {
        s.people.push({ ...stamp(), name: "Rollback", guardians: [] });
        await tx.execute(sql`SELECT 1`);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect((await storage.readState()).people).toHaveLength(1);
  });
});
