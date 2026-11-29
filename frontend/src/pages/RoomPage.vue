<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import ShuffleConfirmModal from "../modals/ShuffleConfirmModal.vue";
import SettingsModal from "../modals/SettingsModal.vue";
import JumpConfirmModal from "../modals/JumpConfirmModal.vue";
import DeleteConfirmModal from "../modals/DeleteConfirmModal.vue";
import EditSongModal from "../modals/EditSongModal.vue";
import AddSongModal from "../modals/AddSongModal.vue";
import BilibiliSearchModal from "../modals/BilibiliSearchModal.vue";
import NicknameModal from "../modals/NicknameModal.vue";
import BottomNav from "../modals/BottomNav.vue";
import FloatingSongActions from "../modals/FloatingSongActions.vue";
import QueueList from "../modals/QueueList.vue";
import HistoryList from "../modals/HistoryList.vue";
import ComfirmButton from "../modals/components/ComfirmButton.vue";
import Toast from "../components/Toast.vue";
import LibraryBigIcon from '../components/icons/LibraryBigIcon.vue';
import RemoteControlPage from '../components/RemoteControlPage.vue';
import { rememberRoom } from '../roomHistory';
import { useRemoteApps } from '../composables/useRemoteApps';
import { useBilibiliSearch } from '../features/bilibili/useBilibiliSearch';
import FavoritesModal from '../features/favorites/FavoritesModal.vue';
import { useFavorites } from '../features/favorites/useFavorites';
import { executeJump, handleAutoRecognize, parseBilibiliShortLink } from '../features/bilibili/bilibiliLinks';
import { requestRoomCreation, requestRoomExists } from '../features/room/roomApi';
import { useRoomPlaylist } from '../features/room/useRoomPlaylist';
import { useRoomConnection, type RoomNotice } from '../features/room/useRoomConnection';

import type { CreateRoomResponse, RoomExistsResponse, RoomPage, RoomSettings, ToastType } from '../types';
import type { FavoriteSong, QueueDragChange, QueueItem, Song, SongDraft, SongPatch } from '../types/song';
import type { RemoteCommand } from '../types/remote';

type EditableSong = Song | FavoriteSong;

// 扩展详细状态定义
const SyncStatus = Object.freeze({
    // 连接层
    WS_CONNECTING: { label: 'WS 连接中', color: 'text-yellow-500', dot: 'bg-yellow-500 animate-pulse' },
    WS_ONLINE: { label: 'WS 在线', color: 'text-green-500', dot: 'bg-green-500' },
    POLLING_IDLE: { label: 'HTTP 待机', color: 'text-blue-500', dot: 'bg-blue-400' },
    OFFLINE: { label: '已断开', color: 'text-red-500', dot: 'bg-red-500' },
    // 动作层
    FETCHING: { label: '同步中...', color: 'text-indigo-500', dot: 'bg-indigo-500 animate-spin' },
    SUCCESS: { label: '拉取成功', color: 'text-emerald-500', dot: 'bg-emerald-500' },
    FAILED: { label: '同步失败', color: 'text-rose-600', dot: 'bg-rose-600' }
});

const route = useRoute();
const roomIdFromUrl = route.query.roomId;
const roomId = ref(roomIdFromUrl);
const roomUuid = ref('');
const copyLinkStatus = ref('');
const helpUrl = 'https://jcntv1iqoo5s.feishu.cn/wiki/Ytt1wNh88i6E9jkEndhcxNmYnBd';

watch(() => route.query.roomId, (newRoomId) => {
    roomId.value = newRoomId;
}, { immediate: true });

watch(roomId, (newRoomId) => {
    document.title = newRoomId ? `karalive 房间 ${newRoomId}` : 'karalive';
}, { immediate: true });

// 尝试读取统一存放的配置
const localData: Partial<RoomSettings> = JSON.parse(localStorage.getItem('ktv_config') || '{}');

