<script setup>
/* Thunar rebuilt on @j3w1/ui 5.1.0 J3FileBrowser (explorer: true) wired to
   the unified /home/j3w1 VFS, with active-tab synchronization. */
import { J3Button, J3Cluster, J3FileBrowser, J3TextField } from "@j3w1/ui";
import { computed, nextTick, reactive, ref, watch } from "vue";
import { ORIGIN, photoEntries, selectedSlugs } from "../content.js";
import { liveFiles, readVfsText, vfsTick, walkVfs } from "../vfs.js";
import { notify, ui, wm } from "../wm.js";

const props = defineProps({ gallery: Boolean });

const explorerEl = ref(null);
const initCwd = props.gallery ? ["photography"] : [];
let tabSeq = 1;

const titleForSlug = (seg) => {
  const hit = photoEntries.value.find((e) => e.slug === seg);
  return hit ? hit.title : seg;
};

const makeTab = (cwd) => {
  const id = `tab-${tabSeq++}`;
  const label = cwd.length ? titleForSlug(cwd.at(-1)) : "j3w1";
  return reactive({
    id,
    label,
    icon: cwd[0] === "photography" ? "camera" : "folder",
    cwd: [...cwd],
    history: [[...cwd]],
    pos: 0,
  });
};

const tabs = ref([makeTab(initCwd)]);
const activeTabId = ref(tabs.value[0].id);
const activeTab = computed(() => tabs.value.find((t) => t.id === activeTabId.value) ?? tabs.value[0]);
const expanded = ref(["home", "photography", ".config"]);
const selected = ref(props.gallery ? (photoEntries.value[0]?.slug ?? "") : "projects");
watch(
  photoEntries,
  (list) => {
    if (props.gallery && !selected.value && list.length) {
      selected.value = selectedSlugs.photography || list[0].slug;
    }
  },
  { immediate: true },
);
const clipboard = ref(null);
const showHidden = ref(true);
const renaming = ref(false);
const renameText = ref("");
const renameEl = ref(null);

/* J3FileBrowser manages its own internal active tab id and ignores
   `active: true` on tab objects. Always reconcile activeTabId with the tab
   element that J3FileBrowser currently marks aria-selected="true". */
const syncActiveTabFromDom = () => {
  const tabButtons = explorerEl.value?.querySelectorAll('[role="tab"]');
  if (!tabButtons?.length) return;
  for (let i = 0; i < tabButtons.length; i += 1) {
    if (tabButtons[i].getAttribute("aria-selected") === "true" && tabs.value[i]) {
      activeTabId.value = tabs.value[i].id;
      return;
    }
  }
};

const tree = computed(() => {
  vfsTick.value;
  return [
    {
      id: "home",
      label: "j3w1",
      children: [
        { id: "about", label: "about" },
        { id: "writing", label: "writing" },
        { id: "projects", label: "projects" },
        {
          id: "photography",
          label: "photography",
          children: photoEntries.value.map((p) => ({
            id: `photography/${p.slug}`,
            label: p.title,
          })),
        },
        { id: "books", label: "books" },
        { id: "elsewhere", label: "elsewhere" },
        {
          id: ".config",
          label: ".config",
          children: [
            { id: ".config/i3", label: "i3" },
            { id: ".config/dunst", label: "dunst" },
          ],
        },
        { id: ".screenlayout", label: ".screenlayout" },
      ],
    },
  ];
});

const pinned = [
  { id: "home", label: "Home", icon: "folder" },
  { id: "projects", label: "Projects", icon: "grid" },
  { id: "photography", label: "Photography", icon: "camera" },
  { id: "writing", label: "Writing", icon: "edit" },
  { id: "books", label: "Books", icon: "archive" },
  { id: "elsewhere", label: "Elsewhere", icon: "globe" },
  { id: "about", label: "About", icon: "file" },
  { id: ".config/i3", label: "i3 config", icon: "settings" },
  { id: "wiki", label: "Wiki", icon: "external" },
  { id: "github", label: "GitHub", icon: "external" },
  { id: "j3w1ctl", label: "j3w1ctl", icon: "lock" },
];

const goCwd = (nextCwd, push = true) => {
  syncActiveTabFromDom();
  const t = activeTab.value;
  t.cwd = [...nextCwd];
  t.label = nextCwd.length ? titleForSlug(nextCwd.at(-1)) : "j3w1";
  t.icon = nextCwd[0] === "photography" ? "camera" : "folder";
  if (push) {
    const prev = t.history[t.pos];
    if (!prev || prev.join("/") !== nextCwd.join("/")) {
      t.history = [...t.history.slice(0, t.pos + 1), [...nextCwd]];
      t.pos = t.history.length - 1;
    }
  }
  renaming.value = false;
};

