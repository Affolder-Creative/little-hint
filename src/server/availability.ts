import { z } from "zod";
import type { State, Item, Actor, StockEvidence } from "../shared/model";
import { availability, stockLinks } from "../shared/availability";
import { shoppingOffers } from "../shared/shopping-offers";
import { itemTrashed } from "../shared/organization";
import { archived } from "./domain-access";
import { itemVisible, stamp, fail } from "./domain";
import { emitActivity, accountIds } from "./activity";

export function stockEligible(s: State, i: Item) {
  return (
    i.kind !== "group" &&
    i.publicationState !== "draft" &&
    !itemTrashed(s, i) &&
    !archived(s, i) &&
    (!i.listId || s.lists.some((l) => l.id === i.listId)) &&
    shoppingOffers(i).length > 0
  );
}
export function stockWatching(s: State, userId: string, itemId: string) {
  const preference = s.stockWatches.find(
    (w) => w.userId === userId && w.itemId === itemId,
  );
  return preference
    ? preference.enabled
    : s.reservations.some(
        (r) =>
          r.itemId === itemId &&
          r.buyerId === userId &&
          !r.former &&
          r.quantity > r.purchased,
      );
}
export function stockAlertAllowed(
  s: State,
  userId: string,
  itemId: string,
  links?: string,
) {
  const i = s.items.find((i) => i.id === itemId);
  return (
    !!i &&
    stockEligible(s, i) &&
    (!links || links === stockLinks(i)) &&
    itemVisible(s, { id: userId, name: "", email: "" }, i) &&
    stockWatching(s, userId, itemId)
  );
}
export function stockCommand(s: State, a: Actor, raw: unknown) {
  const p = z
    .object({ id: z.string(), preference: z.enum(["default", "on", "off"]) })
    .parse(raw);
  const i = s.items.find((i) => i.id === p.id && itemVisible(s, a, i));
  if (!i || !stockEligible(s, i)) fail(404, "Product not found.");
  s.stockWatches = s.stockWatches.filter(
    (w) => w.userId !== a.id || w.itemId !== p.id,
  );
  if (p.preference !== "default")
    s.stockWatches.push({
      ...stamp(),
      userId: a.id,
      itemId: p.id,
      enabled: p.preference === "on",
    });
  return { ok: true };
}
export function recordStock(
  target: { stock?: StockEvidence },
  url: string,
  status: StockEvidence["status"],
  identity?: string,
) {
  const checkedAt = new Date().toISOString(),
    old = target.stock;
  const same = old?.url === url;
  if (same && old.identity && identity && old.identity !== identity)
    status = "unknown";
  target.stock = {
    url,
    status,
    checkedAt,
    identity: same ? (old.identity ?? identity) : identity,
    lastConfirmed:
      status === "unknown"
        ? same
          ? old.lastConfirmed
          : undefined
        : { status, checkedAt },
  };
}
export function finishStockRun(s: State, i: Item, day: string) {
  const links = stockLinks(i);
  if (i.stockComparison?.links !== links) i.stockComparison = { links };
  const comparison = i.stockComparison!;
  if (comparison.completedDay === day) return;
  const jobs = s.priceChecks.filter(
    (j) =>
      j.day === day &&
      j.targets.some((t) => t.id === i.id && t.revision === i.revision),
  );
  if (jobs.some((j) => j.status === "pending" || j.status === "running"))
    return;
  comparison.completedDay = day;
  const current = availability(i);
  if (current === "unknown") return;
  const returned =
    comparison.status === "unavailable" && current === "in-stock";
  comparison.status = current;
  if (returned)
    emitActivity(
      s,
      "back-in-stock",
      accountIds(s).filter((id) => stockAlertAllowed(s, id, i.id)),
      { itemId: i.id, stockLinks: links },
    );
}
