import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { emptyState } from "../src/shared/model";
const mocks = vi.hoisted(() => ({
  enabled: false,
  state: {} as ReturnType<typeof emptyState>,
  request: vi.fn(),
  cfg: {} as Record<string, string>,
  cache: new Map<string, { data: unknown; expires: Date; checked: Date }>(),
}));
vi.mock("undici", () => ({ Agent: class {}, fetch: mocks.request }));
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]),
}));
vi.mock("../src/server/settings", () => ({
  automaticallyImportProductPhotos: vi.fn(async () => mocks.enabled),
  config: vi.fn(async () => mocks.cfg),
  spend: vi.fn(),
}));
vi.mock("../src/server/db", () => {
  const query = vi.fn(async (sql: string, params: any[] = []) => {
    if (sql.startsWith("SELECT data FROM product_import_cache")) {
      const row = mocks.cache.get(params[0]);
      return {
        rows:
          row && row.expires.getTime() > Date.now()
            ? [{ data: structuredClone(row.data) }]
            : [],
      };
    }
    if (sql.startsWith("INSERT INTO product_import_cache")) {
      const prior = mocks.cache.get(params[0]);
      if (!prior || prior.checked <= params[2])
        mocks.cache.set(params[0], {
          data: JSON.parse(params[1]),
          checked: params[2],
          expires: params[3],
        });
    }
    return { rows: [] };
  });
  return {
    pool: { query },
    smsAndImportLockPool: { connect: async () => ({ query, release() {} }) },
    transact: vi.fn(async (fn) => fn(mocks.state)),
  };
});
import { importProduct, saveImage } from "../src/server/imports";
import { importCacheKey } from "../src/server/import-cache";
import { spend } from "../src/server/settings";
import { ImportPending } from "../src/server/brightdata";
let dir: string;
let png: Buffer;
const page =
  '<script type="application/ld+json">{"@type":"Product","name":"Coffee mug","description":"A mug","image":"https://example.com/photo.png","offers":{"price":"25","priceCurrency":"USD"}}</script>';
