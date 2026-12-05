import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyState, type State } from "../src/shared/model";

const memory = vi.hoisted(() => ({
  state: {} as State,
  request: vi.fn(),
  failTransaction: false,
}));
vi.mock("undici", () => ({ Agent: class {}, fetch: memory.request }));
vi.mock("../src/server/db", () => ({
  readState: async () => memory.state,
  transact: async (fn: (state: State) => unknown) => {
    if (memory.failTransaction) {
      memory.failTransaction = false;
      throw new Error("Database temporarily unavailable");
    }
    const next = structuredClone(memory.state);
    const result = await fn(next);
    memory.state = next;
    return result;
  },
  pool: { query: vi.fn() },
}));
vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));
import { spend } from "../src/server/settings";
import {
  brightRetailer,
  ImportPending,
  unlockPage,
  unlockReiImage,
} from "../src/server/brightdata";
import { importProduct, safeFetch } from "../src/server/imports";
import {
  recordLookupFailure,
  unlockerDiagnostic,
} from "../src/server/lookup-diagnostics";
import { z } from "zod";

beforeEach(() => {
  memory.state = emptyState();
  memory.request.mockReset();
  memory.failTransaction = false;
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("SCRAPING_PROVIDER", "auto");
  vi.stubEnv("AI_ENABLED", "false");
  vi.stubEnv("AUTO_IMPORT_PRODUCT_PHOTOS", "false");
  vi.stubEnv("PRODUCT_IMPORT_CACHE_ENABLED", "false");
  vi.stubEnv("PAID_DAILY_LIMIT", "");
  for (const key of [
    "BRIGHTDATA_API_KEY",
    "SCRAPINGBEE_API_KEY",
    "SCRAPEDO_API_KEY",
    "SCRAPINGDOG_API_KEY",
  ])
    vi.stubEnv(key, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("allows an import after the full background allowance, while enforcing both caps", async () => {
  vi.stubEnv("PRICE_CHECK_ENABLED", "true");
  vi.stubEnv("PRICE_CHECK_PAID_DAILY_LIMIT", "100");
  vi.stubEnv("PRICE_CHECK_PAID_MONTHLY_LIMIT", "3000");
  const url = "https://www.amazon.com/dp/B012345678";
  memory.state.imports.push({
    id: "job",
    userId: "owner",
    url,
    status: "pending",
    revision: 1,
    createdAt: new Date().toISOString(),
  });
  const provider = vi
    .fn()
    .mockResolvedValue(Response.json({ snapshot_id: "collection" }));
  vi.stubGlobal("fetch", provider);
  for (let n = 0; n < 100; n++) await spend("brightdata", true);
  await expect(spend("brightdata", true)).rejects.toThrow(/allowance/);
  await expect(brightRetailer(url, "test-key", "job")).rejects.toBeInstanceOf(
    ImportPending,
  );
  expect(provider).toHaveBeenCalledTimes(1);
  for (let n = 0; n < 49; n++) await spend("brightdata");
  await expect(spend("brightdata")).rejects.toThrow(/daily limit/);
});

it.each([30, 31, 63])(
  "preserves product details with a %i-character hostname tag",
  async (length) => {
    memory.request.mockResolvedValue(
      new Response(
        '<script type="application/ld+json">{"@type":"Product","name":"Rope rescue","description":"Technical rescue guide"}</script>',
      ),
    );
    const result = await importProduct(
      `https://${"a".repeat(length)}.example/book`,
      "owner",
    );
    expect(result).toMatchObject({
      title: "Rope rescue",
      description: "Technical rescue guide",
      priceCents: null,
    });
    expect(result.tags!.every((tag) => tag.length <= 30)).toBe(true);
  },
);

const cfg = {
  BRIGHTDATA_API_KEY: "test-key",
  BRIGHTDATA_UNLOCKER_ZONE: "shops",
};
const largePage =
  '<meta property="og:title" content="E-Gift Card">' + " ".repeat(2_200_000);
it("imports a valid page larger than the old 2 MB limit directly", async () => {
  memory.request.mockResolvedValue(new Response(largePage));
  await expect(
    importProduct("https://shop.example/gift-card", "owner"),
  ).resolves.toMatchObject({ title: "E-Gift Card" });
});
it("accepts bounded large HTML through the current Unlocker endpoint", async () => {
  const fetcher = vi.fn(async (url) => {
    expect(url).toBe("https://ub.api.brightdata.com/request");
    return Response.json({ status_code: 200, body: largePage });
  });
  vi.stubGlobal("fetch", fetcher);
  await expect(unlockPage("https://shop.example/gift-card", cfg)).resolves.toBe(
    largePage,
  );
});
it("uses the current Unlocker endpoint for eligible REI images", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response("image", { headers: { "content-type": "image/jpeg" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  await unlockReiImage("https://www.rei.com/media/product.jpg", cfg);
  expect(fetcher.mock.calls[0][0]).toBe(
    "https://ub.api.brightdata.com/request",
  );
});
it("recognizes plain-text verification failures without retaining provider text", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("Complete KYC for private-account.example", {
          status: 402,
        }),
      ),
  );
  const error = await unlockPage("https://shop.example/product", cfg).catch(
    (error) => error,
  );
  expect(error.diagnostic).toMatchObject({
    reason: "Provider account verification required",
    retryable: false,
    status: 402,
  });
  expect(JSON.stringify(error)).not.toContain("private-account.example");
});
it("continues to paid fallback when saving direct failure history fails", async () => {
  vi.stubEnv("SCRAPING_PROVIDER", "brightdata");
  vi.stubEnv("BRIGHTDATA_API_KEY", "test-key");
  vi.stubEnv("BRIGHTDATA_UNLOCKER_ZONE", "shops");
  const url = "https://shop.example/product";
  memory.state.imports.push({
    id: "job",
    userId: "owner",
    url,
    status: "running",
    revision: 1,
    createdAt: new Date().toISOString(),
  });
  memory.request.mockImplementation(async () => {
    memory.failTransaction = true;
    return new Response("Blocked", { status: 403 });
  });
  const fetcher = vi.fn().mockResolvedValue(
    Response.json({
      status_code: 200,
      body: '<meta property="og:title" content="Recovered product">',
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  await expect(
    importProduct(url, "owner", false, "job"),
  ).resolves.toMatchObject({
    title: "Recovered product",
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(
    memory.state.usage.find((row) => row.key.endsWith(":brightdata"))?.count,
  ).toBe(1);
});
it("keeps the direct page byte limit and cancels oversized streams", async () => {
  const cancel = vi.fn();
  memory.request.mockResolvedValue(
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(4_000_001));
        },
        cancel,
      }),
    ),
  );
  await expect(safeFetch("https://shop.example/product")).rejects.toThrow(
    /too large/,
  );
  expect(cancel).toHaveBeenCalledTimes(1);
});
it.each([
  { status_code: 200, body: "x".repeat(4_000_001) },
  { status_code: 200, body: "é".repeat(2_000_001) },
  { status_code: 200, body: "ok", padding: "x".repeat(8_000_001) },
])("rejects an oversized Unlocker page or envelope", async (envelope) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(envelope)));
  await expect(
    unlockPage("https://shop.example/product", cfg),
  ).rejects.toMatchObject({
    diagnostic: { reason: "Provider response exceeded the size limit" },
  });
});

