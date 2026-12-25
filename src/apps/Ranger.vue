<script setup>
/* ranger: classic Arch 3-column Miller file manager over /home/j3w1 VFS (h/j/k/l + Enter + mouse). */
import { J3ScrollArea } from "@j3w1/ui";
import { computed, ref } from "vue";
import { photoEntries, selectedSlugs } from "../content.js";
import { readVfsText, vfsTick, walkVfs } from "../vfs.js";
import { ui, wm } from "../wm.js";

const props = defineProps({ id: String });
const cwd = ref([]);
const selIdx = ref(0);

const listOf = (stack) => {
  vfsTick.value;
  const hit = walkVfs(stack, ".");
  if (!hit?.node.dir) return [];
  return Object.entries(hit.node.dir).map(([raw, node]) => ({
    raw, name: raw.replace(/\/$/, ""), isDir: Boolean(node.dir), node,
  }));
};

const parentItems = computed(() => (cwd.value.length ? listOf(cwd.value.slice(0, -1)) : [{ raw: "j3w1/", name: "j3w1", isDir: true }]));
const curItems = computed(() => listOf(cwd.value));
const activeItem = computed(() => curItems.value[Math.min(selIdx.value, Math.max(0, curItems.value.length - 1))] ?? null);

const preview = computed(() => {
  const item = activeItem.value;
  if (!item) return { kind: "empty", text: "(empty directory)" };
  if (item.node.dir) {
    const sub = Object.keys(item.node.dir);
    return { kind: "dir", items: sub.length ? sub : ["(empty)"] };
  }
  if (item.node.image) return { kind: "image", img: item.node.image };
  return { kind: "text", text: (readVfsText(item.node) ?? "").split("\n").slice(0, 32).join("\n") };
});

const openItem = (item = activeItem.value) => {
  if (!item) return;
  if (item.isDir) {
    if (item.node.route) {
      selectedSlugs.photography = item.node.slug ?? photoEntries.value[0]?.slug ?? "";
      wm.openRoute(item.node.route);
    }
    cwd.value = [...cwd.value, item.name];
    selIdx.value = 0;
    return;
  }
  if (item.node.image) {
    const entryObj = photoEntries.value.find((e) => e.slug === item.node.image.entrySlug) ?? photoEntries.value[0];
    if (entryObj) {
      ui.photoEntrySlug = entryObj.slug;
      const idx = (entryObj.images ?? []).findIndex((im) => im.id === item.node.image.id);
      if (idx >= 0) ui.photo = idx;
    }
    return;
  }
  if (item.node.href) { window.open(item.node.href, "_blank", "noopener"); return; }
  wm.openFile([...cwd.value, item.name].join("/"));
};

const goUp = () => {
  if (!cwd.value.length) return;
  const prev = cwd.value.at(-1);
  cwd.value = cwd.value.slice(0, -1);
  const idx = curItems.value.findIndex((x) => x.name === prev);
  selIdx.value = Math.max(0, idx);
};

const onKey = (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "j" || e.key === "ArrowDown") {
    e.preventDefault(); e.stopPropagation();
    selIdx.value = Math.min(Math.max(0, curItems.value.length - 1), selIdx.value + 1);
  } else if (e.key === "k" || e.key === "ArrowUp") {
    e.preventDefault(); e.stopPropagation();
    selIdx.value = Math.max(0, selIdx.value - 1);
  } else if (e.key === "l" || e.key === "ArrowRight" || e.key === "Enter") {
    e.preventDefault(); e.stopPropagation();
    openItem();
  } else if (e.key === "h" || e.key === "ArrowLeft") {
    e.preventDefault(); e.stopPropagation();
    goUp();
  } else if (e.key === "q") {
    e.preventDefault(); e.stopPropagation();
    wm.killWindow(props.id);
  }
};
</script>
<template>
  <div class="wm-ranger" tabindex="0" @keydown="onKey">
    <p class="wm-ranger-head"><b>j3w1@archlinux</b> <span>/home/j3w1{{ cwd.length ? `/${cwd.join("/")}` : "" }}/{{ activeItem?.name ?? "" }}</span></p>
    <div class="wm-ranger-cols">
      <J3ScrollArea class="wm-scroll wm-ranger-col wm-ranger-parent" label="Parent directory">
        <ul>
          <li v-for="p in parentItems" :key="p.raw" :class="{ 'is-on': (cwd.at(-1) ?? 'j3w1') === p.name }" @click="goUp">{{ p.raw }}</li>
        </ul>
      </J3ScrollArea>
      <J3ScrollArea class="wm-scroll wm-ranger-col wm-ranger-cur" label="Current directory">
        <ul>
          <li
            v-for="(item, i) in curItems"
            :key="item.raw"
            :class="{ 'is-on': i === selIdx, 'is-dir': item.isDir }"
            @click="selIdx = i"
            @dblclick="openItem(item)"
          >
            <span>{{ item.raw }}</span><small v-if="item.isDir">{{ Object.keys(item.node.dir).length }}</small>
          </li>
        </ul>
      </J3ScrollArea>
      <J3ScrollArea class="wm-scroll wm-ranger-col wm-ranger-prev" label="Preview">
        <ul v-if="preview.kind === 'dir'"><li v-for="n in preview.items" :key="n">{{ n }}</li></ul>
        <figure v-else-if="preview.kind === 'image'" class="wm-ranger-img">
          <img :src="preview.img.thumbnailSrc || preview.img.src" :alt="preview.img.alt || ''">
          <figcaption>{{ preview.img.caption || preview.img.alt || "" }}</figcaption>
        </figure>
        <pre v-else class="wm-ranger-text">{{ preview.text }}</pre>
      </J3ScrollArea>
    </div>
    <p class="wm-foot">{{ curItems.length }} items · h/j/k/l navigate · Enter open · q quit</p>
  </div>
</template>
