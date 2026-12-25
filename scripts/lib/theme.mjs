/* Generates the site's theme variables from a committed, pinned j3w1/theme
   export. The export is an input, not a runtime stylesheet: GitHub Pages still
   serves the generated site.css verbatim and generation/checking never needs
   the network.

   A curated set of the theme's canonical v5 role and scale tokens is written
   into one :root block under their own names, so the stylesheets speak the
   theme's vocabulary directly without legacy aliases or invented names. */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const THEME_LOCK_FILE = "theme.lock.json";
export const THEME_EXPORT = "exports/tokens.css";
export const THEME_VENDOR_FILE = "vendor/j3w1-theme/exports/tokens.css";
export const THEME_START = "/* @generated-theme:start */";
export const THEME_END = "/* @generated-theme:end */";

export const INTEGRATION_ID = "j3w1-site-css-vars";
/* Version 3 drops the 4.x legacy aliases and emits canonical v5 tokens only. */
export const INTEGRATION_VERSION = "3";

export const THEME_TAG_PATTERN = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
export const THEME_REVISION_PATTERN = /^[0-9a-f]{40}$/;

/* Theme tokens copied under their own canonical v5 names. Roles and scales
   only: the primitives (--color-primitive-*) are exposed by the theme for
   inspection, never for consumption. */
export const THEME_PASSTHROUGH = Object.freeze([
  "--color-v5-canvas",
  "--color-terminal-bg",
  "--color-v5-raised",
  "--color-v5-strip",
  "--color-v5-panel",
  "--color-v5-selection",
  "--color-v5-on-hover",
  "--color-v5-selection-inactive",
  "--color-v5-primary",
  "--color-v5-primary-hover",
  "--color-v5-control",
  "--color-v5-focus",
  "--color-v5-active",
  "--color-v5-accent",
  "--color-v5-link",
  "--color-v5-text",
  "--color-v5-bright",
  "--color-v5-heading",
  "--color-v5-optical-white",
  "--color-v5-subtle",
  "--color-v5-hint",
  "--color-v5-edge",
  "--color-v5-disabled-border",
  "--color-v5-divider",
  "--color-v5-line",
  "--color-v5-structure",
  "--color-v5-backdrop",
  "--color-v5-media-scrim",
  "--color-v5-danger-fill",
  "--color-v5-status-quiet",
  "--color-v5-status-ok",
  "--color-v5-status-warn",
  "--v5-type-font-ui",
  "--v5-type-font-panel",
  "--v5-type-font-lead",
  "--v5-type-font-reading",
  "--v5-type-font-caption",
  "--v5-type-font-h1",
  "--v5-type-font-h2",
]);

const DIGEST_PATTERN = /^sha256-[A-Za-z0-9+/]+={0,2}$/;
const HEX_PATTERN = /^#[0-9a-f]{6}$/;
const RGB_PATTERN = /^rgb\(\d{1,3} \d{1,3} \d{1,3} \/ \d{1,3}%\)$/;
const LOCK_KEYS = [
  "schemaVersion",
  "theme",
  "version",
  "ref",
  "revision",
  "profile",
  "integration",
  "resolvedAt",
  "exports",
  "components",
  "deviations",
];

const invariant = (condition, message) => {
  if (!condition) throw new Error(message);
};

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const requireExactKeys = (value, expected, label) => {
  invariant(isObject(value), label + " must be an object");
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  invariant(
    actual.length === wanted.length && actual.every((key, index) => key === wanted[index]),
    label + " must contain exactly: " + wanted.join(", "),
  );
};

export const normalizeThemeText = (input) => {
  const text = typeof input === "string"
    ? input
    : new TextDecoder("utf-8", { fatal: true }).decode(input);
  return text.replace(/\r\n?/g, "\n");
};

export const themeDigest = (input) =>
  "sha256-" + createHash("sha256")
    .update(Buffer.from(normalizeThemeText(input), "utf8"))
    .digest("base64");

export const validateThemeLock = (lock) => {
  requireExactKeys(lock, LOCK_KEYS, THEME_LOCK_FILE);
  invariant(lock.schemaVersion === 1, "theme lock schemaVersion must be 1");
  invariant(lock.theme === "j3w1-theme", "theme lock must name j3w1-theme");
  invariant(
    typeof lock.version === "string" &&
      /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(lock.version),
    "theme lock has an invalid version",
  );
  invariant(
    typeof lock.ref === "string" &&
      (THEME_TAG_PATTERN.test(lock.ref) || THEME_REVISION_PATTERN.test(lock.ref)),
    "theme lock ref must be a release tag or full commit",
  );
  invariant(
    typeof lock.revision === "string" && THEME_REVISION_PATTERN.test(lock.revision),
    "theme lock revision must be a full lowercase commit",
  );
  invariant(lock.profile === "default", "theme integration requires the default profile");

  requireExactKeys(lock.integration, ["id", "version", "kind"], "theme lock integration");
  invariant(lock.integration.id === INTEGRATION_ID, "theme lock has the wrong integration id");
  invariant(
    lock.integration.version === INTEGRATION_VERSION,
    "theme lock integration version must be " + INTEGRATION_VERSION,
  );
  invariant(lock.integration.kind === "css-vars", "theme lock integration kind must be css-vars");
  invariant(
    typeof lock.resolvedAt === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(lock.resolvedAt) &&
      !Number.isNaN(Date.parse(lock.resolvedAt)),
    "theme lock resolvedAt must be a UTC date-time",
  );

  requireExactKeys(lock.exports, [THEME_EXPORT], "theme lock exports");
  invariant(
    typeof lock.exports[THEME_EXPORT] === "string" &&
      DIGEST_PATTERN.test(lock.exports[THEME_EXPORT]),
    "theme lock tokens.css digest is invalid",
  );
  invariant(Array.isArray(lock.components) && lock.components.length === 0, "theme lock components must be empty");
  invariant(Array.isArray(lock.deviations) && lock.deviations.length === 0, "theme lock deviations must be empty");
  return lock;
};

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const findMatchingBrace = (source, openIndex) => {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
};

