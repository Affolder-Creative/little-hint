import sharp from "sharp";
// Isolated browser tests: no database, accounts, retailer requests, or app server.
import { chromium, webkit } from "@playwright/test";
import { build } from "vite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
await build({
  configFile: false,
  logLevel: "error",
  build: {
    outDir: ".local/image-browser",
    lib: {
      entry: "src/client/image-store.ts",
      formats: ["es"],
      fileName: () => "store.js",
    },
    minify: false,
  },
});
const photo = await sharp({
  create: { width: 4, height: 4, channels: 3, background: "red" },
})
  .webp()
  .toBuffer();
const avif = await sharp(photo).avif().toBuffer();
const source = await readFile(".local/image-browser/store.js", "utf8");
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext();
    let requests = 0;
    let access = true;
    const accepted = [];
    await context.route("http://localhost:8923/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/media/access")
        return route.fulfill({ json: access ? ["photo"] : [] });
      if (path === "/store.js")
        return route.fulfill({ contentType: "text/javascript", body: source });
      if (path.startsWith("/api/")) {
        requests++;
        const accept = route.request().headers().accept || "";
        accepted.push(accept);
        return route.fulfill({
          contentType: accept.includes("image/avif")
            ? "image/avif"
            : "image/webp",
          body: accept.includes("image/avif") ? avif : photo,
        });
      }
      return route.fulfill({
        contentType: "text/html",
        body: "<html><body>Image cache test</body></html>",
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    async function boot(
      target = page,
      owner = "alice",
      enabled = true,
      paged = false,
      sessionId,
      delayDatabase = false,
    ) {
      await target.goto("http://localhost:8923/");
      await target.evaluate(
        async ({ owner, enabled, paged, sessionId, delayDatabase }) => {
          if (delayDatabase) {
            const open = indexedDB.open.bind(indexedDB);
            indexedDB.open = (...args) => {
              const request = open(...args);
              return new Proxy(request, {
                get: (target, key) => Reflect.get(target, key, target),
                set(target, key, value) {
                  if (key === "onsuccess") {
                    target.onsuccess = (event) => {
                      window.releaseImageDatabase = () => value.call(target, event);
                    };
                  } else Reflect.set(target, key, value, target);
                  return true;
                },
              });
            };
          }
          window.store = await import("/store.js");
          window.fixture = {
            me: { id: owner },
            browserSessionId: sessionId,
            paged,
            items: paged ? [] : [{ image: "/api/v1/media/photo" }],
            imageDelivery: { cacheEnabled: enabled, prefetchEnabled: enabled },
          };
          window.store.configureProductImages(window.fixture);
        },
        { owner, enabled, paged, sessionId, delayDatabase },
      );
    }
    await boot();
    await page.evaluate(() =>
      Promise.all([
        store.loadProductImage("/api/v1/media/photo"),
        store.loadProductImage("/api/v1/media/photo"),
      ]),
    );
    assert.equal(requests, 1, "concurrent loads deduplicate");
    assert.equal(
      accepted[0],
      "image/avif,image/webp",
      "supported browsers advertise AVIF from fetch",
    );
    await page.evaluate(async () => {
      const blob = await store.loadProductImage("/api/v1/media/photo");
      if (blob.type !== "image/avif") throw Error("Expected cached AVIF");
      const url = URL.createObjectURL(blob);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
    });
    await page.waitForFunction(async () => {
      const database = await new Promise((resolve) => {
        const r = indexedDB.open("little-hint-product-images-v1");
        r.onsuccess = () => resolve(r.result);
      });
      const count = await new Promise((resolve) => {
        const r = database.transaction("images").objectStore("images").count();
        r.onsuccess = () => resolve(r.result);
      });
      database.close();
      return count === 1;
    });
    await page.evaluate(() => store.flushImageWrites());
    await boot();
    await page.evaluate(() => store.loadProductImage("/api/v1/media/photo"));
    assert.equal(
      requests,
      1,
      "reload reads persisted image without downloading",
    );
    await page.evaluate(() => {
      store.configureProductImages({ ...fixture, items: [] });
    });
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "revoked images are inaccessible",
    );
    await boot(page, "bob");
    await page.evaluate(() => store.loadProductImage("/api/v1/media/photo"));
    assert.equal(
      requests,
      2,
      "another account cannot reuse the prior account cache",
    );
    const other = await context.newPage();
    await boot(other, "bob");
    await page.evaluate(() => store.clearProductImages());
    await other.waitForFunction(
      () =>
        !store.cachedProductImage("/api/v1/media/photo") &&
        !store.canPrefetchImages(),
      undefined,
      { polling: 50, timeout: 10000 },
    );
    await boot(page, "bob", false);
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "disabled cache rejects managed reads",
    );
    await boot(page, "carol", true, true);
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "paged shell alone grants no images",
    );
    await page.evaluate(() => {
      store.grantProductImages(
        "carol",
        { rows: [{ image: "/api/v1/media/photo" }] },
        store.captureImageGrant(),
      );
      return store.loadProductImage("/api/v1/media/photo");
    });
    await page.evaluate(() => store.flushImageWrites());
    const beforeReload = requests;
    await boot(page, "carol", true, true);
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "persisted bytes need a fresh response grant",
    );
    await page.evaluate(() => {
      store.grantProductImages(
        "carol",
        { image: "/api/v1/media/photo" },
        store.captureImageGrant(),
      );
      return store.loadProductImage("/api/v1/media/photo");
    });
    assert.equal(requests, beforeReload, "fresh grant reuses persisted bytes");
    await page.evaluate(async () => {
      await store.loadProductImage("/api/v1/media/photo?size=card");
      await store.flushImageWrites();
      window.olderGrant = store.captureImageGrant();
    });
    access = false;
    await page.evaluate(() => store.configureProductImages(fixture));
    await page.waitForFunction(
      () => !store.cachedProductImage("/api/v1/media/photo"),
    );
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "access validation revokes old page grants",
    );
    await page.evaluate(async () => {
      store.grantProductImages(
        "carol",
        { image: "/api/v1/media/photo" },
        olderGrant,
      );
      await store.flushImageWrites();
    });
    assert.equal(
      await page.evaluate(() =>
        store.loadProductImage("/api/v1/media/photo?size=card").then(
          () => false,
          () => true,
        ),
      ),
      true,
      "a grant captured before denial cannot restore either rendition",
    );
    // A stale nonpaged snapshot cannot override a media-access denial.
    await page.evaluate(async () => {
      store.configureProductImages({
        ...fixture,
        paged: false,
        items: [{ image: "/api/v1/media/photo" }],
      });
      if (store.cachedProductImage("/api/v1/media/photo"))
        throw new Error("stale world restored a denied image");
    });
    const beforeRestore = requests;
    access = true;
    await page.evaluate(async () => {
      store.grantProductImages(
        "carol",
        { image: "/api/v1/media/photo" },
        store.captureImageGrant(),
      );
      await store.loadProductImage("/api/v1/media/photo");
      await store.loadProductImage("/api/v1/media/photo?size=card");
      await store.flushImageWrites();
    });
    assert.equal(
      requests,
      beforeRestore + 2,
      "a fresh grant restores access and downloads both purged variants",
    );
    // A delayed denial must not undo a newer authorized collection response.
    await page.evaluate(async () => {
      const originalFetch = window.fetch;
      let release;
      let started;
      const ready = new Promise((resolve) => {
        started = resolve;
      });
      window.fetch = async (input, init) => {
        if (String(input).includes("/api/v1/media/access")) {
          started();
          return new Promise((resolve) => {
            release = () =>
              resolve(
                new Response("[]", {
                  headers: { "content-type": "application/json" },
                }),
              );
          });
        }
        return originalFetch(input, init);
      };
      store.configureProductImages(fixture);
      await ready;
      store.grantProductImages(
        "carol",
        { image: "/api/v1/media/photo" },
        store.captureImageGrant(),
      );
      release();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await store.flushImageWrites();
      if (!store.cachedProductImage("/api/v1/media/photo"))
        throw new Error("stale denial replaced a fresh grant");
      window.fetch = originalFetch;
    });
    // An older collection response cannot supersede a newer pending denial.
    await page.evaluate(async () => {
      const originalFetch = window.fetch;
      const stale = store.captureImageGrant();
      let release;
      let started;
      const ready = new Promise((resolve) => {
        started = resolve;
      });
      window.fetch = async (input, init) => {
        if (String(input).includes("/api/v1/media/access")) {
          started();
          return new Promise((resolve) => {
            release = () =>
              resolve(
                new Response("[]", {
                  headers: { "content-type": "application/json" },
                }),
              );
          });
        }
        return originalFetch(input, init);
      };
      store.configureProductImages(fixture);
      await ready;
      store.grantProductImages(
        "carol",
        { image: "/api/v1/media/photo" },
        stale,
      );
      store.configureProductImages({
        ...fixture,
        paged: false,
        items: [{ image: "/api/v1/media/photo" }],
      });
      release();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await store.flushImageWrites();
      if (store.cachedProductImage("/api/v1/media/photo"))
        throw new Error("older collection cancelled a newer denial");
      window.fetch = originalFetch;
    });
    // A fresh page can retain authorized photos tagged by an expired session.
    await boot(page, "returning-owner");
    await page.evaluate(async () => {
      Date.now = () => 1800000000000;
      store.configureProductImages({ ...fixture, browserSessionId: "expired" });
      await store.loadProductImage("/api/v1/media/photo");
      await store.flushImageWrites();
    });
    await boot(page, "returning-owner");
    await page.evaluate(async () => {
      Date.now = () => 1800000000000;
      store.configureProductImages({ ...fixture, browserSessionId: "current" });
      const captured = await store.captureProductImages();
      if (!captured.some((row) => row.sessionId === "expired"))
        throw new Error("fixture did not retain the expired-session photo");
      await store.clearProductImages(false, "current", captured);
      if ((await store.captureProductImages()).length)
        throw new Error("sign-out kept an unchanged photo from an earlier session");
    });
    // Delay the snapshot's database open until another tab writes a new session's photo.
    const replacementTab = await context.newPage();
    await boot(replacementTab, "snapshot-owner", true, false, "replacement-session");
    await replacementTab.evaluate(() => store.flushImageWrites());
    await boot(page, "snapshot-owner", true, false, "old-session", true);
    await page.evaluate(() => {
      window.pendingSnapshot = store.captureProductImages();
    });
    await page.waitForFunction(() => typeof window.releaseImageDatabase === "function");
    await replacementTab.evaluate(() => {
      Date.now = () => 1000; // Clock rollback must not affect snapshot ordering.
      window.replacementWrite = (async () => {
        await store.loadProductImage("/api/v1/media/photo");
        await store.flushImageWrites();
      })();
    });
    await page.evaluate(async () => {
      window.releaseImageDatabase();
      const captured = await window.pendingSnapshot;
      if (captured.some((row) => row.sessionId === "replacement-session"))
        throw new Error("delayed snapshot included a later-session write");
      window.capturedBeforeReplacement = captured;
    });
    await replacementTab.evaluate(() => window.replacementWrite);
    await page.evaluate(() => store.clearProductImages(false, "old-session", window.capturedBeforeReplacement));
    await replacementTab.evaluate(async () => {
      if (!(await store.captureProductImages()).some((row) => row.sessionId === "replacement-session"))
        throw new Error("delayed snapshot cleanup deleted the replacement photo");
    });
    await replacementTab.close();
    // Old-session cleanup must preserve a replacement session's persisted photo.
    await boot(page, "replacement-owner");
    await page.evaluate(async () => {
      store.configureProductImages({
        ...fixture,
        browserSessionId: "replacement-session",
      });
      await store.loadProductImage("/api/v1/media/photo");
      await store.flushImageWrites();
      const captured = [{ ...(await store.captureProductImages())[0], sessionId: "old-session" }];
      await store.clearProductImages(false, "old-session", captured);
      const request = indexedDB.open("little-hint-product-images-v1", 1);
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction("usage", "readonly");
        const read = tx.objectStore("usage").getAll();
        tx.oncomplete = () => resolve(read.result);
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      if (!rows.some((row) => row.sessionId === "replacement-session"))
        throw new Error("old cleanup deleted replacement photo");
      if (!store.cachedProductImage("/api/v1/media/photo"))
        throw new Error("old cleanup cleared replacement memory");
      await store.clearProductImages(false, "replacement-session");
      if (store.cachedProductImage("/api/v1/media/photo"))
        throw new Error("current cleanup kept revoked memory");
    });
    console.log(
      `${name}: persistence, deduplication, revocation, account isolation, cross-tab cleanup, disabled policy passed`,
    );
  } finally {
    await browser.close();
  }
}
