import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixture, connect } from "./privacy-fixture";
import {
  buyingBatchReview,
  buyingBatchCommand,
} from "../src/server/buying-batch";
import { takeOverProfile } from "../src/server/profile-takeover";
import { commandWithAudience } from "./discussion-command";
import {
  command,
  giftSummary,
  giftView,
  idempotent,
  stamp,
  world,
} from "../src/server/domain";
import { ownReports, reportView } from "../src/server/purchase-reports";
import { coverageConflict } from "../src/server/gift-coverage";
import { accountExport } from "../src/server/account-export";
import { closeAccountData } from "../src/server/account-closure-domain";
import { activityAllowed } from "../src/server/activity";
import type { Actor, PurchaseReport, Reservation } from "../src/shared/model";

function setup(revealAfter?: string) {
  const f = fixture(revealAfter);
  f.item.quantity = 1;
  const [recipient, reporter, buyer, admin] = f.actors;
  f.state.groups[0].adminIds = [admin.id];
  const input = { itemId: f.item.id, quantity: 1, protected: false };
  const preview = (values = {}, actor = reporter) =>
    command(f.state, actor, "purchase-reports.preview", {
      ...input,
      ...values,
    }) as {
      token: string;
      conflict: boolean;
      needsDuplicateConfirmation: boolean;
      disclosure: string[];
    };
  const save = (values = {}, actor = reporter) => {
    const review = preview(values, actor);
    const result = command(f.state, actor, "purchase-reports.save", {
      ...input,
      ...values,
      reviewToken: review.token,
      confirmNotRecorded: true,
      confirmConflict: true,
    }) as { id: string };
    return f.state.purchaseReports.find((r) => r.id === result.id)!;
  };
  const reserve = (actor = buyer) => {
    const r = commandWithAudience(f.state, actor, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
    }) as { id: string };
    return f.state.reservations.find((v) => v.id === r.id)!;
  };
  return {
    ...f,
    recipient,
    reporter,
    buyer,
    admin,
    input,
    preview,
    save,
    reserve,
  };
}
it("never reuses a caller-supplied nonce in a report preview", () => {
  const f = setup();
  const first = f.preview({ protected: true });
  expect(
    f.preview({ protected: true, reviewToken: first.token }).token,
  ).not.toBe(first.token);
});

