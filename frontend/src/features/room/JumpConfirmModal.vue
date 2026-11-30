<template>
  <transition name="modal-fade">
    <div
      v-if="modelValue"
      class="modal-mask"
      @pointerdown="onBackdropPointerDown"
      @click="onBackdropClick"
    >
      <div class="modal-container text-center">
        <div class="modal-icon-wrapper">
          <ExternalLink :size="32" aria-hidden="true" />
        </div>

        <h3 class="modal-title">即将离开页面</h3>
        <p class="modal-desc">
          确认要前往播放
          <span class="highlight-text">"{{ songTitle }}"</span> 吗？
        </p>

        <div class="modal-actions">
          <ComfirmButton
            type="secondary"
            class="flex-1"
            @click="$emit('update:modelValue', null)"
          >
            留在本页
          </ComfirmButton>
          <ComfirmButton
            type="primary"
            class="flex-1"
            @click="$emit('confirm')"
          >
            立即前往
          </ComfirmButton>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";
import type { PropType } from "vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import { useBackdropClose } from "@/composables/useBackdropClose";

defineProps({
  modelValue: String as PropType<string | null>,
  songTitle: String,
});

const emit = defineEmits<{
  "update:modelValue": [value: null];
  confirm: [];
}>();

const { onBackdropPointerDown, onBackdropClick } = useBackdropClose(() =>
  emit("update:modelValue", null),
);
</script>

<style scoped>
@reference "tailwindcss";

.modal-mask {
  @apply fixed inset-0 z-[80] flex items-center justify-center p-4 backdrop-blur-sm;
  background-color: rgba(15, 23, 42, 0.4);
}

.modal-container {
  @apply w-full max-w-sm rounded-3xl shadow-2xl border p-6 space-y-6;
  background-color: var(--brand-color-bg);
  border-color: var(--border-base);
}

.modal-icon-wrapper {
  @apply w-16 h-16 rounded-full flex items-center justify-center mx-auto;
  background-color: var(--brand-color-light);
  color: var(--brand-color);
}

.modal-title {
  @apply text-xl font-bold;
  color: var(--text-main);
}

.modal-desc {
  @apply mt-2 text-sm;
  color: var(--text-sub);
}

.highlight-text {
  @apply font-semibold;
  color: var(--brand-color);
}

.modal-actions {
  @apply flex space-x-3;
}
</style>
