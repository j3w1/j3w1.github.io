<script setup>
/* dmenu command launcher: exact/prefix/substring/alias/subsequence ranking,
   arrow wrap, pointerenter hover selection, Escape focus restore, and i3-msg fall-through. */
import { J3ScrollArea } from "@j3w1/ui";
import { computed, nextTick, ref, watch } from "vue";
import { site } from "./content.js";
import { allWorkspaces, announce, notify, ui, wm } from "./wm.js";

const dlg = ref(null);
const inputEl = ref(null);
const query = ref("");
const sel = ref(0);
let returnFocus = null;

const catalogue = computed(() => {
  if (!ui.menu) return [];
  const base = [
    ...allWorkspaces.value.map((w) => ({
      label: `open ${w.label}`,
      aliases: `workspace ${w.num} ${w.key}`,
      run: () => wm.openWorkspace(w.key),
    })),
    { label: "open github", aliases: "profile", run: () => window.open(site.identity.github, "_blank", "noopener") },
    { label: "help", aliases: "keys shortcuts", run: () => { ui.help = true; } },
  ];
  return [...base, ...wm.commands()];
});

const scoreItem = (item, q) => {
  if (!q) return 10;
  const label = item.label.toLowerCase();
  const aliases = (item.aliases ?? "").toLowerCase();
  if (label === q) return 0;
  if (label.startsWith(q)) return 1;
  if (label.includes(q)) return 2;
  if (aliases.split(/\s+/).some((tok) => tok === q || tok.startsWith(q))) return 3;
  if (aliases.includes(q)) return 4;
  /* Subsequence match */
  const hay = `${label} ${aliases}`;
  let idx = 0;
  for (const ch of q) {
    idx = hay.indexOf(ch, idx);
    if (idx < 0) return -1;
    idx += 1;
  }
  return 5;
};

const matches = computed(() => {
  const q = query.value.trim().toLowerCase();
  return catalogue.value
    .map((item, order) => ({ item, rank: scoreItem(item, q), order }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map((x) => x.item);
});

watch(matches, (list) => {
  if (sel.value >= list.length) sel.value = 0;
});

const activeOptionId = computed(() => (matches.value.length ? `command-result-${sel.value}` : undefined));

const close = (restore = true) => {
  ui.menu = false;
  if (dlg.value?.open) dlg.value.close();
  if (restore && returnFocus?.isConnected) {
    const target = returnFocus;
    returnFocus = null;
    nextTick(() => target.focus({ preventScroll: true }));
  } else {
    returnFocus = null;
  }
};

watch(
  () => ui.menu,
  (open) => {
    if (open) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      query.value = "";
      sel.value = 0;
      nextTick(() => {
        if (dlg.value && !dlg.value.open) dlg.value.showModal();
        inputEl.value?.focus({ preventScroll: true });
      });
    } else if (dlg.value?.open) {
      dlg.value.close();
    }
  },
);

const runSelection = (item) => {
  close(false);
  setTimeout(() => {
    const res = item.run();
    if (typeof res === "string" && res) {
      announce(`i3-msg: ${res}`);
      notify("i3-msg", { message: res, key: "i3-msg", timeout: 6000 });
    }
  }, 0);
};

const submit = () => {
  const list = matches.value;
  if (list.length) {
    runSelection(list[sel.value] ?? list[0]);
    return;
  }
  const text = query.value.trim();
  close(false);
  if (!text) return;
  setTimeout(() => {
    const res = wm.runCommand(text);
    if (res) {
      announce(`i3-msg: ${res}`);
      notify("i3-msg", { message: res, key: "i3-msg", timeout: 6000 });
    }
  }, 0);
};

const onKey = (e) => {
  const n = matches.value.length;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    close(true);
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    e.stopPropagation();
    submit();
    return;
  }
  if (n && (e.key === "ArrowDown" || e.key === "ArrowRight")) {
    e.preventDefault();
    sel.value = (sel.value + 1) % n;
  } else if (n && (e.key === "ArrowUp" || e.key === "ArrowLeft")) {
    e.preventDefault();
    sel.value = (sel.value - 1 + n) % n;
  }
};

const onBackdrop = (e) => {
  if (e.target === dlg.value) close(true);
};
</script>
<template>
  <dialog
    id="command-launcher"
    ref="dlg"
    class="wm-launcher"
    aria-label="dmenu command launcher"
    @cancel.prevent="close(true)"
    @click="onBackdrop"
  >
    <div class="wm-launcher-bar">
      <span id="command-prefix" class="wm-launcher-prefix">{{ ui.prefix }}</span>
      <input
        id="command-input"
        ref="inputEl"
        v-model="query"
        class="wm-launcher-input"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded="true"
        aria-controls="command-results"
        :aria-activedescendant="activeOptionId"
        aria-label="Run command"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        placeholder="Type an i3 command or program…"
        @keydown="onKey"
      >
    </div>
    <J3ScrollArea class="wm-launcher-scroll" label="Matching commands">
      <ul id="command-results" class="wm-launcher-results" role="listbox">
        <li
          v-for="(item, i) in matches"
          :id="`command-result-${i}`"
          :key="item.label"
          role="option"
          class="wm-launcher-option"
          :class="{ 'is-selected': i === sel }"
          :aria-selected="String(i === sel)"
          @pointerenter="sel = i"
          @mousedown.prevent
          @click="runSelection(item)"
        >{{ item.label }}</li>
      </ul>
    </J3ScrollArea>
  </dialog>
</template>
