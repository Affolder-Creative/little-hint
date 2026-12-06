import { describe, expect, it } from "vitest";
import { fixture, connect } from "./privacy-fixture";
import {
  command,
  giftView,
  giftSummary,
  idempotent,
  stamp,
  world,
} from "../src/server/domain";
import { claimOptions } from "../src/server/purchase-report-claims";
import { claimReports, reportView } from "../src/server/purchase-reports";
import { giftCoverage, coverageConflict } from "../src/server/gift-coverage";
import { takeOverProfile } from "../src/server/profile-takeover";
import { accountExport } from "../src/server/account-export";
import { closeAccountData } from "../src/server/account-closure-domain";
import { givingContext, receivedGiftRows } from "../src/server/giving";
import { spendingView } from "../src/server/spending";
it("never reuses a caller-supplied nonce in a protected claim preview", () => {
  const f = claimFixture(true);
  const first = f.review();
  expect(f.review({ reviewToken: first.token }).token).not.toBe(first.token);
});

export function claimFixture(protectedReport = false) {
  const f = fixture();
  const [recipient, reporter, buyer, admin] = f.actors;
  f.item.quantity = 1;
  f.state.groups[0].adminIds = [admin.id];
  const input = {
    itemId: f.item.id,
    quantity: 1,
    protected: protectedReport,
    buyerPersonId: f.state.people[2].id,
  };
  const preview = command(
    f.state,
    reporter,
    "purchase-reports.preview",
    input,
  ) as { token: string };
  command(f.state, reporter, "purchase-reports.save", {
    ...input,
    reviewToken: preview.token,
  });
  const report = f.state.purchaseReports[0];
  const payload = (extra = {}) => ({
    reportId: report.id,
    revision: report.revision,
    ...extra,
  });
  const review = (extra = {}, actor = buyer) =>
    command(
      f.state,
      actor,
      "purchase-reports.claim-preview",
      payload(extra),
    ) as { token: string; covered: number; conflict: boolean };
  const claim = (extra = {}) =>
    command(f.state, buyer, "purchase-reports.claim", {
      ...payload(extra),
      reviewToken: review(extra).token,
      confirmed: true,
    });
  const enable = () =>
    command(f.state, buyer, "spending.settings", {
      enabled: true,
      summaries: true,
    });
  return {
    ...f,
    recipient,
    reporter,
    buyer,
    admin,
    report,
    payload,
    review,
    claim,
    enable,
  };
}

