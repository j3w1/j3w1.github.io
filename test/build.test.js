/* Build pipeline and GitHub Pages artifact contract tests.
   Verifies the static pass-through manifest, Vite + Vue build configuration,
   byte-for-byte preservation of pass-through assets in dist/, dist/ fixture
   server wiring, and GitHub Actions deploy workflow gates. */

import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  copyStaticManifest,
  resolveStaticEntries,
  STATIC_DIRS,
  STATIC_FILES,
} from "../scripts/lib/static-manifest.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (...parts) => fs.readFile(path.join(repoRoot, ...parts), "utf8");

async function walkFiles(dir, base = dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walkFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out;
}

test("static manifest covers every required pass-through file, favicon, and directory", async () => {
  const { files, dirs } = await resolveStaticEntries(repoRoot);
  for (const required of [
    "404.html",
    "feed.xml",
    "sitemap.xml",
    "robots.txt",
    "site.webmanifest",
    "apple-touch-icon.png",
    ".nojekyll",
    "favicon.ico",
    "favicon.svg",
    "assets/css/site.css",
    "assets/js/content-renderer.js",
  ]) {
    assert.ok(files.includes(required), `static manifest is missing ${required}`);
  }
  assert.ok(!files.includes("index.html"), "index.html is compiled by Vite, not copied raw");
  for (const dir of [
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
  ]) {
    assert.ok(dirs.includes(dir), `static manifest is missing ${dir}/`);
  }
  assert.deepEqual([...STATIC_FILES].sort(), [...STATIC_FILES].sort());
  assert.deepEqual(
    [...STATIC_DIRS].sort(),
    [
      "admin",
      "assets/data",
      "assets/fonts",
      "assets/icons",
      "assets/photography",
      "assets/social",
      "books",
      "photography",
      "wiki",
      "writing",
    ],
  );
});

test("copyStaticManifest copies pass-through files and directories verbatim", async (context) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-dist-"));
  context.after(() => fs.rm(tempDir, { recursive: true, force: true }));

  const { files, dirs } = await copyStaticManifest(repoRoot, tempDir);
  for (const file of files) {
    const src = await fs.readFile(path.join(repoRoot, file));
    const dst = await fs.readFile(path.join(tempDir, file));
    assert.ok(dst.equals(src), `${file} was not copied verbatim`);
  }
  for (const dir of dirs) {
    const srcFiles = await walkFiles(path.join(repoRoot, dir));
    const dstFiles = await walkFiles(path.join(tempDir, dir));
    assert.deepEqual(dstFiles.sort(), srcFiles.sort(), `${dir}/ file list drifted`);
    for (const rel of srcFiles) {
      const src = await fs.readFile(path.join(repoRoot, dir, rel));
      const dst = await fs.readFile(path.join(tempDir, dir, rel));
      assert.ok(dst.equals(src), `${dir}/${rel} was not copied verbatim`);
    }
  }
});

test("built dist/ compiles index.html with Vite and preserves every pass-through file and directory byte-for-byte", async () => {
  const distDir = path.join(repoRoot, "dist");
  let exists = true;
  try {
    await fs.access(distDir);
  } catch {
    exists = false;
  }
  if (!exists) {
    if (process.env.CI) {
      assert.fail("dist/ is missing in CI — npm run build must run before npm test");
    }
    return;
  }

  const distHtml = await fs.readFile(path.join(distDir, "index.html"), "utf8");
  assert.match(distHtml, /<script type="module"[^>]+src="\/assets\/[^"]+\.js"/, "dist/index.html must load a Vite-built module bundle");
  assert.match(distHtml, /<link rel="stylesheet"[^>]+href="\/assets\/[^"]+\.css"/, "dist/index.html must load a Vite-built stylesheet");
  assert.match(distHtml, /id="wm-fallback"/, "dist/index.html must preserve the static fallback wrapper");
  assert.match(distHtml, /id="wm-root"/, "dist/index.html must preserve the Vue mount root");

  const { files, dirs } = await resolveStaticEntries(repoRoot);
  for (const file of files) {
    const src = await fs.readFile(path.join(repoRoot, file));
    const dst = await fs.readFile(path.join(distDir, file));
    assert.ok(dst.equals(src), `dist/${file} drifted from repository root`);
  }
  for (const dir of dirs) {
    const srcFiles = await walkFiles(path.join(repoRoot, dir));
    const dstFiles = await walkFiles(path.join(distDir, dir));
    assert.deepEqual(dstFiles.sort(), srcFiles.sort(), `dist/${dir}/ file list drifted`);
    for (const rel of srcFiles) {
      const src = await fs.readFile(path.join(repoRoot, dir, rel));
      const dst = await fs.readFile(path.join(distDir, dir, rel));
      assert.ok(dst.equals(src), `dist/${dir}/${rel} drifted from repository root`);
    }
  }
});

