import { lifecycleBaseline } from "../src/server/gift-lifecycle";
import { accountCsv } from "../src/server/account-csv";
import { sharedGifts, givingContext } from "../src/server/giving";
import { describe, expect, it } from "vitest";
import { fixture, connect, draw } from "./privacy-fixture";
import { command, giftView, idempotent } from "../src/server/domain";
import {
  monetaryCommand,
  monetaryPlans,
  monetaryProgress,
  monetaryReceivedRows,
} from "../src/server/monetary-gifts";
import { syncSpending } from "../src/server/spending";

function setup(
  mode: "transparent" | "surprise" | "after-giving" = "transparent",
) {
  const f = fixture(undefined, mode);
  f.item.monetary = { type: "money", targetCents: 50000 };
  const save = (values: Record<string, unknown> = {}) => {
    const old = f.state.monetaryPlans[0];
    return monetaryCommand(f.state, f.actors[1], {
      expectedListMode: f.lists[0].mode,
      itemId: f.item.id,
      id: old?.id,
      revision: old?.revision,
      plannedCents: 10000,
      givenCents: 0,
      bought: false,
      costCents: null,
      title: f.item.title,
      recipientIds: f.item.recipientIds,
      ...values,
    });
  };
  return { ...f, save };
}
describe("monetary gifts", () => {
  it("moves partial giving without double counting and permits corrections", () => {
    const f = setup();
    f.save();
    f.save({ plannedCents: 6000, givenCents: 4000 });
    expect(monetaryProgress(f.state, f.actors[0], f.item)).toEqual({
      plannedCents: 6000,
      givenCents: 4000,
    });
    expect(monetaryReceivedRows(f.state, f.actors[0])[0].valueCents).toBe(4000);
    f.save({ plannedCents: 0, givenCents: 3000 });
    expect(monetaryProgress(f.state, f.actors[0], f.item)).toEqual({
      plannedCents: 0,
      givenCents: 3000,
    });
  });
  it("keeps surprise activity out of recipient responses", () => {
    const f = setup("surprise");
    const before = giftView(f.state, f.actors[0], f.item);
    f.save({ plannedCents: 6000, givenCents: 4000 });
    expect(giftView(f.state, f.actors[0], f.item)).toEqual(before);
    expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
  });
  it("reveals only Given under after-giving", () => {
    const f = setup("after-giving");
    f.save({ givenCents: 4000 });
    expect(monetaryProgress(f.state, f.actors[0], f.item)).toEqual({
      plannedCents: null,
      givenCents: 4000,
    });
  });
  it("warns on excess plans but always records factual giving", () => {
    const f = setup();
    expect(() => f.save({ plannedCents: 60000 })).toThrow("exceeds");
    f.save({ plannedCents: 60000, allowExtra: true });
    f.save({ plannedCents: 0, givenCents: 70000 });
    expect(f.state.monetaryPlans[0].givenCents).toBe(70000);
  });
  it("separates face value from cost and does not duplicate Spending records", () => {
    const f = setup();
    f.item.monetary = {
      type: "gift-card",
      merchant: "Bookshop",
      targetCents: 10000,
    };
    connect(f, 1, 2, f.item.recipientIds[0]);
    f.save({
      plannedCents: 0,
      givenCents: 5000,
      costCents: 4500,
      bought: true,
    });
    syncSpending(f.state, f.actors[1]);
    expect(
      f.state.spendingRecords.filter((r) => r.kind === "purchase"),
    ).toHaveLength(1);
    expect(
      f.state.spendingRecords.find((r) => r.kind === "purchase")?.amountCents,
    ).toBe(4500);
    expect(monetaryProgress(f.state, f.actors[0], f.item)?.givenCents).toBe(
      5000,
    );
  });
  it("requires explicit independent recipient sharing", () => {
    const f = setup();
    delete f.item.listId;
    f.item.creatorId = f.actors[1].id;
    f.item.visibility = "private";
    f.save({ givenCents: 5000 });
    expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
    f.save({ givenCents: 5000, share: true });
    expect(monetaryReceivedRows(f.state, f.actors[0])).toHaveLength(1);
  });
  it("requires owner authorization and rejects stale changes", () => {
    const f = setup();
    f.save();
    const p = f.state.monetaryPlans[0];
    expect(() => f.save({ revision: p.revision - 1 })).toThrow("changed");
    expect(() =>
      monetaryCommand(f.state, f.actors[2], { ...p, share: false }),
    ).toThrow("not found");
  });
  it("excludes an exchange gift from a joint recipient goal", () => {
    const f = setup("surprise");
    const d = draw(f);
    f.item.recipientIds.push(f.state.people[2].id);
    monetaryCommand(f.state, d.giver, {
      expectedListMode: f.lists[0].mode,
      itemId: f.item.id,
      plannedCents: 1000,
      givenCents: 5000,
      bought: false,
      costCents: null,
      title: f.item.title,
      recipientIds: [f.state.people[0].id],
      exchangeId: d.exchange.id,
      giverId: d.giverId,
      exchangeRecipientId: f.state.people[0].id,
    });
    f.lists[0].mode = "transparent";
    d.exchange.revealGivenGivers = true;
    expect(monetaryProgress(f.state, f.actors[2], f.item)?.givenCents).toBe(0);
  });
  it("rejects quantity reservations for monetary wishes", () => {
    const f = setup();
    expect(() =>
      command(f.state, f.actors[1], "reservations.create", {
        itemId: f.item.id,
        quantity: 1,
      }),
    ).toThrow("gift-card plan");
  });
});

