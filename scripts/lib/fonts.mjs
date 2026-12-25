/* Self-hosted subsetted fonts, generated rather than committed whole.

   The renovated desktop uses Hack (Regular + Bold) with J3Icon SVGs for icons
   and subsetted Noto Sans CJK SC for Chinese labels, dates, and cmatrix glyphs.
   Untouched /admin/index.html keeps its SauceCodePro text preload, so
   sauce-code-pro-text.woff2 is generated alongside. Source TTF/OTF binaries
   are downloaded into gitignored .cache/fonts at pinned releases and SHA-256
   checksums, cut into small WOFF2 faces, and committed; `npm run check`
   regenerates them in memory and fails on drift. */

import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import subsetFont from "subset-font";

const HACK_RELEASE = "v3.003";
const SCP_RELEASE = "v3.5.1";

export const SOURCES = {
  regular: {
    url: `https://raw.githubusercontent.com/source-foundry/Hack/${HACK_RELEASE}/build/ttf/Hack-Regular.ttf`,
    sha256: "15f55cc0c85a2988d2b4b3a8cdb5d77fdfbaf319e1bb5309d725db9818fb7125",
  },
  bold: {
    url: `https://raw.githubusercontent.com/source-foundry/Hack/${HACK_RELEASE}/build/ttf/Hack-Bold.ttf`,
    sha256: "5bbf531eff7f8a0c2559c9a0656718e2828a012a9b1f60b5f54006d59a4de8d4",
  },
  cjk: {
    url: "https://raw.githubusercontent.com/notofonts/noto-cjk/165c01b46ea533872e002e0785ff17e44f6d97d8/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
    sha256: "2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b",
  },
  /* Retained for untouched /admin/index.html preload compatibility. */
  adminText: {
    url: `https://raw.githubusercontent.com/ryanoasis/nerd-fonts/${SCP_RELEASE}/patched-fonts/SourceCodePro/SauceCodeProNerdFontMono-Regular.ttf`,
    sha256: "cbfe6a91123b9d78a1b593cb2efa10a806a704490e3cea6b894078b86d67c0b1",
  },
};

export const FAMILY = "Hack Nerd Font";
export const ADMIN_FAMILY = "SauceCodePro NFM";
export const CJK_FAMILY = "J3 CJK";
export const FONT_DIR = "assets/fonts";
const CSS_START = "/* @generated-fonts:start */";
const CSS_END = "/* @generated-fonts:end */";

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const TEXT_CODEPOINTS = [
  ...range(0x0020, 0x007e),
  ...range(0x00a0, 0x00ff),
  ...range(0x0100, 0x017f),
  ...range(0x2000, 0x206f),
  ...range(0x2190, 0x21ff),
  0x2212,
  ...range(0x2500, 0x257f),
  ...range(0x2580, 0x259f),
  ...range(0x25a0, 0x25ff),
];

const FALLBACKS = [
  { name: "Cascadia Mono", advance: 1200 / 2048 },
  { name: "Consolas", advance: 1126 / 2048 },
  { name: "Liberation Mono", advance: 1229 / 2048 },
  { name: "DejaVu Sans Mono", advance: 1233 / 2048 },
];

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

/* Scans shipped sources (Vue app, static pages, site data, dotfiles) for every
   CJK and Katakana character needed so Noto Sans CJK SC covers all labels,
   names, conky dates, and cmatrix glyphs without shipping the whole OTF. */
