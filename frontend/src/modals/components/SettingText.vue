<template>
  <div class="setting-text-container">
    <div class="setting-text-header">
      <span class="setting-text-title">{{ title }}</span>

      <button
        v-if="actionText && !isEditing"
        @click="startEdit"
        class="setting-text-action"
      >
        {{ actionText }}
      </button>
    </div>

    <div class="setting-text-body">
      <div v-if="!isEditing" class="setting-text-display">
        <slot>{{ modelValue || "未设置" }}</slot>
      </div>

      <TextField
        v-else
        ref="inputRef"
        v-model="editValue"
        outlined
        class="px-3 py-1"
        @blur="handleBlur"
        @keyup.enter="inputRef?.blur()"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import TextField, { type TextFieldHandle } from "@/components/TextField.vue";
import { ref, nextTick } from "vue";

const props = defineProps({
  title: String,
  modelValue: { type: String, required: true },
  actionText: String,
});
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const isEditing = ref(false);
const editValue = ref("");
const inputRef = ref<TextFieldHandle | null>(null);

const startEdit = () => {
  editValue.value = props.modelValue;
  isEditing.value = true;
  nextTick(() => {
    inputRef.value?.focus();
  });
};

const handleBlur = () => {
  isEditing.value = false;
  if (editValue.value !== props.modelValue) {
    emit("update:modelValue", editValue.value);
  }
};
</script>

<style scoped>
@reference "tailwindcss";

.setting-text-container {
  /* === 1. 颜色变量 (对接 RoomPage.vue) === */
  --st-bg: var(--brand-color-bg); /* 容器背景色 */
  --st-border: var(--border-base); /* 容器边框色 */
  --st-title-color: var(--text-main); /* 标题文字颜色 */
  --st-action-color: var(--brand-color); /* 操作按钮颜色 */
  --st-value-color: var(--text-main); /* 展示值文字颜色 */

  @apply p-4 rounded-2xl border transition-all;
  background-color: var(--st-bg);
  border-color: var(--st-border);
}

.setting-text-header {
  @apply flex items-center justify-between mb-2;
}

.setting-text-title {
  @apply font-bold;
  color: var(--st-title-color);
}

.setting-text-action {
  @apply text-xs font-bold hover:underline;
  color: var(--st-action-color);
}

.setting-text-body {
  @apply text-sm font-medium text-left;
}

.setting-text-display {
  @apply py-1;
  color: var(--st-value-color);
}
</style>
