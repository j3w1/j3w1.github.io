<script setup>
/* cmatrix: rAF-throttled canvas rain using theme tokens, pausing under
   reduced motion or hidden tabs and cleaning up on unmount. */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { calm } from "../wm.js";

const el = ref(null);
const G = [..."アイウエオカキクケコサシスセソタチツテト0123456789j3w1"];
const pick = () => G[Math.floor(Math.random() * G.length)];
let raf = 0;
let seen = null;
let last = 0;
let onVis = null;

onMounted(() => {
  const c = el.value.getContext("2d");
  const css = getComputedStyle(el.value);
  const tone = (n) => css.getPropertyValue(n).trim();
  let rows = [];
  const draw = (ts = 0) => {
    if (!el.value) return;
    if (!calm.value && ts - last < 33) {
      raf = requestAnimationFrame(draw);
      return;
    }
    last = ts;
    const { width: w, height: h } = el.value;
    c.globalAlpha = calm.value ? 1 : 0.09;
    c.fillStyle = tone("--color-v5-canvas");
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
    c.font = `14px ${css.fontFamily}`;
    rows = rows.map((y, x) => {
      c.fillStyle = tone("--color-v5-bright");
      c.fillText(pick(), x * 14, y * 14);
      c.fillStyle = tone("--color-v5-selection");
      c.fillText(pick(), x * 14, y * 14 - 28);
      return y * 14 > h && Math.random() > 0.975 ? 0 : y + 0.6;
    });
    if (!calm.value && !document.hidden) raf = requestAnimationFrame(draw);
  };
  onVis = () => {
    if (!document.hidden && !calm.value && el.value?.width) {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    }
  };
  document.addEventListener("visibilitychange", onVis);
  seen = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    const b = el.value?.parentElement;
    if (!b) return;
    el.value.width = b.clientWidth;
    el.value.height = b.clientHeight;
    rows = Array.from({ length: Math.ceil(b.clientWidth / 14) }, () => (Math.random() * b.clientHeight) / 14);
    if (b.clientWidth) draw();
  });
  seen.observe(el.value.parentElement);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  seen?.disconnect();
  if (onVis) document.removeEventListener("visibilitychange", onVis);
});
</script>
<template>
  <canvas ref="el" class="wm-matrix" aria-hidden="true" />
</template>
