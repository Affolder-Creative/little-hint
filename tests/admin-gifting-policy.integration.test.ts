import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError, stamp } from "../src/server/domain-common";
import { fixture } from "./privacy-fixture";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("atomic gifting policy override", () => {
  let db: typeof import("../src/server/db");
  let app: FastifyInstance;
  let f: ReturnType<typeof fixture>;
  const post = (action: string, body: unknown, key = stamp().id) =>
    app.inject({
      method: "POST",
      url: `/api/v1/admin/gifting-policy/${action}`,
      headers: { "idempotency-key": key },
      payload: body as object,
    });
  const target = () => ({
    kind: "lists",
    id: f.lists[0].id,
    mode: "transparent",
  });
  const reviewed = async () => {
    const response = await post("review", target());
    expect(response.statusCode).toBe(200);
    return {
      ...target(),
      token: response.json().token,
      reason: "Correct gifting setup",
      confirmation: "OVERRIDE",
      confirmRecipient: true,
    };
  };
  beforeAll(async () => {
    if (new URL(url!).pathname !== "/little_hint_test")
      throw new Error("Use isolated little_hint_test.");
    process.env.DATABASE_URL = url;
    process.env.BETTER_AUTH_SECRET ??= "gifting-policy-integration-test-secret";
    db = await import("../src/server/db");
    await db.migrate();
    app = Fastify();
    app.setErrorHandler((e, _req, reply) =>
      reply
        .code(e instanceof DomainError ? e.status : 400)
        .send({ error: e instanceof Error ? e.message : "Request failed" }),
    );
    const { registerAdminGiftingPolicy } =
      await import("../src/server/admin-gifting-policy");
    registerAdminGiftingPolicy(app, async () => f.actors[0]);
  });
  beforeEach(async () => {
    f = fixture();
    f.state.people[0].admin = true;
    await db.transact((s) => Object.assign(s, f.state));
  });
  afterAll(async () => {
    await app?.close();
    await db?.pool.end();
  });
  it("commits audit and generic notice exactly once, with access checked on retries", async () => {
    const body = await reviewed();
    const key = stamp().id;
    for (let i = 0; i < 2; i++)
      expect((await post("override", body, key)).statusCode).toBe(200);
    const state = await db.readState();
    expect(state.lists.find((l) => l.id === f.lists[0].id)).toMatchObject({
      mode: "transparent",
      modeLocked: false,
      policyRevision: 1,
      policyOverride: { oldMode: "surprise", newMode: "transparent" },
    });
    expect(
      (
        await db.pool.query(
          "SELECT * FROM gifting_policy_audit WHERE target_id=$1",
          [f.lists[0].id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(state.notificationBatches).toHaveLength(0);
    expect(
      (await post("override", { ...body, reason: "Different reason" }, key))
        .statusCode,
    ).toBe(409);
    await db.transact((s) => {
      s.people.find((p) => p.userId === f.actors[0].id)!.admin = false;
    });
    expect((await post("override", body, key)).statusCode).toBe(403);
  });
  it("rolls back the policy and notice when audit persistence fails", async () => {
    const body = await reviewed();
    await db.pool.query(
      "ALTER TABLE gifting_policy_audit ADD CONSTRAINT test_reject_override CHECK (reason <> 'Correct gifting setup') NOT VALID",
    );
    try {
      expect((await post("override", body)).statusCode).toBe(400);
      const list = (await db.readState()).lists.find(
        (l) => l.id === f.lists[0].id,
      )!;
      expect(list.mode).toBe("surprise");
      expect(list.policyOverride).toBeUndefined();
      expect(
        (
          await db.pool.query(
            "SELECT * FROM gifting_policy_audit WHERE target_id=$1",
            [list.id],
          )
        ).rows,
      ).toHaveLength(0);
    } finally {
      await db.pool.query(
        "ALTER TABLE gifting_policy_audit DROP CONSTRAINT test_reject_override",
      );
    }
  });
  it("preserves uncertain legacy locks through repeat migration", async () => {
    await db.transact((s) => {
      s.lists[0].modeLocked = true;
      s.reservations = [];
      s.purchaseReports = [];
    });
    await db.pool.query("DELETE FROM schema_migration WHERE version=26");
    await db.migrate();
    const once = await db.readState();
    await db.migrate();
    expect(await db.readState()).toEqual(once);
    expect(once.lists.some((l) => l.modeLocked)).toBe(true);
  });
});
