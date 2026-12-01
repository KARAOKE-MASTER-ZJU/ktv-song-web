<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import LibrarySongAction from "./LibrarySongAction.vue";
import LibrarySongCover from "./LibrarySongCover.vue";
import LibrarySongTitleLink from "./LibrarySongTitleLink.vue";

defineProps<{
  title: string;
  previewHref: string;
  cover: string;
  coverProxy?: string;
  metadata: string;
  partCount: number;
  picked: boolean;
  pending: boolean;
}>();
const emit = defineEmits<{ preview: []; openParts: []; select: [] }>();

function openParts(event: MouseEvent) {
  const trigger = event.currentTarget;
  if (!(trigger instanceof HTMLButtonElement)) return;
  trigger.focus({ preventScroll: true });
  emit("openParts");
}
</script>

<template>
  <li class="song-row" :class="{ collection: partCount > 1 }">
    <LibrarySongCover
      class="row-cover"
      :src="cover"
      :proxy="coverProxy"
      :title="title"
      @preview="emit('preview')"
    />
    <div class="row-details">
      <div class="song-info">
        <LibrarySongTitleLink class="song-title" :href="previewHref">
          {{ title }}
        </LibrarySongTitleLink>
        <span v-if="metadata" class="song-meta">{{ metadata }}</span>
      </div>
      <button
        v-if="partCount > 1"
        type="button"
        class="part-count"
        aria-haspopup="dialog"
        :aria-label="`${title}，选择分 P（${partCount}P）`"
        @click="openParts"
      >
        {{ partCount }}P
        <ChevronRight :size="14" aria-hidden="true" />
      </button>
      <LibrarySongAction
        v-else
        :title="title"
        :picked="picked"
        :pending="pending"
        @select="emit('select')"
      />
    </div>
  </li>
</template>

<style scoped>
.song-row {
  --row-padding: 16px;
  --row-gap: 12px;
  --cover-width: 92px;
  position: relative;
  display: grid;
  grid-template-columns: var(--cover-width) minmax(0, 1fr);
  align-items: center;
  gap: var(--row-gap);
  height: 82px;
  padding-inline: var(--row-padding);
}

.song-row + .song-row::before {
  position: absolute;
  inset: 0 var(--row-padding) auto
    calc(var(--row-padding) + var(--cover-width) + var(--row-gap));
  border-top: 1px solid var(--color-slate-100);
  content: "";
}

.row-details {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 56px;
  align-items: center;
  gap: var(--row-gap);
  min-height: 52px;
  text-align: start;
}

/* 合集按钮覆盖行内空白，封面和标题保留各自的预览入口。 */
.part-count::after {
  position: absolute;
  inset: 0;
  content: "";
}

.collection .row-cover,
.collection .song-title {
  position: relative;
  z-index: 1;
}

.song-info {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.song-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: clip;
  overflow-wrap: anywhere;
  color: var(--color-slate-800);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.32;
  justify-self: start;
  max-width: 100%;
}

.song-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-slate-500);
  font-size: 13px;
}

.part-count {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  min-height: 44px;
  border-radius: 4px;
  color: var(--color-slate-500);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.part-count svg {
  color: var(--color-slate-400);
}

@media (hover: hover) {
  .collection:hover {
    background: var(--color-slate-50);
  }

  .part-count:hover {
    color: var(--brand-color);
  }
}
</style>
