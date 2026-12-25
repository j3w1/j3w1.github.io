<script setup>
/* Terminal: J3Terminal holds scrollback, last line is interactive Arch zsh prompt,
   Ctrl+Shift+C / compact auto-sized top-right J3CopyButton copies selection. */
import { J3CopyButton, J3Terminal } from "@j3w1/ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { HOST } from "./content.js";
import { notify } from "./wm.js";

const props = defineProps({
  lines: Array,
  shell: Object,
  label: { type: String, default: "Terminal" },
  active: Boolean,
});

const box = ref(null);
const input = ref(null);
const height = ref(200);
const value = ref("");
const picked = ref("");
let at = 0;
let seen = null;
let typing = false;

const rows = computed(() =>
  props.shell ? [...props.shell.lines, { path: props.shell.path(), input: true }] : (props.lines ?? []),
);

const colCh = (list) => Math.max(0, ...(list ?? []).map(([n]) => String(n ?? "").length)) + 2;

const scrollEnd = () =>
  nextTick(() => {
    const v = box.value?.querySelector(".j3-scroll-area-viewport");
    if (v) v.scrollTop = v.scrollHeight;
    if (typing && document.activeElement === document.body) input.value?.focus({ preventScroll: true });
    typing = false;
  });

watch(() => rows.value.length, scrollEnd);

const readSelection = () => {
  const sel = getSelection();
  if (!sel || sel.isCollapsed) {
    picked.value = "";
    return;
  }
  const txt = String(sel).trim();
  picked.value = txt && box.value && sel.anchorNode && box.value.contains(sel.anchorNode) ? txt : "";
};

const copySelection = async (txt = picked.value) => {
  if (!txt) return false;
  try {
    await navigator.clipboard?.writeText(txt);
  } catch {
    /* clipboard fallback */
  }
  notify("Copied to clipboard", { key: "copy", message: txt.slice(0, 48), timeout: 2200 });
  return true;
};

const onTermKey = (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "c") {
    readSelection();
    if (picked.value) {
      e.preventDefault();
      e.stopPropagation();
      copySelection(picked.value);
    }
  }
};

onMounted(() => {
  seen = new ResizeObserver(() => {
    if (box.value) height.value = Math.max(120, box.value.clientHeight + 2);
  });
  seen.observe(box.value);
  document.addEventListener("selectionchange", readSelection);
  addEventListener("keydown", onTermKey);
});

onBeforeUnmount(() => {
  seen?.disconnect();
  document.removeEventListener("selectionchange", readSelection);
  removeEventListener("keydown", onTermKey);
});

const key = (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "c") {
    readSelection();
    if (picked.value) {
      e.preventDefault();
      e.stopPropagation();
      copySelection(picked.value);
      return;
    }
  }
  const sh = props.shell;
  if (!sh) return;
  const set = (v) => {
    e.preventDefault();
    value.value = v;
  };
  if (e.altKey || e.isComposing) return;
  typing = true;
  if (e.key === "Enter") {
    const v = value.value;
    set("");
    sh.exec(v);
    at = sh.history.length;
    scrollEnd();
  } else if (e.key === "Tab" && !e.shiftKey) {
    set(sh.complete(value.value));
    scrollEnd();
  } else if (e.key === "ArrowUp") {
    at = Math.max(0, at - 1);
    set(sh.history[at] ?? "");
  } else if (e.key === "ArrowDown") {
    at = Math.min(sh.history.length, at + 1);
    set(sh.history[at] ?? "");
  } else if (e.key === "c" && e.ctrlKey) {
    e.preventDefault();
    sh.cancel(value.value);
    value.value = "";
    scrollEnd();
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    input.value?.closest("[data-wm-window]")?.focus();
  }
};

const click = (e) => {
  const sel = getSelection();
  if (!e.target.closest("a, input, button") && (!sel || sel.isCollapsed)) {
    input.value?.focus({ preventScroll: true });
  }
};
</script>
<template>
  <div ref="box" class="wm-term terminal-buffer" @click="click" @keydown="onTermKey">
    <span v-if="picked" class="wm-term-copy">
      <J3CopyButton
        :text="picked"
        label="Copy selection"
        @copy="notify('Copied to clipboard', { key: 'copy', message: picked.slice(0, 48), timeout: 2200 })"
      />
    </span>
    <J3Terminal :lines="rows" :height="height" :label="label" :selectable="true">
      <template #line="{ line }">
        <ul v-if="line.kind === 'list' && line.rows" class="terminal-list">
          <li v-for="([name, note, href], i) in line.rows" :key="i">
            <a
              v-if="href"
              class="j3-terminal-t-link"
              :style="{ flexBasis: `${colCh(line.rows)}ch`, width: `${colCh(line.rows)}ch` }"
              :href="href"
              target="_blank"
              rel="noopener"
            >{{ `${name} ` }}</a>
            <span
              v-else
              class="j3-terminal-t-hi"
              :style="{ flexBasis: `${colCh(line.rows)}ch`, width: `${colCh(line.rows)}ch` }"
            >{{ `${name} ` }}</span>
            <span>{{ note }}</span>
          </li>
        </ul>
        <pre v-else-if="line.kind === 'dotfile'" class="terminal-dotfile">{{ line.text }}</pre>
        <span v-else-if="line.kind === 'identity'" class="identity-output">
          <template v-for="([text, tone], i) in line.parts" :key="i">
            <span :class="tone && `j3-terminal-t-${tone}`">{{ text }}</span>
          </template>
        </span>
        <template v-else-if="line.parts">
          <template v-for="([text, tone, href, fill], i) in line.parts" :key="i">
            <a v-if="href" :class="`j3-terminal-t-${tone}`" :href="href" target="_blank" rel="noopener">{{ text }}</a>
            <span v-else :class="tone && `j3-terminal-t-${tone}`" :style="fill && { background: fill }">{{ text || " " }}</span>
          </template>
        </template>
        <label v-else class="wm-prompt shell-prompt agnoster">
          <span class="j3-terminal-t-user">{{ HOST }}</span>
          <span class="j3-terminal-t-path prompt-path">{{ line.path }}</span>
          <span class="j3-terminal-t-sigil">$</span>
          <input
            v-if="line.input"
            ref="input"
            v-model="value"
            class="wm-input shell-input"
            aria-label="Terminal command"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="go"
            @keydown="key"
          >
          <span v-else-if="line.cmd" class="j3-terminal-t-cmd">{{ line.cmd }}</span>
          <span v-else class="wm-block" aria-hidden="true" />
        </label>
      </template>
    </J3Terminal>
  </div>
</template>
