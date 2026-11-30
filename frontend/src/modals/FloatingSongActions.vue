<template>
  <div class="actions-island" role="group" aria-label="歌单操作">
    <button
      type="button"
      @click="$emit('refresh')"
      class="action-btn hover-brand"
      aria-label="刷新"
      title="刷新"
    >
      <RefreshCcw
        :class="{ 'animate-spin-once': isRefreshing }"
        :stroke-width="2.5"
        aria-hidden="true"
      />
    </button>

    <button
      type="button"
      @click="$emit('prev')"
      :disabled="historyEmpty && singingEmpty"
      class="action-btn hover-brand disabled:opacity-20 disabled:cursor-not-allowed"
      aria-label="上一首"
      title="上一首"
    >
      <SkipBack :size="22" :stroke-width="2.5" aria-hidden="true" />
    </button>

    <div class="add-button-slot">
      <ComfirmButton
        type="primary"
        @click="$emit('add')"
        class="action-btn-main"
        aria-label="添加歌曲"
        title="添加歌曲"
      >
        <Plus :size="32" :stroke-width="3" aria-hidden="true" />
      </ComfirmButton>
    </div>

    <button
      type="button"
      @click="$emit('next')"
      :disabled="queueEmpty && singingEmpty"
      class="action-btn hover-brand disabled:opacity-20 disabled:cursor-not-allowed"
      aria-label="下一首"
      title="下一首"
    >
      <SkipForward :size="22" :stroke-width="2.5" aria-hidden="true" />
    </button>

    <button
      type="button"
      @click="$emit('shuffle')"
      class="action-btn hover-orange"
      aria-label="随机排序"
      title="随机排序"
    >
      <Dices :size="24" :stroke-width="2.5" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import { Dices, Plus, RefreshCcw, SkipBack, SkipForward } from "@lucide/vue";

defineProps({
  isRefreshing: Boolean,
  historyEmpty: Boolean,
  queueEmpty: Boolean,
  singingEmpty: Boolean,
});
defineEmits<{
  refresh: [];
  add: [];
  prev: [];
  next: [];
  shuffle: [];
}>();
</script>

<style scoped>
@reference "tailwindcss";

.actions-island {
  @apply fixed left-1/2 -translate-x-1/2 z-40 h-14 flex items-center gap-2 rounded-full border border-white/90 bg-white/90 px-2 backdrop-blur-md;
  bottom: calc(81px + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 8px 28px -8px rgba(15, 23, 42, 0.2);
}

.action-btn {
  @apply w-12 h-12 shrink-0 text-slate-400 rounded-full transition active:scale-90 flex items-center justify-center;
}

.hover-brand:hover:not(:disabled) {
  color: var(--brand-color);
}

.hover-orange:hover {
  @apply text-orange-500;
}

.add-button-slot {
  @apply w-16 h-16 shrink-0 -translate-y-5;
}

.add-button-slot > .action-btn-main {
  @apply w-full h-full flex items-center justify-center;
  border-radius: 50%;
  padding: 0;
}

button:focus-visible {
  outline: 2px solid var(--brand-color);
  outline-offset: 3px;
}
</style>
