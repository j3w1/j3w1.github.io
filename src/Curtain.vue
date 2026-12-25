<script setup>
/* Lazy-loaded system curtains: Arch systemd-boot + console log, LightDM login,
   power-off halt screen, sleep/hibernate resume, and i3lock SVG ring. */
import { J3Button } from "@j3w1/ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { BOOT_BANNER, BOOT_LOG, RESUME_LOG, SHUTDOWN_LOG } from "../assets/js/wm/console.js";
import { clearGreetFlag, startSession } from "../assets/js/wm/session.js";
import { logEvent } from "./vfs.js";
import { calm, curtain, locked, said } from "./wm.js";

const phase = ref("black"); // boot | shutdown | black | login | off | sleep
const lines = ref([]);
const banner = ref("");
const hint = ref("");
const dots = ref(0);
const auth = ref("");
const now = ref(new Date());
const logEl = ref(null);
const rootEl = ref(null);
const powerBtn = ref(null);

const entries = ["Arch Linux", "Arch Linux (fallback initramfs)", "Reboot Into Firmware Interface"];
let turn = 0;
let skip = null;
const tick = setInterval(() => { now.value = new Date(); }, 1000);

const isReduced = () => calm.value || matchMedia("(prefers-reduced-motion: reduce)").matches;

const wait = (ms) =>
  new Promise((done) => {
    if (isReduced()) return done(false);
    const t = setTimeout(() => done(false), ms);
    skip = () => {
      clearTimeout(t);
      done(true);
    };
  });

const play = async (list, ms, mine, phaseName = "boot") => {
  phase.value = phaseName;
  lines.value = list.slice(0, 1);
  const from = performance.now();
  for (let shown = 1; shown <= list.length && mine === turn;) {
    shown = isReduced() ? list.length : Math.min(list.length, Math.floor((performance.now() - from) / ms) + 1);
    lines.value = list.slice(0, shown);
    nextTick(() => {
      if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight;
    });
    if (shown >= list.length) break;
    if (await wait(ms)) {
      lines.value = list;
      return true;
    }
  }
  return wait(isReduced() ? 0 : 320);
};

const showLogin = async (mine) => {
  phase.value = "login";
  auth.value = "";
  dots.value = isReduced() ? 11 : 0;
  hint.value = "press enter to log in";
  nextTick(() => rootEl.value?.querySelector("[data-login]")?.focus());
  while (dots.value < 11 && mine === turn) {
    await new Promise((r) => setTimeout(r, 42));
    dots.value += 1;
  }
};

const runBoot = async (mine) => {
  banner.value = BOOT_BANNER[0];
  hint.value = "press any key to skip";
  if (isReduced()) {
    lines.value = BOOT_LOG;
    await showLogin(mine);
    return;
  }
  await play(BOOT_LOG, 38, mine, "boot");
  if (mine === turn) await showLogin(mine);
};

const black = async (label, ms = 550) => {
  phase.value = "black";
  said.value = label;
  hint.value = "";
  await wait(ms);
};

const steps = {
  boot: runBoot,
  login: showLogin,
  reboot: async (mine) => {
    banner.value = "";
    hint.value = "";
    await play(SHUTDOWN_LOG("reboot"), 45, mine, "shutdown");
    if (mine !== turn) return;
    await black("Restarting", 450);
    if (mine === turn) await runBoot(mine);
  },
  shutdown: async (mine) => {
    banner.value = "";
    hint.value = "";
    await play(SHUTDOWN_LOG("poweroff"), 45, mine, "shutdown");
    if (mine !== turn) return;
    phase.value = "off";
    said.value = "System halted";
    hint.value = "press any key to power on";
    nextTick(() => rootEl.value?.querySelector("[data-power-on]")?.focus());
  },
  suspend: () => {
    phase.value = "sleep";
    said.value = "Suspended, press any key to wake";
    hint.value = "";
  },
  hibernate: () => {
    phase.value = "sleep";
    said.value = "Hibernated, press any key to resume";
    hint.value = "";
  },
};

watch(
  curtain,
  (m) => {
    turn += 1;
    skip?.();
    skip = null;
    if (m && steps[m]) steps[m](turn);
  },
  { immediate: true },
);

const finishLogin = async () => {
  if (phase.value !== "login" || auth.value) return;
  const mine = turn;
  auth.value = "authenticating…";
  if (!isReduced()) await new Promise((r) => setTimeout(r, 180));
  auth.value = "authentication succeeded";
  if (!isReduced()) await new Promise((r) => setTimeout(r, 140));
  if (mine === turn) {
    startSession();
    clearGreetFlag();
    curtain.value = null;
    logEvent("lightdm[812]", "User j3w1 authenticated (session: i3)");
    said.value = "logged in to the i3 session";
  }
};

