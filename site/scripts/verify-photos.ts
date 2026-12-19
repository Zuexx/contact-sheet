import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { auditPhotos, type PhotoFiles } from "../src/lib/photo-audit.ts";

const root = path.resolve(import.meta.dirname, "..");
const imageRoot = path.join(root, "public/photos");
const recordRoot = path.join(root, "src/data/photos");
const seriesFile = path.join(root, "src/data/series.json");

function entries(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter((name) => !name.startsWith(".")) : [];
}

const files: PhotoFiles = {
  records: Object.fromEntries(
    entries(recordRoot).filter((name) => name.endsWith(".json")).map((name) => [name, readFileSync(path.join(recordRoot, name), "utf8")]),
  ),
  images: Object.fromEntries(
    entries(imageRoot)
      .filter((id) => statSync(path.join(imageRoot, id)).isDirectory())
      .map((id) => [id, Object.fromEntries(entries(path.join(imageRoot, id)).map((file) => [file, readFileSync(path.join(imageRoot, id, file))]))]),
  ),
  series: existsSync(seriesFile) ? readFileSync(seriesFile, "utf8") : null,
};

const SHOWN = 20;
const problems = auditPhotos(files);
if (problems.length > 0) {
  const more = problems.length > SHOWN ? `\n  … ${problems.length - SHOWN} more` : "";
  console.error(`Photos are not safe to publish (${problems.length}):\n${problems.slice(0, SHOWN).map((p) => `  ${p}`).join("\n")}${more}`);
  console.error("Re-import these photos with the Contact Sheet app, or remove them.");
  process.exit(1);
}
console.log(`Photos verified: ${Object.keys(files.records).length} records, clean WebP only.`);