// 初始化对象（如果统一配置里没有，就去拿以前分开存的旧 Key）
const cfg = ref<RoomSettings>({
    nickname: localData.nickname ?? (localStorage.getItem('ktv_nickname') || ''),
    jumpMode: localData.jumpMode ?? ((localStorage.getItem('ktv_jump_mode') as RoomSettings['jumpMode'] | null) || 'web'),
    autoJump: localData.autoJump ?? (localStorage.getItem('ktv_auto_jump') === 'true'),
    hostMode: localData.hostMode ?? (localStorage.getItem('ktv_host_mode') === 'true'),
    wsMode: localData.wsMode ?? (localStorage.getItem('ktv_ws_mode') !== 'false'),
    bilibiliInstrumentalWarning: localData.bilibiliInstrumentalWarning ?? true
});

// 控制页面元素的变量
const activeTab = ref(localStorage.getItem('ktv_active_tab') || 'queue');
const activePage = ref<RoomPage>('control');
const isDragging = ref(false);
const deletingSong = ref<QueueItem | null>(null);
const editingSong = ref<EditableSong | null>(null);
const isEditingCurrentSong = ref(false);
const savingEdit = ref(false);
const isAddingToFavorites = ref(false);
const showFavoritesModal = ref(false);
const showNicknameModal = ref(false);
const showShuffleConfirm = ref(false);
const showSettings = ref(false);
const showAddModal = ref(false);
const showBiliSearchModal = ref(false);
const roomNotFound = ref(false);
const createRoomLoading = ref(false);
const createRoomError = ref('');
const serviceError = ref('');
const { apps: remoteApps, error: remoteAppsError, refresh: refreshRemoteApps } = useRemoteApps(
    roomId,
    computed(() => activePage.value === 'remote' && !roomNotFound.value),
    computed(() => !cfg.value.wsMode)
);
// 遥控页当前选中的执行端，由 RemoteControlPage 通过 v-model:app-id 维护。
const remoteAppId = ref('');
const remotePlayback = computed(() =>
    remoteApps.value.find(app => app.id === remoteAppId.value)?.playback ?? {}
);
// 状态推送直接合并进列表，不再回拉；更旧的快照按 seq 丢弃。
const applyRemoteState = ({ appId, playback }: Extract<RoomNotice, { type: 'remote:state' }>) => {
    if (!appId || !playback) return;
    const app = remoteApps.value.find(item => item.appId === appId);
    if (!app) {
        // 快照可能比列表新（例如刚上线），补拉一次。
        refreshRemoteApps();
        return;
    }
    const current = app.playback;
    if (current && typeof current.seq === 'number' && playback.seq <= current.seq) return;
    app.playback = playback;
};
const currentSync = ref(SyncStatus.WS_CONNECTING);

// 临时变量
const editForm = ref<SongDraft>({ title: '', url: '' });
const tempNickname = ref<string | null>('');
// const fileInput = ref(null);
const form = ref<SongDraft>({ title: '', url: '' })
const pendingJumpUrl = ref<string | null>(null); // 存储待跳转的 URL
const jumpSongTitle = ref('');    // 存储待跳转的歌曲标题
const autoInput = ref('');
const isRefreshing = ref(false);

const {
    favorites,
    searchQuery: favSearchQuery,
    filteredFavorites,
    isFavorited,
    toggleFavorite,
    addFromDraft: addFavoriteFromDraft,
    exportFavorites,
    importFavorites,
} = useFavorites(parseBilibiliShortLink);

const {
    keyword: biliSearchKeyword,
    loading: biliSearchLoading,
    results: biliSearchResults,
    expandedBvid,
    reset: resetBilibiliSearch,
    search: searchBilibiliSongs,
    selectResult: addBilibiliSearchResult,
    selectPart: addBilibiliPart,
    toggleParts: toggleBilibiliParts,
    preview: previewBilibiliSearchResult,
} = useBilibiliSearch({
    enqueue: draft => enqueueSong(draft),
    instrumentalWarningEnabled: () => cfg.value.bilibiliInstrumentalWarning !== false,
    openPreview: url => executeJump(url, cfg.value.jumpMode),
    onResults: () => { showBiliSearchModal.value = true; },
});

