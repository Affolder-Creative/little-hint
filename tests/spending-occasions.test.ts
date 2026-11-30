import type { SpendingRecord } from "../src/shared/spending";
import { describe, expect, it } from "vitest";
import { commandWithAudience as command } from "./discussion-command";
import { giftView, stamp } from "../src/server/domain";
import {
  emptyState,
  type FriendEntry,
  type Item,
  type ImportJob,
} from "../src/shared/model";
import {
  spendingAssignmentPreview,
  spendingHistory,
} from "../src/server/spending";

function fixture(friend = false) {
  const s = emptyState();
  const actors = ["Kyle", "Buyer", "Kate"].map((name) => ({
    id: stamp().id,
    name,
    email: `${name}@example.test`,
  }));
  s.people = actors.map((a) => ({
    ...stamp(),
    name: a.name,
    userId: a.id,
    guardians: [],
  }));
  s.groups.push({
    ...stamp(),
    name: "Family",
    ownerId: actors[0].id,
    memberIds: actors.map((a) => a.id),
  });
  const run = (action: string, body: unknown) =>
    command(s, actors[0], action, body);
  for (const actor of actors)
    command(s, actor, "spending.settings", { enabled: true, summaries: true });
  const entry = friend
    ? (run("friends.create", { name: "Kate Carpenter" }) as FriendEntry)
    : undefined;
  const recipientIds = [entry?.personId ?? s.people[2].id];
  const occasion = run("spending.occasion", {
    name: "Christmas 2026",
    shared: false,
  }) as { id: string };
  const other = run("spending.occasion", {
    name: "Birthday",
    shared: false,
  }) as { id: string };
  const add = (spendingOccasionId?: string) => {
    const created = run("items.create", {
      title: "River otter socks",
      recipientIds,
      friendEntryId: entry?.id,
      quantity: 5,
      priceCents: 1600,
      visibility: entry ? "private" : "hidden",
      groupIds: entry ? [] : [s.groups[0].id],
      spendingOccasionId,
    }) as Item;
    return s.items.find((i) => i.id === created.id)!;
  };
  const reserve = (item: Item, quantity = 2) => {
    const result = run("reservations.create", {
      itemId: item.id,
      quantity,
    }) as { id: string };
    return s.reservations.find((r) => r.id === result.id)!;
  };
  const buy = (
    item: Item,
    reservationId: string,
    occasionId?: string | null,
  ) => {
    const plan = s.spendingRecords.find(
      (r) => r.reservationId === reservationId && r.kind === "plan",
    )!;
    const result = run("spending.purchase", {
      reservationId,
      planRevision: plan.revision,
      title: item.title,
      recipientIds,
      amountCents: 1707,
      date: "2026-11-30",
      occasionId,
    }) as { id: string };
    return s.spendingRecords.find((r) => r.id === result.id)!;
  };
  const edit = (r: SpendingRecord, occasionId?: string | null) =>
    run("spending.record", {
      id: r.id,
      revision: r.revision,
      amountCents: r.amountCents,
      date: r.date,
      planningYear: r.planningYear,
      splits: r.splits,
      occasionId,
    });
  return {
    s,
    actors,
    run,
    recipientIds,
    occasion,
    other,
    add,
    reserve,
    buy,
    edit,
  };
}

