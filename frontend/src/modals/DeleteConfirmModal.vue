<script setup lang="ts">
import { Trash } from "@lucide/vue";
import ConfirmModal from "@/modals/components/ConfirmModal.vue";
import type { Song } from "@/types/song";

defineProps<{ modelValue: Song | null }>();

const emit = defineEmits<{
  "update:modelValue": [value: null];
  confirm: [];
}>();
</script>

<template>
  <ConfirmModal
    :open="!!modelValue"
    title="确认删除？"
    cancel-label="返回"
    confirm-label="确认移除"
    @close="emit('update:modelValue', null)"
    @confirm="emit('confirm')"
  >
    <template #icon>
      <Trash :size="32" aria-hidden="true" />
    </template>
    歌曲
    <span class="font-semibold text-(--text-main)"
      >"{{ modelValue?.title }}"</span
    >
    将被移除。
  </ConfirmModal>
</template>
