<script setup lang="ts">
import { computed, ref, watch, type PropType } from "vue";
import type { RemoteSong } from "@/types/remote";
import ControlPanel from "@/components/remote/ControlPanel.vue";
import ControlRange from "@/components/remote/ControlRange.vue";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "@lucide/vue";

const props = defineProps({
  song: { type: Object as PropType<RemoteSong | null>, default: null },
  position: { type: Number as PropType<number | null>, default: null },
  duration: { type: Number as PropType<number | null>, default: null },
  isPlaying: { type: Boolean, default: true },
  seekable: { type: Boolean, default: true },
  disabled: Boolean,
});
const emit = defineEmits<{
  previous: [];
  "toggle-playback": [];
  next: [];
  seek: [seconds: number];
  recast: [];
}>();

const recastVersion = ref(0);
const recastAnimating = ref(false);
function recastSong() {
  recastVersion.value += 1;
  recastAnimating.value = true;
  emit("recast");
}

function finishRecastAnimation(event: AnimationEvent) {
  if (event.target instanceof Node && event.target.isConnected)
    recastAnimating.value = false;
}

const seekPosition = ref(0);
const dragging = ref(false);
watch(
  () => [props.song?.id, props.position],
  () => {
    // 拖动时不让推算值把滑块拽走。
    if (dragging.value) return;
    seekPosition.value = props.position ?? 0;
  },
  { immediate: true },
);

function onSeekInput(value: number) {
  dragging.value = true;
  seekPosition.value = value;
}

function onSeekCommit(value: number) {
  dragging.value = false;
  seekPosition.value = value;
  emit("seek", value);
}
const canSeek = computed(() => props.seekable && (props.duration ?? 0) > 0);
const formatTime = (seconds: number | null) => {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0)
    return "--:--";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
};
</script>

<template>
  <ControlPanel class="remote-playback">
    <div class="remote-song-heading">
      <h2 class="remote-song-title">{{ song?.title || "暂无歌曲" }}</h2>
      <button
        type="button"
        class="remote-recast-button"
        aria-label="重新投屏"
        title="重新投屏"
        :disabled="disabled || !song"
        @click="recastSong"
      >
        <RotateCcw
          :stroke-width="2.5"
          aria-hidden="true"
          :key="recastVersion"
          :class="{ 'animate-spin-once': recastAnimating }"
          @animationend="finishRecastAnimation"
          @animationcancel="finishRecastAnimation"
        />
      </button>
    </div>
    <div class="remote-progress">
      <ControlRange
        :model-value="seekPosition"
        :max="duration !== null && duration > 0 ? duration : 100"
        :disabled="disabled || !canSeek"
        label="播放进度"
        :value-text="formatTime(seekPosition)"
        @update:model-value="onSeekInput"
        @change="onSeekCommit"
      />
      <div class="remote-progress-times">
        <span>{{ formatTime(canSeek ? seekPosition : position) }}</span>
        <span>{{ formatTime(duration) }}</span>
      </div>
    </div>
    <div class="remote-transport" role="group" aria-label="播放控制">
      <button
        type="button"
        class="remote-transport-button"
        aria-label="上一首"
        @click="$emit('previous')"
      >
        <SkipBack aria-hidden="true" />
      </button>
      <button
        type="button"
        class="remote-transport-button"
        :aria-label="isPlaying ? '暂停' : '播放'"
        :disabled="disabled"
        @click="$emit('toggle-playback')"
      >
        <component :is="isPlaying ? Pause : Play" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="remote-transport-button"
        aria-label="下一首"
        @click="$emit('next')"
      >
        <SkipForward aria-hidden="true" />
      </button>
    </div>
  </ControlPanel>
</template>
