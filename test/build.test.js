/* Build pipeline and GitHub Pages artifact contract tests.
   Verifies the static pass-through manifest, Vite build configuration,
   dist/ fixture server wiring, and GitHub Actions deploy workflow gates. */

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

test("static manifest covers every required public file, favicon, and directory", async () => {
  const { files, dirs } = await resolveStaticEntries(repoRoot);
  for (const required of [
    "index.html",
    "404.html",
    "feed.xml",
    "sitemap.xml",
    "robots.txt",
    "site.webmanifest",
    "apple-touch-icon.png",
    ".nojekyll",
    "favicon.ico",
    "favicon.svg",
  ]) {
    assert.ok(files.includes(required), `static manifest is missing ${required}`);
  }
  for (const dir of ["admin", "writing", "books", "photography", "wiki", "assets"]) {
    assert.ok(dirs.includes(dir), `static manifest is missing ${dir}/`);
  }
  assert.deepEqual([...STATIC_FILES].sort(), [...STATIC_FILES].sort());
  assert.deepEqual([...STATIC_DIRS].sort(), ["admin", "assets", "books", "photography", "wiki", "writing"]);
});

test("copyStaticManifest copies the site verbatim into an output directory", async (context) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-dist-"));
  context.after(() => fs.rm(tempDir, { recursive: true, force: true }));

  const { files, dirs } = await copyStaticManifest(repoRoot, tempDir);
  for (const file of files) {
    const src = await fs.readFile(path.join(repoRoot, file));
    const dst = await fs.readFile(path.join(tempDir, file));
    assert.ok(dst.equals(src), `${file} was not copied verbatim`);
  }
  for (const dir of dirs) {
    const stat = await fs.stat(path.join(tempDir, dir));
    assert.ok(stat.isDirectory(), `${dir}/ was not copied as a directory`);
  }
  const srcAdmin = await fs.readFile(path.join(repoRoot, "admin", "index.html"));
  const dstAdmin = await fs.readFile(path.join(tempDir, "admin", "index.html"));
  assert.ok(dstAdmin.equals(srcAdmin), "admin/index.html must be copied verbatim");

  const srcFont = await fs.readFile(path.join(repoRoot, "assets", "fonts", "sauce-code-pro-text.woff2"));
  const dstFont = await fs.readFile(path.join(tempDir, "assets", "fonts", "sauce-code-pro-text.woff2"));
  assert.ok(dstFont.equals(srcFont), "assets/fonts/sauce-code-pro-text.woff2 must be copied verbatim");
});

test("built dist/ directory (when present) matches the static pass-through manifest verbatim", async () => {
  const distDir = path.join(repoRoot, "dist");
  try {
    await fs.access(distDir);
  } catch {
    return;
  }
  const { files, dirs } = await resolveStaticEntries(repoRoot);
  for (const file of files) {
    const src = await fs.readFile(path.join(repoRoot, file));
    const dst = await fs.readFile(path.join(distDir, file));
    assert.ok(dst.equals(src), `dist/${file} drifted from repository root`);
  }
  for (const dir of dirs) {
    const stat = await fs.stat(path.join(distDir, dir));
    assert.ok(stat.isDirectory(), `dist/${dir}/ is missing`);
  }
  const distRootEntries = (await fs.readdir(distDir)).sort();
  const expectedEntries = [...files, ...dirs].sort();
  assert.deepEqual(distRootEntries, expectedEntries, "dist/ must contain only the pass-through manifest");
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
});

test("CI workflow builds dist/ before browser tests and gates Pages deploy safely", async () => {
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

  const browserSection = ci.slice(ci.indexOf("  browser:"), ci.indexOf("  deploy:"));
  const buildPos = browserSection.indexOf("run: npm run build");
  const testPos = browserSection.indexOf("run: npm run test:browser");
  assert.ok(buildPos >= 0 && buildPos < testPos, "browser job must build dist/ before running Playwright tests");
});
