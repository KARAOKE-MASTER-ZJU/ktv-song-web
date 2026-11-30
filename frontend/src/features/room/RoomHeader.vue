<script setup lang="ts">
import {
  Bookmark,
  CircleQuestionMark,
  Copy,
  CopyCheck,
  Settings,
} from "@lucide/vue";
import { computed, ref } from "vue";
import type { RoomId } from "@/features/room/roomApi";
import type { RoomSyncStatus } from "@/types";

const props = defineProps<{
  roomId: RoomId;
  roomUuid: string;
  syncStatus: RoomSyncStatus;
}>();

const hostMode = defineModel<boolean>("hostMode", { required: true });
const emit = defineEmits<{
  "go-home": [];
  "open-favorites": [];
  "open-settings": [];
}>();

const syncLabels: Record<
  RoomSyncStatus,
  { label: string; color: string; dot: string }
> = {
  // 连接层
  WS_CONNECTING: {
    label: "WS 连接中",
    color: "text-yellow-500",
    dot: "bg-yellow-500 animate-pulse",
  },
  WS_ONLINE: { label: "WS 在线", color: "text-green-500", dot: "bg-green-500" },
  POLLING_IDLE: {
    label: "HTTP 待机",
    color: "text-blue-500",
    dot: "bg-blue-400",
  },
  OFFLINE: { label: "已断开", color: "text-red-500", dot: "bg-red-500" },
  // 动作层
  FETCHING: {
    label: "同步中...",
    color: "text-indigo-500",
    dot: "bg-indigo-500 animate-spin",
  },
  SUCCESS: {
    label: "拉取成功",
    color: "text-emerald-500",
    dot: "bg-emerald-500",
  },
  FAILED: { label: "同步失败", color: "text-rose-600", dot: "bg-rose-600" },
};
const syncDisplay = computed(() => syncLabels[props.syncStatus]);

const copyLinkStatus = ref("");
const helpUrl =
  "https://jcntv1iqoo5s.feishu.cn/wiki/Ytt1wNh88i6E9jkEndhcxNmYnBd";

const copyRoomLink = async () => {
  const roomUrl = window.location.href;

  try {
    await navigator.clipboard.writeText(roomUrl);
    copyLinkStatus.value = "已复制，可分享给别人点歌";
  } catch {
    const textArea = document.createElement("textarea");
    textArea.value = roomUrl;
    textArea.setAttribute("readonly", "");
    textArea.style.position = "absolute";
    textArea.style.left = "-9999px";
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand("copy");
    document.body.removeChild(textArea);
    copyLinkStatus.value = "已复制，可分享给别人点歌";
  }

  setTimeout(() => {
    if (copyLinkStatus.value === "已复制，可分享给别人点歌") {
      copyLinkStatus.value = "";
    }
  }, 1500);
};

const openHelp = () => {
  window.open(helpUrl, "_blank", "noopener,noreferrer");
};
</script>

<template>
  <header class="mb-6">
    <div class="flex justify-between items-start">
      <h1 @click="emit('go-home')" class="brand-title cursor-pointer">
        karalive
      </h1>
      <div class="flex gap-2">
        <button
          @click="hostMode = !hostMode"
          :class="['btn-host', hostMode ? 'active' : 'inactive']"
        >
          <span
            :class="[
              'dot-status',
              hostMode ? 'bg-green-400 animate-pulse' : 'bg-slate-300',
            ]"
          ></span>
          主机模式 {{ hostMode ? "ON" : "OFF" }}
        </button>
        <button
          type="button"
          aria-label="我的收藏"
          @click="emit('open-favorites')"
          class="btn-icon"
        >
          <Bookmark :size="20" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="btn-icon"
          aria-label="帮助"
          title="帮助"
          @click="openHelp"
        >
          <CircleQuestionMark :size="20" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="设置"
          @click="emit('open-settings')"
          class="p-2 bg-white rounded-xl shadow-sm border border-slate-200 text-slate-500 hover:text-indigo-600 transition"
        >
          <Settings :size="20" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div class="mt-2">
      <div class="flex items-center gap-2">
        <p class="text-sub min-w-0 break-all">房间ID: {{ roomId }}</p>
        <button
          type="button"
          class="cursor-pointer shrink-0"
          :class="['copy-link-btn', { copied: copyLinkStatus }]"
          :aria-label="copyLinkStatus || '复制房间链接'"
          :title="copyLinkStatus || '复制房间链接'"
          @click.stop="copyRoomLink"
        >
          <Copy v-if="!copyLinkStatus" :size="14" aria-hidden="true" />
          <CopyCheck v-else :size="14" aria-hidden="true" />
          <span>{{ copyLinkStatus ? "已复制" : "分享" }}</span>
        </button>
        <div
          class="ml-auto shrink-0 px-2 py-0.5 rounded-xl border flex items-center gap-1.5 transition-all shadow-sm bg-slate-50 border-slate-200"
        >
          <span class="relative flex h-1.5 w-1.5">
            <span
              v-if="syncDisplay.dot.includes('animate')"
              :class="[
                'absolute inline-flex h-full w-full rounded-full opacity-75',
                syncDisplay.dot,
              ]"
            ></span>
            <span
              :class="[
                'relative inline-flex rounded-full h-1.5 w-1.5',
                syncDisplay.dot,
              ]"
            ></span>
          </span>
          <span :class="['sync-label', syncDisplay.color]">
            {{ syncDisplay.label }}
          </span>
        </div>
      </div>
      <p v-if="roomUuid" class="text-[10px] text-slate-400 break-all mt-1">
        UUID: {{ roomUuid }}
      </p>
      <p class="copy-link-hint">
        {{ copyLinkStatus || "复制后可发到聊天软件，邀请别人来点歌" }}
      </p>
    </div>
  </header>
</template>

<style scoped>
@reference "tailwindcss";

.brand-title {
  @apply text-3xl font-black transition-colors sm:text-3xl;
  color: var(--brand-color);
}

.text-sub {
  color: var(--text-sub);
}

.copy-link-btn {
  @apply inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-black shadow-sm transition-all;
  background-color: var(--brand-color-lighter);
  color: var(--text-sub);
  border-color: var(--brand-color-light);
}

.copy-link-btn:hover {
  color: var(--brand-color);
  transform: translateY(-1px);
  box-shadow: 0 8px 18px -12px rgba(var(--brand-color-rgb), 0.7);
}

.copy-link-btn.copied {
  background-color: var(--brand-color);
  border-color: var(--brand-color);
  color: white;
}

.copy-link-hint {
  @apply mt-1 text-[10px] transition-colors;
  color: var(--text-sub);
}

.btn-host {
  @apply px-3 py-2 rounded-xl border transition text-[10px] font-black flex items-center gap-1.5;
}
.btn-host.active {
  @apply text-white shadow-md;
  background-color: var(--brand-color);
  border-color: var(--brand-color);
}
.btn-host.inactive {
  @apply bg-white border-slate-200 text-slate-400;
}

.btn-icon {
  @apply p-2 bg-white rounded-xl shadow-sm border border-slate-200 text-slate-500 transition;
}
.btn-icon:hover {
  color: var(--brand-color);
}

.dot-status {
  @apply w-1.5 h-1.5 rounded-full;
}

.sync-label {
  @apply text-[9px] font-black uppercase tracking-tighter;
}
</style>
