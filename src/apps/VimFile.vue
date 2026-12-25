<script setup>
import Vim from "./Vim.vue";
defineProps({ id: String, file: String });
</script>
<template>
  <Vim :win-id="id" :file-path="file" />
</template>
