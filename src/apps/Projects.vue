<script setup>
/* Projects table built on J3Segmented + J3SearchField + J3Table + J3ScrollArea. */
import { J3Icon, J3Link, J3ScrollArea, J3SearchField, J3Segmented, J3Table } from "@j3w1/ui";
import { computed, ref, watch } from "vue";
import { projects } from "../content.js";
import { phone, project, wm } from "../wm.js";

const seen = ref("all");
const query = ref("");

const views = ["all", "public", "internal"].map((value) => ({
  value,
  label: value[0].toUpperCase() + value.slice(1),
  count: projects.filter((p) => value === "all" || p.visibility === value).length,
}));

const rows = computed(() =>
  projects.filter(
    (p) =>
      (seen.value === "all" || p.visibility === seen.value) &&
      [p.name, p.stack, p.state, p.repo].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()),
  ),
);

watch(rows, (r) => {
  if (!r.some((p) => p.id === project.value)) project.value = r[0]?.id ?? null;
});

const selectedProject = computed(() => projects.find((p) => p.id === project.value) ?? null);

const columns = computed(() =>
  phone.value
    ? [
        { key: "name", label: "Name", fill: true },
        { key: "state", label: "State", width: 84 },
        { key: "repo", label: "Repository", width: 92 },
      ]
    : [
        { key: "number", label: "#", width: 44 },
        { key: "name", label: "Name", width: "22%" },
        { key: "stack", label: "Type / stack", fill: true },
        { key: "state", label: "State", width: 116 },
        { key: "repo", label: "Repository", width: 156 },
      ],
);

const selectRow = (id, focusDetail = false) => {
  project.value = id;
  if (focusDetail) wm.focusWindow("projects-detail");
};

const pick = (e) => {
  if (e.target.closest("a[target]")) return;
  const selEl = e.target.closest("[data-project-row]");
  if (!selEl) return;
  selectRow(selEl.dataset.projectRow, Boolean(e.target.closest(".project-selector")));
};
</script>
<template>
  <div class="wm-projects">
    <div class="wm-tools">
      <J3Segmented v-model="seen" :selectable="false" label="Projects" :items="views" />
      <J3SearchField v-model="query" class="wm-find" label="Filter projects" placeholder="Filter projects" />
    </div>
    <J3ScrollArea class="wm-scroll table-scroller" label="Projects">
      <J3Table
        class="wm-list"
        :selectable="false"
        label="Current, public and historical projects"
        :columns="columns"
        :rows="rows"
        :selected="project ? [project] : []"
        empty="No projects match this view."
        @click="pick"
      >
        <template #cell="{ row, column, value }">
          <span v-if="column.key === 'name'" :data-project-row="row.id">
            <a
              class="wm-name project-selector"
              :href="`#projects/${row.id}`"
              :data-id="row.id"
              :aria-label="`Show ${row.name} details`"
              @click.prevent="selectRow(row.id, true)"
            >
              <span>{{ value }}</span>
              <small v-if="phone">{{ row.stack }}</small>
            </a>
          </span>
          <J3Link v-else-if="column.key === 'repo' && row.repository" :href="row.repository" target="_blank">{{ value }}</J3Link>
          <span v-else-if="column.key === 'repo'" class="wm-private">
            <J3Icon v-if="phone" name="lock" :size="12" />{{ phone ? "Internal" : value }}
          </span>
          <template v-else>{{ value }}</template>
        </template>
      </J3Table>
    </J3ScrollArea>
    <p class="wm-foot">
      <span>{{ rows.length }} {{ rows.length === 1 ? "entry" : "entries" }}</span>
      <span v-if="selectedProject"> · <span id="project-status-selection" data-project-selection>{{ selectedProject.name }}</span></span>
    </p>
  </div>
</template>
