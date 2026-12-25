<script setup>
/* Status bar blocks (honest browser sources only), scratchpad pill, dunst
   history bell popover, tray controls, and clickable clock calendar popover. */
import { J3Badge, J3Button, J3Icon, J3PlatformMark, J3Popover, J3ScrollArea } from "@j3w1/ui";
import { computed, onBeforeUnmount, reactive, ref } from "vue";
import { site } from "./content.js";
import { uptime } from "./shell.js";
import {
  active,
  labels,
  notifications,
  phone,
  prefs,
  scratchpad,
  touch,
  ui,
  unread,
  wm,
  workspaceLabels,
} from "./wm.js";

const now = ref(new Date());
const slow = ref(0);
const power = reactive({ api: null });
const net = navigator.connection;

let clockTimer = 0;
const tickClock = () => {
  now.value = new Date();
  if (now.value.getSeconds() % 10 === 0) slow.value += 1;
};
const startClock = () => {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    if (document.visibilityState !== "hidden") tickClock();
  }, 1000);
};
const stopClock = () => {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = 0;
  }
};
const onVisChange = () => {
  if (document.visibilityState === "hidden") {
    stopClock();
  } else {
    tickClock();
    startClock();
  }
};
if (document.visibilityState !== "hidden") startClock();
document.addEventListener("visibilitychange", onVisChange);

const poke = () => { slow.value += 1; };
addEventListener("resize", poke);
addEventListener("languagechange", poke);
net?.addEventListener?.("change", poke);

let bat = null;
const syncBat = () => {
  if (bat) power.api = { level: bat.level, charging: bat.charging };
};
navigator.getBattery?.()
  .then((b) => {
    bat = b;
    syncBat();
    b.addEventListener("levelchange", syncBat);
    b.addEventListener("chargingchange", syncBat);
  })
  .catch(() => {});

onBeforeUnmount(() => {
  stopClock();
  document.removeEventListener("visibilitychange", onVisChange);
  removeEventListener("resize", poke);
  removeEventListener("languagechange", poke);
  net?.removeEventListener?.("change", poke);
  bat?.removeEventListener("levelchange", syncBat);
  bat?.removeEventListener("chargingchange", syncBat);
});

const two = (n) => String(n).padStart(2, "0");
const isoTime = computed(() => now.value.toISOString());
const time = computed(() => {
  const d = now.value;
  const s = phone.value ? "" : `${two(d.getSeconds())}秒`;
  return labels.value === "zh"
    ? `${two(d.getMonth() + 1)}月${two(d.getDate())}号 ${two(d.getHours())}时${two(d.getMinutes())}分${s}`
    : `${two(d.getHours())}:${two(d.getMinutes())}${phone.value ? "" : `:${two(d.getSeconds())}`}`;
});

const ZH = { net: "局域网", cpu: "处理器", mem: "内存储器", bat: "电池", res: "分辨率", up: "运行", heap: "堆", tz: "时区", lang: "语言" };
const EN = { net: "net", cpu: "cpu", mem: "mem", bat: "bat", res: "res", up: "up", heap: "heap", tz: "tz", lang: "lang" };

const blocks = computed(() => {
  slow.value;
  const b = power.api;
  const heap = performance.memory?.usedJSHeapSize;
  const level = b && Math.round(b.level * 100);
  return [
    ["net", "signal", net?.effectiveType && `${net.effectiveType}${net.downlink ? ` ${net.downlink}Mb` : ""}`, "Network"],
    ["cpu", "cpu", navigator.hardwareConcurrency && `${navigator.hardwareConcurrency} thr`, "CPU threads"],
    ["mem", "memory", navigator.deviceMemory && `${navigator.deviceMemory} GiB`, "Device memory"],
    ["bat", "battery", b && !(b.level === 1 && b.charging) && `${level}%${b.charging ? " chr" : ""}`, "Battery", !b?.charging && level <= 30],
    ["res", "screen", `${innerWidth}x${innerHeight}${devicePixelRatio === 1 ? "" : `@${devicePixelRatio.toFixed(1)}x`}`, "Viewport"],
    ["up", "clock", uptime(), "Session uptime"],
    ["heap", "layers", heap && `${Math.round(heap / 1048576)} MiB`, "JavaScript heap"],
    ["tz", "globe", Intl.DateTimeFormat().resolvedOptions().timeZone, "Time zone"],
    ["lang", "text", navigator.language, "Language"],
  ].filter((x) => x[2]);
});

const whereLabel = computed(() => {
  const lbl = workspaceLabels[active.value] ?? active.value;
  return active.value === "home" && lbl === "home" ? "/home/j3w1" : `/home/j3w1/${lbl}`;
});

/* Monthly calendar popover */
const calOpen = ref(false);
const calYear = ref(now.value.getFullYear());
const calMonth = ref(now.value.getMonth());
const stepMonth = (delta) => {
  const d = new Date(calYear.value, calMonth.value + delta, 1);
  calYear.value = d.getFullYear();
  calMonth.value = d.getMonth();
};
const calTitle = computed(() => {
  const d = new Date(calYear.value, calMonth.value, 1);
  return labels.value === "zh"
    ? `${calYear.value}年${calMonth.value + 1}月`
    : d.toLocaleDateString("en", { month: "long", year: "numeric" });
});
const weekdays = computed(() =>
  labels.value === "zh" ? ["日", "一", "二", "三", "四", "五", "六"] : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
);
const calDays = computed(() => {
  const first = new Date(calYear.value, calMonth.value, 1).getDay();
  const total = new Date(calYear.value, calMonth.value + 1, 0).getDate();
  const t = now.value;
  const cells = Array.from({ length: first }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push({
      day,
      today: day === t.getDate() && calMonth.value === t.getMonth() && calYear.value === t.getFullYear(),
    });
  }
  return cells;
});

