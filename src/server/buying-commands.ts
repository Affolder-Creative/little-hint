import { availability } from "../shared/availability";
import { protectedReservation, reservationNeedsReview } from "./privacy-review";
import { recordedGiftCost } from "./shared-cost";
import {
  giftCoverage,
  coverageConflict,
  checkCoverageReview,
} from "./gift-coverage";
import { checkReviewedListMode } from "./list-policy";
import {
  acceptedOffersInput,
  validateAcceptedOffers,
  acceptOffers,
  closeOwnOffers,
  offerCommand,
} from "./contribution-offers";
import { standaloneBuying } from "./buying-purchases";
import { netContribution } from "../shared/contribution-money";
import { canReadContributionPlan, reviewSource } from "./gift-lifecycle";
import { canShop } from "./domain-access";
import { resolveShoppingContext } from "./shopping-context";
import { z } from "zod";
import type { State, Actor, Reservation, Exchange } from "../shared/model";

import { itemTrashed } from "../shared/organization";
import { emitActivity, emitGiftActivity } from "./activity";
import { registerSpendingReservation } from "./spending";
import {
  fail,
  stamp,
  touch,
  id,
  revision,
  checkRevision,
} from "./domain-common";
import {
  controls,
  groupAccess,
  recipient,
  itemVisible,
  getItem,
  archived,
  mode,
} from "./domain-access";

