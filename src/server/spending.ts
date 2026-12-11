import { protectedReservation } from "./privacy-review";
import { reconcileOffers } from "./contribution-offers";
import { buyingCommand } from "./buying-commands";
import { isPriceRange, priceEstimateCents } from "../shared/price";
import { allocationsInput } from "../shared/spending-input";
import { netContribution } from "../shared/contribution-money";
import { canShop } from "./domain-access";
import { protectedSpending } from "./spending-privacy";
import { createHash } from "node:crypto";
import { spendingAvailable } from "./deployment";
import {
  ideaAllocationChoices,
  sameAllocationChoices,
  recordAllocations,
  spendingMatches,
  spendingTotals,
} from "../shared/spending";
import { z } from "zod";
import type { Actor, Item, Reservation, State } from "../shared/model";
import type {
  SpendingRecord,
  SpendingConnection,
  SpendingView,
  SpendingAllocation,
} from "../shared/spending";
import {
  command,
  fail,
  stamp,
  personVisible,
  itemVisible,
  listVisible,
  recipient,
} from "./domain";
const id = z.string().uuid();
export function allocationContext(
  s: State,
  a: Actor,
  raw: unknown,
  recipients: string[],
  previous?: SpendingRecord["allocations"],
) {
  const allocations = allocationsInput.parse(raw);
  if (
    allocations.length !== recipients.length ||
    new Set(allocations.map((v) => v.recipientId)).size !== recipients.length ||
    allocations.some((v) => !recipients.includes(v.recipientId)) ||
    !allocations.some((v) => v.share > 0)
  )
    fail(400, "Enter a share for every recipient.");
  return recipients.map((recipientId) => {
    const value = allocations.find((v) => v.recipientId === recipientId)!;
    const saved = previous?.find(
      (v) =>
        v.recipientId === recipientId &&
        (v.listId ?? null) === (value.listId ?? null),
    );
    return saved
      ? { ...saved, share: value.share }
      : {
          ...value,
          ...listContext(s, a, value.listId ?? null, [recipientId]),
        };
  });
}
const accountId = z.string().min(1).max(128);
const cents = z.number().int().min(0).max(100000000);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
  );
const year = z.number().int().min(1900).max(2200);
const name = (s: State, user: string) =>
  s.people.find((p) => p.userId === user)?.name ?? "Former member";
export function spendingSettings(s: State, a: Actor) {
  return (
    s.spendingSettings.find((p) => p.userId === a.id) ?? {
      ...stamp(),
      userId: a.id,
      enabled: false,
      summaries: true,
    }
  );
}
function connection(s: State, a: Actor) {
  return s.spendingConnections.find(
    (c) => c.users.includes(a.id) && c.status !== "ended",
  );
}
function active(s: State, c?: SpendingConnection): c is SpendingConnection {
  return (
    !!c &&
    c.status === "active" &&
    c.users.every(
      (u) =>
        c.resumed.includes(u) &&
        s.spendingSettings.some((p) => p.userId === u && p.enabled),
    )
  );
}
const protectedRecord = protectedSpending;

