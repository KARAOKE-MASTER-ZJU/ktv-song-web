<script setup lang="ts">
import HistoryPageLayout from "@/pages/history/HistoryPageLayout.vue";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import { onMounted, onUnmounted, ref } from "vue";
import {
  formatDate,
  readRoomHistory,
  type RoomHistoryEntry,
} from "@/features/room/roomHistory";

const rooms = ref<RoomHistoryEntry[]>([]);
const message = ref("");
function reload() {
  try {
    rooms.value = readRoomHistory();
    message.value = "";
  } catch {
    message.value = "无法读取历史房间，请检查浏览器本地存储。";
  }
}
onMounted(() => {
  reload();
  window.addEventListener("storage", reload);
});
onUnmounted(() => window.removeEventListener("storage", reload));
</script>

<template>
  <HistoryPageLayout>
    <RouterLink to="/" class="page-link">← 返回主页</RouterLink>
    <h1 class="text-2xl sm:text-3xl font-black text-slate-800 mt-5">
      历史房间记录
    </h1>
    <div class="h-1 w-14 bg-(--brand-color) rounded-full mt-3"></div>

    <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm font-bold text-slate-500">
        已记录 {{ rooms.length }} 个房间
      </p>
      <RouterLink v-slot="{ href, navigate }" to="/history/transfer" custom>
        <ComfirmButton
          as="a"
          type="secondary"
          :href="href"
          class="inline-flex px-3 text-sm"
          @click="navigate"
        >
          导入 / 导出
        </ComfirmButton>
      </RouterLink>
    </div>
    <p
      v-if="message"
      role="status"
      class="mt-4 text-sm text-slate-600 break-words"
    >
      {{ message }}
    </p>
    <p
      v-else-if="!rooms.length"
      class="py-12 text-center text-sm text-slate-400"
    >
      暂无历史房间
    </p>
    <ul v-else class="mt-4 space-y-3">
      <li v-for="room in rooms" :key="room.uuid">
        <RouterLink
          :to="{ name: 'RoomArchive', params: { uuid: room.uuid } }"
          class="group flex items-center gap-3 p-4 rounded-xl border-2 border-slate-100 bg-white hover:border-(--brand-color)/20 transition-colors"
        >
          <div class="min-w-0 flex-1">
            <p
              class="font-bold text-slate-700 group-hover:text-(--brand-color) break-all"
            >
              房间 {{ room.roomId || "未知" }}
            </p>
            <p class="text-[11px] text-slate-400 break-all mt-1">
              {{ room.uuid }}
            </p>
            <p class="text-xs text-slate-400 mt-2">
              记录于 {{ formatDate(room.savedAt) }}
            </p>
          </div>
          <span
            aria-hidden="true"
            class="shrink-0 text-slate-400 group-hover:text-(--brand-color)"
            >→</span
          >
        </RouterLink>
      </li>
    </ul>
  </HistoryPageLayout>
</template>
