/* Reactive desktop state wrapping the site's pure tree, layout, command,
   session, and store modules behind one facade. */
import { computed, nextTick, reactive, ref, shallowRef, watch } from "vue";
import * as tree from "../assets/js/wm/tree.js";
import * as extra from "../assets/js/wm/tree-extras.js";
import { clampFloating, computeWorkspace, focusTarget, GEOMETRY } from "../assets/js/wm/layout.js";
import { commandList, runCommand } from "../assets/js/wm/commands.js";
import {
  defaultState,
  defaultWindowIds,
  reapplyResponsiveDefaults,
  WALLPAPERS,
} from "../assets/js/wm/defaults.js";
import {
  clearGreetFlag,
  endSession,
  LOCK_THRESHOLDS,
  prefs as sessionPrefs,
  shouldGreet,
  startSession,
} from "../assets/js/wm/session.js";
import { createSaver, load as loadStoredLayout } from "../assets/js/wm/store.js";
import { parseRoute, WORKSPACES } from "../assets/js/route.js";
import { ensureContentLoaded, HOST, selectedSlugs, site } from "./content.js";
import { applyI3Config, liveFiles, logEvent, walkVfs } from "./vfs.js";

export { WORKSPACES, WALLPAPERS };

const mqPhone = matchMedia("(max-width: 767px)");
const mqTouch = matchMedia("(pointer: coarse)");
const mqCalm = matchMedia("(prefers-reduced-motion: reduce)");

export const phone = ref(mqPhone.matches);
export const touch = ref(mqTouch.matches);
export const calm = ref(mqCalm.matches);
mqTouch.addEventListener?.("change", (e) => { touch.value = e.matches; });
mqCalm.addEventListener?.("change", (e) => { calm.value = e.matches; });

/* id -> [app, title, cmd, defaultWorkspace] */
const SITE_WINDOWS = {
  "home-terminal": ["term", `${HOST}: ~`, "urxvt", "home"],
  "home-files": ["files", "j3w1 — Thunar", "thunar ~", "home"],
  "writing-index": ["netrw", "writing/ — VIM", "vim writing/", "writing"],
  "writing-reader": ["reader", "[No Name] — VIM", "vim", "writing"],
  "projects-table": ["projects", "projects", "projects", "projects"],
  "projects-detail": ["project", "project detail", "project-detail", "projects"],
  "photography-files": ["photos", "photography — Thunar", "thunar photos", "photography"],
  "photography-viewer": ["photo", "photographs — ristretto", "ristretto", "photography"],
  "books-library": ["books", "library — calibre", "calibre", "books"],
  "books-notes": ["notes", "reading notes — calibre", "calibre-notes", "books"],
  "elsewhere-links": ["links", `${HOST}: ~/elsewhere`, "urxvt ~/elsewhere", "elsewhere"],
  "about-editor": ["about", "about.md — VIM", "vim about.md", "about"],
  "about-interests": ["interests", "interests.md — VIM", "vim interests.md", "about"],
};

const APPS = {
  urxvt: ["term", `${HOST}: ~`, "terminal", "urxvt"],
  neofetch: ["fetch", "fastfetch", "fastfetch system information", "fastfetch"],
  htop: ["htop", "htop", "processes", "htop"],
  cmatrix: ["matrix", "cmatrix", "matrix rain", "cmatrix"],
  feh: ["feh", "feh", "wallpaper picker", "feh"],
  conky: ["conky", "conky", "system panel", "conky"],
  ranger: ["ranger", "ranger", "3-column terminal file manager", "ranger"],
  man: ["man", "i3(1) — man", "manual help guide keys privacy accessibility", "man i3"],
  j3w1ctl: ["ctl", "j3w1ctl", "content", "j3w1ctl"],
};

export const windows = reactive({});
const seedAuthored = () => {
  Object.entries(SITE_WINDOWS).forEach(([id, [app, title, cmd, homeWs]]) => {
    windows[id] = { id, app, title, name: title, cmd, homeWs, spawned: false };
  });
};
seedAuthored();

const initLayoutState = () => {
  const defaults = defaultState({ mobile: phone.value });
  const saved = loadStoredLayout();
  const state = saved ? tree.validate(saved, defaultWindowIds(), defaults) : defaults;
  if (!WALLPAPERS.includes(state.wallpaper)) state.wallpaper = WALLPAPERS[0];
  reapplyResponsiveDefaults(state, { mobile: phone.value });
  return state;
};

let S = initLayoutState();
const save = createSaver(() => S);
let configEdited = false;
export const markConfigEdited = () => { configEdited = true; };

export const tick = shallowRef(0);
let lastSpawnedId = null;
export const active = ref("home");
export const area = reactive({ x: 0, y: 0, w: 0, h: 0 });
export const project = ref(site.projects.selected);
export const mode = ref("default");
export const curtain = ref(null); // boot | login | reboot | shutdown | suspend | hibernate
export const locked = ref(false);
export const ui = reactive({
  menu: false,
  switcher: false,
  help: false,
  power: false,
  prefix: ":",
  photo: -1,
  photoEntrySlug: "",
});

/* Mirror sessionPrefs (localStorage) alongside reactive UI prefs. */
export const prefs = reactive({
  get lock() { return sessionPrefs.lock; },
  set lock(v) { sessionPrefs.lock = v; },
  get boot() { return sessionPrefs.boot; },
  set boot(v) { sessionPrefs.boot = v; },
  get notify() { return sessionPrefs.notify; },
  set notify(v) { sessionPrefs.notify = v; },
  dnd: false,
  titleControls: true,
  picomDim: false,
  barPos: "top",
  focusFollowsMouse: false,
  defaultBorder: "normal",
});

export const urgent = reactive(new Set());
export const toasts = ref([]);
export const notifications = ref([]);
export const unread = ref(0);
export const said = ref("");
export const confocus = shallowRef(null);
export const workspaceLabels = reactive(Object.fromEntries(WORKSPACES.map((n) => [n, n])));
export const extraWorkspaces = ref([]); // [{ key, num }]
const sticky = new Set();
let previous = null;
let count = 0;
let toastId = 0;
let lastNormalToastAt = -Infinity;
const toastTimers = new Map();

