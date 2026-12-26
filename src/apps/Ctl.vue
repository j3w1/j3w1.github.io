<script setup>
/* j3w1ctl wrapper: mounts the preserved /admin/j3w1ctl.js singleton client inside
   a single WM window and keeps outer WM window lifecycle synced with internal close. */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { wm } from "../wm.js";

const props = defineProps({ id: String });
const root = ref(null);
const error = ref("");
let cleanup = null;
let observer = null;
let unmounted = false;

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
    if (unmounted) return;
    const { openJ3w1ctl } = await import(/* @vite-ignore */ "/admin/j3w1ctl.js?v=20261226");
    if (unmounted || !root.value) return;
    const handle = await openJ3w1ctl({ mount: root.value, direct: false });
    if (unmounted) {
      try {
        if (typeof handle === "function") handle();
        else handle?.close?.();
      } catch {}
      return;
    }
    if (typeof handle === "function") cleanup = handle;
    else if (typeof handle?.close === "function") cleanup = () => handle.close();

    /* Close the outer WM window cleanly if j3w1ctl closes itself internally. */
    if (root.value && root.value.childNodes.length > 0 && props.id) {
      observer = new MutationObserver(() => {
        if (!unmounted && root.value && root.value.childNodes.length === 0) {
          observer?.disconnect();
          observer = null;
          wm.killWindow(props.id, { silent: true });
        }
      });
      observer.observe(root.value, { childList: true });
    }
  } catch (err) {
    if (!unmounted) {
      error.value = err instanceof Error ? err.message : "Could not load j3w1ctl.";
    }
  }
});

onBeforeUnmount(() => {
  unmounted = true;
  observer?.disconnect();
  observer = null;
  try { cleanup?.(); } catch {}
  cleanup = null;
});
</script>
<template>
  <div class="wm-ctl">
    <p v-if="error" class="wm-pad wm-meta">{{ error }} <a href="/admin/">Open /admin/ directly</a></p>
    <div id="j3w1ctl-root" ref="root" class="wm-ctl-root"></div>
  </div>
</template>
