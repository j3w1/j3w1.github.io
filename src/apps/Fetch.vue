<script setup>
/* fastfetch / neofetch: every value is read from this browser; what it does not tell stays "unknown". */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import Term from "../Term.vue";
import { HOST } from "../content.js";
import { uptime } from "../shell.js";

const BIG = String.raw`                   -${"`"}
                  .o+${"`"}
                 ${"`"}ooo/
                ${"`"}+oooo:
               ${"`"}+oooooo:
               -+oooooo+:
             ${"`"}/:-:++oooo+:
            ${"`"}/++++/+++++++:
           ${"`"}/++++++++++++++:
          ${"`"}/+++ooooooooooooo/${"`"}
         ./ooosssso++osssssso+${"`"}
        .oossssso-${"````"}/ossssss+${"`"}
       -osssssso.      :ssssssso.
      :osssssss/        osssso+++.
     /ossssssss/        +ssssooo/-
   ${"`"}/ossssso+/:-        -:/+osssso+-
  ${"`"}+sso+:-${"`"}                 ${"`"}.-/+oso:
 ${"`"}++:.                           ${"`"}-/+/
 .${"`"}                                 ${"`"}/`.split("\n");

const SMALL = String.raw`      /\
     /  \
    /\   \
   /      \
  /   ,,   \
 /   |  |  -\
/_-''    ''-_\ `.split("\n");

const agent = navigator.userAgentData?.brands?.filter((b) => !/not.a.brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).at(-1)
  ?? navigator.userAgent.match(/(Firefox|Chrome|Safari)\/\d+/)?.[0].replace("/", " ")
  ?? "unknown";
const or = (v, unit = "") => (v ? `${v}${unit}` : "unknown");
const info = () => [
  ["OS", "Arch Linux (i3)"],
  ["Host", or(navigator.userAgentData?.platform || navigator.platform)],
  ["Kernel", "j3w1.github.io"],
  ["Uptime", uptime()],
  ["Shell", "zsh"],
  ["Display", `${screen.width}x${screen.height} @${devicePixelRatio.toFixed(1)}x`],
  ["Resolution", `${innerWidth}x${innerHeight}`],
  ["WM", "i3"],
  ["Terminal", "urxvt"],
  ["Font", "Hack Nerd Font 12px"],
  ["Browser", agent],
  ["CPU", or(navigator.hardwareConcurrency, " threads")],
  ["Memory", or(navigator.deviceMemory, " GiB")],
  ["Locale", or(navigator.language)],
  ["Timezone", or(Intl.DateTimeFormat().resolvedOptions().timeZone)],
];

const box = ref(null);
const wide = ref(false);
let seen;
onMounted(() => {
  seen = new ResizeObserver(() => { wide.value = (box.value?.clientWidth ?? 0) > 610; });
  if (box.value) seen.observe(box.value);
});
onBeforeUnmount(() => seen?.disconnect());

const swatch = (from) => ({
  parts: Array.from({ length: 8 }, (_, i) => ["   ", "", "", `var(--color-terminal-ansi-${i + from})`]),
});

const lines = computed(() => {
  const right = [
    { parts: [[HOST, "bold"]] },
    { parts: [["-".repeat(HOST.length), "dim"]] },
    ...info().map(([k, v]) => ({ parts: [[k, "sigil"], [": "], [v]] })),
    "",
    swatch(0),
    swatch(8),
  ].map((l) => l || { parts: [[" "]] });
  const head = { path: "~", cmd: "fastfetch" };
  if (!wide.value) return [head, ...SMALL.map((l) => ({ parts: [[l, "sigil"]] })), { parts: [[" "]] }, ...right];
  return [head, ...right.map((l, i) => ({ parts: [[(BIG[i] ?? "").padEnd(41), "sigil"], ...l.parts] }))];
});
</script>
<template>
  <div ref="box" class="wm-fill neofetch-info">
    <Term :lines="lines" label="fastfetch" />
  </div>
</template>
