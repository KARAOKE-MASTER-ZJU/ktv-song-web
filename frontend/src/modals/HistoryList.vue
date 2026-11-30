<template>
  <div v-show="active" class="history-list-container">
    <div
      v-for="element in processedHistory"
      :key="element.id"
      class="song-card group"
    >
      <div class="song-info" @click="$emit('go-to', element)">
        <div class="song-title">
          {{ element.title }}
        </div>
        <div class="song-meta">
          <span v-if="element.addedBy" class="user-tag">
            {{ element.addedBy }}
          </span>
          <div class="song-url">{{ element.url }}</div>
        </div>
      </div>

      <div class="song-actions">
        <button
          @click.stop="$emit('toggle-favorite', element)"
          :class="[
            'action-btn',
            isFavorited(element) ? 'is-fav' : 'is-not-fav',
          ]"
          title="收藏"
          :aria-pressed="isFavorited(element)"
        >
          <BookmarkCheck
            v-if="isFavorited(element)"
            :size="15"
            aria-hidden="true"
          />
          <BookmarkPlus v-else :size="15" aria-hidden="true" />
        </button>

        <button
          @click.stop="$emit('undo', element)"
          class="action-btn undo-btn"
          title="撤回到待唱顶部"
        >
          <Undo2 :size="15" aria-hidden="true" />
        </button>

        <button @click="$emit('re-add', element)" class="re-add-btn">
          <Plus :size="14" :stroke-width="2.5" aria-hidden="true" />
          <span class="text-[10px] font-bold">再唱</span>
        </button>
      </div>
    </div>

    <div v-if="historyList.length <= 1" class="empty-state">
      暂无更多历史记录
    </div>
  </div>
</template>

<script setup lang="ts">
import { BookmarkCheck, BookmarkPlus, Plus, Undo2 } from "@lucide/vue";
import { computed, type PropType } from "vue";
import type { Song } from "@/types/song";

const props = defineProps({
  active: Boolean,
  historyList: { type: Array as PropType<Song[]>, required: true },
  isFavorited: {
    type: Function as PropType<(song: Song) => boolean>,
    required: true,
  },
});

defineEmits<{
  "go-to": [song: Song];
  "toggle-favorite": [song: Song];
  undo: [song: Song];
  "re-add": [song: Song];
}>();

const processedHistory = computed(() => {
  return props.historyList.slice().reverse();
});
</script>

<style scoped>
@reference "tailwindcss";

.history-list-container {
  /* === 变量映射 (对接 RoomPage.vue) === */
  --card-bg: rgba(254, 254, 252, 0.5); /* 对应 bg-slate-50/50，改用主题背景 */
  --card-border: var(--border-base);
  --card-title-color: var(--text-sub);
  --card-title-hover: var(--brand-color);

  --tag-bg: #f1f5f9;
  --tag-text: #94a3b8;

  --btn-brand-bg: var(--brand-color-light);
  --btn-brand-text: var(--brand-color);
}

.song-card {
  @apply mb-2 px-5 py-3 rounded-2xl border flex items-center transition-all opacity-90;
  background-color: var(--card-bg);
  border-color: var(--card-border);
}

.song-card:hover {
  @apply opacity-100;
  border-color: var(--brand-color-light);
}

.song-info {
  @apply flex-1 min-w-0 cursor-pointer;
}

.song-title {
  @apply text-sm font-bold truncate transition-colors;
  color: var(--card-title-color);
}

.song-card:hover .song-title {
  color: var(--card-title-hover);
}

.song-meta {
  @apply flex items-center gap-2 mt-0.5;
}

.user-tag {
  @apply shrink-0 text-[10px] px-1.5 py-0.5 rounded-md font-medium;
  background-color: var(--tag-bg);
  color: var(--tag-text);
}

.song-url {
  @apply text-[10px] truncate;
  color: #cbd5e1; /* 对应 text-slate-300 */
}

.song-actions {
  @apply flex items-center;
}

.action-btn {
  @apply p-2 transition-all;
  color: #cbd5e1;
}

.is-fav {
  @apply text-red-500;
}

.is-not-fav:hover {
  @apply text-red-400;
}

.undo-btn:hover {
  color: var(--brand-color);
}

.re-add-btn {
  @apply flex items-center gap-1 px-2 py-1 rounded-xl transition-all;
  background-color: var(--btn-brand-bg);
  color: var(--btn-brand-text);
}

.re-add-btn:active {
  background-color: var(--brand-color);
  color: white;
}

.empty-state {
  @apply text-center py-20 text-sm;
  color: #cbd5e1;
}
</style>
