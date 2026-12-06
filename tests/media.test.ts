import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
vi.mock("../src/server/db", () => ({ transact: vi.fn(async () => {}) }));
import {
  acceptsAvif,
  cardImage,
  deliveryImage,
  saveImage,
  worthwhileAvif,
} from "../src/server/media";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "hint-thumbnails-"));
  vi.stubEnv("UPLOAD_DIR", directory);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

it("creates smaller card renditions and keeps the full image", async () => {
  // Deterministic textured pixels exercise realistic compression differences.
  const pixels = Buffer.from(
    Array.from(
      { length: 1200 * 800 * 3 },
      (_, i) => (i * 17 + Math.floor(i / 3611)) % 256,
    ),
  );
  const png = await sharp(pixels, {
    raw: { width: 1200, height: 800, channels: 3 },
  })
    .png()
    .toBuffer();
  await saveImage(png, "owner");
  const files = await readdir(directory);
  expect(files.filter((f) => f.endsWith(".webp"))).toHaveLength(2);
  const original = path.join(
    directory,
    files.find((f) => !f.includes(".card-"))!,
  );
  const thumbnail = await cardImage(path.basename(original));
  expect(await sharp(thumbnail).metadata()).toMatchObject({
    width: 480,
    height: 320,
    format: "webp",
  });
  expect(await sharp(original).metadata()).toMatchObject({
    width: 1200,
    height: 800,
  });
  expect((await readFile(thumbnail)).length).toBeLessThan(
    (await readFile(original)).length,
  );
  for (const card of [false, true]) {
    const chosen = await deliveryImage(
      path.basename(original),
      card,
      "image/avif,image/webp",
    );
    expect(chosen.type).toBe("image/avif");
    const metadata = await sharp(chosen.file).metadata();
    expect(metadata.width).toBe(card ? 480 : 1200);
    expect(metadata.height).toBe(card ? 320 : 800);
    expect(
      worthwhileAvif(
        (await readFile(card ? thumbnail : original)).length,
        (await readFile(chosen.file)).length,
      ),
    ).toBe(true);
    expect(
      (await deliveryImage(path.basename(original), card, "image/webp")).type,
    ).toBe("image/webp");
  }
});

it("generates legacy thumbnails once for concurrent requests without enlarging", async () => {
  const original = await sharp({
    create: { width: 200, height: 100, channels: 3, background: "red" },
  })
    .webp()
    .toBuffer();
  await writeFile(path.join(directory, "legacy.webp"), original);
  const paths = await Promise.all(
    Array.from({ length: 8 }, () => cardImage("legacy.webp")),
  );
  expect(new Set(paths).size).toBe(1);
  expect(await sharp(paths[0]).metadata()).toMatchObject({
    width: 200,
    height: 100,
  });
  expect(await readdir(directory)).toHaveLength(2);
  expect((await deliveryImage("legacy.webp", false, "image/avif")).type).toBe(
    "image/webp",
  );
  expect(await readdir(directory)).toHaveLength(2);
  expect(await readFile(path.join(directory, "legacy.webp"))).toEqual(original);
});

it("falls back to the original on generation failure without partial files", async () => {
  await writeFile(path.join(directory, "invalid.webp"), "invalid image");
  expect(await cardImage("invalid.webp")).toBe(
    path.join(directory, "invalid.webp"),
  );
  expect(await readdir(directory)).toEqual(["invalid.webp"]);
});

