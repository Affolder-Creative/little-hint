import type { Item, Mode, State } from "../shared/model";
import { fail, touch } from "./domain-common";

/** One-time initialization preserves the promises made by the previous version. */
export function migrateListPolicies(s: State) {
  for (const list of s.lists) list.revealPolicyLocked = list.modeLocked;
  for (const event of s.groupEvents) {
    event.modeLocked = true;
    event.revealPolicyLocked = true;
  }
  const activityItems = new Set([
    ...s.reservations.map((r) => r.itemId),
    ...s.contributionOffers.map((o) => o.itemId),
    ...s.comments.map((c) => c.itemId),
  ]);
  const activityLists = new Set(
    s.items
      .filter((i) => i.listId && activityItems.has(i.id))
      .map((i) => i.listId!),
  );
  for (const event of s.groupEvents) {
    const lists = s.lists.filter((l) => l.groupEventId === event.id);
    const locked =
      (event.modeLocked ?? true) ||
      lists.some((l) => l.modeLocked || activityLists.has(l.id));
    if (event.modeLocked !== locked || !event.revealPolicyLocked) {
      event.modeLocked = locked;
      event.revealPolicyLocked = true;
      touch(event);
    }
    if (locked) for (const list of lists) activityLists.add(list.id);
  }
  for (const list of s.lists) {
    const modeLocked = list.modeLocked || activityLists.has(list.id);
    const revealPolicyLocked =
      (list.revealPolicyLocked ?? list.modeLocked) ||
      modeLocked ||
      !!list.groupEventId ||
      list.groupIds.length > 0 ||
      (list.ownerIds.length === 1 &&
        list.pendingOwnerIds.length === 0 &&
        s.coManagement.some(
          (g) => g.personId === list.ownerIds[0] && g.status === "active",
        ));
    if (
      list.modeLocked !== modeLocked ||
      list.revealPolicyLocked !== revealPolicyLocked
    ) {
      list.modeLocked = modeLocked;
      list.revealPolicyLocked = revealPolicyLocked;
      touch(list);
    }
  }
}

/** Locks are monotonic. Never infer an unlock from activity disappearing. */
export function migrateAccessPolicyLocks(s: State) {
  for (const event of s.groupEvents) {
    if (!event.modeLocked || !event.revealPolicyLocked) {
      event.modeLocked = true;
      event.revealPolicyLocked = true;
      touch(event);
    }
  }
  for (const list of s.lists) {
    const modeLocked =
      (list.revealPolicyLocked ?? list.modeLocked) ||
      list.modeLocked ||
      !!list.groupEventId ||
      list.groupIds.length > 0 ||
      list.ownerIds.some((id) =>
        s.people.some(
          (p) => p.id === id && !p.userId && p.guardians.length > 0,
        ),
      ) ||
      (list.ownerIds.length === 1 &&
        list.pendingOwnerIds.length === 0 &&
        s.coManagement.some(
          (g) => g.personId === list.ownerIds[0] && g.status === "active",
        ));
    const revealPolicyLocked = modeLocked;
    if (
      list.modeLocked !== modeLocked ||
      list.revealPolicyLocked !== revealPolicyLocked
    ) {
      list.modeLocked = modeLocked;
      list.revealPolicyLocked = revealPolicyLocked;
      touch(list);
    }
  }
}

/** Persist only qualifying activity. Never clear a lock, including on archived lists. */
export function reconcileListPolicies(s: State) {
  const items = new Set([
    ...s.reservations.map((r) => r.itemId),
    ...s.purchaseReports.map((r) => r.itemId),
    ...(s.monetaryPlans ?? []).map((r) => r.itemId),
  ]);
  const activeLists = new Set(
    s.items.filter((i) => i.listId && items.has(i.id)).map((i) => i.listId),
  );
  for (const event of s.groupEvents) {
    const linked = s.lists.filter((l) => l.groupEventId === event.id);
    const locked =
      !!event.modeLocked ||
      linked.some((l) => l.modeLocked || activeLists.has(l.id));
    if (event.modeLocked !== locked || !event.revealPolicyLocked) {
      event.modeLocked = locked;
      event.revealPolicyLocked = true;
      // Do not publish an activity timestamp or revision. Only the lock is public.
    }
    if (locked) for (const list of linked) activeLists.add(list.id);
  }
  for (const list of s.lists) {
    const locked = list.modeLocked || activeLists.has(list.id);
    const revealLocked =
      !!list.revealPolicyLocked ||
      locked ||
      !!list.groupEventId ||
      list.groupIds.length > 0 ||
      list.ownerIds.some((id) =>
        s.people.some(
          (p) => p.id === id && !p.userId && p.guardians.length > 0,
        ),
      ) ||
      (list.ownerIds.length === 1 &&
        !list.pendingOwnerIds.length &&
        s.coManagement.some(
          (g) => g.personId === list.ownerIds[0] && g.status === "active",
        ));
    if (
      list.modeLocked !== locked ||
      list.revealPolicyLocked !== revealLocked
    ) {
      list.modeLocked = locked;
      list.revealPolicyLocked = revealLocked;
      // Do not publish an activity timestamp or revision. Only the lock is public.
    }
  }
}

export function checkReviewedListMode(
  s: State,
  item: Item,
  expected: Mode | undefined,
) {
  if (!item.listId) return;
  const list = s.lists.find((l) => l.id === item.listId);
  if (!list || expected !== list.mode)
    fail(
      409,
      "Gifting settings changed. Review who can see your plan before continuing.",
    );
}

/** Revisions also detect an A -> B -> A change in disclosure. Nested commands
 * inherit the outer operation's reviewed policy (batch reviews bind full lists). */
export const reviewedPolicyActions = [
  "monetary.save",
  "reservations.create",
  "reservations.update",
  "contribution-offers.create",
  "contribution-offers.update",
  "spending.purchase",
  "spending.update-purchase",
  "buying.given",
] as const;
export function reviewedCommandList(s: State, action: string, raw: unknown) {
  if (!reviewedPolicyActions.some((value) => value === action)) return;
  const b = raw as Record<string, any>;
  let itemId: string | undefined;
  let reservationId: string | undefined;
  if (
    [
      "monetary.save",
      "reservations.create",
      "contribution-offers.create",
      "spending.purchase",
    ].includes(action)
  )
    itemId = b.itemId;
  if (
    action === "reservations.update" ||
    (action === "buying.given" && b.source === "reservation")
  )
    reservationId = b.id;
  if (action === "spending.purchase" || action === "spending.update-purchase")
    reservationId = b.reservationId;
  const reservation = s.reservations.find((r) => r.id === reservationId);
  if (reservation) itemId = reservation.itemId;
  if (action === "contribution-offers.update")
    itemId = s.contributionOffers.find((o) => o.id === b.id)?.itemId;
  const item = s.items.find((i) => i.id === itemId);
  const listId = item?.listId ?? reservation?.sourceListId;
  return listId ? s.lists.find((l) => l.id === listId) : undefined;
}
export function checkReviewedPolicyCommand(
  s: State,
  action: string,
  raw: unknown,
) {
  const list = reviewedCommandList(s, action, raw);
  const b = raw as { expectedPolicyRevisions?: Record<string, number> };
  if (
    list &&
    (list.policyRevision ?? 0) !== (b.expectedPolicyRevisions?.[list.id] ?? 0)
  )
    fail(
      409,
      "Gifting policy changed. Review the current gifting mode before submitting again.",
    );
}
