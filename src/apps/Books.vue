<script setup>
/* Books workspace: Calibre-inspired library table and AST reading notes reader. */
import { J3EmptyState, J3Prose, J3ScrollArea, J3SidebarNav, J3Table } from "@j3w1/ui";
import { computed, ref, watchEffect } from "vue";
import { renderAst } from "../../assets/js/content-renderer.js";
import { bookEntries, metaLine, selectedSlugs } from "../content.js";
import { wm } from "../wm.js";

const props = defineProps({ notes: Boolean });
const astEl = ref(null);

const groups = computed(() => [
  {
    id: "library",
    label: "Public library",
    items: [
      { label: "All books", value: "all", count: bookEntries.value.length },
      { label: "Authors", value: "authors", disabled: true },
      { label: "Tags", value: "tags", disabled: true },
    ],
  },
  {
    id: "formats",
    label: "Formats",
    items: [{ label: "Published notes", value: "notes", disabled: true }],
  },
]);

const columns = [
  { key: "title", label: "Title", fill: true },
  { key: "author", label: "Author", width: 96 },
  { key: "year", label: "Year", width: 56 },
  { key: "status", label: "State", width: 72 },
];

const rows = computed(() =>
  bookEntries.value.map((b) => ({
    id: b.slug,
    slug: b.slug,
    title: b.title,
    author: b.author ?? "",
    year: b.year ? String(b.year) : "",
    status: b.status ?? "",
  })),
);

const activeEntry = computed(() =>
  bookEntries.value.find((e) => e.slug === selectedSlugs.books) ?? null,
);

watchEffect(() => {
  if (!props.notes || !astEl.value) return;
  astEl.value.replaceChildren();
  if (activeEntry.value?.notes) renderAst(activeEntry.value.notes, astEl.value);
});

const onPick = (e) => {
  const slug = e.target.closest("tbody tr")?.querySelector("[data-slug]")?.dataset.slug;
  if (!slug) return;
  selectedSlugs.books = slug;
  wm.openRoute(`books/${slug}`);
};
</script>
<template>
  <J3ScrollArea v-if="notes" class="wm-scroll wm-pad" label="Reading notes">
    <div data-content-detail="books">
      <J3Prose v-if="activeEntry" as="div" :selectable="true" :copyable="false">
        <header class="content-detail-header">
          <h3>{{ activeEntry.title }}</h3>
          <a class="content-permalink" :href="`/books/${activeEntry.slug}/`">permalink</a>
          <p class="content-meta">{{ metaLine("books", activeEntry) }}</p>
        </header>
        <div ref="astEl" class="rendered-content" />
      </J3Prose>
      <div v-else class="wm-await">
        <J3EmptyState :selectable="false" title="No book open" message="Reading notes open here when you choose a book." />
      </div>
    </div>
  </J3ScrollArea>
  <div v-else class="wm-files" data-content-list="books">
    <J3ScrollArea class="wm-scroll" label="Library">
      <div class="wm-files-body">
        <J3SidebarNav class="wm-places" :selectable="false" label="Library categories" :groups="groups" model-value="all" />
        <J3Table
          class="wm-list"
          :selectable="false"
          label="Books"
          :columns="columns"
          :rows="rows"
          :selected="selectedSlugs.books ? [selectedSlugs.books] : []"
          empty="No public books entries yet."
          @click="onPick"
        >
          <template #cell="{ row, column, value }">
            <a
              v-if="column.key === 'title'"
              class="wm-name"
              data-content-entry="books"
              :data-slug="row.slug"
              :href="`#books/${encodeURIComponent(row.slug)}`"
              @click.prevent
            >{{ value }}</a>
            <template v-else>{{ value }}</template>
          </template>
        </J3Table>
      </div>
    </J3ScrollArea>
    <p class="wm-foot">{{ bookEntries.length }} {{ bookEntries.length === 1 ? "entry" : "entries" }} · virtual library: public · Git-managed</p>
  </div>
</template>
