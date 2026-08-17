/**
 * Copies files that must be served statically but should not live in the repo:
 *   - MapLibre GL worker/shared modules (from node_modules)
 *   - Processed GeoJSON/JSON data (from ../../data/processed)
 *
 * Run automatically via `npm run dev` and `npm run build`.
 */

import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webDir = join(__dirname, "..");
const publicDir = join(webDir, "public");

const require = createRequire(import.meta.url);
const maplibreDir = dirname(require.resolve("maplibre-gl/package.json"));
const distDir = join(maplibreDir, "dist");

const workerFiles = [
  "maplibre-gl-worker.mjs",
  "maplibre-gl-shared.mjs",
  "maplibre-gl.mjs",
];

const dataDir = join(webDir, "..", "data", "processed");
const dataFiles = [
  "wells.geojson",
  "measurements.json",
  "dtw_voronoi.geojson",
];

async function main() {
  // MapLibre worker modules
  for (const file of workerFiles) {
    const src = join(distDir, file);
    const dst = join(publicDir, file);
    if (!existsSync(src)) {
      console.error(`Missing: ${src}`);
      process.exit(1);
    }
    await copyFile(src, dst);
    console.log(`Copied ${file} → public/`);
  }

  // Processed data files
  const publicData = join(publicDir, "data");
  await mkdir(publicData, { recursive: true });

  for (const file of dataFiles) {
    const src = join(dataDir, file);
    const dst = join(publicData, file);
    if (!existsSync(src)) {
      console.warn(`Warning: ${src} not found — skipping`);
      continue;
    }
    await copyFile(src, dst);
    console.log(`Copied ${file} → public/data/`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