beforeEach(async () => {
  vi.mocked(spend).mockReset();
  mocks.enabled = false;
  mocks.cfg = {};
  mocks.cache.clear();
  vi.stubEnv("PRODUCT_IMPORT_CACHE_ENABLED", "true");
  mocks.state = emptyState();
  mocks.request.mockReset();
  dir = await mkdtemp(path.join(os.tmpdir(), "little-hint-photos-"));
  vi.stubEnv("UPLOAD_DIR", dir);
  png = await sharp({
    create: { width: 1600, height: 800, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  mocks.request.mockImplementation(
    async (url: string) =>
      new Response(url.endsWith("photo.png") ? new Uint8Array(png) : page, {
        headers: {
          "content-type": url.endsWith("photo.png") ? "image/png" : "text/html",
        },
      }),
  );
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});
describe("photo import policy", () => {
  it("imports details with no image request, file, or media row when OFF", async () => {
    const result = await importProduct("https://example.com/product", "owner");
    expect(result).toMatchObject({ title: "Coffee mug", priceCents: 2500 });
    expect(result).not.toHaveProperty("image");
    expect(result).not.toHaveProperty("remoteImage");
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.state.media).toHaveLength(0);
    expect(await readdir(dir)).toEqual([]);
  });
  it("reads the latest policy on each attempt and preserves compressed images", async () => {
    mocks.enabled = true;
    const result = await importProduct("https://example.com/product", "owner");
    expect(result.image).toMatch(/^\/api\/v1\/media\//);
    expect(mocks.request).toHaveBeenCalledTimes(2);
    expect(mocks.state.media).toHaveLength(1);
    const filename = path.join(dir, mocks.state.media[0].file);
    const before = await readFile(filename);
    expect(await sharp(before).metadata()).toMatchObject({
      format: "webp",
      width: 1200,
      height: 600,
    });
    mocks.enabled = false;
    expect(
      await importProduct("https://example.com/product", "owner"),
    ).not.toHaveProperty("image");
    expect(mocks.request).toHaveBeenCalledTimes(3);
    expect(await readFile(filename)).toEqual(before);
    expect(mocks.state.media).toHaveLength(1);
  });
  it("keeps the starting policy for an in-flight attempt", async () => {
    mocks.enabled = true;
    mocks.request.mockImplementationOnce(async () => {
      mocks.enabled = false;
      return new Response(page);
    });
    expect(
      await importProduct("https://example.com/product", "owner"),
    ).toHaveProperty("image");
  });
  it("still permits manual image storage when automatic imports are OFF", async () => {
    expect(await saveImage(png, "owner")).toMatch(/^\/api\/v1\/media\//);
    expect(mocks.state.media).toHaveLength(1);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});

describe("Etsy import photos and cache", () => {
  const url =
    "https://www.etsy.com/listing/1154909286/custom-handwriting-necklace-actual-your";
  const setup = () => {
    mocks.cfg = {
      SCRAPING_PROVIDER: "brightdata",
      BRIGHTDATA_API_KEY: "synthetic-key",
      BRIGHTDATA_UNLOCKER_ZONE: "shops",
    };
    mocks.state.imports.push({
      id: "etsy-job",
      userId: "owner",
      url,
      status: "pending",
      createdAt: new Date().toISOString(),
      revision: 1,
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ snapshot_id: "etsy" }))
      .mockResolvedValueOnce(Response.json({ status: "ready" }))
      .mockResolvedValueOnce(
        Response.json([
          {
            product_id: "1154909286",
            url,
            title: "Custom Handwriting Necklace",
            description: "An engraved pendant",
            currency: "USD",
            final_price: 39.9,
            listing_has_variations: true,
            images: ["https://example.com/photo.png"],
          },
        ]),
      );
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };

  it("bypasses old generic metadata, saves the photo, and reuses the new metadata", async () => {
    mocks.enabled = true;
    const fetcher = setup();
    const oldKey = importCacheKey("metadata-v8", [
      false,
      undefined,
      url,
      "brightdata",
      mocks.cfg.BRIGHTDATA_API_KEY,
      "shops",
      true,
    ]);
    const now = new Date();
    mocks.cache.set(oldKey, {
      checked: now,
      expires: new Date(now.getTime() + 3600000),
      data: {
        title: "Stale generic result",
        sourceTitle: "Stale generic result",
        source: "www.etsy.com",
        importedAt: now.toISOString(),
        shareable: true,
      },
    });
    await expect(
      importProduct(url, "owner", false, "etsy-job"),
    ).rejects.toBeInstanceOf(ImportPending);
    const result = await importProduct(url, "owner", false, "etsy-job");
    expect(result).toMatchObject({
      title: "Custom Handwriting Necklace",
      priceCents: null,
    });
    expect(result.image).toMatch(/^\/api\/v1\/media\//);
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
      "https://example.com/photo.png",
      expect.anything(),
    );
    expect(mocks.state.media).toHaveLength(1);
    expect(await importProduct(url, "owner", false, "etsy-job")).toMatchObject({
      title: result.title,
      priceCents: null,
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(spend).toHaveBeenCalledExactlyOnceWith("brightdata");
  });

  it.each(["disabled", "download failed"])(
    "keeps Etsy details when photos are %s",
    async (mode) => {
      mocks.enabled = mode !== "disabled";
      setup();
      mocks.request.mockRejectedValue(new Error("Photo unavailable"));
      await expect(
        importProduct(url, "owner", false, "etsy-job"),
      ).rejects.toBeInstanceOf(ImportPending);
      const result = await importProduct(url, "owner", false, "etsy-job");
      expect(result).toMatchObject({
        title: "Custom Handwriting Necklace",
        description: "An engraved pendant",
        priceCents: null,
      });
      expect(result.image).toBeUndefined();
      expect(mocks.state.media).toHaveLength(0);
      expect(mocks.request).toHaveBeenCalledTimes(mode === "disabled" ? 0 : 1);
    },
  );
});

describe("AI product copy", () => {
  const cleaned = {
    title: "Acme ceramic mug, blue, 12 oz, 2-pack",
    description: "Two blue 12 oz ceramic mugs from Acme.",
    tags: ["Coffee", "Kitchen", "Mugs"],
  };
  const aiResponse = (value: unknown) =>
    Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(value) }] },
      ],
    });
  const enable = () => {
    mocks.cfg = {
      AI_ENABLED: "true",
      OPENAI_API_KEY: "synthetic-key",
      OPENAI_MODEL: "test-model",
    };
  };

  it("cleans titles and descriptions from complete source text, caches them, and keeps retailer facts", async () => {
    enable();
    mocks.enabled = true;
    const sourceTitle =
      "Acme ceramic mug " +
      "BEST SELLER online shop ".repeat(10) +
      "Blue, 12 oz, 2-pack";
    const productPage = page
      .replace("Coffee mug", sourceTitle)
      .replace('"A mug"', '"Two ceramic mugs, blue, 12 oz each."');
    mocks.request.mockImplementation(
      async (url: string) =>
        new Response(
          url.endsWith("photo.png") ? new Uint8Array(png) : productPage,
          {
            headers: {
              "content-type": url.endsWith("photo.png")
                ? "image/png"
                : "text/html",
            },
          },
        ),
    );
    const ai = vi.fn(async () => aiResponse(cleaned));
    vi.stubGlobal("fetch", ai);
    const first = await importProduct("https://example.com/product", "alice");
    const second = await importProduct("https://example.com/product", "bob");
    for (const result of [first, second]) {
      expect(result).toMatchObject({
        ...cleaned,
        priceCents: 2500,
        currency: "USD",
        url: "https://example.com/product",
        source: "example.com",
      });
      expect(result.image).toMatch(/^\/api\/v1\/media\//);
      expect(result).not.toHaveProperty("sourceTitle");
      expect(result).not.toHaveProperty("remoteImage");
    }
    expect(first.image).not.toBe(second.image);
    expect(ai).toHaveBeenCalledTimes(1);
    const request = JSON.parse(
      (ai.mock.calls as unknown as [string, RequestInit][])[0][1]
        .body as string,
    );
    expect(JSON.parse(request.input)).toEqual({
      title: sourceTitle,
      description: "Two ceramic mugs, blue, 12 oz each.",
    });
    expect(request.store).toBe(false);
    expect(spend).toHaveBeenCalledExactlyOnceWith("openai");
    await importProduct("https://example.com/product", "alice", true);
    expect(ai).toHaveBeenCalledTimes(2);
    mocks.cfg.AI_ENABLED = "false";
    const withoutAi = await importProduct(
      "https://example.com/product",
      "alice",
    );
    expect(withoutAi.title).not.toBe(cleaned.title);
    expect(ai).toHaveBeenCalledTimes(2);
    mocks.cfg.AI_ENABLED = "true";
    expect(
      (await importProduct("https://example.com/product", "alice")).title,
    ).toBe(cleaned.title);
    expect(ai).toHaveBeenCalledTimes(2);
  });

  it.each([undefined, "", "   ", "X".repeat(161), 123])(
    "discards the entire AI response for an invalid title (%s)",
    async (title) => {
      enable();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => aiResponse({ ...cleaned, title })),
      );
      const result = await importProduct(
        "https://example.com/product",
        "alice",
      );
      expect(result).toMatchObject({
        title: "Coffee mug",
        description: "A mug",
        priceCents: 2500,
      });
      expect(result.tags).not.toEqual(cleaned.tags);
      expect(
        [...mocks.cache.values()].some(
          (row) =>
            (row.data as { description?: string }).description ===
            cleaned.description,
        ),
      ).toBe(false);
    },
  );

  it.each(["disabled", "quota", "provider", "malformed"])(
    "keeps retailer data when AI is %s",
    async (failure) => {
      enable();
      if (failure === "disabled") mocks.cfg.AI_ENABLED = "false";
      if (failure === "quota")
        vi.mocked(spend).mockRejectedValueOnce(
          new Error("Daily limit reached"),
        );
      const ai = vi.fn(async () =>
        failure === "provider"
          ? new Response("Unavailable", { status: 503 })
          : Response.json({
              output: [
                { content: [{ type: "output_text", text: "not JSON" }] },
              ],
            }),
      );
      vi.stubGlobal("fetch", ai);
      const result = await importProduct(
        "https://example.com/product",
        "alice",
      );
      expect(result).toMatchObject({
        title: "Coffee mug",
        description: "A mug",
        priceCents: 2500,
      });
      expect(result.tags!.length).toBeGreaterThanOrEqual(3);
      expect(result).not.toHaveProperty("sourceTitle");
      expect(ai).toHaveBeenCalledTimes(
        ["disabled", "quota"].includes(failure) ? 0 : 1,
      );
    },
  );

  it("ignores old metadata and description-only enrichment cache entries", async () => {
    enable();
    const url = "https://example.com/product";
    const oldMetadata = {
      title: "Old truncated title",
      description: "Old description",
      priceCents: 2500,
      currency: "USD",
      tags: ["Coffee", "Kitchen", "Mugs"],
      source: "example.com",
      importedAt: new Date().toISOString(),
      shareable: true,
    };
    for (const [key, data] of [
      [importCacheKey("metadata", [url, undefined, "", false]), oldMetadata],
      [
        importCacheKey("enrichment", [
          url,
          "Coffee mug",
          "A mug",
          "test-model",
          "synthetic-key",
        ]),
        { description: "Stale summary", tags: cleaned.tags },
      ],
    ] as const)
      mocks.cache.set(key, {
        data,
        checked: new Date(),
        expires: new Date(Date.now() + 60_000),
      });
    const ai = vi.fn(async () => aiResponse(cleaned));
    vi.stubGlobal("fetch", ai);
    expect(await importProduct(url, "alice")).toMatchObject(cleaned);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(ai).toHaveBeenCalledTimes(1);
  });
});

