import { stockCommand, stockWatching } from "./availability";
import { monetaryProgress, monetaryCommand } from "./monetary-gifts";
import { monetaryWishInput } from "../shared/monetary-input";
import { purchaseClaimCommand } from "./purchase-report-claims";
import {
  canReuseIdea,
  ideaReuseOptions,
  ideaReuseReview,
  reuseIdea,
} from "./idea-reuse";
import {
  applyIdeaAssignments,
  applyIdeaOccasion,
  validateIdeaOccasion,
  occasionAssignmentPreview,
} from "./spending";
import { buyingBatchCommand } from "./buying-batch";
import { reuseWishes, wishReuseOptions } from "./wish-reuse";
import {
  givingActions,
  givingCommand,
  reconcileReviewedReceipt,
} from "./giving";
import { assertRemovalAllowed, protection } from "./purchase-protection";
import { reconcileSharedCosts } from "./shared-cost";
import { canOffer, giftOffers, reconcileOffers } from "./contribution-offers";
import { isPriceRange, priceBounds } from "../shared/price";
import {
  administersGroup,
  canInviteToGroup,
  groupInvitationAuthorized,
  administersAudience,
  managedGroup,
  ordinaryItemEditor,
} from "./domain-access";
import { listCanManagePolicy } from "./co-management";
import {
  groupProducts,
  inheritGroupContext,
  reconcileItemGroups,
} from "./item-groups";
import { shoppingOfferInput, reconcileShoppingOffers } from "./shopping-offers";
import { allocationContext } from "./spending";
import { allocationsInput } from "../shared/spending-input";
import {
  excludedAccounts,
  checkIdeaExclusions,
  ideaRecipientsLocked,
  lockIdeaRecipients,
} from "./idea-audience";
import { discussionKey } from "./discussion-access";
import { visibilityScope } from "./visibility";
import {
  discussionProtection,
  discussionLabel,
  checkDiscussionAudience,
} from "./discussion-access";
import {
  listCanEdit,
  coManagementCommand,
  coManagementView,
  reconcileCoManagement,
  coNotice,
} from "./co-management";
import { validCalendarDate } from "../shared/list-dates";
import { itemPhotoLimit } from "./photo-config";
import { itemPhotos } from "../shared/item-photos";
import { noteDocumentSchema, normalizeNote } from "../shared/helpful-note";
import { netContribution } from "../shared/contribution-money";
import {
  lifecycleBaseline,
  reconcileGiftLifecycle,
  sourceView,
} from "./gift-lifecycle";
import { contributionHistoryRow } from "./buying-history";
import { takeOverProfile } from "./profile-takeover";
import {
  hideArchivedItemsForState,
  giftCardLayoutForState,
  giftCardLayoutMobileForState,
  memberInvitationsEnabled,
} from "./settings";
import { selfRecipient, canShop } from "./domain-access";
import {
  protectedReservation,
  reservationNeedsReview,
  noteNeedsReview,
  reconcilePrivacyReview,
} from "./privacy-review";
import { resolveShoppingContext } from "./shopping-context";
import { profileOwner, validateManagers } from "./profile-management";
import { reconcileSpendingPrivacy } from "./spending-privacy";
import { priceBaseline, priceCommand } from "./prices";
import { priceConfig } from "./price-config";
import {
  friendCommand,
  friendVisible,
  friendContext,
  checkFriendAudience,
  acceptFriend,
} from "./friends";
import { exchangeActions, exchangeCommand } from "./exchange-commands";
import { buyingActions, buyingCommand } from "./buying-commands";
import { listActions, listCommand } from "./list-commands";
export { DomainError, fail, stamp, normalizedEmail } from "./domain-common";
export {
  controllers,
  controls,
  isAdmin,
  personVisible,
  recipient,
  listVisible,
  itemVisible,
} from "./domain-access";
import {
  DomainError,
  fail,
  stamp,
  touch,
  setItemArchived,
  normalizedEmail,
  text,
  id,
  ids,
  revision,
  listDates,
  spendingGuideline,
  checkSharedListPolicy,
  checkRevision,
} from "./domain-common";
import {
  controllers,
  controls,
  ownIds,
  member,
  groupAccess,
  visibleExchangeAssignments,
  managesGroupExchanges,
  isAdmin,
  ownedGroup,
  personVisible,
  checkRecipients,
  checkGroups,
  recipient,
  listVisible,
  itemVisible,
  canEdit,
  getItem,
  archived,
  name,
  mode,
  reconcileAccess,
} from "./domain-access";
import { standaloneBuying } from "./buying-purchases";
import { spendingAvailable } from "./deployment";
import { spendingCommand, listContext } from "./spending";
import {
  productLookupEnabled,
  lookupDisabledMessage,
} from "../shared/product-lookup";
import { importView, retailerCollectionTimeoutMs } from "../shared/imports";
import { effectiveConfig } from "./runtime-config";
import { unavailableChannels } from "./channel-availability";
import { notificationConsent, transportBlocked } from "./sms-policy";
import { manages, managementActions, managementCommand } from "./management";
import {
  preferenceViews,
  updateGiftPreferences,
  newPreference,
} from "./gift-discovery";
import { itemTrashed } from "../shared/organization";
import {
  activityAllowed,
  activityCommand,
  emitActivity,
  emitGiftActivity,
  followsItem,
  followVisible,
  inbox,
  accountIds,
  watchesItem,
  validateMentions,
  noteVisible,
  topicIds,
} from "./activity";
import { createHash } from "node:crypto";
import { z } from "zod";
import { dateHasElapsed, listIsArchived } from "../shared/list-dates";
import type {
  Actor,
  State,
  Person,
  Group,
  GroupEvent,
  List,
  Item,
  GiftView,
  Preferences,
  World,
  Notice,
  Exchange,
  GiftSummary,
} from "../shared/model";
import { canManageGroupEvents, peopleForGroup } from "../shared/group-events";
import {
  reconcileListPolicies,
  checkReviewedPolicyCommand,
} from "./list-policy";
import { giftCoverage, coverageConflict } from "./gift-coverage";
import {
  giftReports,
  purchaseReportCommand,
  reconcilePurchaseReports,
  reportBuyerName,
  reportView,
} from "./purchase-reports";
import {
  isAccountInvitation,
  isFamilyAdmin,
  invitationIsPending,
} from "../shared/invitations";

import { activeInvitation } from "./group-invitations";

const eventInput = z.object({
  eventDate: z
    .string()
    .refine(validCalendarDate, "Choose a valid event date.")
    .nullable()
    .optional(),
  spendingGuidelineCents: spendingGuideline.optional(),
  ...listDates,
  name: text,
  description: z.string().max(2000).default(""),
  participantIds: ids,
  mode: z.enum(["surprise", "transparent", "after-giving"]),
});

function managedEventGroup(s: State, a: Actor, groupId: string): Group {
  return (
    s.groups.find(
      (g) =>
        g.id === groupId &&
        member(g, a) &&
        (isAdmin(s, a) || canManageGroupEvents(g, a.id)),
    ) ?? fail(404, "Event management is not available for this family group.")
  );
}
function checkEventParticipants(
  s: State,
  group: Group,
  participantIds: string[],
) {
  const eligible = new Set(peopleForGroup(s.people, group).map((p) => p.id));
  if (participantIds.some((personId) => !eligible.has(personId)))
    fail(
      400,
      "Choose people who belong to this family group. Refresh to see current members.",
    );
}
export function syncEventLists(s: State, event: GroupEvent) {
  for (const personId of event.deletedAt ? [] : event.participantIds) {
    if (
      !s.lists.some(
        (list) =>
          list.groupEventId === event.id && list.ownerIds.includes(personId),
      )
    ) {
      s.lists.push({
        ...stamp(),
        groupEventId: event.id,
        ownerIds: [personId],
        pendingOwnerIds: [],
        groupIds: [event.groupId],
        name: event.name,
        description: event.description,
        mode: event.mode,
        modeLocked: event.modeLocked ?? true,
        revealPolicyLocked: true,
        archived: event.archived,
        archiveAfter: event.archiveAfter,
        revealAfter: event.revealAfter,
        timeZone: event.timeZone,
        revealExchangeGivers: event.revealExchangeGivers,
      });
    }
  }
  for (const list of s.lists.filter((list) => list.groupEventId === event.id)) {
    const next = {
      name: event.name,
      description: event.description,
      archived:
        event.archived ||
        !!event.deletedAt ||
        !event.participantIds.includes(list.ownerIds[0]),
      archiveAfter: event.archiveAfter,
      revealAfter: event.revealAfter,
      timeZone: event.timeZone,
      mode: event.mode,
      policyRevision: event.policyRevision,
      policyOverride: event.policyOverride,
      modeLocked: event.modeLocked ?? true,
      revealPolicyLocked: true,
      revealExchangeGivers: event.revealExchangeGivers,
    };
    if (
      Object.entries(next).some(
        ([key, value]) => list[key as keyof List] !== value,
      )
    ) {
      Object.assign(list, next);
      touch(list);
    }
  }
}
export function reconcileEventParticipants(s: State) {
  for (const event of s.groupEvents) {
    const group = s.groups.find((g) => g.id === event.groupId)!;
    const eligible = new Set(peopleForGroup(s.people, group).map((p) => p.id));
    const participantIds = event.participantIds.filter((id) =>
      eligible.has(id),
    );
    if (participantIds.length !== event.participantIds.length) {
      event.participantIds = participantIds;
      touch(event);
      syncEventLists(s, event);
    }
  }
}

export function reconcileHouseholds(s: State) {
  const eligible = new Map(
    s.groups.map((g) => [
      g.id,
      new Set(peopleForGroup(s.people, g).map((p) => p.id)),
    ]),
  );
  const affected = new Set<string>();
  s.householdMemberships = s.householdMemberships.filter((m) => {
    const h = s.households.find((h) => h.id === m.householdId);
    if (h && eligible.get(h.groupId)?.has(m.personId)) return true;
    affected.add(m.personId);
    return false;
  });
  s.people.filter((p) => affected.has(p.id)).forEach(touch);
}

export function archiveDueLists(s: State) {
  lifecycleBaseline(s);
  for (const event of s.groupEvents) {
    if (!event.archived && listIsArchived(event)) {
      event.archived = true;
      touch(event);
      syncEventLists(s, event);
    }
  }
  for (const list of s.lists) {
    if (!list.archived && listIsArchived(list)) {
      list.archived = true;
      touch(list);
    }
  }
  reconcileGiftLifecycle(s);
  reconcileOffers(s);
}

export function giftSummary(s: State, a: Actor, listId: string): GiftSummary {
  const list =
    s.lists.find(
      (l) =>
        l.id === listId &&
        !l.deletedAt &&
        l.ownerIds.some((p) => controls(s, a, p)),
    ) ?? fail(404, "List not found.");
  if (list.mode === "after-giving")
    fail(409, "This list shares only given gift names and giver names.");
  if (!dateHasElapsed(list.revealAfter, list.timeZone))
    fail(409, "Gift details are not available before this list's reveal date.");
  return {
    listId,
    gifts: [
      ...s.reservations.flatMap((r) => {
        const item = s.items.find(
          (i) => i.id === r.itemId && i.listId === listId,
        );
        if (
          !item ||
          itemTrashed(s, item) ||
          r.purchased < 1 ||
          reservationNeedsReview(s, r) ||
          (protectedReservation(r) && !list.revealExchangeGivers)
        )
          return [];
        return [
          {
            id: r.id,
            itemId: item.id,
            title: item.title,
            purchased: r.purchased,
            buyerName: r.former
              ? "Former member"
              : r.exchangeId && r.giverId
                ? (s.people.find((p) => p.id === r.giverId)?.name ??
                  "Former member")
                : name(s, r.buyerId),
            exchange: protectedReservation(r),
            contributors: s.contributions.flatMap((c) =>
              !protectedReservation(r) &&
              c.reservationId === r.id &&
              (c.status === "sent" || c.status === "received")
                ? [{ id: c.id, name: name(s, c.userId), status: c.status }]
                : [],
            ),
          },
        ];
      }),
      ...s.purchaseReports.flatMap((r) => {
        const item = s.items.find(
          (i) => i.id === r.itemId && i.listId === listId,
        );
        if (
          !item ||
          itemTrashed(s, item) ||
          r.status !== "active" ||
          (r.protected && !list.revealExchangeGivers)
        )
          return [];
        return [
          {
            id: r.id,
            itemId: item.id,
            title: item.title,
            purchased: r.quantity,
            buyerName: reportBuyerName(s, r) ?? "Buyer not named",
            exchange: r.protected,
            reported: true,
            contributors: [],
          },
        ];
      }),
    ],
  };
}