export const allWorkspaces = computed(() => {
  tick.value;
  return [
    ...WORKSPACES.map((key, i) => ({ key, num: i + 1, label: workspaceLabels[key] ?? key, core: true })),
    ...extraWorkspaces.value.map((e) => ({ key: e.key, num: e.num, label: workspaceLabels[e.key] ?? e.key, core: false })),
  ];
});

const ensureWorkspace = (num, customLabel) => {
  if (num >= 1 && num <= WORKSPACES.length) return WORKSPACES[num - 1];
  if (num < 8 || num > 10) return null;
  const key = `ws${num}`;
  if (!S.workspaces[key]) {
    S.workspaces[key] = {
      name: key,
      root: tree.makeCon(phone.value ? "tabbed" : "splith", []),
      floating: [],
      killed: [],
      focused: null,
      fullscreen: null,
      focusMode: "tiling",
      userTouched: false,
    };
  }
  if (!extraWorkspaces.value.some((e) => e.key === key)) {
    extraWorkspaces.value = [...extraWorkspaces.value, { key, num }].sort((a, b) => a.num - b.num);
  }
  if (customLabel) workspaceLabels[key] = customLabel;
  else if (!workspaceLabels[key]) workspaceLabels[key] = String(num);
  return key;
};

const pruneExtra = () => {
  extraWorkspaces.value = extraWorkspaces.value.filter((e) => {
    const keep = e.key === active.value || (S.workspaces[e.key] && tree.allIds(S.workspaces[e.key]).length > 0);
    if (!keep) {
      const dead = S.workspaces[e.key];
      if (dead?.killed?.length) {
        for (const id of dead.killed) {
          const home = windows[id]?.homeWs;
          if (home && S.workspaces[home] && !S.workspaces[home].killed.includes(id)) {
            S.workspaces[home].killed.push(id);
          }
        }
      }
      delete S.workspaces[e.key];
      delete workspaceLabels[e.key];
    }
    return keep;
  });
};

const ws = () => S.workspaces[active.value];
export const announce = (text) => { said.value = text; };

const clearToastTimer = (id) => {
  const handle = toastTimers.get(id);
  if (handle) {
    clearTimeout(handle);
    toastTimers.delete(id);
  }
};

export const dismissToast = (id) => {
  clearToastTimer(id);
  toasts.value = toasts.value.filter((t) => t.id !== id);
};

const pad2 = (n) => String(n).padStart(2, "0");

/* Dunst semantics: max 4 visible, 400ms rate limit for distinct normal keys
   (same-key updates always succeed), default 2600ms timeout scaled 1.5x under
   prefers-reduced-motion, critical urgency stays until dismissed. */
export const notify = (
  title,
  { key = title, message = "", timeout = 2600, urgency = "normal", silent = false } = {},
) => {
  if (!prefs.notify && urgency !== "critical") return;
  const d = new Date();
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  notifications.value = [{ id: ++toastId, key, title, message, time, urgency }, ...notifications.value].slice(0, 30);
  unread.value += 1;
  if (prefs.dnd || silent) return;

  const existing = toasts.value.find((t) => t.key === key);
  const nowMs = Date.now();
  if (!existing && urgency !== "critical" && nowMs - lastNormalToastAt < 400) return;
  if (urgency !== "critical") lastNormalToastAt = nowMs;

  const effectiveTimeout =
    urgency === "critical"
      ? 0
      : timeout === 2600 && matchMedia("(prefers-reduced-motion: reduce)").matches
        ? Math.round(timeout * 1.5)
        : timeout;

  if (existing) {
    clearToastTimer(existing.id);
    existing.title = title;
    existing.message = message;
    existing.urgency = urgency;
    existing.id = toastId;
    if (effectiveTimeout > 0) {
      toastTimers.set(existing.id, setTimeout(() => dismissToast(existing.id), effectiveTimeout));
    }
    return;
  }

  const next = reactive({ id: toastId, key, title, message, urgency });
  while (toasts.value.length >= 4) {
    const evicted = toasts.value[0];
    clearToastTimer(evicted.id);
    toasts.value = toasts.value.slice(1);
  }
  toasts.value = [...toasts.value, next];
  if (effectiveTimeout > 0) {
    toastTimers.set(next.id, setTimeout(() => dismissToast(next.id), effectiveTimeout));
  }
};

const look = (get) => computed(() => (tick.value, get(S)));
export const bar = look((s) => s.bar);
export const labels = look((s) => s.barLabels);
export const wallpaper = look((s) => s.wallpaper);
export const focused = computed(() => (tick.value, ws()?.focused ?? null));
export const counts = computed(() => {
  tick.value;
  return Object.fromEntries(
    allWorkspaces.value.map((w) => [w.key, S.workspaces[w.key] ? tree.allIds(S.workspaces[w.key]).length : 0]),
  );
});
export const scratchpad = computed(() => (
  tick.value,
  S.scratchpad.map((n) => ({ id: n.id, title: windows[n.id]?.title ?? n.id }))
));

/* Sync runtime attributes and CSS tokens to <html> so CSS and tests agree. */
export const syncDocumentChrome = () => {
  const html = document.documentElement;
  html.dataset.wallpaper = S.wallpaper;
  html.dataset.bar = S.bar;
  html.classList.toggle("wm-mode-active", mode.value !== "default");
  html.classList.toggle("wm-greeting", Boolean(curtain.value));
  if (S.gaps.inner !== null) html.style.setProperty("--gaps-inner", `${S.gaps.inner}px`);
  else html.style.removeProperty("--gaps-inner");
  if (S.gaps.outer !== null) html.style.setProperty("--gaps-outer", `${S.gaps.outer}px`);
  else html.style.removeProperty("--gaps-outer");
};

/* Conky reserves its own right-docked strip (zero overlap with tiled tiles). */
export const dock = ref(null);
export const DOCK = 264;

const gaps = () => ({
  gapInner: S.gaps.inner ?? (phone.value ? 8 : 14),
  gapOuter: S.gaps.outer ?? -2,
});

const bounds = () => {
  const strip = dock.value && !phone.value ? DOCK + gaps().gapInner + gaps().gapOuter : 0;
  return { x: 0, y: 0, w: Math.max(0, area.w - strip), h: Math.max(0, area.h) };
};

