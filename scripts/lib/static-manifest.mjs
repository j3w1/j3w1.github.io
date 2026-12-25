/* Static pass-through manifest copied verbatim into dist/ by Vite.
   Keeping this list in one module lets both vite.config.mjs and the build
   contract tests agree on every public file and directory Pages publishes
   verbatim alongside Vite's compiled index.html and hashed bundles. */

import { promises as fs } from "node:fs";
import path from "node:path";

export const STATIC_FILES = Object.freeze([
  "404.html",
  "feed.xml",
  "sitemap.xml",
  "robots.txt",
  "site.webmanifest",
  "apple-touch-icon.png",
  ".nojekyll",
]);

export const STATIC_DIRS = Object.freeze([
  "admin",
  "writing",
  "books",
  "photography",
  "wiki",
  "assets/data",
  "assets/photography",
  "assets/icons",
  "assets/social",
  "assets/fonts",
]);

export const STATIC_ASSET_FILES = Object.freeze([
  "assets/css/site.css",
  "assets/js/content-renderer.js",
]);

export const resolveStaticEntries = async (repoRoot) => {
  const rootNames = await fs.readdir(repoRoot);
  const favicons = rootNames.filter((name) => /^favicon\.[^/]+$/.test(name)).sort();
  return {
    files: [...STATIC_FILES, ...favicons, ...STATIC_ASSET_FILES],
    dirs: [...STATIC_DIRS],
  };
};

export const copyStaticManifest = async (repoRoot, outDir) => {
  const { files, dirs } = await resolveStaticEntries(repoRoot);
  await fs.mkdir(outDir, { recursive: true });
  for (const file of files) {
    const dest = path.join(outDir, file);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(repoRoot, file), dest);
  }
  for (const dir of dirs) {
    const dest = path.join(outDir, dir);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(path.join(repoRoot, dir), dest, { recursive: true });
  }
  return { files, dirs };
};
