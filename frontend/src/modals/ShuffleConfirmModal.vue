<script setup lang="ts">
import { Shuffle } from "@lucide/vue";
import ConfirmModal from "@/modals/components/ConfirmModal.vue";

defineProps<{ modelValue: boolean }>();

const emit = defineEmits<{
  "update:modelValue": [visible: boolean];
  confirm: [];
}>();

const handleConfirm = () => {
  emit("confirm");
  emit("update:modelValue", false);
};
</script>

<template>
  <ConfirmModal
    :open="modelValue"
    title="确认打乱列表？"
    cancel-label="取消"
    confirm-label="立即打乱"
    tone="warning"
    @close="emit('update:modelValue', false)"
    @confirm="handleConfirm"
  >
    <template #icon>
      <Shuffle :size="32" aria-hidden="true" />
    </template>
    待唱歌曲将按点歌人分散排列
  </ConfirmModal>
</template>
