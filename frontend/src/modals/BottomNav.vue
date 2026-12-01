<template>
  <nav class="nav-container" aria-label="页面导航">
    <button
      type="button"
      class="nav-btn"
      :class="{ active: modelValue === 'library' }"
      :aria-current="modelValue === 'library' ? 'page' : undefined"
      @click="$emit('update:modelValue', 'library')"
    >
      <LibraryBig :size="22" aria-hidden="true" />
      <span>歌曲库</span>
    </button>
    <button
      type="button"
      class="nav-btn"
      :class="{ active: modelValue === 'control' }"
      :aria-current="modelValue === 'control' ? 'page' : undefined"
      @click="$emit('update:modelValue', 'control')"
    >
      <ListMusic :size="22" aria-hidden="true" />
      <span>歌单控制</span>
    </button>
    <button
      type="button"
      class="nav-btn"
      :class="{ active: modelValue === 'remote' }"
      :aria-current="modelValue === 'remote' ? 'page' : undefined"
      @click="$emit('update:modelValue', 'remote')"
    >
      <RemoteControl
        :size="22"
        theme="outline"
        fill="currentColor"
        aria-hidden="true"
      />
      <span>投屏遥控</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import type { PropType } from "vue";
import type { RoomPage } from "@/types";
import { RemoteControl } from "@icon-park/vue-next";
import { LibraryBig, ListMusic } from "@lucide/vue";

defineProps({
  modelValue: { type: String as PropType<RoomPage>, default: "control" },
});
defineEmits<{ "update:modelValue": [page: RoomPage] }>();
</script>

<style scoped>
@reference "tailwindcss";

.nav-container {
  @apply fixed bottom-0 left-0 right-0 z-40 px-4 pt-2 bg-white/80 backdrop-blur-md border-t border-slate-100 flex items-center justify-between gap-2 max-w-md mx-auto;
  height: var(--room-nav-height);
  padding-bottom: calc(0.5rem + env(safe-area-inset-bottom, 0px));
}

.nav-btn {
  @apply relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-slate-400 text-[11px] font-bold transition active:scale-95;
}

.nav-btn.active {
  color: var(--brand-color);
  background-color: var(--brand-color-lighter);
}

.nav-btn:hover,
.nav-btn:focus-visible {
  z-index: 1;
  color: var(--brand-color);
}
</style>
