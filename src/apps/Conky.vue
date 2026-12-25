<script setup>
/* Conky right-docked system panel: Chinese date header + J3StatList inside J3ScrollArea. */
import { J3ScrollArea, J3StatList } from "@j3w1/ui";
import { computed, onBeforeUnmount, ref } from "vue";
import { HOST } from "../content.js";
import { uptime } from "../shell.js";
import { wm } from "../wm.js";

const now = ref(new Date());
const timer = setInterval(() => {
  if (!document.hidden) now.value = new Date();
}, 10000);
onBeforeUnmount(() => clearInterval(timer));

const zh = (o) => new Intl.DateTimeFormat("zh-CN", o).format(now.value);

const items = computed(() => {
  now.value;
  const heap = performance.memory?.usedJSHeapSize;
  const list = [];
  if (navigator.hardwareConcurrency) list.push({ label: "CPU", value: `${navigator.hardwareConcurrency} threads`, group: "m" });
  if (navigator.deviceMemory) list.push({ label: "RAM", value: `${navigator.deviceMemory} GiB`, group: "m" });
  if (heap) list.push({ label: "JS heap", value: `${Math.round(heap / 1048576)} MiB`, group: "m" });
  wm.processList()
    .filter((p) => !p.hidden && p.title !== "conky")
    .slice(0, 4)
    .forEach((p) => list.push({ label: p.title.split(" — ")[0], value: p.focused ? "focused" : "running", group: "p" }));
  list.push(
    { label: "OS", value: "Arch Linux", group: "s" },
    { label: "Host", value: HOST, group: "s" },
    { label: "uptime", value: uptime(), group: "s" },
    { label: "Kernel", value: "j3w1.github.io", group: "s" },
  );
  return list;
});
</script>
<template>
  <J3ScrollArea class="wm-conky" label="Conky system panel">
    <div class="wm-conky-in">
      <p class="wm-date">
        <b>{{ now.getDate() }}</b>
        <span>
          <span class="conky-weekday" lang="zh">{{ zh({ weekday: "long" }) }}</span>
          <br>
          <span class="conky-month" lang="zh">{{ zh({ month: "long" }) }}</span> {{ now.getFullYear() }}
        </span>
      </p>
      <J3StatList :selectable="false" :items="items" />
    </div>
  </J3ScrollArea>
</template>