const powerOn = async () => {
  const mine = ++turn;
  await black("Powering on", 300);
  if (mine === turn) await runBoot(mine);
};

const wake = async () => {
  const m = curtain.value;
  const mine = ++turn;
  phase.value = "black";
  if (m === "hibernate") {
    await black("Resuming", 200);
    if (mine === turn) await play(RESUME_LOG, 90, mine, "boot");
  }
  if (mine === turn) curtain.value = null;
};

const anyPress = () => {
  if (phase.value === "off") powerOn();
  else if (phase.value === "sleep") wake();
  else if (phase.value === "boot" || phase.value === "shutdown") skip?.();
};

const onKey = (e) => {
  if (!curtain.value) return;
  if (phase.value === "login") {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopImmediatePropagation();
      finishLogin();
    } else if (e.key !== "Tab") {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  anyPress();
};

/* i3lock: keyboard-only unlock on desktop (touch tap unlocks on touch devices). */
const arc = ref(-1);
const unlock = () => {
  if (arc.value >= 0) return;
  arc.value = Math.floor(Math.random() * 8) * 45;
  setTimeout(() => {
    arc.value = -1;
    locked.value = false;
  }, isReduced() ? 0 : 280);
};
const onLockKey = (e) => {
  if (locked.value && !curtain.value) {
    e.preventDefault();
    e.stopImmediatePropagation();
    unlock();
  }
};

onMounted(() => {
  addEventListener("keydown", onKey, true);
  addEventListener("keydown", onLockKey, true);
});
onBeforeUnmount(() => {
  clearInterval(tick);
  removeEventListener("keydown", onKey, true);
  removeEventListener("keydown", onLockKey, true);
});

const hhmm = computed(() => now.value.toTimeString().slice(0, 5));
const day = computed(() => now.value.toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric" }));
const showBootScreen = computed(() => Boolean(curtain.value) && (phase.value === "boot" || phase.value === "shutdown"));
</script>
<template>
  <div
    id="lockscreen"
    class="wm-curtain wm-lock"
    aria-hidden="true"
    inert
    :hidden="!locked"
    @pointerup="$event.pointerType !== 'mouse' && !curtain && unlock()"
  >
    <div class="wm-ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="92" />
        <circle
          v-if="arc >= 0"
          class="wm-arc"
          cx="100"
          cy="100"
          r="92"
          pathLength="360"
          stroke-dasharray="60 300"
          :transform="`rotate(${arc} 100 100)`"
        />
      </svg>
      <p><b>{{ hhmm }}</b><span>{{ day }}</span></p>
    </div>
    <p>j3w1@archlinux</p>
    <p class="wm-hint">press any key</p>
  </div>

  <div
    id="greeter"
    ref="rootEl"
    class="wm-curtain"
    role="dialog"
    aria-label="Arch Linux LightDM Greeter"
    :hidden="!curtain"
    :data-phase="phase"
    @pointerdown="phase !== 'login' && anyPress()"
  >
    <div class="wm-boot-screen" data-boot-screen :hidden="!showBootScreen">
      <div class="wm-boot-head" data-banner>
        <p v-if="banner">{{ banner }}</p>
        <ul v-if="phase === 'boot'" class="wm-loader-strip">
          <li v-for="(e, i) in entries" :key="e" :class="{ 'is-on': !i }">{{ e }}</li>
        </ul>
      </div>
      <ol ref="logEl" class="wm-log" data-log>
        <li v-for="([kind, text], i) in lines" :key="i" :data-kind="kind">
          <template v-if="kind === 'ok'">[  <b>OK</b>  ] </template>
          <template v-else-if="kind === 'start'">{{ " ".repeat(9) }}</template>
          {{ text }}
        </li>
      </ol>
    </div>

    <div class="wm-login-screen" data-login-screen :hidden="!curtain || phase !== 'login'">
      <header class="wm-greet"><span>archlinux</span><time>{{ day }}, {{ hhmm }}</time></header>
      <form class="wm-login greeter-panel" @submit.prevent="finishLogin">
        <h1 class="greeter-user">j3w1</h1>
        <p class="wm-dots" data-dots aria-hidden="true">{{ "•".repeat(dots) }}<i /></p>
        <p class="wm-session"><span>Session</span><span>i3</span></p>
        <J3Button class="greeter-login" data-login variant="primary" type="submit">Log In</J3Button>
      </form>
    </div>

    <div class="wm-off" :hidden="!curtain || phase !== 'off'">
      <J3Button ref="powerBtn" data-power-on icon="power" aria-label="Power on" @click="powerOn" />
    </div>

    <p v-if="hint && curtain" class="wm-hint wm-hint--low" role="status">{{ auth || hint }}</p>
  </div>
</template>