// 辅助函数：显示瞬时状态并恢复
const showTransientStatus = (status: typeof currentSync.value, delay = 1000) => {
    currentSync.value = status;
    setTimeout(() => {
        // 根据当前模式恢复基础状态
        if (cfg.value.wsMode) {
            currentSync.value = connection.isSocketOpen()
                ? SyncStatus.WS_ONLINE
                : SyncStatus.WS_CONNECTING;
        } else {
            currentSync.value = SyncStatus.POLLING_IDLE;
        }
    }, delay);
};

// 全局操作提示
const toastMsg = ref('');
const toastType = ref<ToastType>('error');
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const showToast = (msg: string, type: ToastType = 'error') => {
    toastMsg.value = msg;
    toastType.value = type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastMsg.value = ''; }, 2500);
};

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

const backHome = () => {
    window.location.href = './';
};

const openHelp = () => {
    window.open(helpUrl, '_blank', 'noopener,noreferrer');
};

watch(activeTab, (val) => localStorage.setItem('ktv_active_tab', val));
watch(cfg, (newVal) => localStorage.setItem('ktv_config', JSON.stringify(newVal)), { deep: true });
watch(showAddModal, (visible) => {
    if (!visible) {
        resetBilibiliSearch({ clearLoading: true });
        autoInput.value = '';
        form.value = { title: '', url: '' };
        isAddingToFavorites.value = false;
    }
});

const playlist = useRoomPlaylist({
    roomId,
    roomNotFound,
    isDragging,
    isRefreshing,
    onSyncStatus: status => {
        if (status === 'FETCHING') currentSync.value = SyncStatus.FETCHING;
        else showTransientStatus(SyncStatus[status]);
    },
    onRoomNotFound: () => {
        roomNotFound.value = true;
        stopSyncDrivers();
    },
    onServiceError: message => { serviceError.value = message; },
    onRoomUuid: uuid => {
        if (roomUuid.value === uuid) return;
        roomUuid.value = uuid;
        try { rememberRoom({ uuid, roomId: roomId.value as string }); }
        catch { showToast('无法保存历史房间，请检查浏览器本地存储权限'); }
    },
    showToast,
});
const { queueList, singing, historyList, requestSync, moveToTop, undoSung, nextSong, prevSong } = playlist;

// 监听正在播放歌曲的变化
watch(() => singing.value, (newSong, oldSong) => {
    // 只有当开启了主机模式，且新歌确实存在，且与旧歌不同（通过 ID 判断）时执行
    if (cfg.value.hostMode && newSong && (!oldSong || newSong.id !== oldSong.id)) {
        console.log('主机模式：检测到切歌，正在自动跳转...', newSong.title);

        if (newSong.url) {
            // 主机模式下直接跳转，不弹窗确认
            // 为了保证稳定性，延迟 800ms 等待数据同步完成
            setTimeout(() => {
                window.location.href = newSong.url;
            }, 800);
        }
    }
});

const addFavoriteToQueue = async (fav: FavoriteSong) => {
    await reAdd({
        title: fav.title,
        url: fav.url
    });
};

const handleAdd = async () => {
    if (!form.value.title || !form.value.url) return;
    if (isAddingToFavorites.value) {
        const { title, url } = form.value;
        resetAddSongState();
        try {
            const added = await addFavoriteFromDraft({ title, url });
            showToast(added ? '收藏成功' : '已在收藏中', 'success');
        } catch (e) {
            console.error('Add Favorite Error:', e);
            showToast('收藏失败，请重试');
        }
    } else {
        await add();
    }
};

const reAdd = async (song: SongDraft) => {
    form.value.title = song.title;
    form.value.url = song.url;
    await handleAdd();
};

const add = async () => {
    await enqueueSong({
        title: form.value.title,
        url: form.value.url
    });
}

const enqueueSong = (draft: SongDraft) => playlist.enqueueSong(draft, cfg.value.nickname, () => {
    showBiliSearchModal.value = false;
    resetAddSongState();
});

const resetAddSongState = () => {
    showAddModal.value = false;
    isAddingToFavorites.value = false;
    autoInput.value = '';
    form.value = { title: '', url: '' };
    resetBilibiliSearch();
};

// 点击垃圾桶图标，仅记录要删除的对象并显示弹窗
const remove = (songObj: QueueItem) => {
    deletingSong.value = songObj;
};

