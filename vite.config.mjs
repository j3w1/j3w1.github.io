import path from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { copyStaticManifest } from "./scripts/lib/static-manifest.mjs";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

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

export default defineConfig({
  publicDir: false,
  plugins: [vue(), staticPassThrough()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    rollupOptions: {
      input: path.join(repoRoot, "index.html"),
    },
  },
});