describe("monetary gift integration", () => {
  it("normalizes a created monetary wish and preserves it on sparse edits", () => {
    const f = fixture();
    const result = command(f.state, f.actors[0], "items.create", {
      listId: f.lists[0].id,
      title: "Books",
      quantity: 4,
      priceCents: 5000,
      monetary: { type: "gift-card", merchant: "Bookshop", targetCents: null },
    }) as { id: string };
    const item = f.state.items.find((i) => i.id === result.id)!;
    expect(item.quantity).toBe(1);
    expect(item.priceCents).toBeNull();
    command(f.state, f.actors[0], "items.update", {
      id: item.id,
      revision: item.revision,
      title: "More books",
      archived: false,
      visibility: "private",
      groupIds: [],
    });
    expect(item.monetary).toEqual({
      type: "gift-card",
      merchant: "Bookshop",
      targetCents: null,
    });
  });
  it("locks gifting policy on activity and makes retries idempotent", () => {
    const f = setup();
    const body = {
      itemId: f.item.id,
      plannedCents: 10000,
      givenCents: 0,
      bought: false,
      costCents: null,
      title: f.item.title,
      recipientIds: f.item.recipientIds,
      expectedListMode: f.lists[0].mode,
    };
    idempotent(
      f.state,
      f.actors[1],
      "monetary_retry_123456",
      "monetary.save",
      body,
    );
    idempotent(
      f.state,
      f.actors[1],
      "monetary_retry_123456",
      "monetary.save",
      body,
    );
    expect(f.state.monetaryPlans).toHaveLength(1);
    expect(f.lists[0].modeLocked).toBe(true);
    expect(() =>
      command(f.state, f.actors[1], "monetary.save", {
        ...body,
        expectedListMode: "surprise",
      }),
    ).toThrow("Gifting settings changed");
    f.lists[0].policyRevision = 2;
    expect(() => command(f.state, f.actors[1], "monetary.save", body)).toThrow(
      "Gifting policy changed",
    );
  });
  it("requires an explicit exchange choice and does not expose its plans to other givers", () => {
    const f = setup("surprise");
    const d = draw(f);
    const body = {
      itemId: f.item.id,
      plannedCents: 10000,
      givenCents: 1000,
      bought: false,
      costCents: null,
      title: f.item.title,
      recipientIds: f.item.recipientIds,
      expectedListMode: "surprise",
    };
    expect(() => monetaryCommand(f.state, d.giver, body)).toThrow(
      "Choose an exchange",
    );
    monetaryCommand(f.state, d.giver, {
      ...body,
      exchangeId: d.exchange.id,
      giverId: d.giverId,
      exchangeRecipientId: f.item.recipientIds[0],
    });
    expect(monetaryProgress(f.state, d.observer, f.item)).toEqual({
      givenCents: 0,
      plannedCents: 0,
    });
    expect(monetaryPlans(f.state, d.observer)).toEqual([]);
    f.lists[0].mode = "after-giving";
    expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
    d.exchange.revealGivenGivers = true;
    expect(monetaryReceivedRows(f.state, f.actors[0])).toHaveLength(1);
    d.exchange.assignments = [];
    expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
  });
  it("retains owner corrections after removal while preventing new commitments", () => {
    const f = setup();
    f.save();
    f.state.items = f.state.items.filter((i) => i.id !== f.item.id);
    f.save({ plannedCents: 0, givenCents: 4000 });
    expect(monetaryPlans(f.state, f.actors[1])[0].sourceAvailable).toBe(false);
    expect(() => f.save({ plannedCents: 10000 })).toThrow(
      "no longer available",
    );
  });
  it("keeps late Spending imports private and preserves edits to actual cost", () => {
    const f = setup();
    f.save({ plannedCents: 0, givenCents: 5000, costCents: 4500 });
    connect(f, 1, 2, f.item.recipientIds[0]);
    syncSpending(f.state, f.actors[1]);
    const record = f.state.spendingRecords.find((r) => r.kind === "purchase")!;
    expect(record.sharing).toBe("private");
    command(f.state, f.actors[1], "spending.record", {
      id: record.id,
      revision: record.revision,
      amountCents: 4200,
      date: null,
      planningYear: 2026,
      splits: [1],
    });
    syncSpending(f.state, f.actors[1]);
    expect(record.amountCents).toBe(4200);
    expect(f.state.monetaryPlans[0].costCents).toBe(4200);
    expect(monetaryProgress(f.state, f.actors[0], f.item)?.givenCents).toBe(
      5000,
    );
  });
  it("offers recipient hiding and giver sharing controls without losing gift history", () => {
    const f = setup();
    delete f.item.listId;
    f.item.creatorId = f.actors[1].id;
    f.item.visibility = "private";
    f.save({ plannedCents: 0, givenCents: 5000, share: true });
    const plan = f.state.monetaryPlans[0];
    expect(sharedGifts(f.state, f.actors[1])[0].visible).toBe(true);
    command(f.state, f.actors[0], "received-gifts.hide", { id: plan.id });
    expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
    expect(plan.givenCents).toBe(5000);
    command(f.state, f.actors[1], "received-gifts.update", {
      id: plan.id,
      revision: plan.revision,
      title: "A birthday gift",
      shared: false,
    });
    expect(plan.shared).toBe(false);
    expect(sharedGifts(f.state, f.actors[1])[0].title).toBe("A birthday gift");
  });
  it("gives guardians recipient access but does not grant co-managers or other givers named amounts", () => {
    const f = setup("after-giving");
    f.save({ givenCents: 4000 });
    f.state.people[0].guardians.push(f.actors[2].id);
    expect(monetaryReceivedRows(f.state, f.actors[2])[0].valueCents).toBe(4000);
    expect(monetaryReceivedRows(f.state, f.actors[3])).toEqual([]);
    expect(monetaryPlans(f.state, f.actors[3])).toEqual([]);
  });
});