// 用户在弹窗点击“确认移除”
const confirmDelete = async () => {
    const songObj = deletingSong.value;
    if (!songObj) return;

    deletingSong.value = null;
    playlist.removeSong(songObj);
};

const shuffleSongs = () => {
    showShuffleConfirm.value = false;
    return playlist.shuffleSongs();
};

const goToLink = (song: SongDraft | null) => {
    if (song && song.url) {
        const url = song.url.trim();
        pendingJumpUrl.value = /^(?:https?|bilibili):\/\//i.test(url) ? url : `https://${url}`;
        jumpSongTitle.value = song.title;

        if (cfg.value.autoJump) {
            confirmJump(); // 直接执行跳转
        }
    }
};

const confirmJump = () => {
    if (pendingJumpUrl.value) {
        const url = pendingJumpUrl.value;
        executeJump(url, cfg.value.jumpMode);
        pendingJumpUrl.value = null;
    }
};

const onDragChange = async (evt: QueueDragChange) => {
    isDragging.value = false;
    if (evt.moved) {
        const { element, newIndex } = evt.moved;
        await playlist.reorderSong(element, newIndex);
    }
}

// 点击编辑按钮触发
const startEdit = (song: EditableSong) => {
    if (!song || savingEdit.value) return;
    editingSong.value = song;
    isEditingCurrentSong.value = song === singing.value;
    editForm.value = { title: song.title, url: song.url };
};

const handleRefresh = async () => {
    if (isRefreshing.value) return; // 防止连续点击

    isRefreshing.value = true;

    // 执行原有的 load 逻辑
    requestSync();

    // 动画结束后重置状态
    setTimeout(() => {
        isRefreshing.value = false;
    }, 600);
};

// 保存逻辑
const saveEdit = async (updatedData: SongDraft) => {
    if (savingEdit.value || !updatedData || !updatedData.title || !updatedData.url) return;

    const song = editingSong.value;
    if (!song) return;
    savingEdit.value = true;

    try {
        if (isEditingCurrentSong.value) {
            // 当前歌曲改用 /api/editSong，仅传实际修改的字段，避免并发改标题和链接互相覆盖
            const patch: SongPatch = {};
            for (const field of ['title', 'url'] as const) {
                if (updatedData[field] !== editForm.value[field]) patch[field] = updatedData[field];
            }
            if (Object.keys(patch).length === 0 || await playlist.editCurrentSong(song.id as Song['id'], patch)) {
                editingSong.value = null;
            }
            return;
        }

        const pending = playlist.editQueuedSong(song, updatedData);
        if (pending) {
            await pending;
        } else {
            // 收藏和已唱歌曲沿用本地编辑。
            song.title = updatedData.title;
            song.url = updatedData.url;
        }
        editingSong.value = null;
    } finally {
        savingEdit.value = false;
    }
};

const saveNickname = () => {
    if (tempNickname.value?.trim()) {
        cfg.value.nickname = tempNickname.value.trim();
        tempNickname.value = null;
        showNicknameModal.value = false;
    }
};

const connection = useRoomConnection({
    roomId: String(roomId.value),
    nickname: cfg.value.nickname,
    isActive: () => !playlist.isDisposed() && !roomNotFound.value,
    isWebSocketMode: () => cfg.value.wsMode,
    onStatus: status => { currentSync.value = SyncStatus[status]; },
    onSocketError: () => showTransientStatus(SyncStatus.FAILED),
    onPoll: requestSync,
    onRecovery: () => {
        requestSync();
        refreshRemoteApps();
    },
    onNotice: data => {
        if (data.type === 'remote:apps') {
            refreshRemoteApps();
            return;
        }
        if (data.type === 'remote:state') {
            applyRemoteState(data);
            return;
        }
        if (data.type === 'UPDATE') playlist.onServerUpdate(data.hash);
    },
});

