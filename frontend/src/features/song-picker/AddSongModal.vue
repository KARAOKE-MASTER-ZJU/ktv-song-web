<template>
  <transition name="modal-fade">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
      @pointerdown="onBackdropPointerDown"
      @click="onBackdropClick"
    >
      <div
        class="modal-container bg-white w-full max-w-sm rounded-xl shadow-2xl p-6 space-y-4"
      >
        <div class="flex items-center justify-between px-2">
          <h3 class="text-xl font-black text-slate-800">
            {{ isAddingToFavorites ? "添加收藏" : "添加新歌曲" }}
          </h3>
          <button @click="handleClearAll" class="clear-btn group">
            <span class="text-xs font-bold">清空输入</span>
          </button>
        </div>

        <div class="space-y-1">
          <label class="modal-label"> Bilibili KTV 搜索 </label>
          <div class="flex gap-2">
            <TextField
              name="bilibili_search_keyword"
              autocomplete="on"
              :model-value="searchKeyword"
              class="flex-1"
              placeholder="输入歌名或歌曲关键词"
              @update:model-value="$emit('update:searchKeyword', $event)"
              @keyup.enter="$emit('search')"
            />
            <button
              @click="$emit('search')"
              class="modal-search-btn shrink-0 px-4 py-3 rounded-2xl text-white text-sm font-bold transition disabled:opacity-50"
              :disabled="searchLoading"
            >
              {{ searchLoading ? "搜索中" : "搜索" }}
            </button>
          </div>
        </div>

        <div class="space-y-1">
          <label class="modal-label"> 智能提取 (粘贴B站分享文案) </label>
          <TextField
            as="textarea"
            :model-value="autoInput"
            class="h-24 resize-none"
            placeholder="在这里粘贴..."
            @update:model-value="onAutoInput"
          />
        </div>

        <div class="relative flex items-center justify-center py-2">
          <div class="w-full border-t border-slate-100"></div>
          <span
            class="absolute bg-white px-3 text-[10px] font-bold text-slate-300"
            >手动输入</span
          >
        </div>

        <div class="space-y-3">
          <TextField
            :model-value="form.title"
            placeholder="歌曲标题"
            @update:model-value="
              $emit('update:form', { ...form, title: $event })
            "
          />
          <TextField
            :model-value="form.url"
            placeholder="跳转链接"
            @update:model-value="$emit('update:form', { ...form, url: $event })"
          />
        </div>

        <div class="flex gap-3 pt-2">
          <ComfirmButton type="secondary" class="flex-1" @click="handleClose">
            取消
          </ComfirmButton>

          <ComfirmButton type="primary" class="flex-1" @click="$emit('submit')">
            {{ isAddingToFavorites ? "确认收藏" : "确认添加" }}
          </ComfirmButton>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import TextField from "@/components/TextField.vue";
import type { PropType } from "vue";
import type { SongDraft } from "@/types/song";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import { useBackdropClose } from "@/composables/useBackdropClose";

const props = defineProps({
  modelValue: Boolean, // 控制显隐
  isAddingToFavorites: Boolean, // 模式切换
  searchKeyword: String,
  searchLoading: Boolean,
  autoInput: String, // 自动输入的内容
  form: { type: Object as PropType<SongDraft>, required: true },
});

const emit = defineEmits<{
  "update:modelValue": [visible: boolean];
  "update:isAddingToFavorites": [addingToFavorites: boolean];
  "update:searchKeyword": [keyword: string];
  "update:autoInput": [value: string];
  "update:form": [form: SongDraft];
  search: [];
  "auto-recognize": [value: string];
  submit: [];
}>();

const handleClose = () => {
  emit("update:modelValue", false);
  emit("update:isAddingToFavorites", false);
};

const { onBackdropPointerDown, onBackdropClick } =
  useBackdropClose(handleClose);

const handleClearAll = () => {
  emit("update:autoInput", "");
  emit("update:form", { title: "", url: "" });
};

const onAutoInput = (value: string) => {
  emit("update:autoInput", value);
  emit("auto-recognize", value);
};
</script>

<style scoped>
@reference "tailwindcss";

/* 继承自 RoomPage.vue 的全局变量 */
.modal-label {
  @apply text-[10px] font-bold ml-1 uppercase tracking-widest;
  color: var(--brand-color);
}

.clear-btn {
  @apply flex items-center gap-1.5 px-3 border py-1.5 text-slate-400 rounded-full transition-all;
}

.clear-btn:hover {
  color: var(--brand-color);
  background-color: var(--brand-color-bg);
  border-color: var(--brand-color-light);
}

.modal-search-btn {
  background-color: var(--brand-color);
}
.modal-search-btn:hover {
  background-color: var(--brand-color-dark);
}
</style>
