<script setup>
/* Renovated Arch Linux i3-wm desktop frame built with Vue 3.5 + @j3w1/ui 5.1.0. */
import {
  J3Banner,
  J3Button,
  J3CommandPalette,
  J3Dialog,
  J3EmptyState,
  J3Icon,
  J3Kbd,
  J3Lightbox,
  J3Link,
  J3Provider,
  J3ScrollArea,
  J3SkipLink,
  J3Toast,
} from "@j3w1/ui";
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { photoEntries, selectedSlugs } from "./content.js";
import { ICONS } from "./icons.js";
import { modeKey, shortcuts } from "./keys.js";
import Launcher from "./Launcher.vue";
import Status from "./Status.vue";
import Win from "./Win.vue";
import {
  active,
  allWorkspaces,
  area,
  bar,
  bootDesktop,
  confocus,
  counts,
  curtain,
  dismissToast,
  dock,
  DOCK,
  dunstController,
  layout,
  locked,
  mode,
  MODE_PROMPTS,
  MODES,
  notify,
  onCurtainLoadFailed,
  phone,
  prefs,
  said,
  toasts,
  touch,
  ui,
  urgent,
  wallpaper,
  windows,
  wm,
  workspaceWindows,
} from "./wm.js";

const Conky = defineAsyncComponent(() => import("./apps/Conky.vue"));
const Curtain = defineAsyncComponent({
  loader: () => import("./Curtain.vue"),
  onError(_err, _retry, fail) {
    onCurtainLoadFailed();
    fail();
  },
});

const desk = ref(null);
const wsStrip = ref(null);
const width = ref(innerWidth);
const ghost = ref(null);
const drop = ref(null);
const dropWs = ref(null);
const pull = ref(0);
const ctxMenu = ref(null);

const onWinResize = () => { width.value = innerWidth; };
addEventListener("resize", onWinResize);

/* Sync visualViewport offset token for mobile virtual keyboards. */
const syncVisualViewport = () => {
  const vv = window.visualViewport;
  if (!vv) return;
  const offset = Math.max(0, innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty("--vv-offset", `${offset}px`);
};

const short = computed(() => width.value < 1100 || (mode.value !== "default" && width.value < 1500));
const strip = computed(() => mode.value !== "default" && width.value < 1200);
const away = computed(() => ui.menu || ui.switcher || ui.help || ui.power || ui.photo >= 0 || Boolean(ctxMenu.value));
const titleOf = (id) => {
  const t = windows[id]?.title ?? "";
  return phone.value ? t.split(/ — | \(/)[0] : t;
};

watch(
  () => ui.power,
  (on) =>
    nextTick(() => {
      if (on) document.querySelector("#power-menu button")?.focus({ preventScroll: true });
      else document.querySelector("#power-menu-toggle")?.focus({ preventScroll: true });
    }),
);

/* Scroll active workspace pill into view on narrow screens. */
watch(active, () =>
  nextTick(() => {
    const link = wsStrip.value?.querySelector(`[data-workspace-link="${active.value}"]`);
    link?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }),
);

let resizeObs = null;
onMounted(() => {
  window.__wmNotify = dunstController;
  resizeObs = new ResizeObserver(() => {
    if (desk.value) {
      area.w = desk.value.clientWidth;
      area.h = desk.value.clientHeight;
    }
  });
  if (desk.value) {
    area.w = desk.value.clientWidth;
    area.h = desk.value.clientHeight;
    resizeObs.observe(desk.value);
  }
  syncVisualViewport();
  window.visualViewport?.addEventListener("resize", syncVisualViewport);
  window.visualViewport?.addEventListener("scroll", syncVisualViewport);
  bootDesktop();
});

onBeforeUnmount(() => {
  resizeObs?.disconnect();
  removeEventListener("resize", onWinResize);
  window.visualViewport?.removeEventListener("resize", syncVisualViewport);
  window.visualViewport?.removeEventListener("scroll", syncVisualViewport);
});

/* Right-click i3 titlebar context menu */
const openCtx = (e, id) => {
  if (curtain.value || locked.value) return;
  wm.focusWindow(id, false);
  const menuW = 216;
  const menuH = 310;
  ctxMenu.value = {
    id,
    x: Math.min(e.clientX, innerWidth - menuW - 8),
    y: Math.min(e.clientY, innerHeight - menuH - 8),
  };
};
const runCtx = (fn) => {
  const id = ctxMenu.value?.id;
  ctxMenu.value = null;
  if (id) {
    wm.focusWindow(id, false);
    fn(id);
  }
};
addEventListener("pointerdown", (e) => {
  if (ctxMenu.value && !e.target?.closest?.(".wm-ctx")) ctxMenu.value = null;
}, true);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ctxMenu.value) {
    ctxMenu.value = null;
    e.preventDefault();
  }
}, true);