const currentKey = computed(() => (activeTab.value.cwd.length ? activeTab.value.cwd.join("/") : "home"));
const currentPlace = computed(() => {
  const k = currentKey.value;
  return pinned.find((p) => p.id === k)?.label ?? "Home";
});

const pathSegments = computed(() => ["home", "j3w1", ...activeTab.value.cwd.map(titleForSlug)]);
const browserTabs = computed(() =>
  tabs.value.map((t) => ({ id: t.id, label: t.label, icon: t.icon, active: t.id === activeTabId.value })),
);

const rows = computed(() => {
  vfsTick.value;
  const hit = walkVfs(activeTab.value.cwd, ".");
  if (!hit?.node.dir) return [];
  const entries = Object.entries(hit.node.dir).filter(([raw]) => showHidden.value || !raw.startsWith("."));
  return entries.map(([raw, node], idx) => {
    const clean = raw.replace(/\/$/, "");
    const display = node.title ?? titleForSlug(clean);
    const isDir = Boolean(node.dir);
    const isImg = Boolean(node.image);
    const txt = !isDir && !isImg ? (readVfsText(node) ?? "") : "";
    const bytes = isDir ? 0 : isImg ? (node.image.w || 1) * (node.image.h || 1) : txt.length;
    const size = isDir
      ? ""
      : isImg
        ? `${node.image.w}×${node.image.h}`
        : bytes > 1024
          ? `${(bytes / 1024).toFixed(1)} KB`
          : `${bytes} B`;
    const type = isDir
      ? "Folder"
      : isImg
        ? "WebP"
        : node.href
          ? "Link"
          : node.editable
            ? "Config"
            : raw.endsWith(".md")
              ? "MD"
              : "File";
    const date = node.date ?? "Dec 25";
    return {
      id: clean,
      name: display,
      date,
      time: 1225.1 - idx * 0.0001,
      timeUnit: "mmdd",
      type,
      size,
      bytes,
      group: isDir ? "Folders" : "Files",
      kind: isDir ? "folder" : isImg ? "image" : "file",
    };
  });
});

const canBack = computed(() => activeTab.value.pos > 0);
const canForward = computed(() => activeTab.value.pos < activeTab.value.history.length - 1);
const canUp = computed(() => activeTab.value.cwd.length > 0);

const onTreeSelect = (id) => {
  const s = String(id);
  if (s === "home") goCwd([]);
  else goCwd(s.split("/"));
};

const onPlace = (place) => {
  const raw = typeof place === "string" ? place : (place.id ?? place.label ?? "");
  const id = String(raw).toLowerCase();
  if (id === "wiki") return window.open("/wiki/", "_blank", "noopener");
  if (id === "github") return window.open("https://github.com/j3w1", "_blank", "noopener");
  if (id === "j3w1ctl") return wm.spawn("j3w1ctl");
  if (id === "home") return goCwd([]);
  if (id === "gallery") return goCwd(["photography"]);
  if (id === "i3 config" || id === ".config/i3") return goCwd([".config", "i3"]);
  goCwd(id.split("/"));
};

/* J3FileBrowser emits Back, Forward, Up, Refresh, Locations, and breadcrumbs through @navigate. */
const onNavigate = (target) => {
  syncActiveTabFromDom();
  const t = activeTab.value;
  const label = typeof target === "string" ? target : (target?.label ?? "");
  if (label === "Back") {
    if (t.pos > 0) {
      t.pos -= 1;
      goCwd(t.history[t.pos], false);
    }
    return;
  }
  if (label === "Forward") {
    if (t.pos < t.history.length - 1) {
      t.pos += 1;
      goCwd(t.history[t.pos], false);
    }
    return;
  }
  if (label === "Up") {
    if (t.cwd.length > 0) goCwd(t.cwd.slice(0, -1));
    return;
  }
  if (label === "Refresh") {
    vfsTick.value += 1;
    notify("thunar: refreshed", { key: "thunar", timeout: 1800 });
    return;
  }
  if (label === "Home" || label === "home" || label === "j3w1") return goCwd([]);
  if (label === "Gallery") return goCwd(["photography"]);
  const idx = pathSegments.value.indexOf(label);
  if (idx >= 2) goCwd(t.cwd.slice(0, idx - 1));
};