function shared(s: State, r: SpendingRecord, c?: SpendingConnection) {
  return (
    !r.contributionOfferId &&
    active(s, c) &&
    r.connectionId === c.id &&
    r.sharing !== "private" &&
    !protectedRecord(s, r, c) &&
    (r.sharing === "explicit" ||
      (!!r.rule && !!c.rules[r.ownerId]?.includes(r.rule)))
  );
}
function editable(s: State, a: Actor, r: SpendingRecord) {
  const c = connection(s, a);
  return (
    r.ownerId === a.id ||
    (shared(s, r, c) && c!.users.every((u) => c!.editing.includes(u)))
  );
}
function revision(r: { revision: number }, raw: any) {
  if (r.revision !== raw.revision)
    fail(
      409,
      "This changed since you opened it. Refresh and review the latest record.",
    );
}
function touch(r: SpendingRecord, a: Actor, description: string) {
  r.revision++;
  r.history.push({ actorId: a.id, at: new Date().toISOString(), description });
}
function autoShare(s: State, a: Actor, r: SpendingRecord) {
  const c = connection(s, a);
  if (
    r.contributionOfferId ||
    r.privacyRevoked ||
    !active(s, c) ||
    protectedRecord(s, r, c)
  )
    return;
  if (r.date && r.date.slice(0, 10) < c.createdAt.slice(0, 10)) return;
  const rules = [
    ...r.recipientIds.map((p) => "person:" + p),
    ...recordAllocations(r).flatMap((v) =>
      v.eventId ? ["event:" + v.eventId] : [],
    ),
    ...(r.occasionId ? ["occasion:" + r.occasionId] : []),
  ];
  const match = rules.find((v) => c.rules[a.id]?.includes(v));
  if (match) {
    r.connectionId = c.id;
    r.sharing = "rule";
    r.rule = match;
  }
}
// Callers establish the ledger relationship. Live metadata is scoped to its owner.
function snapshot(s: State, a: Actor, r: Reservation): SpendingRecord {
  const i = s.items.find((i) => i.id === r.itemId && itemVisible(s, a, i));
  const sourceListId =
    i?.listId ?? (i?.creatorId === a.id ? i.spendingListId : undefined);
  const l = s.lists.find(
    (l) =>
      l.id === sourceListId &&
      listVisible(s, a, l) &&
      i?.recipientIds.every((id) => l.ownerIds.includes(id)),
  );
  const recipients = i?.recipientIds ?? [];
  return {
    ...stamp(),
    ownerId: a.id,
    title: r.titleSnapshot,
    recipientIds: recipients,
    recipientNames: recipients.map(
      (id) => s.people.find((p) => p.id === id)?.name ?? "Recipient",
    ),
    occasionId:
      i?.creatorId === a.id &&
      i.spendingOccasionId &&
      spendingView(s, a).occasions.some((o) => o.id === i.spendingOccasionId)
        ? i.spendingOccasionId
        : undefined,
    listId: l?.id,
    listName: l?.name,
    listOwnerNames: l?.ownerIds.map(
      (id) => s.people.find((p) => p.id === id)?.name ?? "Recipient",
    ),
    eventName: s.groupEvents.find((e) => e.id === l?.groupEventId)?.name,
    eventId: l?.groupEventId,
    reservationId: r.id,
    quantity: r.quantity - r.purchased,
    unitEstimateCents: i ? priceEstimateCents(i) : null,
    listedPriceSnapshot: i
      ? { priceCents: i.priceCents, priceMaxCents: i.priceMaxCents ?? null }
      : undefined,
    estimateUsesRangeMaximum: !!i && isPriceRange(i),
    amountCents:
      i?.priceCents == null
        ? null
        : priceEstimateCents(i)! * (r.quantity - r.purchased),
    date: null,
    planningYear: new Date().getFullYear(),
    kind: "plan",
    allocations:
      !i?.listId && i?.creatorId === a.id && i.spendingAllocations
        ? allocationContext(
            s,
            a,
            i.spendingAllocations.map((v) => ({
              ...v,
              listId: s.lists.some(
                (l) =>
                  l.id === v.listId &&
                  listVisible(s, a, l) &&
                  l.ownerIds.includes(v.recipientId),
              )
                ? v.listId
                : null,
            })),
            recipients,
          )
        : undefined,
    splits: recipients.map((id) =>
      !i?.listId && i?.creatorId === a.id
        ? (i.spendingAllocations?.find((v) => v.recipientId === id)?.share ?? 1)
        : 1,
    ),
    sharing: "private",
    protected:
      protectedReservation(r) || (!i?.listId && i?.visibility === "private"),
    history: [],
  };
}
/** A claim records only the buyer's actual input, never a listed-price estimate. */
export function recordClaimPurchase(
  s: State,
  a: Actor,
  reservationId: string,
  quantity: number,
  amountCents: number | null,
  date: string | null,
) {
  const reservation =
    s.reservations.find((r) => r.id === reservationId && r.buyerId === a.id) ??
    fail(404, "Reservation not found.");
  const purchase: SpendingRecord = {
    ...snapshot(s, a, reservation),
    kind: "purchase",
    quantity,
    amountCents,
    date,
    unitEstimateCents: undefined,
    history: [
      {
        actorId: a.id,
        at: new Date().toISOString(),
        description: "Claimed reported purchase",
      },
    ],
  };
  s.spendingRecords.push(purchase);
  return purchase;
}
function canAssignList(s: State, r: SpendingRecord) {
  if (r.kind === "refund" || r.sourceId) return false;
  if (r.monetaryPlanId) {
    const plan = s.monetaryPlans.find((p) => p.id === r.monetaryPlanId);
    return !!plan && !plan.listId;
  }
  if (!r.reservationId) return true;
  const reservation = s.reservations.find((v) => v.id === r.reservationId);
  const item = s.items.find((v) => v.id === reservation?.itemId);
  return !!item && !item.listId;
}
export function listContext(
  s: State,
  a: Actor,
  listId: string | null,
  recipients: string[],
) {
  const list = listId
    ? s.lists.find((l) => l.id === listId && listVisible(s, a, l))
    : undefined;
  if (
    listId &&
    (!list ||
      !recipients.length ||
      !recipients.every((id) => list.ownerIds.includes(id)))
  )
    fail(400, "Choose an available wish list for these recipients.");
  const event = s.groupEvents.find((e) => e.id === list?.groupEventId);
  return {
    listId: list?.id,
    listName: list?.name,
    listOwnerNames: list?.ownerIds.map(
      (id) => s.people.find((p) => p.id === id)?.name ?? "Recipient",
    ),
    eventId: event?.id,
    eventName: event?.name,
  };
}
/** Personal occasions are independent from wish-list allocations. */
export function validateIdeaOccasion(s: State, a: Actor, value: string | null) {
  if (!spendingAvailable() || !spendingSettings(s, a).enabled)
    fail(403, "Enable spending tracking first.");
  if (value && !spendingView(s, a).occasions.some((o) => o.id === value))
    fail(404, "Personal occasion not available.");
}
export function occasionAssignmentPreview(s: State, a: Actor, raw: unknown) {
  const q = z.object({ item: id, occasion: id }).parse(raw);
  validateIdeaOccasion(s, a, q.occasion);
  const item = s.items.find(
    (i) =>
      i.id === q.item &&
      i.creatorId === a.id &&
      !i.listId &&
      itemVisible(s, a, i),
  );
  if (!item) fail(404, "Gift idea not available.");
  const itemIds = new Set([
    item.id,
    ...s.items.filter((i) => i.parentItemId === item.id).map((i) => i.id),
  ]);
  const reservations = new Set(
    s.reservations
      .filter((r) => itemIds.has(r.itemId) && r.buyerId === a.id)
      .map((r) => r.id),
  );
  const records = s.spendingRecords.filter(
    (r) =>
      r.ownerId === a.id &&
      !r.occasionId &&
      !r.sourceId &&
      !r.voided &&
      (reservations.has(r.reservationId ?? "") ||
        s.monetaryPlans.some(
          (p) =>
            p.id === r.monetaryPlanId &&
            itemIds.has(p.itemId) &&
            p.ownerId === a.id,
        )) &&
      (r.kind === "plan" || r.kind === "purchase"),
  );
  const refunds = s.spendingRecords.filter(
    (r) =>
      r.kind === "refund" &&
      r.ownerId === a.id &&
      records.some((p) => p.id === r.sourceId),
  );
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        a.id,
        q,
        item.revision,
        [...records, ...refunds].map((r) => [r.id, r.revision]).sort(),
      ]),
    )
    .digest("hex");
  return {
    token,
    records: records.map((r) => ({
      id: r.id,
      revision: r.revision,
      title: r.title,
      kind: r.kind,
      amountCents: r.amountCents,
    })),
  };
}
export function applyIdeaOccasion(
  s: State,
  a: Actor,
  item: State["items"][number],
  p: {
    spendingOccasionId?: string | null;
    applyOccasionToExisting?: boolean;
    occasionAssignmentToken?: string;
  },
  reviewedState: State = s,
) {
  if (p.spendingOccasionId === undefined) return;
  if (item.listId || item.creatorId !== a.id)
    fail(403, "Only the idea creator can organize its spending.");
  if (
    p.spendingOccasionId === item.spendingOccasionId &&
    !p.applyOccasionToExisting
  )
    return;
  validateIdeaOccasion(s, a, p.spendingOccasionId);
  if (p.applyOccasionToExisting && p.spendingOccasionId) {
    const preview = occasionAssignmentPreview(reviewedState, a, {
      item: item.id,
      occasion: p.spendingOccasionId,
    });
    if (preview.token !== p.occasionAssignmentToken)
      fail(409, "Review the affected plans and purchases again before saving.");
    const affected = new Set(preview.records.map((r) => r.id));
    for (const r of s.spendingRecords)
      if (
        affected.has(r.id) ||
        (r.ownerId === a.id &&
          r.kind === "refund" &&
          affected.has(r.sourceId ?? ""))
      ) {
        r.occasionId = p.spendingOccasionId;
        touch(r, a, "Assigned personal occasion from gift idea");
      }
  }
  item.spendingOccasionId = p.spendingOccasionId;
}