export const layout = computed(() => {
  tick.value;
  const w = ws();
  if (!w || area.w <= 0 || area.h <= 0) {
    return { tiles: new Map(), floats: new Map(), decos: [], gutters: [], bare: new Set(), order: [], full: null, tabIds: new Map() };
  }
  const tabHeight = phone.value ? 42 : 26;
  const out = computeWorkspace(w, bounds(), {
    ...GEOMETRY,
    tabHeight,
    stackRow: 22,
    smartGaps: !dock.value,
    ...gaps(),
  });
  out.bare = new Set();
  out.tabIds = new Map();
  for (const deco of out.decos) {
    const con = tree.findCon(w.root, deco.conId);
    deco.tabs.forEach((tab) => {
      if (con.children[tab.childIndex].type === "win") out.bare.add(tab.id);
      out.tabIds.set(tab.id, `tab-${deco.conId}-${tab.id}`);
    });
    deco.focused = tree.leafIds(con).includes(w.focused);
  }
  if (phone.value) {
    out.floats.forEach((r) => {
      r.x = tree.clamp(r.x, 0, Math.max(0, area.w - r.w));
      r.y = tree.clamp(r.y, 0, Math.max(0, area.h - r.h));
    });
  }
  const con = extra.focusedCon(w);
  confocus.value = con ? con.rect : null;
  out.order = w.floating.map((n) => n.id);
  out.full = w.fullscreen;
  return out;
});

/* Map every window id to the workspace layer that owns it right now. */
export const workspaceWindows = (wsKey) => {
  tick.value;
  const w = S.workspaces[wsKey];
  if (!w) return [];
  const liveIds = new Set(tree.allIds(w));
  const result = [];
  for (const id of liveIds) {
    if (windows[id]) result.push(windows[id]);
  }
  /* Keep authored windows whose home is wsKey mounted (hidden via v-show) if
     killed or in scratchpad so DOM content-hook uniqueness stays 1:1. */
  for (const win of Object.values(windows)) {
    if (win.spawned || liveIds.has(win.id)) continue;
    const elsewhere = Object.keys(S.workspaces).some(
      (k) => k !== wsKey && tree.allIds(S.workspaces[k]).includes(win.id),
    );
    if (!elsewhere && win.homeWs === wsKey) result.push(win);
  }
  return result;
};

export const leaf = (id) => (tick.value, ws() ? tree.leafFor(ws(), id) : null);
export const isSticky = (id) => (tick.value, sticky.has(id));

const paint = (toast) => {
  tick.value += 1;
  syncDocumentChrome();
  if (toast) {
    notify(toast, { key: "wm" });
    announce(toast);
  }
  return true;
};

const touchWs = () => {
  if (ws()) ws().userTouched = true;
};

const act = (ok, toast) => {
  if (!ok) return false;
  touchWs();
  save();
  return paint(toast);
};

export const grab = () =>
  nextTick(() => {
    const id = ws()?.focused;
    const el = id ? document.querySelector(`[data-wm-window="${id}"]`) : null;
    const visible = el && !el.hidden && getComputedStyle(el).display !== "none";
    (visible ? el : document.querySelector(`#${active.value}`))?.focus({ preventScroll: true });
  });

const steer = (ok, toast) => {
  const r = act(ok, toast);
  if (r) grab();
  return r;
};

const goKey = (key, { updateHash = true } = {}) => {
  if (!S.workspaces[key]) return;
  if (updateHash) {
    const hash = `#${key}`;
    if (location.hash !== hash) location.hash = hash;
  }
  if (active.value !== key) open(key);
};

const go = (index, customLabel) => {
  const key = ensureWorkspace(index, customLabel);
  if (key) goKey(key);
};

const open = (name) => {
  if (!S.workspaces[name] || name === active.value) return;
  const from = ws();
  previous = active.value;
  extra.clearConFocus(from);
  for (const id of sticky) {
    const node = tree.floatingNode(from, id);
    if (!node) continue;
    from.floating.splice(from.floating.indexOf(node), 1);
    if (from.focused === id) from.focused = tree.leafIds(from.root)[0] ?? null;
    S.workspaces[name].floating.push(node);
  }
  active.value = name;
  urgent.delete(name);
  pruneExtra();
  const label = workspaceLabels[name] ?? name;
  document.title = `${label} — ${site.site.name}`;
  logEvent("i3[904]", `Switched workspace to ${label}`);
  announce(`workspace ${label}`);
  paint();
  grab();
};

