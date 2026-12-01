<script setup lang="ts">
import { computed, ref } from "vue";
import { RefreshCcw } from "@lucide/vue";

const props = defineProps({
  spinning: { type: Boolean, default: undefined },
});
const emit = defineEmits<{ refresh: [] }>();

const localSpin = ref(false);
const spinRun = ref(0);
const isSpinning = computed(() => props.spinning ?? localSpin.value);

function refresh() {
  if (props.spinning === undefined) {
    spinRun.value += 1;
    localSpin.value = true;
  }
  emit("refresh");
}

function finishSpin(event: AnimationEvent) {
  if (event.target instanceof Node && event.target.isConnected)
    localSpin.value = false;
}
</script>

<template>
  <button
    type="button"
    class="icon-action-button"
    aria-label="刷新"
    title="刷新"
    @click="refresh"
  >
    <RefreshCcw
      :key="spinRun"
      :class="{ 'animate-spin-once': isSpinning }"
      :size="24"
      :stroke-width="2.5"
      aria-hidden="true"
      @animationend="finishSpin"
      @animationcancel="finishSpin"
    />
  </button>
</template>