/** A revision-bound review of the exact records an idea assignment will change. */
export function spendingAssignmentPreview(s: State, a: Actor, raw: unknown) {
  if (raw && typeof raw === "object" && "occasion" in raw)
    return occasionAssignmentPreview(s, a, raw);
  const q = z
    .object({
      item: id,
      list: id.optional(),
      allocations: allocationsInput.optional(),
    })
    .parse(raw);
  if (!spendingAvailable() || !spendingSettings(s, a).enabled)
    fail(403, "Enable spending tracking first.");
  const item = s.items.find(
    (i) =>
      i.id === q.item &&
      i.creatorId === a.id &&
      !i.listId &&
      itemVisible(s, a, i),
  );
  if (!item) fail(404, "Gift idea not available.");
  if (q.allocations) allocationContext(s, a, q.allocations, item.recipientIds);
  else listContext(s, a, q.list ?? null, item.recipientIds);
  const members = [
    item,
    ...s.items.filter((child) => child.parentItemId === item.id),
  ];
  const itemIds = new Set(members.map((member) => member.id));
  const reservations = new Set(
    s.reservations
      .filter((r) => itemIds.has(r.itemId) && r.buyerId === a.id)
      .map((r) => r.id),
  );
  const records = s.spendingRecords.filter(
    (r) =>
      r.ownerId === a.id &&
      (q.allocations
        ? recordAllocations(r).some(
            (v) =>
              !v.listId &&
              !v.eventId &&
              q.allocations!.some(
                (next) => next.recipientId === v.recipientId && next.listId,
              ),
          )
        : !recordAllocations(r).some((v) => v.listId || v.eventId)) &&
      !r.eventId &&
      (reservations.has(r.reservationId ?? "") ||
        s.monetaryPlans.some(
          (p) =>
            p.id === r.monetaryPlanId &&
            itemIds.has(p.itemId) &&
            p.ownerId === a.id,
        )) &&
      !r.sourceId &&
      (r.kind === "plan" || (r.kind === "purchase" && !r.voided)),
  );
  const refunds = s.spendingRecords.filter(
    (r) =>
      r.kind === "refund" &&
      r.ownerId === a.id &&
      records.some((record) => record.id === r.sourceId),
  );
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        a.id,
        q,
        members.map((member) => [member.id, member.revision]).sort(),
        [...records, ...refunds].map((r) => [r.id, r.revision]).sort(),
      ]),
    )
    .digest("hex");
  return {
    token,
    records: records.map((r) => ({
      id: r.id,
      revision: r.revision,
      title: r.title,
      kind: r.kind,
      amountCents: r.amountCents,
      voided: r.voided,
    })),
  };
}
export function assignIdeaSpending(
  s: State,
  a: Actor,
  itemId: string,
  listId: string | undefined,
  token?: string,
  allocations?: unknown,
) {
  // List organization remains available without tracking; saved finances stay untouched.
  if (!spendingAvailable() || !spendingSettings(s, a).enabled) return;
  const preview = spendingAssignmentPreview(s, a, {
    item: itemId,
    list: listId,
    allocations,
  });
  if (token !== preview.token)
    fail(409, "Review the affected plans and purchases again before saving.");
  const item = s.items.find((i) => i.id === itemId)!;
  const context = allocations
    ? { allocations: allocationContext(s, a, allocations, item.recipientIds) }
    : listContext(s, a, listId ?? null, item.recipientIds);
  const affected = new Set(preview.records.map((r) => r.id));
  for (const r of s.spendingRecords) {
    if (
      affected.has(r.id) ||
      (r.kind === "refund" &&
        r.ownerId === a.id &&
        affected.has(r.sourceId ?? ""))
    ) {
      if ("allocations" in context) {
        r.allocations = recordAllocations(r).map((v) => {
          const next = context.allocations.find(
            (n) => n.recipientId === v.recipientId,
          );
          return !v.listId && !v.eventId && next?.listId
            ? { ...next, share: v.share }
            : v;
        });
      } else Object.assign(r, context);
      touch(r, a, "Assigned spending from gift idea");
    }
  }
}

/** Share the creator's reviewed list organization between the editor and focused dialog. */
export function applyIdeaAssignments(
  s: State,
  a: Actor,
  item: Item,
  p: {
    recipientIds?: string[];
    spendingListId?: string | null;
    spendingAllocations?: SpendingAllocation[];
    spendingAssignmentToken?: string;
  },
) {
  if (p.spendingListId === undefined && p.spendingAllocations === undefined)
    return;
  if (item.listId) {
    if (
      p.spendingAllocations ||
      (p.spendingListId !== undefined &&
        p.spendingListId !== item.spendingListId)
    )
      fail(400, "Wish-list items use their source list.");
    return;
  }
  if (item.creatorId !== a.id)
    fail(403, "Only the idea creator can change its planned lists.");
  if (
    p.spendingListId !== undefined &&
    p.spendingListId !== item.spendingListId
  ) {
    if (p.spendingListId)
      listContext(s, a, p.spendingListId, p.recipientIds ?? item.recipientIds);
    if (
      p.spendingListId &&
      (!p.recipientIds ||
        [...p.recipientIds].sort().join() ===
          [...item.recipientIds].sort().join())
    )
      assignIdeaSpending(
        s,
        a,
        item.id,
        p.spendingListId,
        p.spendingAssignmentToken,
      );
  }
  if (
    (!p.recipientIds || p.recipientIds.join() === item.recipientIds.join()) &&
    p.spendingAllocations &&
    (p.spendingListId == null || p.spendingListId === item.spendingListId) &&
    sameAllocationChoices(p.spendingAllocations, ideaAllocationChoices(item))
  ) {
    delete p.spendingAllocations;
    // Preserve legacy scalar defaults when a client resends equivalent choices.
    delete p.spendingListId;
  }
  if (p.spendingAllocations) {
    p.spendingAllocations = allocationContext(
      s,
      a,
      p.spendingAllocations,
      p.recipientIds ?? item.recipientIds,
    );
    if (
      !sameAllocationChoices(
        p.spendingAllocations,
        ideaAllocationChoices(item),
      ) &&
      p.spendingAllocations.some((value) => value.listId) &&
      (!p.recipientIds || p.recipientIds.join() === item.recipientIds.join())
    )
      assignIdeaSpending(
        s,
        a,
        item.id,
        undefined,
        p.spendingAssignmentToken,
        p.spendingAllocations,
      );
  }
  if (p.spendingListId !== undefined) item.spendingListId = p.spendingListId;
  if (p.spendingAllocations !== undefined)
    item.spendingAllocations = p.spendingAllocations;
}

