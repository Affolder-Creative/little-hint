import { reviewToken, reviewTokenMatches } from "./review-token";
import { z } from "zod";
import type {
  Actor,
  Item,
  PurchaseReport,
  PurchaseReportView,
  State,
} from "../shared/model";
import { itemTrashed } from "../shared/organization";
import { dateHasElapsed, giftSummaryOpeningDate } from "../shared/list-dates";
import {
  administersAudience,
  archived,
  canShop,
  itemVisible,
  mode,
  personVisible,
  selfRecipient,
} from "./domain-access";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { emitActivity } from "./activity";
import { coverageConflict, giftCoverage } from "./gift-coverage";

const actor = (id: string): Actor => ({ id, name: "", email: "" });
export const reportBuyerName = (s: State, r: PurchaseReport) =>
  r.buyerPersonId
    ? (s.people.find((p) => p.id === r.buyerPersonId)?.name ??
      r.buyerNameSnapshot ??
      "Former member")
    : r.buyerName;

function reportSourceState(
  s: State,
  r: PurchaseReport,
  viewerId = r.reporterId,
) {
  const item = s.items.find((i) => i.id === r.itemId);
  if (!item || itemTrashed(s, item)) return "removed" as const;
  if (!itemVisible(s, actor(viewerId), item)) return "unavailable" as const;
  return archived(s, item) ? ("archived" as const) : ("active" as const);
}
function reportAdmin(s: State, a: Actor, i: Item) {
  return (
    canShop(s, a, i) &&
    administersAudience(
      s,
      a,
      i.listId
        ? (s.lists.find((l) => l.id === i.listId)?.groupIds ?? [])
        : i.groupIds,
    )
  );
}
export function canClaimReport(s: State, a: Actor, r: PurchaseReport) {
  const item = s.items.find((i) => i.id === r.itemId);
  return (
    r.status === "active" &&
    s.people.some((p) => p.id === r.buyerPersonId && p.userId === a.id) &&
    !!item &&
    canShop(s, a, item) &&
    !archived(s, item) &&
    !selfRecipient(s, a, [...r.recipientIds, ...item.recipientIds])
  );
}
export function claimReports(s: State, a: Actor) {
  return s.purchaseReports
    .filter((r) => canClaimReport(s, a, r) || r.claim?.userId === a.id)
    .flatMap((r) => {
      const view = reportView(s, a, r);
      return view ? [view] : [];
    });
}
export function reportView(
  s: State,
  a: Actor,
  r: PurchaseReport,
): PurchaseReportView | undefined {
  const i = s.items.find((i) => i.id === r.itemId);
  const recipient = selfRecipient(s, a, [
    ...r.recipientIds,
    ...(i?.recipientIds ?? []),
  ]);
  const claimant = r.claim?.userId === a.id && !recipient;
  const canClaim = canClaimReport(s, a, r);
  const mine = r.reporterId === a.id && !recipient;
  const shopping = !!i && canShop(s, a, i) && !recipient;
  const admin = shopping && reportAdmin(s, a, i!);
  const reveal =
    recipient &&
    !!i &&
    itemVisible(s, a, i) &&
    mode(s, i) === "transparent" &&
    !r.protected;
  if (!mine && !shopping && !reveal && !claimant) return;
  if (r.protected && !mine && !admin && !canClaim && !claimant) return;
  if (r.status === "claimed" && !mine && !admin && !claimant) return;
  if (r.status === "withdrawn" && !mine && !admin) return;
  const canCorrect = shopping && (mine || admin) && r.status === "active";
  const identities = !r.protected || mine;
  return {
    id: r.id,
    itemId: r.itemId,
    title: i && itemVisible(s, a, i) ? i.title : r.titleSnapshot,
    quantity: r.quantity,
    protected: r.protected,
    status: r.status,
    ...(canClaim ? { canClaim: true } : {}),
    ...(claimant ? { claimedReservationId: r.claim!.reservationId } : {}),
    canCorrect,
    canEditBuyer: canCorrect && identities,
    ...(identities ? { buyerName: reportBuyerName(s, r) } : {}),
    ...(!reveal ? { mine, sourceState: reportSourceState(s, r, a.id) } : {}),
    ...(mine || admin || canClaim ? { revision: r.revision } : {}),
    ...(identities && (mine || admin)
      ? {
          buyerPersonId: r.buyerPersonId,
          buyerKind: r.buyerPersonId
            ? ("profile" as const)
            : r.buyerName
              ? ("name" as const)
              : ("unknown" as const),
          history: r.history,
        }
      : {}),
    ...(identities && !reveal
      ? {
          createdAt: r.createdAt,
          reporterName:
            s.people.find((p) => p.userId === r.reporterId)?.name ??
            "Former member",
        }
      : {}),
  };
}
export function ownReports(s: State, a: Actor) {
  return s.purchaseReports
    .filter((r) => r.reporterId === a.id)
    .flatMap((r) => {
      const view = reportView(s, a, r);
      return view ? [view] : [];
    })
    .sort(
      (x, y) =>
        (y.createdAt ?? "").localeCompare(x.createdAt ?? "") ||
        x.id.localeCompare(y.id),
    );
}
export function giftReports(s: State, a: Actor, itemId: string) {
  return s.purchaseReports
    .filter((r) => r.itemId === itemId && r.status === "active")
    .flatMap((r) => {
      const view = reportView(s, a, r);
      return view ? [view] : [];
    });
}
export function reportDisclosure(s: State, i: Item, protectedReport: boolean) {
  const list = s.lists.find((l) => l.id === i.listId);
  const summary =
    list?.mode !== "after-giving" &&
    !!list?.revealAfter &&
    (!protectedReport || !!list.revealExchangeGivers);
  const visible = !protectedReport && mode(s, i) === "transparent";
  const reveal = summary
    ? dateHasElapsed(list!.revealAfter, list!.timeZone)
      ? "The recipient can see the gift, reported quantity and optional buyer in their Gift Summary now."
      : `The recipient can see the gift, reported quantity and optional buyer in their Gift Summary starting ${giftSummaryOpeningDate(list!.revealAfter!)}.`
    : "The recipient will not see this report under the current reveal settings.";
  return [
    protectedReport
      ? "Other shoppers see anonymous covered quantity. Eligible admins can correct quantity or withdraw the report without seeing who bought or reported it."
      : "Eligible shoppers can see the reported quantity and optional buyer.",
    visible
      ? "The recipient can see the reported quantity and optional buyer on this transparent list."
      : reveal,
    "Reporting does not change anyone's spending. Actual purchase prices and reporter history are never shown to recipients.",
  ];
}