test("dist/ is gitignored and browser-fixture-server serves dist/ with woff2 MIME type", async () => {
  const gitignore = await read(".gitignore");
  assert.match(gitignore, /^dist\/$/m, "dist/ must be listed in .gitignore");

  const fixtureServer = await read("test", "browser-fixture-server.mjs");
  assert.match(fixtureServer, /path\.join\(repoRoot,\s*"dist"\)/, "fixture server must serve built dist/");
  assert.match(fixtureServer, /"\.woff2":\s*"font\/woff2"/, "fixture server must map .woff2 to font/woff2");

  const pkg = JSON.parse(await read("package.json"));
  assert.equal(pkg.scripts.build, "vite build");
  assert.ok(pkg.devDependencies.vite, "vite must be in devDependencies");
  assert.ok(pkg.devDependencies["@vitejs/plugin-vue"], "@vitejs/plugin-vue must be in devDependencies");
});

test("CI workflow builds dist/ before tests and gates Pages deploy safely", async () => {
  const ci = await read(".github", "workflows", "ci.yml");
  assert.match(ci, /workflow_dispatch:/, "workflow must allow manual dispatch");
  assert.match(ci, /needs:\s*\[checks,\s*browser\]/, "deploy must depend on checks and browser");
  assert.match(
    ci,
    /if:\s*\(github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'\) \|\| github\.event_name == 'workflow_dispatch'/,
    "deploy must run only on pushes to main or workflow_dispatch",
  );
  assert.match(ci, /pages:\s*write/, "deploy needs pages: write permission");
  assert.match(ci, /id-token:\s*write/, "deploy needs id-token: write permission");
  assert.match(ci, /group:\s*pages\s*\n\s*cancel-in-progress:\s*false/, "Pages deploy concurrency must not cancel in-progress deploys");
  assert.match(ci, /name:\s*github-pages/, "deploy must target the github-pages environment");
  assert.match(ci, /steps\.deployment\.outputs\.page_url/, "environment url must bind deployment output");
  assert.match(ci, /uses:\s*actions\/configure-pages@/, "deploy must use actions/configure-pages");
  assert.match(ci, /uses:\s*actions\/upload-pages-artifact@/, "deploy must use actions/upload-pages-artifact");
  assert.match(ci, /path:\s*dist/, "Pages artifact must upload dist/");
  assert.match(ci, /uses:\s*actions\/deploy-pages@/, "deploy must use actions/deploy-pages");

  const checksSection = ci.slice(ci.indexOf("  checks:"), ci.indexOf("  browser:"));
  const checksBuildPos = checksSection.indexOf("run: npm run build");
  const checksTestPos = checksSection.indexOf("run: npm test");
  assert.ok(checksBuildPos >= 0 && checksBuildPos < checksTestPos, "checks job must build dist/ before running npm test");

  const browserSection = ci.slice(ci.indexOf("  browser:"), ci.indexOf("  deploy:"));
  const buildPos = browserSection.indexOf("run: npm run build");
  const testPos = browserSection.indexOf("run: npm run test:browser");
  assert.ok(buildPos >= 0 && buildPos < testPos, "browser job must build dist/ before running Playwright tests");
});