describe("whole-report purchase claims", () => {
  it("transfers coverage once, preserves unknown costs and leaves recipient responses unchanged", () => {
    const f = claimFixture();
    f.state.preferences.push(world(f.state, f.recipient).preferences);
    const before = structuredClone(world(f.state, f.recipient));
    f.claim();
    expect(f.report.status).toBe("claimed");
    expect(giftCoverage(f.state, f.item.id).total).toBe(1);
    expect(f.state.reservations[0]).toMatchObject({
      buyerId: f.buyer.id,
      purchased: 1,
      quantity: 1,
    });
    expect(
      f.state.spendingRecords.filter((p) => p.kind === "purchase"),
    ).toMatchObject([{ amountCents: null, date: null, ownerId: f.buyer.id }]);
    expect(f.state.spendingSettings).toEqual([]);
    expect(world(f.state, f.recipient)).toEqual(before);
    expect(f.state.notices).toEqual([]);
    f.enable();
    expect(
      f.state.spendingRecords.filter((p) => p.kind === "purchase"),
    ).toHaveLength(1);
    expect(reportView(f.state, f.reporter, f.report)?.canCorrect).toBe(false);
    expect(reportView(f.state, f.admin, f.report)?.canCorrect).toBe(false);
    expect(accountExport(f.state, f.buyer).purchaseReports).toHaveLength(1);
    expect(() =>
      command(f.state, f.reporter, "purchase-reports.preview", {
        reportId: f.report.id,
        revision: f.report.revision,
        quantity: 1,
        protected: false,
        withdraw: true,
      }),
    ).toThrow("not available");
  });

  it("records actual amount once and does not add it to the reporter's spending", () => {
    const f = claimFixture();
    f.enable();
    f.claim({ amountCents: 4200, date: "2026-12-01" });
    expect(
      spendingView(f.state, f.buyer).records.filter(
        (r) => r.kind === "purchase",
      ),
    ).toMatchObject([{ amountCents: 4200, date: "2026-12-01" }]);
    expect(f.state.spendingRecords.every((p) => p.ownerId === f.buyer.id)).toBe(
      true,
    );
    expect(
      JSON.stringify(reportView(f.state, f.reporter, f.report)),
    ).not.toMatch(/4200|amountCents|purchaseId/);
  });

  it("requires the linked account, current access and an explicit confirmation", () => {
    const f = claimFixture();
    for (const actor of [f.recipient, f.reporter, f.admin])
      expect(() => f.review({}, actor)).toThrow("not available");
    expect(() =>
      command(f.state, f.buyer, "purchase-reports.claim", {
        ...f.payload(),
        reviewToken: f.review().token,
      }),
    ).toThrow("Confirm");
    expect(f.state.reservations).toEqual([]);
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.buyer.id);
    expect(claimReports(f.state, f.buyer)).toEqual([]);
    expect(() => f.claim()).toThrow("not available");
  });

  it("does not give managers or typed-name matches a claim and requires takeover first", () => {
    const f = claimFixture();
    const dad = {
      ...stamp(),
      name: "Dad",
      guardians: [f.recipient.id, f.admin.id],
    };
    f.state.people.push(dad);
    f.report.buyerPersonId = dad.id;
    expect(() => f.review()).toThrow("not available");
    expect(() => f.review({}, f.admin)).toThrow("not available");
    takeOverProfile(f.state, f.buyer, dad, "account");
    expect(f.state.spendingRecords).toEqual([]);
    expect(claimReports(f.state, f.buyer)).toHaveLength(1);
    f.report.buyerName = f.buyer.name;
    delete f.report.buyerPersonId;
    expect(() => f.review()).toThrow("not available");
    f.report.buyerPersonId = f.state.people[2].id;
    f.report.recipientIds.push(f.state.people[2].id);
    expect(() => f.review()).toThrow("not available");
  });

  it.each(["archived", "removed", "withdrawn"])(
    "does not claim a %s source or report",
    (state) => {
      const f = claimFixture();
      if (state === "archived") f.item.archived = true;
      if (state === "removed") f.item.deletedAt = new Date().toISOString();
      if (state === "withdrawn") f.report.status = "withdrawn";
      expect(() => f.claim()).toThrow("not available");
    },
  );

  it("invalidates a review after correction, coverage change or reveal-policy change", () => {
    for (const change of ["quantity", "coverage", "reveal"]) {
      const f = claimFixture(),
        preview = f.review();
      if (change === "quantity") f.report.quantity = 2;
      if (change === "reveal") f.lists[0].revealExchangeGivers = true;
      if (change === "coverage")
        f.state.reservations.push({
          ...stamp(),
          itemId: f.item.id,
          buyerId: f.admin.id,
          quantity: 1,
          purchased: 0,
          titleSnapshot: f.item.title,
          former: false,
          ordinary: true,
        });
      expect(() =>
        command(f.state, f.buyer, "purchase-reports.claim", {
          ...f.payload(),
          reviewToken: preview.token,
          confirmed: true,
        }),
      ).toThrow("changed");
      expect(f.report.status).toBe("active");
    }
  });

  it("retries a committed claim without adding quantity, spending or history", () => {
    const f = claimFixture();
    const body = {
      ...f.payload(),
      reviewToken: f.review().token,
      confirmed: true,
    };
    const first = idempotent(
      f.state,
      f.buyer,
      "claim_retry_key_1234",
      "purchase-reports.claim",
      body,
    );
    expect(
      idempotent(
        f.state,
        f.buyer,
        "claim_retry_key_1234",
        "purchase-reports.claim",
        body,
      ),
    ).toMatchObject({ ...(first as object), replayed: true });
    expect(f.state.reservations).toHaveLength(1);
    expect(
      f.state.spendingRecords.filter((p) => p.kind === "purchase"),
    ).toHaveLength(1);
    expect(f.report.history).toHaveLength(2);
    expect(() => f.claim()).toThrow("not available");
  });

  it("keeps an existing shopper's duplicate warning after report coverage becomes a purchase", () => {
    const f = claimFixture();
    const reservation = {
      ...stamp(),
      itemId: f.item.id,
      buyerId: f.admin.id,
      quantity: 1,
      purchased: 0,
      titleSnapshot: f.item.title,
      former: false,
      ordinary: true,
    };
    f.state.reservations.push(reservation);
    expect(coverageConflict(f.state, f.admin, reservation)).toBeDefined();
    f.claim();
    expect(giftCoverage(f.state, f.item.id).total).toBe(2);
    expect(coverageConflict(f.state, f.admin, reservation)).toMatchObject({
      reviewed: false,
    });
    expect(() =>
      command(f.state, f.admin, "reservations.update", {
        ...reservation,
        purchased: 1,
      }),
    ).toThrow("possible duplicate");
  });

  it("links a standalone purchase without changing its amount, date or spending quantity", () => {
    const f = claimFixture();
    f.enable();
    command(f.state, f.buyer, "spending.purchase", {
      title: "Already recorded gift",
      recipientIds: f.item.recipientIds,
      quantity: 1,
      amountCents: 3100,
      date: "2026-11-29",
    });
    const p = f.state.spendingRecords.find((p) => p.kind === "purchase")!;
    expect(
      claimOptions(f.state, f.buyer, f.report.id).purchases.map((p) => p.id),
    ).toEqual([p.id]);
    f.claim({ purchaseId: p.id });
    expect(p).toMatchObject({
      amountCents: 3100,
      date: "2026-11-29",
      listId: f.item.listId,
      quantity: 1,
      reservationId: f.report.claim!.reservationId,
    });
    expect(
      f.state.spendingRecords.filter((r) => r.kind === "purchase"),
    ).toHaveLength(1);
    expect(giftCoverage(f.state, f.item.id).total).toBe(1);
  });

  it("links a matching existing gift purchase and resolves duplicate report coverage", () => {
    const f = claimFixture();
    f.enable();
    const r = {
      ...stamp(),
      itemId: f.item.id,
      buyerId: f.buyer.id,
      quantity: 1,
      purchased: 1,
      titleSnapshot: f.item.title,
      former: false,
      ordinary: true,
    };
    f.state.reservations.push(r);
    command(f.state, f.buyer, "spending.settings", {
      enabled: true,
      summaries: true,
    });
    const p = f.state.spendingRecords.find((p) => p.kind === "purchase")!;
    expect(f.review({ purchaseId: p.id })).toMatchObject({
      covered: 1,
      conflict: false,
    });
    f.claim({ purchaseId: p.id });
    expect(f.state.reservations).toHaveLength(1);
    expect(giftCoverage(f.state, f.item.id).total).toBe(1);
  });

  it("rejects mismatched, shared protected, refunded and already-given purchases", () => {
    const f = claimFixture(true);
    f.enable();
    command(f.state, f.buyer, "spending.purchase", {
      title: "Purchase",
      recipientIds: f.item.recipientIds,
      quantity: 1,
      amountCents: 1000,
      date: null,
    });
    const p = f.state.spendingRecords.find((p) => p.kind === "purchase")!;
    for (const patch of [
      { quantity: 2 },
      { ownerId: f.reporter.id },
      { sharing: "explicit" as const },
      { givenQuantity: 1 },
      { voided: true },
    ]) {
      const prior = structuredClone(p);
      Object.assign(p, patch);
      expect(claimOptions(f.state, f.buyer, f.report.id).purchases).toEqual([]);
      expect(() => f.claim({ purchaseId: p.id })).toThrow("no longer matches");
      Object.assign(p, prior);
      delete p.givenQuantity;
      delete p.voided;
    }
  });

  it("keeps protected identities, financials and pairing private through giving and source deletion", () => {
    const f = claimFixture(true);
    connect(f, 2, 1, f.item.recipientIds[0]);
    expect(reportView(f.state, f.buyer, f.report)).toMatchObject({
      canClaim: true,
    });
    expect(reportView(f.state, f.buyer, f.report)).not.toHaveProperty(
      "reporterName",
    );
    f.claim({ amountCents: 2500, date: null });
    const r = f.state.reservations[0];
    expect(r).toMatchObject({ protectedReport: true });
    expect(r.exchangeId).toBeUndefined();
    expect(() =>
      command(f.state, f.buyer, "reservations.update", {
        ...r,
        poolTargetCents: 1000,
      }),
    ).toThrow("Contributions are not available");
    expect(
      giftView(f.state, f.reporter, f.item).reservations![0],
    ).toMatchObject({ buyerName: "Exchange giver" });
    expect(
      giftView(f.state, f.reporter, f.item).reservations![0],
    ).not.toHaveProperty("purchased");
    expect(spendingView(f.state, f.reporter).records).toEqual([]);
    expect(
      givingContext(f.state, f.buyer, { id: r.id, source: "reservation" })
        .canShare,
    ).toBe(false);
    command(f.state, f.buyer, "buying.given", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      givenQuantity: 1,
      inHandQuantity: 0,
    });
    expect(receivedGiftRows(f.state, f.recipient)).toEqual([]);
    f.lists[0].revealAfter = "2000-01-01";
    expect(giftSummary(f.state, f.recipient, f.lists[0].id).gifts).toEqual([]);
    f.lists[0].revealExchangeGivers = true;
    expect(receivedGiftRows(f.state, f.recipient)).toHaveLength(1);
    expect(
      JSON.stringify(giftSummary(f.state, f.recipient, f.lists[0].id)),
    ).not.toMatch(/amount|price|reporter|history/i);
    f.lists[0].revealAfter = "2099-01-01";
    expect(receivedGiftRows(f.state, f.recipient)).toEqual([]);
    command(f.state, f.recipient, "items.trash", {
      id: f.item.id,
      revision: f.item.revision,
    });
    expect(receivedGiftRows(f.state, f.recipient)).toEqual([]);
    expect(reportView(f.state, f.buyer, f.report)?.claimedReservationId).toBe(
      r.id,
    );
  });

  it("keeps claim history when the reporter closes their account and scrubs a closing buyer", () => {
    const f = claimFixture(true);
    f.claim();
    closeAccountData(f.state, f.reporter);
    expect(f.state.purchaseReports).toHaveLength(1);
    expect(claimReports(f.state, f.buyer)).toHaveLength(1);
    expect(JSON.stringify(f.state.purchaseReports)).not.toContain(
      f.reporter.id,
    );
    closeAccountData(f.state, f.buyer);
    expect(JSON.stringify(f.state.purchaseReports)).not.toContain(f.buyer.id);
  });
});