describe("shared product metadata cache", () => {
  it("bypasses old shop-only results without caching, enriching, or downloading rejected metadata", async () => {
    const url = "https://www.discogs.com/shop/item/4212139164";
    mocks.enabled = true;
    mocks.cfg = { AI_ENABLED: "true", OPENAI_API_KEY: "synthetic-key" };
    const oldKey = importCacheKey("metadata-v5", [
      url,
      undefined,
      "",
      undefined,
      true,
    ]);
    mocks.cache.set(oldKey, {
      data: {
        title: "Discogs",
        sourceTitle: "Discogs",
        source: "www.discogs.com",
        importedAt: new Date().toISOString(),
        shareable: true,
        remoteImage: "https://www.discogs.com/logo.png",
      },
      checked: new Date(),
      expires: new Date(Date.now() + 60_000),
    });
    mocks.request.mockImplementation(
      async () =>
        new Response(
          '<title>Discogs</title><meta property="og:image" content="/logo.png">',
        ),
    );
    const external = vi.fn();
    vi.stubGlobal("fetch", external);
    for (const owner of ["alice", "bob"]) {
      await expect(importProduct(url, owner)).rejects.toThrow(
        "You can still add the gift manually.",
      );
    }
    expect(mocks.request.mock.calls.map(([target]) => target)).toEqual([
      url,
      url,
    ]);
    expect([...mocks.cache.keys()]).toEqual([oldKey]);
    expect(external).not.toHaveBeenCalled();
    expect(spend).not.toHaveBeenCalled();
    expect(mocks.state.media).toHaveLength(0);
    expect(await readdir(dir)).toEqual([]);
  });
  it("reuses metadata across accounts without sharing media ownership", async () => {
    mocks.enabled = true;
    const first = await importProduct("https://example.com/product", "alice");
    const second = await importProduct("https://example.com/product", "bob");
    expect(first.importedAt).toBe(second.importedAt);
    expect(first.image).not.toBe(second.image);
    expect(mocks.state.media.map((m) => m.userId)).toEqual(["alice", "bob"]);
    expect(
      mocks.request.mock.calls.filter(([url]) => url.endsWith("/product")),
    ).toHaveLength(1);
    const stored = JSON.stringify([...mocks.cache.values()]);
    expect(stored).not.toContain("alice");
    expect(stored).not.toContain("bob");
    expect(stored).not.toContain("/api/v1/media/");
  });
  it("coalesces concurrent metadata work but creates separate media", async () => {
    mocks.enabled = true;
    const results = await Promise.all([
      importProduct("https://example.com/product", "alice"),
      importProduct("https://example.com/product", "bob"),
    ]);
    expect(results[0].image).not.toBe(results[1].image);
    expect(
      mocks.request.mock.calls.filter(([url]) => url.endsWith("/product")),
    ).toHaveLength(1);
  });
  it("expires after six hours and bypasses stored data on refresh or disable", async () => {
    await importProduct("https://example.com/product", "alice");
    await importProduct("https://example.com/product", "bob");
    expect(mocks.request).toHaveBeenCalledTimes(1);
    const entry = [...mocks.cache.values()][0];
    expect(entry.expires.getTime() - entry.checked.getTime()).toBe(6 * 3600000);
    entry.expires = new Date(0);
    await importProduct("https://example.com/product", "alice");
    await importProduct("https://example.com/product", "alice", true);
    expect(mocks.request).toHaveBeenCalledTimes(3);
    vi.stubEnv("PRODUCT_IMPORT_CACHE_ENABLED", "false");
    await importProduct("https://example.com/product", "alice");
    expect(mocks.request).toHaveBeenCalledTimes(4);
  });
  it("keeps variants separate and never shares unknown or sensitive query links", async () => {
    for (const variant of ["red", "blue"])
      await importProduct(
        `https://example.com/product?color=${variant}`,
        "alice",
      );
    expect(mocks.cache.size).toBe(2);
    for (let n = 0; n < 2; n++)
      await importProduct("https://example.com/product?token=private", "alice");
    expect(mocks.request).toHaveBeenCalledTimes(4);
    expect(mocks.cache.size).toBe(2);
  });
  it("does not share redirects to sensitive URLs", async () => {
    mocks.request.mockImplementation(async (url: string) =>
      url.endsWith("/product")
        ? new Response(null, {
            status: 302,
            headers: { location: "/product?token=private" },
          })
        : new Response(page),
    );
    await Promise.all([
      importProduct("https://example.com/product", "alice"),
      importProduct("https://example.com/product", "bob"),
    ]);
    expect(mocks.cache.size).toBe(0);
    expect(mocks.request).toHaveBeenCalledTimes(4);
  });
  it("does not retain signed image URLs", async () => {
    mocks.enabled = true;
    mocks.request.mockImplementation(
      async () =>
        new Response(page.replace("photo.png", "photo.png?signature=private")),
    );
    await importProduct("https://example.com/product", "alice");
    expect(mocks.cache.size).toBe(0);
  });
  it("does not cache failures and retries enrichment independently", async () => {
    mocks.cfg = {
      AI_ENABLED: "true",
      OPENAI_API_KEY: "synthetic-secret",
      OPENAI_MODEL: "test-model",
    };
    const ai = vi
      .fn()
      .mockResolvedValueOnce(new Response("no", { status: 503 }))
      .mockImplementation(async () =>
        Response.json({
          output: [
            {
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({
                    title: "Coffee mug",
                    description: "A mug",
                    tags: ["Coffee", "Kitchen", "Mugs"],
                  }),
                },
              ],
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", ai);
    await importProduct("https://example.com/product", "alice");
    await importProduct("https://example.com/product", "bob");
    await importProduct("https://example.com/product", "alice");
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(ai).toHaveBeenCalledTimes(2);
    expect(JSON.stringify([...mocks.cache])).not.toContain("synthetic-secret");
    mocks.cfg.OPENAI_MODEL = "new-model";
    await importProduct("https://example.com/product", "alice");
    expect(ai).toHaveBeenCalledTimes(3);
    await importProduct("https://example.com/product", "alice", true);
    expect(ai).toHaveBeenCalledTimes(4);
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });
});

it("reuses successful paid previews after the direct retailer blocks access", async () => {
  mocks.cfg = {
    SCRAPING_PROVIDER: "scrapingbee",
    SCRAPINGBEE_API_KEY: "synthetic-provider-secret",
  };
  mocks.request.mockImplementation(
    async () => new Response("blocked", { status: 403 }),
  );
  const provider = vi.fn(async () => new Response(page));
  vi.stubGlobal("fetch", provider);
  const first = await importProduct("https://example.com/product", "alice");
  const second = await importProduct("https://example.com/product", "bob");
  expect(first.title).toBe("Coffee mug");
  expect(second.importedAt).toBe(first.importedAt);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(mocks.request).toHaveBeenCalledTimes(1);
  expect(JSON.stringify([...mocks.cache])).not.toContain(
    "synthetic-provider-secret",
  );
});

it("does not cache a failed preview or overwrite successful data with a failed refresh", async () => {
  mocks.request.mockResolvedValueOnce(new Response("blocked", { status: 403 }));
  await expect(
    importProduct("https://example.com/product", "alice"),
  ).rejects.toThrow("blocked the preview");
  expect(mocks.cache.size).toBe(0);
  const first = await importProduct("https://example.com/product", "alice");
  mocks.request.mockResolvedValueOnce(new Response("blocked", { status: 403 }));
  await expect(
    importProduct("https://example.com/product", "alice", true),
  ).rejects.toThrow("blocked the preview");
  expect(
    (await importProduct("https://example.com/product", "bob")).importedAt,
  ).toBe(first.importedAt);
  expect(mocks.request).toHaveBeenCalledTimes(3);
});

it("recovers a name from page evidence after the ordinary parser fails", async () => {
  vi.mocked(spend).mockResolvedValue(new Date().toISOString());
  mocks.cfg = {
    AI_ENABLED: "true",
    AI_PRODUCT_RECOVERY_ENABLED: "true",
    OPENAI_API_KEY: "test",
    PAID_DAILY_LIMIT: "50",
    AI_PRODUCT_RECOVERY_DAILY_LIMIT: "10",
  };
  mocks.request.mockImplementation(
    async () =>
      new Response(
        "<title>example.com</title><main>Ceramic mug. Blue glaze.</main>",
      ),
  );
  const api = vi.fn(async (_url: string, init: RequestInit) => {
    const input = JSON.parse(String(init.body));
    const recovery = input.text.format.name === "product_recovery";
    return Response.json({
      status: "completed",
      usage: { input_tokens: 20, output_tokens: 20 },
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify(
                recovery
                  ? {
                      title: "Ceramic mug",
                      description: "Blue glaze.",
                      image: "",
                      source: "https://example.com/mug",
                      evidence: "Ceramic mug. Blue glaze.",
                    }
                  : {
                      title: "Ceramic mug",
                      description: "Blue glaze.",
                      tags: ["Kitchen", "Home", "Coffee"],
                    },
              ),
            },
          ],
        },
      ],
    });
  });
  vi.stubGlobal("fetch", api);
  const result = await importProduct("https://example.com/mug", "owner");
  expect(result.title).toBe("Ceramic mug");
  expect(result.productSources?.[0]).toMatchObject({
    method: "extraction",
    fields: ["title", "description"],
  });
  await importProduct("https://example.com/mug", "another-owner");
  expect(api).toHaveBeenCalledTimes(2);
});

