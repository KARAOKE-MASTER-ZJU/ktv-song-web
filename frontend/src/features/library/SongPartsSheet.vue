<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from "vue";
import { X } from "@lucide/vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import type { BilibiliVideoPart } from "@/types/bilibili";
import LibrarySearchField from "./LibrarySearchField.vue";
import LibrarySongAction from "./LibrarySongAction.vue";
import LibrarySongCover from "./LibrarySongCover.vue";
import LibrarySongTitleLink from "./LibrarySongTitleLink.vue";

const props = defineProps<{
  title: string;
  metadata: string;
  cover: string;
  coverProxy?: string;
  parts: BilibiliVideoPart[];
  partHref: (page: number) => string;
  isPicked: (page: number) => boolean;
  isPending: (page: number) => boolean;
  selectPart: (part: BilibiliVideoPart) => Promise<boolean | null>;
}>();
const emit = defineEmits<{ close: []; preview: [] }>();

const titleId = useId();
const dialog = ref<HTMLDialogElement>();
const list = ref<HTMLElement>();
const filter = ref("");
const selectedCount = ref(0);
const selectFailed = ref(false);
const dragOffset = ref(0);
const gripDrag = ref<{ pointerId: number; startY: number; height: number }>();
const closing = ref(false);
let outsidePointer: number | undefined;

const filteredParts = computed(() => {
  const query = filter.value.trim().toLowerCase();
  return props.parts.filter((part) => part.part.toLowerCase().includes(query));
});

onMounted(() => dialog.value?.showModal());
watch(filter, () => {
  list.value?.scrollTo({ top: 0 });
});

function isOutside(event: PointerEvent) {
  const rect = dialog.value?.getBoundingClientRect();
  return (
    rect &&
    (event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom)
  );
}

function onPointerDown(event: PointerEvent) {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  outsidePointer =
    event.isPrimary && event.button === 0 && isOutside(event)
      ? event.pointerId
      : undefined;
}

function onPointerUp(event: PointerEvent) {
  if (outsidePointer !== event.pointerId) return;
  outsidePointer = undefined;
  if (isOutside(event)) void closeSheet();
}

async function closeSheet() {
  const sheet = dialog.value;
  if (!sheet?.open || closing.value) return;

  closing.value = true;
  gripDrag.value = undefined;
  await nextTick();
  await Promise.allSettled(
    sheet
      .getAnimations({ subtree: true })
      .filter(
        ({ effect }) =>
          effect instanceof KeyframeEffect && effect.target === sheet,
      )
      .map((animation) => animation.finished),
  );

  // 退场期间保持模态，动画结束后由浏览器恢复触发按钮的焦点。
  if (dialog.value === sheet && sheet.open) sheet.close();
}

function startGripDrag(event: PointerEvent) {
  const grip = event.currentTarget;
  const sheet = dialog.value;
  if (
    !event.isPrimary ||
    event.button !== 0 ||
    gripDrag.value ||
    closing.value ||
    !sheet ||
    !(grip instanceof HTMLElement)
  )
    return;
  if (
    sheet.getAnimations().some((animation) => animation.playState === "running")
  )
    return;

  const height = sheet.offsetHeight;
  grip.setPointerCapture(event.pointerId);
  gripDrag.value = {
    pointerId: event.pointerId,
    startY: event.clientY,
    height,
  };
}

function moveGripDrag(event: PointerEvent) {
  const drag = gripDrag.value;
  if (!drag || drag.pointerId !== event.pointerId) return;
  dragOffset.value = Math.min(
    drag.height,
    Math.max(0, event.clientY - drag.startY),
  );
}

function finishGripDrag(event: PointerEvent) {
  const drag = gripDrag.value;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const shouldClose =
    event.type === "pointerup" &&
    event.clientY - drag.startY >= Math.min(96, drag.height / 4);

  gripDrag.value = undefined;
  if (shouldClose) void closeSheet();
  else dragOffset.value = 0;
}

async function add(part: BilibiliVideoPart) {
  const added = await props.selectPart(part);
  if (added === null) return;
  selectFailed.value = !added;
  if (added) selectedCount.value++;
}
</script>