const onOpen = (item) => {
  syncActiveTabFromDom();
  const id = String(item.id ?? item.name);
  const hit = walkVfs(activeTab.value.cwd, id);
  if (!hit) return;
  const node = hit.node;
  if (node.dir) {
    if (node.route) {
      selectedSlugs.photography = node.slug ?? id;
      wm.openRoute(node.route);
    }
    goCwd(hit.stack);
    return;
  }
  if (node.image) {
    const entryObj = photoEntries.value.find((e) => e.slug === node.image.entrySlug) ?? photoEntries.value[0];
    if (entryObj) {
      ui.photoEntrySlug = entryObj.slug;
      const idx = (entryObj.images ?? []).findIndex((im) => im.id === node.image.id);
      if (idx >= 0) ui.photo = idx;
    }
    return;
  }
  if (node.href) {
    window.open(node.href, "_blank", "noopener");
    return;
  }
  if (node.route) {
    wm.openRoute(node.route);
    return;
  }
  wm.openFile(hit.key);
};

const onTab = (tab) => {
  const hit = tabs.value.find((t) => t.id === tab.id || t.label === tab.label);
  if (hit) activeTabId.value = hit.id;
};

const onCloseTab = (tab) => {
  if (tabs.value.length <= 1) return;
  const idx = tabs.value.findIndex((t) => t.id === tab.id || t.label === tab.label);
  if (idx < 0) return;
  tabs.value.splice(idx, 1);
  if (activeTabId.value === tab.id) {
    activeTabId.value = tabs.value[Math.max(0, idx - 1)].id;
  }
  nextTick(syncActiveTabFromDom);
};

const findRawEntry = (dirObj, cleanId) => {
  if (Object.hasOwn(dirObj, cleanId)) return [cleanId, dirObj[cleanId]];
  if (Object.hasOwn(dirObj, `${cleanId}/`)) return [`${cleanId}/`, dirObj[`${cleanId}/`]];
  return null;
};

const uniqueKey = (dirObj, base, suffix = "") => {
  let key = `${base}${suffix}`;
  for (let n = 1; Object.hasOwn(dirObj, key); n += 1) {
    key = base.includes(".") ? base.replace(/(\.[^.]+)$/, `-${n}$1`) + suffix : `${base}-${n}${suffix}`;
  }
  return key;
};

const commitRename = () => {
  const next = renameText.value.trim().replace(/[\\/]/g, "");
  renaming.value = false;
  if (!next || !selected.value) return;
  const curDir = walkVfs(activeTab.value.cwd, ".")?.node.dir;
  if (!curDir) return;
  const found = findRawEntry(curDir, String(selected.value));
  if (!found || !found[1].userCreated) return;
  const [oldRaw, node] = found;
  const newRaw = node.dir ? `${next}/` : next;
  if (Object.hasOwn(curDir, newRaw)) {
    notify("thunar: name already exists", { key: "thunar" });
    return;
  }
  delete curDir[oldRaw];
  curDir[newRaw] = node;
  if (node.live) {
    const nextPath = [...activeTab.value.cwd, next].join("/");
    liveFiles[nextPath] = liveFiles[node.live] ?? "";
    delete liveFiles[node.live];
    node.live = nextPath;
  }
  selected.value = next;
  vfsTick.value += 1;
  notify(`Renamed to ${next}`, { key: "thunar" });
};

