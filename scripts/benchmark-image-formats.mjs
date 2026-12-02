// Standalone experiment: no database or application changes.
// SHARP_MODULE=/absolute/path/to/sharp/dist/index.mjs node scripts/benchmark-image-formats.mjs
// Add --download to fetch the public sample set. Outputs are gitignored.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const sharp = (await import(process.env.SHARP_MODULE || "sharp")).default;
const root = path.resolve("output/avif-benchmark");
await fs.mkdir(path.join(root, "sources"), { recursive: true });
if (process.argv.includes("--download")) {
  const products = JSON.parse(
    execFileSync("curl", [
      "-fsSL",
      "--retry",
      "2",
      "--max-time",
      "45",
      "https://fakestoreapi.com/products",
    ]),
  );
  const manifest = [];
  for (const p of products) {
    const file = `sources/public-${p.id}.jpg`;
    execFileSync("curl", [
      "-fsSL",
      "--retry",
      "2",
      "--max-time",
      "45",
      p.image,
      "-o",
      path.join(root, file),
    ]);
    manifest.push({
      id: `public-${p.id}`,
      group: "public",
      title: p.title,
      category: p.category,
      url: p.image,
      file,
    });
  }
  await fs.writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  console.log(`Downloaded ${manifest.length} public images`);
  process.exit(0);
}
const samples = JSON.parse(await fs.readFile(path.join(root, "manifest.json")));
for (let i = 0; i < 6; i++)
  samples.push({
    id: `fixture-${i}`,
    group: "fixture",
    title: `Generated fixture ${i}`,
    file: path.resolve(`scripts/fixtures/marketing/gift-${i}.webp`),
  });
sharp.concurrency(1);
const settings = [
  { quality: 50, effort: 4 },
  { quality: 60, effort: 4 },
  { quality: 70, effort: 4 },
  { quality: 60, effort: 2 },
];
const median = (a) => {
  const values = a.filter((v) => v !== null).sort((a, b) => a - b);
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? values[middle]
    : (values[middle - 1] + values[middle]) / 2;
};
async function timed(fn) {
  const times = [];
  let buffer;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    buffer = await fn();
    times.push(performance.now() - t);
  }
  return { buffer, ms: median(times) };
}
// Warm codecs before timing samples.
await sharp({
  create: { width: 32, height: 32, channels: 3, background: "white" },
})
  .avif()
  .toBuffer();
const results = [];
for (const sample of samples) {
  const input = await fs.readFile(path.resolve(root, sample.file));
  const source = await sharp(input).metadata();
  sample.sha256 = createHash("sha256").update(input).digest("hex");
  sample.source = {
    width: source.width,
    height: source.height,
    format: source.format,
    alpha: source.hasAlpha,
  };
  const canonical =
    sample.group === "fixture"
      ? { buffer: input, ms: null }
      : await timed(() =>
          sharp(input, { animated: false, limitInputPixels: 20_000_000 })
            .rotate()
            .resize({
              width: 1200,
              height: 1200,
              fit: "inside",
              withoutEnlargement: true,
            })
            .webp({ quality: 85 })
            .toBuffer(),
        );
  for (const size of ["card", "full"]) {
    const pipe = () =>
      size === "card"
        ? sharp(canonical.buffer).resize({
            width: 480,
            height: 480,
            fit: "inside",
            withoutEnlargement: true,
          })
        : sharp(canonical.buffer);
    const baseline =
      size === "card"
        ? await timed(() => pipe().webp({ quality: 80 }).toBuffer())
        : canonical;
    const baseFile = `${sample.id}-${size}.webp`;
    await fs.writeFile(path.join(root, baseFile), baseline.buffer);
    const metadata = await sharp(baseline.buffer).metadata();
    for (const options of settings) {
      const encoded = await timed(() => pipe().avif(options).toBuffer());
      const file = `${sample.id}-${size}-q${options.quality}-e${options.effort}.avif`;
      await fs.writeFile(path.join(root, file), encoded.buffer);
      results.push({
        id: sample.id,
        group: sample.group,
        size,
        ...options,
        width: metadata.width,
        height: metadata.height,
        webpBytes: baseline.buffer.length,
        avifBytes: encoded.buffer.length,
        webpMs: baseline.ms,
        avifMs: encoded.ms,
        baseline: baseFile,
        file,
      });
    }
  }
  console.log(`Encoded ${sample.id}`);
}
const environment = {
  date: new Date().toISOString(),
  platform: os.platform(),
  arch: os.arch(),
  cpu: os.cpus()[0].model,
  node: process.version,
  sharp: sharp.versions,
  concurrency: 1,
  repetitions: 3,
};
await fs.writeFile(
  path.join(root, "results.json"),
  JSON.stringify({ environment, samples, results }, null, 2),
);
const summaries = [];
for (const group of ["public", "fixture"])
  for (const size of ["card", "full"])
    for (const options of settings) {
      const rows = results.filter(
        (r) =>
          r.group === group &&
          r.size === size &&
          r.quality === options.quality &&
          r.effort === options.effort,
      );
      const webpBytes = rows.reduce((s, r) => s + r.webpBytes, 0),
        avifBytes = rows.reduce((s, r) => s + r.avifBytes, 0);
      summaries.push({
        group,
        size,
        ...options,
        count: rows.length,
        webpBytes,
        avifBytes,
        savedPercent: 100 * (1 - avifBytes / webpBytes),
        medianEncodeMs: median(rows.map((r) => r.avifMs)),
        medianWebpMs: median(rows.map((r) => r.webpMs)),
        larger: rows.filter((r) => r.avifBytes >= r.webpBytes).length,
      });
    }
await fs.writeFile(
  path.join(root, "summary.json"),
  JSON.stringify(summaries, null, 2),
);
console.log(JSON.stringify(summaries, null, 2));
const esc = (s) =>
  s.replace(
    /[&<>\"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" })[c],
  );
let html =
  '<!doctype html><meta charset="utf-8"><title>AVIF benchmark</title><style>body{font:16px system-ui;margin:24px}section{margin-bottom:48px}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}img{max-width:100%;background:#eee}figure{margin:0}figcaption{padding:8px}</style><h1>AVIF versus current WebP</h1><p>Same dimensions. AVIF effort 4. Inspect at native size by opening an image. Public samples are catalog photos, not production traffic.</p>';
for (const sample of samples)
  for (const size of ["card", "full"]) {
    const rows = results.filter(
      (r) => r.id === sample.id && r.size === size && r.effort === 4,
    );
    html += `<section><h2>${esc(sample.title)} — ${size}</h2><div class="grid"><figure><img src="${rows[0].baseline}"><figcaption>WebP · ${rows[0].webpBytes} B</figcaption></figure>`;
    for (const r of rows)
      html += `<figure><img src="${r.file}"><figcaption>AVIF q${r.quality} · ${r.avifBytes} B</figcaption></figure>`;
    html += "</div></section>";
  }
await fs.writeFile(path.join(root, "comparison.html"), html);
