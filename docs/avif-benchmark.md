# AVIF benchmark, December 2, 2026

AVIF is worth a limited implementation pilot, using WebP as the fallback. Quality 60 with effort 2 is the best starting candidate from this run. It reduced public catalog-photo bytes by 31% for cards and 40% for full photos, with subtle visual differences in inspected comparisons. These are file-size results, not measured page-speed improvements or proof of identical visual quality.

## Results

Totals below cover 20 public product photos. KB uses 1,000 bytes. Each encode was repeated three times; timing is the median across images of each image's median run. The host was an Apple M5, macOS ARM64, Node 26.13.1, Sharp 0.35.5, libvips 8.18.7 and libaom 3.15.1. Sharp concurrency was set to one.

| Output | Existing WebP | AVIF q60 effort 2 | Reduction | Median additional AVIF encode |
| --- | ---: | ---: | ---: | ---: |
| Cards | 428.0 KB | 295.3 KB | 31.0% | 28.6 ms |
| Full photos | 706.4 KB | 421.8 KB | 40.3% | 40.3 ms |

This saves about 6.6 KB per card and 14.2 KB per full photo on average. Every public image was smaller at this setting. Retaining both WebP sizes and adding both AVIF sizes increases this sample's stored bytes from 1,134,422 to 1,851,575, a 63.2% increase. This is image storage only, not total application disk usage.

Existing WebP encoding medians were 20.7 ms for a card and 25.3 ms for a canonical photo. AVIF work is additional when WebP is retained. These local timings do not predict production Linux container throughput, concurrent upload latency or phone decoding performance.

| AVIF setting | Public card reduction | Public full reduction | Card encode | Full encode |
| --- | ---: | ---: | ---: | ---: |
| q50, effort 4 | 50.1% | 55.9% | 181.8 ms | 275.4 ms |
| q60, effort 4 | 33.6% | 40.0% | 198.9 ms | 296.4 ms |
| q70, effort 4 | 14.4% | 22.6% | 224.2 ms | 323.5 ms |
| q60, effort 2 | 31.0% | 40.3% | 28.6 ms | 40.3 ms |

The raw summary is authoritative for timings. Effort 4 brought little benefit over effort 2 at q60 while taking roughly seven times as long. Quality numbers are codec settings, not equivalent quality scores. The smaller q50 outputs were not selected as the recommendation merely because they saved the most bytes.

The six generated fixtures were measured separately. At q60/effort 2 their cards saved only 1.6% in total, and three of six grew. Their full photos saved 36.6%. At q70/effort 4 all six fixture cards grew. This is evidence for keeping WebP when an AVIF derivative offers little or no benefit.

## Visual review

The review covered all 26 card comparisons at q60 and q70/effort 4, plus selected native-size full-photo crops. Additional q60/effort 2 checks covered dark electronics, printed labels, fabric texture and fine jewelry detail. Text and object edges remained readable in inspected examples, and no major color shift or transparency failure was apparent. Some fine textures soften slightly. This is a subjective inspection, not a blind human study or a perceptual-equivalence certification.

Open the generated galleries in `output/avif-benchmark/comparison.html` and `output/avif-benchmark/fast-comparison.html`. Native-size review sheets are in `review/` and `review-fast/` beside them.

## Method and limits

The public samples come from the [Fake Store API catalog](https://fakestoreapi.com/products): clothing, jewelry, storage devices and monitors. The manifest records individual image URLs; results record source hashes and dimensions. The six existing AI-generated marketing fixtures are a separate group.

The public sources are PNG catalog cutouts with alpha, approximately 527–646 pixels on the longest edge. They cover texture, text, dark objects and fine edges, but do not adequately cover noisy camera photos, varied real-world backgrounds or 1,200-pixel sources. Full-photo results therefore mean the app's full-photo path at native source size. No source was enlarged. These limitations restrict generalization to larger or more complex uploads.

New samples first went through the current canonical pipeline: auto-orient, fit inside 1,200 × 1,200 without enlargement, WebP quality 85. Full AVIFs were made from this canonical WebP. Both card variants were resized from the same canonical WebP inside 480 × 480; the baseline used WebP quality 80. Existing fixtures were already WebP and were not re-encoded as new canonical originals. This models adding derivatives to the current storage design, including its lossy intermediate.

All four AVIF settings used Sharp's default 8-bit, 4:4:4 output. Savings use total bytes across the sample, not an average of per-image percentages. The experiment did not measure browser decode time, page loading, production cache hit rates, peak memory or deployment architecture compatibility. The existing device cache already avoids repeat image downloads.

## Recommendation

Proceed with a limited AVIF pilot for both card and full-photo paths, starting with q60/effort 2 and retaining WebP whenever the AVIF is not meaningfully smaller. The public-photo savings are useful, and faster encoding keeps the processing overhead modest on this machine. The fixture results argue against unconditional conversion.

Preserve AVIF → WebP → placeholder behavior. Generate derivatives outside the visitor's critical request path where practical. A later implementation must account for the app's Blob/IndexedDB cache, access revocation and deletion of derivatives. Keep existing canonical WebP files and avoid a bulk migration initially. Verify quality on higher-resolution and camera photos, browser decoding and container behavior as part of that pilot before broad rollout.

No application delivery code, database or production settings changed in this benchmark.

## Repeat the experiment

With repository dependencies installed:

```sh
node scripts/benchmark-image-formats.mjs --download
node scripts/benchmark-image-formats.mjs
```

An isolated installation can be selected with `SHARP_MODULE=/absolute/path/to/sharp/dist/index.mjs`. This run used `/tmp/little-hint-avif-runtime/node_modules/sharp/dist/index.mjs`. Generated images, source manifest, full per-image results and summary are under the gitignored `output/avif-benchmark/` directory. Keep the downloaded sources to reproduce the same inputs; a later catalog download may change. Source images are not added to the repository.
