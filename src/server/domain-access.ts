import { coManages, listCanEdit, listCanManagePolicy } from "./co-management";
import { profileOwner } from "./profile-management";
import {
  hideArchivedItemsForState,
  memberInvitationsEnabled,
} from "./settings";
import { isFamilyAdmin } from "../shared/invitations";
import type {
  State,
  Actor,
  Person,
  Group,
  Item,
  List,
  Invitation,
  Exchange,
} from "../shared/model";
import { canManageGroupEvents } from "../shared/group-events";
import { itemTrashed } from "../shared/organization";
import { listIsArchived } from "../shared/list-dates";
import { fail, touch } from "./domain-common";
import { emitActivity } from "./activity";
export const controllers = (p: Person) =>
  [p.userId, ...p.guardians].filter((v): v is string => !!v);
export const controls = (s: State, a: Actor, id: string) =>
  !!s.people.find((p) => p.id === id && controllers(p).includes(a.id));
export const ownIds = (s: State, a: Actor) =>
  s.people.filter((p) => controllers(p).includes(a.id)).map((p) => p.id);
export const member = (g: Group, a: Actor) => g.memberIds.includes(a.id);
export const groupAccess = (s: State, a: Actor, groupId: string) =>
  !!s.groups.find((g) => g.id === groupId && member(g, a));
export function visibleExchangeAssignments(s: State, a: Actor, e: Exchange) {
  if (e.deletedAt || e.status !== "drawn" || !groupAccess(s, a, e.groupId))
    return [];
  const givers = ownIds(s, a);
  return e.assignments.filter(([giver]) => givers.includes(giver));
}
export const managesGroupExchanges = (s: State, a: Actor, groupId: string) =>
  s.groups.some(
    (g) =>
      g.id === groupId &&
      member(g, a) &&
      (isAdmin(s, a) || canManageGroupEvents(g, a.id)),
  );
export const isAdmin = (s: State, a: Actor) =>
  s.people.some((p) => p.userId === a.id && p.admin && !p.mergedIntoId);
export const administersGroup = (s: State, a: Actor, g: Group) =>
  isAdmin(s, a) || isFamilyAdmin(g, a.id);

// Issuing a grant of membership requires family authority, even for app admins.
export const canInviteToGroup = (s: State, g: Group, userId: string) =>
  isFamilyAdmin(g, userId) ||
  (g.memberIds.includes(userId) && memberInvitationsEnabled(s));

export const groupInvitationAuthorized = (s: State, i: Invitation) => {
  const sender = i.invitedById;
  return (
    !!sender &&
    s.groups.some((g) => g.id === i.groupId && canInviteToGroup(s, g, sender))
  );
};
export const administersAudience = (s: State, a: Actor, groups: string[]) =>
  isAdmin(s, a) ||
  s.groups.some((g) => groups.includes(g.id) && administersGroup(s, a, g));
export const managedGroup = (s: State, a: Actor, id: string) =>
  s.groups.find((g) => g.id === id && administersGroup(s, a, g)) ??
  fail(404, "Family group not found.");
export const ownedGroup = (s: State, a: Actor, id: string) =>
  s.groups.find((g) => g.id === id && g.ownerId === a.id) ??
  fail(404, "Family group not found.");
export const personVisible = (s: State, a: Actor, p: Person) =>
  !p.mergedIntoId &&
  (coManages(s, a, p.id) ||
    s.imports.some(
      (j) =>
        j.userId === a.id &&
        !!j.draft?.friendEntryId &&
        (j.draft?.recipientIds ?? [j.draft?.recipientId]).includes(p.id),
    ) ||
    s.spendingRecords.some(
      (r) =>
        r.ownerId === a.id &&
        r.recipientIds.includes(p.id) &&
        s.friendEntries.some((f) => f.personId === p.id),
    ) ||
    s.friendEntries.some(
      (f) =>
        f.personId === p.id &&
        (f.creatorId === a.id ||
          (!f.archived && f.groupIds.some((g) => groupAccess(s, a, g)))),
    ) ||
    s.items.some(
      (i) =>
        !!i.friendEntryId &&
        i.recipientIds.includes(p.id) &&
        i.creatorId === a.id,
    ) ||
    controllers(p).includes(a.id) ||
    s.groups.some(
      (g) =>
        member(g, a) &&
        (p.userId ||
          p.managedGroupIds === undefined ||
          p.managedGroupIds.includes(g.id)) &&
        controllers(p).some((u) => g.memberIds.includes(u)),
    ) ||
    s.lists.some(
      (l) =>
        !l.deletedAt &&
        l.ownerIds.includes(p.id) &&
        l.groupIds.some((g) => groupAccess(s, a, g)),
    ) ||
    s.items.some(
      (i) => !i.listId && i.recipientIds.includes(p.id) && itemVisible(s, a, i),
    ));