export const route = () => {
  const raw = location.hash.replace(/^#/, "");
  if (/^ws(8|9|10)$/.test(raw)) {
    const key = ensureWorkspace(Number(raw.slice(2)));
    if (key) open(key);
    return;
  }
  const r = parseRoute(location.hash);
  let focusedEntry = false;
  if (r.workspace && ["writing", "books", "photography"].includes(r.workspace)) {
    if (r.slug) {
      selectedSlugs[r.workspace] = r.slug;
      const targetWin =
        r.workspace === "writing"
          ? "writing-reader"
          : r.workspace === "photography"
            ? "photography-viewer"
            : "books-notes";
      tree.setFocus(S.workspaces[r.workspace], targetWin);
      focusedEntry = true;
    }
  }
  const targetWs = r.workspace ?? "home";
  if (targetWs === active.value) {
    if (focusedEntry) {
      paint();
      grab();
    }
    return;
  }
  open(targetWs);
};
addEventListener("hashchange", route);

mqPhone.addEventListener?.("change", (e) => {
  phone.value = e.matches;
  reapplyResponsiveDefaults(S, { mobile: e.matches });
  paint();
});

const closeSpawned = () => {
  Object.values(windows)
    .filter((w) => w.spawned)
    .forEach((w) => {
      Object.keys(S.workspaces).forEach((n) => tree.detachLeaf(S.workspaces[n], w.id));
      delete windows[w.id];
    });
  S.scratchpad = S.scratchpad.filter((n) => windows[n.id]);
  dock.value = null;
  sticky.clear();
  pruneExtra();
};

const title = () => windows[ws()?.focused]?.name ?? "window";

export const wm = {
  setLayout: (name) => {
    const con = extra.focusedCon(ws());
    logEvent("i3[904]", `layout ${name}`);
    if (con) return steer(con.layout !== name && ((con.layout = name), true), `layout ${name}`);
    return steer(ws().focused && tree.setLayout(ws(), ws().focused, name), `layout ${name}`);
  },
  toggleSplit: () => {
    const con = extra.focusedCon(ws());
    logEvent("i3[904]", "layout toggle split");
    if (con) {
      con.layout = tree.axisOf(con.layout) === "h" ? "splitv" : "splith";
      return steer(true, "toggle split");
    }
    return steer(ws().focused && tree.toggleSplit(ws(), ws().focused), "toggle split");
  },
  split: (o) => {
    logEvent("i3[904]", `split ${o}`);
    return steer(ws().focused && tree.split(ws(), ws().focused, o), `split ${o}`);
  },
  toggleFullscreen: () =>
    steer(
      ws().focused && tree.toggleFullscreen(ws(), ws().focused),
      ws().fullscreen ? "fullscreen" : "fullscreen off",
    ),
  exitFullscreen: () => (ws().fullscreen ? ((ws().fullscreen = null), save(), paint("fullscreen off")) : false),
  kill() {
    const con = extra.focusedCon(ws());
    if (con) {
      const ids = tree.leafIds(con);
      extra.clearConFocus(ws());
      ids.forEach((id) => {
        tree.setFocus(ws(), id);
        wm.kill();
      });
      return true;
    }
    const id = ws().focused;
    if (!id) return false;
    const name = title();
    sticky.delete(id);
    if (windows[id]?.spawned) {
      tree.detachLeaf(ws(), id);
      delete windows[id];
    } else {
      tree.killLeaf(ws(), id);
    }
    logEvent("i3[904]", `Closed window ${name}`);
    return steer(true, `kill ${name}`);
  },
  killWindow(id, { silent = false } = {}) {
    if (dock.value === id) {
      dock.value = null;
      return paint(silent ? "" : "conky closed");
    }
    if (S.scratchpad.some((n) => n.id === id)) {
      S.scratchpad = S.scratchpad.filter((n) => n.id !== id);
      if (windows[id]?.spawned) delete windows[id];
      save();
      return paint(silent ? "" : `kill ${id}`);
    }
    const name = Object.keys(S.workspaces).find((n) => tree.allIds(S.workspaces[n]).includes(id));
    if (!name) return false;
    if (silent) {
      sticky.delete(id);
      if (windows[id]?.spawned) {
        tree.detachLeaf(S.workspaces[name], id);
        delete windows[id];
      } else {
        tree.killLeaf(S.workspaces[name], id);
      }
      paint();
      return true;
    }
    goKey(name);
    tree.setFocus(ws(), id);
    return wm.kill();
  },
  toggleFloating: () => {
    const was = tree.floatingNode(ws(), ws().focused);
    return steer(ws().focused && tree.toggleFloating(ws(), ws().focused, bounds()), was ? "tiling" : "floating");
  },
  placeFloating(id, rect) {
    if (ws().fullscreen === id) ws().fullscreen = null;
    if (!tree.floatingNode(ws(), id)) {
      tree.setFocus(ws(), id);
      if (!tree.toggleFloating(ws(), id, bounds())) return false;
    }
    tree.floatingNode(ws(), id).floatRect = clampFloating(rect, bounds());
    tree.raiseFloating(ws(), id);
    return act(true);
  },
  tileAt(id, targetId, zone) {
    if (!id || !targetId || id === targetId) return false;
    const w = ws();
    const tFound = tree.findLeaf(w.root, targetId);
    if (!tFound) return false;
    const node = tree.detachLeaf(w, id);
    if (!node) return false;
    w.fullscreen = null;
    const target = tree.findLeaf(w.root, targetId);
    if (!target) {
      tree.insertChild(w.root, node, w.root.children.length);
      tree.normalize(w.root);
      tree.setFocus(w, id);
      return steer(true, "tiled");
    }
    if (zone === "center") {
      if (target.parent.layout === "tabbed") {
        tree.insertChild(target.parent, node, target.index + 1);
      } else {
        const share = target.node.percent ?? 0.5;
        const wrap = tree.makeCon("tabbed", [target.node, node], share);
        wrap.focus = 1;
        target.parent.children[target.index] = wrap;
      }
      tree.normalize(w.root);
      tree.setFocus(w, id);
      logEvent("i3[904]", `Tabbed ${id} with ${targetId}`);
      return steer(true, "tabbed container");
    }
    const orient = zone === "left" || zone === "right" ? "splith" : "splitv";
    const before = zone === "left" || zone === "top";
    if (target.parent.layout === orient) {
      tree.insertChild(target.parent, node, before ? target.index : target.index + 1);
    } else {
      const share = target.node.percent ?? 0.5;
      target.node.percent = 0.5;
      node.percent = 0.5;
      const wrap = tree.makeCon(orient, before ? [node, target.node] : [target.node, node], share);
      target.parent.children[target.index] = wrap;
    }
    tree.normalize(w.root);
    tree.setFocus(w, id);
    logEvent("i3[904]", `Tiled ${id} ${zone} of ${targetId}`);
    return steer(true, `tiled ${zone}`);
  },
  focusWindow(id, move = true) {
    if (S.scratchpad.some((n) => n.id === id)) {
      const idx = S.scratchpad.findIndex((n) => n.id === id);
      if (idx > 0) S.scratchpad.unshift(...S.scratchpad.splice(idx, 1));
      return wm.scratchpadShow();
    }
    const owner = Object.keys(S.workspaces).find((n) => tree.allIds(S.workspaces[n]).includes(id));
    if (!owner) return false;
    if (owner !== active.value) goKey(owner);
    extra.clearConFocus(ws());
    tree.setFocus(ws(), id);
    tree.raiseFloating(ws(), id);
    paint();
    if (move) grab();
    return true;
  },
  /* Intentionally does NOT set userTouched so tapping a tab on phone never
     freezes responsive desktop defaults on resize. */
  focusTab(conId, index, id, move = true) {
    const con = tree.findCon(ws().root, conId);
    if (con) con.focus = index;
    return wm.focusWindow(id, move);
  },
  focus(direction) {
    extra.clearConFocus(ws());
    const best = focusTarget(layout.value, ws().focused, direction);
    if (best) return wm.focusWindow(best);
    const ok = tree.stepTabular(ws(), direction);
    paint();
    if (ok) grab();
    return ok;
  },
  move(direction) {
    const node = tree.floatingNode(ws(), ws().focused);
    if (!node) return steer(ws().focused && tree.moveLeaf(ws(), ws().focused, direction), `move ${direction}`);
    const step = { left: [-24, 0], right: [24, 0], up: [0, -24], down: [0, 24] }[direction];
    node.floatRect = clampFloating(
      { ...node.floatRect, x: node.floatRect.x + step[0], y: node.floatRect.y + step[1] },
      bounds(),
    );
    return act(true);
  },
  resize(direction, ppt) {
    const node = tree.floatingNode(ws(), ws().focused);
    if (!node) return act(ws().focused && tree.resizeLeaf(ws(), ws().focused, direction, ppt));
    const by = ppt * 4;
    const d = { left: [-by, 0], right: [by, 0], up: [0, -by], down: [0, by] }[direction];
    node.floatRect = clampFloating(
      { ...node.floatRect, w: node.floatRect.w + d[0], h: node.floatRect.h + d[1] },
      bounds(),
    );
    return act(true);
  },
  resizeSet: (w, h) => act(extra.resizeFloatingTo(ws(), ws().focused, w, h)),
  centerFloating: () => act(extra.centreFloating(ws(), ws().focused, bounds())),
  toggleFocusMode() {
    if (!ws().floating.length) return false;
    const pool = ws().focusMode === "floating" ? tree.leafIds(ws().root) : ws().floating.map((n) => n.id);
    tree.setFocus(ws(), pool.at(-1));
    return steer(true, `focus ${ws().focusMode}`);
  },
  focusParent() {
    const con = extra.focusParent(ws());
    if (!con) return false;
    const n = tree.leafIds(con).length;
    tick.value += 1;
    syncDocumentChrome();
    announce(`container of ${n} windows focused`);
    return true;
  },
  focusChild: () => (extra.focusChild(ws()) ? paint("focus child") : false),
  dragGutter(gutter, shares, delta) {
    const con = tree.findCon(ws().root, gutter.conId);
    const span = gutter.orientation === "h" ? con.rect.w : con.rect.h;
    const min = GEOMETRY.minPx / span;
    const by = Math.max(min - shares[0], Math.min(delta / span, shares[1] - min));
    con.children[gutter.index].percent = shares[0] + by;
    con.children[gutter.index + 1].percent = shares[1] - by;
    return act(true);
  },
  shares: (g) => {
    const con = tree.findCon(ws().root, g.conId);
    return [con.children[g.index].percent, con.children[g.index + 1].percent];
  },
  scratchpadMove: () => steer(ws().focused && tree.moveToScratchpad(S, ws(), ws().focused), "to scratchpad"),
  scratchpadShow() {
    if (!tree.showScratchpad(S, ws(), bounds())) {
      notify("scratchpad is empty", { key: "scratchpad" });
      return false;
    }
    return steer(true, "scratchpad");
  },
  moveWindowToWorkspace(id, targetKey, { follow = false } = {}) {
    if (!id || !targetKey || !S.workspaces[targetKey] || targetKey === active.value) return false;
    if (!tree.moveToWorkspace(S, id, active.value, targetKey)) return false;
    S.workspaces[targetKey].userTouched = true;
    const label = workspaceLabels[targetKey] ?? targetKey;
    logEvent("i3[904]", `Moved ${id} to workspace ${label}`);
    act(true, `move to ${label}`);
    if (follow) goKey(targetKey);
    else {
      urgent.add(targetKey);
      grab();
    }
    return true;
  },
  moveToWorkspaceIndex(index, { follow } = {}) {
    const to = ensureWorkspace(index);
    const id = ws().focused;
    if (!to || !id) return false;
    return wm.moveWindowToWorkspace(id, to, { follow });
  },
  moveToWorkspaceBackAndForth: () =>
    previous && S.workspaces[previous]
      ? wm.moveWindowToWorkspace(ws().focused, previous, { follow: true })
      : false,
  requestWorkspace(index, customLabel) {
    const key = ensureWorkspace(index, customLabel);
    if (!key) return false;
    if (key === active.value) return wm.workspaceBackAndForth();
    goKey(key);
    return true;
  },
  workspaceBackAndForth: () => (previous && S.workspaces[previous] ? (goKey(previous), true) : false),
  stepWorkspace(step) {
    const list = allWorkspaces.value;
    const i = list.findIndex((w) => w.key === active.value) + step;
    if (!list[i]) return false;
    goKey(list[i].key);
    if (touch.value) notify(`workspace ${list[i].num}:${list[i].label}`, { key: "workspace" });
    return true;
  },
  openWorkspace: (name) => {
    const match = allWorkspaces.value.find((w) => w.key === name || w.label === name);
    if (match) goKey(match.key);
  },
  renameWorkspace(newName) {
    const clean = String(newName ?? "").trim().replace(/[^\w\-.:/ ]+/g, "").slice(0, 24);
    if (!clean) return false;
    workspaceLabels[active.value] = clean;
    document.title = `${clean} — ${site.site.name}`;
    logEvent("i3[904]", `Renamed workspace to ${clean}`);
    return paint(`workspace renamed to ${clean}`);
  },
  openRoute: (r) => {
    location.hash = `#${r}`;
    route();
  },
  restoreAll: () => {
    const done = WORKSPACES.filter((n) => tree.restoreKilled(S.workspaces[n]));
    return done.length ? steer(true, "restore") : false;
  },
  restart() {
    closeSpawned();
    seedAuthored();
    S = defaultState({ mobile: phone.value });
    for (const key of Object.keys(workspaceLabels)) {
      if (!WORKSPACES.includes(key)) delete workspaceLabels[key];
    }
    WORKSPACES.forEach((n) => { workspaceLabels[n] = n; });
    extraWorkspaces.value = [];
    if (!WORKSPACES.includes(active.value)) {
      active.value = "home";
      if (location.hash !== "#home") {
        history.replaceState(null, "", "#home");
      }
      document.title = `${workspaceLabels.home} — ${site.site.name}`;
    }
    if (previous && !WORKSPACES.includes(previous)) previous = null;
    Object.assign(prefs, {
      titleControls: true,
      picomDim: false,
      barPos: "top",
      focusFollowsMouse: false,
      defaultBorder: "normal",
    });
    save();
    logEvent("i3[904]", "Restarted i3 in place");
    return steer(true, "restart i3 inplace") && ((ws().userTouched = false), true);
  },
  reload() {
    const applied = configEdited ? applyI3Config(liveFiles[".config/i3/config"], wm) : [];
    logEvent("i3[904]", `Reloaded ~/.config/i3/config (${applied.length} directives)`);
    tick.value += 1;
    syncDocumentChrome();
    const summary = applied.length
      ? `configuration reloaded (${applied.slice(0, 3).join(", ")})`
      : "configuration reloaded";
    notify(summary, { key: "wm" });
    announce(summary);
    return true;
  },
  gaps(args, { silent = false } = {}) {
    const [which, , verb, amount] = args.length === 4 ? args : [args[0], "all", args[1], args[2]];
    const by = Number.parseInt(amount, 10);
    if (!["inner", "outer"].includes(which) || !["set", "plus", "minus"].includes(verb) || !Number.isFinite(by)) {
      return false;
    }
    const cur = which === "inner" ? gaps().gapInner : gaps().gapOuter;
    S.gaps[which] = tree.clamp(
      verb === "set" ? by : cur + (verb === "plus" ? by : -by),
      which === "inner" ? 0 : -20,
      80,
    );
    save();
    return paint(silent ? "" : `gaps ${which} ${S.gaps[which]}`);
  },
  setBarMode(m) {
    S.bar = m === "toggle" ? (S.bar === "hide" ? "dock" : "hide") : m;
    if (!["hide", "dock"].includes(S.bar)) return false;
    save();
    return paint(`bar mode ${S.bar}`);
  },
  setBarLabels(l, { silent = false } = {}) {
    if (!["zh", "en"].includes(l)) return false;
    S.barLabels = l;
    save();
    return paint(silent ? "" : `bar labels ${l}`);
  },
  setBarPosition(pos, { silent = false } = {}) {
    const next = pos === "toggle" ? (prefs.barPos === "top" ? "bottom" : "top") : pos;
    if (!["top", "bottom"].includes(next)) return false;
    prefs.barPos = next;
    logEvent("i3bar[912]", `bar position ${next}`);
    return paint(silent ? "" : `bar position ${next}`);
  },
  setTitleControls(val, { silent = false } = {}) {
    const next = val === "toggle" ? !prefs.titleControls : /^(on|yes|true|1)$/i.test(String(val));
    prefs.titleControls = next;
    logEvent("i3[904]", `title_controls ${next ? "on" : "off"}`);
    return paint(silent ? "" : `title_controls ${next ? "on" : "off"}`);
  },
  setPicomDim(val, { silent = false } = {}) {
    const next = val === "toggle" ? !prefs.picomDim : /^(on|yes|true|1)$/i.test(String(val));
    prefs.picomDim = next;
    logEvent("picom[940]", `inactive-dim ${next ? "0.22 (on)" : "0.0 (off)"}`);
    return paint(silent ? "" : `picom dim ${next ? "on" : "off"}`);
  },
  setFocusFollowsMouse(val, { silent = false } = {}) {
    const next = val === "toggle" ? !prefs.focusFollowsMouse : /^(on|yes|true|1)$/i.test(String(val));
    prefs.focusFollowsMouse = next;
    logEvent("i3[904]", `focus_follows_mouse ${next ? "yes" : "no"}`);
    return paint(silent ? "" : `focus_follows_mouse ${next ? "on" : "off"}`);
  },
  setDefaultBorder(style) {
    if (!["normal", "pixel", "none"].includes(style)) return false;
    prefs.defaultBorder = style;
    Object.values(S.workspaces).forEach((w) => {
      tree.leafIds(w.root).forEach((id) => {
        const l = tree.leafFor(w, id);
        if (l) l.border = style;
      });
    });
    save();
    return paint();
  },
  setBorder(style, width) {
    const node = tree.leafFor(ws(), ws().focused);
    const all = ["normal", "pixel", "none"];
    if (!node) return false;
    const next = style === "toggle" ? all[(all.indexOf(node.border ?? "normal") + 1) % 3] : style;
    if (!all.includes(next)) return false;
    node.border = next;
    save();
    return paint(`Border set to ${next === "pixel" ? `pixel ${width ?? 1}` : next}`);
  },
  setSticky(action) {
    const id = ws().focused;
    const on = action === "toggle" ? !sticky.has(id) : action === "enable";
    if (!id) return false;
    if (on && !windows[id]?.spawned) {
      notify("sticky: site windows stay on their workspace", { key: "sticky" });
      return false;
    }
    if (on && !tree.floatingNode(ws(), id)) tree.toggleFloating(ws(), id, bounds());
    if (on) sticky.add(id);
    else sticky.delete(id);
    return paint(on ? "sticky on" : "sticky off");
  },
  mark(name) {
    if (!name || !extra.setMark(S, active.value, ws().focused, name)) return false;
    save();
    return paint(`mark ${name}`);
  },
  unmark(name) {
    if (!extra.unmark(S, active.value, ws().focused, name)) return false;
    save();
    return paint("unmark");
  },
  focusMark(name) {
    const f = extra.findMark(S, name);
    if (!f) return false;
    goKey(f.wsName);
    return wm.focusWindow(f.leaf.id);
  },
  swapWith(name) {
    const f = extra.findMark(S, name);
    return f && f.wsName === active.value
      ? steer(extra.swapLeaves(ws(), ws().focused, f.leaf.id), `swap ${name}`)
      : false;
  },
  setWallpaper(name, { silent = false } = {}) {
    if (!WALLPAPERS.includes(name)) return false;
    S.wallpaper = name;
    save();
    return paint(silent ? "" : `wallpaper ${name}`);
  },
  wallpaper: () => S.wallpaper,
  activeIsEmpty: () => tree.allIds(ws()).length === 0,
  processList: () => (
    tick.value,
    [
      ...allWorkspaces.value.flatMap((w) =>
        tree.allIds(S.workspaces[w.key]).map((id) => ({
          id,
          title: windows[id]?.title ?? id,
          cmd: windows[id]?.cmd ?? id,
          ws: `${w.num}:${w.label}`,
          hidden: w.key !== active.value,
          focused: w.key === active.value && ws().focused === id,
        })),
      ),
      ...S.scratchpad.map((n) => ({
        id: n.id,
        title: windows[n.id]?.title ?? n.id,
        cmd: windows[n.id]?.cmd ?? n.id,
        ws: "scratchpad",
        hidden: true,
        focused: false,
      })),
      ...(dock.value ? [{ id: dock.value, title: "conky", cmd: "conky", ws: "dock", hidden: false, focused: false }] : []),
    ]
  ),
  treeDump() {
    tick.value;
    const rows = [];
    let pid = 1000;
    const walkNode = (node, prefix, last, wsHidden, wsFocused) => {
      const branch = prefix + (last ? "└─ " : "├─ ");
      if (node.type === "win") {
        const w = windows[node.id];
        rows.push({
          id: node.id,
          pid: String(pid++),
          user: "j3w1",
          state: wsHidden ? "S" : "R",
          cmd: `${branch}${w?.cmd ?? node.id}`,
          isWin: true,
          focused: !wsHidden && wsFocused === node.id,
        });
        return;
      }
      rows.push({
        id: `con-${node.id}`,
        pid: String(pid++),
        user: "i3",
        state: wsHidden ? "S" : "R",
        cmd: `${branch}[${node.layout}]`,
        isWin: false,
      });
      const nextPrefix = prefix + (last ? "   " : "│  ");
      node.children.forEach((ch, i) => walkNode(ch, nextPrefix, i === node.children.length - 1, wsHidden, wsFocused));
    };
    for (const w of allWorkspaces.value) {
      const state = S.workspaces[w.key];
      if (!state) continue;
      const hidden = w.key !== active.value;
      rows.push({
        id: `ws-${w.key}`,
        pid: String(pid++),
        user: "i3",
        state: hidden ? "S" : "R",
        cmd: `ws ${w.num}:${w.label}`,
        isWin: false,
      });
      walkNode(state.root, " ", state.floating.length === 0, hidden, state.focused);
      state.floating.forEach((f, i) => {
        const win = windows[f.id];
        rows.push({
          id: f.id,
          pid: String(pid++),
          user: "j3w1",
          state: hidden ? "S" : "R",
          cmd: ` ${i === state.floating.length - 1 ? "└─ " : "├─ "}[float] ${win?.cmd ?? f.id}`,
          isWin: true,
        });
      });
    }
    if (dock.value) rows.push({ id: dock.value, pid: String(pid++), user: "j3w1", state: "R", cmd: "dock └─ conky", isWin: true });
    return rows;
  },
  allWindows: () => wm.processList().filter((p) => p.ws !== "dock"),
  openFile(path) {
    const hit = walkVfs([], path);
    if (!hit || hit.node.dir) return false;
    const key = hit.key;
    const existing = Object.values(windows).find((w) => w.app === "vimfile" && w.file === key);
    if (existing) return wm.focusWindow(existing.id);
    const id = `vim-${++count}`;
    const shortName = key.split("/").at(-1);
    windows[id] = {
      id,
      app: "vimfile",
      spawnApp: "vim",
      title: `${shortName} — VIM`,
      name: `${shortName} — VIM`,
      cmd: `vim ${key}`,
      file: key,
      spawned: true,
    };
    ws().fullscreen = null;
    const leafNode = tree.makeLeaf(id);
    if (prefs.defaultBorder !== "normal") leafNode.border = prefs.defaultBorder;
    tree.insertChild(ws().root, leafNode, ws().root.children.length);
    tree.normalize(ws().root);
    tree.setFocus(ws(), id);
    logEvent("vim[1102]", `Opened ${key}`);
    return steer(true, `vim ${shortName}`);
  },
  spawn(app) {
    if (!APPS[app]) return false;
    if (app === "j3w1ctl") {
      const existing = Object.values(windows).find((w) => w.app === "ctl");
      if (existing) {
        wm.focusWindow(existing.id);
        return true;
      }
    }
    const [view, text, , cmd] = APPS[app];
    const id = `${app}-${++count}`;
    if (app === "conky" && dock.value) {
      dock.value = null;
      logEvent("conky[980]", "Stopped conky");
      return paint("conky closed");
    }
    if (app === "conky" && !phone.value) {
      dock.value = id;
      logEvent("conky[980]", "Started conky dock");
      return paint("exec conky");
    }
    windows[id] = { id, app: view, spawnApp: app, title: text, name: text, cmd, spawned: true };
    lastSpawnedId = id;
    ws().fullscreen = null;
    const leafNode = tree.makeLeaf(id);
    if (prefs.defaultBorder !== "normal") leafNode.border = prefs.defaultBorder;
    tree.insertChild(ws().root, leafNode, ws().root.children.length);
    tree.normalize(ws().root);
    tree.setFocus(ws(), id);
    logEvent("i3[904]", `Spawned ${cmd}`);
    return steer(true, `exec ${app}`);
  },
  runCommand: (text) => runCommand(wm, ctx, text),
  commands: () => commandList(wm, ctx),
  openLauncher: (prefix = ":") => {
    ui.prefix = prefix;
    ui.menu = true;
  },
  openSwitcher: () => { ui.switcher = true; },
  closeNotifications() {
    for (const id of [...toastTimers.keys()]) clearToastTimer(id);
    toasts.value = [];
  },
  clearHistory() {
    notifications.value = [];
    unread.value = 0;
    wm.closeNotifications();
  },
  setDnd(val = "toggle") {
    const next = val === "toggle" ? !prefs.dnd : /^(true|on|yes|1)$/i.test(String(val));
    prefs.dnd = next;
    logEvent("dunst[922]", `Do Not Disturb ${next ? "enabled" : "disabled"}`);
    if (!next) notify("dunst: notifications resumed", { key: "dnd" });
    else {
      wm.closeNotifications();
      announce("Do Not Disturb enabled");
    }
    return true;
  },
  historyPop() {
    const item = notifications.value[0];
    if (!item) return false;
    notify(item.title, { key: `pop-${Date.now()}`, message: item.message || item.time, timeout: 4000 });
    return true;
  },
  notify: (summary, message) => notify(summary, { key: `app-${summary}`, message, timeout: 10000 }),
  logout() {
    endSession();
    notify("logging out", { key: "session" });
    logEvent("lightdm[812]", "Session logout requested");
    curtain.value = "login";
    return true;
  },
  power(action) {
    ui.power = false;
    if (action === "lock") {
      notify("i3lock", { key: "lock" });
      logEvent("i3lock[990]", "Screen locked");
      locked.value = true;
      return true;
    }
    if (action === "logout" || action === "exit") return wm.logout();
    if (action === "switch_user") {
      curtain.value = "login";
      return true;
    }
    if (action === "restart") return wm.restart();
    if (!["reboot", "shutdown", "suspend", "hibernate"].includes(action)) return false;

    import("./wm/power.js")
      .then(({ getPowerPlan }) => {
        const plan = getPowerPlan(action);
        if (!plan) return;
        notify(`i3exit ${action}`, { key: "exec" });
        logEvent("systemd[1]", `Initiating ${action}`);
        if (plan.endSession) {
          endSession();
          closeSpawned();
          wm.closeNotifications();
          paint();
        }
        if (plan.lock) locked.value = true;
        curtain.value = action;
      })
      .catch(() => {
        notify(`${action}: power management unavailable`, { key: "power", urgency: "critical" });
      });
    return true;
  },
};

const ctx = {
  workspaces: WORKSPACES,
  apps: Object.keys(APPS).filter((n) => n !== "j3w1ctl"),
  appLabel: (n) => APPS[n][2],
  wallpapers: WALLPAPERS,
  onWorkspaceRequest: go,
  keys: () => ({ setMode }),
  lock: () => ({ lock: () => wm.power("lock"), reschedule: idle }),
  showGreeter: (m) => { curtain.value = m; },
  openCms: () => wm.spawn("j3w1ctl"),
  openWiki: () => window.open("/wiki/", "_blank", "noopener"),
  prefs,
  dunst: { notify: (t, o) => notify(t, o) },
  announce,
};

export const MODE_PROMPTS = {
  resize: "resize",
  system: "(l)ock, (e)xit, switch_(u)ser, (s)uspend, (h)ibernate, (r)eboot, (Shift+s)hutdown",
  gaps: "Gaps: (o) outer, (i) inner",
  "gaps inner": "Inner Gaps: +|-|0 (local), Shift + +|-|0 (global)",
  "gaps outer": "Outer Gaps: +|-|0 (local), Shift + +|-|0 (global)",
};

export const MODES = {
  resize: [["h", "", " ←"], ["j", "", " ↓"], ["k", "", " ↑"], ["l", "", " →"], ["Escape", "", " done"]],
  system: [["l", "", "ock"], ["e", "", "xit"], ["u", "switch_", "ser"], ["s", "", "uspend"], ["h", "", "ibernate"], ["r", "", "eboot"], ["S", "", "hutdown"], ["Escape", "", " leave"]],
  gaps: [["o", "", "uter"], ["i", "", "nner"], ["Escape", "", " leave"]],
  "gaps inner": [["+", "", " larger"], ["-", "", " smaller"], ["0", "", " none"], ["Escape", "", " leave"]],
  "gaps outer": [["+", "", " larger"], ["-", "", " smaller"], ["0", "", " none"], ["Escape", "", " leave"]],
};

export const setMode = (next) => {
  if (next !== "default" && !MODES[next]) return false;
  mode.value = next;
  syncDocumentChrome();
  logEvent("i3[904]", `Binding mode -> ${next}`);
  announce(`${next} mode`);
  return true;
};

export const busy = () =>
  Boolean(curtain.value || locked.value || ui.menu || ui.switcher || ui.help || ui.photo >= 0);

let idleTimer = 0;
export function idle() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = 0;
  }
  const ms = LOCK_THRESHOLDS[prefs.lock] ?? 0;
  if (!ms) return;
  if (matchMedia("(pointer: coarse)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (document.visibilityState === "hidden") return;
  idleTimer = setTimeout(() => {
    idleTimer = 0;
    if (document.visibilityState === "hidden") return;
    if (busy()) {
      idle();
      return;
    }
    wm.power("lock");
  }, ms);
}

["pointermove", "mousemove", "pointerdown", "keydown", "wheel"].forEach((ev) =>
  addEventListener(ev, idle, { passive: true }),
);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
  } else {
    idle();
  }
});