describe("personal occasion organization", () => {
  it.each([false, true])(
    "inherits a private default for connected=%s recipients without a wish list",
    (friend) => {
      const f = fixture(friend),
        idea = f.add(f.occasion.id),
        reservation = f.reserve(idea);
      const plan = f.s.spendingRecords.find(
        (r) => r.reservationId === reservation.id,
      )!;
      expect(plan.occasionId).toBe(f.occasion.id);
      const purchase = f.buy(idea, reservation.id);
      expect(purchase).toMatchObject({
        occasionId: f.occasion.id,
        listId: undefined,
      });
      expect(
        spendingHistory(f.s, f.actors[0], { occasion: f.occasion.id }).summary,
      ).toMatchObject({ spent: 1707, planned: 1600 });
      expect(giftView(f.s, f.actors[0], idea)).toHaveProperty(
        "spendingOccasionId",
        f.occasion.id,
      );
      if (!friend) {
        expect(giftView(f.s, f.actors[1], idea)).not.toHaveProperty(
          "spendingOccasionId",
        );
        const their = command(f.s, f.actors[1], "reservations.create", {
          itemId: idea.id,
          quantity: 1,
        }) as { id: string };
        expect(
          f.s.spendingRecords.find((r) => r.reservationId === their.id)
            ?.occasionId,
        ).toBeUndefined();
      }
    },
  );
  it("allows a purchase override and explicit clearing, while omission preserves the default", () => {
    const f = fixture(),
      idea = f.add(f.occasion.id),
      reservation = f.reserve(idea, 3);
    expect(f.buy(idea, reservation.id, f.other.id).occasionId).toBe(f.other.id);
    expect(f.buy(idea, reservation.id, null).occasionId).toBeUndefined();
    expect(f.buy(idea, reservation.id).occasionId).toBe(f.occasion.id);
  });
  it("updates and clears linked refunds with owner purchase edits", () => {
    const f = fixture(),
      idea = f.add(),
      reservation = f.reserve(idea),
      purchase = f.buy(idea, reservation.id);
    f.run("spending.refund", {
      id: purchase.id,
      revision: purchase.revision,
      amountCents: 100,
      date: "2026-11-30",
    });
    const refund = f.s.spendingRecords.find((r) => r.sourceId === purchase.id)!;
    f.edit(purchase, f.occasion.id);
    expect(refund.occasionId).toBe(f.occasion.id);
    expect(
      spendingHistory(f.s, f.actors[0], { occasion: f.occasion.id }).summary
        .spent,
    ).toBe(1607);
    f.edit(purchase);
    expect(purchase.occasionId).toBe(f.occasion.id);
    f.edit(purchase, null);
    expect(purchase.occasionId).toBeUndefined();
    expect(refund.occasionId).toBeUndefined();
  });
  it("keeps existing records unchanged unless a reviewed propagation is selected", () => {
    const f = fixture(),
      idea = f.add(),
      reservation = f.reserve(idea),
      purchase = f.buy(idea, reservation.id);
    f.run("items.update", { ...idea, spendingOccasionId: f.occasion.id });
    expect(purchase.occasionId).toBeUndefined();
    expect(
      f.s.spendingRecords.find((r) => r.kind === "plan")?.occasionId,
    ).toBeUndefined();
    const next = f.reserve(idea, 1);
    expect(
      f.s.spendingRecords.find((r) => r.reservationId === next.id)?.occasionId,
    ).toBe(f.occasion.id);
    f.run("items.update", { ...idea, spendingOccasionId: null });
    expect(
      f.s.spendingRecords.find((r) => r.reservationId === next.id)?.occasionId,
    ).toBe(f.occasion.id);
  });
  it("reviews only unassigned own records and includes refunds in the revision check", () => {
    const f = fixture(),
      idea = f.add(),
      reservation = f.reserve(idea, 3),
      purchase = f.buy(idea, reservation.id),
      assigned = f.buy(idea, reservation.id, f.other.id);
    f.run("spending.refund", {
      id: purchase.id,
      revision: purchase.revision,
      amountCents: 100,
      date: "2026-11-30",
    });
    const refund = f.s.spendingRecords.find((r) => r.sourceId === purchase.id)!;
    const query = { item: idea.id, occasion: f.occasion.id };
    const preview = spendingAssignmentPreview(f.s, f.actors[0], query);
    expect(preview.records).toHaveLength(2);
    expect(preview.records.some((r) => r.id === assigned.id)).toBe(false);
    refund.revision++;
    const before = JSON.stringify(f.s);
    expect(() =>
      f.run("items.update", {
        ...idea,
        spendingOccasionId: f.occasion.id,
        applyOccasionToExisting: true,
        occasionAssignmentToken: preview.token,
      }),
    ).toThrow("Review");
    expect(JSON.stringify(f.s)).toBe(before);
    const fresh = spendingAssignmentPreview(f.s, f.actors[0], query);
    f.run("items.update", {
      ...idea,
      spendingOccasionId: f.occasion.id,
      applyOccasionToExisting: true,
      occasionAssignmentToken: fresh.token,
    });
    expect(purchase.occasionId).toBe(f.occasion.id);
    expect(refund.occasionId).toBe(f.occasion.id);
    expect(assigned.occasionId).toBe(f.other.id);
  });
  it("assigns list and occasion together without coupling their previews or totals", () => {
    const f = fixture(),
      idea = f.add(),
      reservation = f.reserve(idea),
      purchase = f.buy(idea, reservation.id);
    const list = command(f.s, f.actors[2], "lists.create", {
      name: "Christmas wishes",
      ownerIds: f.recipientIds,
      groupIds: [f.s.groups[0].id],
      mode: "surprise",
    }) as { id: string };
    const listPreview = spendingAssignmentPreview(f.s, f.actors[0], {
      item: idea.id,
      list: list.id,
    });
    const occasionPreview = spendingAssignmentPreview(f.s, f.actors[0], {
      item: idea.id,
      occasion: f.occasion.id,
    });
    f.run("items.update", {
      ...idea,
      spendingListId: list.id,
      spendingAssignmentToken: listPreview.token,
      spendingOccasionId: f.occasion.id,
      applyOccasionToExisting: true,
      occasionAssignmentToken: occasionPreview.token,
    });
    expect(purchase).toMatchObject({
      listId: list.id,
      occasionId: f.occasion.id,
    });
    expect(
      spendingHistory(f.s, f.actors[0], {
        list: list.id,
        occasion: f.occasion.id,
      }).summary.spent,
    ).toBe(1707);
  });
  it("rejects inaccessible occasions and forbids a spending partner from assigning one", () => {
    const f = fixture(),
      idea = f.add(),
      reservation = f.reserve(idea),
      purchase = f.buy(idea, reservation.id);
    expect(() => f.edit(purchase, stamp().id)).toThrow("not available");
    f.run("spending.connect", { userId: f.actors[1].id });
    const c = f.s.spendingConnections[0];
    command(f.s, f.actors[1], "spending.connection", {
      id: c.id,
      revision: c.revision,
      operation: "accept",
    });
    for (const actor of f.actors.slice(0, 2))
      command(f.s, actor, "spending.connection", {
        id: c.id,
        revision: c.revision,
        operation: "edit-on",
      });
    f.run("spending.share", {
      id: purchase.id,
      revision: purchase.revision,
      shared: true,
    });
    expect(() =>
      command(f.s, f.actors[1], "spending.record", {
        ...purchase,
        occasionId: null,
      }),
    ).toThrow("Only the purchase owner");
  });
  it("persists the occasion through saved import drafts and preserves it when tracking is disabled", () => {
    const f = fixture(true);
    const saved = f.run("imports.create", {
      url: "https://example.com/socks",
      draft: {
        kind: "idea",
        recipientIds: f.recipientIds,
        friendEntryId: f.s.friendEntries[0].id,
        visibility: "private",
        spendingOccasionId: f.occasion.id,
        fields: { title: "Socks" },
        touched: ["title"],
      },
    }) as ImportJob;
    const job = f.s.imports.find((j) => j.id === saved.id)!;
    expect(job.draft?.spendingOccasionId).toBe(f.occasion.id);
    f.run("spending.settings", { enabled: false, summaries: true });
    f.run("imports.update", {
      id: job.id,
      revision: job.draft!.revision,
      fields: { title: "Socks edited" },
      touched: ["title"],
    });
    expect(job.draft?.spendingOccasionId).toBe(f.occasion.id);
    const created = f.run("items.create", {
      title: "Saved socks",
      url: job.url,
      recipientIds: f.recipientIds,
      friendEntryId: f.s.friendEntries[0].id,
      importId: job.id,
      importDraftRevision: job.draft!.revision,
    }) as Item;
    expect(created.spendingOccasionId).toBe(f.occasion.id);
  });
});