// Called only inside the domain transaction. Importing legacy status never invents cost or dates.
export function syncSpending(s: State, a: Actor) {
  if (!spendingAvailable()) return;
  if (!spendingSettings(s, a).enabled) return;
  syncMonetarySpending(s, a);
  for (const r of s.reservations.filter((r) => r.buyerId === a.id)) {
    let plan = s.spendingRecords.find(
      (p) =>
        p.reservationId === r.id &&
        p.kind === "plan" &&
        !p.sourceId &&
        p.ownerId === a.id,
    );
    if (!plan) {
      plan = snapshot(s, a, r);
      s.spendingRecords.push(plan);
    }
    const remaining = r.quantity - r.purchased;
    if (r.poolTotalCents !== undefined && r.quantity > 0) {
      const estimate = Math.round((r.poolTotalCents * remaining) / r.quantity);
      if (plan.amountCents !== estimate) {
        plan.amountCents = estimate;
        plan.revision++;
      }
      plan.unitEstimateCents = r.poolTotalCents / r.quantity;
      plan.estimateUsesRangeMaximum = false;
    }
    if (remaining !== plan.quantity) {
      plan.amountCents =
        plan.unitEstimateCents == null
          ? null
          : Math.round(plan.unitEstimateCents * remaining);
      plan.quantity = remaining;
      plan.revision++;
    }
    plan.voided = remaining === 0;
    const tracked = s.spendingRecords
      .filter(
        (p) => p.reservationId === r.id && p.kind === "purchase" && !p.voided,
      )
      .reduce((n, p) => n + p.quantity, 0);
    if (r.purchased > tracked)
      s.spendingRecords.push({
        ...plan,
        ...stamp(),
        kind: "purchase",
        quantity: r.purchased - tracked,
        amountCents: null,
        date: null,
        voided: false,
        sharing: "private",
        connectionId: undefined,
        history: [],
      });
  }
}
export function syncContributionOffers(s: State) {
  reconcileOffers(s);
  if (!spendingAvailable()) return;
  for (const o of s.contributionOffers) {
    if (!spendingSettings(s, { id: o.userId, name: "", email: "" }).enabled)
      continue;
    const sourceId = o.contributionId ?? o.id;
    let entry = s.spendingRecords.find(
      (r) => r.sourceId === sourceId && r.ownerId === o.userId,
    );
    if (!entry && o.status !== "cancelled") {
      entry = {
        ...stamp(),
        ownerId: o.userId,
        sourceId,
        contributionOfferId: o.status === "open" ? o.id : undefined,
        reservationId: o.reservationId,
        title: o.titleSnapshot,
        recipientIds: [...o.recipientIds],
        recipientNames: [...o.recipientNames],
        listId: o.listId,
        listName: o.listName,
        eventId: o.eventId,
        eventName: o.eventName,
        quantity: 0,
        amountCents: o.amountCents,
        date: null,
        planningYear: new Date(o.createdAt).getFullYear(),
        kind: "plan",
        sharing: "private",
        splits: o.recipientIds.map(() => 1),
        history: [],
      };
      s.spendingRecords.push(entry);
    }
    if (entry && o.status !== "accepted") {
      if (
        entry.amountCents !== o.amountCents ||
        !!entry.voided !== (o.status === "cancelled")
      )
        entry.revision++;
      entry.amountCents = o.amountCents;
      entry.voided = o.status === "cancelled";
    }
  }
}
export function syncContributions(
  s: State,
  shareSources: readonly string[] = [],
) {
  syncContributionOffers(s);
  if (!spendingAvailable()) return;
  for (const c of s.contributions) {
    const reservation = s.reservations.find((r) => r.id === c.reservationId);
    if (!reservation) continue;
    for (const owner of [c.userId, reservation.buyerId]) {
      const actor = { id: owner, name: "", email: "" };
      if (!spendingSettings(s, actor).enabled) continue;
      const receiving = owner === reservation.buyerId;
      let entry = s.spendingRecords.find(
        (r) => r.sourceId === c.id && r.ownerId === owner,
      );
      if (receiving && c.status !== "received") continue;
      if (!entry) {
        entry = {
          ...snapshot(s, actor, reservation),
          sourceId: c.id,
          quantity: 0,
          amountCents: c.amountCents,
          history: [],
          sharing: "private",
        };
        s.spendingRecords.push(entry);
        if (
          shareSources.includes(c.id) &&
          c.createdAt >= spendingSettings(s, actor).createdAt
        )
          autoShare(s, actor, entry);
      }
      if (entry.contributionOfferId) {
        delete entry.contributionOfferId;
        if (c.createdAt >= spendingSettings(s, actor).createdAt)
          autoShare(s, actor, entry);
      }
      entry.kind = receiving
        ? "refund"
        : c.status === "pledged"
          ? "plan"
          : "contribution";
      entry.date = (receiving ? c.receivedAt : c.sentAt)?.slice(0, 10) ?? null;
      entry.amountCents = c.amountCents;
      entry.voided = c.status === "cancelled";
      for (const ret of c.returns ?? []) {
        const relevant = receiving || ret.status === "received";
        let refund = s.spendingRecords.find(
          (v) => v.contributionReturnId === ret.id && v.ownerId === owner,
        );
        if (!relevant && !refund) continue;
        if (!refund) {
          refund = {
            ...entry,
            ...stamp(),
            sourceId: ret.id,
            contributionId: c.id,
            contributionReturnId: ret.id,
            history: [],
            quantity: 0,
          };
          s.spendingRecords.push(refund);
        }
        refund.kind = receiving ? "contribution" : "refund";
        refund.amountCents = ret.amountCents;
        refund.date = receiving ? ret.date : (ret.receivedDate ?? null);
        refund.voided = ret.status === "voided" || !relevant;
      }
    }
  }
}

/** Reconcile offline purchase-status changes before displaying a restored tracker. */
export function reconcileSpending(s: State, a: Actor): boolean {
  if (!spendingAvailable()) return false;
  const before = JSON.stringify(s.spendingRecords);
  syncSpending(s, a);
  const c = connection(s, a);
  if (active(s, c)) {
    const partner = c.users.find((user) => user !== a.id)!;
    syncSpending(s, { id: partner, name: "", email: "" });
  }
  syncContributions(s);
  return before !== JSON.stringify(s.spendingRecords);
}

