import assert from "node:assert/strict";
import { stagingFixtures } from "../src/server/staging-fixtures.ts";
import { world as makeWorld } from "../src/server/domain.ts";
import { chromium, expect } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
const { state, actors } = stagingFixtures();
const world = makeWorld(state, actors[0]);
world.giftPreferences = [];
const gift = {
  ...world.items.find((i) => i.canShop && i.available > 0 && !i.monetary),
  title: "Demo engraved wood gift box with a long personalized inscription",
  url: "https://shop.example/gift",
  priceCents: 8900,
};
assert.ok(gift.id);
gift.shoppingOffers = [
  {
    id: "shop",
    url: gift.url,
    label: "Demo shop",
    priceCents: 8900,
    stock: {
      status: "unavailable",
      url: gift.url,
      checkedAt: new Date().toISOString(),
    },
  },
];
world.items = [gift];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
});
try {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("https://ui.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/api/v1/world") return route.fulfill({ json: world });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ json: [] });
    const file =
      u.pathname.startsWith("/assets/") || u.pathname.startsWith("/brand/")
        ? `dist/client${u.pathname}`
        : "dist/client/index.html";
    await route.fulfill({
      contentType: file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : file.endsWith(".svg")
            ? "image/svg+xml"
            : "text/html",
      body: await readFile(file),
    });
  });
  await mkdir(".local/availability", { recursive: true });
  for (const layout of ["compact", "large-photos"])
    for (const width of [320, 768, 1440])
      for (const theme of ["light", "dark"]) {
        world.giftCardLayout = layout;
        world.giftCardLayoutMobile = layout;
        const page = await ctx.newPage();
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(`https://ui.test/gift/${gift.id}`);
        await page.evaluate(
          (t) => (document.documentElement.dataset.theme = t),
          theme,
        );
        await expect(
          page.getByText("Out of stock at linked shops", { exact: true }),
        ).toBeVisible();
        const reserve = page.getByRole("button", {
          name: "Reserve gift",
          exact: true,
        });
        await expect(reserve).toBeDisabled();
        await page.getByRole("checkbox", { name: "Reserve anyway" }).check();
        await expect(reserve).toBeEnabled();
        const warningBox = await page
          .locator(".stock-confirmation")
          .boundingBox();
        const reserveBox = await reserve.boundingBox();
        assert.ok(warningBox && reserveBox);
        assert.ok(
          reserveBox.y - (warningBox.y + warningBox.height) >= 16,
          "Reserve gift must have at least 16px separation from the stock warning",
        );
        await expect(
          page.getByRole("combobox", {
            name: "Back-in-stock alerts",
            exact: true,
          }),
        ).toBeVisible();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
        await page.screenshot({
          path: `.local/availability/detail-${layout}-${width}-${theme}.png`,
          fullPage: true,
        });
        await page.goto("https://ui.test/");
        await page.evaluate(
          (t) => (document.documentElement.dataset.theme = t),
          theme,
        );
        await expect(
          page.getByText("Out of stock at linked shops", { exact: true }),
        ).toBeVisible();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
        await page.screenshot({
          path: `.local/availability/grid-${layout}-${width}-${theme}.png`,
          fullPage: true,
        });
        await page.close();
      }
  console.log(
    "Availability detail, confirmation, and grids pass at 320/768/1440 in light/dark.",
  );
} finally {
  await browser.close();
}
