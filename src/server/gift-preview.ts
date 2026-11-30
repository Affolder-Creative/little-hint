import type { FastifyInstance } from "fastify";
import type { State } from "../shared/model";
import { archived } from "./domain-access";
import { galleryPhotos } from "../shared/item-photos";
import { noteText } from "../shared/helpful-note";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { mediaDir } from "./media";

const fallback = "/brand/little-hint/icons/apple-touch-icon-color-180.png";
const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** Explicit public projection. Never serialize a GiftView or its planning data. */
export function previewItem(s: State, id: string) {
  const item = s.items.find((i) => i.id === id);
  if (
    !item ||
    item.deletedAt ||
    item.publicationState === "draft" ||
    archived(s, item)
  )
    return;
  if (item.listId && !s.lists.some((l) => l.id === item.listId && !l.deletedAt))
    return;
  if (item.parentItemId && !previewItem(s, item.parentItemId)) return;
  return item;
}
export function previewMedia(s: State, id: string) {
  const item = previewItem(s, id);
  const cover = item && galleryPhotos(item)[0];
  return s.media.find((m) => !m.deletedAt && cover === `/api/v1/media/${m.id}`);
}
export function giftPreviewHtml(
  template: string,
  s: State,
  id: string,
  origin: string,
) {
  const item = previewItem(s, id);
  const title = item?.title ?? "Little Hint";
  const description = item
    ? (item.descriptionRich ? noteText(item.descriptionRich) : item.description)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300) || "View this gift in Little Hint."
    : "Little Hint. Gift ideas, shared thoughtfully.";
  const photo = previewMedia(s, id);
  const image = new URL(
    photo ? `/api/v1/gift-previews/${id}/image?cover=${photo.id}` : fallback,
    origin,
  ).href;
  const url = new URL(`/gift/${encodeURIComponent(id)}`, origin).href;
  const tags = {
    "og:title": title,
    "og:description": description,
    "og:type": "website",
    "og:site_name": "Little Hint",
    "og:url": url,
    "og:image": image,
  };
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*">/,
      () => `<meta name="description" content="${escape(description)}">`,
    )
    .replace(
      "</head>",
      () =>
        Object.entries(tags)
          .map(
            ([key, value]) =>
              `<meta property="${key}" content="${escape(value)}">`,
          )
          .join("") +
        '<meta name="twitter:card" content="summary_large_image"><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"></head>',
    );
}
export function registerGiftPreviews(
  app: FastifyInstance,
  readState: () => Promise<State>,
  origin: string,
  template: string,
) {
  app.get<{ Params: { id: string } }>("/gift/:id", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("X-Robots-Tag", "noindex, nofollow");
    return reply
      .type("text/html")
      .send(
        giftPreviewHtml(template, await readState(), req.params.id, origin),
      );
  });
  app.get<{ Params: { id: string } }>(
    "/api/v1/gift-previews/:id/image",
    async (req, reply) => {
      reply
        .header("Cache-Control", "no-store")
        .header("X-Robots-Tag", "noindex, nofollow");
      const s = await readState();
      const item = previewItem(s, req.params.id);
      if (!item) return reply.code(404).send({ error: "Image not found." });
      const media = previewMedia(s, item.id);
      if (media) {
        try {
          return reply
            .type("image/webp")
            .send(
              await readFile(path.join(mediaDir(), path.basename(media.file))),
            );
        } catch {
          /* A missing cover must not prevent sharing the gift. */
        }
      }
      return reply
        .type("image/png")
        .send(await readFile(path.resolve(`dist/client${fallback}`)));
    },
  );
}
