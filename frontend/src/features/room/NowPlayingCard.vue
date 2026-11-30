<script setup lang="ts">
import { SquarePen } from "@lucide/vue";
import type { Song } from "@/types/song";

defineProps<{ song: Song | null }>();
const emit = defineEmits<{
  open: [song: Song];
  edit: [song: Song];
}>();
</script>

<template>
  <div class="mb-6">
    <div class="flex items-center justify-between mb-2 px-1">
      <span class="status-indicator-text">
        <span class="relative flex h-2 w-2">
          <span
            class="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-light opacity-75"
          ></span>
          <span
            class="relative inline-flex rounded-full h-2 w-2 bg-brand"
          ></span>
        </span>
        正在播放
      </span>
    </div>
    <div @click="song && emit('open', song)" class="now-playing-card group">
      <div class="flex-1 min-w-0 pr-4">
        <div class="now-playing-title truncate">
          {{ song?.title || "暂无在播歌曲" }}
        </div>
        <div class="flex items-center gap-1.5 mt-1.5">
          <span class="user-badge">
            {{ song?.addedBy || "SYSTEM" }}
          </span>
          <div class="url-text truncate">{{ song?.url || "" }}</div>
        </div>
      </div>
      <button
        v-if="song"
        type="button"
        class="current-song-edit"
        title="编辑当前歌曲"
        aria-label="编辑当前歌曲"
        @click.stop="song && emit('edit', song)"
      >
        <SquarePen :size="18" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
@reference "tailwindcss";

.status-indicator-text {
  @apply text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5;
  color: var(--text-sub);
}
.bg-brand {
  background-color: var(--brand-color);
}
.bg-brand-light {
  background-color: var(--brand-color-light);
}

.now-playing-card {
  @apply border p-4 rounded-3xl flex items-center transition-all active:scale-95 cursor-pointer;
  background-color: var(--brand-color-lighter);
  border-color: var(--brand-color-light);
}

.current-song-edit {
  @apply shrink-0 p-1.5 transition-all focus-visible:outline-2 focus-visible:outline-offset-2;
  color: #cbd5e1;
}
.current-song-edit:hover {
  color: var(--brand-color);
}

.now-playing-title {
  @apply text-sm font-bold leading-tight transition;
  color: var(--text-main);
}
.now-playing-card:hover .now-playing-title {
  color: var(--brand-color);
}

.user-badge {
  @apply shrink-0 text-[9px] px-1.5 py-0.5 bg-white rounded font-bold border;
  color: var(--brand-color);
  border-color: var(--brand-color-light);
}

.url-text {
  @apply text-[10px] opacity-70;
  color: var(--text-sub);
}
</style>
