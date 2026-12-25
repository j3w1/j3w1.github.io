<script setup>
/* Project detail pane built on J3Prose + J3DescriptionList + J3ScrollArea. */
import { J3DescriptionList, J3EmptyState, J3Link, J3Prose, J3ScrollArea } from "@j3w1/ui";
import { computed } from "vue";
import { projects } from "../content.js";
import { project } from "../wm.js";

const p = computed(() => projects.find((x) => x.id === project.value) ?? null);
const items = computed(() =>
  p.value
    ? [
        {
          label: "State",
          value: `${p.value.visibility === "public" ? "public" : "private / internal"} · ${p.value.state.toLowerCase()}`,
        },
        ...p.value.facts.map(([label, value]) => ({ label, value })),
        { label: "Repository", value: p.value.link ?? "Private; no public link" },
      ]
    : [],
);
</script>
<template>
  <J3ScrollArea class="wm-scroll wm-pad" label="Project detail">
    <div v-if="p" class="wm-detail is-selected" :data-project-detail="p.id">
      <J3Prose as="div" :selectable="true" :copyable="false">
        <h2 data-project-selection>{{ p.name }}</h2>
        <p>{{ p.summary }}</p>
      </J3Prose>
      <J3DescriptionList class="wm-facts" :selectable="true" :items="items">
        <template #value="{ item }">
          <J3Link v-if="item.label === 'Repository' && p.repository" :href="p.repository" target="_blank">{{ item.value }}</J3Link>
          <template v-else>{{ item.value }}</template>
        </template>
      </J3DescriptionList>
    </div>
    <div v-else class="wm-await">
      <J3EmptyState :selectable="false" title="No projects match this view" message="Change the filter or the search." />
    </div>
  </J3ScrollArea>
</template>