describe("monetary export boundaries", () => {
  it("exports the owner’s values and costs without recipient hide preferences", () => {
    const f = setup();
    f.save({ givenCents: 4000, costCents: 3500 });
    const p = f.state.monetaryPlans[0];
    p.hiddenBy.push(f.actors[0].id);
    expect(monetaryPlans(f.state, f.actors[1])[0]).not.toHaveProperty(
      "hiddenBy",
    );
    const csv = accountCsv(f.state, f.actors[1], "buying").content;
    expect(csv).toContain(
      '"Planned value (USD)","Given value (USD)","Actual cost (USD)"',
    );
    expect(csv).toContain('"100","40","35"');
    expect(accountCsv(f.state, f.actors[2], "buying").content).not.toContain(
      p.id,
    );
  });
  it("does not create an empty monetary commitment", () => {
    const f = setup();
    expect(() => f.save({ plannedCents: 0, givenCents: 0 })).toThrow(
      "Enter an amount",
    );
    expect(f.state.monetaryPlans).toHaveLength(0);
  });
});

it("retains the latest reviewed reveal policy when the source is removed", () => {
  const f = setup("transparent");
  f.save({ givenCents: 4000 });
  f.lists[0].mode = "surprise";
  lifecycleBaseline(f.state);
  f.state.lists = f.state.lists.filter((l) => l.id !== f.lists[0].id);
  expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
});

it("prevents a monetary cost record from creating a second ordinary gift receipt", () => {
  const f = setup();
  connect(f, 1, 2, f.item.recipientIds[0]);
  f.save({ givenCents: 4000 });
  const record = f.state.spendingRecords.find((r) => r.kind === "purchase")!;
  expect(() =>
    givingContext(f.state, f.actors[1], { id: record.id, source: "purchase" }),
  ).toThrow("Purchase not found");
});

it("uses an independent idea’s private list allocation for Spending only", () => {
  const f = setup();
  delete f.item.listId;
  f.item.creatorId = f.actors[1].id;
  f.item.visibility = "private";
  f.item.spendingAllocations = [
    { recipientId: f.item.recipientIds[0], listId: f.lists[0].id, share: 1 },
  ];
  connect(f, 1, 2, f.item.recipientIds[0]);
  f.save({ givenCents: 4000 });
  const record = f.state.spendingRecords.find((r) => r.kind === "purchase")!;
  expect(record.allocations?.[0].listId).toBe(f.lists[0].id);
  expect(record.sharing).toBe("private");
  expect(monetaryReceivedRows(f.state, f.actors[0])).toEqual([]);
});