it("collects aged abandoned uploads but preserves recent uploads and all referenced media", async () => {
  const { emptyState } = await import("../src/shared/model");
  const { transact } = await import("../src/server/db");
  const { removeDeletedMedia } = await import("../src/server/media");
  const s = emptyState();
  const now = new Date().toISOString();
  for (const id of [
    "orphan",
    "tombstoned",
    "recent",
    "saved",
    "draft",
    "import",
    "discovery",
    "recovered",
    "recovered-product",
  ]) {
    s.media.push({
      id,
      revision: 1,
      createdAt: id === "recent" ? now : "2020-01-01T00:00:00Z",
      userId: "owner",
      file: id + ".webp",
      ...(id === "tombstoned" ? { deletedAt: now } : {}),
    });
    await writeFile(path.join(directory, id + ".webp"), "image");
    await writeFile(
      path.join(directory, id + ".webp.card-v1.webp"),
      "thumbnail",
    );
  }
  s.items.push({
    image: "",
    images: ["/api/v1/media/saved"],
    archived: true,
  } as any);
  s.imports.push({
    draft: {
      state: "active",
      fields: { image: "", images: ["/api/v1/media/draft"] },
    },
  } as any);
  s.imports.push({ result: { image: "/api/v1/media/import" } } as any);
  s.giftDiscoveryJobs.push({
    candidates: [{ image: "/api/v1/media/discovery" }],
  } as any);
  vi.mocked(transact).mockImplementationOnce(async (fn) => fn(s, {} as never));
  const content = {
    title: "Unfinished",
    description: "",
    url: "",
    image: "",
    priceCents: null,
    currency: "USD" as const,
    quantity: 1,
    tags: [],
  };
  s.recoveredDrafts.push({
    ...content,
    id: "recovery",
    sourceId: "removed-wish",
    revision: 1,
    createdAt: now,
    userId: "helper",
    image: "/api/v1/media/recovered",
    kind: "group",
    products: [
      {
        ...content,
        kind: "group",
        products: [{ ...content, images: ["/api/v1/media/recovered-product"] }],
      },
    ],
  });
  await removeDeletedMedia();
  expect(s.media.map((m) => m.id)).toEqual([
    "recent",
    "saved",
    "draft",
    "import",
    "discovery",
    "recovered",
    "recovered-product",
  ]);
  expect(await readdir(directory)).not.toContain("orphan.webp");
  expect(await readdir(directory)).not.toContain("orphan.webp.card-v1.webp");
  expect(await readdir(directory)).toContain("recovered-product.webp.card-v1.webp");
  s.recoveredDrafts = [];
  vi.mocked(transact).mockImplementationOnce(async (fn) => fn(s, {} as never));
  await removeDeletedMedia();
  expect(s.media.some((m) => m.id === "recovered")).toBe(false);
  expect(await readdir(directory)).not.toContain("recovered.webp");
  expect(s.media.some((m) => m.id === "recovered-product")).toBe(false);
  expect(await readdir(directory)).not.toContain("recovered-product.webp.card-v1.webp");
});

it("purges closed-account uploads even if a delayed job leaves a stale reference", async () => {
  const { emptyState } = await import("../src/shared/model");
  const { transact } = await import("../src/server/db");
  const { removeDeletedMedia } = await import("../src/server/media");
  const state = emptyState();
  state.media.push({
    id: "closed",
    revision: 1,
    createdAt: new Date().toISOString(),
    deletedAt: new Date().toISOString(),
    purgeAfterAccountClosure: true,
    userId: "anonymous",
    file: "closed.webp",
  });
  state.imports.push({ result: { image: "/api/v1/media/closed" } } as any);
  await writeFile(path.join(directory, "closed.webp"), "image");
  await writeFile(
    path.join(directory, "closed.webp.card-v1.webp"),
    "thumbnail",
  );
  await writeFile(
    path.join(directory, "closed.webp.full-avif-v1.avif"),
    "avif",
  );
  await writeFile(
    path.join(directory, "closed.webp.card-avif-v1.avif"),
    "avif",
  );
  vi.mocked(transact).mockImplementationOnce(async (fn) =>
    fn(state, {} as never),
  );
  await removeDeletedMedia();
  expect(state.media).toEqual([]);
  expect(await readdir(directory)).not.toContain("closed.webp");
  expect(await readdir(directory)).not.toContain("closed.webp.card-v1.webp");
  expect(await readdir(directory)).toEqual([]);
});

it("requires meaningful absolute and relative savings", () => {
  expect(worthwhileAvif(10000, 7000)).toBe(false);
  expect(worthwhileAvif(100000, 90000)).toBe(false);
  expect(worthwhileAvif(20480, 16384)).toBe(true);
});

it("only negotiates explicitly accepted AVIF", () => {
  for (const header of [
    undefined,
    "*/*",
    "image/*",
    "image/avif;q=0,image/webp",
    "image/avif;q=bad",
  ])
    expect(acceptsAvif(header)).toBe(false);
  expect(acceptsAvif("image/avif; q=0.5, image/webp")).toBe(true);
});

it("does not store tiny variants and supports disabling the pilot", async () => {
  const source = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  await saveImage(source, "owner");
  expect((await readdir(directory)).every((f) => f.endsWith(".webp"))).toBe(
    true,
  );
  await writeFile(
    path.join(directory, "test.webp.full-avif-v1.avif"),
    "existing variant",
  );
  vi.stubEnv("PRODUCT_IMAGE_AVIF_ENABLED", "false");
  expect((await deliveryImage("test.webp", false, "image/avif")).type).toBe(
    "image/webp",
  );
  const { transact } = await import("../src/server/db");
  vi.mocked(transact).mockRejectedValueOnce(new Error("database failed"));
  const before = await readdir(directory);
  await expect(saveImage(source, "owner")).rejects.toThrow("database failed");
  expect(await readdir(directory)).toEqual(before);
});
