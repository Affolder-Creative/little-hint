import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError, stamp } from "../src/server/domain-common";
import { accountFingerprint } from "../src/server/closed-accounts";
import { fixture } from "./privacy-fixture";
import { commandWithAudience as command } from "./discussion-command";
import type { GroupEvent, Item, Reservation } from "../src/shared/model";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("admin gift protection over HTTP", () => {
  let db: typeof import("../src/server/db");
  let app: FastifyInstance;
  let f: ReturnType<typeof fixture>;
  let reservationId: string;
  const post = (
    action: "review" | "override",
    body: unknown,
    actor = 2,
    key = stamp().id,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/admin/gift-protection/${action}`,
      headers: {
        "x-test-actor": String(actor),
        "idempotency-key": key,
      },
      payload: body as Record<string, unknown>,
    });
  const target = (operation: "archive" | "trash" | "purge" = "trash") => ({
    kind: "items",
    id: f.item.id,
    revision: f.item.revision,
    operation,
  });
  async function reviewed(operation: "archive" | "trash" | "purge" = "trash") {
    const body = target(operation);
    const response = await post("review", body);
    expect(response.statusCode).toBe(200);
    return {
      ...body,
      token: response.json().token,
      confirmation: "OVERRIDE",
      reason: "Buyer is unavailable to correct this purchase.",
    };
  }
  const audits = () =>
    db.pool.query(
      "SELECT action,reason FROM admin_account_audit WHERE target_hash=$1",
      [accountFingerprint(f.item.id)],
    );

  beforeAll(async () => {
    if (new URL(url!).pathname !== "/little_hint_test")
      throw new Error("Use isolated little_hint_test.");
    process.env.DATABASE_URL = url;
    process.env.BETTER_AUTH_SECRET ??=
      "purchase-protection-integration-test-secret";
    db = await import("../src/server/db");
    await db.migrate();
    app = Fastify();
    app.setErrorHandler((error, _req, reply) => {
      reply.code(error instanceof DomainError ? error.status : 400).send({
        message: error instanceof Error ? error.message : "Request failed",
      });
    });
    const { registerAdminGiftProtection } =
      await import("../src/server/admin-gift-protection");
    registerAdminGiftProtection(
      app,
      async (req) => f.actors[Number(req.headers["x-test-actor"] ?? 0)],
    );
  });
  beforeEach(async () => {
    f = fixture();
    f.state.people[0].admin = true;
    f.state.people[2].admin = true;
    f.state.people[3].admin = true;
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.actors[3].id);
    const created = command(f.state, f.actors[1], "reservations.create", {
      itemId: f.item.id,
      quantity: 2,
    }) as Reservation;
    reservationId = created.id;
    const r = f.state.reservations.find((r) => r.id === reservationId)!;
    command(f.state, f.actors[1], "reservations.update", {
      ...r,
      purchased: 1,
    });
    await db.transact((s) => Object.assign(s, f.state));
  });
  afterAll(async () => {
    await app?.close();
    await db?.pool.end();
  });

  it("requires app administration and existing content access", async () => {
    expect((await post("review", target(), 1)).statusCode).toBe(403);
    expect((await post("review", target(), 3)).statusCode).toBe(404);
    const body = await reviewed();
    expect((await post("override", body, 1)).statusCode).toBe(403);
    expect((await post("override", body, 3)).statusCode).toBe(404);
    expect((await audits()).rows).toHaveLength(0);
  });

  it("gives recipient admins the same response before and after purchases", async () => {
    const before = await post("review", target(), 0);
    expect(before.statusCode).toBe(403);
    await db.transact((s) => {
      s.reservations.find((r) => r.id === reservationId)!.purchased = 0;
    });
    const after = await post("review", target(), 0);
    expect(after.statusCode).toBe(before.statusCode);
    expect(after.body).toBe(before.body);
    expect(before.body).not.toContain(reservationId);
    expect((await audits()).rows).toHaveLength(0);
  });

  it("denies event review for recipients with wishes on retained lists", async () => {
    const [recipient, giver] = f.actors;
    const personId = f.state.people[0].id;
    const { id } = command(f.state, recipient, "group-events.create", {
      groupId: f.group.id,
      name: "Surprise event",
      participantIds: [personId, f.state.people[1].id],
      mode: "surprise",
    }) as GroupEvent;
    const event = f.state.groupEvents.find((e) => e.id === id)!;
    const list = f.state.lists.find(
      (l) => l.groupEventId === id && l.ownerIds.includes(personId),
    )!;
    const wish = command(f.state, recipient, "items.create", {
      listId: list.id,
      title: "Event wish",
    }) as Item;
    const plan = command(f.state, giver, "reservations.create", {
      itemId: wish.id,
      quantity: 1,
    }) as Reservation;
    command(f.state, recipient, "group-events.update", {
      ...event,
      participantIds: [f.state.people[1].id],
    });
    expect(list.archived).toBe(true);
    await db.transact((s) => Object.assign(s, f.state));
    const body = {
      kind: "group-events",
      id,
      revision: event.revision,
      operation: "trash",
    };
    const before = await post("review", body, 0);
    expect(before.statusCode).toBe(403);
    await db.transact((s) => {
      s.reservations.find((r) => r.id === plan.id)!.purchased = 1;
    });
    const after = await post("review", body, 0);
    expect(after.statusCode).toBe(403);
    expect(after.body).toBe(before.body);
  });

  it("denies surprise review and rechecks guardian access at override", async () => {
    await db.transact((s) => {
      const person = s.people.find((p) => p.id === f.state.people[0].id)!;
      delete person.userId;
      person.guardians = [f.actors[0].id];
    });
    const body = await reviewed();
    await db.transact((s) => {
      s.people
        .find((p) => p.id === f.state.people[0].id)!
        .guardians.push(f.actors[2].id);
    });
    const list = f.lists[0];
    const listTarget = {
      ...target(),
      kind: "lists",
      id: list.id,
      revision: list.revision,
    };
    expect((await post("review", listTarget)).statusCode).toBe(403);
    expect((await post("review", target())).statusCode).toBe(403);
    expect((await post("override", body)).statusCode).toBe(403);
    expect((await audits()).rows).toHaveLength(0);
  });

  it("keeps review and override valid after a buyer-only checklist change", async () => {
    const body = await reviewed();
    await db.transact((s) => {
      const r = s.reservations.find((r) => r.id === reservationId)!;
      command(s, f.actors[1], "buying.arrival", {
        id: r.id,
        revision: r.revision,
        source: "reservation",
        inHandQuantity: 1,
      });
    });
    expect((await reviewed()).token).toBe(body.token);
    expect((await post("override", body)).statusCode).toBe(200);
  });

  it("retains buying history and records exactly one audit for identical retries", async () => {
    const body = await reviewed();
    const key = stamp().id;
    const responses = await Promise.all([
      post("override", body, 2, key),
      post("override", body, 2, key),
    ]);
    expect(responses.map((r) => r.statusCode)).toEqual([200, 200]);
    const saved = await db.readState();
    expect(saved.items.find((i) => i.id === f.item.id)?.deletedAt).toBeTruthy();
    expect(
      saved.reservations.find((r) => r.id === reservationId),
    ).toMatchObject({ purchased: 1, sourceState: "removed" });
    expect((await audits()).rows).toEqual([
      { action: "gift-protection:items:trash", reason: body.reason },
    ]);
    expect(
      (
        await post(
          "override",
          { ...body, reason: "A different request" },
          2,
          key,
        )
      ).statusCode,
    ).toBe(409);
    expect((await audits()).rows).toHaveLength(1);
  });

  it("rejects purchase changes after review without changing the gift or writing an audit", async () => {
    const body = await reviewed();
    await db.transact((s) => {
      const r = s.reservations.find((r) => r.id === reservationId)!;
      command(s, f.actors[1], "reservations.update", { ...r, purchased: 2 });
    });
    const response = await post("override", body);
    expect(response.statusCode).toBe(409);
    expect(response.json().message).toMatch(/review/i);
    expect(
      (await db.readState()).items.find((i) => i.id === f.item.id)?.deletedAt,
    ).toBeUndefined();
    expect((await audits()).rows).toHaveLength(0);
  });

  it("requires a reason, confirmation, current authority, and Trash before purge", async () => {
    expect((await post("review", target("purge"))).statusCode).toBe(403);
    const body = await reviewed();
    expect(
      (await post("override", { ...body, reason: "   " })).statusCode,
    ).toBe(400);
    expect(
      (await post("override", { ...body, confirmation: "yes" })).statusCode,
    ).toBe(400);
    await db.transact((s) => {
      s.people.find((p) => p.userId === f.actors[2].id)!.admin = false;
    });
    expect((await post("override", body)).statusCode).toBe(403);
    expect((await audits()).rows).toHaveLength(0);
  });

  it("requires a separate purge review and retains purchased history after deletion", async () => {
    expect((await post("override", await reviewed())).statusCode).toBe(200);
    f.item = (await db.readState()).items.find((i) => i.id === f.item.id)!;
    const body = await reviewed("purge");
    expect((await post("override", body)).statusCode).toBe(200);
    const saved = await db.readState();
    expect(saved.items.some((i) => i.id === f.item.id)).toBe(false);
    expect(
      saved.reservations.find((r) => r.id === reservationId),
    ).toMatchObject({
      purchased: 1,
      sourceState: "removed",
    });
    expect((await audits()).rows.map((row) => row.action).sort()).toEqual([
      "gift-protection:items:purge",
      "gift-protection:items:trash",
    ]);
  });

  it("retains a completed purchase when the recipient removes its source", async () => {
    await db.transact((s) => {
      const r = s.reservations.find((r) => r.id === reservationId)!;
      command(s, f.actors[1], "reservations.update", { ...r, purchased: 0 });
    });
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const purchase = db.transact((s) => {
      const r = s.reservations.find((r) => r.id === reservationId)!;
      command(s, f.actors[1], "reservations.update", { ...r, purchased: 1 });
      markStarted();
    });
    // This scenario removes a completed purchase. Establish lock order explicitly;
    // a removal that wins first correctly requires the buyer to review its source.
    await Promise.race([started, purchase]);
    const results = await Promise.allSettled([
      purchase,
      db.transact((s) => {
        const item = s.items.find((i) => i.id === f.item.id)!;
        command(s, f.actors[0], "items.trash", {
          id: item.id,
          revision: item.revision,
        });
      }),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const saved = await db.readState();
    const item = saved.items.find((i) => i.id === f.item.id)!;
    const reservation = saved.reservations.find((r) => r.id === reservationId)!;
    expect(item.deletedAt).toBeTruthy();
    expect(reservation).toMatchObject({ purchased: 1, sourceState: "removed" });
  });
});
