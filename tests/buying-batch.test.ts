import { expect, it } from "vitest";
import { stagingFixtures } from "../src/server/staging-fixtures";
import {
  buyingBatchReview,
  buyingBatchCommand,
} from "../src/server/buying-batch";
import type { BatchOperation } from "../src/shared/buying-batch";
function fixture() {
  const { state: s, actors } = stagingFixtures();
  const a = actors.find((a) =>
    s.reservations.some((r) => r.buyerId === a.id && r.quantity > 0),
  )!;
  const r = s.reservations.find((r) => r.buyerId === a.id && r.quantity > 0)!;
  r.quantity = 5;
  r.purchased = 4;
  r.inHandQuantity = 2;
  r.givenQuantity = 1;
  const request = (operation: BatchOperation, quantity?: number) => ({
    operation,
    entries: [
      {
        id: r.id,
        source: "reservation" as const,
        revision: r.revision,
        ...(quantity === undefined ? {} : { quantity }),
      },
    ],
  });
  return { s, a, r, request };
}
it("reviews without mutation and atomically receives eligible units", () => {
  const { s, a, r, request } = fixture();
  const before = structuredClone(s);
  const q = request("in-hand");
  const review = buyingBatchReview(s, a, q);
  expect(buyingBatchReview(s, a, q).token).not.toBe(review.token);
  expect(review.units).toBe(1);
  expect(review.rows[0].after.inHand).toBe(3);
  expect(s).toEqual(before);
  buyingBatchCommand(s, a, { ...q, token: review.token });
  expect(s.reservations.find((v) => v.id === r.id)?.inHandQuantity).toBe(3);
});
it("rejects stale review without changing any quantity", () => {
  const { s, a, r, request } = fixture();
  const q = request("given", 1);
  const review = buyingBatchReview(s, a, q);
  r.inHandQuantity = 1;
  r.revision++;
  const before = structuredClone(s);
  expect(() => buyingBatchCommand(s, a, { ...q, token: review.token })).toThrow(
    "changed",
  );
  expect(s).toEqual(before);
});
it("gives partial quantities and reverses giving into either possession state", () => {
  const { s, a, r, request } = fixture();
  let q = request("given", 1);
  let review = buyingBatchReview(s, a, q);
  buyingBatchCommand(s, a, { ...q, token: review.token });
  let next = s.reservations.find((v) => v.id === r.id)!;
  expect([next.givenQuantity, next.inHandQuantity]).toEqual([2, 1]);
  const reverse = (operation: BatchOperation) => {
    next = s.reservations.find((v) => v.id === r.id)!;
    q = {
      operation,
      entries: [
        {
          id: next.id,
          source: "reservation",
          revision: next.revision,
          quantity: 1,
        },
      ],
    };
    review = buyingBatchReview(s, a, q);
    buyingBatchCommand(s, a, { ...q, token: review.token });
  };
  reverse("given-to-in-hand");
  next = s.reservations.find((v) => v.id === r.id)!;
  expect([next.givenQuantity, next.inHandQuantity]).toEqual([1, 2]);
  reverse("given-to-awaiting");
  next = s.reservations.find((v) => v.id === r.id)!;
  expect([next.givenQuantity, next.inHandQuantity]).toEqual([0, 2]);
});
it("blocks invalid quantities, duplicate selections and another buyer", () => {
  const { s, a, r, request } = fixture();
  const q = request("in-hand", 99);
  const review = buyingBatchReview(s, a, q);
  expect(review.rows[0].blocker).toBeTruthy();
  expect(() =>
    buyingBatchCommand(s, a, { ...q, token: review.token }),
  ).toThrow();
  expect(() =>
    buyingBatchReview(s, a, { ...q, entries: [...q.entries, ...q.entries] }),
  ).toThrow("once");
  expect(() =>
    buyingBatchReview(s, { ...a, id: "someone-else" }, request("given")),
  ).toThrow("no longer available");
  expect(r.givenQuantity).toBe(1);
});
it("refuses a whole batch when one selected gift is stale", () => {
  const { s, a, r, request } = fixture();
  const duplicate = { ...r, id: crypto.randomUUID(), revision: r.revision + 1 };
  s.reservations.push(duplicate);
  const q = request("in-hand");
  q.entries.push({ ...q.entries[0], id: duplicate.id });
  const review = buyingBatchReview(s, a, q),
    before = structuredClone(s);
  expect(() => buyingBatchCommand(s, a, { ...q, token: review.token })).toThrow(
    "individual review",
  );
  expect(s).toEqual(before);
});
it("binds reviews to giving privacy changes without relying on the reservation revision", () => {
  const { s, a, r, request } = fixture();
  const item = s.items.find((i) => i.id === r.itemId)!;
  const list = s.lists.find((l) => l.id === item.listId)!;
  const q = request("given", 1);
  const review = buyingBatchReview(s, a, q);
  list.mode = list.mode === "transparent" ? "surprise" : "transparent";
  const before = structuredClone(s);
  expect(() => buyingBatchCommand(s, a, { ...q, token: review.token })).toThrow(
    "changed",
  );
  expect(s).toEqual(before);
});
it("keeps an explicitly shared off-list name and consent through batch corrections", async () => {
  const { command } = await import("../src/server/domain");
  const { s, a } = fixture();
  const person = s.people.find((p) => p.userId && p.userId !== a.id)!;
  const idea = command(s, a, "items.create", {
    title: "Private gift title",
    recipientIds: [person.id],
    visibility: "private",
    quantity: 3,
  }) as { id: string };
  const result = command(s, a, "reservations.create", {
    itemId: idea.id,
    quantity: 3,
    ordinary: true,
  }) as { id: string };
  let r = s.reservations.find((v) => v.id === result.id)!;
  command(s, a, "reservations.update", {
    id: r.id,
    revision: r.revision,
    quantity: 3,
    purchased: 3,
  });
  command(s, a, "buying.given", {
    id: r.id,
    source: "reservation",
    revision: r.revision,
    givenQuantity: 1,
    inHandQuantity: 2,
    share: true,
    recipientIds: [person.id],
    title: "Published gift name",
  });
  const q = {
    operation: "given" as const,
    entries: [
      {
        id: r.id,
        source: "reservation" as const,
        revision: r.revision,
        quantity: 1,
      },
    ],
  };
  const review = buyingBatchReview(s, a, q);
  expect(review.rows[0].sharing?.title).toBe("Published gift name");
  buyingBatchCommand(s, a, { ...q, token: review.token });
  expect(s.receivedGifts.find((g) => g.sourceId === r.id)).toMatchObject({
    shared: true,
    title: "Published gift name",
    givenQuantity: 2,
  });
});
it("batch purchases keep existing money and leave new amount and date unknown", async () => {
  const { command } = await import("../src/server/domain");
  const { fixture: privacyFixture } = await import("./privacy-fixture");
  const { state: s, actors, item } = privacyFixture(),
    a = actors[1];
  command(s, a, "spending.settings", { enabled: true, summaries: true });
  const r = command(s, a, "reservations.create", {
    itemId: item.id,
    expectedListMode: "surprise",
    quantity: 4,
    ordinary: true,
  }) as { id: string; revision: number };
  const purchase = (quantity: number) => {
    const current = s.reservations.find((v) => v.id === r.id)!;
    const q = {
      operation: "purchase" as const,
      entries: [
        {
          id: r.id,
          source: "reservation" as const,
          revision: current.revision,
          quantity,
        },
      ],
    };
    const review = buyingBatchReview(s, a, q);
    buyingBatchCommand(s, a, { ...q, token: review.token });
  };
  purchase(1);
  const first = s.spendingRecords.find(
    (p) => p.reservationId === r.id && p.kind === "purchase",
  )!;
  expect(first).toMatchObject({ quantity: 1, amountCents: null, date: null });
  first.amountCents = 1800;
  first.date = "2026-11-03";
  const recorded = structuredClone(first);
  purchase(2);
  expect(s.spendingRecords.find((p) => p.id === first.id)).toEqual(recorded);
  expect(
    s.spendingRecords.filter(
      (p) =>
        p.reservationId === r.id && p.kind === "purchase" && p.id !== first.id,
    ),
  ).toEqual([
    expect.objectContaining({
      quantity: 2,
      amountCents: null,
      date: null,
      sharing: "private",
    }),
  ]);
});
it("batches standalone purchases through arrival and giving without changing recorded spending", async () => {
  const { command } = await import("../src/server/domain");
  const { fixture: privacyFixture } = await import("./privacy-fixture");
  const { state: s, actors } = privacyFixture(),
    a = actors[1];
  command(s, a, "spending.settings", { enabled: true, summaries: true });
  const p = command(s, a, "spending.purchase", {
    title: "Standalone gift",
    recipientIds: [s.people[0].id],
    quantity: 3,
    amountCents: 3000,
    date: "2026-11-03",
  }) as { id: string };
  for (const operation of ["in-hand", "given", "given-to-awaiting"] as const) {
    const current = s.spendingRecords.find((r) => r.id === p.id)!;
    const q = {
      operation,
      entries: [
        {
          id: current.id,
          revision: current.revision,
          source: "purchase" as const,
          quantity: 2,
        },
      ],
    };
    const review = buyingBatchReview(s, a, q);
    expect(review.rows[0].blocker).toBeUndefined();
    buyingBatchCommand(s, a, { ...q, token: review.token });
  }
  expect(s.spendingRecords.find((r) => r.id === p.id)).toMatchObject({
    amountCents: 3000,
    date: "2026-11-03",
    quantity: 3,
    inHandQuantity: 0,
    givenQuantity: 0,
  });
});
it("does not disclose another buyer's record even when the requested change is zero", () => {
  const { s, a, request } = fixture();
  expect(() =>
    buyingBatchReview(s, { ...a, id: "other-buyer" }, request("given", 0)),
  ).toThrow("no longer available");
});
it("corrects automatic gift history without asking for new recipient sharing consent", async () => {
  const { command } = await import("../src/server/domain");
  const { s, a, r, request } = fixture();
  command(s, a, "buying.given", {
    id: r.id,
    source: "reservation",
    revision: r.revision,
    givenQuantity: 1,
    inHandQuantity: 2,
  });
  expect(s.receivedGifts.find((g) => g.sourceId === r.id)).toMatchObject({
    automatic: true,
    shared: true,
  });
  r.privacyReview = true;
  const q = request("given-to-awaiting", 1);
  const review = buyingBatchReview(s, a, q);
  expect(review.rows[0].sharing).toMatchObject({
    automatic: true,
    willReveal: false,
  });
  expect(review.rows[0].blocker).toBeUndefined();
  buyingBatchCommand(s, a, { ...q, token: review.token });
  expect(s.reservations.find((v) => v.id === r.id)?.givenQuantity).toBe(0);
});
it("invalidates review when recipient audience changes to a same-name guardian", () => {
  const { s, a, r, request } = fixture();
  const item = s.items.find((i) => i.id === r.itemId)!;
  const person = s.people.find((p) => p.id === item.recipientIds[0])!;
  person.guardians = ["first-guardian"];
  const q = request("given", 1);
  const review = buyingBatchReview(s, a, q);
  person.guardians = ["second-guardian"];
  const before = structuredClone(s);
  expect(() => buyingBatchCommand(s, a, { ...q, token: review.token })).toThrow(
    "changed",
  );
  expect(s).toEqual(before);
});