const onCommand = (name) => {
  syncActiveTabFromDom();
  const t = activeTab.value;
  if (name.startsWith("Close tab:")) return;
  if (name === "New tab") {
    const nt = makeTab(t.cwd);
    tabs.value.push(nt);
    activeTabId.value = nt.id;
    /* Activate the newly created tab inside J3FileBrowser so its internal
       active tab matches activeTabId immediately. */
    nextTick(() => {
      const tabButtons = explorerEl.value?.querySelectorAll('[role="tab"]');
      const last = tabButtons?.[tabs.value.length - 1];
      if (last && last.getAttribute("aria-selected") !== "true") last.click();
    });
    return;
  }
  const curDir = walkVfs(t.cwd, ".")?.node.dir;
  if (name.startsWith("New ") && curDir) {
    const isFolder = /folder/i.test(name);
    const base = isFolder ? "new-folder" : /markdown/i.test(name) ? "untitled.md" : "untitled.txt";
    const key = uniqueKey(curDir, base, isFolder ? "/" : "");
    const clean = key.replace(/\/$/, "");
    if (isFolder) {
      curDir[key] = { dir: {}, userCreated: true };
    } else {
      const fullPath = [...t.cwd, clean].join("/");
      liveFiles[fullPath] = `# ${clean}\n`;
      curDir[key] = { live: fullPath, editable: true, userCreated: true, note: "new file" };
    }
    selected.value = clean;
    vfsTick.value += 1;
    notify(`Created ${clean}`, { key: "thunar" });
    return;
  }
  if ((name === "Copy" || name === "Cut") && selected.value && curDir) {
    const found = findRawEntry(curDir, String(selected.value));
    if (!found) return;
    clipboard.value = { mode: name.toLowerCase(), cwd: [...t.cwd], raw: found[0], node: found[1] };
    notify(`${name === "Cut" ? "Cut" : "Copied"} ${selected.value}`, { key: "thunar" });
    return;
  }
  if (name === "Paste" && clipboard.value && curDir) {
    const cb = clipboard.value;
    const base = cb.raw.replace(/\/$/, "");
    const isDir = Boolean(cb.node.dir);
    const key = uniqueKey(curDir, isDir ? `${base}-copy` : base.replace(/(\.[^.]+)?$/, "-copy$1"), isDir ? "/" : "");
    const clean = key.replace(/\/$/, "");
    if (isDir) {
      curDir[key] = { dir: { ...cb.node.dir }, userCreated: true };
    } else {
      const fullPath = [...t.cwd, clean].join("/");
      liveFiles[fullPath] = readVfsText(cb.node) ?? "";
      curDir[key] = { live: fullPath, editable: true, userCreated: true };
    }
    if (cb.mode === "cut" && cb.node.userCreated) {
      const srcDir = walkVfs(cb.cwd, ".")?.node.dir;
      if (srcDir) delete srcDir[cb.raw];
      clipboard.value = null;
    }
    selected.value = clean;
    vfsTick.value += 1;
    notify(`Pasted ${clean}`, { key: "thunar" });
    return;
  }
  if (name === "Rename" && selected.value && curDir) {
    const found = findRawEntry(curDir, String(selected.value));
    if (!found?.[1]?.userCreated) {
      notify("Protected site entry", { key: "thunar", message: "Create a new file or folder to rename it." });
      return;
    }
    renameText.value = String(selected.value);
    renaming.value = true;
    nextTick(() => renameEl.value?.querySelector("input")?.focus());
    return;
  }
  if (name === "Share" && selected.value && curDir) {
    const found = findRawEntry(curDir, String(selected.value));
    const node = found?.[1];
    const target =
      node?.href ??
      (node?.route ? `${ORIGIN}/${node.route}/` : `/home/j3w1/${[...t.cwd, selected.value].join("/")}`);
    navigator.clipboard?.writeText(target).catch(() => {});
    notify("Copied path to clipboard", { key: "thunar", message: target });
    return;
  }
  if (name === "Delete" && selected.value && curDir) {
    const found = findRawEntry(curDir, String(selected.value));
    if (!found?.[1]?.userCreated) {
      notify("Protected site entry", { key: "thunar", message: "Core site entries cannot be deleted." });
      return;
    }
    delete curDir[found[0]];
    selected.value = "";
    vfsTick.value += 1;
    notify(`Deleted ${found[0].replace(/\/$/, "")}`, { key: "thunar" });
    return;
  }
  if (name.startsWith("View ") || name === "More") {
    showHidden.value = !showHidden.value;
    notify(`thunar: dotfiles ${showHidden.value ? "shown" : "hidden"}`, { key: "thunar" });
    return;
  }
  notify(`thunar: ${name}`, { key: "thunar" });
};
</script>
<template>
  <div ref="explorerEl" class="wm-explorer" :data-content-list="gallery ? 'photography' : undefined">
    <J3FileBrowser
      :model-value="currentKey"
      v-model:expanded="expanded"
      v-model:selected="selected"
      explorer
      :selectable="false"
      :tabs="browserTabs"
      :path="pathSegments"
      :items="tree"
      :rows="rows"
      :pinned="pinned"
      :current-place="currentPlace"
      :total="rows.length"
      :clipboard="clipboard !== null"
      :can-back="canBack"
      :can-forward="canForward"
      :can-up="canUp"
      @update:model-value="onTreeSelect"
      @place="onPlace"
      @navigate="onNavigate"
      @open="onOpen"
      @tab="onTab"
      @close-tab="onCloseTab"
      @command="onCommand"
    />
    <form v-if="renaming" ref="renameEl" class="wm-rename" @submit.prevent="commitRename">
      <J3Cluster>
        <J3TextField v-model="renameText" label="New name" />
        <J3Button variant="primary" type="submit">Rename</J3Button>
        <J3Button variant="tertiary" @click="renaming = false">Cancel</J3Button>
      </J3Cluster>
    </form>
  </div>
</template>
