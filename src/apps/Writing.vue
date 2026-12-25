<script setup>
/* Writing workspace: netrw index and AST reader matching prerendered entry pages. */
import { J3EmptyState } from "@j3w1/ui";
import { computed, ref, watchEffect } from "vue";
import { renderAst } from "../../assets/js/content-renderer.js";
import { metaLine, selectedSlugs, writingEntries } from "../content.js";
import { wm } from "../wm.js";
import Vim from "./Vim.vue";

const props = defineProps({ reader: Boolean });
const astEl = ref(null);

const activeEntry = computed(() =>
  writingEntries.value.find((e) => e.slug === selectedSlugs.writing) ?? null,
);

watchEffect(() => {
  if (!props.reader || !astEl.value) return;
  astEl.value.replaceChildren();
  if (activeEntry.value?.blocks) renderAst(activeEntry.value.blocks, astEl.value);
});

const openEntry = (slug) => {
  selectedSlugs.writing = slug;
  wm.openRoute(`writing/${slug}`);
};
</script>
<template>
  <Vim v-if="reader" :name="activeEntry ? `${activeEntry.slug}.md` : '[No Name]'" :pos="activeEntry ? '1,1' : '0,0'" :plain="Boolean(activeEntry)">
    <div data-content-detail="writing">
      <template v-if="activeEntry">
        <header class="content-detail-header">
          <h3>{{ activeEntry.title }}</h3>
          <a class="content-permalink" :href="`/writing/${activeEntry.slug}/`">permalink</a>
          <p class="content-meta">{{ metaLine("writing", activeEntry) }}</p>
          <p v-if="activeEntry.summary" class="content-summary">{{ activeEntry.summary }}</p>
        </header>
        <div ref="astEl" class="rendered-content" />
      </template>
      <div v-else class="wm-await">
        <J3EmptyState :selectable="false" title="No entry open" message="An entry you choose in the index opens here." />
      </div>
    </div>
  </Vim>
  <Vim v-else name="writing/" type="netrw" :pos="`${writingEntries.length + 5},1`">
    <div data-content-list="writing">
      <p class="ln wm-comment">" Netrw Directory Listing</p>
      <p class="ln wm-comment">" ~/j3w1/writing</p>
      <p class="ln wm-comment">" Sorted by date, newest first</p>
      <p class="ln"><a href="#home" @click.prevent="wm.openWorkspace('home')">../</a></p>
      <template v-if="writingEntries.length">
        <p
          v-for="(item, idx) in writingEntries"
          :key="item.slug"
          class="ln"
          :class="{ 'ln--at': item.slug === selectedSlugs.writing }"
        >
          <a
            class="content-entry writing-entry"
            :class="{ 'is-selected': item.slug === selectedSlugs.writing }"
            data-content-entry="writing"
            :data-slug="item.slug"
            :href="`#writing/${encodeURIComponent(item.slug)}`"
            @click.prevent="openEntry(item.slug)"
          >{{ String(idx + 1).padStart(2, "0") }}  {{ item.title }}  <span class="wm-meta">{{ item.date }}</span></a>
        </p>
      </template>
      <p v-else class="ln ln--at">No public writing entries yet.</p>
    </div>
  </Vim>
</template>
