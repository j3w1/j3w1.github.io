<script setup>
/* Window frame: 22px Arch i3 title bar, strictly flush inline controls (0px overhang),
   right-click context menu, focus_follows_mouse, 8 floating resize grips,
   lazy async chunks for secondary apps, and error boundary for spawned apps. */
import { J3Icon } from "@j3w1/ui";
import { computed, defineAsyncComponent, onErrorCaptured, ref } from "vue";
import Files from "./apps/Files.vue";
import Term from "./Term.vue";
import { createShell } from "./shell.js";
import { curtain, focused, handleSpawnError, isSticky, layout, leaf, locked, prefs, tick, wm } from "./wm.js";

/* Non-home workspace apps and secondary apps split into lazy async chunks so initial JS stays lean. */
const About = defineAsyncComponent(() => import("./apps/About.vue"));
const Books = defineAsyncComponent(() => import("./apps/Books.vue"));
const Conky = defineAsyncComponent(() => import("./apps/Conky.vue"));
const Ctl = defineAsyncComponent(() => import("./apps/Ctl.vue"));
const Feh = defineAsyncComponent(() => import("./apps/Feh.vue"));
const Fetch = defineAsyncComponent(() => import("./apps/Fetch.vue"));
const Htop = defineAsyncComponent(() => import("./apps/Htop.vue"));
const Man = defineAsyncComponent(() => import("./apps/Man.vue"));
const Matrix = defineAsyncComponent(() => import("./apps/Matrix.vue"));
const Photo = defineAsyncComponent(() => import("./apps/Photo.vue"));
const Project = defineAsyncComponent(() => import("./apps/Project.vue"));
const Projects = defineAsyncComponent(() => import("./apps/Projects.vue"));
const Ranger = defineAsyncComponent(() => import("./apps/Ranger.vue"));
const VimFile = defineAsyncComponent(() => import("./apps/VimFile.vue"));
const Writing = defineAsyncComponent(() => import("./apps/Writing.vue"));

const props = defineProps({
  win: Object,
  activeLayer: Boolean,
});
defineEmits(["drag", "ctx"]);

const APP = {
  files: () => [Files, {}],
  photos: () => [Files, { gallery: true }],
  netrw: () => [Writing, {}],
  reader: () => [Writing, { reader: true }],
  projects: () => [Projects, {}],
  project: () => [Project, {}],
  photo: () => [Photo, {}],
  books: () => [Books, {}],
  notes: () => [Books, { notes: true }],
  about: () => [About, {}],
  interests: () => [About, { interests: true }],
  fetch: () => [Fetch, {}],
  htop: () => [Htop, { id: props.win.id }],
  matrix: () => [Matrix, {}],
  feh: () => [Feh, {}],
  man: () => [Man, {}],
  ctl: () => [Ctl, { id: props.win.id }],
  conky: () => [Conky, {}],
  ranger: () => [Ranger, { id: props.win.id }],
  vimfile: () => [VimFile, { id: props.win.id, file: props.win.file }],
  term: () => [Term, { shell: createShell(props.win.id), label: "urxvt" }],
  links: () => [Term, { shell: createShell(props.win.id), label: "elsewhere" }],
};

const [view, args] = APP[props.win.app]();

const failed = ref(false);

/* Error boundary: a spawned app that throws on launch leaves no orphan window. */
onErrorCaptured(() => {
  if (props.win.spawned) {
    failed.value = true;
    const winId = props.win.id;
    setTimeout(() => handleSpawnError(winId), 0);
    return false;
  }
  return true;
});

const rect = computed(() =>
  props.activeLayer
    ? (layout.value.tiles.get(props.win.id) ?? layout.value.floats.get(props.win.id) ?? null)
    : null,
);
const floating = computed(() => props.activeLayer && layout.value.floats.has(props.win.id));
const mine = computed(() => leaf(props.win.id));
const on = computed(() => props.activeLayer && focused.value === props.win.id);
const isBare = computed(() => props.activeLayer && layout.value.bare.has(props.win.id) && !floating.value);
const tabLabelId = computed(() => (props.activeLayer ? layout.value.tabIds.get(props.win.id) : undefined));
const border = computed(() => (tick.value, leaf(props.win.id)?.border ?? "normal"));
const titled = computed(() => border.value === "normal" && !isBare.value);
const marksList = computed(() => (tick.value, [...(leaf(props.win.id)?.marks ?? [])]));
const marksText = computed(() => marksList.value.join(" "));

