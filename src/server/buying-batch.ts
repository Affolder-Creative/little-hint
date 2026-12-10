import { reviewToken, reviewTokenMatches } from "./review-token";
import { z } from "zod";
import type { Actor, State } from "../shared/model";
import {
  batchOperations,
  batchMaximum,
  type BatchRequest,
  type BatchReview,
  type BatchRow,
} from "../shared/buying-batch";
import { id, revision, fail } from "./domain-common";
import { command } from "./domain";
import { givingContext, givingRecipientNames } from "./giving";
import { standaloneBuying } from "./buying-purchases";
import { syncSpending } from "./spending";
import { canShop } from "./domain-access";

const input = z.object({
  operation: z.enum(batchOperations),
  entries: z
    .array(
      z.object({
        id,
        revision,
        source: z.enum(["reservation", "purchase"]),
        quantity: z.number().int().min(0).max(999).optional(),
        inHandQuantity: z.number().int().min(0).max(999).optional(),
      }),
    )
    .min(1)
    .max(500),
});
function prepare(
  s: State,
  a: Actor,
  request: BatchRequest,
  submittedToken?: string,
) {
  if (
    new Set(request.entries.map((e) => `${e.source}:${e.id}`)).size !==
    request.entries.length
  )
    fail(400, "Choose each gift once.");
  const rows: BatchRow[] = [];
  const dependencies: unknown[] = [];
  const draft = structuredClone(s);
  const standaloneRows = request.entries.some((e) => e.source === "purchase")
    ? standaloneBuying(s, a)
    : [];
  for (const entry of request.entries) {
    const standalone =
      entry.source === "purchase"
        ? standaloneRows.find((r) => r.id === entry.id)
        : undefined;
    const r =
      entry.source === "reservation"
        ? s.reservations.find(
            (r) => r.id === entry.id && r.buyerId === a.id && r.quantity > 0,
          )
        : standalone;
    const item = r && s.items.find((i) => i.id === r.itemId);
    // Batch previews bind live source state. Historical ownership alone cannot
    // authorize that state, even when the requested quantity is zero.
    if (
      !r ||
      (entry.source === "reservation" && (!item || !canShop(s, a, item)))
    )
      fail(
        404,
        "A selected gift is no longer available. Return to Buying and select it again.",
      );
    const before = {
      purchased: r.purchased,
      inHand: r.inHandQuantity ?? 0,
      given: r.givenQuantity ?? 0,
    };
    const maximum = batchMaximum(request.operation, r);
    const quantity = entry.quantity ?? maximum;
    const after = { ...before };
    if (request.operation === "purchase") after.purchased += quantity;
    if (request.operation === "in-hand") after.inHand += quantity;
    if (request.operation === "given") {
      after.given += quantity;
      after.inHand =
        entry.inHandQuantity ?? Math.max(0, before.inHand - quantity);
    }
    if (request.operation === "awaiting") after.inHand -= quantity;
    if (request.operation.startsWith("given-to-")) {
      after.given -= quantity;
      if (request.operation === "given-to-in-hand") after.inHand += quantity;
    }
    const c = before.purchased > 0 ? givingContext(s, a, entry) : undefined;
    const row: BatchRow = {
      entry,
      title: r.titleSnapshot,
      recipients:
        c?.recipientNames ??
        standalone?.standalonePurchase?.recipientNames ??
        givingRecipientNames(
          s,
          a,
          r.sourceRecipientIds ?? item?.recipientIds ?? [],
        ),
      maximum,
      quantity,
      before,
      after,
      sharing: c,
    };
    if (entry.revision !== r.revision)
      row.blocker =
        "This gift changed. Remove it and select it again from Buying.";
    else if (quantity > maximum)
      row.blocker = "Choose a quantity within the remaining units.";
    else if (
      after.inHand < 0 ||
      after.given < 0 ||
      after.inHand + after.given > after.purchased
    )
      row.blocker = "Given and still in hand cannot exceed purchased units.";
    if (!row.blocker && quantity > 0) {
      try {
        applyRow(draft, a, request.operation, row, c);
      } catch (error) {
        row.blocker =
          error instanceof Error
            ? error.message
            : "Review this gift individually before continuing.";
      }
    }
    rows.push(row);
    dependencies.push([
      r,
      s.purchaseReports
        .filter(
          (report) => report.itemId === r.itemId && report.status === "active",
        )
        .map((report) => [report.id, report.quantity]),
      item?.revision,
      s.lists.find((l) => l.id === item?.listId),
      c,
      s.people
        .filter((p) => c?.recipientIds.includes(p.id))
        .map((p) => ({ id: p.id, userId: p.userId, guardians: p.guardians })),
      s.contributions.filter((v) => v.reservationId === r.id),
      s.receivedGifts.filter(
        (g) => g.source === entry.source && g.sourceId === entry.id,
      ),
      s.spendingRecords.filter((p) => p.reservationId === r.id),
      s.spendingSettings.find((p) => p.userId === a.id),
    ]);
  }
  const token = reviewToken(
    "buying-batch",
    JSON.stringify([a.id, request, rows, dependencies]),
    submittedToken,
  );
  return {
    token,
    rows,
    changed: rows.filter((r) => !r.blocker && r.quantity > 0).length,
    units: rows.filter((r) => !r.blocker).reduce((n, r) => n + r.quantity, 0),
  };
}
function applyRow(
  s: State,
  a: Actor,
  operation: BatchRequest["operation"],
  row: BatchRow,
  c: ReturnType<typeof givingContext> | undefined,
) {
  if (!row.quantity) return;
  const e = row.entry;
  // The batch review token binds these policies before commit.
  const expectedPolicyRevisions = Object.fromEntries(
    s.lists.map((l) => [l.id, l.policyRevision ?? 0]),
  );
  if (operation === "purchase") {
    const r = s.reservations.find((r) => r.id === e.id)!;
    command(s, a, "reservations.update", {
      expectedPolicyRevisions,
      id: e.id,
      revision: e.revision,
      quantity: r.quantity,
      purchased: row.after.purchased,
    });
  } else if (operation === "given" || operation.startsWith("given-to-")) {
    command(s, a, "buying.given", {
      ...e,
      expectedPolicyRevisions,
      givenQuantity: row.after.given,
      inHandQuantity: row.after.inHand,
      share: !c?.automatic && !!c?.shared,
      recipientIds: c?.recipientIds,
      title: c?.automatic ? undefined : c?.title,
    });
  } else
    command(s, a, "buying.arrival", { ...e, inHandQuantity: row.after.inHand });
}
export function buyingBatchReview(
  s: State,
  a: Actor,
  raw: unknown,
): BatchReview {
  return prepare(s, a, input.parse(raw));
}
export function buyingBatchCommand(s: State, a: Actor, raw: unknown) {
  const request = input.parse(raw);
  const { token } = z.object({ token: z.string().max(128) }).parse(raw);
  const review = prepare(s, a, request, token);
  if (!reviewTokenMatches(token, review.token))
    fail(409, "These gifts changed. Review the batch again before saving.");
  if (review.rows.some((r) => r.blocker))
    fail(409, "Remove or resolve the gifts that need individual review.");
  if (!review.changed) fail(400, "Choose at least one unit to update.");
  const draft = structuredClone(s);
  for (const row of review.rows)
    applyRow(
      draft,
      a,
      request.operation,
      row,
      row.before.purchased > 0 ? givingContext(draft, a, row.entry) : undefined,
    );
  syncSpending(draft, a);
  Object.assign(s, draft);
  return { changed: review.changed, units: review.units };
}
