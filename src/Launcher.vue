<script setup>
/* dmenu command launcher styled on @j3w1/ui J3CommandPalette tokens:
   exact/prefix/substring/alias/subsequence ranking, grouped catalogue, arrow wrap,
   pointerenter hover selection, Escape focus restore, and i3-msg fall-through. */
import { J3Icon, J3Kbd, J3ScrollArea } from "@j3w1/ui";
import { computed, nextTick, ref, watch } from "vue";
import { site } from "./content.js";
import { allWorkspaces, announce, notify, ui, wm } from "./wm.js";

const dlg = ref(null);
const inputEl = ref(null);
const query = ref("");
const sel = ref(0);
let returnFocus = null;

const GROUP_ORDER = ["Run", "Open", "Window", "Workspace", "Session"];
const groupOf = (l) => (
  /^exec|^wallpaper|^vim|^picom/.test(l)
    ? "Run"
    : /^open|^help|^rofi/.test(l)
      ? "Open"
      : /^(i3exit|exit|lock|boot|notify|dunstctl|restart|reload)/.test(l)
        ? "Session"
        : /workspace|rename/.test(l)
          ? "Workspace"
          : "Window"
);
const KEYS_OF = {
  "layout tabbed": ["W"],
  "layout stacking": ["S"],
  "layout toggle split": ["E"],
  "fullscreen toggle": ["F"],
  kill: ["Q"],
  restart: ["Shift", "R"],
  reload: ["Shift", "C"],
  "mode resize": ["R"],
  "mode system": ["0"],
  "split h": ["B"],
  "split v": ["V"],
  "scratchpad show": ["-"],
  "bar mode toggle": ["M"],
  "focus parent": ["A"],
  "exec urxvt": ["Alt", "Enter"],
  rofi: ["Alt", "Tab"],
};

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
  return [...base, ...wm.commands()].map((c) => ({
    ...c,
    group: groupOf(c.label),
    shortcut: KEYS_OF[c.label] ?? null,
  }));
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
  const scored = catalogue.value
    .map((item, order) => ({
      item,
      rank: scoreItem(item, q),
      groupRank: GROUP_ORDER.indexOf(item.group),
      order,
    }))
    .filter((x) => x.rank >= 0);
  if (!q) {
    scored.sort((a, b) => a.groupRank - b.groupRank || a.order - b.order);
  } else {
    scored.sort((a, b) => a.rank - b.rank || a.groupRank - b.groupRank || a.order - b.order);
  }
  return scored.map((x, flatIndex) => ({ ...x.item, flatIndex }));
});

const groupedMatches = computed(() => {
  const q = query.value.trim();
  if (q) return [{ name: "Matches", items: matches.value }];
  const groups = [];
  for (const name of GROUP_ORDER) {
    const items = matches.value.filter((item) => item.group === name);
    if (items.length) groups.push({ name, items });
  }
  return groups;
});

watch(matches, (list) => {
  if (sel.value >= list.length) sel.value = 0;
});

watch(sel, (idx) => {
  nextTick(() => {
    document.getElementById(`command-result-${idx}`)?.scrollIntoView({ block: "nearest" });
  });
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
    class="j3-command-palette wm-launcher"
    aria-label="dmenu command launcher"
    @cancel.prevent="close(true)"
    @click="onBackdrop"
  >
    <div class="j3-command-palette-content">
      <header class="j3-command-palette-header">
        <h2 class="j3-command-palette-title"><span id="command-prefix">{{ ui.prefix }}</span> dmenu</h2>
        <button type="button" class="j3-command-palette-close" aria-label="Close" @click="close(true)">
          <J3Icon name="close" :size="16" />
        </button>
      </header>
      <div class="j3-command-palette-body wm-launcher-body">
        <div class="j3-command-palette-input-box">
          <span class="j3-command-palette-search-icon" aria-hidden="true">
            <J3Icon name="search" :size="14" />
          </span>
          <input
            id="command-input"
            ref="inputEl"
            v-model="query"
            class="j3-command-palette-input"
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
            placeholder="Search by name or task"
            @keydown="onKey"
          >
          <span class="j3-command-palette-count">{{ matches.length }}</span>
        </div>
        <J3ScrollArea class="j3-command-palette-scroll wm-launcher-scroll" label="Matching commands">
          <div id="command-results" role="listbox" aria-label="Matching commands">
            <template v-if="matches.length">
              <template v-for="grp in groupedMatches" :key="grp.name">
                <div class="j3-command-palette-group" role="presentation">
                  <span>{{ grp.name }}</span>
                  <small>{{ grp.items.length }}</small>
                </div>
                <div
                  v-for="item in grp.items"
                  :key="item.label"
                  class="j3-command-palette-option wm-launcher-row"
                  :data-selected="item.flatIndex === sel ? 'true' : undefined"
                  @pointerenter="sel = item.flatIndex"
                  @mousedown.prevent
                  @click="runSelection(item)"
                >
                  <span v-if="item.flatIndex === sel" class="j3-command-palette-tick" aria-hidden="true">
                    <J3Icon name="check" :size="12" />
                  </span>
                  <button
                    :id="`command-result-${item.flatIndex}`"
                    type="button"
                    role="option"
                    class="j3-command-palette-text wm-launcher-hit"
                    :class="{ 'is-selected': item.flatIndex === sel }"
                    :aria-selected="String(item.flatIndex === sel)"
                    @pointerenter="sel = item.flatIndex"
                  >{{ item.label }}</button>
                  <span v-if="item.shortcut" class="j3-command-palette-option-keys" aria-hidden="true">
                    <J3Kbd v-for="(k, ki) in item.shortcut" :key="ki">{{ k }}</J3Kbd>
                  </span>
                </div>
              </template>
            </template>
            <p v-else class="j3-command-palette-empty">Press Enter to run as i3-msg.</p>
          </div>
        </J3ScrollArea>
      </div>
      <footer class="j3-command-palette-footer">
        <div class="j3-command-palette-keys">
          <J3Kbd>↑</J3Kbd><J3Kbd>↓</J3Kbd><span>Move</span>
          <J3Kbd>Enter</J3Kbd><span>Open</span>
          <J3Kbd>Esc</J3Kbd><span>Close</span>
        </div>
      </footer>
    </div>
  </dialog>
</template>