const place = computed(
  () =>
    rect.value && {
      left: `${rect.value.x}px`,
      top: `${rect.value.y}px`,
      width: `${rect.value.w}px`,
      height: `${rect.value.h}px`,
      zIndex:
        layout.value.full === props.win.id
          ? 70
          : floating.value
            ? 10 + layout.value.order.indexOf(props.win.id)
            : undefined,
    },
);

const label = computed(() => {
  const t = props.win.title ?? "";
  if (!rect.value || rect.value.w >= 290) return t;
  return t.includes(": ") ? t.split(": ").at(-1) : t.split(" — ")[0];
});

const onScratch = () => {
  if (curtain.value || locked.value) return;
  wm.focusWindow(props.win.id, false);
  wm.scratchpadMove();
};
const onFull = () => {
  if (curtain.value || locked.value) return;
  wm.focusWindow(props.win.id, false);
  wm.toggleFullscreen();
};
const onClose = () => {
  if (curtain.value || locked.value) return;
  wm.killWindow(props.win.id);
};
const onTitleContext = (e) => {
  if (matchMedia("(pointer: coarse)").matches) return;
  if (curtain.value || locked.value) return;
  return e;
};
</script>
<template>
  <article
    class="wm-win"
    :class="{
      'is-on': on,
      'is-focused': on,
      'is-bare': isBare,
      'is-float': floating,
      'is-floating': floating,
      'wm-border-pixel': border === 'pixel',
      'wm-border-none': border === 'none',
    }"
    :hidden="!rect"
    :data-border="border"
    :data-wm-window="win.id"
    :data-wm-title="win.title"
    :style="place"
    tabindex="0"
    :aria-label="tabLabelId ? undefined : win.title"
    :aria-labelledby="tabLabelId || undefined"
    @focusin="!curtain && !locked && !on && wm.focusWindow(win.id, false)"
    @pointerenter="prefs.focusFollowsMouse && !curtain && !locked && !on && !floating && wm.focusWindow(win.id, false)"
    @pointerdown="!curtain && !locked && $emit('drag', $event, win.id, $event.altKey ? 'move' : '')"
  >
    <header
      v-show="titled"
      class="wm-title window-titlebar"
      @pointerdown.stop="!curtain && !locked && $emit('drag', $event, win.id, 'move')"
      @dblclick="!curtain && !locked && wm.toggleFullscreen()"
      @contextmenu.prevent="onTitleContext($event) && $emit('ctx', $event, win.id)"
    >
      <span class="wm-title-text" :data-wm-marks="marksText || undefined">
        {{ label }}<template v-for="m in marksList" :key="m"> [{{ m }}]</template>
      </span>
      <small v-if="isSticky(win.id)">sticky</small>
      <span v-if="prefs.titleControls" class="wm-marks" @pointerdown.stop @dblclick.stop>
        <button type="button" class="wm-mark" data-wm-action="scratchpad" aria-label="Send to scratchpad" @click="onScratch">
          <J3Icon name="minus" :size="11" />
        </button>
        <button type="button" class="wm-mark" data-wm-action="fullscreen" aria-label="Fullscreen" @click="onFull">
          <J3Icon name="fullscreen" :size="11" />
        </button>
        <button type="button" class="wm-mark wm-mark--close window-mark-close" data-wm-action="close" aria-label="Close window" @click="onClose">
          <J3Icon name="close" :size="11" />
        </button>
      </span>
    </header>
    <div class="wm-body"><component :is="view" v-if="!failed" v-bind="args" /></div>
    <div v-if="floating && on" class="wm-grips" aria-hidden="true">
      <i
        v-for="g in ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']"
        :key="g"
        class="wm-grip"
        :data-wm-grip="g"
        @pointerdown.stop="$emit('drag', $event, win.id, g)"
      />
    </div>
  </article>
</template>
