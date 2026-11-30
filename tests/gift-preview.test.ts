import { expect, it } from "vitest";
import Fastify from "fastify";
import { stagingFixtures } from "../src/server/staging-fixtures";
import {
  giftPreviewHtml,
  previewItem,
  registerGiftPreviews,
} from "../src/server/gift-preview";
const template =
  '<html><head><title>Little Hint</title><meta name="description" content="Generic"></head><body><div id="root"></div></body></html>';
function fixture() {
  const { state } = stagingFixtures();
  const item = state.items.find((i) => !i.archived && !i.deletedAt)!;
  delete item.listId;
  delete item.parentItemId;
  item.visibility = "private";
  item.publicationState = "published";
  item.title = 'Coffee $& <maker> "special"';
  item.description = "A useful gift";
  item.descriptionRich = null;
  return { state, item };
}
it("serves current public metadata without serializing private gift context", async () => {
  const { state, item } = fixture();
  const app = Fastify();
  registerGiftPreviews(
    app,
    async () => state,
    "https://hint.example",
    template,
  );
  try {
    const res = await app.inject(`/gift/${item.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toContain(
      'content="Coffee $&amp; &lt;maker&gt; &quot;special&quot;"',
    );
    expect(res.body).toContain('content="A useful gift"');
    expect(res.body).not.toContain(item.creatorId);
    expect(res.body).not.toContain(item.recipientIds[0]);
    item.title = "Updated gift";
    expect((await app.inject(`/gift/${item.id}`)).body).toContain(
      'content="Updated gift"',
    );
    item.archived = true;
    expect((await app.inject(`/gift/${item.id}`)).body).not.toContain(
      "Updated gift",
    );
    expect(
      (await app.inject(`/api/v1/gift-previews/${item.id}/image`)).statusCode,
    ).toBe(404);
  } finally {
    await app.close();
  }
});
it("keeps unpublished, removed and unavailable-parent gifts generic", () => {
  const { state, item } = fixture();
  for (const change of [
    { publicationState: "draft" as const },
    { deletedAt: new Date().toISOString() },
    { listId: "missing" },
    { parentItemId: "missing" },
  ]) {
    const candidate = { ...item, ...change };
    const next = { ...state, items: [candidate] };
    expect(previewItem(next, item.id)).toBeUndefined();
    expect(
      giftPreviewHtml(template, next, item.id, "https://hint.example"),
    ).not.toContain("Coffee");
  }
});

it("serves only the current cover and withdraws it with the gift", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { stamp } = await import("../src/server/domain");
  const { state, item } = fixture();
  const directory = await mkdtemp(path.join(tmpdir(), "hint-preview-"));
  const prior = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = directory;
  const first = { ...stamp(), userId: item.creatorId, file: "first.webp" };
  const second = { ...stamp(), userId: item.creatorId, file: "second.webp" };
  state.media.push(first, second);
  item.images = [first, second].map((m) => `/api/v1/media/${m.id}`);
  item.image = item.images[0];
  await writeFile(path.join(directory, first.file), "first-cover");
  await writeFile(path.join(directory, second.file), "second-cover");
  const app = Fastify();
  registerGiftPreviews(
    app,
    async () => state,
    "https://hint.example",
    template,
  );
  try {
    const image = `/api/v1/gift-previews/${item.id}/image?cover=${first.id}`;
    expect((await app.inject(`/gift/${item.id}`)).body).toContain(
      `cover=${first.id}`,
    );
    const response = await app.inject(image);
    expect(response.headers["content-type"]).toBe("image/webp");
    expect(response.body).toBe("first-cover");
    item.image = item.images[1];
    expect((await app.inject(image)).body).toBe("second-cover");
    expect((await app.inject(`/gift/${item.id}`)).body).toContain(
      `cover=${second.id}`,
    );
    item.deletedAt = new Date().toISOString();
    expect((await app.inject(image)).statusCode).toBe(404);
  } finally {
    await app.close();
    if (prior === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prior;
    await rm(directory, { recursive: true, force: true });
  }
});
