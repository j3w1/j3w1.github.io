<script setup>
/* Interactive Vim buffer: j/k/gg/G navigation, /search + n/N, :e/:w/:q/:wq/:help,
   and i/Esc insert mode on editable dotfiles with Shift+C live hot-reload support. */
import { J3Prose, J3ScrollArea } from "@j3w1/ui";
import { computed, nextTick, ref, watch } from "vue";
import { readVfsText, walkVfs, writeVfs } from "../vfs.js";
import { markConfigEdited, notify, wm } from "../wm.js";

const props = defineProps({
  winId: String,
  name: String,
  filePath: String,
  type: { type: String, default: "markdown" },
  pos: { type: String, default: "1,1" },
  mode: { type: String, default: "NORMAL" },
  plain: Boolean,
});

const root = ref(null);
const cmdInput = ref(null);
const editor = ref(null);
const activeFile = ref(props.filePath ?? "");
const vimMode = ref(props.mode);
const cmdPrefix = ref(":");
const cmdText = ref("");
const statusMsg = ref("");
const query = ref("");
const cursor = ref(0);
const dirty = ref(false);
let lastG = 0;

const fileNode = computed(() => (activeFile.value ? walkVfs([], activeFile.value) : null));
const isEditable = computed(() => Boolean(fileNode.value?.node?.editable));
const bufText = ref(fileNode.value ? (readVfsText(fileNode.value.node) ?? "") : "");

watch(activeFile, () => {
  const hit = fileNode.value;
  bufText.value = hit ? (readVfsText(hit.node) ?? "") : "";
  dirty.value = false;
  cursor.value = 0;
  query.value = "";
});

const lines = computed(() => bufText.value.split("\n"));
const displayName = computed(() => (activeFile.value ? `~/${activeFile.value}${dirty.value ? " [+]" : ""}` : props.name));
const displayType = computed(() => (activeFile.value.endsWith("config") || activeFile.value.endsWith("rc") ? "conf" : props.type));
const displayPos = computed(() => (activeFile.value ? `${cursor.value + 1},1` : props.pos));

const matches = computed(() => {
  if (!query.value || !activeFile.value) return [];
  const q = query.value.toLowerCase();
  return lines.value.map((l, i) => (l.toLowerCase().includes(q) ? i : -1)).filter((i) => i >= 0);
});

const highlightParts = (line) => {
  if (!query.value) return [[line, false]];
  const q = query.value;
  const lo = line.toLowerCase();
  const ql = q.toLowerCase();
  const out = [];
  let i = 0;
  while (i < line.length) {
    const idx = lo.indexOf(ql, i);
    if (idx < 0) {
      out.push([line.slice(i), false]);
      break;
    }
    if (idx > i) out.push([line.slice(i, idx), false]);
    out.push([line.slice(idx, idx + q.length), true]);
    i = idx + q.length;
  }
  return out.length ? out : [[line, false]];
};

const scrollToLine = (idx) =>
  nextTick(() => {
    const el = root.value?.querySelector(`[data-ln="${idx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  });

const jumpMatch = (dir) => {
  const list = matches.value;
  if (!list.length) {
    statusMsg.value = `Pattern not found: ${query.value}`;
    return;
  }
  const next =
    dir > 0
      ? (list.find((i) => i > cursor.value) ?? list[0])
      : ([...list].reverse().find((i) => i < cursor.value) ?? list.at(-1));
  cursor.value = next;
  statusMsg.value = `/${query.value} [${list.indexOf(next) + 1}/${list.length}]`;
  scrollToLine(next);
};

const saveBuffer = () => {
  if (!activeFile.value) {
    statusMsg.value = "E32: No file name";
    return false;
  }
  writeVfs(activeFile.value, bufText.value);
  if (activeFile.value === ".config/i3/config") markConfigEdited();
  dirty.value = false;
  statusMsg.value = `"~/${activeFile.value}" ${lines.value.length}L written`;
  const hint = activeFile.value === ".config/i3/config" ? "Press Shift+C to reload live i3 config." : "";
  notify(`vim: wrote ~/${activeFile.value}`, { key: "vim", message: hint, timeout: 4500 });
  return true;
};

const runCmd = () => {
  const raw = cmdText.value.trim();
  vimMode.value = props.mode;
  cmdText.value = "";
  if (cmdPrefix.value === "/") {
    query.value = raw;
    if (raw) {
      if (activeFile.value) jumpMatch(1);
      else statusMsg.value = `/${raw}`;
    }
    return;
  }
  if (!raw) return;
  if (/^\d+$/.test(raw)) {
    cursor.value = Math.max(0, Math.min(lines.value.length - 1, Number(raw) - 1));
    scrollToLine(cursor.value);
    return;
  }
  if (raw === "w") { saveBuffer(); return; }
  if (raw === "q" || raw === "q!") {
    wm.killWindow(props.winId ?? wm.processList().find((p) => p.focused)?.id);
    return;
  }
  if (raw === "wq" || raw === "x") {
    saveBuffer();
    wm.killWindow(props.winId ?? wm.processList().find((p) => p.focused)?.id);
    return;
  }
  if (raw === "help") { wm.spawn("man"); return; }
  if (raw.startsWith("e ")) {
    const target = raw.slice(2).trim();
    const hit = walkVfs([], target);
    if (!hit || hit.node.dir) {
      statusMsg.value = `E484: Can't open file ${target}`;
      return;
    }
    if (activeFile.value) {
      activeFile.value = hit.key;
      statusMsg.value = `"~/${hit.key}"`;
    } else {
      wm.openFile(hit.key);
    }
    return;
  }
  statusMsg.value = `E492: Not an editor command: ${raw}`;
};