/* rAF-throttled pointer drag, resize, drag-to-tile, and drop-on-workspace. */
const track = (e, move, up) => {
  const el = e.currentTarget ?? desk.value;
  el.setPointerCapture?.(e.pointerId);
  let raf = 0;
  let pending = null;
  const onMove = (ev) => {
    pending = ev;
    if (!raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (pending) move(pending);
      });
    }
  };
  const off = (ev, ok) => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", done);
    el.removeEventListener("pointercancel", stop);
    up?.(ok, ev);
  };
  const done = (ev) => off(ev, true);
  const stop = (ev) => off(ev, false);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", done);
  el.addEventListener("pointercancel", stop);
};

const hitDrop = (ev, dragId, box) => {
  const el = document.elementFromPoint(ev.clientX, ev.clientY);
  const wsEl = el?.closest?.(".wm-spaces a[data-workspace-link]");
  if (wsEl) return { wsKey: wsEl.dataset.workspaceLink };
  const x = ev.clientX - box.left;
  const y = ev.clientY - box.top;
  for (const [tid, r] of layout.value.tiles.entries()) {
    if (tid === dragId) continue;
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      const rx = (x - r.x) / r.w;
      const ry = (y - r.y) / r.h;
      let zone = "center";
      let rect = { x: r.x + r.w * 0.12, y: r.y + r.h * 0.12, w: r.w * 0.76, h: r.h * 0.76 };
      if (rx < 0.25) { zone = "left"; rect = { x: r.x, y: r.y, w: r.w * 0.5, h: r.h }; }
      else if (rx > 0.75) { zone = "right"; rect = { x: r.x + r.w * 0.5, y: r.y, w: r.w * 0.5, h: r.h }; }
      else if (ry < 0.25) { zone = "top"; rect = { x: r.x, y: r.y, w: r.w, h: r.h * 0.5 }; }
      else if (ry > 0.75) { zone = "bottom"; rect = { x: r.x, y: r.y + r.h * 0.5, w: r.w, h: r.h * 0.5 }; }
      return { targetId: tid, zone, rect };
    }
  }
  return null;
};

const drag = (e, id, kind) => {
  if (e.button || !kind || curtain.value || locked.value) return;
  wm.focusWindow(id, !e.target?.closest?.("button"));
  if (kind === "move") e.preventDefault();
  const from = { ...(layout.value.tiles.get(id) ?? layout.value.floats.get(id)) };
  const x0 = e.clientX;
  const y0 = e.clientY;
  const box = desk.value.getBoundingClientRect();
  let moved = false;
  let isFloat = layout.value.floats.has(id);
  let start = from;

  const small = () => {
    const w = Math.min(from.w, area.w * 0.5 < 320 ? area.w * 0.86 : area.w * 0.5, 760);
    const h = Math.min(from.h, area.h * 0.5, 540);
    return {
      w,
      h,
      x: x0 - box.left - w * ((x0 - box.left - from.x) / Math.max(1, from.w)),
      y: y0 - box.top - Math.min(12, h),
    };
  };

  /* Long-press on touch titlebar (450ms) vibrates 12ms and floats window. */
  const hold =
    e.pointerType !== "mouse" && kind === "move"
      ? setTimeout(() => {
          if (!moved && !isFloat) {
            navigator.vibrate?.(12);
            wm.placeFloating(id, small());
            isFloat = true;
            start = { ...layout.value.floats.get(id) };
            notify("floating");
          }
        }, 450)
      : 0;

  track(
    e,
    (ev) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      const threshold = e.pointerType === "mouse" ? (!isFloat && kind === "move" ? 18 : 4) : 10;
      if (!moved && Math.hypot(dx, dy) < threshold) return;
      moved = true;
      clearTimeout(hold);
      getSelection()?.removeAllRanges?.();
      if (kind !== "move") {
        const r = { ...start };
        if (kind.includes("e")) r.w = Math.max(160, start.w + dx);
        if (kind.includes("s")) r.h = Math.max(96, start.h + dy);
        if (kind.includes("w")) { r.w = Math.max(160, start.w - dx); r.x = start.x + start.w - r.w; }
        if (kind.includes("n")) { r.h = Math.max(96, start.h - dy); r.y = start.y + start.h - r.h; }
        wm.placeFloating(id, r);
      } else if (isFloat) {
        wm.placeFloating(id, { ...start, x: start.x + dx, y: start.y + dy });
      } else {
        const target = hitDrop(ev, id, box);
        if (target?.wsKey && !ev.altKey) {
          dropWs.value = target.wsKey;
          drop.value = null;
          ghost.value = null;
        } else if (target?.targetId && !ev.altKey) {
          drop.value = target;
          dropWs.value = null;
          ghost.value = null;
        } else {
          drop.value = null;
          dropWs.value = null;
          const r = small();
          ghost.value = { ...r, x: r.x + dx, y: r.y + dy };
        }
      }
    },
    (ok) => {
      clearTimeout(hold);
      if (ok && dropWs.value) wm.moveWindowToWorkspace(id, dropWs.value, { follow: false });
      else if (ok && drop.value) wm.tileAt(id, drop.value.targetId, drop.value.zone);
      else if (ok && ghost.value) wm.placeFloating(id, ghost.value);
      ghost.value = null;
      drop.value = null;
      dropWs.value = null;
    },
  );
};

