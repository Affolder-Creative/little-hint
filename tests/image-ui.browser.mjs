import assert from "node:assert/strict";
import { stagingFixtures } from "../src/server/staging-fixtures.ts";
import { world as makeWorld } from "../src/server/domain.ts";
import { chromium, expect } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import sharp from "sharp";
const { state, actors } = stagingFixtures();
const world = makeWorld(state, actors[0]);
world.me.admin = true;
world.imageDelivery = { cacheEnabled: true, prefetchEnabled: true };
world.items = [0, 1, 2].map((n) => ({ ...world.items[0], id: `photo-${n}` }));
world.items.slice(0, 3).forEach((i, n) => {
  i.image = `/api/v1/media/test-${n}`;
  i.title = `Photo test ${n}`;
});
world.giftPreferences = [];
const image = await sharp({
  create: { width: 480, height: 320, channels: 3, background: "#aa4d37" },
})
  .webp()
  .toBuffer();
const browser = await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: "block" });
let corruptAvif = false;
let corruptWebp = false;
let webpRetries = 0;
let cards = 0,
  full = 0;
let paged = false;
let denyPhotos = false;
let releaseCard;
const holdCard = new Promise((resolve) => {
  releaseCard = resolve;
});
const keys = [
  "AUTO_IMPORT_PRODUCT_PHOTOS",
  "FAMILY_GROUP_CREATION",
  "PRODUCT_IMAGE_CACHE_ENABLED",
  "PRODUCT_IMAGE_PREFETCH_ENABLED",
];
async function respond(route) {
  const u = new URL(route.request().url());
  if (u.pathname === "/api/v1/media/access") {
    const denied = ["test-0", "test-1"];
    return route.fulfill({
      json: u.searchParams
        .get("ids")
        .split(",")
        .filter((id) => !denyPhotos || !denied.includes(id)),
    });
  }
  if (u.pathname.startsWith("/api/v1/media/")) {
    if (paged && u.pathname.endsWith("/test-1")) await holdCard;
    if (denyPhotos && /\/test-[01]$/.test(u.pathname))
      return route.fulfill({ status: 404 });
    if (u.searchParams.get("format") === "webp") {
      webpRetries++;
      if (corruptWebp)
        return route.fulfill({
          contentType: "image/webp",
          body: Buffer.from("broken WebP"),
        });
    } else if (corruptAvif)
      return route.fulfill({
        contentType: "image/avif",
        body: Buffer.from("broken AVIF"),
      });
    if (u.search) cards++;
    else full++;
    return route.fulfill({ contentType: "image/webp", body: image });
  }
  if (u.pathname === "/api/v1/world")
    return route.fulfill({
      json: paged ? { ...world, paged, items: [] } : world,
    });
  if (paged && u.pathname === "/api/v1/items") {
    const rows =
      u.searchParams.get("publicationState") === "draft" ? [] : world.items;
    return route.fulfill({
      json: {
        rows,
        total: rows.length,
        page: 1,
        pageSize: 24,
        tags: [],
        people: [],
        showAvailability: false,
        canManage: false,
        collectionTotal: rows.length,
      },
    });
  }
  if (u.pathname === "/api/v1/admin/settings")
    return route.fulfill({
      json: keys.map((key) => ({
        key,
        value: key === "FAMILY_GROUP_CREATION" ? "everyone" : "true",
        source: "default",
        default: "true",
      })),
    });
  if (["/api/v1/admin/groups", "/api/v1/admin/profiles"].includes(u.pathname))
    return route.fulfill({ json: { rows: [], total: 0 } });
  if (u.pathname === "/api/v1/admin/jobs")
    return route.fulfill({ json: { imports: [], notifications: [] } });
  if (u.pathname === "/api/v1/push")
    return route.fulfill({ json: { devices: [], available: false } });
  if (u.pathname.startsWith("/api/")) return route.fulfill({ json: [] });
  const file =
    u.pathname.startsWith("/assets/") || u.pathname.startsWith("/brand/")
      ? `dist/client${u.pathname}`
      : "dist/client/index.html";
  const type = file.endsWith(".js")
    ? "text/javascript"
    : file.endsWith(".css")
      ? "text/css"
      : file.endsWith(".svg")
        ? "image/svg+xml"
        : "text/html";
  return route.fulfill({ contentType: type, body: await readFile(file) });
}
await ctx.route("https://ui.test/**", respond);
await mkdir(".local/image-review", { recursive: true });
const page = await ctx.newPage();

