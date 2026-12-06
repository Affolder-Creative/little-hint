import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { emptyState } from "../src/shared/model";
const mocks = vi.hoisted(() => ({
  actor: "alice" as string | null,
  state: {} as ReturnType<typeof emptyState>,
  readImport: vi.fn(),
  readState: vi.fn(),
  directory: "",
  thumbnail: vi.fn(),
  delivery: vi.fn(),
}));
vi.mock("../src/server/db", () => ({
  pool: { query: vi.fn() },
  transact: vi.fn(),
  readSettings: vi.fn(),
  readState: mocks.readState,
  readCollectionState: mocks.readState,
  readImport: mocks.readImport,
}));
vi.mock("../src/server/auth", () => ({
  appUrl: "https://littlehint.example.test",
  makeAuth: () => ({
    api: {
      getSession: async () =>
        mocks.actor
          ? {
              user: {
                id: mocks.actor,
                name: mocks.actor,
                email: `${mocks.actor}@example.test`,
                emailVerified: true,
              },
            }
          : null,
    },
  }),
}));
vi.mock("../src/server/media", () => ({
  mediaDir: () => mocks.directory,
  saveImage: vi.fn(),
  cardImage: mocks.thumbnail,
  deliveryImage: mocks.delivery,
}));
import { stagingFixtures } from "../src/server/staging-fixtures";
import { makeApp } from "../src/server/app";
import { pool } from "../src/server/db";
let app: Awaited<ReturnType<typeof makeApp>>;
const id = "a9e3b118-3978-4d39-bd79-ea0d32c2eff2";
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("APP_ENV", "test");
  mocks.actor = "alice";
  mocks.state = emptyState();
  mocks.directory = await mkdtemp(path.join(os.tmpdir(), "hint-route-test-"));
  await writeFile(path.join(mocks.directory, "photo.webp"), "synthetic photo");
  mocks.state.media.push({
    id,
    userId: "alice",
    file: "photo.webp",
    revision: 1,
    createdAt: new Date().toISOString(),
  });
  mocks.readState.mockImplementation(async () => mocks.state);
  mocks.thumbnail.mockImplementation(async () =>
    path.join(mocks.directory, "photo.webp"),
  );
  mocks.delivery.mockImplementation(async (file, card, accept) => ({
    file: card ? await mocks.thumbnail(file) : path.join(mocks.directory, file),
    type: accept === "image/avif" ? "image/avif" : "image/webp",
  }));
  mocks.readImport.mockImplementation(async (jobId, userId) =>
    jobId === id && userId === "alice"
      ? { id, userId, status: "pending" }
      : undefined,
  );
  app = await makeApp();
});
afterEach(async () => {
  await app.close();
  await rm(mocks.directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

it("serves owner-scoped job status without reading world state", async () => {
  const response = await app.inject(`/api/v1/imports/${id}`);
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({
    id,
    userId: "alice",
    status: "pending",
  });
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(mocks.readState).not.toHaveBeenCalled();
  mocks.actor = "bob";
  expect((await app.inject(`/api/v1/imports/${id}`)).statusCode).toBe(404);
  mocks.actor = null;
  expect((await app.inject(`/api/v1/imports/${id}`)).statusCode).toBe(401);
});

it("authorizes both image sizes before generating or serving a thumbnail", async () => {
  for (const suffix of ["", "?size=card"]) {
    const response = await app.inject(`/api/v1/media/${id}${suffix}`);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers.vary).toBe("Accept");
    expect(response.body).toBe("synthetic photo");
  }
  expect(mocks.thumbnail).toHaveBeenCalledTimes(1);
  expect(mocks.delivery).toHaveBeenCalledTimes(2);
  mocks.actor = "bob";
  for (const suffix of ["", "?size=card"])
    expect((await app.inject(`/api/v1/media/${id}${suffix}`)).statusCode).toBe(
      404,
    );
  expect(mocks.thumbnail).toHaveBeenCalledTimes(1);
  expect(mocks.delivery).toHaveBeenCalledTimes(2);
  mocks.actor = null;
  expect((await app.inject(`/api/v1/media/${id}?size=card`)).statusCode).toBe(
    401,
  );
  mocks.actor = "alice";
  expect(
    (await app.inject(`/api/v1/media/${id}?size=arbitrary`)).statusCode,
  ).toBe(400);
});

it("serves a recovered product photo to the draft author", async () => {
  const image = `/api/v1/media/${id}`;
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
  mocks.state.recoveredDrafts.push({
    ...content,
    id: "recovery",
    sourceId: "removed-wish",
    revision: 1,
    createdAt: new Date().toISOString(),
    userId: "bob",
    kind: "group",
    products: [{ ...content, image }],
  });
  vi.mocked(pool.query).mockResolvedValue({ rows: [{ id }] } as never);
  const access = `/api/v1/media/access?ids=${id}`;
  mocks.actor = "bob";
  expect((await app.inject(image)).body).toBe("synthetic photo");
  expect((await app.inject(access)).json()).toEqual([id]);

  mocks.actor = "charlie";
  expect((await app.inject(image)).statusCode).toBe(404);
  expect((await app.inject(access)).json()).toEqual([]);
});

it("negotiates AVIF and allows an explicit WebP retry after authorization", async () => {
  const request = (suffix = "") =>
    app.inject({
      url: `/api/v1/media/${id}${suffix}`,
      headers: { accept: "image/avif" },
    });
  expect((await request()).headers["content-type"]).toBe("image/avif");
  expect((await request("?format=webp")).headers["content-type"]).toBe(
    "image/webp",
  );
  expect(mocks.delivery).toHaveBeenLastCalledWith(
    "photo.webp",
    false,
    "image/webp",
  );
  mocks.actor = "bob";
  expect((await request("?size=card&format=webp")).statusCode).toBe(404);
  expect(mocks.delivery).toHaveBeenCalledTimes(2);
});

it("rechecks revoked group access even when a thumbnail already exists", async () => {
  const { state, actors } = stagingFixtures();
  mocks.state = state;
  state.media.push({
    id,
    userId: actors[0].id,
    file: "photo.webp",
    revision: 1,
    createdAt: new Date().toISOString(),
  });
  state.items[0].image = `/api/v1/media/${id}`;
  mocks.actor = actors[1].id;
  expect((await app.inject(`/api/v1/media/${id}?size=card`)).statusCode).toBe(
    200,
  );
  for (const group of state.groups)
    group.memberIds = group.memberIds.filter(
      (userId) => userId !== actors[1].id,
    );
  expect((await app.inject(`/api/v1/media/${id}?size=card`)).statusCode).toBe(
    404,
  );
  expect((await app.inject(`/api/v1/media/${id}`)).statusCode).toBe(404);
  expect(mocks.thumbnail).toHaveBeenCalledTimes(1);
});
