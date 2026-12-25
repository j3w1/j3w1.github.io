<script setup>
/* Photography viewer: lazy-loaded true-aspect thumbnails, exact metadata parity
   with prerendered photography pages, and J3Lightbox zoom. */
import { J3EmptyState, J3Prose, J3ScrollArea } from "@j3w1/ui";
import { computed } from "vue";
import { metaLine, photoEntries, selectedSlugs } from "../content.js";
import { ui } from "../wm.js";

const activeEntry = computed(() => {
  const list = photoEntries.value;
  if (!list.length) return null;
  if (selectedSlugs.photography) {
    return list.find((e) => e.slug === selectedSlugs.photography) ?? list[0];
  }
  return list[0];
});

const openLightbox = (index) => {
  if (!activeEntry.value) return;
  ui.photoEntrySlug = activeEntry.value.slug;
  ui.photo = index;
};

const srcsetOf = (img) =>
  img.width && img.thumbnailWidth
    ? `${img.thumbnailSrc} ${img.thumbnailWidth}w, ${img.src} ${img.width}w`
    : undefined;
</script>
<template>
  <J3ScrollArea class="wm-scroll wm-pad" label="Photographs">
    <div data-content-detail="photography">
      <template v-if="activeEntry">
        <J3Prose as="div" class="wm-photo-copy" :selectable="true" :copyable="false">
          <header class="content-detail-header">
            <h3>{{ activeEntry.title }}</h3>
            <p v-if="activeEntry.caption" class="photo-caption">{{ activeEntry.caption }}</p>
            <div class="wm-meta-row">
              <p class="wm-meta content-meta">{{ metaLine("photography", activeEntry) }}</p>
              <span class="wm-meta-sep" aria-hidden="true"> · </span>
              <a class="content-permalink j3-link" :href="`/photography/${activeEntry.slug}/`" target="_blank" rel="noopener">permalink</a>
            </div>
          </header>
        </J3Prose>
        <div class="wm-photos photo-grid">
          <figure v-for="(image, i) in activeEntry.images" :key="image.id">
            <button
              type="button"
              class="photo-thumb wm-shot-btn"
              :aria-label="`Open ${image.alt}`"
              @click="openLightbox(i)"
            >
              <img
                class="wm-shot-img"
                :src="image.thumbnailSrc"
                :srcset="srcsetOf(image)"
                sizes="(max-width: 767px) calc(100vw - 40px), 320px"
                :width="image.thumbnailWidth || undefined"
                :height="image.thumbnailHeight || undefined"
                loading="lazy"
                decoding="async"
                :alt="image.alt"
              >
            </button>
            <figcaption>{{ image.caption || image.alt }}</figcaption>
          </figure>
        </div>
      </template>
      <div v-else class="wm-await">
        <J3EmptyState :selectable="false" title="No photographs selected" message="Choose a gallery folder in Thunar to inspect its photographs." />
      </div>
    </div>
  </J3ScrollArea>
</template>
