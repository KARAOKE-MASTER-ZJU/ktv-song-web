<script setup lang="ts">
import ComfirmButton from "@/modals/components/ComfirmButton.vue";

defineProps<{ title: string; picked: boolean; pending: boolean }>();
const emit = defineEmits<{ select: [] }>();
</script>

<template>
  <span v-if="picked" class="picked">已点</span>
  <ComfirmButton
    v-else
    class="pick-button"
    type="secondary"
    native-type="button"
    :aria-disabled="pending || undefined"
    :aria-label="`点歌：${title}`"
    @click="!pending && emit('select')"
  >
    点歌
  </ComfirmButton>
</template>

<style scoped>
.picked,
.pick-button {
  width: 56px;
  min-height: 34px;
  font-size: 13px;
  line-height: 1;
  white-space: nowrap;
}

.picked {
  display: grid;
  place-items: center;
  font-weight: 600;
  color: var(--text-sub);
}

.pick-button[aria-disabled="true"] {
  opacity: 0.65;
  cursor: wait;
}
</style>