export function spendingView(s: State, a: Actor): SpendingView {
  if (!spendingAvailable()) fail(404, "Spending is unavailable.");
  const settings = spendingSettings(s, a);
  const c = connection(s, a);
  const allowed = settings.enabled
    ? s.spendingRecords.filter((r) => r.ownerId === a.id || shared(s, r, c))
    : [];
  const records = allowed.map((r) => ({
    ...r,
    givenQuantity: r.ownerId === a.id ? r.givenQuantity : undefined,
    inHandQuantity:
      r.ownerId === a.id
        ? r.reservationId
          ? s.reservations.find(
              (v) => v.id === r.reservationId && v.buyerId === a.id,
            )?.inHandQuantity
          : r.inHandQuantity
        : undefined,
    connectionId: shared(s, r, c) ? r.connectionId : undefined,
    sharing: shared(s, r, c) ? r.sharing : ("private" as const),
    promisedCents:
      r.kind === "plan" && !r.sourceId
        ? s.contributions
            .filter(
              (c) =>
                c.reservationId === r.reservationId && c.status !== "cancelled",
            )
            .reduce((n, c) => n + netContribution(c), 0)
        : undefined,
    canEdit:
      !r.contributionOfferId &&
      !r.contributionReturnId &&
      !s.contributions.some((c) => c.id === r.sourceId) &&
      editable(s, a, r),
    canShare:
      !r.contributionOfferId &&
      r.ownerId === a.id &&
      active(s, c) &&
      !protectedRecord(s, r, c),
    protected: protectedRecord(s, r, c),
    canAssignList: canAssignList(s, r),
    payerName: name(s, r.ownerId),
    history: r.history.map((h) => ({
      ...h,
      description: `${name(s, h.actorId)}: ${h.description}`,
    })),
  }));
  return {
    settings,
    connection: c
      ? { ...c, rules: { [a.id]: c.rules[a.id] ?? [] } }
      : undefined,
    partnerName: c
      ? name(
          s,
          c.users.find((u) => u !== a.id)!,
        )
      : undefined,
    records,
    occasions: s.spendingOccasions.filter(
      (o) => o.ownerId === a.id || (active(s, c) && o.connectionId === c.id),
    ),
    budgets: s.spendingBudgets.filter((b) =>
      b.connectionId
        ? active(s, c) && b.connectionId === c.id
        : b.ownerId === a.id,
    ),
  };
}
export function spendingCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
): unknown {
  if (!spendingAvailable()) fail(404, "Spending is unavailable.");
  const b = raw as any;
  if (action === "spending.settings") {
    const p = z
      .object({ enabled: z.boolean(), summaries: z.boolean() })
      .parse(b);
    let setting = s.spendingSettings.find((v) => v.userId === a.id);
    if (!setting) {
      setting = { ...stamp(), userId: a.id, ...p };
      s.spendingSettings.push(setting);
    } else Object.assign(setting, p, { revision: setting.revision + 1 });
    delete setting.enabledSource;
    if (!p.enabled) {
      const c = connection(s, a);
      if (c) {
        c.resumed = c.resumed.filter((u) => u !== a.id);
        c.editing = [];
        c.revision++;
      }
    }
    syncSpending(s, a);
    syncContributions(s);
    return { ok: true };
  }
  if (!spendingSettings(s, a).enabled)
    fail(403, "Turn on spending tracking first.");
  if (action === "spending.connect") {
    const p = z.object({ userId: accountId }).parse(b);
    const person = s.people.find(
      (p2) => p2.userId === p.userId && personVisible(s, a, p2),
    );
    if (!person || p.userId === a.id) fail(404, "Person not available.");
    if (
      connection(s, a) ||
      s.spendingConnections.some(
        (c) => c.status !== "ended" && c.users.includes(p.userId),
      )
    )
      fail(409, "One of you already has a spending connection.");
    s.spendingConnections.push({
      ...stamp(),
      users: [a.id, p.userId],
      status: "pending",
      editing: [],
      resumed: [a.id],
      rules: {},
    });
    return { ok: true };
  }
  if (action === "spending.connection") {
    const p = z
      .object({
        id,
        revision: z.number(),
        operation: z.enum([
          "accept",
          "disconnect",
          "resume",
          "edit-on",
          "edit-off",
          "rules",
        ]),
        rules: z.array(z.string()).optional(),
      })
      .parse(b);
    const c = connection(s, a);
    if (!c || c.id !== p.id) fail(404, "Connection not found.");
    revision(c, p);
    if (p.operation === "accept") {
      if (c.status !== "pending" || c.users[1] !== a.id)
        fail(403, "Only the invited person can accept.");
      c.status = "active";
      c.resumed = [...c.users];
    }
    if (p.operation === "disconnect") {
      c.status = "ended";
      c.editing = [];
      c.resumed = [];
    }
    if (p.operation === "resume" && !c.resumed.includes(a.id))
      c.resumed.push(a.id);
    if (p.operation === "edit-on" && !c.editing.includes(a.id))
      c.editing.push(a.id);
    if (p.operation === "edit-off") c.editing = [];
    if (p.operation === "rules") {
      const allowed = [
        ...s.people
          .filter((v) => personVisible(s, a, v))
          .map((v) => "person:" + v.id),
        ...s.groupEvents
          .filter((e) =>
            s.groups.some(
              (g) => g.id === e.groupId && g.memberIds.includes(a.id),
            ),
          )
          .map((e) => "event:" + e.id),
        ...s.spendingOccasions
          .filter((o) => o.ownerId === a.id || o.connectionId === c.id)
          .map((o) => "occasion:" + o.id),
      ];
      if (p.rules?.some((r) => !allowed.includes(r)))
        fail(400, "Choose an available person or occasion.");
      c.rules[a.id] = p.rules ?? [];
    }
    c.revision++;
    return { ok: true };
  }
  if (action === "spending.occasion") {
    const p = z
      .object({
        name: z.string().trim().min(1).max(150),
        shared: z.boolean().default(false),
      })
      .parse(b);
    const c = connection(s, a);
    if (p.shared && !active(s, c))
      fail(403, "Connect your spending partner first.");
    const o = {
      ...stamp(),
      ownerId: a.id,
      name: p.name,
      connectionId: p.shared ? c!.id : undefined,
    };
    s.spendingOccasions.push(o);
    return o;
  }
  if (action === "spending.budget") {
    const p = z
      .object({
        id: id.optional(),
        scope: z.string().max(250),
        year: year.nullable(),
        amountCents: cents,
        shared: z.boolean(),
      })
      .parse(b);
    const c = connection(s, a);
    if (p.shared && !active(s, c))
      fail(403, "Connect your spending partner first.");
    const valid = [
      "all",
      ...s.people
        .filter((v) => personVisible(s, a, v))
        .map((v) => "person:" + v.id),
      ...s.lists
        .filter(
          (l) =>
            l.ownerIds.some((id) =>
              s.people.some(
                (q) =>
                  q.id === id &&
                  (q.userId === a.id || q.guardians.includes(a.id)),
              ),
            ) ||
            l.groupIds.some((id) =>
              s.groups.some((g) => g.id === id && g.memberIds.includes(a.id)),
            ),
        )
        .map((l) => "list:" + l.id),
      ...s.groupEvents
        .filter((e) =>
          s.groups.some(
            (g) => g.id === e.groupId && g.memberIds.includes(a.id),
          ),
        )
        .map((e) => "event:" + e.id),
      ...spendingView(s, a).occasions.map((o) => "occasion:" + o.id),
    ];
    if (p.scope.split("|").some((k) => !valid.includes(k)))
      fail(400, "Choose an available budget scope.");
    const budget = s.spendingBudgets.find(
      (v) =>
        (!p.id || v.id === p.id) &&
        v.scope === p.scope &&
        v.year === p.year &&
        (p.shared
          ? v.connectionId === c!.id
          : !v.connectionId && v.ownerId === a.id),
    );
    if (p.id && !budget) fail(404, "Budget not found.");
    if (budget) {
      revision(budget, b);
      budget.amountCents = p.amountCents;
      budget.revision++;
    } else
      s.spendingBudgets.push({
        ...stamp(),
        ownerId: a.id,
        connectionId: p.shared ? c!.id : undefined,
        scope: p.scope,
        year: p.year,
        amountCents: p.amountCents,
      });
    return { ok: true };
  }
  if (action === "spending.update-purchase") {
    const p = z
      .object({
        reservationId: id,
        reservationRevision: z.number().int(),
        purchased: z.number().int().min(0).max(999),
        records: z
          .array(
            z.object({
              id,
              revision: z.number().int(),
              amountCents: cents.nullable(),
              date: date.nullable(),
              planningYear: year,
              splits: z.array(z.number().min(0).max(1000000)).min(1),
              allocations: allocationsInput.optional(),
              listId: id.nullable().optional(),
              occasionId: id.nullable().optional(),
            }),
          )
          .max(1000),
      })
      .parse(b);
    // Validate and execute on an isolated copy so a stale detail never leaves status changed.
    const draft = structuredClone(s);
    const reservation =
      draft.reservations.find(
        (r) => r.id === p.reservationId && r.buyerId === a.id,
      ) ?? fail(404, "Reservation not available.");
    revision(reservation, { revision: p.reservationRevision });
    if (new Set(p.records.map((r) => r.id)).size !== p.records.length)
      fail(400, "Choose each purchase once.");
    for (const values of p.records) {
      const record = draft.spendingRecords.find(
        (r) =>
          r.id === values.id &&
          r.reservationId === reservation.id &&
          r.kind === "purchase" &&
          !r.voided,
      );
      if (!record) fail(404, "Purchase not available.");
      spendingCommand(draft, a, "spending.record", values);
    }
    command(draft, a, "reservations.update", {
      id: reservation.id,
      revision: reservation.revision,
      quantity: reservation.quantity,
      purchased: p.purchased,
    });
    syncSpending(draft, a);
    Object.assign(s, draft);
    return { ok: true };
  }
  if (action === "spending.purchase") {
    const p = z
      .object({
        expectedListMode: z
          .enum(["surprise", "transparent", "after-giving"])
          .optional(),
        reservationId: id.optional(),
        itemId: id.optional(),
        itemRevision: z.number().int().optional(),
        ordinary: z.boolean().optional(),
        exchangeId: id.optional(),
        giverId: id.optional(),
        exchangeRecipientId: id.optional(),
        allocations: allocationsInput.optional(),
        listId: id.nullable().optional(),
        title: z.string().trim().min(1).max(200),
        recipientIds: z.array(id).min(1).max(20),
        amountCents: cents.nullable(),
        date: date.nullable(),
        quantity: z.number().int().min(1).max(999).default(1),
        occasionId: id.nullable().optional(),
        eventId: id.optional(),
        payerId: accountId.optional(),
        keepPrivate: z.boolean().default(false),
        planRevision: z.number().int().optional(),
      })
      .parse(b);
    if (p.itemId && p.reservationId) fail(400, "Choose one purchase source.");
    const sourceItem = p.itemId
      ? s.items.find((i) => i.id === p.itemId && itemVisible(s, a, i))
      : undefined;
    if (sourceItem?.monetary)
      fail(400, "Record money and gift cards from their gift plan in Buying.");
    if (p.itemId) {
      if (!sourceItem || !canShop(s, a, sourceItem))
        fail(404, "This gift is not available for purchase.");
      revision(sourceItem, { revision: p.itemRevision });
      if (
        s.reservations.some(
          (r) =>
            r.itemId === p.itemId &&
            r.buyerId === a.id &&
            r.quantity > r.purchased,
        )
      )
        fail(409, "Choose your existing reservation for this gift.");
    }
    const c = connection(s, a);
    let base: SpendingRecord | undefined;
    let reservation = p.reservationId
      ? s.reservations.find((r) => r.id === p.reservationId)
      : undefined;
    if (p.reservationId) {
      base = s.spendingRecords.find(
        (r) =>
          r.reservationId === p.reservationId &&
          r.kind === "plan" &&
          !r.sourceId &&
          r.ownerId === reservation?.buyerId,
      );
      if (!reservation || !base || !editable(s, a, base))
        fail(404, "Reservation not available.");
      revision(base, { revision: p.planRevision });
      if (p.quantity > reservation.quantity - reservation.purchased)
        fail(409, "Refresh to see how many still need buying.");
    }
    if (
      p.recipientIds.some(
        (id) => !s.people.some((q) => q.id === id && personVisible(s, a, q)),
      )
    )
      fail(400, "Choose available recipients.");
    if (
      p.occasionId &&
      !spendingView(s, a).occasions.some((o) => o.id === p.occasionId)
    )
      fail(404, "Occasion not available.");
    if (
      p.eventId &&
      !s.groupEvents.some(
        (e) =>
          e.id === p.eventId &&
          s.groups.some(
            (g) => g.id === e.groupId && g.memberIds.includes(a.id),
          ),
      )
    )
      fail(404, "Event not available.");
    const payer = p.payerId ?? a.id;
    if (p.keepPrivate && payer !== a.id)
      fail(403, "Purchases recorded for your partner must stay shared.");
    if (
      payer !== a.id &&
      !(
        active(s, c) &&
        c.users.includes(payer) &&
        c.users.every((u) => c.editing.includes(u)) &&
        base &&
        shared(s, base, c)
      )
    )
      fail(403, "You cannot record a purchase for that payer.");
    const sourceReservationItem = s.items.find(
      (i) => i.id === reservation?.itemId,
    );
    const assignment = p.allocations
      ? {
          allocations: allocationContext(
            s,
            a,
            p.allocations,
            base?.recipientIds ?? sourceItem?.recipientIds ?? p.recipientIds,
            base ? recordAllocations(base) : undefined,
          ),
          listId: undefined,
          listName: undefined,
          listOwnerNames: undefined,
          eventId: undefined,
          eventName: undefined,
        }
      : p.listId !== undefined
        ? listContext(
            s,
            a,
            p.listId,
            base?.recipientIds ?? sourceItem?.recipientIds ?? p.recipientIds,
          )
        : undefined;
    if (assignment && (sourceItem?.listId || sourceReservationItem?.listId))
      fail(400, "This purchase uses the wish list of its linked gift.");
    if (sourceItem) {
      const created = command(s, a, "reservations.create", {
        stockAcknowledged: true,
        expectedListMode: p.expectedListMode,
        itemId: sourceItem.id,
        ordinary: p.ordinary,
        exchangeId: p.exchangeId,
        giverId: p.giverId,
        exchangeRecipientId: p.exchangeRecipientId,
        quantity: p.quantity,
      }) as { id: string };
      p.reservationId = created.id;
      reservation = s.reservations.find((r) => r.id === created.id)!;
      base = s.spendingRecords.find(
        (r) =>
          r.reservationId === created.id && r.kind === "plan" && !r.sourceId,
      )!;
    }
    if (reservation) {
      const item = s.items.find((i) => i.id === reservation.itemId);
      if (!item || !itemVisible(s, a, item) || !canShop(s, a, item))
        fail(403, "This gift is not available for purchase.");
      // The delegated operation retains source authorization; only buyer identity changes for this command.
      buyingCommand(
        s,
        { ...a, id: reservation.buyerId },
        "reservations.update",
        {
          id: reservation.id,
          revision: reservation.revision,
          quantity: reservation.quantity,
          purchased: reservation.purchased + p.quantity,
        },
        a,
      );
    }
    const r: SpendingRecord = {
      ...stamp(),
      ownerId: payer,
      inHandQuantity: p.reservationId ? undefined : 0,
      title: base?.title ?? p.title,
      recipientIds: base?.recipientIds ?? p.recipientIds,
      recipientNames:
        base?.recipientNames ??
        p.recipientIds.map((id) => s.people.find((q) => q.id === id)!.name),
      quantity: p.quantity,
      amountCents: p.amountCents,
      date: p.date,
      planningYear: new Date().getFullYear(),
      kind: "purchase",
      allocations: base?.allocations,
      splits: p.allocations
        ? (base?.recipientIds ?? p.recipientIds).map(
            (id) => p.allocations!.find((v) => v.recipientId === id)!.share,
          )
        : (base?.splits ?? p.recipientIds.map(() => 1)),
      sharing: "private",
      history: [
        {
          actorId: a.id,
          at: new Date().toISOString(),
          description: "Recorded purchase",
        },
      ],
      reservationId: p.reservationId,
      listId: base?.listId,
      listName: base?.listName,
      listOwnerNames: base?.listOwnerNames,
      eventName:
        base?.eventName ?? s.groupEvents.find((e) => e.id === p.eventId)?.name,
      eventId: base?.eventId ?? p.eventId,
      occasionId:
        p.occasionId === null ? undefined : (p.occasionId ?? base?.occasionId),
      protected: base?.protected,
    };
    if (assignment) {
      Object.assign(r, assignment);
      if (
        (p.listId === null ||
          (p.allocations && !p.allocations.some((v) => v.listId))) &&
        p.eventId
      ) {
        r.eventId = p.eventId;
        r.eventName = s.groupEvents.find((e) => e.id === p.eventId)?.name;
        if (r.allocations)
          r.allocations = r.allocations.map((v) => ({
            ...v,
            eventId: r.eventId,
            eventName: r.eventName,
          }));
      }
    }
    if (!p.keepPrivate && sourceItem) {
      autoShare(s, a, r);
    } else if (!p.keepPrivate && base && shared(s, base, c)) {
      r.connectionId = c!.id;
      r.sharing = base.ownerId === payer ? base.sharing : "explicit";
      r.rule = base.ownerId === payer ? base.rule : undefined;
    } else if (!base && !p.keepPrivate) autoShare(s, a, r);
    s.spendingRecords.push(r);
    if (reservation) syncSpending(s, { ...a, id: reservation.buyerId });
    return { id: r.id };
  }
  const r = s.spendingRecords.find((r) => r.id === b.id);
  if (!r || !editable(s, a, r)) fail(404, "Spending record not found.");
  revision(r, b);
  if (r.contributionOfferId)
    fail(400, "Update contribution offers from Buying.");
  if (action === "spending.record") {
    if (
      r.contributionReturnId ||
      s.contributions.some((c) => c.id === r.sourceId)
    )
      fail(400, "Update contributions from Buying.");
    const p = z
      .object({
        amountCents: cents.nullable(),
        date: date.nullable(),
        planningYear: year,
        allocations: allocationsInput.optional(),
        listId: id.nullable().optional(),
        occasionId: id.nullable().optional(),
        splits: z.array(z.number().min(0).max(1000000)).min(1),
      })
      .parse(b);
    if (
      p.splits.length !== r.recipientIds.length ||
      !p.splits.some((v) => v > 0)
    )
      fail(400, "Enter a split for every recipient.");
    if (p.occasionId !== undefined) {
      if (r.ownerId !== a.id)
        fail(403, "Only the purchase owner can assign its personal occasion.");
      validateIdeaOccasion(s, a, p.occasionId);
    }
    const { listId, occasionId, ...values } = p;
    if ((listId !== undefined || p.allocations) && !canAssignList(s, r))
      fail(400, "This record uses the wish list of its linked gift.");
    const assignment = p.allocations
      ? {
          allocations: allocationContext(
            s,
            a,
            p.allocations,
            r.recipientIds,
            recordAllocations(r),
          ),
          listId: undefined,
          listName: undefined,
          listOwnerNames: undefined,
          eventId: undefined,
          eventName: undefined,
        }
      : listId !== undefined
        ? {
            ...listContext(s, a, listId, r.recipientIds),
            allocations: undefined,
          }
        : undefined;
    const updates = {
      ...values,
      ...assignment,
      ...(occasionId !== undefined
        ? { occasionId: occasionId ?? undefined }
        : {}),
    };
    if (r.monetaryPlanId) {
      const plan = s.monetaryPlans.find((p) => p.id === r.monetaryPlanId);
      if (r.kind === "plan" && p.amountCents !== r.amountCents)
        fail(400, "Change the planned gift value in Buying.");
      if (plan && r.kind === "purchase") {
        plan.costCents = p.amountCents;
        plan.revision++;
      }
    }
    const before = r.amountCents;
    const changes = Object.fromEntries(
      Object.keys(updates)
        .filter(
          (key) =>
            JSON.stringify((r as any)[key]) !==
            JSON.stringify((updates as any)[key]),
        )
        .map((key) => [
          key,
          { before: (r as any)[key], after: (updates as any)[key] },
        ]),
    );
    if (r.kind === "plan" && !r.sourceId)
      r.unitEstimateCents =
        p.amountCents === null ? null : p.amountCents / Math.max(1, r.quantity);
    if (r.kind === "plan" && before !== p.amountCents)
      r.estimateUsesRangeMaximum = false;
    Object.assign(r, updates);
    if (r.allocations)
      r.allocations = r.allocations.map((v) => ({
        ...v,
        share: r.splits[r.recipientIds.indexOf(v.recipientId)],
      }));
    if (assignment || r.allocations || occasionId !== undefined)
      for (const child of s.spendingRecords.filter(
        (v) => v.kind === "refund" && v.sourceId === r.id,
      )) {
        Object.assign(child, assignment, {
          allocations: r.allocations,
          splits: [...r.splits],
          ...(occasionId !== undefined ? { occasionId: r.occasionId } : {}),
        });
        touch(child, a, "Updated wish-list assignment with purchase");
      }
    touch(
      r,
      a,
      `Updated purchase details; amount from ${before === null ? "unknown" : (before / 100).toFixed(2)} to ${p.amountCents === null ? "unknown" : (p.amountCents / 100).toFixed(2)}`,
    );
    r.history[r.history.length - 1].changes = changes;
    return { ok: true };
  }
  if (action === "spending.share") {
    if (r.ownerId !== a.id) fail(403, "Only the payer can change sharing.");
    const p = z.object({ shared: z.boolean() }).parse(b);
    const c = connection(s, a);
    if (p.shared && (!active(s, c) || protectedRecord(s, r, c)))
      fail(403, "This gift cannot be shared.");
    r.connectionId = p.shared ? c!.id : undefined;
    r.sharing = p.shared ? "explicit" : "private";
    if (!p.shared)
      for (const child of s.spendingRecords.filter(
        (v) => v.sourceId === r.id,
      )) {
        child.connectionId = undefined;
        child.sharing = "private";
        touch(child, a, "Kept related record private");
      }
    touch(r, a, p.shared ? "Shared spending record" : "Kept record private");
    return { ok: true };
  }
  if (action === "spending.refund") {
    const p = z.object({ amountCents: cents, date }).parse(b);
    if (r.kind !== "purchase")
      fail(400, "Choose a purchase to record a refund.");
    const refund: SpendingRecord = {
      ...r,
      ...stamp(),
      kind: "refund",
      sourceId: r.id,
      amountCents: p.amountCents,
      date: p.date,
      quantity: 0,
      history: [
        {
          actorId: a.id,
          at: new Date().toISOString(),
          description: "Recorded refund",
        },
      ],
    };
    s.spendingRecords.push(refund);
    return { ok: true };
  }
  fail(404, "Spending action not found.");
}

