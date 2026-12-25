<script setup>
/* htop: live open windows as processes, arrow-key selection, F4 filter,
   F5 live i3 container tree, F6 sort, F9 kill real window, unclipped F10 Quit. */
import { J3Button, J3Kbd, J3ScrollArea, J3SearchField, J3Table } from "@j3w1/ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { uptime } from "../shell.js";
import { ui, windows, wm } from "../wm.js";

const props = defineProps({ id: String });
const box = ref(null);
const filterEl = ref(null);
const narrow = ref(false);
const now = ref(0);
const rate = ref(60);
const at = ref(props.id);
const treeMode = ref(false);
const filtering = ref(false);
const query = ref("");
const SORTS = ["pid", "state", "cmd"];
const sortIdx = ref(0);
let frames = 0;
let last = performance.now();
let raf = 0;
let seen = null;

const count = () => {
  frames += 1;
  raf = requestAnimationFrame(count);
};
const timer = setInterval(() => {
  if (document.hidden) return;
  const t = performance.now();
  rate.value = Math.min(60, Math.round((frames * 1000) / Math.max(1, t - last)));
  frames = 0;
  last = t;
  now.value += 1;
}, 1000);
count();

onMounted(() => {
  seen = new ResizeObserver(() => {
    narrow.value = (box.value?.clientWidth ?? 400) < 280;
  });
  seen.observe(box.value);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  cancelAnimationFrame(raf);
  seen?.disconnect();
});

const heap = () => (now.value, performance.memory);
const bars = (r) => "|".repeat(Math.min(20, Math.max(0, Math.round(r * 20)))).padEnd(20);
const sortKey = computed(() => SORTS[sortIdx.value]);

const columns = computed(() =>
  narrow.value
    ? [
        { key: "pid", label: "PID", width: 52 },
        { key: "state", label: "S", width: 28 },
        { key: "cmd", label: treeMode.value ? "TREE" : "CMD", fill: true },
      ]
    : [
        { key: "pid", label: "PID", width: 56 },
        { key: "user", label: "USER", width: 56 },
        { key: "state", label: "S", width: 32 },
        { key: "cmd", label: treeMode.value ? "COMMAND (tree)" : `COMMAND (sort: ${sortKey.value})`, fill: true },
      ],
);

const rows = computed(() => {
  let list = treeMode.value
    ? wm.treeDump()
    : wm.processList().map((p, i) => ({
        id: p.id,
        pid: String(1000 + i),
        user: "j3w1",
        state: p.hidden ? "S" : "R",
        cmd: p.cmd,
        isWin: true,
      }));
  const q = query.value.trim().toLowerCase();
  if (q) list = list.filter((r) => `${r.pid} ${r.cmd} ${r.state}`.toLowerCase().includes(q));
  if (!treeMode.value && sortKey.value !== "pid") {
    list = [...list].sort((a, b) => String(a[sortKey.value]).localeCompare(String(b[sortKey.value])));
  }
  return list;
});

const rowId = (e) => e.target.closest("tbody tr")?.querySelector("[data-id]")?.dataset.id;
const pick = (e) => { const id = rowId(e); if (id) at.value = id; };
const focusRow = (e) => { const id = rowId(e); if (id && windows[id]) wm.focusWindow(id); };
const toggleFilter = () => {
  filtering.value = !filtering.value;
  if (!filtering.value) query.value = "";
  else nextTick(() => filterEl.value?.querySelector("input")?.focus());
};
const toggleTree = () => { treeMode.value = !treeMode.value; };
const cycleSort = () => {
  treeMode.value = false;
  sortIdx.value = (sortIdx.value + 1) % SORTS.length;
};
const kill = () => {
  if (windows[at.value] || at.value?.startsWith("conky")) {
    at.value.startsWith("conky") ? wm.spawn("conky") : wm.killWindow(at.value);
    at.value = props.id;
  }
};

const onKey = (e) => {
  if (e.target.closest("input")) {
    if (e.key === "Escape") {
      e.stopPropagation();
      toggleFilter();
      box.value?.focus();
    }
    return;
  }
  if (e.key === "ArrowDown" || e.key === "j") {
    e.preventDefault();
    e.stopPropagation();
    const list = rows.value;
    const idx = list.findIndex((r) => r.id === at.value);
    if (list.length) at.value = list[Math.min(list.length - 1, idx + 1)].id;
  } else if (e.key === "ArrowUp" || e.key === "k") {
    e.preventDefault();
    e.stopPropagation();
    const list = rows.value;
    const idx = list.findIndex((r) => r.id === at.value);
    if (list.length) at.value = list[Math.max(0, idx - 1)].id;
  } else if (e.key === "F4") { e.preventDefault(); e.stopPropagation(); toggleFilter(); }
  else if (e.key === "F5") { e.preventDefault(); e.stopPropagation(); toggleTree(); }
  else if (e.key === "F6") { e.preventDefault(); e.stopPropagation(); cycleSort(); }
  else if (e.key === "F9") { e.preventDefault(); e.stopPropagation(); kill(); }
  else if (e.key === "F10") { e.preventDefault(); e.stopPropagation(); wm.killWindow(props.id); }
};
</script>
<template>
  <div ref="box" class="wm-htop" tabindex="-1" @keydown="onKey">
    <pre class="wm-meters"><b>Frm</b>[<i>{{ bars(rate / 60) }}</i> {{ rate }} fps]
<template v-if="heap()"><b>Mem</b>[<i>{{ bars(heap().usedJSHeapSize / heap().jsHeapSizeLimit) }}</i> {{ Math.round(heap().usedJSHeapSize / 1048576) }}M]</template><template v-else><b>Mem</b> not reported by this browser</template>
Tasks: <b>{{ rows.length }}</b>, <b>{{ treeMode ? "tree" : sortKey }}</b>   Uptime: <b>{{ (now, uptime()) }}</b></pre>
    <div v-if="filtering" ref="filterEl" class="wm-htop-filter">
      <J3SearchField v-model="query" label="Filter processes" placeholder="Filter processes (Esc to clear)" />
    </div>
    <J3ScrollArea class="wm-scroll" label="Processes">
      <J3Table
        class="wm-list"
        :selectable="false"
        label="Processes"
        :columns="columns"
        :rows="rows"
        :selected="[at]"
        @click="pick"
        @dblclick="focusRow"
      >
        <template #cell="{ row, column, value }">
          <span :data-id="column.key === 'pid' ? row.id : undefined">{{ value }}</span>
        </template>
      </J3Table>
    </J3ScrollArea>
    <p class="wm-fkeys">
      <J3Button variant="tertiary" @click="ui.help = true"><J3Kbd>F1</J3Kbd> Help</J3Button>
      <J3Button variant="tertiary" :aria-pressed="filtering" @click="toggleFilter"><J3Kbd>F4</J3Kbd> Filter</J3Button>
      <J3Button variant="tertiary" :aria-pressed="treeMode" @click="toggleTree"><J3Kbd>F5</J3Kbd> Tree</J3Button>
      <J3Button variant="tertiary" @click="cycleSort"><J3Kbd>F6</J3Kbd> Sort</J3Button>
      <J3Button variant="tertiary" @click="kill"><J3Kbd>F9</J3Kbd> Kill</J3Button>
      <J3Button variant="tertiary" @click="wm.killWindow(id)"><J3Kbd>F10</J3Kbd> Quit</J3Button>
    </p>
  </div>
</template>
