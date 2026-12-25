import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { copyStaticManifest } from "./scripts/lib/static-manifest.mjs";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const VIRTUAL_INPUT = path.join(repoRoot, "__vite_static_passthrough__.js");
const RESOLVED_VIRTUAL_ID = "\0static-pass-through";

/* Pass-through build for the plain-HTML baseline: Vite owns dist/ lifecycle
   without renaming or hashing assets/js/* or assets/css/*, so manual ?v=
   tokens and modulepreload contracts stay intact until the app rewrite. */
const staticPassThrough = () => {
  let outDir = path.join(repoRoot, "dist");
  return {
    name: "static-pass-through",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    resolveId(id) {
      if (id === VIRTUAL_INPUT || id === RESOLVED_VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_ID) return "export {};\n";
      return null;
    },
    generateBundle(_options, bundle) {
      for (const key of Object.keys(bundle)) delete bundle[key];
    },
    async writeBundle() {
      await copyStaticManifest(repoRoot, outDir);
    },
  };
};

export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    rollupOptions: {
      input: VIRTUAL_INPUT,
    },
  },
  plugins: [staticPassThrough()],
});
