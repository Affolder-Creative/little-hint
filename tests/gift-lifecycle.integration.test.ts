import { commandWithAudience as command } from "./discussion-command";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify from "fastify";
import { fixture } from "./privacy-fixture";

import { sourceView } from "../src/server/gift-lifecycle";
import { contributionHistory } from "../src/server/buying-history";
import type { Contribution } from "../src/shared/model";
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("gift lifecycle transactions", () => {
  let db: typeof import("../src/server/db");
  const f = fixture(),
    s = f.state,
    [owner, buyer, donor] = f.actors;
  let contributionId: string;
  beforeAll(async () => {
    if (!/little_hint_test(?:\?|$)/.test(url!))
      throw new Error("Use the isolated little_hint_test database.");
    process.env.DATABASE_URL = url;
    db = await import("../src/server/db");
    await db.migrate();
    const created = command(s, buyer, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
    }) as { id: string };
    const r = s.reservations.find((r) => r.id === created.id)!;
    command(s, buyer, "reservations.update", { ...r, poolTargetCents: 4000 });
    const c = command(s, donor, "contributions.create", {
      reservationId: r.id,
      amountCents: 4000,
    }) as Contribution;
    contributionId = c.id;
    command(s, donor, "contributions.update", { ...c, status: "sent" });
    command(s, buyer, "contributions.update", { ...c, status: "received" });
    f.lists[0].archiveAfter = "2020-01-01";
    await db.transact((state) => Object.assign(state, s));
  });
  afterAll(async () => db?.pool.end());
  it("projects scheduled state and commits review despite an offline worker", async () => {
    const read = await db.readBuyingState(donor.id);
    expect(contributionHistory(read, donor, {}).rows[0].sourceState).toBe(
      "archived",
    );
    const r = read.reservations[0],
      view = sourceView(read, r, donor);
    await db.transact((state) =>
      command(state, donor, "reservations.review", {
        id: r.id,
        sourceVersion: view.sourceVersion,
      }),
    );
    expect(
      (await db.readBuyingState(donor.id)).reservations[0].sourceReviewedBy?.[
        donor.id
      ],
    ).toBe(view.sourceVersion);
  });
  it("serializes concurrent partial returns without over-returning", async () => {
    const attempts = await Promise.allSettled(
      [1, 2].map(() =>
        db.transact((state) => {
          const c = state.contributions.find((c) => c.id === contributionId)!;
          return command(state, buyer, "contributions.return", {
            id: c.id,
            revision: c.revision,
            amountCents: 3000,
            date: "2025-12-31",
          });
        }),
      ),
    );
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      (await db.readBuyingState(donor.id)).contributions[0].returns,
    ).toHaveLength(1);
  });
  it("accepts an offer once when two buyers reserve concurrently", async () => {
    const offer = await db.transact((state) => {
      state.lists.find((l) => l.id === f.item.listId)!.archiveAfter = undefined;
      return command(state, donor, "contribution-offers.create", {
        itemId: f.item.id,
        amountCents: 1500,
      }) as import("../src/shared/model").ContributionOffer;
    });
    const attempts = await Promise.allSettled(
      [buyer, f.actors[3]].map((actor) =>
        db.transact((state) =>
          command(state, actor, "reservations.create", {
            itemId: f.item.id,
            quantity: 1,
            poolTotalCents: 7500,
            poolOwnContributionCents: 0,
            acceptedOffers: [{ id: offer.id, revision: offer.revision }],
          }),
        ),
      ),
    );
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const saved = await db.readState();
    const accepted = saved.contributionOffers.find((o) => o.id === offer.id)!;
    expect(accepted.status).toBe("accepted");
    expect(
      saved.contributions.filter((c) => c.id === accepted.contributionId),
    ).toHaveLength(1);
    expect(
      saved.reservations.filter((r) => r.itemId === f.item.id),
    ).toHaveLength(2);
  });
  it("serves settlement details and omits live planning after sharing is revoked", async () => {
    const { registerCollections } = await import("../src/server/collections");
    const app = Fastify();
    registerCollections(app, async () => donor);
    try {
      await db.transact((state) => {
        state.lists.find((l) => l.id === f.item.listId)!.archiveAfter =
          undefined;
      });
      const url = `/api/v1/buying/contribution/${contributionId}`;
      const before = await app.inject({ method: "GET", url });
      expect(before.statusCode).toBe(200);
      expect(before.json().reservation).toMatchObject({
        quantity: 1,
        poolTargetCents: 4000,
        sourceState: "active",
      });
      await db.transact((state) => {
        const group = state.groups.find((g) => g.id === f.group.id)!;
        group.memberIds = group.memberIds.filter((id) => id !== donor.id);
      });
      const after = await app.inject({ method: "GET", url });
      expect(after.statusCode).toBe(200);
      expect(after.json().reservation).toEqual({
        id: before.json().reservation.id,
        titleSnapshot: f.item.title,
      });
      expect(after.json().contribution).toMatchObject({
        id: contributionId,
        status: "received",
        amountCents: 4000,
      });
      const history = contributionHistory(
        await db.readBuyingState(donor.id),
        donor,
        {},
      );
      const entry = history.rows.find(
        (row) => row.contribution.id === contributionId,
      );
      expect(entry).toBeDefined();
      expect(entry).not.toHaveProperty("sourceState");
      expect(entry).not.toHaveProperty("coverageConflict");
    } finally {
      await app.close();
    }
  });
});
