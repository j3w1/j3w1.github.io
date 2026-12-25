/* Authoritative site data (content/site.json), dotfiles, and single-fetch
   runtime content index (/assets/data/content-index.json). */
import { computed, reactive, ref } from "vue";
import site from "../content/site.json";
import { COLLECTIONS, loadContentIndex } from "../assets/js/content-index.js";
import { IDENTITY, USER_AT_HOST } from "../assets/js/wm/defaults.js";

export { COLLECTIONS, site };
export const ORIGIN = site.site.origin;
export const HOST = USER_AT_HOST;
export const HOME = IDENTITY.home;
export const KERNEL = IDENTITY.kernel;
export const url = (href) => (href.startsWith("/") ? href : href);

export const projects = site.projects.entries.map((p, i) => ({
  ...p,
  number: String(i + 1).padStart(2, "0"),
  link: p.repository ? p.repository.replace("https://", "") : null,
  repo: p.repository ? "GitHub" : "Private / internal",
}));

const dot = import.meta.glob("../assets/data/dotfiles/*", {
  query: "?raw",
  import: "default",
  eager: true,
});
export const dotfile = (name) => dot[`../assets/data/dotfiles/${name}`];

export const contentState = reactive({
  loaded: false,
  unavailable: false,
  collections: {
    writing: [],
    books: [],
    photography: [],
  },
});

export const selectedSlugs = reactive({
  writing: "",
  books: "",
  photography: "",
});

let loadPromise = null;
export const ensureContentLoaded = () => {
  if (!loadPromise) {
    loadPromise = loadContentIndex().then((candidate) => {
      if (candidate?.collections) {
        for (const key of COLLECTIONS) {
          contentState.collections[key] = candidate.collections[key] ?? [];
        }
        contentState.unavailable = false;
      } else {
        contentState.unavailable = true;
      }
      contentState.loaded = true;
      contentTick.value += 1;
      return contentState;
    });
  }
  return loadPromise;
};

export const contentTick = ref(0);

export const writingEntries = computed(() => contentState.collections.writing);
export const bookEntries = computed(() => contentState.collections.books);
export const photoEntries = computed(() => contentState.collections.photography);

/* Exact header metadata line matching services/j3w1ctl-auth/src/site-pages.js
   so prerender.spec.js parity checks hold across desktop and entry pages. */
export const metaLine = (collection, entry) => {
  if (!entry) return "";
  if (collection === "writing") {
    return [entry.date, ...(entry.tags ?? [])].filter(Boolean).join(" · ");
  }
  if (collection === "photography") {
    return [entry.date, entry.location, entry.camera].filter(Boolean).join(" · ");
  }
  return [entry.author, entry.year, entry.status, entry.rating ? `${entry.rating}/5` : null]
    .filter(Boolean)
    .join(" · ");
};
