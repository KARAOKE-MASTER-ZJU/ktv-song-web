<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";
import ConfirmModal from "@/modals/components/ConfirmModal.vue";

defineProps<{ modelValue: string | null; songTitle: string }>();

const emit = defineEmits<{
  "update:modelValue": [value: null];
  confirm: [];
}>();
</script>

<template>
  <ConfirmModal
    :open="!!modelValue"
    title="即将离开页面"
    cancel-label="留在本页"
    confirm-label="立即前往"
    @close="emit('update:modelValue', null)"
    @confirm="emit('confirm')"
  >
    <template #icon>
      <ExternalLink :size="32" aria-hidden="true" />
    </template>
    确认要前往播放
    <span class="font-semibold text-(--brand-color)">"{{ songTitle }}"</span>
    吗？
  </ConfirmModal>
</template>
