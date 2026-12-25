<script setup>
import { J3Link } from "@j3w1/ui";
import { site } from "../content.js";
import Vim from "./Vim.vue";

defineProps({ interests: Boolean });
const parts = (md) => md.split(/(\[[^\]]+\]\([^)]+\))/).map((s) => /^\[([^\]]+)\]\(([^)]+)\)$/.exec(s) ?? s);
</script>
<template>
  <Vim v-if="interests" name="interests.md" pos="7,1">
    <h2 class="ln">Working interests</h2>
    <p class="ln ln--blank" />
    <p v-for="(i, n) in site.about.interests" :key="n" class="ln" :class="{ 'ln--at': n === site.about.interests.length - 1 }">
      <strong>{{ i.label }}</strong> {{ i.text }}
    </p>
  </Vim>
  <Vim v-else name="about.md" pos="10,1">
    <h2 class="ln"><span lang="zh">{{ site.identity.name }}</span> / {{ site.identity.alternateName }}</h2>
    <p class="ln">{{ site.identity.role }}</p>
    <template v-for="(p, n) in site.about.paragraphs" :key="n">
      <p class="ln ln--blank" />
      <p class="ln" :class="{ 'ln--at': n === site.about.paragraphs.length - 1 }">
        <template v-for="(s, k) in parts(p)" :key="k">
          <J3Link v-if="Array.isArray(s)" :href="s[2]" target="_blank">{{ s[1] }}</J3Link>
          <template v-else>{{ s }}</template>
        </template>
      </p>
    </template>
  </Vim>
</template>
