import path from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { copyStaticManifest } from "./scripts/lib/static-manifest.mjs";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

/* Drops @layer j3.components blocks for heavy domain widgets from @j3w1/ui
   (chat, finance, charts, documents, date/time/color pickers, wizards,
   barcodes, remote frames) that this site does not import, keeping first-load
   CSS gzip well below the 95 KB budget without modifying @j3w1/ui. */
const UNUSED_KIT_LAYERS = [
  "@layer j3.components{.j3-message-bubble",
  "@layer j3.components{.j3-chat-row",
  "@layer j3.components{.j3-composer",
  "@layer j3.components{.j3-code",
  "@layer j3.components{.j3-diff-view",
  "@layer j3.components{.j3-plot",
  "@layer j3.components{.j3-chart",
  "@layer j3.components{.j3-price-chart",
  "@layer j3.components{.j3-sparkline",
  "@layer j3.components{.j3-treemap",
  "@layer j3.components{.j3-heatmap",
  "@layer j3.components{.j3-funnel-plot",
  "@layer j3.components{.j3-gantt",
  "@layer j3.components{.j3-milestone-track",
  "@layer j3.components{.j3-uptime-bar-plot",
  "@layer j3.components{.j3-settings-panel",
  "@layer j3.components{.j3-time-picker",
  "@layer j3.components{.j3-date-picker",
  "@layer j3.components{.j3-color-field",
  "@layer j3.components{.j3-remote-frame",
  "@layer j3.components{.j3-doc-viewer",
  "@layer j3.components{.j3-sheet-viewer",
  "@layer j3.components{.j3-doc-card",
  "@layer j3.components{.j3-doc-gallery",
  "@layer j3.components{.j3-barcode-label",
  "@layer j3.components{.j3-print-label",
  "@layer j3.components{.j3-wizard",
  "@layer j3.components{.j3-board",
  "@layer j3.components{.j3-timeline",
  "@layer j3.components{.j3-graph-root",
  "@layer j3.components{.j3-ledger",
  "@layer j3.components{.j3-reconcile",
  "@layer j3.components{.j3-fx-",
  "@layer j3.components{.j3-balance-hero",
  "@layer j3.components{.j3-allocation-split",
  "@layer j3.components{.j3-cash-flow",
  "@layer j3.components{.j3-budget",
  "@layer j3.components{.j3-pnl-calendar",
  "@layer j3.components{.j3-watchlist",
  "@layer j3.components{.j3-asset-row",
  "@layer j3.components{.j3-amount-field",
  "@layer j3.components{.j3-money",
];

const pruneUnusedKitCss = () => ({
  name: "prune-unused-kit-css",
  enforce: "pre",
  transform(code, id) {
    if (!id.replace(/\\/g, "/").endsWith("@j3w1/ui/dist/styles.css")) return null;
    const parts = code.split(/(?=@layer )/);
    const kept = parts.filter((part) => !UNUSED_KIT_LAYERS.some((prefix) => part.startsWith(prefix)));
    return { code: kept.join(""), map: null };
  },
});

/* Copies every static route, /admin/, entry pages, content index, fonts, and
   pass-through assets verbatim into dist/ after Vite compiles index.html and
   its hashed Vue/@j3w1/ui bundles. */
const staticPassThrough = () => {
  let outDir = path.join(repoRoot, "dist");
  return {
    name: "static-pass-through",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await copyStaticManifest(repoRoot, outDir);
    },
  };
};

/* Keeps /assets/css/site.css and /assets/fonts/* as static pass-through URLs
   in dist/index.html so Vite does not duplicate or rename preloaded fonts. */
const STATIC_SENTINEL = "https://static-passthrough.invalid";
const preserveStaticLinks = () => ({
  name: "preserve-static-links",
  transformIndexHtml: {
    order: "pre",
    handler(html) {
      return html.replace(
        /(href=")(\/assets\/(?:css\/site\.css(?:\?[^"]*)?|fonts\/[^"]+))(")/g,
        `$1${STATIC_SENTINEL}$2$3`,
      );
    },
  },
  closeBundle: undefined,
});

const restoreStaticLinks = () => ({
  name: "restore-static-links",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      return html.replaceAll(STATIC_SENTINEL, "");
    },
  },
});

export default defineConfig({
  publicDir: false,
  plugins: [preserveStaticLinks(), pruneUnusedKitCss(), vue(), restoreStaticLinks(), staticPassThrough()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    rollupOptions: {
      input: path.join(repoRoot, "index.html"),
    },
  },
});