export function giftView(s: State, a: Actor, i: Item): GiftView {
  const {
    creatorId,
    spendingListId,
    spendingOccasionId,
    spendingAllocations,
    draftOwnerId,
    lastEditorId,
    excludedUserIds,
    recipientsLocked,
    ...fields
  } = i;
  const own = recipient(s, a, i);
  const view: GiftView = {
    ...fields,
    visibilityScope: visibilityScope(s, a, i),
    watchingNotes: noteVisible(s, a, i) && watchesItem(s, a.id, i.id),
    stockWatching: stockWatching(s, a.id, i.id),
    stockPreference: (() => {
      const w = s.stockWatches.find(
        (w) => w.userId === a.id && w.itemId === i.id,
      );
      return w ? (w.enabled ? "on" : "off") : "default";
    })(),
    priceWatching: s.priceWatches.some(
      (w) => w.userId === a.id && w.itemId === i.id,
    ),
    archived: archived(s, i),
    individuallyArchived: i.archived,
    recipientNames: i.recipientIds.map(
      (id) => s.people.find((p) => p.id === id)?.name ?? "Recipient",
    ),
    canEdit: canEdit(s, a, i),
    canReuseIdea: canReuseIdea(s, a, i),
    lifecycle: protection(s, a, "items", i.id),
    adminDetailsOnly: canEdit(s, a, i) && !ordinaryItemEditor(s, a, i),
    isRecipient: own,
    canShop: canShop(s, a, i),
    canReportPurchase: canShop(s, a, i) && !archived(s, i),
    ...(!own
      ? {
          canOfferContribution: canOffer(s, a, i),
          contributionOffers: giftOffers(s, a, i),
        }
      : {}),
    mode: mode(s, i),
  };
  if (!i.listId && creatorId === a.id) {
    view.spendingListId = spendingListId;
    view.spendingOccasionId = spendingOccasionId;
    view.spendingAllocations = spendingAllocations;
    view.excludedUserIds = excludedUserIds ?? [];
    view.canEditRecipients = !ideaRecipientsLocked(s, i);
  }
  if (!i.listId || canEdit(s, a, i)) view.creatorName = name(s, creatorId);
  if (canEdit(s, a, i) && lastEditorId)
    view.lastEditorName = name(s, lastEditorId);
  if (!own || view.mode === "transparent") {
    const rs = s.reservations.filter(
      (r) => r.itemId === i.id && r.quantity > 0,
    );
    view.reserved = rs.reduce((n, r) => n + r.quantity, 0);
    view.available = Math.max(0, i.quantity - view.reserved);
    view.purchased = rs.reduce(
      (n, r) =>
        n +
        ((protectedReservation(r) || reservationNeedsReview(s, r)) &&
        r.buyerId !== a.id
          ? 0
          : r.purchased),
      0,
    );
    view.reservations = rs.map((r) => ({
      ...(r.buyerId === a.id
        ? {
            needsPrivacyReview: reservationNeedsReview(s, r),
            revision: r.revision,
          }
        : {}),
      id: r.id,
      buyerName:
        (protectedReservation(r) || reservationNeedsReview(s, r)) &&
        r.buyerId !== a.id
          ? "Exchange giver"
          : r.former
            ? "Former member"
            : name(s, r.buyerId),
      mine: r.buyerId === a.id,
      quantity: r.quantity,
      ...(!(protectedReservation(r) || reservationNeedsReview(s, r)) ||
      r.buyerId === a.id
        ? {
            purchased: r.purchased,
            reservedAt: r.createdAt,
            purchasedAt: r.purchasedAt,
          }
        : {}),
      exchange: !!(protectedReservation(r) || reservationNeedsReview(s, r)),
      ...(!own && !(protectedReservation(r) || reservationNeedsReview(s, r))
        ? {
            poolTotalCents: r.poolTotalCents,
            poolOwnContributionCents: r.poolOwnContributionCents,
            poolTargetCents: r.poolTargetCents,
            contributions: s.contributions
              .filter((c) => c.reservationId === r.id)
              .map((c) =>
                r.buyerId === a.id || c.userId === a.id
                  ? { ...c }
                  : {
                      ...c,
                      amountCents: netContribution(c),
                      returns: undefined,
                    },
              ),
          }
        : {}),
    }));
  }
  if (own && canShop(s, a, i) && view.mode !== "transparent") {
    const reservations = s.reservations.filter(
      (r) => r.itemId === i.id && r.quantity > 0,
    );
    view.reserved = reservations.reduce((n, r) => n + r.quantity, 0);
    view.available = Math.max(0, i.quantity - view.reserved);
    view.reservations = reservations
      .filter((r) => r.buyerId === a.id)
      .map((r) => ({
        id: r.id,
        revision: r.revision,
        buyerName: name(s, a.id),
        mine: true,
        quantity: r.quantity,
        purchased: r.purchased,
        reservedAt: r.createdAt,
        purchasedAt: r.purchasedAt,
        exchange: protectedReservation(r),
        needsPrivacyReview: reservationNeedsReview(s, r),
      }));
    view.purchased = view.reservations.reduce(
      (n, r) => n + (r.purchased ?? 0),
      0,
    );
  }
  if (noteVisible(s, a, i))
    view.comments = s.comments
      .filter((c) => c.itemId === i.id && noteVisible(s, a, i, c.giverId, c))
      .map((c) => ({
        id: c.id,
        revision: c.revision,
        needsPrivacyReview: c.authorId === a.id && noteNeedsReview(s, c),
        audience: discussionLabel(s, i, c.giverId, c),
        audienceKey: discussionKey(s, i, c.giverId, c),
        protectedHistory:
          !c.giverId &&
          (!!c.excludedUserIds?.some(
            (id) => !i.excludedUserIds?.includes(id),
          ) ||
            !!c.protectedRecipientIds?.some(
              (id) => !i.recipientIds.includes(id),
            ) ||
            (!!c.authorOnly && !discussionProtection(s, i).authorOnly) ||
            ((c.excludeRecipients ?? true) &&
              !discussionProtection(s, i).excludeRecipients)),
        canEdit: c.authorId === a.id && !archived(s, i),
        canDelete:
          c.authorId === a.id ||
          (canEdit(s, a, i) &&
            administersAudience(
              s,
              a,
              i.listId
                ? (s.lists.find((l) => l.id === i.listId)?.groupIds ?? [])
                : i.groupIds,
            )),
        editedAt: c.editedAt,
        author: name(s, c.authorId),
        body: c.body,
        mentions: c.mentions,
        createdAt: c.createdAt,
      }));
  if (view.available !== undefined) {
    const coverage = giftCoverage(s, i.id);
    view.reserved = coverage.total;
    view.available = archived(s, i) ? 0 : coverage.available;
    view.purchaseReports = giftReports(s, a, i.id);
    view.purchased =
      (view.purchased ?? 0) +
      view.purchaseReports.reduce((n, r) => n + r.quantity, 0);
    for (const r of view.reservations ?? []) {
      const record = s.reservations.find((v) => v.id === r.id);
      if (
        record &&
        !selfRecipient(s, a, i.recipientIds) &&
        (record.buyerId === a.id ||
          (!protectedReservation(record) && canShop(s, a, i)))
      )
        r.coverageConflict = coverageConflict(s, a, record);
    }
    for (const r of coverage.reports.filter(
      (r) => r.protected && !view.purchaseReports!.some((v) => v.id === r.id),
    ))
      view.reservations?.push({
        id: r.id,
        buyerName: "Exchange giver",
        mine: false,
        quantity: r.quantity,
        exchange: true,
      });
  }
  if (i.parentItemId) {
    const parent = s.items.find((item) => item.id === i.parentItemId);
    if (parent && itemVisible(s, a, parent)) view.parentTitle = parent.title;
    if (!view.image && parent) view.image = parent.image;
  }
  if (i.kind === "group") {
    view.products = groupProducts(s, i)
      .filter((child) => itemVisible(s, a, child))
      .map((child) => giftView(s, a, child));
    view.productCount = view.products.length;
    view.unpricedProductCount = view.products.filter(
      (child) => child.priceCents === null,
    ).length;
    view.priceCents = view.unpricedProductCount
      ? null
      : view.products.reduce(
          (total, child) => total + child.priceCents! * child.quantity,
          0,
        );
    const upperTotal = view.unpricedProductCount
      ? null
      : view.products.reduce(
          (total, child) =>
            total + priceBounds(child).maxCents! * child.quantity,
          0,
        );
    view.priceMaxCents = upperTotal !== view.priceCents ? upperTotal : null;
    delete view.reservations;
    delete view.reserved;
    delete view.purchased;
    delete view.available;
    delete view.purchaseReports;
    view.canReportPurchase = false;
    if (view.products.some((child) => child.available !== undefined))
      view.available = view.products.filter(
        (child) => !child.archived && (child.available ?? 0) > 0,
      ).length;
    view.canShop = false;
  }
  if (i.monetary) {
    view.monetaryProgress = monetaryProgress(s, a, i);
    view.canReportPurchase = false;
    view.canOfferContribution = false;
    delete view.available;
    delete view.reserved;
    delete view.purchased;
    delete view.reservations;
    delete view.contributionOffers;
  }
  return view;
}
export function preferences(s: State, a: Actor): Preferences {
  return (
    s.preferences.find((p) => p.userId === a.id) ?? {
      ...stamp(),
      userId: a.id,
      email: true,
      recipientUpdates: false,
      telegram: false,
      sms: false,
      events: [
        "invitation",
        "access",
        "exchange",
        "reservation",
        "purchase",
        "contribution",
      ],
    }
  );
}
export function noticeAllowed(s: State, n: Notice): boolean {
  if (n.inbox) return activityAllowed(s, n);
  if (n.invitationId) {
    const inv = s.invitations.find((i) => i.id === n.invitationId);
    return (
      !!inv &&
      activeInvitation(s, inv) &&
      (isAccountInvitation(inv) ||
        !!s.friendEntries.find(
          (f) => f.id === inv.friendEntryId && !f.archived && !f.connectedAt,
        ) ||
        groupInvitationAuthorized(s, inv))
    );
  }
  const p = s.people.find((p) => p.userId === n.userId);
  if (!p) return false;
  const a = { id: n.userId, email: "", name: p.name };
  if (n.itemId) {
    const i = s.items.find((i) => i.id === n.itemId);
    if (!i || !itemVisible(s, a, i)) return false;
    if (
      recipient(s, a, i) &&
      (mode(s, i) !== "transparent" ||
        !preferences(s, a).recipientUpdates ||
        n.event === "discussion" ||
        n.event === "contribution")
    )
      return false;
  }
  if (n.exchangeId) {
    const e = s.exchanges.find((e) => e.id === n.exchangeId);
    if (
      !e ||
      e.status !== "drawn" ||
      !groupAccess(s, a, e.groupId) ||
      !e.participantIds.some((p) => controls(s, a, p))
    )
      return false;
  }
  if (n.invitationId) {
    const inv = s.invitations.find((i) => i.id === n.invitationId);
    if (
      !inv ||
      inv.revoked ||
      inv.acceptedBy ||
      Date.parse(inv.expiresAt) < Date.now()
    )
      return false;
  }
  return true;
}
function notify(
  s: State,
  event: Notice["event"],
  userIds: string[],
  refs: Partial<Notice> = {},
) {
  emitActivity(s, event, userIds, refs);
}
function notifyGift(s: State, a: Actor, i: Item, event: Notice["event"]) {
  emitGiftActivity(s, a, i, event);
}

