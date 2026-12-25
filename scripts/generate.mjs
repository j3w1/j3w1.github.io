#!/usr/bin/env node
/* Regenerates every committed artifact that is derived from something else in
   the repository, or with --check verifies that the committed copies are
   current. CI runs --check so generated artifacts cannot drift.

   Generators register here in dependency order: the site blocks (identity,
   projects, links, about, the static pages' shell), fonts, the theme block,
   and the content index, prerendered pages, sitemap and feed. The site blocks
   go first: the font subsetter reads the pages and Vue sources for the CJK
   glyphs they use, so it must see them already written. */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { fontsGenerator } from "./lib/fonts.mjs";
import { pagesGenerator } from "./lib/pages.mjs";
import { siteGenerator } from "./lib/site.mjs";
import { themeGenerator } from "./lib/theme.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

const generators = [siteGenerator, fontsGenerator, themeGenerator, pagesGenerator];

let failures = 0;
for (const { name, run } of generators) {
  try {
    const result = await run({ repoRoot, check });
    console.log(`${check ? "checked" : "generated"} ${name}${result ? `: ${result}` : ""}`);
  } catch (error) {
    failures += 1;
    console.error(`${name}: ${error.message}`);
  }
}
if (generators.length === 0) console.log(`nothing registered yet (${check ? "check" : "generate"})`);
process.exit(failures ? 1 : 0);