// 遥控命令：优先走房间 WS，没有 WS 时退回 HTTP。
const sendRemoteCommand = ({ command, payload }: Partial<RemoteCommand> = {}) => {
    if (!command) return;
    const app = remoteApps.value.find(item => item.id === remoteAppId.value);
    if (!app) return;
    const message: {
        appId: string;
        sessionId: string;
        command: RemoteCommand['command'];
        payload?: RemoteCommand['payload'];
    } = { appId: app.appId, sessionId: app.sessionId, command };
    if (payload && Object.keys(payload).length) message.payload = payload;
    if (connection.send({ type: 'remote:command', ...message })) return;
    fetch(`/api/remote/command?roomId=${encodeURIComponent(String(roomId.value ?? ''))}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
    }).catch(error => console.error('Remote Command Error:', error));
};

const stopSyncDrivers = () => {
    playlist.clearPendingSync();
    connection.stop();
};

// 监听模式变化，切换驱动源
watch(() => cfg.value.wsMode, () => {
    if (roomNotFound.value) return;
    stopSyncDrivers();
    connection.start();
});

const createMissingRoom = async () => {
    if (createRoomLoading.value) return;
    createRoomError.value = '';
    if (typeof roomId.value !== 'string' || !roomId.value.trim()) {
        createRoomError.value = '房间号无效，请返回首页输入房间号';
        return;
    }
    createRoomLoading.value = true;
    try {
        const response = await requestRoomCreation(roomId.value);
        const data: CreateRoomResponse | null = await response.json().catch(() => null);
        if (!response.ok || !data) {
            createRoomError.value = data?.msg || '服务暂不可用，请稍后重试';
        } else if (data.success) {
            // 重新执行房间初始化，启动歌单同步、连接和昵称设置。
            window.location.reload();
        } else if (data.msg === '房间已存在') {
            createRoomError.value = '该房间号已被占用，请返回首页更换房间号或加入已有房间';
        } else {
            createRoomError.value = data.msg || '创建房间失败，请重试';
        }
    } catch (e) {
        console.error('Create Room Error:', e);
        createRoomError.value = '无法连接服务器，请检查网络后重试';
    } finally {
        createRoomLoading.value = false;
    }
};

onMounted(async () => {
    // 房间存在性校验：不存在则进入“房间不存在”全屏状态
    try {
        const response = await requestRoomExists(roomId.value);
        const res: RoomExistsResponse = await response.json();
        if (!response.ok) {
            serviceError.value = res.msg || '服务暂不可用，请稍后重试';
        } else if (res.exists === false) {
            roomNotFound.value = true;
            return;
        }
    } catch (e) {
        // 网络异常时按房间存在处理，避免误报
        console.error('Room Exists Check Error:', e);
    }

    if (playlist.isDisposed()) return;
    connection.listenForRecovery();

    if (!cfg.value.nickname) showNicknameModal.value = true;

    // 首次进入：触发状态机拉取数据
    requestSync();

    connection.start();
});

onUnmounted(() => {
    playlist.dispose();
    connection.stopListeningForRecovery();
    stopSyncDrivers();
});

</script>

<template>
    <div class="brand-theme">
    <p v-if="serviceError" role="alert" class="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{{ serviceError }}</p>

    <div v-if="roomNotFound" class="room-not-found-overlay">
        <div class="room-not-found-card">
            <div class="inline-block relative">
                <img
                    src="/exclamation.svg"
                    class="absolute -left-9 top-2 w-10 h-10 object-contain"
                    alt=""
                />
                <h1 class="text-3xl font-black text-slate-800 mb-1">karalive</h1>
                <div class="h-1 w-full bg-[var(--brand-color)] rounded-full"></div>
            </div>

            <h2 class="room-not-found-title">房间不存在或已失效</h2>
            <p class="room-not-found-desc">房间可能已被删除，或链接已失效。可以直接创建当前房间，或返回首页创建或加入其他房间。</p>
            <p v-if="roomId" class="room-not-found-desc break-all">房间号：{{ roomId }}</p>
            <p v-if="createRoomError" role="alert" class="mt-4 text-sm font-bold text-red-500">{{ createRoomError }}</p>

            <ComfirmButton
                type="primary"
                class="w-full mt-8 disabled:opacity-50 disabled:cursor-wait"
                :disabled="createRoomLoading"
                @click="createMissingRoom"
            >
                {{ createRoomLoading ? '创建中…' : '创建房间' }}
            </ComfirmButton>
            <ComfirmButton
                type="secondary"
                class="w-full mt-3"
                @click="backHome()"
            >
                返回首页
            </ComfirmButton>
        </div>
    </div>

    <section v-show="activePage === 'control'" aria-label="歌单控制">
    <header class="mb-6">
        <div class="flex justify-between items-start">
            <h1 @click="backHome()" class="brand-title cursor-pointer">karalive</h1>
            <div class="flex gap-2">
                <button @click="cfg.hostMode = !cfg.hostMode"
                        :class="['btn-host', cfg.hostMode ? 'active' : 'inactive']">
                    <span :class="['dot-status', cfg.hostMode ? 'bg-green-400 animate-pulse' : 'bg-slate-300']"></span>
                    主机模式 {{ cfg.hostMode ? 'ON' : 'OFF' }}
                </button>
                <button @click="showFavoritesModal = true" class="btn-icon">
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
                <button @click="showSettings = true"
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
                <div :class="['ml-auto shrink-0 px-2 py-0.5 rounded-xl border flex items-center gap-1.5 transition-all shadow-sm',
                currentSync === SyncStatus.SUCCESS ? 'bg-emerald-50 border-emerald-200' :
                currentSync === SyncStatus.FAILED ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200']">
                    <span class="relative flex h-1.5 w-1.5">
                        <span v-if="currentSync.dot.includes('animate')"
                              :class="['absolute inline-flex h-full w-full rounded-full opacity-75', currentSync.dot]"></span>
                        <span :class="['relative inline-flex rounded-full h-1.5 w-1.5', currentSync.dot]"></span>
                    </span>
                    <span :class="['sync-label', currentSync.color]">
                        {{ currentSync.label }}
                    </span>
                </div>
            </div>
            <p v-if="roomUuid" class="text-[10px] text-slate-400 break-all mt-1">UUID: {{ roomUuid }}</p>
            <p class="copy-link-hint">{{ copyLinkStatus || '复制后可发到聊天软件，邀请别人来点歌' }}</p>
        </div>
    </header>

    <div class="mb-6">
        <div class="flex items-center justify-between mb-2 px-1">
            <span class="status-indicator-text">
                <span class="relative flex h-2 w-2">
                    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-light opacity-75"></span>
                    <span class="relative inline-flex rounded-full h-2 w-2 bg-brand"></span>
                </span>
                正在播放
            </span>
        </div>
        <div @click="goToLink(singing)" class="now-playing-card group">
            <div class="flex-1 min-w-0 pr-4">
                <div class="now-playing-title truncate">
                    {{ singing?.title || "暂无在播歌曲" }}
                </div>
                <div class="flex items-center gap-1.5 mt-1.5">
                    <span class="user-badge">
                        {{ singing?.addedBy || "SYSTEM" }}
                    </span>
                    <div class="url-text truncate">{{ singing?.url || "" }}</div>
                </div>
            </div>
            <button v-if="singing"
                    type="button"
                    class="current-song-edit"
                    title="编辑当前歌曲"
                    aria-label="编辑当前歌曲"
                    @click.stop="startEdit(singing)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
            </button>
        </div>
    </div>

    <div class="tab-container">
        <div class="tab-slider"
             :style="{ transform: activeTab === 'history' ? 'translateX(100%)' : 'translateX(0)' }">
        </div>
        <button @click="activeTab = 'queue'"
                :class="['tab-btn', activeTab === 'queue' ? 'active' : 'inactive']">
            待唱 ({{ queueList.length }})
        </button>
        <button @click="activeTab = 'history'"
                :class="['tab-btn', activeTab === 'history' ? 'active' : 'inactive']">
            已唱 ({{ historyList.length }})
        </button>
    </div>

    <!-- 待唱列表 -->
    <QueueList
        :active="activeTab === 'queue'"
        v-model:queueList="queueList"
        :is-favorited="isFavorited"
        :dragging="isDragging"
        @drag-start="isDragging = true"
        @end="isDragging = false"
        @drag-change="onDragChange"
        @go-to="goToLink"
        @toggle-favorite="toggleFavorite"
        @move-top="moveToTop"
        @edit="startEdit"
        @remove="remove"
    />

    <!-- 已唱列表 -->
    <HistoryList
        :active="activeTab === 'history'"
        :history-list="historyList"
        :is-favorited="isFavorited"
        @go-to="goToLink"
        @toggle-favorite="toggleFavorite"
        @undo="undoSung"
        @re-add="reAdd"
    />

    </section>

    <RemoteControlPage v-show="activePage === 'remote'" v-model:app-id="remoteAppId" :song="singing"
                       :apps="remoteApps" :room-id="(roomId || '') as string" :playback="remotePlayback"
                       :apps-error="remoteAppsError" @previous="prevSong" @next="nextSong"
                       @refresh-apps="refreshRemoteApps" @command="sendRemoteCommand" />

    <section v-if="activePage === 'library'" class="page-placeholder" aria-label="歌曲库">
        <div class="placeholder-icon" aria-hidden="true">
            <LibraryBigIcon width="36" height="36" />
        </div>
        <h2>歌曲库</h2>
        <p>暂未实现</p>
    </section>

    <NicknameModal
        v-model="showNicknameModal"
        v-model:tempNickname="tempNickname"
        :has-nickname="!!cfg.nickname"
        @save="saveNickname"
    />

    <AddSongModal
        v-model="showAddModal"
        v-model:isAddingToFavorites="isAddingToFavorites"
        v-model:searchKeyword="biliSearchKeyword"
        v-model:autoInput="autoInput"
        v-model:form="form"
        :search-loading="biliSearchLoading"
        @auto-recognize="handleAutoRecognize($event, form)"
        @search="searchBilibiliSongs"
        @submit="handleAdd"
    />

    <BilibiliSearchModal
        v-model="showBiliSearchModal"
        v-model:searchKeyword="biliSearchKeyword"
        :search-loading="biliSearchLoading"
        :search-results="biliSearchResults"
        :expanded-bvid="expandedBvid"
        @search="searchBilibiliSongs"
        @toggle-parts="toggleBilibiliParts"
        @select-result="addBilibiliSearchResult"
        @select-part="addBilibiliPart"
        @preview="previewBilibiliSearchResult"
    />

    <EditSongModal
        v-model="editingSong"
        @save="saveEdit"
    />

    <DeleteConfirmModal
        v-model="deletingSong"
        @confirm="confirmDelete"
    />

    <JumpConfirmModal
        v-model="pendingJumpUrl"
        :song-title="jumpSongTitle"
        @confirm="confirmJump"
    />

    <FavoritesModal
        v-model="showFavoritesModal"
        v-model:searchQuery="favSearchQuery"
        :favorites="favorites"
        :filteredFavorites="filteredFavorites"
        @add-new="isAddingToFavorites = true; editingSong = null; showAddModal = true"
        @edit="startEdit"
        @remove="toggleFavorite"
        @enqueue="addFavoriteToQueue"
        @export="exportFavorites"
        @import="importFavorites"
        @go-to="goToLink"
    />

    <SettingsModal
        v-model="showSettings"
        v-model:cfg="cfg"
    />

    <ShuffleConfirmModal
        v-model="showShuffleConfirm"
        @confirm="shuffleSongs"
    />

    <!-- 全局操作提示 -->
    <Toast :message="toastMsg" :type="toastType" />

    <FloatingSongActions
        v-if="activePage === 'control'"
        :is-refreshing="isRefreshing"
        :history-empty="historyList.length === 0"
        :queue-empty="queueList.length === 0"
        :singing-empty="!singing"
        @refresh="handleRefresh"
        @add="showAddModal = true"
        @prev="prevSong"
        @next="nextSong"
        @shuffle="showShuffleConfirm = true"
    />

    <BottomNav v-model="activePage" />

    <div class="bottom-controls-spacer" :class="{ 'bottom-controls-spacer-compact': activePage !== 'control' }" aria-hidden="true"></div>
    </div>
</template>
<style>
:root {
    /* 核心色：FF3377 */
    --brand-color: #FF3377;
    --brand-color-rgb: 255, 51, 119;
    --brand-color-dark: #E62E6B;
    --brand-color-light: #FFD6E4;
    --brand-color-lighter: #FFF5FA;
    --brand-color-bg: #FEFEFC;
    --brand-color-bd: #FEFEFC;

    /* 基础辅助色 */
    --text-main: #334155;
    --text-sub: #94a3b8;
    --border-base: #e2e8f0;
    --bg-light: #FEFEFC;

    --danger-color: #ef4444;
    --danger-bg: #fef2f2;
}
</style>
<style scoped>
@reference "tailwindcss";

.bottom-controls-spacer {
    height: calc(180px + env(safe-area-inset-bottom, 0px));
}

.bottom-controls-spacer-compact {
    height: calc(88px + env(safe-area-inset-bottom, 0px));
}

.page-placeholder {
    @apply flex flex-col items-center justify-center gap-3 text-center;
    min-height: calc(100dvh - 212px - env(safe-area-inset-bottom, 0px));
}

.placeholder-icon {
    @apply w-20 h-20 rounded-3xl border flex items-center justify-center mb-2;
    color: var(--brand-color);
    background-color: var(--brand-color-lighter);
    border-color: var(--brand-color-light);
}

.page-placeholder h2 {
    @apply text-xl font-black text-slate-700;
}

.page-placeholder p {
    @apply text-sm text-slate-400;
}

/* 2. 基础文字样式 */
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

/* 3. 按钮组件化 */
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

/* 4. 同步状态标签 */
.sync-badge {
    @apply px-2 py-0.5 rounded-xl border flex items-center gap-1.5 transition-all shadow-sm;
}
.sync-label {
    @apply text-[9px] font-black uppercase tracking-tighter;
}

/* 5. 正在播放卡片 */
.status-indicator-text {
    @apply text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5;
    color: var(--text-sub);
}
.bg-brand { background-color: var(--brand-color); }
.bg-brand-light { background-color: var(--brand-color-light); }

.now-playing-card {
    @apply border p-4 rounded-3xl flex items-center transition-all active:scale-95 cursor-pointer;
    background-color: var(--brand-color-lighter);
    border-color: var(--brand-color-light);
}

.current-song-edit {
    @apply shrink-0 p-1.5 transition-all focus-visible:outline-2 focus-visible:outline-offset-2;
    color: #cbd5e1;
}
.current-song-edit:hover {
    color: var(--brand-color);
}

.now-playing-title {
    @apply text-sm font-bold leading-tight transition;
    color: var(--text-main);
}
.now-playing-card:hover .now-playing-title {
    color: var(--brand-color);
}

.user-badge {
    @apply shrink-0 text-[9px] px-1.5 py-0.5 bg-white rounded font-bold border;
    color: var(--brand-color);
    border-color: var(--brand-color-light);
}

.url-text {
    @apply text-[10px] opacity-70;
    color: var(--text-sub);
}

/* 6. Tab 切换组件 */
.tab-container {
    @apply mb-6 flex p-1 rounded-2xl relative border;
    border-color: var(--brand-color-light);
    background-color: var(--bg-light);
}

.tab-slider {
    @apply absolute top-1 left-1 bottom-1 w-[calc(50%-4px)] bg-white rounded-xl shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.4,1.2,0.3,1)];
}

.tab-btn {
    @apply relative z-10 flex-1 py-2.5 text-sm font-bold rounded-xl transition-all duration-200;
}
.tab-btn.active {
    color: var(--brand-color);
}
.tab-btn.inactive {
    @apply text-slate-400 hover:text-slate-600;
}

/* 7. 房间不存在全屏状态（贴合 Home 卡片质感） */
.room-not-found-overlay {
    @apply fixed inset-0 z-50 flex items-center justify-center p-4;
    background-color: var(--brand-color-bg);
}

.room-not-found-card {
    @apply w-full max-w-sm bg-[#FEFEFC]/95 backdrop-blur-sm p-8 rounded-xl border-4 border-slate-100 shadow-2xl text-center;
    animation: roomFadeUp 0.5s ease-out;
}

.room-not-found-title {
    @apply mt-8 text-2xl font-black;
    color: var(--text-main);
}

.room-not-found-desc {
    @apply mt-3 text-sm font-bold leading-relaxed;
    color: var(--text-sub);
}

@keyframes roomFadeUp {
    from {
        opacity: 0;
        transform: translateY(20px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}
</style>