export const checkRecipients = (s: State, a: Actor, rs: string[]) => {
  if (
    !rs.length ||
    rs.some(
      (id) => !s.people.some((p) => p.id === id && personVisible(s, a, p)),
    )
  )
    fail(400, "Choose an available recipient.");
};
export const checkGroups = (s: State, a: Actor, gs: string[]) => {
  if (gs.some((g) => !groupAccess(s, a, g)))
    fail(404, "Family group not found.");
};
export const recipient = (s: State, a: Actor, i: Item) =>
  i.recipientIds.some((p) => controls(s, a, p));
const listAudienceIncludes = (s: State, a: Actor, l: List) =>
  listCanManagePolicy(s, a, l) ||
  l.groupIds.some((g) => groupAccess(s, a, g));
export const listVisible = (s: State, a: Actor, l: List) =>
  !l.deletedAt && listAudienceIncludes(s, a, l);
/** Draft access also applies to Trash and exports, independently of deletion. */
export function draftAccess(s: State, a: Actor, i: Item): boolean {
  if (i.publicationState !== "draft") return true;
  const list = s.lists.find((l) => l.id === i.listId);
  if (!list || !listCanEdit(s, a, list)) return false;
  if (
    list.ownerIds.some((id) => s.people.some((p) => p.id === id && !!p.userId))
  )
    return (i.draftOwnerId ?? i.creatorId) === a.id;
  return (
    (i.draftOwnerId ?? i.creatorId) === a.id ||
    s.people.some(
      (p) => list.ownerIds.includes(p.id) && p.guardians.includes(a.id),
    )
  );
}
export function itemVisible(s: State, a: Actor, i: Item): boolean {
  return (
    itemSharedWith(s, a, i) &&
    (!archived(s, i) ||
      ordinaryItemEditor(s, a, i) ||
      !archivePrivacyRequired(s, i))
  );
}
/** Resolve current ownership, never the viewer's preference or a wish's author. */
export function archivePrivacyRequired(s: State, i: Item): boolean {
  if (hideArchivedItemsForState(s)) return true;
  const owners = i.listId
    ? (s.lists.find((l) => l.id === i.listId)?.ownerIds ?? []).flatMap((id) => {
        const person = s.people.find((p) => p.id === id);
        const userId = person && (person.userId ?? profileOwner(person));
        return userId ? [userId] : [];
      })
    : [i.creatorId];
  return s.preferences.some(
    (p) => owners.includes(p.userId) && p.hideArchivedItems === true,
  );
}
export function itemSharedWith(s: State, a: Actor, i: Item): boolean {
  return itemAccess(s, a, i, false);
}

function itemAccess(
  s: State,
  a: Actor,
  i: Item,
  ignoreTrash: boolean,
): boolean {
  if (!ignoreTrash && itemTrashed(s, i)) return false;
  if (i.parentItemId) {
    const parent = s.items.find(
      (p) => p.id === i.parentItemId && p.kind === "group" && !p.parentItemId,
    );
    if (!parent || !itemAccess(s, a, parent, ignoreTrash)) return false;
  }
  if (!draftAccess(s, a, i)) return false;
  if (i.listId) {
    const l = s.lists.find((l) => l.id === i.listId);
    return !!l && listAudienceIncludes(s, a, l);
  }
  if (i.creatorId === a.id) return true;
  if (i.visibility === "private" || i.excludedUserIds?.includes(a.id))
    return false;
  if (selfRecipient(s, a, i.recipientIds)) return i.visibility === "visible";
  return i.groupIds.some(
    (g) =>
      groupAccess(s, a, g) &&
      (!i.friendEntryId ||
        s.friendEntries.some(
          (f) =>
            f.id === i.friendEntryId &&
            (!!f.connectedAt || (!f.archived && f.groupIds.includes(g))),
        )),
  );
}
export const ordinaryItemEditor = (s: State, a: Actor, i: Item) =>
  draftAccess(s, a, i) &&
  (i.listId
    ? !!s.lists.find((l) => l.id === i.listId && listCanManagePolicy(s, a, l))
    : i.creatorId === a.id);