export function world(
  s: State,
  a: Actor,
  compact = false,
  paged = false,
): World {
  const people = s.people.filter((p) => personVisible(s, a, p));
  const ps = ownIds(s, a);
  return {
    coManagement: coManagementView(s, a),
    compact,
    paged,
    homeFeedMode: s.items.some(
      (i) =>
        itemVisible(s, a, i) &&
        (i.publicationState ?? "published") === "published" &&
        !archived(s, i) &&
        !recipient(s, a, i),
    )
      ? "gifting"
      : "own",
    ...(paged
      ? {
          hasActiveItems: s.items.some(
            (i) => itemVisible(s, a, i) && !archived(s, i),
          ),
        }
      : {}),
    priceChecksEnabled:
      priceConfig().enabled && productLookupEnabled(effectiveConfig()),
    friendEntries: s.friendEntries
      .filter((f) => friendVisible(s, a, f) && !controls(s, a, f.personId))
      .map((f) => ({
        ...f,
        groupIds:
          f.creatorId === a.id
            ? f.groupIds
            : f.groupIds.filter((g) => groupAccess(s, a, g)),
        canManage: f.creatorId === a.id && !f.connectedAt,
      })),
    personRedirects: {
      ...Object.fromEntries(
        s.people
          .filter(
            (p) =>
              p.mergedIntoId &&
              people.some((target) => target.id === p.mergedIntoId),
          )
          .map((p) => [p.id, p.mergedIntoId!]),
      ),
      ...Object.fromEntries(
        s.friendEntries
          .filter(
            (f) =>
              f.connectedAt &&
              (friendVisible(s, a, f) ||
                s.items.some(
                  (i) => i.friendEntryId === f.id && i.creatorId === a.id,
                )),
          )
          .map((f) => [f.originalPersonId, f.personId]),
      ),
    },
    spendingAvailable: spendingAvailable(),
    spendingInvitation:
      spendingAvailable() &&
      s.spendingConnections.some(
        (c) => c.status === "pending" && c.users[1] === a.id,
      ),
    spendingEnabled:
      spendingAvailable() &&
      s.spendingSettings.some((p) => p.userId === a.id && p.enabled),
    giftPreferences: preferenceViews(s, a),
    organization: s.organization.filter((o) => o.userId === a.id),
    me: {
      ...a,
      name: s.people.find((p) => p.userId === a.id)?.name ?? a.name,
      admin: isAdmin(s, a),
    },
    people,
    profileTakeovers: s.links
      .filter((l) => l.kind === "profile" && l.userId === a.id)
      .filter(
        (l, index, links) =>
          !links.slice(index + 1).some((next) => next.targetId === l.targetId),
      )
      .map((l) => ({
        id: l.id,
        personId: l.targetId!,
        name: people.find((p) => p.id === l.targetId)?.name ?? "Profile",
        email: l.email!,
        invitationId: l.invitationId,
        status: l.cancelled
          ? ("cancelled" as const)
          : l.consumed
            ? ("accepted" as const)
            : Date.parse(l.expiresAt) <= Date.now()
              ? ("expired" as const)
              : ("pending" as const),
      })),
    memberInvitationsEnabled: memberInvitationsEnabled(s),
    groupInviteRequests: s.groupInviteRequests.filter(
      (r) =>
        r.requestedBy === a.id ||
        s.groups.some((g) => g.id === r.groupId && administersGroup(s, a, g)),
    ),
    groups: s.groups
      .filter((g) => member(g, a))
      .map(({ invitationRemovals, ...g }) => ({
        ...g,
        canAdminister: administersGroup(s, a, g),
      })),
    households: s.households.filter((h) => groupAccess(s, a, h.groupId)),
    householdMemberships: s.householdMemberships.filter((m) =>
      s.households.some(
        (h) => h.id === m.householdId && groupAccess(s, a, h.groupId),
      ),
    ),
    groupEvents: s.groupEvents
      .filter((event) => !event.deletedAt && groupAccess(s, a, event.groupId))
      .map((event) => ({
        ...event,
        archived: listIsArchived(event),
        canManage: manages(s, a, "group-events", event.id),
        lifecycle: protection(s, a, "group-events", event.id),
        canOverridePolicy: isAdmin(s, a),
        canManagePolicy: s.groups.some(
          (g) =>
            g.id === event.groupId &&
            (g.ownerId === a.id || !!g.eventLeaderIds?.includes(a.id)),
        ),
      })),
    invitations: s.invitations
      .filter(
        (i) =>
          activeInvitation(
            s,
            i,
            normalizedEmail(i.email) === normalizedEmail(a.email)
              ? a.id
              : undefined,
          ) &&
          (normalizedEmail(i.email) === normalizedEmail(a.email) ||
            ((isAccountInvitation(i) || !!i.friendEntryId) &&
              i.invitedById === a.id) ||
            !!s.groups.find(
              (g) =>
                g.id === i.groupId &&
                (administersGroup(s, a, g) ||
                  (member(g, a) && i.invitedById === a.id)),
            )),
      )
      .map((i) => ({
        ...i,
        friendName: s.friendEntries.find((f) => f.id === i.friendEntryId)?.name,
        groupName: s.groups.find((g) => g.id === i.groupId)?.name,
        inviterName: s.people.find((p) => p.userId === i.invitedById)?.name,
      })),
    lists: s.lists
      .filter(
        (l) =>
          !l.deletedAt &&
          (listVisible(s, a, l) ||
            l.pendingOwnerIds.some((id) => ps.includes(id))),
      )
      .map((l) => ({
        ...l,
        itemOrder: l.itemOrder?.filter((id) =>
          s.items.some((i) => i.id === id && itemVisible(s, a, i)),
        ),
        archived: listIsArchived(l),
        canEdit: listCanEdit(s, a, l),
        lifecycle: protection(s, a, "lists", l.id),
        canManagePolicy: listCanManagePolicy(s, a, l),
        canOverridePolicy:
          !l.groupEventId && isAdmin(s, a) && listCanEdit(s, a, l),
        canViewGiftSummary: l.ownerIds.some((id) => controls(s, a, id)),
        hasOtherItemEditors: s.people.some(
          (p) =>
            l.ownerIds.includes(p.id) &&
            controllers(p).some((id) => id !== a.id),
        ),
        canManageSettings: !l.groupEventId && listCanEdit(s, a, l),
        revealAvailable: dateHasElapsed(l.revealAfter, l.timeZone),
      })),
    items: paged
      ? []
      : s.items
          .filter(
            (i) =>
              !i.parentItemId &&
              itemVisible(s, a, i) &&
              i.publicationState !== "draft",
          )
          .map((i) => giftView(s, a, i)),
    contributionHistory: compact
      ? []
      : s.contributions.flatMap((contribution) => {
          const r = s.reservations.find(
            (r) => r.id === contribution.reservationId,
          );
          if (!r || (contribution.userId !== a.id && r.buyerId !== a.id))
            return [];
          return [contributionHistoryRow(s, a, contribution, r)];
        }),
    buying: paged
      ? []
      : [
          ...s.reservations
            .filter((r) => r.buyerId === a.id && (!compact || r.quantity > 0))
            .map((r) => ({
              ...sourceView(s, r, a),
              item:
                !compact &&
                s.items.some((i) => i.id === r.itemId && itemVisible(s, a, i))
                  ? giftView(
                      s,
                      a,
                      s.items.find((i) => i.id === r.itemId)!,
                    )
                  : undefined,
            })),
          ...standaloneBuying(s, a),
        ],
    exchanges: s.exchanges
      .filter((e) => !e.deletedAt && groupAccess(s, a, e.groupId))
      .map((exchange) => {
        const { assignments, ...e } = exchange;
        const canManage = managesGroupExchanges(s, a, e.groupId);
        return {
          ...e,
          canManage,
          myAssignments: visibleExchangeAssignments(s, a, exchange),
          delivery: {
            sent: s.notices.filter(
              (n) => canManage && n.exchangeId === e.id && n.status === "sent",
            ).length,
            pending: s.notices.filter(
              (n) =>
                canManage && n.exchangeId === e.id && n.status === "pending",
            ).length,
            failed: s.notices.filter(
              (n) =>
                canManage && n.exchangeId === e.id && n.status === "failed",
            ).length,
          },
        };
      }),
    preferences: preferences(s, a),
    archivePrivacyForced: hideArchivedItemsForState(s),
    giftCardLayout: giftCardLayoutForState(s),
    giftCardLayoutMobile: giftCardLayoutMobileForState(s),
    notificationCount: inbox(s, a).unreadCount,
    follows: s.follows.filter(
      (f) => f.userId === a.id && followVisible(s, a, f),
    ),
    watches: paged
      ? []
      : s.items
          .filter((i) => itemVisible(s, a, i) && !recipient(s, a, i))
          .map((i) => ({
            ...stamp(),
            userId: a.id,
            itemId: i.id,
            watching: watchesItem(s, a.id, i.id),
          })),
    imports: s.imports
      .filter(
        (j) =>
          j.userId === a.id &&
          (!compact ||
            j.draft?.state === "active" ||
            (!j.draft && ["pending", "running"].includes(j.status))),
      )
      .map(importView),
    links: s.links
      .filter(
        (l) =>
          (l.kind !== "guardian" || l.ownerAuthorized === true) &&
          !l.consumed &&
          Date.parse(l.expiresAt) > Date.now() &&
          (l.userId === a.id || l.email === normalizedEmail(a.email)),
      )
      .map(({ tokenHash, ...l }) => ({
        ...l,
        targetName:
          l.kind === "profile"
            ? s.people.find(
                (p) =>
                  p.id === l.targetId &&
                  (people.some((visible) => visible.id === p.id) ||
                    (!l.cancelled &&
                      !p.userId &&
                      !p.mergedIntoId &&
                      profileOwner(p) === l.userId &&
                      l.email === normalizedEmail(a.email))),
              )?.name
            : l.kind === "ownership"
              ? s.groups.find(
                  (g) => g.id === l.targetId && groupAccess(s, a, g.id),
                )?.name
              : undefined,
        requesterName: people.find(
          (p) => p.userId === (l.requestedBy ?? l.userId),
        )?.name,
      })),
  };
}
export function activateAccount(
  s: State,
  a: Actor,
  spendingDefault = false,
  requireName = false,
) {
  let p = s.people.find((p) => p.userId === a.id);
  const grants = s.invitations.filter(
    (i) =>
      normalizedEmail(i.email) === normalizedEmail(a.email) &&
      activeInvitation(s, i, a.id),
  );
  if (!p) {
    const grant = grants[0];
    if (!grant) fail(403, "An active invitation is required.");
    p = {
      ...stamp(),
      name: a.name || a.email.split("@")[0],
      userId: a.id,
      guardians: [],
      admin: !!grant.bootstrap,
      nameSetupRequired: requireName,
    };
    s.people.push(p);
    s.giftPreferences.push(newPreference(p.id));
    if (spendingDefault && !s.spendingSettings.some((v) => v.userId === a.id))
      s.spendingSettings.push({
        ...stamp(),
        userId: a.id,
        enabled: true,
        summaries: true,
        enabledSource: "default",
      });
    if (grant.bootstrap) {
      grant.acceptedBy = a.id;
      touch(grant);
    }
  }
  // Verified sign-in uses account invitations, never family-group membership.
  for (const invitation of grants.filter(isAccountInvitation)) {
    invitation.acceptedBy = a.id;
    touch(invitation);
  }
  return p;
}
export function signupAllowed(s: State, email: string) {
  return s.invitations.some(
    (i) =>
      normalizedEmail(i.email) === normalizedEmail(email) &&
      activeInvitation(s, i),
  );
}
function checkImage(s: State, a: Actor, url: string) {
  if (!url) return;
  if (!/^\/api\/v1\/media\/[a-zA-Z0-9-]+$/.test(url))
    fail(400, "Choose an imported or uploaded image.");
  const id = url.split("/").pop();
  if (
    !s.media.some(
      (m) =>
        m.id === id &&
        !m.deletedAt &&
        (m.userId === a.id ||
          s.items.some(
            (i) => itemPhotos(i).includes(url) && itemVisible(s, a, i),
          )),
    )
  )
    fail(404, "Image not found.");
}
function checkPhotos(
  s: State,
  a: Actor,
  input: { image?: unknown; images?: unknown },
  previous?: { image?: unknown; images?: unknown },
) {
  const photos = itemPhotos(input);
  const before = previous ? itemPhotos(previous) : [];
  if (photos.length > itemPhotoLimit() && photos.length > before.length)
    fail(400, `Use up to ${itemPhotoLimit()} photos per item.`);
  for (const photo of photos) checkImage(s, a, photo);
}
const photoUrls = z.array(
  z
    .string()
    .regex(/^\/api\/v1\/media\/[a-zA-Z0-9-]+$/)
    .max(2048),
);
const draftOfferInput = z
  .object({
    id: z.string().max(128).optional(),
    url: z.string().max(2048).optional(),
    label: z.string().max(100).optional(),
    note: z.string().max(500).optional(),
    priceCents: z.number().int().min(0).max(100000000).nullable().optional(),
  })
  .strict();
