<script setup lang="ts">
import {
  Bookmark,
  CircleQuestionMark,
  Copy,
  CopyCheck,
  Download,
  Settings,
} from "@lucide/vue";
import { computed, ref } from "vue";
import type { RoomId } from "@/features/room/roomApi";
import type { RoomSyncStatus } from "@/types";

const props = defineProps<{
  roomId: RoomId;
  roomUuid: string;
  syncStatus: RoomSyncStatus;
  canExport: boolean;
}>();

const emit = defineEmits<{
  "go-home": [];
  "open-favorites": [];
  "open-export": [];
  "open-settings": [];
}>();

const syncLabels: Record<
  RoomSyncStatus,
  { label: string; color: string; dot: string }
> = {
  // 连接层
  WS_CONNECTING: {
    label: "WS 连接中",
    color: "text-yellow-500 dark:text-yellow-400",
    dot: "bg-yellow-500 dark:bg-yellow-400 animate-pulse",
  },
  WS_ONLINE: {
    label: "WS 在线",
    color: "text-green-500 dark:text-green-400",
    dot: "bg-green-500 dark:bg-green-400",
  },
  POLLING_IDLE: {
    label: "HTTP 待机",
    color: "text-blue-500 dark:text-blue-400",
    dot: "bg-blue-400",
  },
  OFFLINE: {
    label: "已断开",
    color: "text-red-500 dark:text-red-400",
    dot: "bg-red-500 dark:bg-red-400",
  },
  // 动作层
  FETCHING: {
    label: "同步中...",
    color: "text-indigo-500 dark:text-indigo-400",
    dot: "bg-indigo-500 dark:bg-indigo-400 animate-spin",
  },
  SUCCESS: {
    label: "拉取成功",
    color: "text-emerald-500 dark:text-emerald-400",
    dot: "bg-emerald-500 dark:bg-emerald-400",
  },
  FAILED: {
    label: "同步失败",
    color: "text-rose-600 dark:text-rose-400",
    dot: "bg-rose-600 dark:bg-rose-400",
  },
};
const syncDisplay = computed(() => syncLabels[props.syncStatus]);

const linkCopied = ref(false);
let copyResetTimer: ReturnType<typeof setTimeout> | undefined;
const helpUrl =
  "https://jcntv1iqoo5s.feishu.cn/wiki/Ytt1wNh88i6E9jkEndhcxNmYnBd";

const copyRoomLink = async () => {
  const roomUrl = window.location.href;

  try {
    await navigator.clipboard.writeText(roomUrl);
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
  }

  linkCopied.value = true;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    linkCopied.value = false;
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
      <div class="flex items-center gap-1 min-[360px]:gap-2">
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
          aria-label="导出歌单"
          title="导出歌单"
          aria-haspopup="dialog"
          :disabled="!canExport"
          @click="emit('open-export')"
        >
          <Download :size="20" aria-hidden="true" />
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
          class="btn-icon"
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
          :class="['copy-link-btn', { copied: linkCopied }]"
          :aria-label="linkCopied ? '已复制房间链接' : '复制房间链接'"
          :title="linkCopied ? '已复制房间链接' : '复制房间链接'"
          @click.stop="copyRoomLink"
        >
          <Copy v-if="!linkCopied" :size="14" aria-hidden="true" />
          <CopyCheck v-else :size="14" aria-hidden="true" />
          <span>{{ linkCopied ? "已复制" : "分享" }}</span>
        </button>
        <div
          class="ml-auto shrink-0 px-2 py-0.5 rounded-xl border flex items-center gap-1.5 transition-all shadow-sm bg-(--surface-card-subtle) border-(--border-base)"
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
      <p v-if="roomUuid" class="text-[10px] text-(--text-sub) break-all mt-1">
        UUID: {{ roomUuid }}
      </p>
    </div>
  </header>
</template>

<style scoped>
@reference "tailwindcss";

.brand-title {
  @apply text-2xl font-black transition-colors min-[360px]:text-3xl;
  color: var(--brand-text);
}

.text-sub {
  color: var(--text-sub);
}

.copy-link-btn {
  @apply inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-black shadow-sm transition-all;
  background-color: var(--brand-surface);
  color: var(--text-sub);
  border-color: var(--brand-border);
}

.copy-link-btn:hover {
  color: var(--brand-text);
  transform: translateY(-1px);
  box-shadow: 0 8px 18px -12px rgba(var(--brand-color-rgb), 0.7);
}

.copy-link-btn.copied {
  background-color: var(--brand-solid);
  border-color: var(--brand-solid);
  color: var(--text-on-brand);
}

.btn-icon {
  @apply p-2 bg-(--surface-card) rounded-xl shadow-sm border border-(--border-base) text-(--text-secondary) transition;
}
.btn-icon:disabled {
  @apply cursor-not-allowed opacity-40;
}
.btn-icon:hover:not(:disabled) {
  color: var(--brand-text);
}

.sync-label {
  @apply text-[9px] font-black uppercase tracking-tighter;
}
</style>