export const buyingActions = [
  "reservations.review-coverage",
  "contribution-offers.create",
  "contribution-offers.update",
  "buying.arrival",
  "reservations.review",
  "contributions.return",
  "contributions.return-update",
  "reservations.create",
  "reservations.update",
  "contributions.create",
  "contributions.update",
];
export function buyingCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
  coverageReviewer: Actor = a,
): unknown {
  const b = raw as Record<string, unknown>;
  if (action.startsWith("contribution-offers."))
    return offerCommand(s, a, action, raw);
  switch (action) {
    case "reservations.review-coverage": {
      const p = z.object({ id, token: z.string() }).parse(b);
      const r = s.reservations.find((r) => r.id === p.id);
      const item = s.items.find((i) => i.id === r?.itemId);
      if (
        !r ||
        !item ||
        !canShop(s, a, item) ||
        (r.buyerId !== a.id &&
          (protectedReservation(r) ||
            (s.contributions.some(
              (c) => c.reservationId === r.id && c.userId === a.id,
            ) &&
              !canReadContributionPlan(s, a, r))))
      )
        fail(404, "Gift plan not available.");
      const conflict = coverageConflict(s, a, r);
      if (!conflict || p.token !== conflict.token)
        fail(409, "Coverage changed. Refresh and review the gift again.");
      r.coverageReviewed = { ...r.coverageReviewed, [a.id]: conflict.token };
      return { ok: true };
    }
    case "buying.arrival": {
      const p = z
        .object({
          id,
          revision,
          source: z.enum(["reservation", "purchase"]),
          inHandQuantity: z.number().int().min(0).max(999).nullable(),
        })
        .parse(b);
      if (
        p.source === "purchase" &&
        !standaloneBuying(s, a).some((r) => r.id === p.id)
      )
        fail(404, "Purchase not found.");
      const r =
        p.source === "reservation"
          ? s.reservations.find(
              (r) =>
                r.id === p.id &&
                r.buyerId === a.id &&
                r.quantity > 0 &&
                r.purchased > 0,
            )
          : s.spendingRecords.find(
              (r) =>
                r.id === p.id &&
                r.ownerId === a.id &&
                r.kind === "purchase" &&
                !r.reservationId &&
                !r.voided,
            );
      if (!r) fail(404, "Purchase not found.");
      checkRevision(r, p.revision);
      const purchased = "purchased" in r ? r.purchased : r.quantity;
      if (
        p.inHandQuantity !== null &&
        p.inHandQuantity + (r.givenQuantity ?? 0) > purchased
      )
        fail(400, "The quantity in hand cannot exceed the quantity purchased.");
      r.inHandQuantity = p.inHandQuantity ?? 0;
      touch(r);
      return { ok: true };
    }
    case "reservations.review": {
      const p = z.object({ id, sourceVersion: z.number().int() }).parse(b);
      const r =
        s.reservations.find(
          (r) =>
            r.id === p.id &&
            (r.buyerId === a.id ||
              s.contributions.some(
                (c) => c.reservationId === r.id && c.userId === a.id,
              )),
        ) ?? fail(404, "Gift plan not found.");
      if (r.buyerId !== a.id && !canReadContributionPlan(s, a, r))
        fail(404, "Gift plan not available.");
      if (p.sourceVersion !== r.sourceVersion)
        fail(409, "This wish changed again. Refresh and review it.");
      r.sourceReviewedBy = { ...r.sourceReviewedBy, [a.id]: p.sourceVersion };
      touch(r);
      return { ok: true };
    }
    case "contributions.return":
    case "contributions.return-update": {
      const p = z
        .object({
          id,
          revision,
          amountCents: z.number().int().positive().optional(),
          date: z.iso.date().optional(),
          returnId: id.optional(),
          status: z.enum(["received", "voided"]).optional(),
        })
        .parse(b);
      const c =
        s.contributions.find((c) => c.id === p.id) ??
        fail(404, "Contribution not found.");
      const r = s.reservations.find((r) => r.id === c.reservationId)!;
      if (!r || (r.buyerId !== a.id && c.userId !== a.id))
        fail(404, "Contribution not found.");
      checkRevision(c, p.revision);
      c.returns ??= [];
      let event = "return-sent";
      if (action === "contributions.return") {
        if (r.buyerId !== a.id || c.status !== "received")
          fail(
            409,
            "Confirm the contribution received before recording a return.",
          );
        const used = c.returns
          .filter((v) => v.status !== "voided")
          .reduce((n, v) => n + v.amountCents, 0);
        if (!p.amountCents || !p.date || p.amountCents > c.amountCents - used)
          fail(
            400,
            "Enter a return within the remaining contribution amount and its transfer date.",
          );
        c.returns.push({
          ...stamp(),
          amountCents: p.amountCents,
          recordedBy: a.id,
          date: p.date,
          status: "sent",
        });
      } else {
        const entry =
          c.returns.find((v) => v.id === p.returnId) ??
          fail(404, "Return not found.");
        if (entry.status !== "sent")
          fail(409, "This return is already settled.");
        if (p.status === "received") {
          if (c.userId !== a.id || !p.date || p.date < entry.date)
            fail(
              400,
              "Only the contributor can confirm receipt with a valid date.",
            );
          entry.status = "received";
          entry.receivedDate = p.date;
          entry.confirmedAt = new Date().toISOString();
        } else if (p.status === "voided" && r.buyerId === a.id) {
          entry.status = "voided";
          entry.voidedAt = new Date().toISOString();
        } else fail(403, "You cannot change this return.");
        entry.revision++;
        event = "return-" + entry.status;
      }
      touch(c);
      emitActivity(s, "contribution", [r.buyerId, c.userId], {
        reservationId: r.id,
        contributionId: c.id,
        actorId: a.id,
        action: event,
      });
      return { ok: true };
    }

    case "reservations.create": {
      const p = z
        .object({
          expectedListMode: z
            .enum(["surprise", "transparent", "after-giving"])
            .optional(),
          stockAcknowledged: z.boolean().optional(),
          acceptedOffers: acceptedOffersInput,
          poolTotalCents: z.number().int().positive().max(100000000).optional(),
          poolOwnContributionCents: z
            .number()
            .int()
            .min(0)
            .max(100000000)
            .optional(),
          itemId: id,
          quantity: z.number().int().min(1).max(999),
          ordinary: z.boolean().optional(),
          exchangeId: id.optional(),
          exchangeRecipientId: id.optional(),
          giverId: id.optional(),
        })
        .parse(b);
      const i = getItem(s, a, p.itemId);
      if (i.monetary)
        fail(400, "Use the money or gift-card plan for this wish.");
      if (!canShop(s, a, i))
        fail(403, "You cannot reserve a gift for yourself.");
      if (archived(s, i)) fail(409, "This gift is archived.");
      if (availability(i) === "unavailable" && !p.stockAcknowledged)
        fail(
          409,
          "All linked shops report this product unavailable. Review shop availability and confirm before reserving.",
        );
      checkReviewedListMode(s, i, p.expectedListMode);
      resolveShoppingContext(s, a, i, p);
      if (p.exchangeId) {
        const e =
          s.exchanges.find(
            (e) =>
              e.id === p.exchangeId &&
              !e.deletedAt &&
              !e.archived &&
              e.status === "drawn" &&
              groupAccess(s, a, e.groupId),
          ) ?? fail(404, "Exchange not found.");
        if (
          !p.giverId ||
          !controls(s, a, p.giverId) ||
          !e.assignments.some(
            ([g, r]) => g === p.giverId && i.recipientIds.includes(r),
          ) ||
          mode(s, i) === "transparent"
        )
          fail(403, "Choose a gift for one of your assigned recipients.");
        const recipients = e.assignments
          .filter(
            ([giver, receiver]) =>
              giver === p.giverId && i.recipientIds.includes(receiver),
          )
          .map(([, receiver]) => receiver);
        if (!p.exchangeRecipientId && recipients.length === 1)
          p.exchangeRecipientId = recipients[0];
        if (
          !p.exchangeRecipientId ||
          !recipients.includes(p.exchangeRecipientId)
        )
          fail(400, "Choose who this exchange gift is for in Buying for.");
      } else if (p.exchangeRecipientId || p.giverId) {
        fail(400, "Choose an exchange for this giver and recipient.");
      }
      const used = giftCoverage(s, i.id).total;
      if (used + p.quantity > i.quantity)
        fail(
          409,
          "That quantity is already taken care of. Refresh to see what remains.",
        );
      const {
        acceptedOffers,
        expectedListMode: _expectedListMode,
        ...reservationFields
      } = p;
      if (
        (p.poolTotalCents === undefined) !==
          (p.poolOwnContributionCents === undefined) ||
        (p.poolOwnContributionCents ?? 0) > (p.poolTotalCents ?? 0)
      )
        fail(
          400,
          "Enter a total gift cost and a contribution within that cost.",
        );
      if (p.exchangeId && p.poolTotalCents !== undefined)
        fail(400, "Exchange gifts cannot share costs.");
      const r: Reservation = {
        ...stamp(),
        ...reservationFields,
        poolTargetCents:
          p.poolTotalCents === undefined
            ? undefined
            : p.poolTotalCents - p.poolOwnContributionCents!,
        ordinary: !p.exchangeId,
        buyerId: a.id,
        purchased: 0,
        former: false,
        titleSnapshot: i.title,
      };
      const offers = validateAcceptedOffers(s, a, r, acceptedOffers);
      s.reservations.push(r);
      closeOwnOffers(s, a, r.itemId);
      acceptOffers(s, a, r, offers);
      registerSpendingReservation(s, a, r.id);
      if (!protectedReservation(r)) emitGiftActivity(s, a, i, "reservation");
      return { id: r.id };
    }
    case "reservations.update": {
      const parsed = z
        .object({
          id,
          revision,
          acceptedOffers: acceptedOffersInput,
          quantity: z.number().int().min(0).max(999),
          purchased: z.number().int().min(0).max(999),
          poolCostSource: z.enum(["manual", "recorded-spending"]).optional(),
          costToken: z.string().optional(),
          poolTotalCents: z.number().int().min(0).max(100000000).optional(),
          poolOwnContributionCents: z
            .number()
            .int()
            .min(0)
            .max(100000000)
            .optional(),
          poolTargetCents: z
            .number()
            .int()
            .positive()
            .max(100000000)
            .optional(),
        })
        .parse(b);
      const { acceptedOffers, costToken, ...p } = parsed;
      const r =
        s.reservations.find((r) => r.id === p.id && r.buyerId === a.id) ??
        fail(404, "Reservation not found.");
      checkRevision(r, p.revision);
      if (
        (p.poolCostSource ?? r.poolCostSource) === "recorded-spending" &&
        p.poolTotalCents !== undefined
      ) {
        const cost = recordedGiftCost(s, r);
        if (
          cost.totalCents === undefined ||
          cost.totalCents < 0 ||
          cost.totalCents > 100000000
        )
          fail(
            409,
            "Record the complete purchase cost before linking this gift.",
          );
        if (costToken !== cost.token || p.poolTotalCents !== cost.totalCents)
          fail(
            409,
            "Recorded spending changed. Reopen shared cost and review the latest amount.",
          );
      }
      if (p.poolCostSource !== undefined && p.poolTotalCents === undefined)
        fail(
          400,
          "Review the total and your contribution before changing the cost link.",
        );
      if (p.purchased < (r.givenQuantity ?? 0))
        fail(400, "Correct giving before reducing purchased quantity.");
      if (p.quantity > r.quantity || p.purchased > p.quantity)
        fail(
          400,
          "Make a new reservation to buy more. The quantity purchased cannot be higher than the quantity reserved.",
        );
      if (
        (p.poolTotalCents === undefined) !==
        (p.poolOwnContributionCents === undefined)
      )
        fail(400, "Enter both the total gift cost and your contribution.");
      if (p.poolTotalCents !== undefined) {
        if (p.poolOwnContributionCents! > p.poolTotalCents)
          fail(400, "Your contribution cannot exceed the total gift cost.");
        p.poolTargetCents = p.poolTotalCents - p.poolOwnContributionCents!;
      } else if (
        p.poolTargetCents !== undefined &&
        r.poolTotalCents !== undefined
      ) {
        p.poolOwnContributionCents = r.poolOwnContributionCents ?? 0;
        p.poolTotalCents = p.poolTargetCents + p.poolOwnContributionCents;
        if (p.poolTotalCents > 100000000)
          fail(400, "The total gift cost is too large.");
      }
      const i = s.items.find((i) => i.id === r.itemId);
      if (p.purchased > r.purchased && (!i || !canShop(s, a, i)))
        fail(403, "This gift is no longer available for new purchases.");
      if (
        (p.poolTotalCents !== undefined || p.poolTargetCents !== undefined) &&
        (p.poolTotalCents !== r.poolTotalCents ||
          p.poolTargetCents !== r.poolTargetCents) &&
        (protectedReservation(r) ||
          !i ||
          !itemVisible(s, a, i) ||
          archived(s, i))
      )
        fail(400, "Contributions are not available for this reservation.");
      const pledged = s.contributions
        .filter((c) => c.reservationId === r.id && c.status !== "cancelled")
        .reduce((n, c) => n + netContribution(c), 0);
      if (p.poolTargetCents !== undefined && p.poolTargetCents < pledged)
        fail(
          409,
          "The contribution goal must cover the contributions already promised.",
        );
      const offers = validateAcceptedOffers(
        s,
        a,
        { ...r, ...p },
        acceptedOffers,
      );
      const wasFunded = !!r.poolTargetCents && pledged >= r.poolTargetCents;
      if (p.purchased > r.purchased) {
        reviewSource(s, a, r);
        checkCoverageReview(s, coverageReviewer, r);
      }
      if (offers.length) checkCoverageReview(s, a, r);
      const increased = p.purchased > r.purchased;
      if (increased) r.purchasedAt = new Date().toISOString();
      if (increased && r.purchased === 0) r.inHandQuantity = 0;
      Object.assign(r, p);
      if (p.poolCostSource !== undefined) r.poolCostReview = false;
      acceptOffers(s, a, r, offers);
      if (!r.purchased) r.inHandQuantity = undefined;
      else if (r.inHandQuantity !== undefined)
        r.inHandQuantity = Math.min(
          r.inHandQuantity,
          r.purchased - (r.givenQuantity ?? 0),
        );
      touch(r);
      if (
        !offers.length &&
        !wasFunded &&
        r.poolTargetCents &&
        pledged >= r.poolTargetCents &&
        r.quantity > 0
      )
        emitActivity(
          s,
          "contribution",
          [
            r.buyerId,
            ...s.contributions
              .filter(
                (c) => c.reservationId === r.id && c.status !== "cancelled",
              )
              .map((c) => c.userId),
          ],
          { itemId: r.itemId, reservationId: r.id, action: "funded" },
        );
      if (!r.quantity) {
        const participants = s.contributions.filter(
          (c) => c.reservationId === r.id && c.status !== "cancelled",
        );
        for (const c of participants.filter((c) => c.status === "pledged")) {
          c.status = "cancelled";
          touch(c);
        }
        if (r.poolTargetCents)
          emitActivity(
            s,
            "contribution",
            [r.buyerId, ...participants.map((c) => c.userId)],
            {
              itemId: r.itemId,
              reservationId: r.id,
              actorId: a.id,
              action: "pool-cancelled",
            },
          );
      }
      if (!protectedReservation(r) && i && !itemTrashed(s, i))
        emitGiftActivity(s, a, i, increased ? "purchase" : "reservation", {
          reservationId: r.id,
          action: !r.quantity ? "released" : undefined,
        });
      return r;
    }
    case "contributions.create": {
      const p = z
        .object({
          reservationId: id,
          recipientCreditConsent: z.boolean().default(false),
          amountCents: z.number().int().positive().max(100000000),
        })
        .parse(b);
      const r =
        s.reservations.find(
          (r) =>
            r.id === p.reservationId &&
            r.quantity > 0 &&
            !protectedReservation(r) &&
            !reservationNeedsReview(s, r) &&
            r.poolTargetCents,
        ) ?? fail(404, "Shared gift not found.");
      const i = getItem(s, a, r.itemId);
      checkCoverageReview(s, a, r);
      if (recipient(s, a, i) || archived(s, i) || r.buyerId === a.id)
        fail(403, "You cannot contribute to this gift.");
      const total = s.contributions
        .filter((c) => c.reservationId === r.id && c.status !== "cancelled")
        .reduce((n, c) => n + netContribution(c), 0);
      if (total + p.amountCents > r.poolTargetCents!)
        fail(
          409,
          "That amount is more than this gift still needs. Enter a smaller amount.",
        );
      const c = { ...stamp(), ...p, userId: a.id, status: "pledged" as const };
      s.contributions.push(c);
      emitActivity(s, "contribution", [r.buyerId], {
        itemId: i.id,
        reservationId: r.id,
        contributionId: c.id,
        action: "pledged",
        actorId: a.id,
      });
      if (total + p.amountCents === r.poolTargetCents)
        emitActivity(
          s,
          "contribution",
          [
            r.buyerId,
            ...s.contributions
              .filter(
                (c) => c.reservationId === r.id && c.status !== "cancelled",
              )
              .map((c) => c.userId),
          ],
          { itemId: i.id, reservationId: r.id, action: "funded" },
        );
      return c;
    }
    case "contributions.update": {
      const p = z
        .object({
          id,
          revision,
          status: z.enum(["sent", "received", "cancelled"]),
          acknowledgeHiddenSource: z.boolean().optional(),
        })
        .parse(b);
      const c =
        s.contributions.find((c) => c.id === p.id) ??
        fail(404, "Contribution not found.");
      const r = s.reservations.find((r) => r.id === c.reservationId)!;
      if (p.status === "received" ? r.buyerId !== a.id : c.userId !== a.id)
        fail(404, "Contribution not found.");
      checkRevision(c, p.revision);
      if (
        (p.status === "received" && c.status !== "sent") ||
        (p.status === "sent" && c.status !== "pledged") ||
        (p.status === "cancelled" && c.status !== "pledged")
      )
        fail(
          409,
          "This contribution can no longer be changed that way. Refresh to see its current status.",
        );
      const canReadPlan = canReadContributionPlan(s, a, r);
      if (p.status === "sent") {
        if (canReadPlan) reviewSource(s, a, r);
        else if (!p.acknowledgeHiddenSource)
          fail(409, "Review your contribution before recording payment.");
      }
      if (p.status !== "cancelled" && canReadPlan) checkCoverageReview(s, a, r);
      c.status = p.status;
      if (p.status === "sent") c.sentAt = new Date().toISOString();
      if (p.status === "received") c.receivedAt = new Date().toISOString();
      touch(c);
      emitActivity(s, "contribution", [r.buyerId, c.userId], {
        itemId: r.itemId,
        reservationId: r.id,
        contributionId: c.id,
        action: p.status,
        actorId: a.id,
      });
      return c;
    }
    default:
      fail(400, "Unknown action.");
  }
}