const input = z.object({
  itemId: id.optional(),
  reportId: id.optional(),
  revision: revision.optional(),
  quantity: z.number().int().min(1).max(999),
  protected: z.boolean(),
  buyerPersonId: id.nullish(),
  buyerName: z.string().trim().max(160).nullish(),
  withdraw: z.boolean().default(false),
  reviewToken: z.string().optional(),
  confirmNotRecorded: z.boolean().default(false),
  confirmConflict: z.boolean().default(false),
});
function prepare(s: State, a: Actor, raw: unknown, verify = false) {
  const p = input.parse(raw);
  const report = p.reportId
    ? s.purchaseReports.find((r) => r.id === p.reportId)
    : undefined;
  if (p.reportId && (!report || !reportView(s, a, report)?.canCorrect))
    fail(404, "Report not available for correction.");
  const item = s.items.find((i) => i.id === (report?.itemId ?? p.itemId));
  if (
    !item ||
    !!item.monetary ||
    !canShop(s, a, item) ||
    selfRecipient(s, a, report?.recipientIds ?? [])
  )
    fail(404, "Gift not available for reporting.");
  if (!report && archived(s, item))
    fail(409, "Reports can only be added to active gifts.");
  if (!report && p.withdraw)
    fail(400, "Choose an existing report to withdraw.");
  if (report) {
    if (p.revision === undefined)
      fail(409, "Refresh and review the current report.");
    checkRevision(report, p.revision);
    if (p.protected !== report.protected)
      fail(400, "A report's privacy cannot be changed.");
  }
  if (p.protected && mode(s, item) === "transparent")
    fail(400, "Protected reports are not available on transparent lists.");
  const editBuyer = !report || !report.protected || report.reporterId === a.id;
  if (!editBuyer && (p.buyerPersonId != null || p.buyerName != null))
    fail(403, "Only the reporter can change this buyer.");
  if (editBuyer && p.buyerPersonId && p.buyerName)
    fail(400, "Choose a profile or enter a name.");
  const buyer =
    editBuyer && p.buyerPersonId
      ? s.people.find(
          (v) =>
            v.id === p.buyerPersonId &&
            (personVisible(s, a, v) || report?.buyerPersonId === v.id),
        )
      : undefined;
  if (editBuyer && p.buyerPersonId && !buyer)
    fail(400, "Choose an available buyer profile.");
  const coverage = giftCoverage(s, item.id);
  const other =
    coverage.total - (report?.status === "active" ? report.quantity : 0);
  const next = other + (p.withdraw ? 0 : p.quantity);
  const conflict = !p.withdraw && next > item.quantity;
  const duplicate = !p.withdraw && other > 0;
  const disclosure = reportDisclosure(s, item, p.protected);
  const token = reviewToken(
    "purchase-reports",
    JSON.stringify([
      a.id,
      item.id,
      item.revision,
      item.quantity,
      report?.id,
      report?.revision,
      p.quantity,
      p.protected,
      p.withdraw,
      p.buyerPersonId,
      p.buyerName,
      coverage.reservations.map((r) => [r.id, r.quantity]).sort(),
      coverage.reports.map((r) => [r.id, r.quantity]).sort(),
      disclosure,
    ]),
    verify ? p.reviewToken : undefined,
  );
  return {
    p,
    report,
    item,
    buyer,
    editBuyer,
    coverage,
    other,
    conflict,
    duplicate,
    disclosure,
    token,
  };
}
export function purchaseReportCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
) {
  const v = prepare(s, a, raw, action === "purchase-reports.save");
  const { p, item, report, coverage } = v;
  if (action === "purchase-reports.preview")
    return {
      token: v.token,
      requested: item.quantity,
      covered: v.other,
      available: Math.max(0, item.quantity - v.other),
      conflict: v.conflict,
      needsDuplicateConfirmation: v.duplicate,
      disclosure: v.disclosure,
      reports: giftReports(s, a, item.id).filter((r) => r.id !== report?.id),
    };
  if (action !== "purchase-reports.save") fail(404, "Action not found.");
  if (!reviewTokenMatches(p.reviewToken, v.token))
    fail(
      409,
      "Coverage or privacy changed. Review this report again before saving.",
    );
  if (v.duplicate && !p.confirmNotRecorded)
    fail(409, "Confirm that this purchase has not already been recorded.");
  if (v.conflict && !p.confirmConflict)
    fail(409, "Review the possible duplicate before saving.");
  const before = new Map(
    coverage.reservations.map((r) => [
      r.id,
      coverageConflict(s, actor(r.buyerId), r)?.token,
    ]),
  );
  const r: PurchaseReport = report ?? {
    ...stamp(),
    itemId: item.id,
    reporterId: a.id,
    quantity: p.quantity,
    protected: p.protected,
    status: "active",
    titleSnapshot: item.title,
    recipientIds: item.recipientIds.slice(),
    sourceState: "active",
    history: [],
  };
  r.quantity = p.quantity;
  if (v.editBuyer) {
    r.buyerPersonId = v.buyer?.id;
    r.buyerName = v.buyer ? undefined : p.buyerName || undefined;
    r.buyerNameSnapshot = v.buyer?.name;
  }
  if (p.withdraw) r.status = "withdrawn";
  r.history.push({
    actorId: a.id,
    at: new Date().toISOString(),
    action: p.withdraw ? "withdrawn" : report ? "corrected" : "reported",
    quantity: r.quantity,
    buyerPersonId: r.buyerPersonId,
    buyerName: r.buyerName ?? r.buyerNameSnapshot,
  });
  if (report) touch(r);
  else s.purchaseReports.push(r);
  for (const reservation of coverage.reservations) {
    const conflict = coverageConflict(
      s,
      actor(reservation.buyerId),
      reservation,
    );
    if (!conflict || conflict.token === before.get(reservation.id)) continue;
    const users = new Set([
      reservation.buyerId,
      ...s.contributions
        .filter(
          (c) => c.reservationId === reservation.id && c.status !== "cancelled",
        )
        .map((c) => c.userId),
    ]);
    emitActivity(
      s,
      "access",
      [...users].filter(
        (userId) => !selfRecipient(s, actor(userId), item.recipientIds),
      ),
      { coverageReservationId: reservation.id },
    );
  }
  return { id: r.id };
}

export function reconcilePurchaseReports(s: State) {
  for (const r of s.purchaseReports) {
    const next = reportSourceState(s, r);
    if (r.sourceState === next) continue;
    r.sourceState = next;
    if (reportView(s, actor(r.reporterId), r))
      emitActivity(s, "access", [r.reporterId], { purchaseReportId: r.id });
  }
}
