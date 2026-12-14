<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import { X } from "@lucide/vue";
import BaseModal from "@/modals/components/BaseModal.vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import { isDarkTheme } from "@/theme";
import {
  playlistCsv,
  snapshotPlaylist,
  type PlaylistSnapshot,
  type PlaylistSource,
} from "./playlistExport";
import { layoutPlaylist } from "./playlistImage";

const open = defineModel<boolean>({ required: true });
const props = defineProps<PlaylistSource>();
const playlist = shallowRef<PlaylistSnapshot>();
const layout = shallowRef<ReturnType<typeof layoutPlaylist>>();
const page = ref(0);
const pageCount = computed(() => layout.value?.pageCount ?? 1);
const dark = ref(false);
const preview = ref<HTMLElement>();
const imageUrl = ref("");
const busy = ref(false);
const failed = ref(false);
const themes = [
  { label: "浅", dark: false },
  { label: "深", dark: true },
];

function clearImage() {
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
  imageUrl.value = "";
}

function preparePreview() {
  if (!playlist.value) return;
  try {
    layout.value = layoutPlaylist(playlist.value);
    failed.value = false;
  } catch {
    layout.value = undefined;
    failed.value = true;
  }
}

watch(open, (visible) => {
  if (visible) {
    playlist.value = snapshotPlaylist(props);
    dark.value = isDarkTheme();
    page.value = 0;
    preparePreview();
  } else {
    busy.value = false;
    clearImage();
    layout.value = undefined;
    playlist.value = undefined;
  }
});
onUnmounted(clearImage);

watch(
  [layout, page, dark],
  async ([poster, index, isDark], [, previous], onCleanup) => {
    if (!poster) return;
    busy.value = true;
    failed.value = false;
    let cancelled = false;
    let pendingUrl = "";
    onCleanup(() => {
      cancelled = true;
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
    });
    try {
      const blob = await poster.render(index, isDark);
      if (cancelled) return;
      // 在旧图仍可见时解码新图，换色保持滚动位置，翻页才回到顶部。
      const image = new Image();
      pendingUrl = URL.createObjectURL(blob);
      image.src = pendingUrl;
      await image.decode();
      if (cancelled) return;
      const oldUrl = imageUrl.value;
      imageUrl.value = pendingUrl;
      pendingUrl = "";
      if (index !== previous && preview.value) preview.value.scrollTop = 0;
      if (oldUrl) URL.revokeObjectURL(oldUrl);
    } catch {
      if (!cancelled) {
        if (pendingUrl) URL.revokeObjectURL(pendingUrl);
        pendingUrl = "";
        clearImage();
        failed.value = true;
      }
    } finally {
      if (!cancelled) busy.value = false;
    }
  },
);

function download(url: string, fileName: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
}

function saveCsv() {
  if (!playlist.value) return;
  const url = URL.createObjectURL(playlistCsv(playlist.value));
  download(url, playlist.value.fileName + ".csv");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveImage() {
  if (!playlist.value || busy.value || !imageUrl.value) return;
  const suffix = pageCount.value > 1 ? `-${page.value + 1}` : "";
  download(imageUrl.value, playlist.value.fileName + suffix + ".png");
}
</script>

<template>
  <BaseModal
    id="playlist-export-dialog"
    :open="open"
    label="导出歌单"
    @close="open = false"
  >
    <header class="flex shrink-0 items-center gap-2 pt-4 pb-3">
      <h2 class="mr-auto text-lg font-extrabold text-(--text-main)">
        导出歌单
      </h2>
      <div
        role="group"
        aria-label="图片配色"
        class="segmented-track bg-(--surface-track)"
      >
        <button
          v-for="theme in themes"
          :key="theme.label"
          type="button"
          class="h-7 w-10 rounded-lg text-sm font-bold text-(--text-secondary) aria-pressed:bg-(--surface-thumb) aria-pressed:text-(--brand-text) aria-pressed:shadow-sm"
          :aria-pressed="dark === theme.dark"
          :disabled="busy"
          @click="dark = theme.dark"
        >
          {{ theme.label }}
        </button>
      </div>
      <button
        type="button"
        class="icon-action-button size-9"
        aria-label="关闭导出歌单"
        @click="open = false"
      >
        <X :size="22" aria-hidden="true" />
      </button>
    </header>

    <section
      ref="preview"
      aria-label="歌单预览"
      :aria-busy="busy"
      tabindex="0"
      :style="{ aspectRatio: layout?.previewRatio ?? '1' }"
      class="relative min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl bg-(--surface-sunken) ring-1 ring-(--border-base)"
    >
      <img
        v-if="imageUrl"
        :src="imageUrl"
        class="absolute inset-x-0 top-0 block w-full"
        :alt="`歌单共 ${playlist?.rows.length} 首，第 ${page + 1} 页`"
      />
      <div
        v-else
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-(--text-secondary)"
      >
        <template v-if="failed">
          <p role="alert">图片生成失败</p>
          <ComfirmButton type="secondary" class="px-4" @click="preparePreview"
            >重试</ComfirmButton
          >
        </template>
        <span v-else>正在生成图片…</span>
      </div>
    </section>

    <nav
      v-if="pageCount > 1"
      aria-label="歌单翻页"
      class="mt-2 flex shrink-0 items-center justify-between text-sm font-bold text-(--text-secondary)"
    >
      <button
        type="button"
        class="p-2 disabled:opacity-40"
        :disabled="busy || !page"
        @click="page--"
      >
        上一页
      </button>
      <span aria-live="polite" class="tabular-nums"
        >第 {{ page + 1 }} / {{ pageCount }} 页</span
      >
      <button
        type="button"
        class="p-2 disabled:opacity-40"
        :disabled="busy || page >= pageCount - 1"
        @click="page++"
      >
        下一页
      </button>
    </nav>
    <footer class="flex shrink-0 gap-3 pt-3 pb-5 text-sm">
      <ComfirmButton type="secondary" class="flex-1" @click="saveCsv"
        >导出 CSV</ComfirmButton
      >
      <ComfirmButton
        class="flex-[1.4]"
        :disabled="!imageUrl || busy"
        @click="saveImage"
      >
        {{
          pageCount > 1 ? `保存当前页 (${page + 1}/${pageCount})` : "保存图片"
        }}
      </ComfirmButton>
    </footer>
  </BaseModal>
</template>

<style scoped>
:global(#playlist-export-dialog:modal),
:global(#playlist-export-dialog::backdrop) {
  overflow: hidden;
  overscroll-behavior: contain;
}

:global(#playlist-export-dialog .modal-container) {
  display: flex;
  flex-direction: column;
  max-height: min(88dvh, 39rem);
  max-width: 27rem;
  padding: 0 1rem;
}
</style>