/* Initial greeter check + load-failure fallback helper */
export const initSessionCurtain = () => {
  if (shouldGreet()) {
    curtain.value = "boot";
  } else {
    clearGreetFlag();
    startSession();
  }
  syncDocumentChrome();
};

export const handleSpawnError = (winId = null) => {
  const id = winId && windows[winId]?.spawned ? winId : (lastSpawnedId && windows[lastSpawnedId]?.spawned ? lastSpawnedId : null);
  if (!id) return false;
  const label = windows[id]?.spawnApp ?? windows[id]?.app ?? "app";
  if (lastSpawnedId === id) lastSpawnedId = null;
  wm.killWindow(id, { silent: true });
  notify(`exec ${label} failed`, { key: "spawn-error", urgency: "critical" });
  return true;
};

export const onCurtainLoadFailed = () => {
  clearGreetFlag();
  startSession();
  curtain.value = null;
  syncDocumentChrome();
};

watch([curtain, locked], () => {
  syncDocumentChrome();
  if (!curtain.value && !locked.value) grab();
});

/* Boot-time content load (single fetch per page load). */
export const bootDesktop = () => {
  syncDocumentChrome();
  ensureContentLoaded();
  route();
  initSessionCurtain();
  idle();
};

/* Testable dunst controller exposed for browser contract checks. */
export const dunstController = {
  notify,
  dismiss: dismissToast,
  clear: wm.closeNotifications,
  clearAll: () => {
    wm.closeNotifications();
    lastNormalToastAt = 0;
  },
};