/* Touch workspace swipe via PointerEvent (pointerType === "touch") with
   exact 0.35x/0.08x drag resistance, edge dead-zone, vertical lock, 2-finger
   cancel, horizontal scroller guard, and reduced-motion transform suppression. */
const activeTouchPointers = new Set();
let swipe = null;

const hasHorizontalScrollRoom = (startEl) => {
  for (let el = startEl; el && el !== desk.value; el = el.parentElement) {
    if (el.scrollLeft > 0) return true;
    if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) {
      return true;
    }
  }
  return false;
};

const setPullTransform = (pxVal) => {
  pull.value = pxVal;
  if (desk.value) desk.value.style.transform = pxVal ? `translate3d(${pxVal}px, 0px, 0px)` : "";
};

const onDeskPointerDown = (e) => {
  if (e.pointerType !== "touch") return;
  activeTouchPointers.add(e.pointerId);
  if (activeTouchPointers.size > 1) {
    swipe = null;
    setPullTransform(0);
    return;
  }
  if (e.clientX < 24 || e.clientX > innerWidth - 24) {
    swipe = null;
    return;
  }
  if (e.target?.closest?.("input, textarea, select, [contenteditable], .window-titlebar, .wm-grip")) {
    swipe = null;
    return;
  }
  if (hasHorizontalScrollRoom(e.target)) {
    swipe = null;
    return;
  }
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false, dx: 0 };
};

const onDeskPointerMove = (e) => {
  if (e.pointerType !== "touch" || !swipe || swipe.id !== e.pointerId) return;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  if (!swipe.on && Math.hypot(dx, dy) > 10) {
    if (Math.abs(dx) < 1.4 * Math.abs(dy)) {
      swipe = null;
      setPullTransform(0);
      return;
    }
    swipe.on = true;
  }
  if (swipe.on) {
    swipe.dx = dx;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const list = allWorkspaces.value;
      const i = list.findIndex((w) => w.key === active.value);
      const hasNeighbour = Boolean(list[i + (dx < 0 ? 1 : -1)]);
      setPullTransform(dx * (hasNeighbour ? 0.35 : 0.08));
    }
  }
};

const onDeskPointerEnd = (e) => {
  if (e.pointerType !== "touch") return;
  activeTouchPointers.delete(e.pointerId);
  if (!swipe || swipe.id !== e.pointerId) return;
  const s = swipe;
  swipe = null;
  setPullTransform(0);
  if (!s.on) return;
  const dt = Math.max(1, e.timeStamp - s.t);
  const dist = Math.abs(s.dx);
  if (dist > Math.max(56, innerWidth * 0.12) || (dist >= 24 && dist / dt >= 0.5)) {
    wm.stepWorkspace(s.dx < 0 ? 1 : -1);
  }
};

const slide = (e, g) => {
  const shares = wm.shares(g);
  const at = g.orientation === "h" ? "clientX" : "clientY";
  const from = e[at];
  track(e, (ev) => wm.dragGutter(g, shares, ev[at] - from));
};

const px = (r) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

/* Keyboard navigation on tabbed/stacked window strips keeping focus on strip;
   Enter activates and moves focus into the window. */