/* Dunst history bell popover */
const bellOpen = ref(false);
const onBellToggle = (v) => {
  bellOpen.value = v;
  if (v) unread.value = 0;
};

/* Scratchpad popover */
const scratchOpen = ref(false);
</script>
<template>
  <J3Popover v-if="scratchpad.length && !phone" v-model:open="scratchOpen" label="Scratchpad windows" :selectable="false">
    <template #trigger="{ toggle }">
      <button type="button" class="wm-pill-btn" aria-label="Scratchpad windows" @click="toggle">
        <J3Badge tone="action" :label="`scratch: ${scratchpad.length}`" :selectable="false" />
      </button>
    </template>
    <div class="wm-pop-box wm-scratch-pop">
      <p class="wm-pop-head">
        <span>Scratchpad ({{ scratchpad.length }})</span>
        <J3Button variant="tertiary" @click="scratchOpen = false; wm.scratchpadShow()">Cycle</J3Button>
      </p>
      <J3ScrollArea class="wm-pop-scroll" label="Scratchpad windows">
        <div class="wm-pop-list">
          <J3Button
            v-for="item in scratchpad"
            :key="item.id"
            variant="tertiary"
            @click="scratchOpen = false; wm.focusWindow(item.id)"
          >{{ item.title }}</J3Button>
        </div>
      </J3ScrollArea>
    </div>
  </J3Popover>

  <div id="i3status" class="wm-status i3status" aria-label="System status">
    <span
      v-for="[id, icon, value, name, low] in blocks"
      :key="id"
      class="wm-block-i3 i3block"
      :class="{ 'is-low': low, 'wm-block-extra': !['net', 'cpu', 'mem', 'bat'].includes(id) }"
      :data-block="id"
    >
      <span class="wm-sr sr-only">{{ name }}: </span>
      <span class="wm-ic i3block-glyph"><J3Icon :name="icon" :size="14" /></span>
      <span class="wm-label i3block-label" aria-hidden="true" :lang="labels === 'zh' ? 'zh' : undefined">{{ (labels === "zh" ? ZH : EN)[id] }}</span>
      <span class="i3block-value">{{ value }}</span>
    </span>
  </div>

  <div class="wm-tray system-status" aria-label="Website status">
    <span id="status-workspace" class="wm-where">{{ whereLabel }}</span>
    <J3Button v-if="touch || phone" variant="tertiary" icon="search" aria-label="Open dmenu" @click="wm.openLauncher()" />
    <J3Popover v-if="!phone" :open="bellOpen" label="Notification history" :selectable="false" @update:open="onBellToggle">
      <template #trigger="{ toggle }">
        <button type="button" class="wm-tray-btn" aria-label="Notifications" :aria-pressed="prefs.dnd" @click="toggle">
          <J3Icon :name="prefs.dnd ? 'bellOff' : 'bell'" :size="14" />
          <J3Badge v-if="unread" variant="count" tone="action" :label="unread" :selectable="false" />
        </button>
      </template>
      <div class="wm-pop-box wm-dunst-pop">
        <p class="wm-pop-head">
          <span>dunst {{ prefs.dnd ? "(paused)" : "" }}</span>
          <span class="wm-pop-actions">
            <J3Button variant="tertiary" @click="wm.setDnd('toggle')">{{ prefs.dnd ? "Resume" : "DND" }}</J3Button>
            <J3Button variant="tertiary" @click="wm.clearHistory()">Clear</J3Button>
          </span>
        </p>
        <J3ScrollArea v-if="notifications.length" class="wm-pop-scroll" label="Recent notifications">
          <div class="wm-pop-list">
            <div v-for="n in notifications.slice(0, 12)" :key="n.id" class="wm-pop-note">
              <b>{{ n.title }}</b><span>{{ n.time }}</span>
              <p v-if="n.message">{{ n.message }}</p>
            </div>
          </div>
        </J3ScrollArea>
        <p v-else class="wm-pop-empty">No recent notifications.</p>
      </div>
    </J3Popover>
    <a class="wm-tray-link" :href="site.identity.github" target="_blank" rel="me noopener" aria-label="GitHub">
      <J3PlatformMark name="github" :size="14" />
    </a>
    <J3Button
      id="power-menu-toggle"
      variant="tertiary"
      icon="power"
      aria-label="Session menu"
      aria-haspopup="dialog"
      aria-controls="power-menu"
      :aria-expanded="String(ui.power)"
      @click="ui.power = !ui.power"
    />
    <J3Popover v-model:open="calOpen" label="Calendar" :selectable="false">
      <template #trigger="{ toggle }">
        <button type="button" class="wm-clock-btn" :lang="labels === 'zh' ? 'zh' : undefined" aria-label="Your local time and calendar" @click="toggle">
          <time id="local-clock" class="wm-clock" :datetime="isoTime">{{ time }}</time>
        </button>
      </template>
      <div class="wm-pop-box wm-cal" :lang="labels === 'zh' ? 'zh' : undefined">
        <div class="wm-cal-head">
          <J3Button variant="tertiary" aria-label="Previous month" @click="stepMonth(-1)">‹</J3Button>
          <b>{{ calTitle }}</b>
          <J3Button variant="tertiary" aria-label="Next month" @click="stepMonth(1)">›</J3Button>
        </div>
        <div class="wm-cal-grid">
          <span v-for="wd in weekdays" :key="wd" class="wm-cal-wd">{{ wd }}</span>
          <span
            v-for="(cell, i) in calDays"
            :key="i"
            class="wm-cal-day"
            :class="{ 'is-today': cell?.today, 'is-pad': !cell }"
          >{{ cell?.day ?? "" }}</span>
        </div>
      </div>
    </J3Popover>
  </div>
</template>