export const collectIconCodepoints = async (repoRoot) => {
  const files = [
    "index.html", "wiki/index.html", "404.html", "admin/index.html",
    "assets/css/site.css", "content/site.json",
  ];
  const walk = async (dir) => {
    const found = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) found.push(...await walk(next));
      else if (/\.(vue|js|mjs|css|html|json|txt|conf|md)$/.test(entry.name)) found.push(next);
    }
    return found;
  };
  const scanned = new Set();
  for (const relative of files) {
    try {
      await fs.access(path.join(repoRoot, relative));
      scanned.add(path.join(repoRoot, relative));
    } catch { /* optional page */ }
  }
  for (const dir of ["src", "assets/data", "admin"]) {
    try {
      for (const file of await walk(path.join(repoRoot, dir))) {
        if (!file.includes("blob-client")) scanned.add(file);
      }
    } catch { /* optional directory */ }
  }
  const cjk = new Set();
  const han = (value) =>
    (value >= 0x2e80 && value <= 0x2fdf) ||
    (value >= 0x3000 && value <= 0x30ff) ||
    (value >= 0x3400 && value <= 0x9fff) ||
    (value >= 0xf900 && value <= 0xfaff) ||
    (value >= 0xff00 && value <= 0xffef);
  const collect = (value) => {
    if (han(value)) cjk.add(value);
  };
  for (const file of scanned) {
    const source = await fs.readFile(file, "utf8");
    for (const [, hex] of source.matchAll(/&#x([0-9a-fA-F]{4,5});/g)) collect(Number.parseInt(hex, 16));
    for (const [, hex] of source.matchAll(/\\u\{?([0-9a-fA-F]{4,5})\}?/g)) collect(Number.parseInt(hex, 16));
    for (const char of source) collect(char.codePointAt(0));
  }
  /* conky's date block: every weekday and month name Intl produces for zh-CN. */
  const zh = new Intl.DateTimeFormat("zh-CN", { weekday: "long", month: "long" });
  for (let day = 0; day < 366; day += 1) {
    for (const char of zh.format(new Date(Date.UTC(2024, 0, 1 + day)))) collect(char.codePointAt(0));
  }
  /* Calendar & i3bar Chinese labels (days, months, status units). */
  for (const char of "年月日时分秒号星期一二三四五六日局域网处理器内存储器电池分辨率运行堆时区语言申杰") {
    collect(char.codePointAt(0));
  }
  return { icons: [], cjk: [...cjk].sort((a, b) => a - b) };
};

const DEFAULT_MAX_ATTEMPTS = 4;
const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_MAX_DELAY_MS = 10_000;
const DEFAULT_TIMEOUT_MS = 60_000;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableStatus = (status) =>
  status === 408 || status === 429 || (status >= 500 && status <= 599);

const parseRetryAfterMs = (header, now = Date.now) => {
  if (typeof header !== "string") return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10) * 1000;
  const at = Date.parse(trimmed);
  return Number.isFinite(at) ? Math.max(0, at - now()) : null;
};

const retryDelayMs = (attempt, retryAfter, { baseDelayMs, maxDelayMs, now = Date.now }) => {
  const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  const hinted = parseRetryAfterMs(retryAfter, now);
  if (hinted === null) return backoff;
  return Math.min(maxDelayMs, Math.max(backoff, hinted));
};

const formatError = (error) => {
  const message = error instanceof Error ? error.message : String(error);
  const code = typeof error?.cause?.code === "string" ? error.cause.code : "";
  return code && !message.includes(code) ? `${message} (${code})` : message;
};

const downloadSource = async (
  { url, sha256: expected },
  {
    fetchImpl = fetch,
    sleep = defaultSleep,
    now = Date.now,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {},
) => {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error("maxAttempts must be a positive integer");
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new Error("baseDelayMs must be a non-negative finite number");
  }
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < 0) {
    throw new Error("maxDelayMs must be a non-negative finite number");
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new Error("timeoutMs must be a non-negative finite number");
  }

  const fileName = path.basename(url);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response;
    let buffer;
    try {
      response = timeoutMs > 0
        ? await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) })
        : await fetchImpl(url);
      if (response.ok) {
        buffer = Buffer.from(await response.arrayBuffer());
      }
    } catch (error) {
      if (attempt === maxAttempts) {
        throw new Error(
          `could not download ${url}: ${formatError(error)}${attempt > 1 ? ` (after ${attempt} attempts)` : ""}`,
          { cause: error },
        );
      }
      await sleep(retryDelayMs(attempt, null, { baseDelayMs, maxDelayMs, now }));
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      if (!isRetryableStatus(response.status) || attempt === maxAttempts) {
        throw new Error(
          `could not download ${url}: ${response.status}${attempt > 1 ? ` (after ${attempt} attempts)` : ""}`,
        );
      }
      const retryAfter = response.headers?.get?.("retry-after") ?? null;
      await sleep(retryDelayMs(attempt, retryAfter, { baseDelayMs, maxDelayMs, now }));
      continue;
    }

    const actual = sha256(buffer);
    if (actual !== expected) {
      throw new Error(`${fileName} checksum ${actual} does not match the pinned ${expected}`);
    }
    return buffer;
  }
};