it("retains the retailer allowance failure when AI recovery also fails", async () => {
  for (const [key, value] of Object.entries({
    SCRAPING_PROVIDER: "brightdata",
    BRIGHTDATA_API_KEY: "test-key",
    BRIGHTDATA_UNLOCKER_ZONE: "shops",
    AI_ENABLED: "true",
    AI_PRODUCT_RECOVERY_ENABLED: "true",
    OPENAI_API_KEY: "test-key",
  }))
    vi.stubEnv(key, value);
  const url = "https://www.amazon.com/dp/B012345678";
  memory.state.imports.push({
    id: "job",
    userId: "owner",
    url,
    status: "running",
    revision: 1,
    createdAt: new Date().toISOString(),
  });
  memory.state.usage.push({
    id: "usage",
    revision: 1,
    createdAt: new Date().toISOString(),
    key: `${new Date().toISOString().slice(0, 10)}:brightdata`,
    count: 150,
  });
  const fetcher = vi
    .fn()
    .mockResolvedValue(Response.json({ status: "incomplete" }));
  vi.stubGlobal("fetch", fetcher);
  await expect(importProduct(url, "owner", false, "job")).rejects.toThrow();
  expect(memory.state.imports[0].diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        stage: "brightdata-budget",
        reason: expect.stringContaining("allowance"),
      }),
      expect.objectContaining({
        stage: "ai-web",
        reason: "AI response incomplete",
      }),
    ]),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toContain("api.openai.com");
});
it("records validation failure instead of retaining a prior success as the final diagnosis", () => {
  const job = {
    id: "job",
    userId: "owner",
    url: "https://shop.example/item",
    status: "running" as const,
    revision: 1,
    createdAt: new Date().toISOString(),
    diagnostic: { stage: "direct", reason: "Direct metadata sufficient" },
  };
  const result = z.string().max(30).safeParse("private product text".repeat(5));
  recordLookupFailure(job, result.error);
  expect(job.diagnostic).toEqual({
    stage: "validation",
    reason: "Product details failed validation",
  });
  expect(JSON.stringify(job)).not.toContain("private product text");
});
it("classifies short-link failures without retaining the URL or raw error", async () => {
  vi.stubEnv("SCRAPING_PROVIDER", "brightdata");
  vi.stubEnv("BRIGHTDATA_API_KEY", "test-key");
  vi.stubEnv("BRIGHTDATA_UNLOCKER_ZONE", "shops");
  memory.request.mockRejectedValue(new Error("private URL and headers"));
  await expect(
    importProduct("https://a.co/d/example", "owner"),
  ).rejects.toMatchObject({
    diagnostic: {
      stage: "short-link",
      reason: "Short product link could not be resolved",
    },
  });
});
it("distinguishes provider account verification from billing while sanitizing details", () => {
  expect(
    unlockerDiagnostic(
      402,
      {
        body: "Residential access requires completing KYC; private URL",
        error_code: "bad_endpoint",
      },
      new Headers(),
    ),
  ).toMatchObject({
    reason: "Provider account verification required",
    retryable: false,
  });
  expect(unlockerDiagnostic(402, {}, new Headers()).reason).toBe(
    "Provider billing restriction",
  );
});
