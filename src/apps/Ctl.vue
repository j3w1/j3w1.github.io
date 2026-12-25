<script setup>
/* j3w1ctl wrapper: mounts the preserved /admin/j3w1ctl.js client inside a WM window without modifying it. */
import { onBeforeUnmount, onMounted, ref } from "vue";

const root = ref(null);
const error = ref("");
let cleanup = null;

function ensureAdminConfig() {
  if (typeof window !== "undefined" && window.J3W1CTL_CONFIG) return Promise.resolve();
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="/admin/config.js"]');
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "/admin/config.js";
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.append(script);
  });
}

onMounted(async () => {
  try {
    await ensureAdminConfig();
    const { openJ3w1ctl } = await import(/* @vite-ignore */ "/admin/j3w1ctl.js?v=20261225");
    if (!root.value) return;
    const handle = await openJ3w1ctl({ mount: root.value, direct: false });
    if (typeof handle === "function") cleanup = handle;
    else if (typeof handle?.close === "function") cleanup = () => handle.close();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Could not load j3w1ctl.";
  }
});

onBeforeUnmount(() => {
  try { cleanup?.(); } catch {}
});
</script>
<template>
  <div class="wm-ctl">
    <p v-if="error" class="wm-pad wm-meta">{{ error }} <a href="/admin/">Open /admin/ directly</a></p>
    <div id="j3w1ctl-root" ref="root" class="wm-ctl-root"></div>
  </div>
</template>