<template>
  <dialog
    ref="dialog"
    class="parts-sheet"
    :class="{ 'is-dragging': gripDrag }"
    :style="{ '--sheet-drag-offset': `${dragOffset}px` }"
    :data-closing="closing ? '' : undefined"
    closedby="any"
    :aria-labelledby="titleId"
    @cancel.prevent="closeSheet"
    @close="emit('close')"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointercancel="outsidePointer = undefined"
  >
    <div
      class="sheet-handle"
      aria-hidden="true"
      @pointerdown="startGripDrag"
      @pointermove="moveGripDrag"
      @pointerup="finishGripDrag"
      @pointercancel="finishGripDrag"
      @lostpointercapture="finishGripDrag"
    ></div>
    <header class="sheet-header">
      <LibrarySongCover
        :title="title"
        :src="cover"
        :proxy="coverProxy"
        @preview="emit('preview')"
      />
      <div class="sheet-heading">
        <h1 :id="titleId">
          <LibrarySongTitleLink
            class="collection-title"
            :href="partHref(parts[0]?.page ?? 1)"
          >
            {{ title }}
          </LibrarySongTitleLink>
        </h1>
        <p>
          {{ [metadata, `共 ${parts.length} 首`].filter(Boolean).join(" · ") }}
        </p>
      </div>
      <form method="dialog" @submit.prevent="closeSheet">
        <button type="submit" class="sheet-close" aria-label="关闭选歌">
          <X :size="18" aria-hidden="true" />
        </button>
      </form>
    </header>

    <div class="sheet-filter">
      <LibrarySearchField
        v-model="filter"
        label="筛选分 P"
        :placeholder="`在 ${parts.length} 首分 P 中筛选歌名`"
        autofocus
      />
    </div>

    <div ref="list" class="parts-scroll">
      <ul v-if="filteredParts.length">
        <li v-for="part in filteredParts" :key="part.page" class="part-row">
          <span class="part-index">{{
            String(part.page).padStart(2, "0")
          }}</span>
          <LibrarySongTitleLink class="part-title" :href="partHref(part.page)">
            {{ part.part }}
          </LibrarySongTitleLink>
          <LibrarySongAction
            :title="part.part"
            :picked="isPicked(part.page)"
            :pending="isPending(part.page)"
            @select="add(part)"
          />
        </li>
      </ul>
      <p v-else class="no-parts" role="status">没有符合条件的分 P</p>
    </div>

    <footer class="sheet-footer">
      <div>
        <p role="status">
          本次已点 <strong>{{ selectedCount }}</strong> 首
        </p>
        <p v-if="selectFailed" class="pick-error" role="alert">
          点歌未成功，请重试
        </p>
      </div>
      <form method="dialog" @submit.prevent="closeSheet">
        <ComfirmButton type="primary" native-type="submit" class="done-button">
          完成选歌
        </ComfirmButton>
      </form>
    </footer>
  </dialog>
</template>

<style scoped>
.parts-sheet {
  position: fixed;
  inset: auto 0 0;
  width: min(100%, 28rem);
  max-width: none;
  height: min(69dvh, 36rem);
  max-height: 100dvh;
  margin: 0 auto;
  padding: 0;
  border: 0;
  border-radius: 20px 20px 0 0;
  overflow: hidden;
  background: white;
  color: var(--color-slate-800);
  box-shadow: 0 -14px 40px -10px rgb(15 23 42 / 24%);
  translate: 0 var(--sheet-drag-offset);
}

@media (prefers-reduced-motion: no-preference) {
  .parts-sheet:not(.is-dragging) {
    transition: translate 270ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .parts-sheet::backdrop {
    transition: opacity 270ms ease;
  }

  .parts-sheet[data-closing],
  .parts-sheet[data-closing]::backdrop {
    transition-duration: 180ms;
  }

  .parts-sheet[data-closing] {
    translate: 0 100%;
    transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
  }

  .parts-sheet[data-closing]::backdrop {
    opacity: 0;
  }

  @starting-style {
    .parts-sheet[open]:not([data-closing]) {
      translate: 0 100%;
    }

    .parts-sheet[open]:not([data-closing])::backdrop {
      opacity: 0;
    }
  }
}

.parts-sheet[open] {
  display: flex;
  flex-direction: column;
}

.parts-sheet:modal {
  overscroll-behavior: contain;
}

.parts-sheet::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: rgb(15 23 42 / 42%);
  backdrop-filter: blur(3px);
}

.sheet-handle {
  display: grid;
  place-items: center;
  flex: none;
  width: 72px;
  height: 24px;
  margin-inline: auto;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

.parts-sheet.is-dragging .sheet-handle {
  cursor: grabbing;
}

.sheet-handle::before {
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background: var(--color-slate-300);
  content: "";
}

.sheet-header {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 4px 16px 12px;
}

.collection-title,
.sheet-heading p {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sheet-heading h1 {
  font-size: 17px;
  font-weight: 800;
}

.sheet-heading p {
  color: var(--color-slate-500);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.sheet-close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-slate-100);
  color: var(--color-slate-500);
  cursor: pointer;
}

.sheet-filter {
  padding: 0 16px 12px;
  border-bottom: 1px solid var(--color-slate-100);
}

.parts-scroll {
  flex: 1;
  min-height: 0;
  padding-inline: 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 8px;
}

.part-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding-block: 8px;
}

.part-row + .part-row {
  border-top: 1px solid var(--color-slate-100);
}

.part-index {
  color: var(--text-sub);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.part-title {
  justify-self: start;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-size: 15px;
  font-weight: 600;
}

.no-parts {
  margin-block: 30px;
  color: var(--color-slate-500);
  font-size: 14px;
  text-align: center;
}

.sheet-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px calc(16px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--color-slate-100);
  color: var(--color-slate-700);
  font-size: 13px;
  font-weight: 600;
}

.sheet-footer strong {
  color: var(--brand-color);
  font-variant-numeric: tabular-nums;
}

.pick-error {
  color: var(--danger-color);
}

.done-button {
  padding-inline: 14px;
  white-space: nowrap;
}
</style>
