<script setup lang="ts">
import { computed, ref } from 'vue';
import type { RoomId } from '@/features/room/roomApi';
import type { RoomSyncStatus } from '@/types';

const props = defineProps<{
    roomId: RoomId;
    roomUuid: string;
    syncStatus: RoomSyncStatus;
}>();

const hostMode = defineModel<boolean>('hostMode', { required: true });
const emit = defineEmits<{
    'go-home': [];
    'open-favorites': [];
    'open-settings': [];
}>();

const syncLabels: Record<RoomSyncStatus, { label: string; color: string; dot: string }> = {
    // 连接层
    WS_CONNECTING: { label: 'WS 连接中', color: 'text-yellow-500', dot: 'bg-yellow-500 animate-pulse' },
    WS_ONLINE: { label: 'WS 在线', color: 'text-green-500', dot: 'bg-green-500' },
    POLLING_IDLE: { label: 'HTTP 待机', color: 'text-blue-500', dot: 'bg-blue-400' },
    OFFLINE: { label: '已断开', color: 'text-red-500', dot: 'bg-red-500' },
    // 动作层
    FETCHING: { label: '同步中...', color: 'text-indigo-500', dot: 'bg-indigo-500 animate-spin' },
    SUCCESS: { label: '拉取成功', color: 'text-emerald-500', dot: 'bg-emerald-500' },
    FAILED: { label: '同步失败', color: 'text-rose-600', dot: 'bg-rose-600' }
};
const syncDisplay = computed(() => syncLabels[props.syncStatus]);

const copyLinkStatus = ref('');
const helpUrl = 'https://jcntv1iqoo5s.feishu.cn/wiki/Ytt1wNh88i6E9jkEndhcxNmYnBd';

const copyRoomLink = async () => {
    const roomUrl = window.location.href;

    try {
        await navigator.clipboard.writeText(roomUrl);
        copyLinkStatus.value = '已复制，可分享给别人点歌';
    } catch {
        const textArea = document.createElement('textarea');
        textArea.value = roomUrl;
        textArea.setAttribute('readonly', '');
        textArea.style.position = 'absolute';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        copyLinkStatus.value = '已复制，可分享给别人点歌';
    }

    setTimeout(() => {
        if (copyLinkStatus.value === '已复制，可分享给别人点歌') {
            copyLinkStatus.value = '';
        }
    }, 1500);
};

const openHelp = () => {
    window.open(helpUrl, '_blank', 'noopener,noreferrer');
};
</script>

<template>
    <header class="mb-6">
        <div class="flex justify-between items-start">
            <h1 @click="emit('go-home')" class="brand-title cursor-pointer">karalive</h1>
            <div class="flex gap-2">
                <button @click="hostMode = !hostMode"
                        :class="['btn-host', hostMode ? 'active' : 'inactive']">
                    <span :class="['dot-status', hostMode ? 'bg-green-400 animate-pulse' : 'bg-slate-300']"></span>
                    主机模式 {{ hostMode ? 'ON' : 'OFF' }}
                </button>
                <button @click="emit('open-favorites')" class="btn-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"></path>
                    </svg>
                </button>
                <button type="button" class="btn-icon" aria-label="帮助" title="帮助" @click="openHelp">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10"></circle>
                        <path d="M12 16v-1"></path>
                        <path d="M12 13c0-2 3-2.2 3-5a3 3 0 1 0-6 0"></path>
                    </svg>
                </button>
                <button @click="emit('open-settings')"
                        class="p-2 bg-white rounded-xl shadow-sm border border-slate-200 text-slate-500 hover:text-indigo-600 transition">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                         stroke-linecap="round">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                    </svg>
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
                    <svg
                        v-if="!copyLinkStatus"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                    >
                        <rect x="9" y="9" width="13" height="13" rx="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <svg
                        v-else
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.4"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>{{ copyLinkStatus ? '已复制' : '分享' }}</span>
                </button>
                <div class="ml-auto shrink-0 px-2 py-0.5 rounded-xl border flex items-center gap-1.5 transition-all shadow-sm bg-slate-50 border-slate-200">
                    <span class="relative flex h-1.5 w-1.5">
                        <span v-if="syncDisplay.dot.includes('animate')"
                              :class="['absolute inline-flex h-full w-full rounded-full opacity-75', syncDisplay.dot]"></span>
                        <span :class="['relative inline-flex rounded-full h-1.5 w-1.5', syncDisplay.dot]"></span>
                    </span>
                    <span :class="['sync-label', syncDisplay.color]">
                        {{ syncDisplay.label }}
                    </span>
                </div>
            </div>
            <p v-if="roomUuid" class="text-[10px] text-slate-400 break-all mt-1">UUID: {{ roomUuid }}</p>
            <p class="copy-link-hint">{{ copyLinkStatus || '复制后可发到聊天软件，邀请别人来点歌' }}</p>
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
