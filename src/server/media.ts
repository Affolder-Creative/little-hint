import { itemPhotos, recoveredDraftPhotos } from "../shared/item-photos";
import { randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { stamp } from "./domain";
import { transact } from "./db";

export const mediaDir = () =>
  path.resolve(process.env.UPLOAD_DIR ?? ".local/uploads");
const thumbnails = new Map<string, Promise<string>>();
let active = 0;
const waiting: Array<() => void> = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** Call only after authorizing access to the underlying media record. */
export async function cardImage(file: string): Promise<string> {
  const original = path.join(mediaDir(), file);
  const target = `${original}.card-v1.webp`;
  try {
    await access(target);
    return target;
  } catch {
    /* Generate lazily. */
  }
  const prior = thumbnails.get(target);
  if (prior) return prior;
  const task = limited(async () => {
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      const buffer = await sharp(original, {
        limitInputPixels: 20_000_000,
        animated: false,
      })
        .resize({
          width: 480,
          height: 480,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toBuffer();
      await writeFile(temporary, buffer, { mode: 0o600 });
      await rename(temporary, target);
      return target;
    } catch {
      return original;
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  });
  thumbnails.set(target, task);
  try {
    return await task;
  } finally {
    thumbnails.delete(target);
  }
}

const avifEnabled = () => process.env.PRODUCT_IMAGE_AVIF_ENABLED !== "false";
const avifPath = (original: string, card: boolean) =>
  `${original}.${card ? "card" : "full"}-avif-v1.avif`;

export function worthwhileAvif(webpBytes: number, avifBytes: number) {
  return webpBytes - avifBytes >= 4096 && avifBytes <= webpBytes * 0.8;
}

export function acceptsAvif(accept = "") {
  return accept.split(",").some((part) => {
    const [type, ...parameters] = part.trim().toLowerCase().split(";");
    const q = parameters.find((p) => p.trim().startsWith("q="));
    const quality = q ? Number(q.trim().slice(2)) : 1;
    return type.trim() === "image/avif" && quality > 0 && quality <= 1;
  });
}

// Generate only before publishing new media. Legacy images remain WebP.
async function prepareAvif(original: string, card: boolean) {
  if (!avifEnabled()) return;
  await limited(async () => {
    const target = avifPath(original, card);
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      const baseline = await stat(card ? `${original}.card-v1.webp` : original);
      let pipeline = sharp(original, {
        limitInputPixels: 20_000_000,
        animated: false,
      });
      if (card)
        pipeline = pipeline.resize({
          width: 480,
          height: 480,
          fit: "inside",
          withoutEnlargement: true,
        });
      const buffer = await pipeline.avif({ quality: 60, effort: 2 }).toBuffer();
      if (!worthwhileAvif(baseline.size, buffer.length)) return;
      await writeFile(temporary, buffer, { mode: 0o600 });
      await rename(temporary, target);
    } catch {
      // Optional optimization: encoding failures must not prevent uploads.
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  });
}

/** Call only after authorizing access to the underlying media record. */
export async function deliveryImage(file: string, card: boolean, accept = "") {
  const original = path.join(mediaDir(), file);
  if (avifEnabled() && acceptsAvif(accept)) {
    const candidate = avifPath(original, card);
    try {
      await access(candidate);
      return { file: candidate, type: "image/avif" };
    } catch {
      /* Use the existing WebP. */
    }
  }
  return { file: card ? await cardImage(file) : original, type: "image/webp" };
}

async function removeImageFiles(original: string) {
  for (const file of [
    original,
    `${original}.card-v1.webp`,
    avifPath(original, false),
    avifPath(original, true),
  ]) {
    await rm(file, { force: true });
  }
}

export async function saveImage(buffer: Buffer, userId: string) {
  const out = await sharp(buffer, {
    limitInputPixels: 20_000_000,
    animated: false,
  })
    .rotate()
    .resize({
      width: 1200,
      height: 1200,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 85 })
    .toBuffer();
  const media = { ...stamp(), userId, file: `${randomUUID()}.webp` };
  await mkdir(mediaDir(), { recursive: true });
  const original = path.join(mediaDir(), media.file);
  await writeFile(original, out, { mode: 0o600 });
  try {
    await cardImage(media.file);
    await Promise.all([
      prepareAvif(original, false),
      prepareAvif(original, true),
    ]);
    await transact((s) => s.media.push(media));
  } catch (error) {
    await removeImageFiles(original);
    throw error;
  }
  return `/api/v1/media/${media.id}`;
}

// Retain the tombstone until the original and every derivative are removed.
export async function removeDeletedMedia() {
  await transact(async (s) => {
    for (const media of s.media.filter(
      (m) => m.deletedAt || Date.parse(m.createdAt) < Date.now() - 7 * 86400000,
    )) {
      const url = `/api/v1/media/${media.id}`;
      if (
        !media.purgeAfterAccountClosure &&
        (s.items.some((i) => itemPhotos(i).includes(url)) ||
          s.recoveredDrafts.some((d) => recoveredDraftPhotos(d).includes(url)) ||
          s.imports.some(
            (i) =>
              i.result?.image === url ||
              (i.draft?.state === "active" &&
                itemPhotos(i.draft.fields).includes(url)),
          ) ||
          s.giftDiscoveryJobs.some((j) =>
            j.candidates.some((c) => c.image === url),
          ))
      )
        continue;
      media.deletedAt ??= new Date().toISOString();
      await removeImageFiles(path.join(mediaDir(), media.file));
      s.media = s.media.filter((m) => m.id !== media.id);
    }
  });
}