it("rejects retained gift batch probes before consulting inaccessible state", async () => {
  const { fixture: privacyFixture } = await import("./privacy-fixture");
  const { command } = await import("../src/server/domain");
  const { state: s, actors, item, group } = privacyFixture();
  const a = actors[1];
  const created = command(s, a, "reservations.create", {
    itemId: item.id,
    quantity: 2,
    ordinary: true,
    expectedListMode: "surprise",
  }) as { id: string };
  const r = s.reservations.find((v) => v.id === created.id)!;
  command(s, a, "reservations.update", {
    id: r.id,
    revision: r.revision,
    quantity: 2,
    purchased: 1,
  });
  const request = {
    operation: "in-hand" as const,
    entries: [
      {
        id: r.id,
        revision: r.revision,
        source: "reservation" as const,
        quantity: 0,
      },
    ],
  };
  const token = buyingBatchReview(s, a, request).token;
  group.memberIds = group.memberIds.filter((id) => id !== a.id);
  for (const changed of [false, true]) {
    if (changed) item.revision++;
    const before = structuredClone(s);
    expect(() => buyingBatchReview(s, a, request)).toThrow(
      "no longer available",
    );
    expect(() => buyingBatchCommand(s, a, { ...request, token })).toThrow(
      "no longer available",
    );
    expect(s).toEqual(before);
  }
  // Historical purchase ownership still permits individual checklist updates.
  const { reconcileGiftLifecycle } =
    await import("../src/server/gift-lifecycle");
  reconcileGiftLifecycle(s);
  command(s, a, "buying.arrival", {
    id: r.id,
    revision: s.reservations.find((v) => v.id === r.id)!.revision,
    source: "reservation",
    inHandQuantity: 1,
  });
  expect(s.reservations.find((v) => v.id === r.id)!.inHandQuantity).toBe(1);
});

it("can freshly review batches after a gifting change but rejects a stale batch", () => {
  const { s, a, r, request } = fixture();
  const item = s.items.find((i) => i.id === r.itemId)!;
  const list = s.lists.find((l) => l.id === item.listId)!;
  list.policyRevision = 1;
  const q = request("purchase", 1);
  const review = buyingBatchReview(s, a, q);
  expect(review.rows[0].blocker).toBeUndefined();
  list.policyRevision++;
  expect(() => buyingBatchCommand(s, a, { ...q, token: review.token })).toThrow(
    "changed",
  );
  const fresh = buyingBatchReview(s, a, q);
  buyingBatchCommand(s, a, { ...q, token: fresh.token });
  expect(s.reservations.find((v) => v.id === r.id)?.purchased).toBe(5);
});
