import { reviewToken, reviewTokenMatches } from "./review-token";
import { z } from "zod";
import type {
  Actor,
  PurchaseReport,
  Reservation,
  State,
} from "../shared/model";
import { validCalendarDate } from "../shared/list-dates";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { canClaimReport } from "./purchase-reports";
import { giftCoverage } from "./gift-coverage";
import { protectedReservation, reservationNeedsReview } from "./privacy-review";
import { recordClaimPurchase, spendingSettings, listContext } from "./spending";
import { spendingAvailable } from "./deployment";

const input = z.object({
  reportId: id,
  revision,
  purchaseId: id.optional(),
  amountCents: z.number().int().min(0).max(999999999).nullable().default(null),
  date: z
    .string()
    .refine(validCalendarDate, "Enter a valid purchase date.")
    .nullable()
    .default(null),
  reviewToken: z.string().optional(),
  confirmed: z.boolean().default(false),
});
const sameIds = (a: string[], b: string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
function candidates(s: State, a: Actor, report: PurchaseReport) {
  const item = s.items.find((i) => i.id === report.itemId)!;
  return s.spendingRecords.filter((p) => {
    if (
      p.ownerId !== a.id ||
      p.kind !== "purchase" ||
      p.voided ||
      p.sourceId ||
      (p.protected && !report.protected) ||
      p.quantity !== report.quantity ||
      !sameIds(p.recipientIds, item.recipientIds) ||
      s.purchaseReports.some((r) => r.claim?.purchaseId === p.id) ||
      s.spendingRecords.some((r) => r.sourceId === p.id && !r.voided)
    )
      return false;
    // Moving an already-given standalone gift would duplicate its recipient history.
    if (!p.reservationId)
      return (
        !p.givenQuantity &&
        !s.receivedGifts.some((g) => g.sourceId === p.id) &&
        (!report.protected || p.sharing === "private")
      );
    const r = s.reservations.find((r) => r.id === p.reservationId);
    return (
      !!r &&
      r.buyerId === a.id &&
      r.itemId === item.id &&
      r.quantity === report.quantity &&
      r.purchased === report.quantity &&
      !r.exchangeId &&
      !reservationNeedsReview(s, r) &&
      protectedReservation(r) === report.protected &&
      !s.purchaseReports.some((v) => v.claim?.reservationId === r.id) &&
      !s.contributions.some(
        (c) => c.reservationId === r.id && c.status !== "cancelled",
      ) &&
      s.spendingRecords.filter(
        (v) => v.reservationId === r.id && v.kind === "purchase" && !v.voided,
      ).length === 1
    );
  });
}
export function claimOptions(s: State, a: Actor, reportId: string) {
  const report = s.purchaseReports.find((r) => r.id === reportId);
  if (!report || !canClaimReport(s, a, report))
    fail(404, "Report not available to claim.");
  const spendingEnabled = spendingAvailable() && spendingSettings(s, a).enabled;
  return {
    spendingEnabled,
    purchases: spendingEnabled
      ? candidates(s, a, report).map((p) => ({
          id: p.id,
          title: p.title,
          quantity: p.quantity,
          amountCents: p.amountCents,
          date: p.date,
        }))
      : [],
  };
}
export function purchaseClaimCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
) {
  const p = input.parse(raw);
  const report = s.purchaseReports.find((r) => r.id === p.reportId);
  if (!report || !canClaimReport(s, a, report))
    fail(404, "Report not available to claim.");
  checkRevision(report, p.revision);
  const item = s.items.find((i) => i.id === report.itemId)!;
  const list = s.lists.find((l) => l.id === item.listId);
  const options = claimOptions(s, a, report.id);
  if (
    !options.spendingEnabled &&
    (p.purchaseId || p.amountCents !== null || p.date !== null)
  )
    fail(
      409,
      "Enable Spending before adding purchase details or linking a purchase.",
    );
  const purchase = p.purchaseId
    ? candidates(s, a, report).find((v) => v.id === p.purchaseId)
    : undefined;
  if (p.purchaseId && !purchase)
    fail(
      409,
      "That purchase no longer matches this whole report. Review again.",
    );
  if (purchase && (p.amountCents !== null || p.date !== null))
    fail(400, "An existing purchase keeps its recorded amount and date.");
  const reservation = s.reservations.find(
    (r) => r.id === purchase?.reservationId,
  );
  const coverage = giftCoverage(s, item.id);
  const covered = coverage.total - (reservation ? report.quantity : 0);
  const disclosure =
    (report.protected
      ? "This stays a protected purchase. Other shoppers see anonymous covered quantity. Your purchase amount and the reporter's identity stay private. Recipient reveal still requires both the list's reveal date and exchange-reveal permission."
      : "You will manage this purchase in Buying. The report stays in history. Your actual amount stays private unless you choose to share it in Spending.") +
    (purchase && !reservation && list
      ? ` For Spending, this purchase will use the wish list ${list.name}.`
      : "");
  const token = reviewToken(
    "purchase-report-claims",
    JSON.stringify([
      a.id,
      report,
      item.revision,
      item.recipientIds,
      list?.mode,
      list?.revealAfter,
      list?.timeZone,
      list?.revealExchangeGivers,
      p.purchaseId,
      p.amountCents,
      p.date,
      purchase,
      reservation,
      coverage.reservations.map((r) => [r.id, r.revision, r.quantity]).sort(),
      coverage.reports.map((r) => [r.id, r.revision, r.quantity]).sort(),
      options.spendingEnabled,
    ]),
    action === "purchase-reports.claim" ? p.reviewToken : undefined,
  );
  if (action === "purchase-reports.claim-preview")
    return {
      token,
      quantity: report.quantity,
      covered,
      requested: item.quantity,
      conflict: covered > item.quantity,
      linking: !!purchase,
      disclosure,
    };
  if (action !== "purchase-reports.claim") fail(404, "Action not found.");
  if (!reviewTokenMatches(p.reviewToken, token))
    fail(409, "The report or purchase changed. Review your claim again.");
  if (!p.confirmed)
    fail(409, "Confirm that you bought every unit in this report.");
  // The domain transaction serializes report corrections, claims and retries.
  const owned: Reservation = reservation ?? {
    ...stamp(),
    itemId: item.id,
    buyerId: a.id,
    quantity: report.quantity,
    purchased: report.quantity,
    former: false,
    ordinary: !report.protected,
    ...(report.protected
      ? {
          protectedReport: true,
          sourceReportRevealGivers: !!list?.revealExchangeGivers,
        }
      : {}),
    titleSnapshot: item.title,
    sourceRecipientIds: [...item.recipientIds],
    sourceListId: list?.id,
    sourceListMode: list?.mode,
    sourceRevealAfter: list?.revealAfter ?? undefined,
    sourceTimeZone: list?.timeZone,
    sourceState: "active",
    sourceVersion: 1,
    inHandQuantity: purchase?.inHandQuantity,
  };
  if (!reservation) s.reservations.push(owned);
  let recorded = purchase;
  if (recorded) {
    recorded.reservationId = owned.id;
    if (!reservation && item.listId) {
      Object.assign(
        recorded,
        listContext(s, a, item.listId, recorded.recipientIds),
      );
      delete recorded.allocations;
    }
    if (report.protected) recorded.protected = true;
    recorded.history.push({
      actorId: a.id,
      at: new Date().toISOString(),
      description: "Linked reported purchase",
    });
    touch(recorded);
  } else
    recorded = recordClaimPurchase(
      s,
      a,
      owned.id,
      report.quantity,
      p.amountCents,
      p.date,
    );
  report.status = "claimed";
  report.claim = {
    userId: a.id,
    reservationId: owned.id,
    purchaseId: recorded.id,
    at: new Date().toISOString(),
  };
  // Claim metadata is projected separately; history never carries financial input.
  report.history.push({
    actorId: a.id,
    at: report.claim.at,
    action: "claimed",
    quantity: report.quantity,
  });
  touch(report);
  return { id: report.id, reservationId: owned.id };
}
