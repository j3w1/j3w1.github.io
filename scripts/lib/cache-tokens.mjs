/* The site's cache-busting scheme for unhashed pass-through static assets.

   Vite hashes the compiled desktop JS/CSS bundles in dist/assets/. The static
   pass-through pages (entry pages, wiki, 404, static fallback in index.html)
   and untouched /admin/ still load /assets/css/site.css via one shared dated
   ?v= token. content-renderer.js, photo-viewer.js, and everything under admin/
   carry independent tokens; fonts are content-hashed by scripts/generate.mjs. */

import { promises as fs } from "node:fs";
import path from "node:path";

export const TOKEN_PATTERN = /([A-Za-z0-9_./-]+)\?v=([A-Za-z0-9]+)/g;

export const VERSIONED_FILES = [
  "index.html",
  "wiki/index.html",
  "admin/index.html",
  "404.html",
  "services/j3w1ctl-auth/src/site-pages.js",
];

const INDEPENDENT = /(?:^|\/)(?:content-renderer\.js|photo-viewer\.js)$|(?:^|\/)admin\/|(?:^|\/)fonts\//;

export const isSharedTarget = (target) => !INDEPENDENT.test(target);

export const versionedFiles = async (repoRoot) => {
  const listed = [];
  for (const relative of VERSIONED_FILES) {
    const absolute = path.join(repoRoot, relative);
    try {
      await fs.access(absolute);
      listed.push(absolute);
    } catch {
      /* A listed page can be absent in a partial checkout; that is not an error. */
    }
  }
  return listed.map((absolute) => path.relative(repoRoot, absolute).replaceAll("\\", "/"));
};

/* Returns { shared: Map<token, [file:target]>, independent: Map<token, [file:target]> }. */
export const collectTokens = async (repoRoot) => {
  const shared = new Map();
  const independent = new Map();
  for (const file of await versionedFiles(repoRoot)) {
    const source = await fs.readFile(path.join(repoRoot, file), "utf8");
    for (const [, target, token] of source.matchAll(TOKEN_PATTERN)) {
      const bucket = isSharedTarget(target) ? shared : independent;
      if (!bucket.has(token)) bucket.set(token, []);
      bucket.get(token).push(`${file} → ${target}`);
    }
  }
  return { shared, independent };
};

export const todayToken = (now = new Date()) =>
  `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;

/* 20260905 → 20260905a → 20260905b …; a token from an earlier day → today. */
export const nextToken = (current, now = new Date()) => {
  const today = todayToken(now);
  if (!current || !current.startsWith(today)) return today;
  const suffix = current.slice(today.length);
  if (!suffix) return `${today}a`;
  return `${today}${String.fromCharCode(suffix.charCodeAt(0) + 1)}`;
};

export const rewriteTokens = async (repoRoot, token) => {
  const changed = [];
  for (const file of await versionedFiles(repoRoot)) {
    const absolute = path.join(repoRoot, file);
    const source = await fs.readFile(absolute, "utf8");
    const next = source.replace(TOKEN_PATTERN, (match, target, current) =>
      isSharedTarget(target) && current !== token ? `${target}?v=${token}` : match);
    if (next !== source) {
      await fs.writeFile(absolute, next);
      changed.push(file);
    }
  }
  return changed;
};
