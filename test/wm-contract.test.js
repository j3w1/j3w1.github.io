/* Mechanical enforcement of the window manager's accessibility, performance,
   and structure contract. See docs/wm-accessibility.md for reasoning. */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";

import { collectTokens } from "../scripts/lib/cache-tokens.mjs";
import { COLLECTIONS } from "../assets/js/content-index.js";
import { WORKSPACES } from "../assets/js/route.js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (...parts) => fs.readFile(path.join(repoRoot, ...parts), "utf8");

test("index.html never uses a positive tabindex or role=application", async () => {
  const html = await read("index.html");
  assert.doesNotMatch(html, /tabindex="[1-9]/, "positive tabindex found");
  assert.doesNotMatch(html, /role="application"/, "role=application found");
  assert.doesNotMatch(html, /aria-modal=/, "aria-modal outside <dialog> found");
});

test("the lock screen and toasts are inert and hidden from assistive tech", async () => {
  const html = await read("index.html");
  for (const id of ["lockscreen", "dunst"]) {
    const element = html.match(new RegExp(`<div id="${id}"[^>]*>`))?.[0];
    assert.ok(element, `#${id} is missing`);
    assert.match(element, /aria-hidden="true"/, `#${id} must be aria-hidden`);
    assert.match(element, /\binert\b/, `#${id} must be inert`);
  }
});

test("the greeter is an announced dialog with a real, reachable login control", async () => {
  const html = await read("index.html");
  const element = html.match(/<div id="greeter"[^>]*>/)?.[0];
  assert.ok(element, "#greeter is missing");
  assert.doesNotMatch(element, /\binert\b/, "#greeter must not be inert");
  assert.doesNotMatch(element, /aria-hidden/, "#greeter must not be aria-hidden");
  assert.match(element, /role="dialog"/, "#greeter must be a dialog");
  assert.match(element, /aria-label="/, "#greeter needs an accessible name");
  assert.match(html, /class="greeter-login" data-login>/, "#greeter needs a focusable Log In button");
  assert.doesNotMatch(html, /data-login[^>]*tabindex="-1"/, "the Log In button must be focusable");
});

test("the session is stored so a returning visitor is not asked to log in again", async () => {
  const html = await read("index.html");
  const session = await read("assets", "js", "wm", "session.js");
  assert.match(html, /j3w1\.wm\.session/, "the inline script must read the stored session");
  assert.match(session, /export const startSession/, "session.js must be able to start a session");
  assert.match(session, /export const endSession/, "logging out must be possible");
  assert.match(html, /hash === "" \|\| hash === "home"/, "deep links must bypass the greeter");
});

test("the chrome has exactly one live region", async () => {
  const html = await read("index.html");
  const live = [...html.matchAll(/<[^>]*aria-live="polite"[^>]*>/g)].map((match) => match[0]);
  const chrome = live.filter((tag) => !/data-content-detail|project-detail-pane/.test(tag));
  assert.equal(chrome.length, 1, `expected one chrome live region, found ${chrome.length}`);
  assert.match(chrome[0], /id="workspace-announcer"/);
});

test("every declared window exists, is focusable, and has a tab title", async () => {
  const html = await read("index.html");
  const defaults = await read("assets", "js", "wm", "defaults.js");
  const declared = [...defaults.matchAll(/\["([a-z-]+)", [\d.]+\]/g)].map((match) => match[1]);
  assert.ok(declared.length >= 13, "expected the full window inventory");

  const authored = [...html.matchAll(/data-wm-window="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...authored].sort(), [...declared].sort(), "markup and defaults disagree");
  assert.equal(new Set(authored).size, authored.length, "duplicate data-wm-window id");

  for (const id of declared) {
    const element = html.match(new RegExp(`<article[^>]*data-wm-window="${id}"[^>]*>`))?.[0];
    assert.match(element, /tabindex="0"/, `${id} must be reachable with Tab alone`);
    assert.match(element, /data-wm-title="/, `${id} needs a tab title`);
    assert.match(element, /aria-label="/, `${id} needs an accessible name`);
  }
});

test("every workspace has a layer, a decoration surface, and an empty state", async () => {
  const html = await read("index.html");
  const names = WORKSPACES;
  for (const name of names) {
    assert.match(html, new RegExp(`data-wm-layer="${name}"`), `${name} has no layer`);
  }
  assert.equal((html.match(/data-wm-deco/g) ?? []).length, names.length);
  assert.equal((html.match(/data-wm-empty/g) ?? []).length, names.length);
  assert.equal((html.match(/data-wm-restore/g) ?? []).length, names.length);
});

test("content hooks stay unique so the renderer cannot target two windows", async () => {
  const html = await read("index.html");
  for (const collection of COLLECTIONS) {
    for (const hook of ["data-content-list", "data-content-detail"]) {
      const count = (html.match(new RegExp(`${hook}="${collection}"`, "g")) ?? []).length;
      assert.equal(count, 1, `${hook}="${collection}" appears ${count} times; expected 1`);
    }
  }
});

test("the pre-paint decision script and session.js agree on storage keys and reduced motion", async () => {
  const html = await read("index.html");
  const session = await read("assets", "js", "wm", "session.js");
  for (const key of ["j3w1.wm.boot", "j3w1.wm.session"]) {
    assert.ok(html.includes(`"${key}"`), `index.html is missing ${key}`);
    assert.ok(session.includes(`"${key}"`), `session.js is missing ${key}`);
  }
  assert.match(html, /navigator\.webdriver/, "automation must skip the greeter");

  const wmSource = await read("src", "wm.js");
  const curtain = await read("src", "Curtain.vue");
  assert.match(wmSource, /prefers-reduced-motion: reduce/, "wm.js must honour reduced motion");
  assert.match(curtain, /\bcalm\b/, "the greeter must honour reduced motion via calm");
});

test("the fallback path covers no-JS and a failed boot", async () => {
  const siteCss = await read("assets", "css", "site.css");
  assert.match(siteCss, /html:not\(\.wm-active\)/, "missing the unified fallback selector");
  assert.match(siteCss, /html\[data-wm="off"\] body/, "a failed boot must restore document scrolling");

  const html = await read("index.html");
  const mainScript = await read("src", "main.js");
  assert.doesNotMatch(html, /wm-toggle/, "the plain-mode toggle must be gone");
  assert.doesNotMatch(html, /\?plain|has\("plain"\)/, "the plain query parameter must be gone");
  assert.doesNotMatch(mainScript, /setEnabled/, "the enable/disable switch must be gone");
  assert.match(html, /id="power-menu"/, "the session menu replaces it");

  assert.doesNotMatch(siteCss, /is-mobile-active/, "stale mobile pane rules remain");
  assert.doesNotMatch(siteCss, /mobile-buffer-tabs/, "stale buffer tab rules remain");
});

test("the wiki exists and the site points at it in more than one place", async () => {
  const wiki = await read("wiki", "index.html");
  const html = await read("index.html");
  const shell = await read("src", "shell.js");

  assert.match(wiki, /<title>[^<]*[Ww]iki|<title>[^<]*guide/, "the wiki needs a descriptive title");
  assert.match(wiki, /rel="canonical" href="https:\/\/j3w1\.github\.io\/wiki\/"/, "the wiki needs a canonical URL");
  assert.match(wiki, /href="\/#home"/, "the wiki must link back to the workstation");

  const bindings = await read("src", "keys.js");
  for (const key of ["Shift", "Alt", "resize", "system", "gaps"]) {
    assert.ok(bindings.includes(key), `src/keys.js no longer defines ${key}`);
  }
  const wmSource = await read("src", "wm.js");
  assert.ok(wmSource.includes("(l)ock, (e)xit, switch_(u)ser, (s)uspend, (h)ibernate, (r)eboot, (Shift+s)hutdown"));

  const guide = wiki.toLowerCase();
  for (const topic of ["shift</kbd>+<kbd>r", "shift</kbd>+<kbd>e", "shift</kbd>+<kbd>c", "shift</kbd>+<kbd>g", "resize mode", "gaps mode", "system mode", "scratchpad", "logout", "wallpaper", "back and forth", "hide the bar", "border none"]) {
    assert.ok(guide.includes(topic), `the wiki should document ${topic}`);
  }

  const sidebar = html.match(/<aside class="places-sidebar" aria-label="Places">[\s\S]*?<\/aside>/)?.[0] ?? "";
  const tray = html.match(/<div class="system-status"[\s\S]*?<\/div>/)?.[0] ?? "";
  assert.match(sidebar, /id="wiki-link"[^>]*href="\/wiki\/"/, "the Places sidebar needs the wiki link");
  assert.match(sidebar, /id="j3w1ctl-launch"/, "the Network section needs j3w1ctl");
  assert.doesNotMatch(tray, /wiki-link|j3w1ctl-launch/, "neither belongs in the status tray");
  assert.match(html, /help-intro-title[^<]*<a href="\/wiki\/"|<a href="\/wiki\/">full guide/, "the help dialog should link the wiki");
  assert.ok(shell.includes('"wiki"') || shell.includes("wiki:"), "the shell needs a wiki command");
  const commands = await read("assets", "js", "wm", "commands.js");
  assert.match(commands, /open wiki/, "the launcher needs a wiki command");
  assert.match(commands, /exec j3w1ctl/, "the launcher needs a j3w1ctl command");

  const sitemap = await read("sitemap.xml");
  assert.match(sitemap, /https:\/\/j3w1\.github\.io\/wiki\//, "the wiki must be in the sitemap");
});

test("the desktop defaults to a black wallpaper carrying the j3w1-i3 wordmark", async () => {
  const defaults = await read("assets", "js", "wm", "defaults.js");
  const css = await read("src", "style.css");
  const wmSource = await read("src", "wm.js");

  assert.match(defaults, /WALLPAPERS = Object\.freeze\(\["black"/, "black must be the first, default wallpaper");
  assert.match(defaults, /wallpaper: WALLPAPERS\[0\]/, "the default state must use it");
  assert.match(css, /\.wallpaper \{[^}]*background: var\(--color-v5-canvas\)/, "the base wallpaper must be plain black");
  assert.match(css, /content: "j3w1-i3"/, "the wordmark must be drawn on the wallpaper");
  assert.doesNotMatch(css, /data-wallpaper="carbon"/, "the retired wallpaper must be gone");
  assert.match(wmSource, /WALLPAPERS\.includes\(/, "a stale wallpaper must be sanitised at boot");
});

test("built dist/ stays within the gzip CSS, initial JS, and lazy chunk budgets", async () => {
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
  const stripQuery = (href) => href.split("?")[0].replace(/^\//, "");

  const cssHrefs = [...distHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => stripQuery(m[1]));
  assert.ok(cssHrefs.length >= 1, "dist/index.html must include built CSS");
  let cssGzipBytes = 0;
  for (const rel of new Set(cssHrefs)) {
    const raw = await fs.readFile(path.join(distDir, rel));
    cssGzipBytes += gzipSync(raw, { level: 9 }).length;
  }
  assert.ok(
    cssGzipBytes <= 95 * 1024,
    `first-load CSS gzip is ${cssGzipBytes} bytes, over the ${95 * 1024} byte budget`,
  );

  const entryJs = [...distHtml.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)].map((m) => stripQuery(m[1]));
  const preloadJs = [...distHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map((m) => stripQuery(m[1]));
  const initialJs = [...new Set([...entryJs, ...preloadJs])];
  assert.ok(initialJs.length >= 1, "dist/index.html must include an initial module script");
  let jsGzipBytes = 0;
  for (const rel of initialJs) {
    const raw = await fs.readFile(path.join(distDir, rel));
    jsGzipBytes += gzipSync(raw, { level: 9 }).length;
  }
  assert.ok(
    jsGzipBytes <= 200 * 1024,
    `initial JS gzip is ${jsGzipBytes} bytes, over the ${200 * 1024} byte budget`,
  );

  /* Secondary apps and curtains must be code-split into lazy async chunks under dist/assets/. */
  const assetFiles = await fs.readdir(path.join(distDir, "assets"));
  for (const lazyName of ["Htop", "Matrix", "Conky", "Fetch", "Ranger", "Man", "Feh", "Ctl", "VimFile", "Curtain", "power"]) {
    const matching = assetFiles.filter((f) => f.startsWith(`${lazyName}-`) && f.endsWith(".js"));
    assert.ok(matching.length >= 1, `missing lazy async chunk for ${lazyName} in dist/assets/`);
    for (const file of matching) {
      assert.ok(
        !initialJs.includes(`assets/${file}`),
        `${file} must be loaded lazily, not in the initial modulepreload/entry graph`,
      );
    }
  }

  /* Kept pure WM layout/tree modules stay compact. */
  for (const [file, cap] of [
    ["assets/js/wm/tree.js", 24_000],
    ["assets/js/wm/layout.js", 10_000],
  ]) {
    const { size } = await fs.stat(path.join(repoRoot, file));
    assert.ok(size <= cap, `${file} is ${size} bytes, over its ${cap} byte budget`);
  }

  const admin = await read("admin", "j3w1ctl.js");
  assert.doesNotMatch(admin, /^import .* from "\/admin\/j3w1ctl-blob-client\.js/m, "the blob client is fetched on first upload only");
});

test("the cache token is bumped whenever a versioned static asset changes", async () => {
  const html = await read("index.html");
  const token = html.match(/site\.css\?v=(\d{8}[a-z]?)/)?.[1];
  assert.ok(token, "index.html must version site.css with a dated token");

  const versioned = ["assets/css/site.css", "wiki/index.html", "404.html"];
  const git = (args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
  if (git(["rev-parse", "--is-shallow-repository"]) === "true") return;
  const dirty = git(["status", "--porcelain", "--", ...versioned]).length > 0;

  if (dirty) {
    const now = new Date();
    const today = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    assert.ok(
      token >= today,
      `versioned static assets have uncommitted changes, so the ?v= token must be ${today} or later (it is ${token})`,
    );
    return;
  }

  const lastChanged = git(["log", "-1", "--format=%cd", "--date=format:%Y%m%d", "--", ...versioned]);
  assert.ok(
    !lastChanged || token >= lastChanged,
    `versioned static assets last changed on ${lastChanged} but the ?v= token is still ${token}`,
  );
});

test("every shared-token static pass-through asset uses one cache-busting token", async () => {
  const { shared } = await collectTokens(repoRoot);
  assert.equal(shared.size, 1, `shared static assets use mixed cache tokens: ${[...shared.keys()].join(", ")}`);
  const uses = [...shared.values()].flat();
  assert.ok(uses.some((use) => use.startsWith("index.html → /assets/css/site.css")), "index.html must version site.css");
  assert.ok(uses.some((use) => use.startsWith("wiki/index.html → /assets/css/site.css")), "wiki/index.html must version site.css");
  assert.ok(uses.some((use) => use.startsWith("admin/index.html → /assets/css/site.css")), "admin/index.html must version site.css");
});

test("runtime dependencies stay strictly bounded to the exact approved allow-list", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.deepEqual(
    Object.keys(manifest.dependencies ?? {}).sort(),
    ["@j3w1/ui", "vue"],
    "runtime dependencies must stay strictly limited to @j3w1/ui and vue",
  );
  assert.equal(manifest.dependencies["@j3w1/ui"], "5.1.0", "@j3w1/ui must be pinned to 5.1.0");
  assert.ok(manifest.devDependencies, "development tooling lives in devDependencies");
});

test("a boot failure always reaches the stacked fallback", async () => {
  const mainScript = await read("src", "main.js");
  assert.match(mainScript, /try \{[\s\S]*app\.mount\(root\)/, "src/main.js must wrap app.mount in try/catch");
  const html = await read("index.html");
  assert.match(html, /window\.addEventListener\("error", fail, true\)/, "the inline script must catch module load failures");
  assert.match(html, /window\.setTimeout\(fail, \d{4,5}\)/, "the inline script must arm a boot deadline");
  assert.match(await read("404.html"), /<html[^>]*class="no-js"/, "404.html must opt into the scrolling fallback rules");
});

test("nothing in the window manager still refers to removed features", async () => {
  const html = await read("index.html");
  assert.doesNotMatch(html, /i3 \/ plain/, "the help dialog must not point at the removed plain-mode button");
  const walk = async (target) => {
    let sources = "";
    for (const entry of await fs.readdir(target, { withFileTypes: true })) {
      const next = path.join(target, entry.name);
      sources += entry.isDirectory() ? await walk(next) : await fs.readFile(next, "utf8");
    }
    return sources;
  };
  const sources = (await walk(path.join(repoRoot, "assets", "js", "wm"))) + (await walk(path.join(repoRoot, "src")));
  assert.doesNotMatch(sources, /modPreference/, "modPreference had no setter and bricked the keys when hand-edited");
});

test("keyboard focus on a pane is visible", async () => {
  const css = await read("assets", "css", "site.css");
  assert.doesNotMatch(css, /\.pane:focus \{/, "an unconditional outline: 0 on .pane cancelled the focus ring");
  assert.match(css, /\.pane:focus-visible \{/);
});

test("the self-hosted fonts are generated WOFF2 subsets, never whole TTF/OTF files", async () => {
  const dir = path.join(repoRoot, "assets", "fonts");
  const entries = await fs.readdir(dir);
  assert.ok(!entries.some((name) => /\.(ttf|otf)$/i.test(name)), "no whole font files under assets/fonts");
  let total = 0;
  for (const name of entries.filter((entry) => entry.endsWith(".woff2"))) {
    total += (await fs.stat(path.join(dir, name))).size;
  }
  assert.ok(total > 0 && total <= 160_000, `font faces total ${total} bytes, over the 160000 byte budget`);

  const css = await read("assets", "css", "site.css");
  assert.match(css, /\/\* @generated-fonts:start \*\/[\s\S]*hack-regular\.woff2\?v=[0-9a-f]{8}[\s\S]*\/\* @generated-fonts:end \*\//);
  assert.match(css, /\/\* @generated-fonts:start \*\/[\s\S]*hack-bold\.woff2\?v=[0-9a-f]{8}[\s\S]*\/\* @generated-fonts:end \*\//);
  assert.match(css, /\/\* @generated-fonts:start \*\/[\s\S]*noto-sans-cjk-sc\.woff2\?v=[0-9a-f]{8}[\s\S]*\/\* @generated-fonts:end \*\//);
  assert.match(css, /\/\* @generated-fonts:start \*\/[\s\S]*sauce-code-pro-text\.woff2\?v=[0-9a-f]{8}[\s\S]*\/\* @generated-fonts:end \*\//);
  assert.match(css, /size-adjust:/, "fallback faces must be metric-matched");
  assert.doesNotMatch(css, /JetBrains/);

  const html = await read("index.html");
  const token = css.match(/hack-regular\.woff2\?v=([0-9a-f]{8})/)[1];
  assert.ok(
    html.includes(`<link rel="preload" href="/assets/fonts/hack-regular.woff2?v=${token}" as="font" type="font/woff2" crossorigin>`),
    "index.html must preload the Hack Regular face with its content hash",
  );
});

test("the site is discoverable: social tags, feed, icons, manifest, robots, and no redirect stubs", async () => {
  const html = await read("index.html");
  for (const tag of ['property="og:image"', 'property="og:site_name"', 'name="twitter:card"', 'rel="alternate" type="application/atom+xml"', 'rel="manifest"', 'rel="apple-touch-icon"', 'href="/favicon.ico"']) {
    assert.ok(html.includes(tag), `index.html must carry ${tag}`);
  }
  assert.match(html, /<span lang="zh">申杰<\/span>/, "the Chinese name is marked with its language");
  assert.match(html, /"@type": "WebSite"/);
  const robots = await read("robots.txt");
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Sitemap: https:\/\/j3w1\.github\.io\/sitemap\.xml/);
  for (const gone of ["about/index.html", "projects/index.html", "themes"]) {
    await assert.rejects(fs.access(path.join(repoRoot, gone)), `${gone} must not exist: the 404 rescue covers it`);
  }
  const notFound = await read("404.html");
  assert.match(notFound, /location\.replace\(/, "404.html must forward path-shaped links into the desktop's routes");
  const manifest = JSON.parse(await read("site.webmanifest"));
  assert.equal(manifest.start_url, "/#home");
  for (const icon of manifest.icons) {
    await fs.access(path.join(repoRoot, icon.src.replace(/^\//, "")));
  }
});

const pngSize = (buffer) => ({ width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) });

test("the raster icons and the social card exist at the sizes their consumers expect", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  for (const [file, width, height] of [["apple-touch-icon.png", 180, 180], ["assets/icons/icon-192.png", 192, 192], ["assets/icons/icon-512.png", 512, 512], ["assets/social/default.png", 1200, 630]]) {
    const buffer = await fs.readFile(path.join(repoRoot, file));
    assert.ok(buffer.subarray(0, 4).equals(png), `${file} must be a PNG`);
    assert.deepEqual(pngSize(buffer), { width, height }, `${file} must be ${width}×${height}`);
  }
  const ico = await fs.readFile(path.join(repoRoot, "favicon.ico"));
  assert.equal(ico.readUInt16LE(2), 1, "favicon.ico must be an icon resource");
  assert.ok(ico.subarray(22, 26).equals(png), "favicon.ico wraps a PNG");
});

test("the generated pages carry crawlable URLs and a way back to the desktop", async () => {
  const sitemap = await read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/j3w1\.github\.io\/photography\/we-were-werewolves\/<\/loc>/, "every entry has a crawlable URL");
  const page = await read("photography", "we-were-werewolves", "index.html");
  assert.match(page, /<link rel="canonical" href="https:\/\/j3w1\.github\.io\/photography\/we-were-werewolves\/">/);
  assert.match(page, /data-desktop-link href="\/#photography\/we-were-werewolves"/);
});
