<script setup>
import { J3RadioGroup } from "@j3w1/ui";
import { wallpaper, wm } from "../wm.js";

const items = [
  { value: "black", label: "black, the default" },
  { value: "ember", label: "ember, a red wash" },
  { value: "ridge", label: "ridge, banded" },
];
</script>
<template>
  <div class="wm-pad wm-feh feh-grid">
    <J3RadioGroup
      :selectable="false"
      label="Wallpaper"
      orientation="horizontal"
      :items="items"
      :model-value="wallpaper"
      @update:model-value="wm.setWallpaper($event)"
    >
      <template #item="{ item }">
        <span class="wm-feh-opt" :data-wallpaper="item.value">
          <span class="wm-paper" :data-paper="item.value"><span>j3w1-i3</span></span>
          <span>{{ item.label }}</span>
        </span>
      </template>
    </J3RadioGroup>
  </div>
</template>
