<script setup lang="ts">
import { ref, watch } from "vue";
import { Play } from "@lucide/vue";

const props = defineProps<{
  title: string;
  src: string;
  proxy?: string;
}>();
const emit = defineEmits<{ preview: [] }>();

const imageSrc = ref("");
watch(
  () => [props.src, props.proxy],
  () => {
    imageSrc.value = props.src || props.proxy || "";
  },
  { immediate: true },
);

const onImgError = () => {
  imageSrc.value =
    props.proxy && imageSrc.value !== props.proxy ? props.proxy : "";
};
</script>

<template>
  <button
    type="button"
    class="cover"
    :aria-label="`在 B 站预览：${title}`"
    @click="emit('preview')"
  >
    <img
      v-if="imageSrc"
      :src="imageSrc"
      alt=""
      referrerpolicy="no-referrer"
      loading="lazy"
      decoding="async"
      @error="onImgError"
    />
    <span class="play-mark" aria-hidden="true">
      <Play :size="8" fill="currentColor" />
    </span>
  </button>
</template>

<style scoped>
.cover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  background: var(--color-slate-200);
  cursor: pointer;
}

.cover img {
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
}

.play-mark {
  position: absolute;
  right: 5px;
  bottom: 5px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgb(15 23 42 / 55%);
  color: white;
}
</style>