export const canEdit = (s: State, a: Actor, i: Item): boolean =>
  ordinaryItemEditor(s, a, i) ||
  (i.publicationState === "draft" &&
    draftAccess(s, a, i) &&
    s.lists.some((l) => l.id === i.listId && listCanEdit(s, a, l))) ||
  (i.publicationState !== "draft" &&
    itemVisible(s, a, i) &&
    administersAudience(
      s,
      a,
      i.listId
        ? (s.lists.find((l) => l.id === i.listId)?.groupIds ?? [])
        : i.groupIds,
    ));
/** Trash suppresses normal browsing, but never changes the underlying audience. */
export function canManageTrashedItem(s: State, a: Actor, i: Item): boolean {
  const visibleState = {
    ...s,
    lists: s.lists.map((l) =>
      l.id === i.listId ? { ...l, deletedAt: undefined } : l,
    ),
  };
  return canEdit(visibleState, a, { ...i, deletedAt: undefined });
}
export const getItem = (s: State, a: Actor, id: string) =>
  s.items.find((i) => i.id === id && itemVisible(s, a, i)) ??
  fail(404, "Item not found.");
export const archived = (s: State, i: Item) =>
  i.archived ||
  !!s.items.find((p) => p.id === i.parentItemId)?.archived ||
  !!s.lists.find((l) => l.id === i.listId && listIsArchived(l));
export const name = (s: State, userId: string) =>
  s.people.find((p) => p.userId === userId)?.name ?? "Former member";
export const mode = (s: State, i: Item) =>
  s.lists.find((l) => l.id === i.listId)?.mode ?? "surprise";
export function reconcileAccess(
  s: State,
  includesItem: (item: Item) => boolean = () => true,
) {
  // Trash hides the source without changing the sharing audience.
  for (const c of s.contributions) {
    const r = s.reservations.find((r) => r.id === c.reservationId);
    const i = s.items.find((i) => i.id === r?.itemId);
    if (
      c.status === "pledged" &&
      i &&
      includesItem(i) &&
      !itemAccess(s, { id: c.userId, email: "", name: "" }, i, true)
    ) {
      c.status = "cancelled";
      touch(c);
    }
  }
  for (const r of s.reservations) {
    const i = s.items.find((i) => i.id === r.itemId);
    if (
      r.quantity &&
      !r.former &&
      i &&
      includesItem(i) &&
      !itemAccess(s, { id: r.buyerId, email: "", name: "" }, i, true)
    ) {
      r.quantity = r.purchased;
      if (!r.quantity)
        r.cancellation = { reason: "access", at: new Date().toISOString() };
      r.former = true;
      touch(r);
      emitActivity(s, "access", [r.buyerId], { action: "access-lost" });
      for (const c of s.contributions.filter((c) => c.reservationId === r.id)) {
        if (c.status === "pledged") c.status = "cancelled";
        emitActivity(s, "access", [c.userId], { action: "access-lost" });
        touch(c);
      }
    }
  }
}

/** Editing a dependent's wishes does not make the guardian the gift recipient. */
export const selfRecipient = (s: State, a: Actor, ids: string[]) =>
  ids.some((id) => s.people.some((p) => p.id === id && p.userId === a.id));
export const canShop = (s: State, a: Actor, i: Item) =>
  i.kind !== "group" &&
  i.publicationState !== "draft" &&
  !selfRecipient(s, a, i.recipientIds) &&
  !s.people.some(
    (p) =>
      !!p.userId && p.guardians.includes(a.id) && i.recipientIds.includes(p.id),
  ) &&
  itemVisible(s, a, i);