const onDecoTabKey = (e, deco, idx) => {
  const len = deco.tabs.length;
  if (!len) return;
  let nextIdx = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (idx + 1) % len;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (idx - 1 + len) % len;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = len - 1;
  else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    e.stopPropagation();
    const t = deco.tabs[idx];
    wm.focusTab(deco.conId, idx, t.id, true);
    return;
  }
  if (nextIdx >= 0) {
    e.preventDefault();
    e.stopPropagation();
    const t = deco.tabs[nextIdx];
    wm.focusTab(deco.conId, nextIdx, t.id, false);
    nextTick(() => {
      document.getElementById(`tab-${deco.conId}-${t.id}`)?.focus({ preventScroll: true });
    });
  }
};

/* rofi -show window switcher (Alt+Tab) */
const switcherItems = computed(() => {
  if (!ui.switcher) return [];
  return wm.allWindows().map((p) => ({
    label: `${p.title}  (${p.cmd})`,
    value: p.id,
    group: p.ws,
    tags: [p.ws, p.cmd, p.id],
    run: () => wm.focusWindow(p.id),
  }));
});

const sessionActions = [
  ["Lock screen", "lock"],
  ["Log out", "logout"],
  ["Switch user", "switch_user"],
  ["Restart i3 in place", "restart"],
  ["Suspend", "suspend"],
  ["Hibernate", "hibernate"],
  ["Reboot", "reboot"],
  ["Shut down", "shutdown"],
];

const activePhotoEntry = computed(() => {
  const list = photoEntries.value;
  return list.find((e) => e.slug === (ui.photoEntrySlug || selectedSlugs.photography)) ?? list[0] ?? null;
});
const lightboxImages = computed(() => activePhotoEntry.value?.images ?? []);
const shot = computed(() => lightboxImages.value[Math.max(ui.photo, 0)] ?? { id: "", src: "", alt: "" });

const later = (run) => setTimeout(run, 40);
const focusActiveSection = () => {
  document.getElementById(active.value)?.focus({ preventScroll: true });
};

