<script setup lang="ts">
import type { Component } from "vue";

withDefaults(
  defineProps<{
    icon: Component;
    label: string;
    tone?: "brand" | "warning" | "danger";
    pressed?: boolean;
  }>(),
  { tone: "brand", pressed: undefined },
);
</script>

<template>
  <button
    type="button"
    class="song-card-action"
    :title="label"
    :aria-label="label"
    :aria-pressed="pressed"
    :data-tone="tone"
  >
    <component :is="icon" :size="18" :stroke-width="2" aria-hidden="true" />
  </button>
</template>

<style scoped>
@reference "tailwindcss";

.song-card-action {
  @apply p-1.5 transition-all;
  color: #cbd5e1;
}

.song-card-action:hover {
  color: var(--brand-color);
}

.song-card-action[data-tone="warning"]:hover {
  @apply text-orange-500;
}

.song-card-action[data-tone="danger"]:hover,
.song-card-action[aria-pressed="true"] {
  @apply text-red-500;
}

.song-card-action[aria-pressed="false"]:hover {
  @apply text-red-400;
}
</style>
