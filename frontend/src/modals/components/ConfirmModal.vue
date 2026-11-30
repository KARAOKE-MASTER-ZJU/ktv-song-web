<script setup lang="ts">
import BaseModal from "@/modals/components/BaseModal.vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";

withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    cancelLabel: string;
    confirmLabel: string;
    tone?: "brand" | "warning";
  }>(),
  { tone: "brand" },
);

const emit = defineEmits<{ close: []; confirm: [] }>();
</script>

<template>
  <BaseModal :open="open" :label="title" @close="emit('close')">
    <div class="space-y-6 text-center">
      <div
        class="confirm-modal-icon"
        :class="{ 'is-warning': tone === 'warning' }"
      >
        <slot name="icon" />
      </div>

      <div class="space-y-2">
        <h2 class="text-xl font-bold text-(--text-main)">{{ title }}</h2>
        <p class="text-sm text-slate-600"><slot /></p>
      </div>

      <div class="flex gap-3">
        <ComfirmButton class="flex-1" type="secondary" @click="emit('close')">
          {{ cancelLabel }}
        </ComfirmButton>
        <ComfirmButton class="flex-1" type="primary" @click="emit('confirm')">
          {{ confirmLabel }}
        </ComfirmButton>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped>
@reference "tailwindcss";

.confirm-modal-icon {
  @apply mx-auto flex size-16 items-center justify-center rounded-full;
  background-color: var(--brand-color-light);
  color: var(--brand-color);
}

.confirm-modal-icon.is-warning {
  @apply bg-orange-50 text-orange-500;
}
</style>