const collectDefaultRoots = (source, roots) => {
  let index = 0;
  while (index < source.length) {
    const open = source.indexOf("{", index);
    if (open === -1) break;
    const close = findMatchingBrace(source, open);
    invariant(close > open, "vendored tokens.css has an unterminated default :root block");
    const rawPrelude = source.slice(index, open);
    const prelude = rawPrelude.slice(rawPrelude.lastIndexOf(";") + 1).trim();
    const body = source.slice(open + 1, close);
    if (/^@layer\s+j3\.tokens$/i.test(prelude)) {
      collectDefaultRoots(body, roots);
    } else if (prelude === ":root") {
      roots.push(body);
    }
    /* Ignore @media blocks, other @-rules, and [data-profile="…"] overrides. */
    index = close + 1;
  }
};

/* Every custom property declared in the default profile's :root block,
   whether top-level or nested directly inside @layer j3.tokens. Responsive
   @media overrides and profile overrides ([data-profile="…"]) are ignored. */
export const parseDefaultProperties = (css) => {
  const source = stripComments(normalizeThemeText(css));
  const roots = [];
  collectDefaultRoots(source, roots);
  invariant(roots.length === 1, "vendored tokens.css must contain exactly one default :root block");

  const properties = new Map();
  for (const match of roots[0].matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);\s*$/gm)) {
    const [, name, rawValue] = match;
    invariant(!properties.has(name), "vendored default profile repeats " + name);
    properties.set(name, rawValue.trim());
  }
  return properties;
};

/* Kept for callers that only want the colour roles. */
export const parseDefaultColorProperties = (css) =>
  new Map([...parseDefaultProperties(css)].filter(([name]) => name.startsWith("--color-")));

const isThemeColor = (value) => HEX_PATTERN.test(value) || RGB_PATTERN.test(value);

const isPlainValue = (value) =>
  value.length > 0 && !/[\n;]/.test(value) && !/\b(?:var|url)\(/.test(value);

export const buildThemeCss = (vendorCss, lock) => {
  validateThemeLock(lock);
  const actualDigest = themeDigest(vendorCss);
  const expectedDigest = lock.exports[THEME_EXPORT];
  invariant(
    actualDigest === expectedDigest,
    "vendored " + THEME_EXPORT + " digest " + actualDigest +
      " does not match the pinned " + expectedDigest,
  );

  const properties = parseDefaultProperties(vendorCss);
  const passthrough = THEME_PASSTHROUGH.map((token) => {
    const value = properties.get(token);
    invariant(value !== undefined, "vendored default profile is missing " + token);
    invariant(!token.startsWith("--color-primitive-"), token + " is a primitive, not a role");
    invariant(isPlainValue(value), token + " must be a plain single-line value");
    invariant(
      !token.startsWith("--color-") || isThemeColor(value),
      token + " must resolve to a hex or rgb() colour",
    );
    return "  " + token + ": " + value + ";";
  });

  return [
    THEME_START,
    "/* j3w1-theme " + lock.ref + "/" + lock.profile + "; generated by scripts/generate.mjs. */",
    ":root {",
    ...passthrough,
    "}",
    THEME_END,
  ].join("\n");
};

export const replaceThemeBlock = (siteCss, generated) => {
  const source = normalizeThemeText(siteCss);
  const start = source.indexOf(THEME_START);
  const end = source.indexOf(THEME_END);
  invariant(start >= 0 && end > start, "site.css must contain the generated theme markers");
  invariant(
    start === source.lastIndexOf(THEME_START) && end === source.lastIndexOf(THEME_END),
    "site.css must contain exactly one generated theme block",
  );
  return source.slice(0, start) + generated + source.slice(end + THEME_END.length);
};

export const themeGenerator = {
  name: "theme",
  async run({ repoRoot, check }) {
    let lock;
    try {
      lock = JSON.parse(await fs.readFile(path.join(repoRoot, THEME_LOCK_FILE), "utf8"));
    } catch (error) {
      throw new Error("could not read " + THEME_LOCK_FILE + ": " + error.message);
    }
    const vendorCss = await fs.readFile(path.join(repoRoot, THEME_VENDOR_FILE));
    const generated = buildThemeCss(vendorCss, lock);
    const target = path.join(repoRoot, "assets/css/site.css");
    const current = await fs.readFile(target, "utf8");
    const next = replaceThemeBlock(current, generated);
    const summary = THEME_PASSTHROUGH.length + " tokens from " + lock.ref;
    if (next === normalizeThemeText(current)) return summary;
    if (check) throw new Error("stale: assets/css/site.css — run npm run generate");
    await fs.writeFile(target, next);
    return summary + " (assets/css/site.css written)";
  },
};
