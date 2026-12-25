<script setup>
/* Isolated dunst toast stack so notifications always update independently of window subtrees. */
import { J3Toast } from "@j3w1/ui";
import { dismissToast, toasts } from "./wm.js";
</script>
<template>
  <div id="dunst" class="wm-dunst" aria-hidden="true" :inert="!toasts.length">
    <J3Toast
      v-for="t in toasts"
      :key="t.id"
      class="dunst-toast"
      :selectable="false"
      :title="t.title"
      :message="t.message || undefined"
      :state="t.urgency === 'critical' ? 'error' : 'info'"
      :duration="0"
      @click="dismissToast(t.id)"
      @close="dismissToast(t.id)"
    />
  </div>
</template>
