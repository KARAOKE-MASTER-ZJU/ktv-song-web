<template>
  <transition name="modal-fade">
    <div
      v-if="modelValue"
      class="modal-mask"
      @pointerdown="onBackdropPointerDown"
      @click="onBackdropClick"
    >
      <div class="modal-container">
        <div class="modal-header">
          <h3 class="modal-title">我的收藏 ({{ favorites.length }})</h3>
          <div class="flex shrink-0 items-center gap-1">
            <button
              @click="$emit('add-new')"
              class="icon-btn-brand"
              title="新增收藏"
            >
              <BookmarkPlus :size="20" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="icon-btn-muted disabled:opacity-50"
              aria-label="导出 JSON"
              title="导出 JSON"
              :disabled="busy || favorites.length === 0"
              @click="$emit('export')"
            >
              <Download :size="20" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="icon-btn-muted"
              aria-label="导入 JSON"
              title="导入 JSON"
              @click="fileInput?.click()"
            >
              <Upload :size="20" aria-hidden="true" />
            </button>
            <button
              @click="$emit('update:modelValue', false)"
              class="icon-btn-muted"
              aria-label="关闭收藏"
            >
              <X :size="24" aria-hidden="true" />
            </button>
          </div>
        </div>

        <input
          type="file"
          ref="fileInput"
          class="hidden"
          accept=".json"
          @change="$emit('import', $event)"
        />

        <div class="search-section">
          <TextField
            :model-value="searchQuery"
            outlined
            class="bg-slate-50 py-2"
            placeholder="搜索收藏的歌曲..."
            @update:model-value="$emit('update:searchQuery', $event)"
          />
          <div
            v-if="searchQuery"
            @click="$emit('update:searchQuery', '')"
            class="search-clear-btn"
          >
            <X :size="16" aria-hidden="true" />
          </div>
        </div>

        <div class="favorites-list custom-scrollbar">
          <div
            v-for="fav in filteredFavorites"
            :key="fav.id"
            class="fav-item group"
          >
            <div class="fav-info" @click="$emit('go-to', fav)">
              <div class="fav-title">{{ fav.title }}</div>
              <div class="fav-url">{{ fav.url }}</div>
            </div>
            <div class="fav-actions">
              <button
                @click="$emit('edit', fav)"
                class="action-btn hover:text-brand"
                title="编辑"
              >
                <SquarePen :size="18" aria-hidden="true" />
              </button>
              <button
                @click="$emit('enqueue', fav)"
                class="action-btn text-brand"
                title="加入队列"
              >
                <Plus :size="18" aria-hidden="true" />
              </button>
              <button
                @click="$emit('remove', fav)"
                class="action-btn text-danger"
                title="取消收藏"
              >
                <BookmarkMinus :size="18" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div v-if="filteredFavorites.length === 0" class="empty-state">
            {{ searchQuery ? "没有找到匹配的歌曲" : "还没有收藏任何歌曲" }}
          </div>
        </div>

        <div class="mt-4 flex shrink-0 gap-3">
          <ComfirmButton
            type="secondary"
            class="flex-1"
            @click="$emit('update:modelValue', false)"
          >
            取消
          </ComfirmButton>
          <ComfirmButton
            type="primary"
            class="flex-1 disabled:opacity-50"
            :disabled="busy"
            @click="$emit('confirm')"
          >
            确认保存
          </ComfirmButton>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import TextField from "@/components/TextField.vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import {
  BookmarkMinus,
  BookmarkPlus,
  Download,
  Plus,
  SquarePen,
  Upload,
  X,
} from "@lucide/vue";
import { ref, type PropType } from "vue";
import { useBackdropClose } from "@/composables/useBackdropClose";
import type { FavoriteSong } from "@/types/song";

defineProps({
  modelValue: Boolean,
  favorites: {
    type: Array as PropType<readonly FavoriteSong[]>,
    required: true,
  },
  filteredFavorites: {
    type: Array as PropType<readonly FavoriteSong[]>,
    required: true,
  },
  searchQuery: String,
  busy: Boolean,
});

const emit = defineEmits<{
  "update:modelValue": [visible: boolean];
  "update:searchQuery": [query: string];
  confirm: [];
  "add-new": [];
  edit: [favorite: FavoriteSong];
  remove: [favorite: FavoriteSong];
  enqueue: [favorite: FavoriteSong];
  export: [];
  import: [event: Event];
  "go-to": [favorite: FavoriteSong];
}>();

const fileInput = ref<HTMLInputElement | null>(null);

const { onBackdropPointerDown, onBackdropClick } = useBackdropClose(() =>
  emit("update:modelValue", false),
);
</script>

<style scoped>
@reference "tailwindcss";

/* === 弹窗基础布局 === */
.modal-mask {
  @apply fixed inset-0 z-[60] flex items-center justify-center p-4 backdrop-blur-sm;
  background-color: rgba(15, 23, 42, 0.4);
}

.modal-container {
  @apply w-full max-w-sm rounded-xl shadow-2xl border p-6 flex flex-col max-h-[80vh];
  background-color: var(--brand-color-bg);
  border-color: var(--border-base);
}

.modal-header {
  @apply flex justify-between items-center mb-4;
}

.modal-title {
  @apply text-xl font-bold;
  color: var(--text-main);
}

/* === 搜索框样式 === */
.search-section {
  @apply mb-4 relative;
}

.search-clear-btn {
  @apply absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer transition-colors;
  color: var(--text-sub);
}

.search-clear-btn:hover {
  color: var(--text-main);
}

/* === 收藏列表样式 === */
.favorites-list {
  @apply flex-1 overflow-y-auto space-y-3 pr-1;
}

.fav-item {
  @apply p-3 rounded-xl border flex items-center transition-all;
  background-color: #f8fafc;
  border-color: var(--border-base);
}

.fav-item:hover {
  border-color: var(--brand-color-light);
}

.fav-info {
  @apply flex-1 min-w-0 cursor-pointer;
}

.fav-title {
  @apply font-bold text-sm truncate;
  color: var(--text-main);
}

.fav-url {
  @apply text-[10px] truncate;
  color: var(--text-sub);
}

.fav-actions {
  @apply flex items-center gap-1;
}

/* === 按钮通用样式 === */
.icon-btn-brand {
  @apply p-1.5 rounded-xl transition-colors;
  color: var(--brand-color);
}

.icon-btn-brand:hover {
  filter: brightness(0.95);
}

.icon-btn-muted {
  @apply p-1 transition-colors;
  color: var(--text-sub);
}

.icon-btn-muted:hover:not(:disabled) {
  color: var(--text-main);
}

.action-btn {
  @apply p-2 rounded-xl transition-all;
  color: var(--text-sub);
}

.action-btn:is(.text-brand, .text-danger):hover {
  filter: brightness(0.8);
}

/* === 辅助类 === */
.text-brand {
  color: var(--brand-color);
}
.text-danger {
  color: var(--danger-color);
}
.hover\:text-brand:hover {
  color: var(--brand-color);
}

.empty-state {
  @apply text-center py-10 text-sm;
  color: var(--text-sub);
}

/* 自定义滚动条对接主题色 */
.custom-scrollbar::-webkit-scrollbar {
  width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: var(--border-base);
  border-radius: var(--radius-xl);
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: var(--brand-color-light);
}
</style>
