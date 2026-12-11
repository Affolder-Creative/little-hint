import { expect, it, vi, afterEach } from "vitest";
import { wishlistFixture } from "./wishlist-fixture";
import {
  availability,
  STOCK_FRESH_MS,
  stockLinks,
} from "../src/shared/availability";
import {
  recordStock,
  finishStockRun,
  stockCommand,
  stockWatching,
} from "../src/server/availability";
import { command, giftView } from "../src/server/domain";
import { parseStock } from "../src/server/price-products";
import { activityAllowed } from "../src/server/activity";
afterEach(() => vi.useRealTimers());
function fixture() {
  const f = wishlistFixture(),
    item = f.add();
  item.url = "https://shop.example/product";
  item.shoppingOffers = [
    { id: "a", url: item.url, label: "Shop", priceCents: null },
  ];
  return { ...f, item };
}
it("expires evidence at 48 hours and immediately clears certainty on failure", () => {
  vi.useFakeTimers();
  const f = fixture(),
    o = f.item.shoppingOffers![0];
  recordStock(o, o.url, "unavailable", "product");
  expect(availability(f.item)).toBe("unavailable");
  vi.advanceTimersByTime(STOCK_FRESH_MS);
  expect(availability(f.item)).toBe("unknown");
  recordStock(o, o.url, "unavailable", "product");
  recordStock(o, o.url, "unknown");
  expect(availability(f.item)).toBe("unknown");
  expect(o.stock?.lastConfirmed?.status).toBe("unavailable");
});
it("warns only when every linked shop is confirmed unavailable", () => {
  const f = fixture(),
    a = f.item.shoppingOffers![0];
  recordStock(a, a.url, "unavailable");
  f.item.shoppingOffers!.push({
    id: "b",
    url: "https://other.example/product",
    label: "Other",
    priceCents: null,
  });
  expect(availability(f.item)).toBe("unknown");
  recordStock(
    f.item.shoppingOffers![1],
    f.item.shoppingOffers![1].url,
    "in-stock",
  );
  expect(availability(f.item)).toBe("in-stock");
  a.url += "?variant=new";
  expect(availability({ ...f.item, shoppingOffers: [a] })).toBe("unknown");
  expect(availability({ ...f.item, shoppingOffers: [] })).toBe("unknown");
});
it("requires acknowledgement but allows a reservation after confirmation", () => {
  const f = fixture(),
    o = f.item.shoppingOffers![0];
  recordStock(o, o.url, "unavailable");
  expect(() =>
    command(f.s, f.reader, "reservations.create", {
      expectedListMode: "surprise",
      itemId: f.item.id,
      quantity: 1,
    }),
  ).toThrow(/confirm/);
  expect(() =>
    command(f.s, f.reader, "reservations.create", {
      expectedListMode: "surprise",
      itemId: f.item.id,
      quantity: 1,
      stockAcknowledged: true,
    }),
  ).not.toThrow();
  expect(stockWatching(f.s, f.reader.id, f.item.id)).toBe(true);
  stockCommand(f.s, f.reader, { id: f.item.id, preference: "off" });
  expect(stockWatching(f.s, f.reader.id, f.item.id)).toBe(false);
  expect(giftView(f.s, f.john, f.item).stockPreference).toBe("default");
});
it("retains a restock baseline through unknown checks and deduplicates each return", () => {
  const f = fixture(),
    o = f.item.shoppingOffers![0];
  stockCommand(f.s, f.john, { id: f.item.id, preference: "on" });
  recordStock(o, o.url, "unavailable");
  finishStockRun(f.s, f.item, "day1");
  recordStock(o, o.url, "unknown");
  finishStockRun(f.s, f.item, "day2");
  recordStock(o, o.url, "in-stock");
  finishStockRun(f.s, f.item, "day3");
  finishStockRun(f.s, f.item, "day3");
  finishStockRun(f.s, f.item, "day4");
  const notices = f.s.notices.filter((n) => n.event === "back-in-stock");
  expect(notices).toHaveLength(1);
  expect(notices[0].stockLinks).toBe(stockLinks(f.item));
  stockCommand(f.s, f.john, { id: f.item.id, preference: "off" });
  expect(activityAllowed(f.s, notices[0])).toBe(false);
});
it("never treats initial availability or an added seller as a restock", () => {
  const f = fixture(),
    o = f.item.shoppingOffers![0];
  stockCommand(f.s, f.john, { id: f.item.id, preference: "on" });
  recordStock(o, o.url, "in-stock");
  finishStockRun(f.s, f.item, "one");
  recordStock(o, o.url, "unavailable");
  finishStockRun(f.s, f.item, "two");
  f.item.shoppingOffers!.push({
    ...o,
    id: "other",
    url: "https://other.example/p",
    stock: undefined,
  });
  recordStock(f.item.shoppingOffers![1], "https://other.example/p", "in-stock");
  finishStockRun(f.s, f.item, "three");
  expect(f.s.notices.filter((n) => n.event === "back-in-stock")).toHaveLength(
    0,
  );
});
it("extracts explicit stock without a price and rejects variant ambiguity", () => {
  const html = (availability: string) =>
    `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", sku: "blue", offers: { "@type": "Offer", availability } })}</script>`;
  expect(parseStock(html("OutOfStock"), "https://shop.example/p").stock).toBe(
    "unavailable",
  );
  expect(
    parseStock(html("InStock"), "https://shop.example/p").priceCents,
  ).toBeUndefined();
  expect(parseStock(html("PreOrder"), "https://shop.example/p").stock).toBe(
    "unknown",
  );
  expect(() =>
    parseStock(html("InStock"), "https://shop.example/p?variant=red"),
  ).toThrow();
});
