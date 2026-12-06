import { commandWithAudience as command } from "./discussion-command";
import { describe, expect, it } from "vitest";
import { giftView, stamp, world } from "../src/server/domain";
import {
  givingContext,
  receivedGifts,
  sharedGifts,
} from "../src/server/giving";
import { fixture, draw } from "./privacy-fixture";
import { matchesArrival } from "../src/shared/arrival";
import { buyingBatchReview } from "../src/server/buying-batch";
import { accountExport } from "../src/server/account-export";
import {
  lifecycleBaseline,
  reconcileGiftLifecycle,
} from "../src/server/gift-lifecycle";
import { acceptFriend } from "../src/server/friends";
import { takeOverProfile } from "../src/server/profile-takeover";
import { closeAccountData } from "../src/server/account-closure-domain";
import type { Reservation } from "../src/shared/model";

function setup(
  mode: "after-giving" | "transparent" | "surprise" = "after-giving",
) {
  const f = fixture();
  const [recipient, buyer, other] = f.actors;
  f.state.lists[0].mode = mode;
  const created = command(f.state, buyer, "reservations.create", {
    itemId: f.item.id,
    quantity: 3,
    ordinary: true,
  }) as Reservation;
  const r = f.state.reservations.find((r) => r.id === created.id)!;
  command(f.state, buyer, "reservations.update", {
    id: r.id,
    revision: r.revision,
    quantity: 3,
    purchased: 3,
  });
  const give = (quantity = 1, inHand: number | null = 0, share = false) =>
    command(f.state, buyer, "buying.given", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      givenQuantity: quantity,
      inHandQuantity: inHand,
      share,
      recipientIds: f.item.recipientIds,
    });
  return { ...f, s: f.state, recipient, buyer, other, r, give };
}
describe("given gift history", () => {
  it("keeps plans hidden and returns only gift and giver names after giving", () => {
    const f = setup();
    expect(receivedGifts(f.s, f.recipient).rows).toEqual([]);
    f.give();
    const row = receivedGifts(f.s, f.recipient).rows[0];
    expect(row).toEqual({
      id: expect.any(String),
      title: f.item.title,
      giverNames: [f.buyer.name],
    });
    expect(Object.keys(row).sort()).toEqual(["giverNames", "id", "title"]);
    const gift = giftView(f.s, f.recipient, f.item);
    expect(gift.reservations).toBeUndefined();
    expect(gift.purchased).toBeUndefined();
    expect(gift.comments).toBeUndefined();
    expect(receivedGifts(f.s, f.other).total).toBe(0);
    expect(world(f.s, f.recipient).buying).toEqual([]);
  });
  it("validates buyer ownership, revisions, partial quantities and direct deliveries", () => {
    const f = setup();
    expect(() =>
      command(f.s, f.other, "buying.given", {
        id: f.r.id,
        revision: f.r.revision,
        source: "reservation",
        givenQuantity: 1,
        inHandQuantity: 0,
      }),
    ).toThrow();
    expect(() => f.give(2, 2)).toThrow("cannot exceed");
    f.give(2, null);
    expect(f.r.inHandQuantity).toBe(0);
    expect(matchesArrival(3, undefined, "given", 2)).toBe(true);
    expect(() =>
      command(f.s, f.buyer, "reservations.update", {
        id: f.r.id,
        revision: f.r.revision,
        quantity: 3,
        purchased: 1,
      }),
    ).toThrow();
    expect(() =>
      command(f.s, f.buyer, "buying.arrival", {
        id: f.r.id,
        revision: f.r.revision,
        source: "reservation",
        inHandQuantity: 2,
      }),
    ).toThrow();
    f.give(0, null);
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    command(f.s, f.buyer, "reservations.update", {
      id: f.r.id,
      revision: f.r.revision,
      quantity: 3,
      purchased: 1,
    });
    expect(f.r.purchased).toBe(1);
  });
  it("preserves snapshots and lets recipients hide without deleting purchase history", () => {
    const f = setup();
    f.give();
    const original = receivedGifts(f.s, f.recipient).rows[0];
    f.item.title = "Edited private source title";
    f.s.items = f.s.items.filter((i) => i.id !== f.item.id);
    f.s.lists = f.s.lists.filter((l) => l.id !== f.item.listId);
    expect(receivedGifts(f.s, f.recipient).rows[0]).toEqual(original);
    command(f.s, f.recipient, "received-gifts.hide", { id: original.id });
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    expect(f.r.purchased).toBe(3);
  });
  it("only names recipients and guardians the buyer can still see", () => {
    const f = setup();
    const person = f.s.people[0];
    f.s.people.push({
      ...stamp(),
      userId: f.recipient.id,
      name: f.recipient.name,
      guardians: [],
    });
    delete person.userId;
    person.name = "Managed recipient";
    person.guardians = [f.recipient.id, f.other.id];
    person.managedGroupIds = [f.group.id];
    f.give();

    const entry = { id: f.r.id, source: "reservation" as const };
    const readContext = () => givingContext(f.s, f.buyer, entry);
    expect(readContext()).toMatchObject({
      recipientNames: [person.name],
      guardianNames: [f.recipient.name, f.other.name],
    });
    expect(sharedGifts(f.s, f.buyer)[0].recipientNames).toEqual([person.name]);

    // The buyer still sees the recipient through the list, but no longer sees
    // one of the guardians.
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.other.id);
    f.s.lists.find((list) => list.id === f.lists[2].id)!.groupIds = [];
    expect(readContext()).toMatchObject({
      recipientNames: [person.name],
      guardianNames: [f.recipient.name],
    });

    // The buyer loses access to the recipient, but can see their other guardian
    // through a separate family group.
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.buyer.id);
    f.s.groups.push({
      ...stamp(),
      name: "Separate family",
      ownerId: f.other.id,
      memberIds: [f.other.id, f.buyer.id],
    });
    person.name = "Private updated recipient name";
    reconcileGiftLifecycle(f.s);
    expect(f.r.sourceState).toBe("unavailable");
    expect(readContext()).toMatchObject({
      title: f.r.titleSnapshot,
      recipientNames: ["Recipient"],
      guardianNames: [],
    });
    const review = buyingBatchReview(f.s, f.buyer, {
      operation: "given",
      entries: [{ ...entry, revision: f.r.revision, quantity: 1 }],
    });
    expect(review.rows[0]).toMatchObject({
      recipients: ["Recipient"],
      sharing: { recipientNames: ["Recipient"], guardianNames: [] },
    });
    expect(review.rows[0].blocker).toBeUndefined();
    const shared = sharedGifts(f.s, f.buyer);
    expect(shared).toEqual([
      expect.objectContaining({
        title: f.r.titleSnapshot,
        recipientNames: ["Recipient"],
      }),
    ]);
    expect(accountExport(f.s, f.buyer).sharedGiftHistory).toEqual(shared);
    expect(receivedGifts(f.s, f.other).total).toBe(1);
  });

  it("redacts recipient names in a batch review before purchase", () => {
    const f = setup();
    command(f.s, f.buyer, "reservations.update", {
      id: f.r.id,
      revision: f.r.revision,
      quantity: 3,
      purchased: 0,
    });
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.buyer.id);
    const review = buyingBatchReview(f.s, f.buyer, {
      operation: "purchase",
      entries: [{ id: f.r.id, revision: f.r.revision, source: "reservation" }],
    });
    expect(review.rows[0].recipients).toEqual(["Recipient"]);
  });

  it("requires explicit off-list sharing and permits withdrawing and editing its snapshot", () => {
    const f = setup();
    f.item.listId = undefined;
    f.item.groupIds = [f.group.id];
    f.item.creatorId = f.buyer.id;
    delete f.r.sourceListId;
    delete f.r.sourceListMode;
    f.give();
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    f.give(1, 0, true);
    const g = f.s.receivedGifts[0];
    expect(receivedGifts(f.s, f.recipient).rows[0].title).toBe(f.item.title);
    command(f.s, f.buyer, "received-gifts.update", {
      id: g.id,
      revision: g.revision,
      title: "A thoughtful gift",
      shared: true,
    });
    expect(receivedGifts(f.s, f.recipient).rows[0].title).toBe(
      "A thoughtful gift",
    );
    command(f.s, f.buyer, "received-gifts.update", {
      id: g.id,
      revision: g.revision,
      title: g.title,
      shared: false,
    });
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    expect(f.r.purchased).toBe(3);
  });
  it("requires contributor consent for off-list names and removes returned or withdrawn credit", () => {
    const f = setup();
    f.item.listId = undefined;
    f.item.groupIds = [f.group.id];
    f.item.creatorId = f.buyer.id;
    delete f.r.sourceListId;
    delete f.r.sourceListMode;
    const c = {
      ...stamp(),
      reservationId: f.r.id,
      userId: f.other.id,
      amountCents: 2000,
      status: "received" as const,
    };
    f.s.contributions.push(c);
    f.give(1, 0, true);
    expect(receivedGifts(f.s, f.recipient).rows[0].giverNames).toEqual([
      f.buyer.name,
    ]);
    expect(() =>
      command(f.s, f.buyer, "contributions.credit", {
        id: c.id,
        revision: c.revision,
        consent: true,
      }),
    ).toThrow();
    command(f.s, f.other, "contributions.credit", {
      id: c.id,
      revision: c.revision,
      consent: true,
    });
    expect(receivedGifts(f.s, f.recipient).rows[0].giverNames).toEqual([
      f.buyer.name,
      f.other.name,
    ]);
    command(f.s, f.other, "contributions.credit", {
      id: c.id,
      revision: c.revision,
      consent: false,
    });
    expect(receivedGifts(f.s, f.recipient).rows[0].giverNames).toEqual([
      f.buyer.name,
    ]);
    command(f.s, f.other, "contributions.credit", {
      id: c.id,
      revision: c.revision,
      consent: true,
    });
    c.amountCents = 0;
    expect(receivedGifts(f.s, f.recipient).rows[0].giverNames).toEqual([
      f.buyer.name,
    ]);
  });
  it("limits managed history to current guardians, then remaps it on takeover", () => {
    const f = setup();
    f.give();
    const recipientPerson = f.s.people[0];
    delete recipientPerson.userId;
    recipientPerson.guardians = [f.other.id];
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    expect(receivedGifts(f.s, f.other).total).toBe(1);
    recipientPerson.guardians = [];
    expect(receivedGifts(f.s, f.other).total).toBe(0);
    const taker = f.actors[3];
    takeOverProfile(f.s, taker, recipientPerson, "account");
    expect(f.s.receivedGifts[0].recipientIds).toEqual([f.s.people[3].id]);
    expect(receivedGifts(f.s, taker).total).toBe(1);
    expect(receivedGifts(f.s, f.other).total).toBe(0);
  });
  it("rejects stale off-list audiences and unconnected recipients", () => {
    const f = setup();
    f.item.listId = undefined;
    f.item.groupIds = [f.group.id];
    f.item.creatorId = f.buyer.id;
    delete f.r.sourceListId;
    delete f.r.sourceListMode;
    expect(() =>
      command(f.s, f.buyer, "buying.given", {
        id: f.r.id,
        revision: f.r.revision,
        source: "reservation",
        givenQuantity: 1,
        inHandQuantity: 0,
        share: true,
        recipientIds: [],
      }),
    ).toThrow("recipients changed");
    delete f.s.people[0].userId;
    expect(() => f.give(1, 0, true)).toThrow("Connect the recipient");
    expect(f.r.givenQuantity).toBeUndefined();
  });
  it("exports all minimal receipts and anonymizes the giver when their account closes", () => {
    const f = setup();
    f.give();
    for (let n = 0; n < 25; n++)
      f.s.receivedGifts.push({
        ...f.s.receivedGifts[0],
        ...stamp(),
        title: `Gift ${n}`,
      });
    expect(receivedGifts(f.s, f.recipient).rows).toHaveLength(24);
    expect(receivedGifts(f.s, f.recipient, { page: 2 }).rows).toHaveLength(2);
    expect(accountExport(f.s, f.recipient).receivedGifts).toHaveLength(26);
    expect(accountExport(f.s, f.buyer).sharedGiftHistory).toHaveLength(26);
    f.r.cancellation = {
      actorId: f.buyer.id,
      reason: "buyer",
      at: new Date().toISOString(),
    };
    closeAccountData(f.s, f.buyer, { keepSharedContent: true });
    expect(receivedGifts(f.s, f.recipient).rows[0].giverNames).toEqual([
      "Former member",
    ]);
    expect(JSON.stringify(f.s.receivedGifts)).not.toContain(f.buyer.id);
    expect(f.r.cancellation.actorId).toBeUndefined();
  });
  it("keeps a past off-list gift private through friend connection until explicitly shared", () => {
    const f = setup();
    f.item.listId = undefined;
    f.item.groupIds = [f.group.id];
    f.item.creatorId = f.buyer.id;
    delete f.r.sourceListId;
    delete f.r.sourceListMode;
    const original = f.s.people[0];
    delete original.userId;
    const entry = {
      ...stamp(),
      creatorId: f.buyer.id,
      name: original.name,
      personId: original.id,
      originalPersonId: original.id,
      groupIds: [],
      archived: false,
    };
    f.s.friendEntries.push(entry);
    f.give();
    const taker = f.actors[3];
    acceptFriend(f.s, taker, {
      ...stamp(),
      email: taker.email,
      friendEntryId: entry.id,
      expiresAt: "2030-01-01",
    });
    expect(f.s.receivedGifts[0].recipientIds).toEqual([
      f.s.people.find((p) => p.userId === taker.id)!.id,
    ]);
    expect(receivedGifts(f.s, taker).total).toBe(0);
    const g = f.s.receivedGifts[0];
    command(f.s, f.buyer, "received-gifts.update", {
      id: g.id,
      revision: g.revision,
      title: g.title,
      shared: true,
    });
    expect(receivedGifts(f.s, taker).total).toBe(1);
  });
  it("prevents scheduled summaries in the new mode and keeps locked policies", () => {
    const f = fixture();
    expect(() =>
      command(f.state, f.actors[0], "lists.create", {
        name: "New",
        ownerIds: [f.state.people[0].id],
        groupIds: [],
        mode: "after-giving",
        revealAfter: "2027-01-01",
      }),
    ).toThrow("cannot use");
    const locked = fixture("2027-01-01");
    expect(() =>
      command(locked.state, locked.actors[0], "lists.update", {
        ...locked.lists[0],
        mode: "after-giving",
        revealAfter: null,
      }),
    ).toThrow();
  });
  it("does not reveal surprise gifts without an elapsed reveal date", () => {
    const f = setup("surprise");
    f.give();
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    f.s.lists[0].revealAfter = "2020-01-01";
    expect(receivedGifts(f.s, f.recipient).total).toBe(1);
  });
  it("uses exchange opt-in and assigned managed giver attribution", () => {
    const f = fixture();
    f.state.lists[0].mode = "after-giving";
    const d = draw(f);
    const created = command(f.state, d.giver, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
      exchangeId: d.exchange.id,
      giverId: d.giverId,
      exchangeRecipientId: f.state.people[0].id,
    }) as Reservation;
    const r = f.state.reservations.find((r) => r.id === created.id)!;
    command(f.state, d.giver, "reservations.update", {
      id: r.id,
      revision: r.revision,
      quantity: 1,
      purchased: 1,
    });
    command(f.state, d.giver, "buying.given", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      givenQuantity: 1,
      inHandQuantity: null,
    });
    expect(receivedGifts(f.state, f.actors[0]).total).toBe(0);
    d.exchange.revealGivenGivers = true;
    const giver = f.state.people.find((p) => p.id === d.giverId)!;
    giver.name = "Managed giver";
    giver.guardians = [d.giver.id];
    delete giver.userId;
    expect(receivedGifts(f.state, f.actors[0]).rows[0].giverNames).toEqual([
      "Managed giver",
    ]);
    expect(() =>
      command(f.state, f.actors[0], "exchanges.update", {
        ...d.exchange,
        revealGivenGivers: false,
      }),
    ).toThrow("before names are drawn");
  });
  it.each([false, true])(
    "keeps legacy receipts scoped to a reviewed exchange (disclosure: %s)",
    (revealGivenGivers) => {
      const f = fixture(undefined, "after-giving");
      const d = draw(f);
      d.exchange.revealGivenGivers = revealGivenGivers;
      const recipientId = f.state.people[0].id;
      const observer = f.state.people.find((p) => p.userId === d.observer.id)!;
      f.item.recipientIds.push(observer.id);
      const managedGiver = f.state.people.find((p) => p.id === d.giverId)!;
      managedGiver.name = "Managed giver";
      managedGiver.guardians = [d.giver.id];
      delete managedGiver.userId;
      const created = command(f.state, d.giver, "reservations.create", {
        itemId: f.item.id,
        quantity: 1,
        ordinary: true,
      }) as Reservation;
      const r = f.state.reservations.find((r) => r.id === created.id)!;
      delete r.ordinary;
      command(f.state, d.giver, "reservations.update", {
        id: r.id,
        revision: r.revision,
        quantity: 1,
        purchased: 1,
      });
      const give = () =>
        command(f.state, d.giver, "buying.given", {
          id: r.id,
          revision: r.revision,
          source: "reservation",
          givenQuantity: 1,
          inHandQuantity: null,
        });
      give();
      const [recipient] = f.actors;
      expect(receivedGifts(f.state, recipient).rows).toEqual([]);
      const stale = structuredClone(f.state.receivedGifts[0]);
      command(f.state, d.giver, "privacy.review", {
        id: r.id,
        revision: r.revision,
        kind: "reservation",
        exchangeId: d.exchange.id,
        giverId: d.giverId,
        exchangeRecipientId: recipientId,
      });
      const expected = revealGivenGivers
        ? [{ id: stale.id, title: stale.title, giverNames: ["Managed giver"] }]
        : [];
      expect(receivedGifts(f.state, recipient).rows).toEqual(expected);
      expect(receivedGifts(f.state, d.observer).rows).toEqual([]);

      // Receipts saved before this fix must stay private until reconciled.
      f.state.receivedGifts[0] = stale;
      expect(accountExport(f.state, recipient).receivedGifts).toEqual([]);
      expect(receivedGifts(f.state, d.observer).rows).toEqual([]);
      give();
      expect(receivedGifts(f.state, recipient).rows).toEqual(expected);
      expect(receivedGifts(f.state, d.observer).rows).toEqual([]);
    },
  );
  it("shares exchange gifts only with the assigned recipient on a joint list", () => {
    const f = fixture();
    f.state.lists[0].mode = "after-giving";
    const d = draw(f);
    d.exchange.revealGivenGivers = true;
    const observer = f.state.people.find((p) => p.userId === d.observer.id)!;
    f.item.recipientIds.push(observer.id);
    f.state.lists[0].ownerIds.push(observer.id);
    const created = command(f.state, d.giver, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
      exchangeId: d.exchange.id,
      giverId: d.giverId,
      exchangeRecipientId: f.state.people[0].id,
    }) as Reservation;
    const r = f.state.reservations.find((r) => r.id === created.id)!;
    command(f.state, d.giver, "reservations.update", {
      id: r.id,
      revision: r.revision,
      quantity: 1,
      purchased: 1,
    });
    expect(
      givingContext(f.state, d.giver, { id: r.id, source: "reservation" })
        .recipientIds,
    ).toEqual([f.state.people[0].id]);
    command(f.state, d.giver, "buying.given", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      givenQuantity: 1,
      inHandQuantity: null,
    });
    expect(receivedGifts(f.state, f.actors[0]).total).toBe(1);
    expect(receivedGifts(f.state, d.observer).total).toBe(0);
  });
  it.each([true, false])(
    "retains opted-in exchange disclosure when exchange is removed (given first: %s)",
    (givenFirst) => {
      const f = fixture();
      f.state.lists[0].mode = "after-giving";
      const d = draw(f);
      d.exchange.revealGivenGivers = true;
      const created = command(f.state, d.giver, "reservations.create", {
        itemId: f.item.id,
        quantity: 1,
        exchangeId: d.exchange.id,
        giverId: d.giverId,
        exchangeRecipientId: f.state.people[0].id,
      }) as Reservation;
      const r = f.state.reservations.find((r) => r.id === created.id)!;
      command(f.state, d.giver, "reservations.update", {
        id: r.id,
        revision: r.revision,
        quantity: 1,
        purchased: 1,
      });
      const give = () =>
        command(f.state, d.giver, "buying.given", {
          id: r.id,
          revision: r.revision,
          source: "reservation",
          givenQuantity: 1,
          inHandQuantity: null,
        });
      lifecycleBaseline(f.state);
      if (givenFirst) give();
      f.state.exchanges = [];
      if (!givenFirst) {
        f.state.items = [];
        f.state.lists = [];
        reconcileGiftLifecycle(f.state);
        give();
      }
      expect(receivedGifts(f.state, f.actors[0]).rows[0].giverNames).toEqual([
        d.giver.name,
      ]);
    },
  );
  it("does not infer consent for a missing legacy exchange", () => {
    const f = setup();
    f.r.exchangeId = stamp().id;
    delete f.r.ordinary;
    f.give();
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
  });
  it("never enables automatic history through a spending-only wish-list assignment", () => {
    const f = setup();
    command(f.s, f.buyer, "spending.settings", {
      enabled: true,
      summaries: true,
    });
    command(f.s, f.buyer, "spending.purchase", {
      title: "Off-list",
      recipientIds: [f.s.people[0].id],
      quantity: 1,
      amountCents: 1000,
      date: null,
      listId: f.s.lists[0].id,
    });
    const p = f.s.spendingRecords.find(
      (p) => p.title === "Off-list" && p.kind === "purchase",
    )!;
    expect(
      givingContext(f.s, f.buyer, { id: p.id, source: "purchase" }).automatic,
    ).toBe(false);
    command(f.s, f.buyer, "buying.given", {
      id: p.id,
      revision: p.revision,
      source: "purchase",
      givenQuantity: 1,
      inHandQuantity: null,
    });
    expect(receivedGifts(f.s, f.recipient).total).toBe(0);
    command(f.s, f.buyer, "spending.settings", {
      enabled: false,
      summaries: false,
    });
    expect(sharedGifts(f.s, f.buyer)).toHaveLength(1);
  });
});