const draftFieldsInput = z
  .record(z.string().max(40), z.unknown())
  .transform((fields, ctx) => {
    const result: import("../shared/model").ImportDraft["fields"] = {};
    for (const [key, value] of Object.entries(fields)) {
      const schema =
        key === "images"
          ? photoUrls
          : key === "shoppingOffers"
            ? z.array(draftOfferInput).max(30)
            : key === "products"
              ? z
                  .array(
                    productInput.partial().extend({
                      price: z.string().max(100).optional(),
                      title: z.string().max(160).optional(),
                      url: z.string().max(2048).optional(),
                      shoppingOffers: z
                        .array(draftOfferInput)
                        .max(30)
                        .optional(),
                    }),
                  )
                  .max(50)
              : z.union([z.string().max(5000), z.number().finite(), z.null()]);
      const parsed = schema.safeParse(value);
      if (!parsed.success) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Invalid ${key} in saved draft.`,
        });
      } else if (
        key === "products" &&
        Array.isArray(value) &&
        Array.isArray(parsed.data)
      ) {
        result[key] = parsed.data.map((product, index) =>
          Object.fromEntries(
            Object.entries(product).filter(([field]) =>
              Object.hasOwn(value[index], field),
            ),
          ),
        );
      } else result[key] = parsed.data;
    }
    return result;
  });
const productFields = z.object({
  priceSource: z.enum(["shops", "custom"]).optional(),
  shoppingOffers: z.array(shoppingOfferInput).max(30).optional(),
  primaryOfferId: z.string().optional(),
  images: photoUrls.optional(),
  spendingAllocations: allocationsInput.optional(),
  spendingListId: id.nullable().optional(),
  spendingOccasionId: id.nullable().optional(),
  spendingAssignmentToken: z.string().max(128).optional(),
  applyOccasionToExisting: z.boolean().optional(),
  occasionAssignmentToken: z.string().max(128).optional(),
  priority: z
    .enum(["most-wanted", "would-love", "nice-to-have"])
    .nullable()
    .optional(),
  title: text,
  description: z.string().max(5000).default(""),
  descriptionRich: noteDocumentSchema.nullable().optional(),
  url: z
    .string()
    .max(2048)
    .default("")
    .refine((v) => !v || /^https?:\/\//.test(v), "Use an HTTP or HTTPS URL."),
  image: z
    .string()
    .max(2048)
    .default("")
    .refine(
      (v) => !v || v.startsWith("/api/v1/media/"),
      "Choose an imported or uploaded image.",
    ),
  priceCents: z.number().int().min(0).max(100000000).nullable().default(null),
  priceMaxCents: z.number().int().min(0).max(100000000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
  quantity: z.number().int().min(1).max(999).default(1),
});
const productInput = productFields.extend({
  id: id.optional(),
  revision: revision.optional(),
});
const itemInput = productFields.extend({
  monetary: monetaryWishInput.nullable().optional(),
  kind: z.literal("group").optional(),
  products: z.array(productInput).min(1).max(50).optional(),
});

/** Preserve a range for older clients only when its lower price is unchanged. */
function normalizeItemPrice(
  input: { priceCents: number | null; priceMaxCents?: number | null },
  previous?: Item,
) {
  if (input.priceMaxCents === undefined) {
    if (
      previous &&
      isPriceRange(previous) &&
      input.priceCents !== previous.priceCents
    )
      fail(
        409,
        "This item has a price range. Refresh the editor before changing its price.",
      );
    input.priceMaxCents = previous?.priceMaxCents ?? null;
  }
  if (
    input.priceMaxCents !== null &&
    (input.priceCents === null || input.priceMaxCents <= input.priceCents)
  )
    fail(400, "The second price must be higher than the first.");
}
function itemPriceChanged(
  a: Item,
  b: { priceCents: number | null; priceMaxCents?: number | null },
) {
  return (
    a.priceCents !== b.priceCents ||
    (a.priceMaxCents ?? null) !== (b.priceMaxCents ?? null)
  );
}

function prepareGroupProductEdits(
  s: State,
  a: Actor,
  parent: Item,
  products: z.infer<typeof productInput>[],
) {
  const ids = products.flatMap((p) => (p.id ? [p.id] : []));
  if (new Set(ids).size !== ids.length) fail(400, "Choose each product once.");
  const editable = new Map(
    groupProducts(s, parent)
      .filter((child) => itemVisible(s, a, child) && canEdit(s, a, child))
      .map((child) => [child.id, child]),
  );
  for (const id of ids)
    if (!editable.has(id)) fail(404, "Product not found in this group.");
  const removed = [...editable.values()].filter(
    (child) => !ids.includes(child.id),
  );
  for (const child of removed) assertRemovalAllowed(s, a, "items", child.id);
  return { editable, removed };
}

function saveGroupProducts(
  s: State,
  a: Actor,
  parent: Item,
  products: z.infer<typeof productInput>[] | undefined,
  edits?: ReturnType<typeof prepareGroupProductEdits>,
) {
  if (parent.kind !== "group") {
    if (products) fail(400, "Add a group before adding products.");
    return;
  }
  if (products) {
    const { editable, removed } =
      edits ?? prepareGroupProductEdits(s, a, parent, products);
    for (const [position, input] of products.entries()) {
      const { id: childId, revision: childRevision, ...fields } = input;
      let child = childId ? editable.get(childId) : undefined;
      if (child && childRevision !== undefined)
        checkRevision(child, childRevision);
      const before = child ? structuredClone(child) : undefined;
      normalizeItemPrice(fields, child);
      normalizeNote(fields, child);
      checkPhotos(s, a, fields, child);
      if (!child) {
        child = {
          ...structuredClone(parent),
          ...stamp(),
          ...fields,
          kind: undefined,
          parentItemId: parent.id,
          position,
          pricing: undefined,
          purchaseOffers: undefined,
          productSources: undefined,
          recommendationEvidence: undefined,
          archived: false,
        };
        delete child.deletedAt;
        s.items.push(child);
        priceBaseline(child, "when added");
      } else {
        Object.assign(child, fields, { position });
        if (before!.url !== child.url)
          priceBaseline(child, "when link changed");
        else if (itemPriceChanged(before!, child)) {
          if (!child.pricing) priceBaseline(child, "when tracking started");
          child.pricing!.paused = true;
          delete child.pricing!.checkedAt;
          for (const watch of s.priceWatches.filter(
            (watch) => watch.itemId === child!.id,
          ))
            watch.reference = null;
        }
        touch(child);
      }
      if (before && itemPriceChanged(before, child))
        s.priceChanges.push({
          ...stamp(),
          itemId: child.id,
          generation: child.pricing!.generation,
          from: before.priceCents,
          to: child.priceCents,
          fromMaxCents: before.priceMaxCents ?? null,
          toMaxCents: child.priceMaxCents ?? null,
          source: "manual",
        });
      inheritGroupContext(parent, child);
      reconcileShoppingOffers(child, before);
    }
    for (const child of removed) {
      child.deletedAt = new Date().toISOString();
      touch(child);
    }
  }
  parent.url = "";
  parent.priceCents = null;
  parent.priceMaxCents = null;
  parent.quantity = 1;
  delete parent.shoppingOffers;
  delete parent.primaryOfferId;
  delete parent.pricing;
  reconcileItemGroups(s);
}

type GroupInviteAccount = Pick<Actor, "email" | "id">;

let commandDepth = 0;
export function command(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
  groupInviteAccount?: GroupInviteAccount,
): unknown {
  const activeReservations =
    commandDepth === 0
      ? new Set(s.reservations.filter((r) => r.quantity > 0).map((r) => r.id))
      : undefined;
  commandDepth++;
  try {
    const result = executeCommand(s, a, action, raw, groupInviteAccount);
    if (commandDepth === 1) {
      reconcileSharedCosts(s);
      for (const reservation of s.reservations) {
        if (
          activeReservations?.has(reservation.id) &&
          reservation.quantity === 0
        ) {
          reservation.cancellation = {
            actorId: s.people.some((person) => person.userId === a.id)
              ? a.id
              : undefined,
            reason: action.startsWith("admin.")
              ? "admin"
              : reservation.buyerId === a.id
                ? "buyer"
                : "access",
            at: new Date().toISOString(),
          };
        }
      }
    }
    return result;
  } finally {
    commandDepth--;
  }
}
function executeCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
  groupInviteAccount?: GroupInviteAccount,
): unknown {
  reconcileListPolicies(s);
  reconcileItemGroups(s);
  reconcileCoManagement(s);
  reconcilePrivacyReview(s);
  reconcileSpendingPrivacy(s);
  lifecycleBaseline(s);
  lockIdeaRecipients(s);
  reconcileGiftLifecycle(s);
  reconcileOffers(s);
  const beforeLists = new Map(
    s.lists.map((l) => [
      l.id,
      {
        revision: l.revision,
        name: l.name,
        description: l.description,
        groupIds: [...l.groupIds],
        mode: l.mode,
        timeZone: l.timeZone,
        revealAfter: l.revealAfter,
        archiveAfter: l.archiveAfter,
        archived: l.archived,
        deletedAt: l.deletedAt,
        revealExchangeGivers: l.revealExchangeGivers,
      },
    ]),
  );
  const beforeItems = new Map(s.items.map((i) => [i.id, i.revision]));
  if (commandDepth === 1) checkReviewedPolicyCommand(s, action, raw);
  const result = commandCore(s, a, action, raw, false, groupInviteAccount);
  reconcileListPolicies(s);
  reconcileItemGroups(s);
  reconcileCoManagement(s);
  const changedItems = action.startsWith("items.")
    ? s.items.filter((i) => i.revision !== beforeItems.get(i.id))
    : [];
  for (const i of changedItems) i.lastEditorId = a.id;
  if (
    result &&
    typeof result === "object" &&
    "id" in result &&
    "canEdit" in result &&
    changedItems.some((i) => i.id === result.id)
  )
    (result as GiftView).lastEditorName = name(s, a.id);
  for (const l of s.lists) {
    const grants = s.coManagement.filter(
      (g) => g.personId === l.ownerIds[0] && g.status === "active",
    );
    if (!grants.length) continue;
    const users = [grants[0].ownerId, ...grants.map((g) => g.helperId)];
    const eligible = l.ownerIds.length === 1 && l.pendingOwnerIds.length === 0;

    if (!eligible) continue;
    if (
      l.revision !== beforeLists.get(l.id)?.revision &&
      action.startsWith("lists.")
    ) {
      const before = beforeLists.get(l.id);
      const changes: string[] = [];
      if (before) {
        const fields = {
          name: "name",
          description: "description",
          mode: "gifting mode",
          timeZone: "time zone",
          revealAfter: "reveal date",
          archiveAfter: "archive date",
          archived: "archive status",
          deletedAt: "Trash status",
          revealExchangeGivers: "exchange reveal policy",
        } as const;
        for (const [key, label] of Object.entries(fields)) {
          const k = key as keyof typeof fields;
          if (before[k] !== l[k])
            changes.push(
              `${label}: ${String(before[k] ?? "none")} → ${String(l[k] ?? "none")}`,
            );
        }
        const added = l.groupIds.filter((id) => !before.groupIds.includes(id));
        const removed = before.groupIds.filter(
          (id) => !l.groupIds.includes(id),
        );
        if (added.length)
          changes.push(
            `shared with ${added.map((id) => s.groups.find((g) => g.id === id)?.name ?? "a group").join(", ")}`,
          );
        if (removed.length)
          changes.push(
            `stopped sharing with ${removed.map((id) => s.groups.find((g) => g.id === id)?.name ?? "a former group").join(", ")}`,
          );
      }
      coNotice(
        s,
        users,
        l.ownerIds[0],
        before
          ? `changed ${changes.length ? changes.join("; ") : "list organization"}.`
          : `created the wish list ${l.name}.`,
        a.id,
        { listId: l.id, content: true },
      );
    }
    for (const i of changedItems.filter(
      (i) => i.listId === l.id && i.publicationState !== "draft",
    )) {
      coNotice(s, users, l.ownerIds[0], "updated a wish.", a.id, {
        listId: l.id,
        itemId: i.id,
        content: true,
      });
    }
  }
  lockIdeaRecipients(s);
  reconcileGiftLifecycle(s);
  reconcileOffers(s);
  reconcilePrivacyReview(s);
  reconcileSpendingPrivacy(s);
  reconcilePurchaseReports(s);
  return result;
}
function commandCore(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
  wrapping = false,
  groupInviteAccount?: GroupInviteAccount,
): unknown {
  if (action === "monetary.save") return monetaryCommand(s, a, raw);
  if (action === "buying.batch") return buyingBatchCommand(s, a, raw);
  if (
    action === "purchase-reports.claim" ||
    action === "purchase-reports.claim-preview"
  )
    return purchaseClaimCommand(s, a, action, raw);
  if (action.startsWith("purchase-reports."))
    return purchaseReportCommand(s, a, action, raw);
  if (action.startsWith("co-management."))
    return coManagementCommand(s, a, action, raw);
  if (action.startsWith("friends.")) return friendCommand(s, a, action, raw);
  if (action === "items.reuse") return reuseWishes(s, a, raw);
  if (action === "items.reuse-options") return wishReuseOptions(s, a, raw);
  if (action === "items.idea-reuse") return reuseIdea(s, a, raw);
  if (action === "items.idea-reuse-options") return ideaReuseOptions(s, a, raw);
  if (action === "items.idea-reuse-review") return ideaReuseReview(s, a, raw);
  if (listActions.includes(action)) return listCommand(s, a, action, raw);
  if (givingActions.includes(action)) return givingCommand(s, a, action, raw);
  if (buyingActions.includes(action)) return buyingCommand(s, a, action, raw);
  if (exchangeActions.includes(action))
    return exchangeCommand(s, a, action, raw);
  if (action.startsWith("spending.")) return spendingCommand(s, a, action, raw);
  if (managementActions.includes(action))
    return managementCommand(s, a, action, raw);
  if (action === "stock.watch") return stockCommand(s, a, raw);
  if (action.startsWith("prices.")) return priceCommand(s, a, action, raw);
  const b = { ...(raw as Record<string, unknown>) };
  if (
    [
      "notifications.read",
      "notifications.dismiss",
      "notifications.undo",
      "follows.update",
      "watches.update",
    ].includes(action)
  )
    return activityCommand(s, a, action, raw);
  switch (action) {
    case "privacy.review": {
      const p = z
        .object({
          id,
          revision,
          kind: z.enum(["note", "reservation"]),
          ordinary: z.boolean().optional(),
          authorOnly: z.boolean().optional(),
          exchangeId: id.optional(),
          giverId: id.optional(),
          exchangeRecipientId: id.optional(),
        })
        .parse(b);
      const r =
        p.kind === "note"
          ? s.comments.find(
              (c) =>
                c.id === p.id && c.authorId === a.id && noteNeedsReview(s, c),
            )
          : s.reservations.find(
              (r) =>
                r.id === p.id &&
                r.buyerId === a.id &&
                reservationNeedsReview(s, r),
            );
      if (!r) fail(404, "Review is no longer available.");
      checkRevision(r, p.revision);
      const item = getItem(s, a, r.itemId);
      if (
        p.kind === "note"
          ? !("body" in r && noteVisible(s, a, item, r.giverId, r))
          : recipient(s, a, item)
      )
        fail(403, "This review is unavailable.");
      if (!p.ordinary && !p.exchangeId && !(p.kind === "note" && p.authorOnly))
        fail(400, "Choose an audience before confirming.");
      if (p.kind === "note" && p.authorOnly) {
        Object.assign(r, { authorOnly: true });
      } else {
        const context = resolveShoppingContext(s, a, item, p);
        if (
          p.kind === "reservation" &&
          context &&
          s.contributions.some((c) => c.reservationId === r.id)
        )
          fail(
            409,
            "A gift with contributions cannot become an exchange gift.",
          );
        if (p.kind === "note") {
          const c = s.comments.find((c) => c.id === r.id)!;
          validateMentions(
            s,
            a,
            item,
            c.body,
            c.mentions ?? [],
            context?.giverId,
            true,
          );
        }
        Object.assign(r, context ?? {}, { ordinary: !context });
        if (context && "buyerId" in r) reconcileReviewedReceipt(s, r);
      }
      for (const notice of s.notices.filter(
        (n) => n.commentId === r.id || n.reservationId === r.id,
      )) {
        notice.readAt ??= new Date().toISOString();
        touch(notice);
      }
      delete r.privacyReview;
      touch(r);
      return { ok: true };
    }

    case "gift-preferences.update":
      return updateGiftPreferences(s, a, raw);
    case "households.create": {
      const p = z.object({ groupId: id, name: text }).parse(b);
      managedGroup(s, a, p.groupId);
      const household = { ...stamp(), ...p };
      s.households.push(household);
      return household;
    }
    case "households.update": {
      const p = z.object({ id, revision, name: text }).parse(b);
      const household =
        s.households.find((h) => h.id === p.id) ??
        fail(404, "Household not found.");
      managedGroup(s, a, household.groupId);
      checkRevision(household, p.revision);
      household.name = p.name;
      touch(household);
      return household;
    }
    case "households.delete": {
      const p = z.object({ id, revision }).parse(b);
      const household =
        s.households.find((h) => h.id === p.id) ??
        fail(404, "Household not found.");
      managedGroup(s, a, household.groupId);
      checkRevision(household, p.revision);
      const affected = new Set(
        s.householdMemberships
          .filter((m) => m.householdId === p.id)
          .map((m) => m.personId),
      );
      s.householdMemberships = s.householdMemberships.filter(
        (m) => m.householdId !== p.id,
      );
      s.households = s.households.filter((h) => h.id !== p.id);
      s.follows = s.follows.filter(
        (f) => f.target !== "household" || f.targetId !== p.id,
      );
      s.people.filter((p) => affected.has(p.id)).forEach(touch);
      return { ok: true };
    }
    case "households.memberships": {
      const p = z
        .object({ groupId: id, personId: id, revision, householdIds: ids })
        .parse(b);
      const group =
        s.groups.find(
          (g) =>
            g.id === p.groupId && (member(g, a) || administersGroup(s, a, g)),
        ) ?? fail(404, "Family group not found.");
      const person =
        peopleForGroup(s.people, group).find((q) => q.id === p.personId) ??
        fail(404, "Person not found in this family group.");
      if (!administersGroup(s, a, group) && !controls(s, a, person.id))
        fail(
          403,
          "Only the family-group owner or this person's controller can change their households.",
        );
      checkRevision(person, p.revision);
      const householdIds = new Set(
        s.households.filter((h) => h.groupId === group.id).map((h) => h.id),
      );
      if (p.householdIds.some((id) => !householdIds.has(id)))
        fail(400, "Choose households in this family group.");
      s.householdMemberships = s.householdMemberships.filter(
        (m) =>
          m.personId !== person.id ||
          !householdIds.has(m.householdId) ||
          p.householdIds.includes(m.householdId),
      );
      for (const householdId of p.householdIds) {
        if (
          !s.householdMemberships.some(
            (m) => m.personId === person.id && m.householdId === householdId,
          )
        )
          s.householdMemberships.push({
            ...stamp(),
            householdId,
            personId: person.id,
          });
      }
      touch(person);
      return { ok: true };
    }
    case "groups.create": {
      const p = z.object({ name: text }).parse(b);
      const g: Group = {
        ...stamp(),
        name: p.name,
        ownerId: a.id,
        memberIds: [a.id],
      };
      s.groups.push(g);
      return g;
    }
    case "groups.event-leaders": {
      const p = z
        .object({
          groupId: id,
          revision,
          userIds: z.array(z.string().min(1)).max(100),
        })
        .parse(b);
      const group = ownedGroup(s, a, p.groupId);
      checkRevision(group, p.revision);
      if (
        new Set(p.userIds).size !== p.userIds.length ||
        p.userIds.some(
          (userId) =>
            !group.memberIds.includes(userId) || userId === group.ownerId,
        )
      )
        fail(400, "Choose current members other than the family-group owner.");
      group.eventLeaderIds = p.userIds;
      touch(group);
      return { ok: true };
    }
    case "group-events.create": {
      if (b.mode === "after-giving" && b.revealAfter)
        fail(400, "Reveal after giving cannot use a scheduled gift summary.");
      const p = eventInput
        .extend({ groupId: id, participantIds: ids.min(1) })
        .parse(b);
      const group = managedEventGroup(s, a, p.groupId);
      checkEventParticipants(s, group, p.participantIds);
      if (p.revealExchangeGivers && !p.revealAfter)
        fail(400, "Choose a reveal date to reveal exchange givers.");
      const event: GroupEvent = {
        ...stamp(),
        ...p,
        archived: false,
        modeLocked: false,
        revealPolicyLocked: true,
        timeZone: p.timeZone ?? "UTC",
        revealExchangeGivers: p.revealExchangeGivers ?? false,
      };
      s.groupEvents.push(event);
      syncEventLists(s, event);
      return { id: event.id };
    }
    case "group-events.repeat": {
      const p = eventInput
        .extend({
          sourceId: id,
          sourceRevision: revision,
          participantIds: ids.min(1),
        })
        .parse(b);
      const source =
        s.groupEvents.find(
          (event) => event.id === p.sourceId && !event.deletedAt,
        ) ?? fail(404, "Event not found.");
      managedEventGroup(s, a, source.groupId);
      checkRevision(source, p.sourceRevision);
      for (const date of [p.archiveAfter, p.revealAfter]) {
        if (dateHasElapsed(date, p.timeZone ?? "UTC"))
          fail(400, "Choose new dates that have not already passed.");
      }
      // Only creation fields are accepted. Source activity and list IDs are never copied.
      return command(s, a, "group-events.create", {
        ...p,
        groupId: source.groupId,
      });
    }
    case "group-events.update": {
      const p = eventInput
        .extend({ id, revision, archived: z.boolean() })
        .parse(b);
      const event =
        s.groupEvents.find((event) => event.id === p.id && !event.deletedAt) ??
        fail(404, "Event not found.");
      const group = managedEventGroup(s, a, event.groupId);
      checkRevision(event, p.revision);
      if (group.ownerId !== a.id && !group.eventLeaderIds?.includes(a.id)) {
        for (const key of [
          "mode",
          "revealAfter",
          "revealExchangeGivers",
          "timeZone",
        ] as const)
          if (
            JSON.stringify(p[key] ?? event[key]) !== JSON.stringify(event[key])
          )
            fail(
              403,
              "Reveal settings remain with the owner and event leaders.",
            );
      }
      checkEventParticipants(s, group, p.participantIds);
      checkSharedListPolicy(
        {
          ...event,
          modeLocked: event.modeLocked ?? true,
          revealPolicyLocked: true,
        },
        { ...event, ...p },
      );
      if (listIsArchived(event) && !p.archived) p.archiveAfter = null;
      const guidelineChanged =
        p.spendingGuidelineCents !== undefined &&
        (event.spendingGuidelineCents ?? null) !== p.spendingGuidelineCents;
      if (event.mode !== p.mode)
        event.policyRevision = (event.policyRevision ?? 0) + 1;
      Object.assign(event, p);
      touch(event);
      syncEventLists(s, event);
      if (guidelineChanged)
        notify(s, "access", group.memberIds, {
          groupEventId: event.id,
          actorId: a.id,
          action: "spending-guideline-updated",
        });
      return { id: event.id };
    }
    case "groups.request-invitation": {
      const p = z
        .object({ groupId: id, email: z.string().trim().pipe(z.email()) })
        .parse(b);
      const group =
        s.groups.find((g) => g.id === p.groupId && member(g, a)) ??
        fail(404, "Family group not found.");
      const email = normalizedEmail(p.email);
      if (
        s.groupInviteRequests.some(
          (r) =>
            r.groupId === group.id &&
            r.email === email &&
            r.status === "pending",
        )
      )
        fail(409, "An invitation request is already pending for this email.");
      const request = {
        ...stamp(),
        groupId: group.id,
        email,
        requestedBy: a.id,
        status: "pending" as const,
      };
      s.groupInviteRequests.push(request);
      emitActivity(
        s,
        "invitation",
        [...new Set([group.ownerId, ...(group.adminIds ?? [])])],
        {
          actorId: a.id,
          action: "group-invitation-request",
        },
      );
      return request;
    }
    case "groups.respond-invitation": {
      const p = z
        .object({ id, decision: z.enum(["approve", "decline", "withdraw"]) })
        .parse(b);
      const request =
        s.groupInviteRequests.find(
          (r) => r.id === p.id && r.status === "pending",
        ) ?? fail(404, "Request is no longer pending.");
      const group =
        s.groups.find((g) => g.id === request.groupId) ??
        fail(404, "Family group not found.");
      if (p.decision === "withdraw") {
        if (request.requestedBy !== a.id)
          fail(403, "Only the requester can withdraw this request.");
        request.status = "withdrawn";
      } else {
        if (!isFamilyAdmin(group, a.id))
          fail(403, "Only a family admin can review this request.");
        if (!group.memberIds.includes(request.requestedBy))
          fail(409, "The requester has left this family group.");
        if (p.decision === "approve")
          command(
            s,
            a,
            "groups.invite",
            {
              groupId: group.id,
              email: request.email,
            },
            groupInviteAccount,
          );
        request.status = p.decision === "approve" ? "approved" : "declined";
        emitActivity(s, "invitation", [request.requestedBy], {
          actorId: a.id,
          action: "group-invitation-response",
        });
      }
      touch(request);
      return { ok: true };
    }
    case "invitations.create":
    case "groups.invite": {
      const p: { email: string; groupId?: string } = (
        action === "groups.invite"
          ? z.object({ groupId: id, email: z.string().trim().pipe(z.email()) })
          : z.object({ email: z.string().trim().pipe(z.email()) }).strict()
      ).parse(b);
      const groupId = p.groupId;
      const email = normalizedEmail(p.email);
      let groupRevision: number | undefined;
      if (groupId) {
        const group =
          s.groups.find(
            (g) =>
              g.id === groupId && (member(g, a) || administersGroup(s, a, g)),
          ) ?? fail(404, "Family group not found.");
        if (!canInviteToGroup(s, group, a.id))
          fail(403, "Ask the group owner to approve an invitation.");
        const recipientId =
          email === normalizedEmail(a.email)
            ? a.id
            : groupInviteAccount &&
                normalizedEmail(groupInviteAccount.email) === email
              ? groupInviteAccount.id
              : undefined;
        if (recipientId && group.memberIds.includes(recipientId))
          fail(409, "This person already belongs to the family group.");
        groupRevision = group.revision;
        if (
          s.invitations.some(
            (i) =>
              i.groupId === groupId &&
              i.email === email &&
              activeInvitation(s, i, recipientId),
          )
        )
          fail(409, "An invitation is already pending for this email.");
      } else {
        if (!s.people.some((person) => person.userId === a.id))
          fail(403, "Sign in to invite someone.");
        if (
          s.invitations.some(
            (i) =>
              isAccountInvitation(i) &&
              invitationIsPending(i) &&
              i.invitedById === a.id &&
              i.email === normalizedEmail(p.email),
          )
        )
          fail(409, "You already have a pending invitation for this address.");
      }
      const inv = {
        ...stamp(),
        email,
        ...(groupId ? { groupId, groupRevision } : {}),
        invitedById: a.id,
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      };
      s.invitations.push(inv);
      s.notices.push({
        ...stamp(),
        userId: `invitation:${inv.id}`,
        event: "invitation",
        invitationId: inv.id,
        status: "pending",
        attempts: 0,
        delivered: [],
      });
      return inv;
    }
    case "invitations.decline": {
      const { id: requestId } = z.object({ id }).parse(b);
      const inv =
        s.invitations.find(
          (i) =>
            i.id === requestId &&
            i.friendEntryId &&
            i.email === normalizedEmail(a.email) &&
            invitationIsPending(i),
        ) ?? fail(404, "Invitation not found.");
      inv.declined = true;
      touch(inv);
      return { ok: true };
    }
    case "invitations.accept": {
      const p = z.object({ id }).parse(b);
      const inv =
        s.invitations.find(
          (i) =>
            i.id === p.id &&
            i.email === normalizedEmail(a.email) &&
            activeInvitation(s, i, a.id),
        ) ?? fail(404, "Invitation not found.");
      if (inv.friendEntryId) return acceptFriend(s, a, inv);
      const g =
        s.groups.find((g) => g.id === inv.groupId) ??
        fail(404, "Family group not found.");
      if (!groupInvitationAuthorized(s, inv))
        fail(404, "Invitation not found.");
      g.memberIds = [...new Set([...g.memberIds, a.id])];
      inv.acceptedBy = a.id;
      touch(inv);
      touch(g);
      return { ok: true };
    }
    case "invitations.revoke": {
      const p = z.object({ id }).parse(b);
      const inv =
        s.invitations.find((i) => i.id === p.id) ??
        fail(404, "Invitation not found.");
      if (isAccountInvitation(inv) || inv.friendEntryId) {
        if (inv.invitedById !== a.id) fail(404, "Invitation not found.");
        if (!invitationIsPending(inv))
          fail(409, "This invitation is no longer pending.");
      } else {
        const group =
          s.groups.find(
            (g) =>
              g.id === inv.groupId &&
              (member(g, a) || administersGroup(s, a, g)),
          ) ?? fail(404, "Invitation not found.");
        if (!administersGroup(s, a, group) && inv.invitedById !== a.id)
          fail(
            403,
            "Only the owner or authorized sender can cancel this invitation.",
          );
      }
      inv.revoked = true;
      for (const link of s.links.filter(
        (l) => l.kind === "profile" && l.invitationId === inv.id && !l.consumed,
      )) {
        link.consumed = true;
        link.cancelled = true;
        touch(link);
      }
      touch(inv);
      return { ok: true };
    }
    case "groups.remove": {
      const p = z.object({ groupId: id, userId: z.string() }).parse(b);
      const g =
        s.groups.find(
          (g) =>
            g.id === p.groupId && (member(g, a) || administersGroup(s, a, g)),
        ) ?? fail(404, "Family group not found.");
      if (p.userId !== a.id && !administersGroup(s, a, g))
        fail(403, "Only the owner can remove another member.");
      if (g.ownerId === p.userId)
        fail(409, "Transfer ownership before leaving.");
      if (g.memberIds.includes(p.userId)) {
        // Use an ordered revision so a fresh invitation can be issued immediately.
        g.invitationRemovals = {
          ...g.invitationRemovals,
          [p.userId]: g.revision + 1,
        };
        const removedAccount = p.userId === a.id ? a : groupInviteAccount;
        for (const invite of s.invitations) {
          if (
            invite.groupId === g.id &&
            invitationIsPending(invite) &&
            (invite.invitedById === p.userId ||
              (removedAccount?.id === p.userId &&
                normalizedEmail(invite.email) ===
                  normalizedEmail(removedAccount.email)))
          ) {
            invite.revoked = true;
            touch(invite);
          }
        }
      }
      g.memberIds = g.memberIds.filter((u) => u !== p.userId);
      g.adminIds = (g.adminIds ?? []).filter((u) => u !== p.userId);
      g.eventLeaderIds = (g.eventLeaderIds ?? []).filter((u) => u !== p.userId);
      reconcileEventParticipants(s);
      reconcileHouseholds(s);
      touch(g);
      reconcileAccess(s);
      return { ok: true };
    }
    case "groups.transfer": {
      const p = z
        .object({ groupId: id, userId: z.string(), email: z.email() })
        .parse(b);
      const g = ownedGroup(s, a, p.groupId);
      if (!g.memberIds.includes(p.userId) || p.userId === a.id)
        fail(400, "Choose another member.");
      s.links.push({
        ...stamp(),
        kind: "ownership",
        requestedBy: a.id,
        userId: p.userId,
        targetId: g.id,
        email: normalizedEmail(p.email),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        consumed: false,
      });
      emitActivity(s, "invitation", [p.userId], {
        linkId: s.links.at(-1)!.id,
        action: "ownership-request",
        actorId: a.id,
      });
      return { ok: true };
    }
    case "links.accept": {
      const p = z
        .object({
          id,
          preferenceSource: z.enum(["account", "managed"]).default("account"),
        })
        .parse(b);
      const l =
        s.links.find(
          (l) =>
            l.id === p.id &&
            !l.consumed &&
            Date.parse(l.expiresAt) > Date.now(),
        ) ?? fail(404, "Request not found.");
      if (l.kind === "ownership") {
        if (l.userId !== a.id || l.email !== normalizedEmail(a.email))
          fail(404, "Request not found.");
        const g =
          s.groups.find(
            (g) =>
              g.id === l.targetId &&
              g.ownerId === l.requestedBy &&
              member(g, a),
          ) ?? fail(404, "Family group not found.");
        g.ownerId = a.id;
        touch(g);
      } else if (l.kind === "profile") {
        if (l.email !== normalizedEmail(a.email))
          fail(404, "Request not found.");
        const p =
          s.people.find(
            (p) =>
              p.id === l.targetId && !p.userId && profileOwner(p) === l.userId,
          ) ?? fail(404, "Profile not found.");
        takeOverProfile(
          s,
          a,
          p,
          b.preferenceSource === "managed" ? "managed" : "account",
        );
      } else fail(400, "Use Telegram to link this account.");
      l.consumed = true;
      touch(l);
      reconcileEventParticipants(s);
      reconcileHouseholds(s);
      return { ok: true };
    }
    case "people.create": {
      const p = z
        .object({ name: text, managedGroupIds: ids.default([]) })
        .parse(b);
      checkGroups(s, a, p.managedGroupIds);
      const person: Person = {
        ...stamp(),
        ...p,
        guardians: [a.id],
        managedOwnerId: a.id,
      };
      s.people.push(person);
      return person;
    }
    case "people.update": {
      const p = z
        .object({
          id,
          revision,
          name: text,
          managedGroupIds: ids.optional(),
          managerUserIds: z
            .array(z.string().min(1).max(255))
            .min(1)
            .max(100)
            .refine((v) => new Set(v).size === v.length, "Duplicate managers.")
            .optional(),
        })
        .parse(b);
      const person =
        s.people.find((q) => q.id === p.id && controls(s, a, q.id)) ??
        fail(404, "Profile not found.");
      checkRevision(person, p.revision);
      if (p.managerUserIds) validateManagers(s, a, person, p.managerUserIds);
      if (!person.userId && p.managedGroupIds)
        checkGroups(s, a, p.managedGroupIds);
      person.name = p.name;
      if (p.managerUserIds) {
        person.guardians = p.managerUserIds;
        person.managedOwnerId = a.id;
      }
      if (!person.userId && p.managedGroupIds) {
        person.managedGroupIds = [
          ...new Set([
            ...(person.managedGroupIds ?? []).filter(
              (id) =>
                !groupAccess(s, a, id) &&
                s.groups.some(
                  (g) =>
                    g.id === id &&
                    person.guardians.some((u) => g.memberIds.includes(u)),
                ),
            ),
            ...p.managedGroupIds,
          ]),
        ];
      }
      if (p.managerUserIds) {
        person.managedGroupIds = person.managedGroupIds?.filter((id) =>
          s.groups.some(
            (g) =>
              g.id === id &&
              person.guardians.some((u) => g.memberIds.includes(u)),
          ),
        );
      }
      if (p.managerUserIds || (!person.userId && p.managedGroupIds)) {
        reconcileEventParticipants(s);
        reconcileHouseholds(s);
        reconcileAccess(s);
      }
      touch(person);
      return person;
    }
    case "people.cancel-link": {
      const { id: linkId } = z.object({ id }).parse(b);
      const link =
        s.links.find(
          (l) =>
            l.id === linkId &&
            l.kind === "profile" &&
            l.userId === a.id &&
            !l.consumed,
        ) ?? fail(404, "Takeover request not found.");
      link.consumed = true;
      link.cancelled = true;
      touch(link);
      const invitation = s.invitations.find((i) => i.id === link.invitationId);
      if (invitation && !invitation.acceptedBy) {
        invitation.revoked = true;
        touch(invitation);
      }
      return { ok: true };
    }
    case "people.link": {
      const p = z.object({ id, email: z.email() }).parse(b);
      const person =
        s.people.find(
          (q) => q.id === p.id && !q.userId && profileOwner(q) === a.id,
        ) ?? fail(404, "Managed profile not found.");
      for (const link of s.links.filter(
        (l) => l.kind === "profile" && l.targetId === person.id && !l.consumed,
      )) {
        link.consumed = true;
        link.cancelled = true;
        touch(link);
        const oldInvitation = s.invitations.find(
          (i) => i.id === link.invitationId,
        );
        if (oldInvitation && !oldInvitation.acceptedBy) {
          oldInvitation.revoked = true;
          touch(oldInvitation);
        }
      }
      // Each takeover owns its signup grant. Cancelling it must not revoke a
      // separate account invitation or another profile's takeover invitation.
      const invitation: State["invitations"][number] = {
        ...stamp(),
        email: normalizedEmail(p.email),
        invitedById: a.id,
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      };
      s.invitations.push(invitation);
      s.notices.push({
        ...stamp(),
        userId: `invitation:${invitation.id}`,
        event: "invitation",
        invitationId: invitation.id,
        status: "pending",
        attempts: 0,
        delivered: [],
      });
      s.links.push({
        ...stamp(),
        kind: "profile",
        invitationId: invitation.id,
        userId: a.id,
        targetId: person.id,
        email: normalizedEmail(p.email),
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        consumed: false,
      });
      return { ok: true };
    }
    case "items.create": {
      const p = itemInput
        .extend({
          publicationState: z.enum(["draft", "published"]).default("published"),
          archived: z.boolean().default(false),
          listId: id.optional(),
          friendEntryId: id.optional(),
          recipientIds: ids.default([]),
          excludedUserIds: excludedAccounts.default([]),
          groupIds: ids.default([]),
          visibility: z
            .enum(["private", "hidden", "visible", "restricted"])
            .default("private"),
          allowDuplicate: z.boolean().default(false),
          importId: id.optional(),
          importDraftRevision: z.number().int().optional(),
        })
        .parse(b);
      if (p.kind === "group" && !p.products?.length && !wrapping)
        fail(400, "Add at least one product to the group.");
      if (p.monetary && (p.kind || p.products))
        fail(400, "Money and gift cards cannot be product groups.");
      if (p.monetary && !p.listId && p.monetary.targetCents)
        fail(400, "Shared goals belong to wishes.");
      if (p.monetary) {
        p.quantity = 1;
        p.priceCents = null;
        p.priceMaxCents = null;
        p.priceSource = "custom";
        p.shoppingOffers = [];
        p.primaryOfferId = undefined;
      }
      normalizeItemPrice(p);
      normalizeNote(p);
      p.images = itemPhotos(p);
      if (!p.image) p.image = p.images[0] ?? "";
      checkPhotos(
        s,
        a,
        p,
        s.imports.find(
          (j) =>
            j.id === p.importId &&
            j.userId === a.id &&
            j.draft?.state === "active",
        )?.draft?.fields,
      );
      if (!p.listId && p.publicationState === "draft")
        fail(400, "Drafts belong to a wish list.");
      let recipients = p.recipientIds;
      if (p.listId) {
        if (p.friendEntryId)
          fail(400, "Friend ideas stay separate from wish lists.");
        const l =
          s.lists.find(
            (l) =>
              l.id === p.listId &&
              !l.deletedAt &&
              !listIsArchived(l) &&
              listCanEdit(s, a, l),
          ) ?? fail(404, "List not found.");
        recipients = l.ownerIds;
      } else {
        if (recipients.length > 20) fail(400, "Choose at most 20 recipients.");
        checkRecipients(s, a, recipients);
        checkIdeaExclusions(
          s,
          a,
          p.visibility,
          p.groupIds,
          p.excludedUserIds,
          s.imports.find(
            (j) =>
              j.id === p.importId &&
              j.userId === a.id &&
              j.draft?.state === "active",
          )?.draft?.excludedUserIds,
        );
        if (
          recipients.length !== 1 &&
          recipients.some((r) =>
            s.friendEntries.some((f) => f.personId === r && !f.connectedAt),
          )
        )
          fail(400, "Choose one friend for this idea.");
        const context = friendContext(s, a, recipients[0], p.friendEntryId);
        p.friendEntryId = context?.id;
        checkFriendAudience(s, a, context, p.visibility, p.groupIds);
        if (selfRecipient(s, a, recipients))
          fail(400, "Add items for yourself to a wish list.");
        checkGroups(s, a, p.groupIds);
        if (p.visibility !== "private" && !p.groupIds.length)
          fail(400, "Select a family group to share this idea.");
      }
      const savedIdeaOccasion = !p.listId
        ? s.imports.find(
            (j) =>
              j.id === p.importId &&
              j.userId === a.id &&
              j.draft?.kind === "idea" &&
              j.draft.state === "active",
          )?.draft?.spendingOccasionId
        : undefined;
      // Hidden tracking controls must not erase a saved draft's private default.
      if (p.spendingOccasionId === undefined && savedIdeaOccasion !== undefined)
        p.spendingOccasionId = savedIdeaOccasion;
      if (p.spendingOccasionId !== undefined) {
        if (p.listId)
          fail(400, "Personal occasion defaults belong to gift ideas.");
        if (p.spendingOccasionId !== savedIdeaOccasion)
          validateIdeaOccasion(s, a, p.spendingOccasionId);
      }
      if (p.spendingAllocations) {
        if (p.listId) fail(400, "Wish-list items use their source list.");
        p.spendingAllocations = allocationContext(
          s,
          a,
          p.spendingAllocations,
          recipients,
        );
      }
      if (p.spendingListId) {
        if (p.listId) fail(400, "Wish-list items use their source list.");
        listContext(s, a, p.spendingListId, recipients);
      }
      const duplicate = s.items.find(
        (i) =>
          itemVisible(s, a, i) &&
          !itemTrashed(s, i) &&
          !archived(s, i) &&
          i.recipientIds.some((r) => recipients.includes(r)) &&
          ((p.url && canonicalUrl(i.url) === canonicalUrl(p.url)) ||
            i.title.toLowerCase() === p.title.toLowerCase()),
      );
      if (duplicate && !p.allowDuplicate)
        return { duplicate: giftView(s, a, duplicate) };
      const {
        allowDuplicate,
        importId,
        importDraftRevision,
        spendingAssignmentToken,
        applyOccasionToExisting,
        occasionAssignmentToken,
        products,
        ...fields
      } = p;
      const imported = s.imports.find(
        (j) =>
          j.id === importId &&
          j.userId === a.id &&
          j.status === "complete" &&
          j.url === p.url,
      );
      const i: Item = {
        ...stamp(),
        ...fields,
        recipientIds: [...recipients],
        creatorId: a.id,
        ...(p.publicationState === "draft" ? { draftOwnerId: a.id } : {}),
        archived: false,
        currency: "USD",
        ...(imported
          ? {
              importedAt: imported.result?.importedAt,
              source: imported.result?.source,
              productSources: imported.result?.productSources
                ?.map((source) => ({
                  ...source,
                  fields: source.fields.filter(
                    (field) => fields[field] === imported.result?.[field],
                  ),
                }))
                .filter((source) => source.fields.length),
            }
          : {}),
      };
      const draftImport = s.imports.find(
        (j) => j.id === importId && j.userId === a.id && j.draft,
      );
      if (draftImport) {
        if (
          importDraftRevision !== undefined &&
          importDraftRevision !== draftImport.draft!.revision
        )
          fail(409, "This draft changed. Reopen it before saving.");
        if (
          draftImport.draft!.kind === "idea"
            ? !!p.listId ||
              [...p.recipientIds].sort().join() !==
                [
                  ...(draftImport.draft!.recipientIds ?? [
                    draftImport.draft!.recipientId!,
                  ]),
                ]
                  .sort()
                  .join()
            : p.listId !== draftImport.draft!.listId
        )
          fail(409, "The draft destination changed. Reopen it before saving.");
        // The lookup URL is immutable provenance. Review can change the product
        // link, select another shop, remove links, or turn this into a group.
        // Draft identity, revision and destination above protect publication.
        if (draftImport.draft!.state !== "active")
          fail(409, "This draft has already been added or changed.");
        draftImport.draft!.state = "published";
        touch(draftImport);
      }
      setItemArchived(i, p.archived);
      priceBaseline(i, "when added");
      s.items.push(i);
      reconcileShoppingOffers(i);
      saveGroupProducts(s, a, i, products);
      if (i.listId && i.publicationState !== "draft" && !i.archived)
        emitActivity(
          s,
          "wishlist",
          accountIds(s).filter((userId) => followsItem(s, userId, i)),
          { itemId: i.id, listId: i.listId, actorId: a.id },
        );
      return giftView(s, a, i);
    }
    case "items.publish": {
      const p = z.object({ id, revision }).passthrough().parse(b);
      const i = getItem(s, a, p.id);
      if (!canEdit(s, a, i)) fail(404, "Item not found.");
      checkRevision(i, p.revision);
      if (
        !i.listId ||
        i.publicationState !== "draft" ||
        !s.lists.some(
          (l) => l.id === i.listId && !l.deletedAt && !listIsArchived(l),
        )
      )
        fail(409, "Only drafts on active wish lists can be published.");
      commandCore(s, a, "items.update", {
        ...b,
        archived: b.archived ?? i.archived,
      });
      i.publicationState = "published";
      delete i.draftOwnerId;
      touch(i);
      if (i.kind !== "group") priceBaseline(i, "when added");
      reconcileItemGroups(s);
      if (!i.archived)
        emitActivity(
          s,
          "wishlist",
          accountIds(s).filter((userId) => followsItem(s, userId, i)),
          { itemId: i.id, listId: i.listId, actorId: a.id },
        );
      return giftView(s, a, i);
    }
    case "items.update": {
      const existing = getItem(s, a, id.parse(b.id));
      if (
        isPriceRange(existing) &&
        b.priceMaxCents === undefined &&
        b.priceCents !== undefined &&
        b.priceCents !== existing.priceCents
      )
        fail(
          409,
          "This item has a price range. Refresh the editor before changing its price.",
        );
      if (existing.priceSource && b.priceSource === undefined) {
        if (
          (b.priceCents !== undefined &&
            b.priceCents !== existing.priceCents) ||
          (b.priceMaxCents !== undefined &&
            b.priceMaxCents !== existing.priceMaxCents) ||
          (b.shoppingOffers !== undefined &&
            JSON.stringify(b.shoppingOffers) !==
              JSON.stringify(existing.shoppingOffers))
        )
          fail(409, "Refresh the editor before changing its price or shops.");
        b.priceSource = existing.priceSource;
      }
      const detailsOnly = !ordinaryItemEditor(s, a, existing);
      if (detailsOnly) {
        if (!canEdit(s, a, existing)) fail(403, "You cannot edit this item.");
        if (b.kind !== undefined && b.kind !== existing.kind)
          fail(403, "Only the item owner can change its grouping.");
        const allowed = new Set([
          "id",
          "revision",
          "title",
          "description",
          "descriptionRich",
          "url",
          "image",
          "images",
          "priceCents",
          "priceMaxCents",
          "priceSource",
          "currency",
          "tags",
          "quantity",
          "priority",
          "archived",
          "shoppingOffers",
          "primaryOfferId",
          "products",
          "kind",
          "monetary",
        ]);
        if (Object.keys(b).some((key) => !allowed.has(key)))
          fail(
            403,
            "Sharing, recipients and private settings remain with their authorized editors.",
          );
        for (const key of allowed)
          if (!(key in b) && key in existing)
            b[key] = existing[key as keyof Item];
        Object.assign(b, {
          visibility: existing.visibility,
          groupIds: existing.groupIds,
        });
      }
      const p = itemInput
        .extend({
          id,
          revision,
          archived: z.boolean(),
          visibility: z.enum(["private", "hidden", "visible", "restricted"]),
          groupIds: ids,
          recipientIds: ids.optional(),
          friendEntryId: id.optional(),
          excludedUserIds: excludedAccounts.optional(),
          importId: id.optional(),
          importDraftRevision: z.number().int().optional(),
        })
        .parse(b);
      const i = getItem(s, a, p.id);
      if (!canEdit(s, a, i)) fail(403, "You cannot edit this item.");
      checkRevision(i, p.revision);
      if (p.monetary === undefined) p.monetary = i.monetary;
      if (
        p.monetary?.type !== i.monetary?.type ||
        p.monetary?.merchant !== i.monetary?.merchant
      )
        fail(409, "Create a new wish to change the gift type or store.");
      if (
        i.monetary &&
        (p.kind ||
          p.products ||
          (p.recipientIds &&
            [...p.recipientIds].sort().join() !==
              [...i.recipientIds].sort().join()))
      )
        fail(409, "Create a new gift to change its recipients or grouping.");
      if (p.archived && !i.archived) assertRemovalAllowed(s, a, "items", i.id);
      // Authorize against the current group before changing inherited context.
      const productEdits =
        i.kind === "group" && p.products
          ? prepareGroupProductEdits(s, a, i, p.products)
          : undefined;
      if (p.monetary) {
        p.quantity = 1;
        p.priceCents = null;
        p.priceMaxCents = null;
        p.priceSource = "custom";
        p.shoppingOffers = [];
        p.primaryOfferId = undefined;
      }
      normalizeItemPrice(p, i);
      if (i.kind !== "group" && p.kind === "group") {
        if (i.parentItemId) fail(400, "Groups cannot contain other groups.");
        if (!p.products?.some((product) => product.id === i.id))
          fail(400, "Keep the original product in the group.");
        if (
          p.visibility !== i.visibility ||
          p.groupIds.join() !== i.groupIds.join() ||
          (p.recipientIds && p.recipientIds.join() !== i.recipientIds.join()) ||
          (p.excludedUserIds &&
            p.excludedUserIds.join() !== (i.excludedUserIds ?? []).join())
        )
          fail(400, "Keep the existing audience when creating a group.");
        const { id: _id, revision: _revision, products, ...fields } = p;
        const parentView = commandCore(
          s,
          a,
          "items.create",
          {
            ...fields,
            listId: i.listId,
            recipientIds: i.recipientIds,
            publicationState: i.publicationState,
            allowDuplicate: true,
            products: undefined,
            visibility: i.visibility,
            groupIds: i.groupIds,
            excludedUserIds: i.excludedUserIds,
            friendEntryId: i.friendEntryId,
          },
          true,
        ) as GiftView;
        const parent = s.items.find((item) => item.id === parentView.id)!;
        parent.recipientsLocked = ideaRecipientsLocked(s, i);
        i.parentItemId = parent.id;
        const list = s.lists.find((list) => list.id === i.listId);
        if (list?.itemOrder)
          list.itemOrder = list.itemOrder.map((id) =>
            id === i.id ? parent.id : id,
          );
        saveGroupProducts(s, a, parent, products);
        return giftView(s, a, parent);
      }
      const previousItem = structuredClone(i);
      if (i.kind === "group") p.kind = "group";
      if (i.parentItemId) {
        const parent = s.items.find((item) => item.id === i.parentItemId)!;
        if (
          (p.recipientIds &&
            p.recipientIds.join() !== parent.recipientIds.join()) ||
          p.visibility !== parent.visibility ||
          p.groupIds.join() !== parent.groupIds.join() ||
          (p.excludedUserIds &&
            p.excludedUserIds.join() !== (parent.excludedUserIds ?? []).join())
        )
          fail(400, "Change sharing and recipients on the group.");
      }
      normalizeNote(p, i);
      if (p.images === undefined)
        p.images = itemPhotos(i).filter(
          (url) => url !== i.image || p.image === i.image,
        );
      p.images = itemPhotos(p);
      if (!p.image) p.image = p.images[0] ?? "";
      checkPhotos(s, a, p, i);
      if (!i.listId && !detailsOnly) {
        const recipients = p.recipientIds ?? i.recipientIds;
        const changed =
          [...recipients].sort().join() !== [...i.recipientIds].sort().join();
        if (changed && ideaRecipientsLocked(s, i))
          fail(409, "Recipients can no longer be changed for this idea.");
        if (changed) {
          checkRecipients(s, a, recipients);
          if (recipients.length > 20 || selfRecipient(s, a, recipients))
            fail(400, "Choose up to 20 other recipients.");
          if (
            recipients.length > 1 &&
            recipients.some((id) =>
              s.friendEntries.some((f) => f.personId === id && !f.connectedAt),
            )
          )
            fail(400, "Unconnected friends need their own gift idea.");
          if (
            p.spendingListId !== undefined ? p.spendingListId : i.spendingListId
          )
            listContext(
              s,
              a,
              (p.spendingListId !== undefined
                ? p.spendingListId
                : i.spendingListId)!,
              recipients,
            );
        }
        p.excludedUserIds ??= i.excludedUserIds ?? [];
        checkIdeaExclusions(
          s,
          a,
          p.visibility,
          p.groupIds,
          p.excludedUserIds,
          i.excludedUserIds,
        );
        const context = friendContext(
          s,
          a,
          recipients[0],
          changed ? p.friendEntryId : (p.friendEntryId ?? i.friendEntryId),
          !changed,
        );
        p.friendEntryId = context?.id;
        checkFriendAudience(s, a, context, p.visibility, p.groupIds);
        checkGroups(s, a, p.groupIds);
        if (p.visibility !== "private" && !p.groupIds.length)
          fail(400, "Select a family group to share this idea.");
      }
      if (i.listId) {
        delete p.recipientIds;
        delete p.friendEntryId;
        delete p.excludedUserIds;
      }
      // Validate the occasion before either independent assignment changes records.
      if (
        p.spendingOccasionId !== undefined &&
        p.spendingOccasionId !== i.spendingOccasionId
      )
        validateIdeaOccasion(s, a, p.spendingOccasionId);
      if (p.applyOccasionToExisting && p.spendingOccasionId) {
        const preview = occasionAssignmentPreview(s, a, {
          item: i.id,
          occasion: p.spendingOccasionId,
        });
        if (preview.token !== p.occasionAssignmentToken)
          fail(
            409,
            "Review the affected plans and purchases again before saving.",
          );
      }
      const occasionReviewState = p.applyOccasionToExisting
        ? structuredClone(s)
        : s;
      applyIdeaAssignments(s, a, i, p);
      applyIdeaOccasion(s, a, i, p, occasionReviewState);
      const {
        importId,
        importDraftRevision,
        spendingAssignmentToken,
        applyOccasionToExisting,
        occasionAssignmentToken,
        products,
        ...fields
      } = p;
      if (fields.spendingListId === undefined) delete fields.spendingListId;
      if (fields.spendingOccasionId === undefined)
        delete fields.spendingOccasionId;
      if (fields.priority === undefined) delete fields.priority;
      const imported = s.imports.find(
        (j) =>
          j.id === importId &&
          j.userId === a.id &&
          j.status === "complete" &&
          j.url === p.url,
      );
      if (imported) {
        i.importedAt = imported.result?.importedAt;
        i.source = imported.result?.source;
        i.productSources = imported.result?.productSources;
      } else if (i.url !== p.url) {
        delete i.importedAt;
        delete i.source;
      }
      if (i.url !== p.url) {
        delete i.purchaseOffers;
        delete i.recommendationEvidence;
      }
      if (i.url !== p.url && !imported) delete i.productSources;
      i.productSources = i.productSources
        ?.map((source) => ({
          ...source,
          fields: source.fields.filter(
            (field) =>
              fields[field] === undefined ||
              fields[field] === (imported?.result ?? i)[field],
          ),
        }))
        .filter((source) => source.fields.length);
      if (i.url !== p.url) {
        priceBaseline(i, "when link changed");
        i.pricing!.baseline = p.priceCents;
      } else if (itemPriceChanged(i, p)) {
        if (!i.pricing) priceBaseline(i, "when tracking started");
        s.priceChanges.push({
          ...stamp(),
          itemId: i.id,
          generation: i.pricing!.generation,
          from: i.priceCents,
          to: p.priceCents,
          fromMaxCents: i.priceMaxCents ?? null,
          toMaxCents: p.priceMaxCents ?? null,
          source: "manual",
        });
        i.pricing!.paused = true;
        delete i.pricing!.checkedAt;
        for (const w of s.priceWatches.filter((w) => w.itemId === i.id))
          w.reference = null;
      }
      setItemArchived(i, fields.archived);
      Object.assign(i, fields);
      reconcileShoppingOffers(i, previousItem);
      if (itemPriceChanged(previousItem, i))
        for (const watch of s.priceWatches.filter((w) => w.itemId === i.id))
          watch.reference = null;
      saveGroupProducts(s, a, i, products, productEdits);
      touch(i);
      reconcileAccess(s);
      notify(
        s,
        "access",
        s.reservations
          .filter((r) => r.itemId === i.id && r.buyerId !== a.id)
          .map((r) => r.buyerId),
        { itemId: i.id },
      );
      return giftView(s, a, i);
    }
    case "comments.update":
    case "comments.delete": {
      const p = z
        .object({
          id,
          revision,
          audienceToken: z.string().max(128).optional(),
          body: z
            .string()
            .min(1)
            .max(4000)
            .refine((v) => !!v.trim(), "Write a note.")
            .optional(),
          mentions: z
            .array(
              z.object({
                userId: z.string(),
                start: z.number().int().min(0),
                end: z.number().int().positive(),
              }),
            )
            .max(20)
            .default([]),
        })
        .parse(b);
      const c =
        s.comments.find((c) => c.id === p.id) ??
        fail(404, "Note not available.");
      const i = getItem(s, a, c.itemId);
      if (!noteVisible(s, a, i, c.giverId, c)) fail(404, "Note not available.");
      if (
        c.authorId !== a.id &&
        !(
          action === "comments.delete" &&
          (isAdmin(s, a) ||
            (canEdit(s, a, i) &&
              administersAudience(
                s,
                a,
                i.listId
                  ? (s.lists.find((l) => l.id === i.listId)?.groupIds ?? [])
                  : i.groupIds,
              )))
        )
      )
        fail(403, "You cannot change this note.");
      checkRevision(c, p.revision);
      if (action === "comments.delete") {
        s.comments = s.comments.filter((entry) => entry.id !== c.id);
        s.notices = s.notices.filter((n) => n.commentId !== c.id);
        return { ok: true };
      }
      if (archived(s, i)) fail(403, "Archived notes cannot be edited.");
      if (!p.body) fail(400, "Write a note.");
      checkDiscussionAudience(s, a, i, p.audienceToken, c);
      validateMentions(s, a, i, p.body, p.mentions, c.giverId, true, c);
      const previous = new Set(c.mentions?.map((m) => m.userId));
      if (
        c.body === p.body &&
        JSON.stringify(c.mentions ?? []) === JSON.stringify(p.mentions)
      )
        return { ok: true };
      const protection = discussionProtection(s, i, c.giverId);
      c.excludedUserIds = [
        ...new Set([
          ...(c.excludedUserIds ?? []),
          ...protection.excludedUserIds,
        ]),
      ];
      c.protectedRecipientIds = [
        ...new Set([
          ...(c.protectedRecipientIds ?? []),
          ...protection.protectedRecipientIds,
        ]),
      ];
      c.authorOnly = (c.authorOnly ?? false) || protection.authorOnly;
      c.excludeRecipients =
        (c.excludeRecipients ?? true) || protection.excludeRecipients;
      c.body = p.body;
      c.mentions = p.mentions;
      c.editedAt = new Date().toISOString();
      touch(c);
      emitActivity(
        s,
        "mention",
        p.mentions.map((m) => m.userId).filter((id) => !previous.has(id)),
        { itemId: i.id, commentId: c.id, actorId: a.id },
      );
      return { ok: true };
    }
    case "comments.create": {
      const p = z
        .object({
          itemId: id,
          ordinary: z.boolean().optional(),
          exchangeId: id.optional(),
          giverId: id.optional(),
          exchangeRecipientId: id.optional(),
          audienceToken: z.string().max(128).optional(),
          body: z
            .string()
            .min(1)
            .max(4000)
            .refine((v) => !!v.trim(), "Write a note."),
          mentions: z
            .array(
              z.object({
                userId: z.string().min(1).max(200),
                start: z.number().int().min(0),
                end: z.number().int().positive(),
              }),
            )
            .max(20)
            .default([]),
        })
        .parse(b);
      const i = getItem(s, a, p.itemId);
      if (!noteVisible(s, a, i) || archived(s, i))
        fail(403, "Discussion is not available for this item.");
      const context = resolveShoppingContext(s, a, i, p);
      checkDiscussionAudience(s, a, i, p.audienceToken, undefined, p);
      validateMentions(s, a, i, p.body, p.mentions, context?.giverId, true);
      const { audienceToken: _audienceToken, ...fields } = p;
      const comment = {
        ...stamp(),
        ...fields,
        ...discussionProtection(s, i, context?.giverId),
        authorId: a.id,
        giverId: context?.giverId,
        ordinary: !context,
      };
      s.comments.push(comment);
      const mentioned = [...new Set(p.mentions.map((m) => m.userId))];
      const refs = { itemId: i.id, commentId: comment.id, actorId: a.id };
      emitActivity(s, "mention", mentioned, refs);
      emitActivity(
        s,
        "discussion",
        accountIds(s).filter(
          (userId) =>
            !mentioned.includes(userId) && watchesItem(s, userId, i.id),
        ),
        refs,
      );
      return { ok: true };
    }
    case "preferences.archive-privacy": {
      const { hideArchivedItems } = z
        .object({ hideArchivedItems: z.boolean() })
        .strict()
        .parse(b);
      const prefs = preferences(s, a);
      prefs.hideArchivedItems = hideArchivedItems;
      touch(prefs);
      if (!s.preferences.some((p) => p.id === prefs.id))
        s.preferences.push(prefs);
      return { hideArchivedItems };
    }
    case "preferences.update": {
      const p = z
        .object({
          notificationDetails: z
            .object({
              push: z.boolean().optional(),
              email: z.boolean().optional(),
              telegram: z.boolean().optional(),
              sms: z.boolean().optional(),
            })
            .optional(),
          email: z.boolean().optional(),
          recipientUpdates: z.boolean().default(false),
          telegram: z.boolean().optional(),
          sms: z.boolean().optional(),
          smsConsentAcknowledged: z.boolean().optional(),
          events: z
            .array(
              z.enum([
                "invitation",
                "reservation",
                "purchase",
                "discussion",
                "contribution",
                "exchange",
                "access",
                "mention",
                "wishlist",
                "price-drop",
                "back-in-stock",
              ]),
            )
            .max(11),
          pushEvents: z
            .array(z.string().refine((v) => topicIds.includes(v as any)))
            .max(11)
            .optional(),
          channelEvents: z
            .object({
              email: z
                .array(z.string().refine((v) => topicIds.includes(v as any)))
                .max(11)
                .optional(),
              telegram: z
                .array(z.string().refine((v) => topicIds.includes(v as any)))
                .max(11)
                .optional(),
              sms: z
                .array(z.string().refine((v) => topicIds.includes(v as any)))
                .max(11)
                .optional(),
            })
            .optional(),
        })
        .parse(b);
      const prefs = preferences(s, a);
      const cfg = effectiveConfig();
      for (const channel of unavailableChannels(cfg)) {
        delete p[channel];
        if (p.channelEvents) delete p.channelEvents[channel];
        if (p.notificationDetails) delete p.notificationDetails[channel];
      }
      // Materialize legacy defaults before updating the shared events fallback.
      const channelEvents = { ...prefs.channelEvents };
      for (const channel of ["email", "telegram", "sms"] as const)
        channelEvents[channel] =
          p.channelEvents?.[channel] ??
          prefs.channelEvents?.[channel] ??
          prefs.events;
      if (
        p.sms &&
        (!prefs.phoneVerified ||
          prefs.smsOptOut ||
          !prefs.phone ||
          transportBlocked(s, prefs.phone))
      )
        fail(
          400,
          "Verify your phone number and agree to receive text messages first.",
        );
      if (p.telegram && !prefs.chatId)
        fail(400, "Link Telegram before enabling notifications.");
      if (
        p.sms !== undefined &&
        !notificationConsent(
          s,
          prefs,
          p.sms,
          p.smsConsentAcknowledged === true,
          Number(cfg.SMS_USER_DAILY_LIMIT || 2),
        )
      )
        fail(
          400,
          "Agree to recurring SMS updates before enabling text messages.",
        );
      const {
        smsConsentAcknowledged,
        notificationDetails,
        channelEvents: suppliedTopics,
        ...values
      } = p;
      Object.assign(prefs, values, {
        channelEvents,
        notificationDetails: {
          ...prefs.notificationDetails,
          ...notificationDetails,
        },
      });
      touch(prefs);
      if (!s.preferences.some((x) => x.id === prefs.id))
        s.preferences.push(prefs);
      return prefs;
    }
    case "imports.update":
    case "imports.discard":
    case "imports.retry": {
      const p = z
        .object({
          id,
          revision: z.number().int().optional(),
          descriptionRich: noteDocumentSchema.nullable().optional(),
          archived: z.boolean().optional(),
          fields: draftFieldsInput.optional(),
          touched: z.array(z.string().max(40)).max(20).optional(),
          listId: id.optional(),
          spendingAllocations: allocationsInput.optional(),
          spendingListId: id.nullable().optional(),
          spendingOccasionId: id.nullable().optional(),
          kind: z.enum(["item", "idea"]).optional(),
          friendEntryId: id.optional(),
          recipientId: id.optional(),
          recipientIds: ids.optional(),
          excludedUserIds: excludedAccounts.optional(),
          visibility: z
            .enum(["private", "hidden", "visible", "restricted"])
            .optional(),
          groupIds: ids.optional(),
        })
        .parse(b);
      const j =
        s.imports.find(
          (j) =>
            j.id === p.id && j.userId === a.id && j.draft?.state === "active",
        ) ?? fail(404, "Draft not found.");
      if (action === "imports.discard") {
        j.draft!.state = "discarded";
        touch(j);
        return importView(j);
      }
      if (action === "imports.retry") {
        if (!productLookupEnabled(effectiveConfig()))
          fail(403, lookupDisabledMessage);
        if (j.status !== "failed") return importView(j);
        if (j.providerState?.terminal) delete j.providerState;
        if (j.providerState && !j.providerState.snapshotId)
          fail(
            409,
            "The shop request may still be running. Enter details manually to avoid another paid request.",
          );
        if (j.providerState) {
          j.providerState.deadline = new Date(
            Date.now() + retailerCollectionTimeoutMs,
          ).toISOString();
          delete j.providerState.nextPollAt;
        }
        j.status = "pending";
        delete j.error;
        delete j.diagnostic;
        delete j.diagnostics;
        delete j.unlockerRetry;
        delete j.recoveryState;
        delete j.recoveryCheckpoint;
        touch(j);
        return importView(j);
      }
      if (p.revision !== j.draft!.revision)
        fail(
          409,
          "This draft changed on another device. Reopen it before editing.",
        );
      if (
        p.listId &&
        !s.lists.some(
          (l) =>
            l.id === p.listId &&
            !l.deletedAt &&
            !listIsArchived(l) &&
            listCanEdit(s, a, l),
        )
      )
        fail(404, "List not found.");
      if (j.draft!.kind === "idea") {
        if (
          !p.recipientIds &&
          p.recipientId &&
          p.recipientId !== j.draft!.recipientId &&
          (j.draft!.recipientIds?.length ?? 1) > 1
        )
          fail(409, "Reopen this joint draft before changing its recipients.");
        const recipientIds =
          p.recipientIds ??
          (p.recipientId && p.recipientId !== j.draft!.recipientId
            ? [p.recipientId]
            : (j.draft!.recipientIds ?? [j.draft!.recipientId!]));
        const recipientId = recipientIds[0];
        if (recipientIds.length > 20)
          fail(400, "Choose at most 20 recipients.");
        checkRecipients(s, a, recipientIds);
        if (selfRecipient(s, a, recipientIds))
          fail(400, "Choose other recipients.");
        if (
          recipientIds.length > 1 &&
          recipientIds.some((id) =>
            s.friendEntries.some((f) => f.personId === id && !f.connectedAt),
          )
        )
          fail(400, "Unconnected friends need their own gift idea.");
        const excludedUserIds =
          p.excludedUserIds ?? j.draft!.excludedUserIds ?? [];
        checkIdeaExclusions(
          s,
          a,
          p.visibility ?? j.draft!.visibility ?? "private",
          p.groupIds ?? j.draft!.groupIds ?? [],
          excludedUserIds,
          j.draft!.excludedUserIds,
          true,
        );
        checkRecipients(s, a, [recipientId]);
        if (selfRecipient(s, a, [recipientId]))
          fail(400, "Choose another recipient.");
        checkGroups(s, a, p.groupIds ?? j.draft!.groupIds ?? []);
        const context = friendContext(
          s,
          a,
          recipientId,
          p.friendEntryId ??
            (recipientId === j.draft!.recipientId
              ? j.draft!.friendEntryId
              : undefined),
        );
        checkFriendAudience(
          s,
          a,
          context,
          p.visibility ?? j.draft!.visibility ?? "private",
          p.groupIds ?? j.draft!.groupIds ?? [],
        );
        const spendingOccasionId =
          p.spendingOccasionId !== undefined
            ? p.spendingOccasionId
            : j.draft!.spendingOccasionId;
        if (
          p.spendingOccasionId !== undefined &&
          p.spendingOccasionId !== j.draft!.spendingOccasionId
        )
          validateIdeaOccasion(s, a, p.spendingOccasionId);
        const spendingListId =
          p.spendingListId !== undefined
            ? p.spendingListId
            : j.draft!.spendingListId;
        if (spendingListId) listContext(s, a, spendingListId, recipientIds);
        const spendingAllocations =
          p.spendingAllocations ?? j.draft!.spendingAllocations;
        if (spendingAllocations)
          allocationContext(s, a, spendingAllocations, recipientIds);
        Object.assign(j.draft!, {
          spendingAllocations,
          spendingListId,
          spendingOccasionId,
          friendEntryId: context?.id,
          recipientId,
          recipientIds,
          excludedUserIds,
          visibility: p.visibility ?? j.draft!.visibility,
          groupIds: p.groupIds ?? j.draft!.groupIds,
        });
      } else if (p.listId) j.draft!.listId = p.listId;
      if (p.descriptionRich !== undefined)
        j.draft!.descriptionRich = p.descriptionRich;
      else if (p.fields && p.fields.description !== j.draft!.fields.description)
        j.draft!.descriptionRich = null;
      if (p.fields) {
        if (
          p.fields.images === undefined &&
          j.draft!.fields.images !== undefined
        )
          p.fields.images = itemPhotos(j.draft!.fields).filter(
            (url) =>
              url !== j.draft!.fields.image ||
              p.fields!.image === j.draft!.fields.image,
          );
        checkPhotos(s, a, p.fields, j.draft!.fields);
        j.draft!.fields = p.fields;
      }
      if (j.draft!.descriptionRich)
        j.draft!.fields.description = normalizeNote({
          description: "",
          descriptionRich: j.draft!.descriptionRich,
        }).description;
      if (p.archived !== undefined) j.draft!.archived = p.archived;
      if (p.touched) j.draft!.touched = p.touched;
      j.draft!.revision++;
      touch(j);
      return importView(j);
    }
    case "imports.create": {
      if (!productLookupEnabled(effectiveConfig()))
        fail(403, lookupDisabledMessage);
      const p = z
        .object({
          url: z.url().max(2048),
          forceRefresh: z.boolean().default(false),
          draft: z
            .object({
              listId: id.optional(),
              spendingAllocations: allocationsInput.optional(),
              spendingListId: id.nullable().optional(),
              spendingOccasionId: id.nullable().optional(),
              kind: z.enum(["item", "idea"]).optional(),
              friendEntryId: id.optional(),
              recipientId: id.optional(),
              recipientIds: ids.optional(),
              excludedUserIds: excludedAccounts.optional(),
              visibility: z
                .enum(["private", "hidden", "visible", "restricted"])
                .optional(),
              groupIds: ids.optional(),
              descriptionRich: noteDocumentSchema.nullable().optional(),
              archived: z.boolean().optional(),
              fields: draftFieldsInput,
              touched: z.array(z.string().max(40)).max(20),
            })
            .optional(),
        })
        .parse(b);
      if (!/^https?:\/\//.test(p.url))
        fail(400, "Use a full shop link starting with https:// or http://.");
      if (
        p.draft &&
        p.draft.kind !== "idea" &&
        !s.lists.some(
          (l) =>
            l.id === p.draft!.listId &&
            !l.deletedAt &&
            !listIsArchived(l) &&
            listCanEdit(s, a, l),
        )
      )
        fail(404, "List not found.");
      if (p.draft) checkPhotos(s, a, p.draft.fields);
      if (p.draft?.kind === "idea") {
        const recipients =
          p.draft.recipientIds ??
          (p.draft.recipientId ? [p.draft.recipientId] : []);
        if (recipients.length > 20) fail(400, "Choose at most 20 recipients.");
        checkRecipients(s, a, recipients);
        if (selfRecipient(s, a, recipients))
          fail(400, "Choose other recipients.");
        if (
          recipients.length > 1 &&
          recipients.some((id) =>
            s.friendEntries.some((f) => f.personId === id && !f.connectedAt),
          )
        )
          fail(400, "Unconnected friends need their own gift idea.");
        p.draft.recipientIds = recipients;
        p.draft.recipientId = recipients[0];
        checkIdeaExclusions(
          s,
          a,
          p.draft.visibility ?? "private",
          p.draft.groupIds ?? [],
          p.draft.excludedUserIds ?? [],
          [],
          true,
        );
        if (!p.draft.recipientId) fail(400, "Choose a recipient.");
        checkRecipients(s, a, [p.draft.recipientId]);
        const context = friendContext(
          s,
          a,
          p.draft.recipientId,
          p.draft.friendEntryId,
        );
        p.draft.friendEntryId = context?.id;
        checkFriendAudience(
          s,
          a,
          context,
          p.draft.visibility ?? "private",
          p.draft.groupIds ?? [],
        );
        if (selfRecipient(s, a, [p.draft.recipientId]))
          fail(400, "Choose another recipient.");
        checkGroups(s, a, p.draft.groupIds ?? []);
        if (p.draft.spendingOccasionId)
          validateIdeaOccasion(s, a, p.draft.spendingOccasionId);
        if (p.draft.spendingAllocations)
          allocationContext(s, a, p.draft.spendingAllocations, recipients);
        if (p.draft.spendingListId)
          listContext(s, a, p.draft.spendingListId, recipients);
        delete p.draft.listId;
      }
      if (p.draft?.descriptionRich)
        p.draft.fields.description = normalizeNote({
          description: "",
          descriptionRich: p.draft.descriptionRich,
        }).description;
      const j = {
        ...stamp(),
        ...(p.draft
          ? { draft: { ...p.draft, revision: 1, state: "active" as const } }
          : {}),
        userId: a.id,
        url: p.url,
        forceRefresh: p.forceRefresh,
        status: "pending" as const,
      };
      s.imports.push(j);
      return importView(j);
    }
    default:
      fail(404, "Action not found.");
  }
}
export function canonicalUrl(value: string): string {
  try {
    const u = new URL(value);
    u.hash = "";
    for (const key of [...u.searchParams.keys()])
      if (/^(utm_|ref|tag$|fbclid|gclid)/i.test(key))
        u.searchParams.delete(key);
    const asin = u.hostname.match(/(^|\.)amazon\./)
      ? u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)
      : null;
    if (asin) return `amazon:${asin[1].toUpperCase()}`;
    return u.toString().replace(/\/$/, "");
  } catch {
    return value;
  }
}
export function idempotent(
  s: State,
  a: Actor,
  key: string,
  action: string,
  body: unknown,
  groupInviteAccount?: GroupInviteAccount,
): unknown {
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(key))
    fail(
      400,
      "We could not identify this action. Refresh the page and try again.",
    );
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([action, body]))
    .digest("hex");
  const prior = s.replays.find((r) => r.userId === a.id && r.key === key);
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      fail(
        409,
        "We could not confirm this action. Refresh to check your changes before trying again.",
      );
    // Return only the operation identifier, never a historical private DTO.
    const result = prior.result as { id?: unknown; duplicate?: unknown } | null;
    if (action === "purchase-reports.claim-preview")
      return purchaseClaimCommand(s, a, action, body);
    if (action === "purchase-reports.claim") {
      const r = s.purchaseReports.find((r) => r.id === result?.id);
      if (!r || r.claim?.userId !== a.id || !reportView(s, a, r))
        fail(404, "Report not found.");
      return {
        ok: true,
        replayed: true,
        id: r.id,
        reservationId: r.claim.reservationId,
      };
    }
    if (action === "purchase-reports.preview")
      return purchaseReportCommand(s, a, action, body);
    if (action === "purchase-reports.save") {
      const r = s.purchaseReports.find((r) => r.id === result?.id);
      if (!r || !reportView(s, a, r)) fail(404, "Report not found.");
      return { ok: true, replayed: true, id: r.id };
    }
    if (action === "friends.create") {
      const entry =
        s.friendEntries.find(
          (f) => f.id === result?.id && f.creatorId === a.id,
        ) ?? fail(404, "Friend entry not found.");
      return { ...entry, replayed: true };
    }
    if (action.startsWith("imports.")) {
      const job =
        s.imports.find((j) => j.id === result?.id && j.userId === a.id) ??
        fail(404, "Import not found.");
      // Forms need the current status and draft revision to resume polling/saving.
      // Reauthorize the live record instead of replaying its historical snapshot.
      return { ...importView(job), replayed: true };
    }
    if (result?.duplicate) {
      const current = command(s, a, action, body, groupInviteAccount);
      prior.result = current;
      return current;
    }
    return {
      ok: true,
      replayed: true,
      ...(typeof result?.id === "string" ? { id: result.id } : {}),
    };
  }
  const result = command(s, a, action, body, groupInviteAccount);
  s.replays.push({ ...stamp(), userId: a.id, key, fingerprint, result });
  s.replays = s.replays.filter(
    (r) => Date.parse(r.createdAt) > Date.now() - 7 * 86400000,
  );
  return result;
}
