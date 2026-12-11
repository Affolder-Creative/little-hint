import type { Item, ShoppingOffer } from "./model";
import { shoppingOffers } from "./shopping-offers";

export const STOCK_FRESH_MS = 48 * 3600000;
export function offerAvailability(offer: ShoppingOffer, now = Date.now()) {
  const stock = offer.stock;
  const at = Date.parse(stock?.checkedAt ?? "");
  return stock &&
    stock.url === offer.url &&
    Number.isFinite(at) &&
    now >= at &&
    now - at < STOCK_FRESH_MS
    ? stock.status
    : "unknown";
}
export function availability(
  item: Parameters<typeof shoppingOffers>[0],
  now = Date.now(),
) {
  const states = shoppingOffers(item).map((o) => offerAvailability(o, now));
  if (states.includes("in-stock")) return "in-stock";
  return states.length && states.every((s) => s === "unavailable")
    ? "unavailable"
    : "unknown";
}
export function stockLinks(item: Parameters<typeof shoppingOffers>[0]) {
  return JSON.stringify(
    shoppingOffers(item)
      .map((o) => [o.id, o.url])
      .sort(),
  );
}