describe("purchases reported by another shopper", () => {
  it("requires the acting spending partner's review and retains the actual payer", () => {
    const f = setup();
    connect(f, 2, 1, f.state.people[0].id);
    const connection = f.state.spendingConnections[0];
    for (const actor of [f.buyer, f.reporter])
      command(f.state, actor, "spending.connection", {
        id: connection.id,
        revision: connection.revision,
        operation: "edit-on",
      });
    const r = f.reserve();
    const plan = f.state.spendingRecords.find((p) => p.reservationId === r.id)!;
    command(f.state, f.buyer, "spending.share", {
      id: plan.id,
      revision: plan.revision,
      shared: true,
    });
    f.save({}, f.admin);
    const payload = () => ({
      reservationId: r.id,
      planRevision: plan.revision,
      title: f.item.title,
      recipientIds: f.item.recipientIds,
      quantity: 1,
      amountCents: 2400,
      date: "2026-12-01",
      payerId: f.reporter.id,
    });
    expect(() =>
      command(f.state, f.reporter, "spending.purchase", payload()),
    ).toThrow("possible duplicate");
    command(f.state, f.reporter, "reservations.review-coverage", {
      id: r.id,
      token: coverageConflict(f.state, f.reporter, r)!.token,
    });
    command(f.state, f.reporter, "spending.purchase", payload());
    expect(r.buyerId).toBe(f.buyer.id);
    expect(r.purchased).toBe(1);
    expect(
      f.state.spendingRecords.find((p) => p.kind === "purchase")?.ownerId,
    ).toBe(f.reporter.id);
  });

  it("invalidates a batch purchase review when reported coverage changes", () => {
    const f = setup(),
      r = f.reserve();
    const request = {
      operation: "purchase" as const,
      entries: [
        { id: r.id, source: "reservation" as const, revision: r.revision },
      ],
    };
    const preview = buyingBatchReview(f.state, f.buyer, request);
    f.save();
    expect(() =>
      buyingBatchCommand(f.state, f.buyer, {
        ...request,
        token: preview.token,
      }),
    ).toThrow("changed");
    expect(
      buyingBatchReview(f.state, f.buyer, request).rows[0].blocker,
    ).toContain("possible duplicate");
    command(f.state, f.buyer, "reservations.review-coverage", {
      id: r.id,
      token: coverageConflict(f.state, f.buyer, r)!.token,
    });
    const reviewed = buyingBatchReview(f.state, f.buyer, request);
    buyingBatchCommand(f.state, f.buyer, { ...request, token: reviewed.token });
    expect(f.state.reservations[0].purchased).toBe(1);
  });

  it("links a claimed buyer profile without adopting spending or matching typed names", () => {
    const f = setup();
    const dad = {
      ...stamp(),
      name: "Managed buyer",
      guardians: [f.recipient.id],
    };
    f.state.people.push(dad);
    const linked = f.save({ buyerPersonId: dad.id });
    const typed = f.save({ buyerName: dad.id });
    takeOverProfile(f.state, f.buyer, dad, "account");
    expect(linked.buyerPersonId).toBe(f.state.people[2].id);
    expect(typed.buyerName).toBe(dad.id);
    expect(f.state.spendingRecords).toEqual([]);
    expect(reportView(f.state, f.buyer, linked)?.canCorrect).toBe(false);
  });
  it("covers the gift without spending or a reservation and exposes only the policy lock", () => {
    const f = setup();
    f.state.preferences.push(world(f.state, f.recipient).preferences);
    const before = structuredClone(world(f.state, f.recipient));
    f.save({ buyerPersonId: f.state.people[2].id });
    expect(f.state.reservations).toEqual([]);
    expect(f.state.spendingRecords).toEqual([]);
    expect(f.state.receivedGifts).toEqual([]);
    const after = world(f.state, f.recipient);
    expect(after.lists[0].modeLocked).toBe(true);
    before.lists[0].modeLocked = true;
    before.lists[0].revision = after.lists[0].revision;
    expect(after).toEqual(before);
    expect(giftView(f.state, f.buyer, f.item).available).toBe(0);
    expect(() => f.reserve()).toThrow("taken care of");
    expect(ownReports(f.state, f.reporter)).toHaveLength(1);
    expect(ownReports(f.state, f.buyer)).toHaveLength(0);
    expect(accountExport(f.state, f.recipient).purchaseReports).toEqual([]);
  });

  it("counts partial coverage once, including purchased units within a reservation", () => {
    const f = setup();
    f.item.quantity = 4;
    const r = f.reserve();
    command(f.state, f.buyer, "reservations.update", { ...r, purchased: 1 });
    f.save({ quantity: 2 });
    expect(giftView(f.state, f.reporter, f.item)).toMatchObject({
      reserved: 3,
      purchased: 3,
      available: 1,
    });
  });

  it("preserves a conflicting plan and requires renewed review for an actual second purchase", () => {
    const f = setup();
    const r = f.reserve();
    f.save();
    expect(r.quantity).toBe(1);
    expect(
      f.state.notices.some(
        (n) =>
          n.userId === f.buyer.id &&
          n.coverageReservationId === r.id &&
          activityAllowed(f.state, n),
      ),
    ).toBe(true);
    expect(() =>
      command(f.state, f.buyer, "reservations.update", { ...r, purchased: 1 }),
    ).toThrow("possible duplicate");
    const conflict = coverageConflict(f.state, f.buyer, r)!;
    command(f.state, f.buyer, "reservations.review-coverage", {
      id: r.id,
      token: conflict.token,
    });
    command(f.state, f.buyer, "reservations.update", { ...r, purchased: 1 });
    expect(r.purchased).toBe(1);
    expect(coverageConflict(f.state, f.buyer, r)?.reviewed).toBe(true);
    f.save({}, f.admin);
    expect(coverageConflict(f.state, f.buyer, r)?.reviewed).toBe(false);
  });

  it("rejects a stale report review and requires explicit duplicate confirmation", () => {
    const f = setup();
    const review = f.preview();
    f.reserve();
    expect(() =>
      command(f.state, f.reporter, "purchase-reports.save", {
        ...f.input,
        reviewToken: review.token,
      }),
    ).toThrow("changed");
    const fresh = f.preview();
    expect(fresh).toMatchObject({
      conflict: true,
      needsDuplicateConfirmation: true,
    });
    expect(() =>
      command(f.state, f.reporter, "purchase-reports.save", {
        ...f.input,
        reviewToken: fresh.token,
      }),
    ).toThrow("already been recorded");
    expect(f.state.purchaseReports).toHaveLength(0);
  });

  it("retries exactly once without replaying private report data", () => {
    const f = setup();
    const review = f.preview();
    const body = { ...f.input, reviewToken: review.token };
    const key = "purchase_report_retry_123";
    const first = idempotent(
      f.state,
      f.reporter,
      key,
      "purchase-reports.save",
      body,
    );
    const retry = idempotent(
      f.state,
      f.reporter,
      key,
      "purchase-reports.save",
      body,
    );
    expect(retry).toMatchObject({ ...(first as object), replayed: true });
    expect(f.state.purchaseReports).toHaveLength(1);
    expect(f.state.purchaseReports[0].history).toHaveLength(1);
    expect(retry).not.toHaveProperty("buyerName");
  });

  it("keeps protected identities and purchase stage out of ordinary shopper views", () => {
    const f = setup();
    const report = f.save({ protected: true, buyerName: "Offline giver" });
    const view = giftView(f.state, f.buyer, f.item);
    expect(view.purchaseReports).toEqual([]);
    expect(view.reservations).toEqual([
      {
        id: report.id,
        quantity: 1,
        buyerName: "Exchange giver",
        mine: false,
        exchange: true,
      },
    ]);
    expect(view.purchased).toBe(0);
    const admin = reportView(f.state, f.admin, report)!;
    expect(admin).toMatchObject({
      quantity: 1,
      canCorrect: true,
      canEditBuyer: false,
    });
    for (const field of [
      "buyerName",
      "buyerPersonId",
      "reporterName",
      "createdAt",
      "history",
    ])
      expect(admin).not.toHaveProperty(field);
    expect(JSON.stringify(admin)).not.toContain(f.reporter.id);
    f.save(
      {
        reportId: report.id,
        revision: report.revision,
        quantity: 2,
        protected: true,
      },
      f.admin,
    );
    expect(report.buyerName).toBe("Offline giver");
    expect(report.quantity).toBe(2);
    expect(() =>
      f.save(
        {
          reportId: report.id,
          revision: report.revision,
          protected: true,
          buyerName: "Replacement",
        },
        f.admin,
      ),
    ).toThrow("Only the reporter");
  });

  it("requires both exchange reveal conditions and never reveals price or reporter history", () => {
    const f = setup("2000-01-01");
    f.save({ protected: true, buyerName: "Giver" });
    expect(giftSummary(f.state, f.recipient, f.lists[0].id).gifts).toEqual([]);
    f.lists[0].revealExchangeGivers = true;
    const summary = giftSummary(f.state, f.recipient, f.lists[0].id);
    expect(summary.gifts[0]).toMatchObject({
      buyerName: "Giver",
      purchased: 1,
      reported: true,
    });
    expect(JSON.stringify(summary)).not.toMatch(
      /price|amount|reporter|history/i,
    );
    expect(
      giftView(f.state, f.recipient, f.item).purchaseReports,
    ).toBeUndefined();
    f.lists[0].revealAfter = "2099-01-01";
    expect(() => giftSummary(f.state, f.recipient, f.lists[0].id)).toThrow(
      "before",
    );
  });

  it("rejects recipients and unsupported protected transparency, but permits naming a managed buyer", () => {
    const f = setup();
    f.state.people[0].admin = true;
    expect(() => f.preview({}, f.recipient)).toThrow("not available");
    const dad = {
      ...stamp(),
      name: "Managed buyer",
      guardians: [f.recipient.id],
    };
    f.state.people.push(dad);
    const report = f.save({ buyerPersonId: dad.id });
    expect(reportView(f.state, f.recipient, report)).toBeUndefined();
    f.lists[0].mode = "transparent";
    const revealed = reportView(f.state, f.recipient, report)!;
    expect(revealed.buyerName).toBe(dad.name);
    expect(revealed).not.toHaveProperty("reporterName");
    expect(() => f.preview({ protected: true })).toThrow("transparent");
  });

  it("retains a read-only receipt after removal and restores same-source coverage", () => {
    const f = setup();
    const r = f.save();
    command(f.state, f.recipient, "items.trash", {
      id: f.item.id,
      revision: f.item.revision,
    });
    expect(ownReports(f.state, f.reporter)[0]).toMatchObject({
      sourceState: "removed",
      canCorrect: false,
    });
    expect(() => f.save({ reportId: r.id, revision: r.revision })).toThrow(
      "not available",
    );
    command(f.state, f.recipient, "items.restore", {
      id: f.item.id,
      revision: f.item.revision,
    });
    expect(giftView(f.state, f.buyer, f.item).available).toBe(0);
    f.save({ reportId: r.id, revision: r.revision, withdraw: true });
    expect(giftView(f.state, f.buyer, f.item).available).toBe(1);
    expect(ownReports(f.state, f.reporter)[0].status).toBe("withdrawn");
  });

  it("does not notify recipients on corrections and preserves full surprise responses", () => {
    const f = setup();
    const before = structuredClone(giftView(f.state, f.recipient, f.item));
    const r = f.save();
    f.save({
      reportId: r.id,
      revision: r.revision,
      buyerName: "Changed attribution",
    });
    f.save({ reportId: r.id, revision: r.revision, withdraw: true });
    expect(giftView(f.state, f.recipient, f.item)).toEqual(before);
    expect(
      f.state.notices.filter(
        (n) => n.userId === f.recipient.id && n.purchaseReportId,
      ),
    ).toEqual([]);
  });

  it("anonymizes closed reporter identities while preserving shared coverage", () => {
    const f = setup();
    f.save({ buyerPersonId: f.state.people[1].id });
    closeAccountData(f.state, f.reporter);
    expect(f.state.purchaseReports).toHaveLength(1);
    const r = f.state.purchaseReports[0];
    expect(JSON.stringify(r)).not.toContain(f.reporter.id);
    expect(r.buyerNameSnapshot).toBe("Former member");
    expect(giftView(f.state, f.buyer, f.item).available).toBe(0);
  });
});

it("does not expose a guessable coverage partition fingerprint", () => {
  const f = setup();
  const r = f.reserve();
  const report = f.save({ protected: true });
  const conflict = coverageConflict(f.state, f.buyer, r)!;
  const publicHash = createHash("sha256")
    .update(
      JSON.stringify([
        f.buyer.id,
        r.id,
        f.item.quantity,
        [[r.id, r.quantity]].sort(),
        [[report.id, report.quantity]].sort(),
      ]),
    )
    .digest("hex");
  expect(conflict.token).not.toBe(publicHash);
  expect(coverageConflict(f.state, f.buyer, r)?.token).toBe(conflict.token);
  expect(coverageConflict(f.state, f.reporter, r)?.token).not.toBe(
    conflict.token,
  );
  command(f.state, f.buyer, "reservations.review-coverage", {
    id: r.id,
    token: conflict.token,
  });
  expect(coverageConflict(f.state, f.buyer, r)?.reviewed).toBe(true);
  report.quantity++;
  expect(coverageConflict(f.state, f.buyer, r)?.reviewed).toBe(false);
  expect(() =>
    command(f.state, f.buyer, "reservations.review-coverage", {
      id: r.id,
      token: conflict.token,
    }),
  ).toThrow("Coverage changed");
});
