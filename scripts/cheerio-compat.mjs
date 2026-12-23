// cheerio-select 2 and css-select 5 still use domutils as their selector
// adapter. Keep the patched domutils 4 algorithms and restore the predicate
// that moved to domhandler. Remove when Cheerio supports domutils 4.
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(import.meta.resolve("domutils"));
const manifest = JSON.parse(
  readFileSync(
    new URL("../package.json", import.meta.resolve("domutils")),
    "utf8",
  ),
);
if (manifest.name !== "domutils" || manifest.version !== "4.1.2") {
  throw new Error(
    "Review Cheerio selector compatibility before changing domutils",
  );
}
const predicate = 'export { isTag } from "domhandler";';
if (!readFileSync(entry, "utf8").includes(predicate)) {
  appendFileSync(entry, "\n" + predicate + "\n");
}