const closeHelp = () => { ui.help = false; };
const onHelpCancel = () => { ui.help = false; };
</script>
<template>
  <J3Provider
    class="wm"
    :icons="ICONS"
    :selectable="false"
    :data-paper="wallpaper"
    :data-wallpaper="wallpaper"
    :data-bar="bar"
    :data-bar-pos="phone ? 'top' : prefs.barPos"
    :data-dim="prefs.picomDim || null"
    :data-touch="touch || null"
    :data-mode="mode"
    :data-away="away || null"
  >
    <J3SkipLink :href="`#${active}`" data-skip-link label="Skip to workspace content" @click.prevent="focusActiveSection" />
    <h1 class="wm-sr sr-only">j3w1 personal workstation</h1>
    <div id="wallpaper" class="wm-wall wallpaper" aria-hidden="true" />
    <i class="wm-reveal" aria-hidden="true" />

    <header class="wm-bar" aria-label="i3 workspace and site status bar">
      <nav ref="wsStrip" class="wm-spaces workspace-strip" aria-label="Primary workspaces">
        <a
          v-for="w in allWorkspaces"
          :key="w.key"
          class="workspace-link"
          :data-workspace-link="w.key"
          :href="`#${w.key}`"
          :aria-current="w.key === active ? 'page' : undefined"
          :aria-label="`${w.num}: ${w.label}${urgent.has(w.key) ? ' (urgent)' : ''}`"
          :class="{
            'is-on': w.key === active,
            'is-active': w.key === active,
            'is-visible': w.key === active && away,
            'is-urgent': urgent.has(w.key),
            'is-empty': !counts[w.key],
            'is-drop': dropWs === w.key,
          }"
        >{{ w.num }}<span v-if="!short || w.key === active">:{{ w.label }}</span></a>
      </nav>

      <span id="wm-mode" class="wm-mode-pill" :hidden="mode === 'default'">{{ MODE_PROMPTS[mode] ?? "" }}</span>

      <p v-if="mode !== 'default' && !strip" class="wm-binding" aria-hidden="true">
        <J3Button v-for="[k, a, z] in MODES[mode]" :key="k" variant="tertiary" tabindex="-1" @click="modeKey(k)">
          {{ a }}({{ k === "Escape" ? "Esc" : k }}){{ z }}
        </J3Button>
      </p>

      <Status v-if="!phone" />
    </header>

    <J3Banner
      v-if="ui.power"
      id="power-menu"
      class="wm-nag"
      state="warning"
      role="dialog"
      aria-label="Session"
      :selectable="false"
      inline
    >
      <span class="nagbar-message">j3w1@archlinux, i3 session</span>
      <template #actions>
        <div class="wm-nag-actions">
          <J3Button v-for="[label, action] in sessionActions" :key="action" class="nagbar-action" @click="wm.power(action)">{{ label }}</J3Button>
          <J3Button class="nagbar-action" variant="tertiary" @click="ui.power = false">Cancel</J3Button>
        </div>
      </template>
    </J3Banner>

    <main
      id="main-content"
      ref="desk"
      class="wm-desk desktop-shell"
      tabindex="-1"
      :style="pull ? { transform: `translate3d(${pull}px, 0px, 0px)` } : null"
      @pointerdown="onDeskPointerDown"
      @pointermove="onDeskPointerMove"
      @pointerup="onDeskPointerEnd"
      @pointercancel="onDeskPointerEnd"
    >
      <section
        v-for="w in allWorkspaces"
        :id="w.key"
        :key="w.key"
        class="workspace"
        :class="{ 'is-active': w.key === active }"
        :hidden="w.key !== active"
        :data-workspace="w.key"
        tabindex="-1"
      >
        <div class="workspace-layer" :data-wm-layer="w.key">
          <Win
            v-for="win in workspaceWindows(w.key)"
            :key="win.id"
            :win="win"
            :active-layer="w.key === active"
            @drag="drag"
            @ctx="openCtx"
          />

          <template v-if="w.key === active">
            <div
              v-for="deco in layout.decos"
              :key="deco.conId"
              class="wm-deco"
              :class="{ 'is-on': deco.focused }"
              :data-kind="deco.kind"
              :style="px(deco.rect)"
              @contextmenu.prevent="openCtx($event, deco.tabs.find((t) => t.active).id)"
            >
              <div
                class="wm-tabbar"
                :class="{ 'wm-tabbar-stacked': deco.kind === 'stacked', 'wm-stack': deco.kind === 'stacked' }"
                role="tablist"
                :aria-label="deco.kind === 'stacked' ? 'Stacked windows' : 'Tabbed windows'"
                :aria-orientation="deco.kind === 'stacked' ? 'vertical' : 'horizontal'"
              >
                <button
                  v-for="(t, i) in deco.tabs"
                  :id="`tab-${deco.conId}-${t.id}`"
                  :key="t.id"
                  type="button"
                  role="tab"
                  class="wm-tab-btn"
                  :aria-selected="String(t.active)"
                  :tabindex="t.active ? 0 : -1"
                  @click="wm.focusTab(deco.conId, i, t.id, false)"
                  @keydown="onDecoTabKey($event, deco, i)"
                >{{ titleOf(t.id) }}</button>
              </div>
              <span v-if="prefs.titleControls" class="wm-marks">
                <button type="button" class="wm-mark" aria-label="Send to scratchpad" @click="wm.focusWindow(deco.tabs.find((t) => t.active).id, false); wm.scratchpadMove()">
                  <J3Icon name="minus" :size="11" />
                </button>
                <button type="button" class="wm-mark" aria-label="Fullscreen" @click="wm.focusWindow(deco.tabs.find((t) => t.active).id, false); wm.toggleFullscreen()">
                  <J3Icon name="fullscreen" :size="11" />
                </button>
                <button type="button" class="wm-mark wm-mark--close window-mark-close" data-wm-action="close" aria-label="Close window" @click="wm.killWindow(deco.tabs.find((t) => t.active).id)">
                  <J3Icon name="close" :size="11" />
                </button>
              </span>
            </div>

            <i
              v-for="g in layout.gutters"
              :key="`${g.conId}-${g.index}`"
              class="wm-gutter"
              :data-way="g.orientation"
              :style="px(g.rect)"
              @pointerdown.prevent="slide($event, g)"
            />
            <i v-if="confocus" class="wm-con wm-confocus" :style="px(confocus)" />
            <i v-if="ghost" class="wm-ghost wm-drag-ghost" :style="px(ghost)" />
            <div v-if="drop" class="wm-drop" :data-zone="drop.zone" :style="px(drop.rect)">
              <span>{{ drop.zone === "center" ? "tab" : `split ${drop.zone}` }}</span>
            </div>

            <div v-if="!counts[w.key]" class="wm-await wm-empty" data-wm-empty>
              <J3EmptyState :selectable="false" :title="`No windows on ${w.label}`" message="? shows the keys, / opens dmenu, Enter opens a terminal.">
                <template #actions>
                  <J3Button data-wm-restore @click="wm.restoreAll()">Restore this workspace</J3Button>
                </template>
              </J3EmptyState>
              <J3Link href="/wiki/" target="_blank">wiki</J3Link>
            </div>
          </template>
        </div>
      </section>

      <div v-if="dock && !phone" class="wm-dock" :data-wm-window="dock" :style="{ width: `${DOCK}px` }">
        <Conky />
      </div>
    </main>

    <p v-if="strip" class="wm-binding wm-binding--strip">
      <b>{{ mode }}</b>
      <J3Button v-for="[k, a, z] in MODES[mode]" :key="k" variant="tertiary" @click="modeKey(k)">
        {{ a }}({{ k === "Escape" ? "Esc" : k }}){{ z }}
      </J3Button>
    </p>

    <footer v-if="phone" class="wm-bar wm-bar--low" aria-label="i3status">
      <Status />
    </footer>

    <div
      v-if="ctxMenu"
      class="wm-ctx"
      role="menu"
      aria-label="Window actions"
      :style="{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }"
    >
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.split('h'))">Split H</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.split('v'))">Split V</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.setLayout('tabbed'))">Tabbed</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.setLayout('stacked'))">Stacked</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.toggleFloating())">Toggle floating</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.scratchpadMove())">Move to scratchpad</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.setSticky('toggle'))">Sticky</J3Button>
      <J3Button variant="tertiary" role="menuitem" @click="runCtx(() => wm.toggleFullscreen())">Fullscreen</J3Button>
      <div class="wm-ctx-ws">
        <span>Move to ws</span>
        <div>
          <J3Button v-for="n in 7" :key="n" variant="tertiary" @click="runCtx(() => wm.moveToWorkspaceIndex(n))">{{ n }}</J3Button>
        </div>
      </div>
      <J3Button variant="danger" role="menuitem" @click="runCtx((id) => wm.killWindow(id))">Kill</J3Button>
    </div>

    <div id="dunst" class="wm-dunst" aria-hidden="true" :inert="!toasts.length">
      <J3Toast
        v-for="t in toasts"
        :key="t.id"
        class="dunst-toast"
        :selectable="false"
        :title="t.title"
        :message="t.message || undefined"
        :state="t.urgency === 'critical' ? 'error' : 'info'"
        :duration="0"
        @click="dismissToast(t.id)"
        @close="dismissToast(t.id)"
      />
    </div>

    <Launcher />

    <J3CommandPalette
      v-model:open="ui.switcher"
      :selectable="false"
      title="rofi -show window"
      :items="switcherItems"
      @select="later($event.run)"
    />

    <J3Dialog
      id="keyboard-help"
      v-model:open="ui.help"
      class="j3-shortcuts-dialog"
      title="i3 keys"
      width="md"
      :selectable="false"
      @cancel="onHelpCancel"
    >
      <template #header-actions>
        <J3Button variant="tertiary" data-close-help aria-label="Close help" @click="closeHelp">×</J3Button>
      </template>
      <J3ScrollArea class="wm-help-scroll" label="Keyboard shortcuts">
        <dl id="help-bindings" class="wm-help-list">
          <div v-for="item in shortcuts" :key="item.rawKeys" class="j3-shortcuts-dialog-row">
            <dt class="j3-shortcuts-dialog-keys">
              <J3Kbd v-for="(k, ki) in item.keys" :key="ki">{{ k }}</J3Kbd>
            </dt>
            <dd class="j3-shortcuts-dialog-label">{{ item.label }}</dd>
          </div>
        </dl>
      </J3ScrollArea>
      <template #footer>
        <a href="/wiki/">full guide</a>
      </template>
    </J3Dialog>

    <J3Lightbox
      id="photo-viewer"
      :open="ui.photo >= 0"
      width="lg"
      :title="`${shot.id}.webp — ristretto`"
      :src="shot.src"
      :alt="shot.alt"
      :index="Math.max(ui.photo, 0)"
      :total="lightboxImages.length"
      @update:open="$event || (ui.photo = -1)"
      @previous="ui.photo = Math.max(0, ui.photo - 1)"
      @next="ui.photo = Math.min(lightboxImages.length - 1, ui.photo + 1)"
    />

    <Curtain v-if="curtain || locked" />

    <div id="workspace-announcer" class="wm-sr sr-only" aria-live="polite">{{ said }}</div>
  </J3Provider>
</template>