page.on("pageerror", (e) => console.error("UI ERROR", e.message));
try {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(`https://ui.test/lists/${world.items[0].listId}`);
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".gift-card img")].length === 3 &&
      [...document.querySelectorAll(".gift-card img")].every(
        (i) => i.naturalWidth > 0,
      ),
  );
  await page.waitForTimeout(1200);
  assert.equal(cards, 3, "visible thumbnails load");
  assert.equal(full, 2, "automatic batch downloads exactly two detail photos");
  await page.getByRole("link", { name: "Photo test 0", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector(".gift-detail img")?.naturalWidth > 0,
  );
  assert.equal(
    full,
    2,
    "opening a prefetched item reuses its downloaded image",
  );
  for (const [name, width, height] of [
    ["desktop", 1280, 900],
    ["mobile", 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("https://ui.test/settings?section=admin");
    await page
      .getByLabel("Cache product photos on devices", { exact: true })
      .waitFor();
    await page.screenshot({
      path: `.local/image-review/admin-${name}.png`,
      fullPage: true,
    });
    await page.goto(`https://ui.test/gift/${world.items[0].id}`);
    await page.waitForFunction(
      () => document.querySelector(".gift-photo img")?.naturalWidth > 0,
    );
    await page.screenshot({
      path: `.local/image-review/gift-${name}.png`,
      fullPage: true,
    });
  }
  for (const cacheEnabled of [true, false]) {
    world.imageDelivery = { cacheEnabled, prefetchEnabled: false };
    world.items[0].image = `/api/v1/media/broken-${cacheEnabled}`;
    corruptAvif = true;
    webpRetries = 0;
    await page.goto(`https://ui.test/gift/${world.items[0].id}`);
    await page.waitForFunction(
      () => document.querySelector(".gift-photo img")?.naturalWidth > 0,
    );
    assert.equal(
      webpRetries,
      1,
      `decode failure retries WebP once, cache=${cacheEnabled}`,
    );
    assert.match(
      await page.locator(".gift-photo img").first().getAttribute("src"),
      /format=webp/,
    );
  }
  world.imageDelivery = { cacheEnabled: true, prefetchEnabled: false };
  world.items[0].image = "/api/v1/media/cached-thumbnail";
  corruptAvif = false;
  await page.goto(`https://ui.test/lists/${world.items[0].listId}`);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".gift-card img").length === 3 &&
      [...document.querySelectorAll(".gift-card img")].every(
        (img) => img.naturalWidth > 0,
      ),
  );
  corruptAvif = true;
  webpRetries = 0;
  await page.getByRole("link", { name: "Photo test 0", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('.gift-photo img[src$="format=webp"]')
        ?.naturalWidth > 0,
  );
  assert.equal(
    webpRetries,
    1,
    "full AVIF failure retries WebP despite a cached thumbnail",
  );
  await page.evaluate(() =>
    window.dispatchEvent(new Event("product-images-cleared")),
  );
  assert.equal(
    await page.locator(".gift-photo img").first().getAttribute("src"),
    null,
    "clearing images removes a rendered fallback too",
  );
  world.imageDelivery = { cacheEnabled: false, prefetchEnabled: false };
  corruptWebp = true;
  webpRetries = 0;
  world.items[0].image = "/api/v1/media/both-broken";
  await page.goto(`https://ui.test/gift/${world.items[0].id}`);
  await page.locator(".gift-photo.without-photo").first().waitFor();
  assert.equal(webpRetries, 1, "both formats failing ends at the placeholder");
  await page.close();

  paged = true;
  corruptAvif = corruptWebp = false;
  world.items[0].image = "/api/v1/media/test-0";
  world.imageDelivery = { cacheEnabled: true, prefetchEnabled: false };
  const accessContext = await browser.newContext({ serviceWorkers: "block" });
  await accessContext.route("https://ui.test/**", respond);
  const accessPage = await accessContext.newPage();
  accessPage.setDefaultTimeout(10000);
  await accessPage.setViewportSize({ width: 1280, height: 1000 });
  await accessPage.clock.install();
  await accessPage.goto(`https://ui.test/lists/${world.items[0].listId}`);
  await accessPage.waitForFunction(() =>
    ["test-0", "test-2"].every(
      (id) =>
        document.querySelector(`img[data-product-image$="/${id}"]`)
          ?.naturalWidth > 0,
    ),
  );
  const denied = accessPage.locator('img[data-product-image$="/test-0"]');
  const pending = accessPage.locator('img[data-product-image$="/test-1"]');
  const retained = accessPage.locator('img[data-product-image$="/test-2"]');
  const oldSrc = await denied.getAttribute("src");
  const retainedSrc = await retained.getAttribute("src");
  assert.match(oldSrc, /^blob:/);
  await accessPage.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    window.originalPhotoDecode = decode;
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.src.startsWith("blob:"))
        await new Promise((resolve) => {
          window.finishPhotoDecode = resolve;
        });
    };
  });
  releaseCard();
  await accessPage.waitForFunction(() => !!window.finishPhotoDecode);
  denyPhotos = true;
  const deniedRefresh = accessPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/media/access",
  );
  await accessPage.clock.fastForward(21000);
  await deniedRefresh;
  await expect.poll(() => denied.getAttribute("src")).toBeNull();
  assert.equal(
    await accessPage.evaluate(
      (src) =>
        fetch(src).then(
          () => true,
          () => false,
        ),
      oldSrc,
    ),
    false,
    "the displayed Blob URL itself is revoked",
  );
  await accessPage.evaluate(async () => {
    window.finishPhotoDecode();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  assert.equal(
    await pending.getAttribute("src"),
    null,
    "a late decode stays hidden",
  );
  assert.equal(
    await retained.getAttribute("src"),
    retainedSrc,
    "an allowed photo stays visible",
  );
  await accessPage.evaluate(() => {
    HTMLImageElement.prototype.decode = window.originalPhotoDecode;
  });
  denyPhotos = false;
  const restoredRefresh = accessPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/media/access",
  );
  await accessPage.clock.fastForward(21000);
  await restoredRefresh;
  await expect.poll(() => denied.getAttribute("src")).toMatch(/^blob:/);
  await accessContext.close();

  // Authorization must clear mounted direct images when caching is disabled.
  world.imageDelivery = { cacheEnabled: false, prefetchEnabled: false };
  const directContext = await browser.newContext({ serviceWorkers: "block" });
  await directContext.route("https://ui.test/**", respond);
  const directPage = await directContext.newPage();
  world.browserSessionId = "replacement-session";
  await directPage.clock.install();
  await directPage.goto(`https://ui.test/lists/${world.items[0].listId}`);
  const directPhoto = directPage.locator('img[data-product-image$="/test-0"]');
  await directPage.waitForFunction(
    () =>
      document.querySelector('img[data-product-image$="/test-0"]')
        ?.naturalWidth > 0,
  );
  denyPhotos = true;
  const directDenied = directPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/media/access",
  );
  await directPage.clock.fastForward(21000);
  await directDenied;
  await expect.poll(() => directPhoto.getAttribute("src")).toBeNull();
  denyPhotos = false;
  const directRestored = directPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/media/access",
  );
  await directPage.clock.fastForward(21000);
  await directRestored;
  await expect
    .poll(() => directPhoto.getAttribute("src"))
    .toBe("/api/v1/media/test-0?size=card");
  // A different tab signs out while this page cannot refresh its world.
  const sender = await directContext.newPage();
  await sender.goto("https://ui.test/");
  await directContext.setOffline(true);
  await sender.evaluate(() => {
    const channel = new BroadcastChannel("little-hint:image-clear");
    channel.postMessage({ sessionId: "revoked-old-session" });
    channel.close();
  });
  await directPage.waitForTimeout(150);
  assert.equal(
    await directPhoto.getAttribute("src"),
    "/api/v1/media/test-0?size=card",
    "old-session cache deletion preserves a replacement session direct image offline",
  );
  await sender.evaluate(() => {
    const channel = new BroadcastChannel("little-hint:image-clear");
    channel.postMessage({ sessionId: "replacement-session" });
    channel.close();
  });
  await expect.poll(() => directPhoto.getAttribute("src")).toBeNull();
  await directContext.close();
} finally {
  await browser.close();
}
console.log(
  "Desktop/mobile images, AVIF fallback, cache clearing, access revocation and final placeholder passed.",
);
