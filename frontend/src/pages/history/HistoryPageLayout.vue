<script setup lang="ts">
withDefaults(defineProps<{ wide?: boolean; busy?: boolean }>(), {
  busy: undefined,
});
</script>

<template>
  <main class="min-h-screen p-4 sm:p-8">
    <div
      class="page-surface mx-auto p-5 sm:p-8"
      :class="wide ? 'max-w-3xl' : 'max-w-2xl'"
      :aria-busy="busy"
    >
      <slot />
    </div>
  </main>
</template>