export const ensureSource = async (repoRoot, key, { sources = SOURCES, ...options } = {}) => {
  const source = sources && Object.hasOwn(sources, key) ? sources[key] : null;
  if (!source) throw new Error(`unknown font source: ${key}`);
  const { url, sha256: expected } = source;
  const cacheDir = path.join(repoRoot, ".cache", "fonts");
  const target = path.join(cacheDir, path.basename(url));
  try {
    const cached = await fs.readFile(target);
    if (sha256(cached) === expected) return cached;
  } catch { /* not cached yet */ }
  const buffer = await downloadSource(source, options);
  await fs.mkdir(cacheDir, { recursive: true });
  const temp = path.join(cacheDir, `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, buffer);
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
  return buffer;
};

export const readMetrics = (buffer) => {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const tables = new Map();
  const count = view.getUint16(4);
  for (let i = 0; i < count; i += 1) {
    const offset = 12 + i * 16;
    const tag = String.fromCharCode(...buffer.subarray(offset, offset + 4));
    tables.set(tag, { offset: view.getUint32(offset + 8), length: view.getUint32(offset + 12) });
  }
  const head = tables.get("head");
  const hhea = tables.get("hhea");
  const hmtx = tables.get("hmtx");
  if (!head || !hhea || !hmtx) throw new Error("font is missing head/hhea/hmtx");
  const unitsPerEm = view.getUint16(head.offset + 18);
  const ascender = view.getInt16(hhea.offset + 4);
  const descender = view.getInt16(hhea.offset + 6);
  const lineGap = view.getInt16(hhea.offset + 8);
  const metricCount = view.getUint16(hhea.offset + 34);
  const advances = new Map();
  for (let i = 0; i < metricCount; i += 1) {
    const advance = view.getUint16(hmtx.offset + i * 4);
    advances.set(advance, (advances.get(advance) ?? 0) + 1);
  }
  const advance = [...advances.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { unitsPerEm, ascender, descender, lineGap, advance };
};

const subset = (source, codepoints, options = {}) =>
  subsetFont(source, String.fromCodePoint(...codepoints), { targetFormat: "woff2", ...options });

const percent = (value) => `${(value * 100).toFixed(3).replace(/\.?0+$/, "")}%`;

const fontFaceCss = ({ family, file, token, weight, sizeAdjust, unicodeRange }) => [
  "@font-face {",
  `  font-family: "${family}";`,
  `  src: url("../fonts/${file}?v=${token}") format("woff2");`,
  "  font-style: normal;",
  `  font-weight: ${weight};`,
  "  font-display: swap;",
  ...(sizeAdjust ? [`  size-adjust: ${sizeAdjust};`] : []),
  ...(unicodeRange ? [`  unicode-range: ${unicodeRange};`] : []),
  "}",
].join("\n");

const fallbackCss = (family, metrics) => {
  const em = metrics.unitsPerEm;
  return FALLBACKS.map(({ name, advance }) => {
    const size = (metrics.advance / em) / advance;
    return [
      "@font-face {",
      `  font-family: "${family} fallback ${name}";`,
      `  src: local("${name}");`,
      `  size-adjust: ${percent(size)};`,
      `  ascent-override: ${percent(metrics.ascender / em / size)};`,
      `  descent-override: ${percent(-metrics.descender / em / size)};`,
      `  line-gap-override: ${percent(metrics.lineGap / em / size)};`,
      "}",
    ].join("\n");
  }).join("\n\n");
};

export const buildFonts = async (repoRoot) => {
  const hackRegular = await ensureSource(repoRoot, "regular");
  const hackBold = await ensureSource(repoRoot, "bold");
  const cjkSource = await ensureSource(repoRoot, "cjk");
  const adminRegular = await ensureSource(repoRoot, "adminText");
  const { cjk } = await collectIconCodepoints(repoRoot);

  const faces = [
    { name: "regular", family: FAMILY, file: "hack-regular.woff2", source: hackRegular, codepoints: TEXT_CODEPOINTS, weight: 400 },
    { name: "bold", family: FAMILY, file: "hack-bold.woff2", source: hackBold, codepoints: TEXT_CODEPOINTS, weight: 700 },
    {
      name: "cjk",
      family: CJK_FAMILY,
      file: "noto-sans-cjk-sc.woff2",
      source: cjkSource,
      codepoints: cjk,
      weight: "400 900",
      sizeAdjust: "110%",
      unicodeRange: "U+2E80-2FDF, U+3000-30FF, U+3400-9FFF, U+F900-FAFF, U+FF00-FFEF",
    },
    { name: "adminText", family: ADMIN_FAMILY, file: "sauce-code-pro-text.woff2", source: adminRegular, codepoints: TEXT_CODEPOINTS, weight: 400 },
  ];

  const files = new Map();
  const tokens = {};
  const report = [];
  const cssFaces = [];
  for (const face of faces) {
    const woff2 = await subset(face.source, face.codepoints);
    const token = sha256(woff2).slice(0, 8);
    files.set(`${FONT_DIR}/${face.file}`, woff2);
    tokens[face.name] = token;
    report.push(`${face.file} ${woff2.length} bytes, ${face.codepoints.length} codepoints`);
    cssFaces.push(fontFaceCss({
      family: face.family,
      file: face.file,
      token,
      weight: face.weight,
      sizeAdjust: face.sizeAdjust,
      unicodeRange: face.unicodeRange,
    }));
  }

  const hackMetrics = readMetrics(hackRegular);
  const adminMetrics = readMetrics(adminRegular);
  const css = [
    CSS_START,
    `/* Generated by scripts/generate.mjs from Hack ${HACK_RELEASE}, Noto Sans CJK SC, and SauceCodePro ${SCP_RELEASE}. Do not edit. */`,
    ...cssFaces,
    "",
    fallbackCss(FAMILY, hackMetrics),
    "",
    fallbackCss(ADMIN_FAMILY, adminMetrics),
    CSS_END,
  ].join("\n\n").replace(/\n\n\n+/g, "\n\n");

  const manifest = JSON.stringify({
    source: `Hack ${HACK_RELEASE} + Noto Sans CJK SC + SauceCodePro ${SCP_RELEASE}`,
    faces: Object.fromEntries([...files].map(([file, buffer]) => [path.basename(file), { bytes: buffer.length, sha256: sha256(buffer) }])),
    cjk: String.fromCodePoint(...cjk),
  }, null, 2) + "\n";
  files.set(`${FONT_DIR}/manifest.json`, Buffer.from(manifest));

  return { files, css, tokens, report: report.join("; ") };
};

const HACK_PRELOAD_PAGES = ["index.html", "wiki/index.html"];
const ADMIN_PRELOAD_PAGES = ["admin/index.html"];

export const applyFonts = async (repoRoot, { files, css, tokens }, { check = false } = {}) => {
  const stale = [];
  const write = async (relative, next) => {
    const absolute = path.join(repoRoot, relative);
    let current = null;
    try { current = await fs.readFile(absolute); } catch { /* missing */ }
    const same = current && (Buffer.isBuffer(next) ? current.equals(next) : current.toString("utf8").replaceAll("\r\n", "\n") === next);
    if (same) return;
    stale.push(relative);
    if (!check) {
      await fs.mkdir(path.dirname(absolute), { recursive: true });
      await fs.writeFile(absolute, next);
    }
  };

  for (const [relative, buffer] of files) await write(relative, buffer);

  const siteCss = (await fs.readFile(path.join(repoRoot, "assets/css/site.css"), "utf8")).replaceAll("\r\n", "\n");
  const start = siteCss.indexOf(CSS_START);
  const end = siteCss.indexOf(CSS_END);
  if (start < 0 || end < 0) throw new Error(`site.css must contain the ${CSS_START} … ${CSS_END} markers`);
  const nextCss = siteCss.slice(0, start) + css + siteCss.slice(end + CSS_END.length);
  await write("assets/css/site.css", nextCss);

  const hackPreload = `/assets/fonts/hack-regular.woff2?v=${tokens.regular}`;
  for (const page of HACK_PRELOAD_PAGES) {
    let html;
    try { html = (await fs.readFile(path.join(repoRoot, page), "utf8")).replaceAll("\r\n", "\n"); } catch { continue; }
    const next = html.replace(/\/assets\/fonts\/(?:hack-regular|sauce-code-pro-text)\.woff2\?v=[0-9a-f]+/g, hackPreload);
    await write(page, next);
  }

  const adminPreload = `/assets/fonts/sauce-code-pro-text.woff2?v=${tokens.adminText}`;
  for (const page of ADMIN_PRELOAD_PAGES) {
    let html;
    try { html = (await fs.readFile(path.join(repoRoot, page), "utf8")).replaceAll("\r\n", "\n"); } catch { continue; }
    const next = html.replace(/\/assets\/fonts\/sauce-code-pro-text\.woff2\?v=[0-9a-f]+/g, adminPreload);
    await write(page, next);
  }

  const keep = new Set([...files.keys()].map((file) => path.basename(file)));
  keep.add("OFL.txt");
  keep.add("OFL-NotoSansCJK.txt");
  keep.add("LICENSE-Hack.txt");
  for (const entry of await fs.readdir(path.join(repoRoot, FONT_DIR))) {
    if (keep.has(entry)) continue;
    stale.push(`${FONT_DIR}/${entry} (unexpected)`);
    if (!check) await fs.rm(path.join(repoRoot, FONT_DIR, entry));
  }
  return stale;
};

export const fontsGenerator = {
  name: "fonts",
  async run({ repoRoot, check }) {
    const built = await buildFonts(repoRoot);
    const stale = await applyFonts(repoRoot, built, { check });
    if (check && stale.length) throw new Error(`stale: ${stale.join(", ")} — run npm run generate`);
    return `${built.report}${stale.length ? ` (${stale.length} file(s) written)` : ""}`;
  },
};