export function registerSpendingReservation(s: State, a: Actor, id: string) {
  if (!spendingAvailable()) return;
  syncSpending(s, a);
  const r = s.spendingRecords.find(
    (p) =>
      p.reservationId === id &&
      p.kind === "plan" &&
      !p.sourceId &&
      p.ownerId === a.id,
  );
  if (r) autoShare(s, a, r);
}

/** Authorize the complete ledger before classifying transfers or applying time filters. */
export function spendingHistory(s: State, a: Actor, raw: unknown) {
  const q = z
    .object({
      shared: z.enum(["true", "false"]).optional(),
      person: id.optional(),
      list: id.optional(),
      event: id.optional(),
      occasion: id.optional(),
      year: z.coerce.number().int().min(1900).max(2200).optional(),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      missingAmounts: z.enum(["actual", "planned"]).optional(),
      item: id.optional(),
      reservation: id.optional(),
      unassigned: z.enum(["true", "false"]).optional(),
    })
    .parse(raw);
  const view = spendingView(s, a);
  const isShared = q.shared === "true";
  const ledger = view.records.filter(
    (r) =>
      !r.voided &&
      (isShared
        ? !!view.connection &&
          r.connectionId === view.connection.id &&
          r.sharing !== "private"
        : r.ownerId === a.id),
  );
  const eventRecipients = new Map<string, Set<string>>();
  for (const allocation of ledger.flatMap(recordAllocations)) {
    if (!allocation.eventId) continue;
    const recipients =
      eventRecipients.get(allocation.eventId) ?? new Set<string>();
    recipients.add(allocation.recipientId);
    eventRecipients.set(allocation.eventId, recipients);
  }
  const targetList = q.list
    ? s.lists.find((l) => l.id === q.list && listVisible(s, a, l))
    : undefined;
  const targetEvent = q.event
    ? s.groupEvents.find(
        (e) =>
          e.id === q.event &&
          s.groups.some(
            (g) => g.id === e.groupId && g.memberIds.includes(a.id),
          ),
      )
    : undefined;
  const sourceMatches = (r: SpendingRecord) =>
    (!q.reservation || r.reservationId === q.reservation) &&
    (!q.item ||
      s.reservations.some(
        (v) => v.id === r.reservationId && v.itemId === q.item,
      ));
  const unassigned = ledger.filter(
    (r) =>
      sourceMatches(r) &&
      r.canEdit &&
      r.canAssignList &&
      !r.occasionId &&
      spendingMatches(r, { person: q.person, year: q.year }) &&
      recordAllocations(r).some(
        (v) =>
          !v.listId &&
          !v.eventId &&
          (!q.person || v.recipientId === q.person) &&
          (!q.list || targetList?.ownerIds.includes(v.recipientId)) &&
          (!q.event || targetEvent?.participantIds.includes(v.recipientId)),
      ),
  );
  const rows = (q.unassigned === "true" ? unassigned : ledger)
    .filter(sourceMatches)
    .filter(
      (r) =>
        q.unassigned === "true" ||
        spendingMatches(r, { ...q, shared: isShared }),
    )
    .filter(
      (r) =>
        !q.missingAmounts ||
        (r.amountCents === null &&
          (q.missingAmounts === "planned"
            ? r.kind === "plan"
            : r.kind !== "plan")),
    )
    .sort(
      (a, b) =>
        (b.date ?? b.createdAt).localeCompare(a.date ?? a.createdAt) ||
        a.id.localeCompare(b.id),
    );
  return {
    records: rows.slice((q.page - 1) * 30, q.page * 30),
    unassignedCount: unassigned.length,
    total: rows.length,
    // Count only matching authorized activity. A refund carries its purchase
    // identity even when that purchase falls outside the selected period.
    giftCount: new Set(
      rows.map((r) =>
        r.reservationId
          ? `reservation:${r.reservationId}`
          : `purchase:${r.kind === "refund" && r.sourceId ? r.sourceId : r.id}`,
      ),
    ).size,
    summary: spendingTotals(rows, q.person, isShared, ledger, {
      ...q,
      shared: isShared,
    }),
    years: [
      ...new Set([
        new Date().getFullYear(),
        new Date().getFullYear() + 1,
        ...ledger.map((r) =>
          r.date ? Number(r.date.slice(0, 4)) : r.planningYear,
        ),
      ]),
    ],
    recipients: [
      ...new Map(
        ledger.flatMap((r) =>
          r.recipientIds.map(
            (id, i) => [id, { id, name: r.recipientNames[i] }] as const,
          ),
        ),
      ).values(),
    ],
    lists: [
      ...new Map(
        ledger
          .flatMap(recordAllocations)
          .filter((r) => r.listId)
          .map((r) => [
            r.listId!,
            {
              id: r.listId!,
              name: r.listName ?? "Previous wish list",
              ownerNames: r.listOwnerNames,
            },
          ]),
      ).values(),
    ],
    events: [
      ...new Map(
        ledger
          .flatMap(recordAllocations)
          .filter((r) => r.eventId)
          .map((r) => [
            r.eventId!,
            {
              id: r.eventId!,
              name: r.eventName ?? "Previous event",
              recipientIds: [...(eventRecipients.get(r.eventId!) ?? [])],
            },
          ]),
      ).values(),
    ],
  };
}

