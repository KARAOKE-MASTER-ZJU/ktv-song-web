<script setup lang="ts">
import HistoryPageLayout from "@/pages/history/HistoryPageLayout.vue";
import { computed, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { RoomExistsResponse } from "@/types";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import PlaylistExportModal from "@/features/playlist-export/PlaylistExportModal.vue";
import {
  fetchArchive,
  formatDate,
  isUuid,
  type RoomArchive,
} from "@/features/room/roomHistory";

const route = useRoute();
const router = useRouter();
const archive = ref<RoomArchive | null>(null);
const loading = ref(false);
const joining = ref(false);
const showExport = ref(false);
const error = ref("");
let requestId = 0;
const initialLoading = computed(() => loading.value && !archive.value);
const sections = computed(() =>
  archive.value
    ? [
        {
          title: "正在唱",
          songs: archive.value.songLists.singing
            ? [archive.value.songLists.singing]
            : [],
        },
        { title: "待唱歌曲", songs: archive.value.songLists.queued || [] },
        { title: "已唱歌曲", songs: archive.value.songLists.sung || [] },
      ]
    : [],
);

async function load() {
  const id = ++requestId;
  const uuid = route.params.uuid;
  loading.value = true;
  error.value = "";
  try {
    if (!isUuid(uuid)) throw new Error("无效的房间 UUID");
    const data = await fetchArchive(uuid.toLowerCase());
    if (id === requestId) archive.value = data;
  } catch (err) {
    if (id === requestId)
      error.value =
        (err instanceof Error && err.message) || "无法读取存档，请稍后重试";
  } finally {
    if (id === requestId) loading.value = false;
  }
}
watch(
  () => route.params.uuid,
  () => {
    // 只有切换房间才清空旧数据；刷新保留已有节点和页面高度。
    showExport.value = false;
    archive.value = null;
    load();
  },
  { immediate: true },
);
onUnmounted(() => {
  requestId++;
});

async function join() {
  if (joining.value || !archive.value) return;
  joining.value = true;
  error.value = "";
  try {
    const { roomId, uuid } = archive.value;
    const res = await fetch(
      `/api/roomExists?roomId=${encodeURIComponent(roomId)}&uuid=${encodeURIComponent(uuid)}`,
    );
    const data: RoomExistsResponse = await res.json();
    if (!res.ok) throw new Error(data.msg || "服务暂不可用，请稍后重试");
    if (!data.exists) {
      archive.value.active = false;
      throw new Error("该房间已关闭，仍可查看历史歌单");
    }
    router.push({ name: "Room", query: { roomId } });
  } catch (err) {
    error.value =
      err instanceof Error ? err.message : "服务暂不可用，请稍后重试";
  } finally {
    joining.value = false;
  }
}
</script>

<template>
  <HistoryPageLayout
    wide
    :busy="loading"
    back-to="/history"
    back-label="历史房间记录"
  >
    <div class="flex flex-wrap justify-between items-center gap-3 mt-5">
      <h1
        class="text-2xl sm:text-3xl font-black text-(--text-heading) break-all"
      >
        <template v-if="archive">房间 {{ archive.roomId }}</template>
        <template v-else-if="initialLoading">
          <span class="sr-only">正在读取房间</span>
          <span
            aria-hidden="true"
            class="archive-skeleton block h-8 sm:h-9 w-40 rounded-sm"
          ></span>
        </template>
        <template v-else>历史房间</template>
      </h1>
      <span
        class="text-xs font-bold text-(--brand-text) bg-(--brand-color)/10 px-3 py-1.5 rounded-full"
        >只读存档</span
      >
    </div>
    <p class="text-[11px] text-(--text-sub) break-all mt-2">
      UUID: {{ route.params.uuid }}
    </p>
    <div class="h-1 w-14 bg-(--brand-color) rounded-full mt-4"></div>
    <p role="status" class="sr-only">
      {{
        loading
          ? archive
            ? "正在刷新房间，当前显示上次读取的歌单"
            : "正在读取房间"
          : ""
      }}
    </p>
    <p v-if="error" role="alert" class="mt-5 text-sm text-(--danger-text)">
      {{ error }}
    </p>
    <div class="flex flex-wrap items-center gap-3 mt-5">
      <ComfirmButton
        class="px-4"
        v-if="archive?.active"
        type="primary"
        :disabled="joining || loading"
        @click="join"
        >{{ joining ? "正在进入…" : "进入活跃房间" }}</ComfirmButton
      >
      <ComfirmButton
        class="px-4"
        :type="archive?.active === false ? 'primary' : 'secondary'"
        aria-haspopup="dialog"
        :disabled="
          loading ||
          joining ||
          !(archive?.songLists.sung?.length || archive?.songLists.singing)
        "
        @click="showExport = true"
        >导出歌单</ComfirmButton
      >
      <ComfirmButton
        class="px-4"
        type="secondary"
        :aria-label="loading ? '正在刷新' : '刷新'"
        :disabled="loading || joining"
        @click="load"
      >
        <span class="relative inline-block">
          <span :class="{ invisible: loading }">刷新</span>
          <span
            v-show="loading"
            aria-hidden="true"
            class="archive-skeleton absolute inset-0 rounded-sm"
          ></span>
        </span>
      </ComfirmButton>
      <span v-if="archive" class="text-sm text-(--text-secondary)">{{
        archive.active === null
          ? "暂时无法确认房间状态，请稍后刷新"
          : archive.active
            ? "房间仍在活跃中"
            : "房间已关闭"
      }}</span>
    </div>
    <div v-if="initialLoading" aria-hidden="true">
      <div class="mt-4 space-y-2">
        <div class="archive-skeleton h-3 w-48 max-w-full rounded-sm"></div>
        <div class="archive-skeleton h-3 w-48 max-w-full rounded-sm"></div>
      </div>
      <div v-for="section in 3" :key="section" class="mt-8">
        <div class="archive-skeleton h-7 w-28 rounded-sm"></div>
        <div
          class="mt-3 p-4 rounded-xl border-2 border-(--border-subtle) space-y-3"
        >
          <div class="archive-skeleton h-5 w-3/4 rounded-sm"></div>
          <div class="archive-skeleton h-3 w-1/3 rounded-sm"></div>
          <div class="archive-skeleton h-3 w-2/3 rounded-sm"></div>
        </div>
      </div>
    </div>
    <template v-if="archive">
      <PlaylistExportModal
        v-model="showExport"
        :sung="archive.songLists.sung"
        :singing="archive.songLists.singing"
        :created-at="archive.createdAt ?? archive.songLists.createdAt"
        :updated-at="archive.updatedAt ?? archive.songLists.updatedAt"
      />
      <div class="mt-4 text-xs text-(--text-sub) space-y-1">
        <p>创建时间：{{ formatDate(archive.createdAt) }}</p>
        <p>最后更新：{{ formatDate(archive.updatedAt) }}</p>
      </div>
      <section v-for="section in sections" :key="section.title" class="mt-8">
        <h2 class="text-lg font-black text-(--text-main)">
          {{ section.title }}
          <span class="text-sm text-(--text-sub)">{{
            section.songs.length
          }}</span>
        </h2>
        <p v-if="!section.songs.length" class="text-sm text-(--text-sub) py-5">
          暂无歌曲
        </p>
        <ol v-else class="mt-3 space-y-3">
          <li
            v-for="(song, index) in section.songs"
            :key="song.id"
            class="flex gap-3 p-4 bg-(--surface-card) rounded-xl border-2 border-(--border-subtle)"
          >
            <span class="text-sm text-(--text-sub) font-bold shrink-0">{{
              index + 1
            }}</span>
            <div class="min-w-0">
              <p class="font-bold text-(--text-main) break-words">
                {{ song.title }}
              </p>
              <p
                v-if="song.addedBy"
                class="text-xs text-(--text-sub) mt-1 break-words"
              >
                点歌人：{{ song.addedBy }}
              </p>
              <p v-if="song.addedAt" class="text-xs text-(--text-sub) mt-1">
                点歌时间：{{ formatDate(song.addedAt) }}
              </p>
              <p
                class="text-[11px] text-(--text-sub) break-all mt-2 select-all"
              >
                {{ song.url }}
              </p>
            </div>
          </li>
        </ol>
      </section>
    </template>
  </HistoryPageLayout>
</template>

<style scoped>
.archive-skeleton {
  background: var(--surface-placeholder);
  animation: skeleton-pulse 1.5s ease-in-out infinite;
}
@keyframes skeleton-pulse {
  50% {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .archive-skeleton {
    animation: none;
  }
}
</style>