const onKey = (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (vimMode.value === "INSERT") {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      vimMode.value = props.mode;
      root.value?.focus({ preventScroll: true });
    }
    return;
  }
  if (vimMode.value === "CMD" || vimMode.value === "SEARCH") return;
  if (e.key === ":" || e.key === "/") {
    e.preventDefault();
    e.stopPropagation();
    cmdPrefix.value = e.key;
    cmdText.value = "";
    vimMode.value = e.key === ":" ? "CMD" : "SEARCH";
    nextTick(() => cmdInput.value?.focus({ preventScroll: true }));
    return;
  }
  if (e.key === "i" && activeFile.value && isEditable.value) {
    e.preventDefault();
    e.stopPropagation();
    vimMode.value = "INSERT";
    statusMsg.value = "-- INSERT --";
    nextTick(() => editor.value?.focus({ preventScroll: true }));
    return;
  }
  if (!activeFile.value) return;
  if (e.key === "j" || e.key === "ArrowDown") {
    e.preventDefault();
    e.stopPropagation();
    cursor.value = Math.min(lines.value.length - 1, cursor.value + 1);
    scrollToLine(cursor.value);
  } else if (e.key === "k" || e.key === "ArrowUp") {
    e.preventDefault();
    e.stopPropagation();
    cursor.value = Math.max(0, cursor.value - 1);
    scrollToLine(cursor.value);
  } else if (e.key === "G") {
    e.preventDefault();
    e.stopPropagation();
    cursor.value = Math.max(0, lines.value.length - 1);
    scrollToLine(cursor.value);
  } else if (e.key === "g") {
    const now = performance.now();
    if (now - lastG < 450) {
      e.preventDefault();
      e.stopPropagation();
      cursor.value = 0;
      scrollToLine(0);
    }
    lastG = now;
  } else if (e.key === "n" && query.value) {
    e.preventDefault();
    e.stopPropagation();
    jumpMatch(1);
  } else if (e.key === "N" && query.value) {
    e.preventDefault();
    e.stopPropagation();
    jumpMatch(-1);
  }
};

const onCmdKey = (e) => {
  e.stopPropagation();
  if (e.key === "Enter") {
    e.preventDefault();
    runCmd();
    root.value?.focus({ preventScroll: true });
  } else if (e.key === "Escape") {
    e.preventDefault();
    vimMode.value = props.mode;
    cmdText.value = "";
    root.value?.focus({ preventScroll: true });
  }
};
</script>
<template>
  <div ref="root" class="wm-vim" tabindex="-1" @keydown="onKey">
    <J3ScrollArea v-if="vimMode !== 'INSERT'" class="wm-scroll" :label="displayName">
      <div class="wm-page">
        <J3Prose as="div" class="wm-buffer" :class="{ 'wm-buffer--plain': plain }" :selectable="true" :copyable="false">
          <template v-if="activeFile">
            <p
              v-for="(line, idx) in lines"
              :key="idx"
              :data-ln="idx"
              class="ln"
              :class="{ 'ln--at': idx === cursor, 'ln--blank': !line, 'wm-comment': line.trimStart().startsWith('#') }"
              @click="cursor = idx"
            >
              <template v-for="([seg, hi], k) in highlightParts(line)" :key="k">
                <mark v-if="hi" class="wm-hl">{{ seg }}</mark>
                <template v-else>{{ seg }}</template>
              </template>
            </p>
          </template>
          <slot v-else />
        </J3Prose>
        <pre v-if="!plain" class="wm-tilde" aria-hidden="true">{{ "~\n".repeat(60) }}</pre>
      </div>
    </J3ScrollArea>
    <textarea
      v-else
      ref="editor"
      v-model="bufText"
      v-j3-scroll
      class="wm-vim-edit"
      :aria-label="`Edit ${displayName}`"
      spellcheck="false"
      @input="dirty = true"
      @keydown.stop="onKey"
    />
    <p v-if="vimMode === 'CMD' || vimMode === 'SEARCH'" class="wm-mode wm-mode--cmd">
      <b>{{ cmdPrefix }}</b>
      <input
        ref="cmdInput"
        v-model="cmdText"
        class="wm-input"
        :aria-label="cmdPrefix === ':' ? 'Vim command' : 'Vim search'"
        autocomplete="off"
        spellcheck="false"
        @keydown="onCmdKey"
      >
    </p>
    <p v-else class="wm-mode">
      <b>{{ vimMode }}</b>
      <span>{{ displayName }}</span>
      <span v-if="statusMsg" class="wm-vim-msg">{{ statusMsg }}</span>
      <i />
      <span v-if="isEditable && vimMode === 'NORMAL'" class="wm-wide">i edit · :w save</span>
      <span class="wm-wide">utf-8</span>
      <span>{{ displayType }}</span>
      <span>{{ displayPos }}</span>
    </p>
  </div>
</template>