export function syncMonetarySpending(
  s: State,
  a: Actor,
  createdByCommand?: string,
) {
  if (!spendingAvailable() || !spendingSettings(s, a).enabled) return;
  for (const p of (s.monetaryPlans ?? []).filter((p) => p.ownerId === a.id)) {
    const item = s.items.find((i) => i.id === p.itemId);
    for (const kind of ["plan", "purchase"] as const) {
      const amount =
        kind === "plan" ? (p.bought ? 0 : p.plannedCents) : p.costCents;
      const voided =
        kind === "plan"
          ? p.plannedCents === 0 || p.bought
          : !p.bought && p.givenCents === 0;
      let r = s.spendingRecords.find(
        (r) => r.monetaryPlanId === p.id && r.kind === kind,
      );
      if (!r) {
        r = {
          ...stamp(),
          monetaryPlanId: p.id,
          ownerId: a.id,
          title: p.title,
          recipientIds: [...p.recipientIds],
          recipientNames: p.recipientIds.map(
            (id) => s.people.find((v) => v.id === id)?.name ?? "Recipient",
          ),
          quantity: 1,
          amountCents: amount,
          date: null,
          planningYear: new Date().getFullYear(),
          kind,
          listId: p.listId,
          listName: s.lists.find((l) => l.id === p.listId)?.name,
          eventId: s.lists.find((l) => l.id === p.listId)?.groupEventId,
          eventName: s.groupEvents.find(
            (e) =>
              e.id === s.lists.find((l) => l.id === p.listId)?.groupEventId,
          )?.name,
          allocations:
            !p.listId && item?.creatorId === a.id && item.spendingAllocations
              ? allocationContext(
                  s,
                  a,
                  item.spendingAllocations
                    .filter((v) => p.recipientIds.includes(v.recipientId))
                    .map((v) => ({
                      ...v,
                      listId: s.lists.some(
                        (l) =>
                          l.id === v.listId &&
                          listVisible(s, a, l) &&
                          l.ownerIds.includes(v.recipientId),
                      )
                        ? v.listId
                        : null,
                    })),
                  p.recipientIds,
                )
              : undefined,
          sharing: "private",
          splits: p.recipientIds.map((id) =>
            !p.listId && item?.creatorId === a.id
              ? (item.spendingAllocations?.find((v) => v.recipientId === id)
                  ?.share ?? 1)
              : 1,
          ),
          history: [],
          protected:
            !!p.exchangeId || (!p.listId && item?.visibility === "private"),
          voided,
        };
        if (createdByCommand === p.id && p.listId && !p.exchangeId)
          autoShare(s, a, r);
        s.spendingRecords.push(r);
      } else if (r.amountCents !== amount || r.voided !== voided) {
        r.amountCents = amount;
        r.voided = voided;
        touch(r, a, "Updated money or gift-card record");
      }
    }
  }
}
