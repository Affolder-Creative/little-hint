import { createHash } from "node:crypto";
import type {
  Actor,
  CoverageConflict,
  Reservation,
  State,
} from "../shared/model";
import { fail } from "./domain-common";

export function giftCoverage(s: State, itemId: string) {
  const reservations = s.reservations.filter(
    (r) => r.itemId === itemId && r.quantity > 0,
  );
  const reservationQuantities = (
    s.coverageReservations ?? s.reservations
  ).filter((r) => r.itemId === itemId && r.quantity > 0);
  const reports = s.purchaseReports.filter(
    (r) => r.itemId === itemId && r.status === "active",
  );
  const reserved = reservationQuantities.reduce((n, r) => n + r.quantity, 0);
  const reported = reports.reduce((n, r) => n + r.quantity, 0);
  const requested = s.items.find((i) => i.id === itemId)?.quantity ?? 0;
  return {
    reservations,
    reservationQuantities,
    reports,
    reserved,
    reported,
    total: reserved + reported,
    available: Math.max(0, requested - reserved - reported),
    requested,
  };
}

export function coverageConflict(
  s: State,
  a: Actor,
  r: Reservation,
): CoverageConflict | undefined {
  if (!s.items.some((i) => i.id === r.itemId)) return;
  const coverage = giftCoverage(s, r.itemId);
  const claimedCoverage = s.purchaseReports.some(
    (report) =>
      report.itemId === r.itemId &&
      report.status === "claimed" &&
      report.claim &&
      coverage.reservationQuantities.some(
        (v) => v.id === report.claim!.reservationId,
      ),
  );
  if (
    !r.quantity ||
    (!coverage.reported && !claimedCoverage) ||
    coverage.total <= coverage.requested
  )
    return;
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        a.id,
        r.id,
        coverage.requested,
        coverage.reservationQuantities.map((v) => [v.id, v.quantity]).sort(),
        coverage.reports.map((v) => [v.id, v.quantity]).sort(),
      ]),
    )
    .digest("hex");
  return {
    token,
    reviewed: r.coverageReviewed?.[a.id] === token,
    message:
      "Purchases and existing reservations exceed the quantity wanted for this gift.",
  };
}

export function checkCoverageReview(s: State, a: Actor, r: Reservation) {
  const conflict = coverageConflict(s, a, r);
  if (conflict && !conflict.reviewed)
    fail(
      409,
      "Review the possible duplicate in this gift plan before continuing.",
    );
}
