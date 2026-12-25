/* Static pass-through manifest copied verbatim into dist/ by Vite.
   Keeping this list in one module lets both vite.config.mjs and the build
   contract tests agree on every public file and directory Pages publishes. */

import { promises as fs } from "node:fs";
import path from "node:path";

export const STATIC_FILES = Object.freeze([
  "index.html",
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
  "assets",
]);

export const resolveStaticEntries = async (repoRoot) => {
  const rootNames = await fs.readdir(repoRoot);
  const favicons = rootNames.filter((name) => /^favicon\.[^/]+$/.test(name)).sort();
  return {
    files: [...STATIC_FILES, ...favicons],
    dirs: [...STATIC_DIRS],
  };
};

export const copyStaticManifest = async (repoRoot, outDir) => {
  const { files, dirs } = await resolveStaticEntries(repoRoot);
  await fs.mkdir(outDir, { recursive: true });
  for (const file of files) {
    await fs.copyFile(path.join(repoRoot, file), path.join(outDir, file));
  }
  for (const dir of dirs) {
    await fs.cp(path.join(repoRoot, dir), path.join(outDir, dir), { recursive: true });
  }
  return { files, dirs };
};