const reiUrl = "https://www.rei.com/product/C10172/otter-socks";
const reiHtml = `<script type="application/ld+json">${JSON.stringify({
  "@type": "ProductGroup",
  productGroupId: "C10172",
  name: "Otter socks",
  image: ["https://www.rei.com/media/otters.jpg"],
  hasVariant: [
    {
      "@type": "Product",
      sku: "C101720001",
      size: "S",
      offers: [{ price: "15.95", priceCurrency: "USD" }],
    },
  ],
})}</script>`;
it.each([true, false])(
  "imports blocked REI pages with photos=%s",
  async (photos) => {
    mocks.enabled = photos;
    mocks.cfg = {
      SCRAPING_PROVIDER: "brightdata",
      BRIGHTDATA_API_KEY: "test-key",
      BRIGHTDATA_UNLOCKER_ZONE: "shops",
    };
    mocks.request.mockResolvedValue(
      new Response("Access Denied", { status: 403 }),
    );
    const provider = vi.fn(async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.format === "raw")
        return new Response(new Uint8Array(png), {
          headers: { "content-type": "image/png" },
        });
      expect(body.render).toBe("true");
      return Response.json({ status_code: 200, body: reiHtml });
    });
    vi.stubGlobal("fetch", provider);
    const result = await importProduct(reiUrl, "owner");
    expect(result).toMatchObject({ title: "Otter socks", priceCents: 1595 });
    expect(!!result.image).toBe(photos);
    expect(provider).toHaveBeenCalledTimes(photos ? 2 : 1);
    expect(spend).toHaveBeenCalledTimes(photos ? 2 : 1);
  },
);
it.each(["http", "html", "oversize", "budget"])(
  "keeps REI details when photo fails: %s",
  async (failure) => {
    mocks.enabled = true;
    mocks.cfg = {
      SCRAPING_PROVIDER: "brightdata",
      BRIGHTDATA_API_KEY: "test-key",
      BRIGHTDATA_UNLOCKER_ZONE: "shops",
    };
    mocks.request.mockImplementation(async (target) =>
      target === reiUrl
        ? new Response(reiHtml)
        : new Response("blocked", { status: 403 }),
    );
    if (failure === "budget")
      vi.mocked(spend).mockRejectedValue(new Error("Daily limit reached"));
    const provider = vi.fn(async () =>
      failure === "http"
        ? new Response("blocked", { status: 403 })
        : new Response(
            failure === "oversize" ? new Uint8Array(5_000_001) : "not an image",
            {
              headers: {
                "content-type":
                  failure === "oversize" ? "image/png" : "text/html",
              },
            },
          ),
    );
    vi.stubGlobal("fetch", provider);
    const result = await importProduct(reiUrl, "owner");
    expect(result).toMatchObject({ title: "Otter socks", priceCents: 1595 });
    expect(result.image).toBeUndefined();
    expect(provider).toHaveBeenCalledTimes(failure === "budget" ? 0 : 1);
  },
);
