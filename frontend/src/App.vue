<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue';
import { initUtils, createUUId } from "./utils";
import { useRoute } from 'vue-router';
import ShuffleConfirmModal from "./modals/ShuffleConfirmModal.vue";
import SettingsModal from "./modals/SettingsModal.vue";
import FavoritesModal from "./modals/FavoritesModal.vue";
import JumpConfirmModal from "./modals/JumpConfirmModal.vue";
import DeleteConfirmModal from "./modals/DeleteConfirmModal.vue";
import EditSongModal from "./modals/EditSongModal.vue";
import AddSongModal from "./modals/AddSongModal.vue";
import BilibiliSearchModal from "./modals/BilibiliSearchModal.vue";
import NicknameModal from "./modals/NicknameModal.vue";
import BottomNav from "./modals/BottomNav.vue";
import FloatingSongActions from "./modals/FloatingSongActions.vue";
import QueueList from "./modals/QueueList.vue";
import HistoryList from "./modals/HistoryList.vue";
import ComfirmButton from "./modals/components/ComfirmButton.vue";
import Toast from "./components/Toast.vue";
import LibraryBigIcon from './components/icons/LibraryBigIcon.vue';
import RemoteControlPage from './components/RemoteControlPage.vue';
import { rememberRoom } from './roomHistory';
import { useRemoteApps } from './composables/useRemoteApps';

import type { CreateRoomResponse, RoomExistsResponse, RoomPage, RoomSettings, ToastType } from './types';
import type {
    FavoriteSong, QueueDragChange, QueueItem, Song, SongDraft, SongLists,
    SongListResponse, SongMutationResponse, SongPatch
} from './types/song';
import type {
    BilibiliPartSelection, BilibiliSearchResponse, BilibiliSearchVideo, BilibiliVideoPart
} from './types/bilibili';
import type { RemoteCommand, RemotePlaybackSnapshot } from './types/remote';

type RoomSocketMessage =
    | { type: 'pong' }
    | { type: 'remote:apps' }
    | { type: 'remote:state'; appId: string; playback: RemotePlaybackSnapshot }
    | { type: 'UPDATE'; hash: string };
type ApiResult = { success: boolean; code?: string; msg?: string };
type EditableSong = Song | FavoriteSong;
type QueueOperation = { song: Song & { state?: unknown }; toIndex: number };
type EditSongOperation = { songId: Song['id']; patch: SongPatch; song?: never; toIndex?: never };
type AddSongAttempt = { roomId: typeof roomId.value; song: Song };
type CommitOpArgs =
    | [opData: QueueOperation, apiUrl?: typeof commitApiUrl]
    | [opData: EditSongOperation, apiUrl: typeof editSongUrl];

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

const UpdateStatus = Object.freeze({
    IDLE: 0,
    WAITING: 1,
    FETCHING: 2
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

// 字符串常量
const EMPTY_HASH = "EMPTY_LIST_HASH";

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

// api接口
const lastHash = ref(EMPTY_HASH);
const commitApiUrl = "api/songOperation"
const editSongUrl = "api/editSong"
const addSongUrl = "api/addSong"
const loadSongListUrl = "api/songListInfo"
const nextSongUrl = "api/nextSong"
const prevSongUrl = "api/prevSong"
const undoSungUrl = "api/undoSung"
const shuffleSongUrl = "api/shuffle"
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${protocol}//${window.location.host}/api/ws?roomId=${roomId.value}&nickname=${encodeURIComponent(cfg.value.nickname || '')}`;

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
const applyRemoteState = ({ appId, playback }: Extract<RoomSocketMessage, { type: 'remote:state' }>) => {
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

// 歌单状态，待唱项可带界面动画标记
const queued = ref<QueueItem[]>([]);
const singing = ref<Song | null>(null);
const sung = ref<Song[]>([]);
const favorites = ref<FavoriteSong[]>(JSON.parse(localStorage.getItem('ktv_favorites') || '[]'));

// 临时变量
const editForm = ref<SongDraft>({ title: '', url: '' });
const favSearchQuery = ref('');
const tempNickname = ref<string | null>('');
// const fileInput = ref(null);
const form = ref<SongDraft>({ title: '', url: '' })
const pendingJumpUrl = ref<string | null>(null); // 存储待跳转的 URL
const jumpSongTitle = ref('');    // 存储待跳转的歌曲标题
const autoInput = ref('');
const biliSearchKeyword = ref('');
const biliSearchLoading = ref(false);
const biliSearchResults = ref<BilibiliSearchVideo[]>([]);
const expandedBvid = ref<string | null>(null);
const isRefreshing = ref(false);
const updateStatus = ref<(typeof UpdateStatus)[keyof typeof UpdateStatus]>(UpdateStatus.IDLE);
const allowUpdate = computed(() => !isDragging.value && !isRefreshing.value);

let songStateVersion = 0;

// 工具函数
const {
    getHash,
    parseBilibiliShortLink,
    handleAutoRecognize,
    executeJump,
    backHome,
    getLISIndices,
    normalizeBilibiliTitle
} = initUtils(lastHash);

// 辅助函数：显示瞬时状态并恢复
const showTransientStatus = (status: typeof currentSync.value, delay = 1000) => {
    currentSync.value = status;
    setTimeout(() => {
        // 根据当前模式恢复基础状态
        if (cfg.value.wsMode) {
            currentSync.value = (socket && socket.readyState === WebSocket.OPEN)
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

const openHelp = () => {
    window.open(helpUrl, '_blank', 'noopener,noreferrer');
};

//监听器
// 逻辑拆分：待唱/正在唱/已唱（与后端一致）
const queueList = computed({
    get: () => queued.value,
    set: (newList: QueueItem[]) => { queued.value = newList; }
});
const historyList = computed(() => sung.value);
const filteredFavorites = computed(() => {
    if (!favSearchQuery.value.trim()) {
        return favorites.value; //
    }
    const query = favSearchQuery.value.toLowerCase();
    return favorites.value.filter(fav => fav.title.toLowerCase().includes(query) || fav.url.toLowerCase().includes(query)); //
});
watch(activeTab, (val) => localStorage.setItem('ktv_active_tab', val));
watch(cfg, (newVal) => localStorage.setItem('ktv_config', JSON.stringify(newVal)), { deep: true });
watch(favorites, (val) => localStorage.setItem('ktv_favorites', JSON.stringify(val)), { deep: true });
watch(showAddModal, (visible) => {
    if (!visible) {
        biliSearchLoading.value = false;
        biliSearchKeyword.value = '';
        biliSearchResults.value = [];
        expandedBvid.value = null;
        autoInput.value = '';
        form.value = { title: '', url: '' };
        isAddingToFavorites.value = false;
    }
});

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
watch([allowUpdate, updateStatus], ([canUpdate, status]) => {
    if (canUpdate && status === UpdateStatus.WAITING) {
        performUpdate();
    }
});

let updateInFlight = false;
let syncPending = false;
let syncDisposed = false;
let syncRetryTimer: ReturnType<typeof setTimeout> | undefined;
let syncAbortController: AbortController | null = null;

// 所有同步入口共用：请求期间只记一次待更新，不打断当前结果的应用。
const requestSync = () => {
    if (syncDisposed || roomNotFound.value) return;
    clearTimeout(syncRetryTimer);
    syncRetryTimer = undefined;
    if (updateInFlight) {
        syncPending = true;
    } else {
        updateStatus.value = UpdateStatus.WAITING;
    }
};

async function performUpdate() {
    if (updateInFlight || syncDisposed || roomNotFound.value) return;
    updateInFlight = true;
    syncPending = false;
    updateStatus.value = UpdateStatus.FETCHING;
    currentSync.value = SyncStatus.FETCHING;
    let failed = false;

    try {
        await load();
        if (!syncDisposed && !roomNotFound.value) showTransientStatus(SyncStatus.SUCCESS);
    } catch (e) {
        failed = true;
        if (!syncDisposed && !roomNotFound.value) {
            console.error(e);
            showTransientStatus(SyncStatus.FAILED);
        }
    } finally {
        updateInFlight = false;
        updateStatus.value = UpdateStatus.IDLE;
        if (!syncDisposed && !roomNotFound.value) {
            if (failed) {
                // 只重试读取歌单，不重放点歌、切歌等写操作。
                syncRetryTimer = setTimeout(() => {
                    syncRetryTimer = undefined;
                    requestSync();
                }, 3000);
            } else if (syncPending) {
                requestSync();
            }
        }
    }
}

// 收藏相关
const isFavorited = (song: Pick<SongDraft, 'url'>) => {
    return favorites.value.some(f => f.url === song.url);
};

const toggleFavorite = (song: SongDraft) => {
    const index = favorites.value.findIndex(f => f.url === song.url);
    if (index > -1) {
        favorites.value.splice(index, 1);
    } else {
        favorites.value.push({
            id: 'fav-' + Math.random().toString(36).slice(2, 11), title: song.title, url: song.url
        });
    }
};

const addFavoriteToQueue = async (fav: FavoriteSong) => {
    await reAdd({
        title: fav.title,
        url: fav.url
    });
};

const exportFavorites = () => {
    const dataStr = JSON.stringify(favorites.value, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ktv_favorites_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

const handleImportFile = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
        try {
            const imported: SongDraft[] = JSON.parse(reader.result as string);
            if (Array.isArray(imported)) {
                const currentUrls = new Set(favorites.value.map(f => f.url));
                const newItems = imported.filter(item => item.title && item.url && !currentUrls.has(item.url)).map(item => ({
                    id: 'fav-' + Math.random().toString(36).slice(2, 11), title: item.title, url: item.url
                }));

                if (newItems.length > 0) {
                    favorites.value = [...favorites.value, ...newItems];
                    alert(`成功导入 ${newItems.length} 首歌曲`);
                } else {
                    alert('没有发现新的歌曲或文件格式不正确');
                }
            } else {
                alert('无效的 JSON 格式：应为数组');
            }
        } catch (err) {
            console.error(err);
            alert('解析 JSON 失败');
        }
        input.value = '';
    };
    reader.readAsText(file);
};


//歌曲操作相关
const commitOp = async (
    ...[opData, apiUrl = commitApiUrl]: CommitOpArgs
) => {
    let cleanSong = null;
    if (opData.song) {
        const { id, title, url, state, addedBy } = opData.song;
        cleanSong = { id, title, url, state, addedBy };
    }

    try {
        const res: SongMutationResponse = await fetch(`${apiUrl}?roomId=${roomId.value}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            // editSong 只传 { songId, patch }，其余操作沿用 songOperation 的 { idArrayHash, toIndex, song } 格式
            body: JSON.stringify(apiUrl === editSongUrl ? opData : {
                idArrayHash: lastHash.value,
                toIndex: opData.toIndex, song: cleanSong
            })
        }).then(r => r.json());

        if (res.success) {
            if (updateInFlight || lastHash.value !== res.hash) {
                requestSync();
            } else {
                lastHash.value = res.hash;
            }
            if (res.song && opData.song) {
                // 更新本地缓存中的歌曲信息（在 queued / singing / sung 中查找）
                const id = opData.song.id;
                let localSong = queued.value.find(s => s.id === id) || sung.value.find(s => s.id === id) || (singing.value && singing.value.id === id ? singing.value : null);
                if (localSong) {
                    localSong.url = res.song.url; //bilibili://...
                    localSong.id = res.song.id;   // BV...
                }
            }
            return true;
        } else if (res.code === 'REJECT') {
            // 如果被拒绝，说明前端 Hash 过时
            lastHash.value = EMPTY_HASH; // 重置
            requestSync();
            if (res.msg) showToast(res.msg);
        } else if (res.msg) {
            // 其他失败（校验不通过、房间不存在等）：toast 提示后端原因
            showToast(res.msg);
        }
    } catch (e) {
        console.error("API Error:", e);
    }
    return false;
}

const handleAdd = async () => {
    if (!form.value.title || !form.value.url) return;
    if (isAddingToFavorites.value) {
        const { title, url } = form.value;
        resetAddSongState();
        try {
            const id = Date.now();
            const parsedUrl = await parseBilibiliShortLink(url);
            if (parsedUrl === undefined) throw new Error('未返回歌曲链接');
            const newFav: FavoriteSong = { id, title, url: parsedUrl };
            if (favorites.value.some(f => f.url === newFav.url)) {
                showToast('已在收藏中', 'success');
            } else {
                favorites.value.push(newFav);
                showToast('收藏成功', 'success');
            }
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

const applyAddedSong = async (data: SongMutationResponse, attempt: AddSongAttempt, expectedVersion: number) => {
    if (!data.success || !data.hash || !data.song || data.song.id !== attempt.song.id ||
        updateInFlight || !allowUpdate.value || syncDisposed || roomId.value !== attempt.roomId ||
        songStateVersion !== expectedVersion) return false;
    const snapshot = JSON.stringify({ queued: queued.value, singing: singing.value, sung: sung.value });
    const lists: SongLists = JSON.parse(snapshot);
    const { song } = data;
    const alreadyExists = [...lists.queued, ...lists.sung, lists.singing]
        .some(item => item?.id === song.id);
    if (!alreadyExists) lists.queued.push(song);
    const hash = await getHash(lists);
    // Hash 计算期间可能收到推送或发生本地操作，只有快照仍有效时才能应用。
    if (hash !== data.hash || updateInFlight || !allowUpdate.value || syncDisposed ||
        roomId.value !== attempt.roomId || songStateVersion !== expectedVersion || snapshot !== JSON.stringify({
            queued: queued.value, singing: singing.value, sung: sung.value
        })) return false;
    // 保留已有歌曲对象，让删除、移动、编辑和动画回调继续引用同一对象。
    if (!alreadyExists) queued.value = [...queued.value, song];
    lastHash.value = hash;
    songStateVersion++;
    return true;
};

const enqueueSong = async ({ title, url, onSuccess }: SongDraft & { onSuccess?: () => Promise<void> }) => {
    const rawUrl = (url || '').trim();
    if (!title || !rawUrl) return false;
    const content = { title, url: rawUrl, addedBy: cfg.value.nickname };
    const attempt = {
        roomId: roomId.value,
        rid: createUUId(),
        song: { id: createUUId(), ...content }
    };
    const expectedVersion = songStateVersion;
    showBiliSearchModal.value = false;
    resetAddSongState();
    try {
        const response = await fetch(`${addSongUrl}?roomId=${encodeURIComponent(String(attempt.roomId))}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'request-id': attempt.rid },
            body: JSON.stringify({ song: attempt.song })
        });
        let applied = false;
        let data: SongMutationResponse;
        try {
            data = await response.json();
            if (response.ok) applied = await applyAddedSong(data, attempt, expectedVersion);
        } finally {
            // 包括 duplicated、业务拒绝及无法解析的响应，均校验当前歌单。
            if (!applied && !syncDisposed) requestSync();
        }
        if (!response.ok || !data?.success) {
            if (!syncDisposed) showToast(data?.msg || '添加失败，请重试');
            return false;
        }
        if (!syncDisposed) showToast('添加成功', 'success');
        if (typeof onSuccess === 'function') {
            try {
                await onSuccess();
            } catch (e) {
                console.error('Track Bilibili Selection Error:', e);
            }
        }
        return true;
    } catch (e) {
        console.error('Add Song Error:', e);
        if (!syncDisposed) showToast('添加结果未确认，请重试');
        return false;
    }
};

const resetAddSongState = () => {
    showAddModal.value = false;
    isAddingToFavorites.value = false;
    autoInput.value = '';
    form.value = { title: '', url: '' };
    biliSearchKeyword.value = '';
    biliSearchResults.value = [];
    expandedBvid.value = null;
};

const searchBilibiliSongs = async () => {
    const keyword = biliSearchKeyword.value.trim();
    expandedBvid.value = null;
    if (!keyword) {
        biliSearchResults.value = [];
        return;
    }

    biliSearchLoading.value = true;
    try {
        const res: BilibiliSearchResponse = await fetch(`api/bilibiliSearch?keyword=${encodeURIComponent(keyword)}`).then(r => r.json());
        biliSearchResults.value = res.success ? (res.items || []) : [];
        if (biliSearchResults.value.length) showBiliSearchModal.value = true;
    } catch (e) {
        console.error('Bilibili Search Error:', e);
        biliSearchResults.value = [];
    } finally {
        biliSearchLoading.value = false;
    }
};

const trackBilibiliSelection = async (item: BilibiliSearchVideo) => {
    try {
        await fetch('api/bilibiliSearch/select', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bvid: item.bvid })
        });
    } catch (e) {
        console.error('Track Bilibili Selection Error:', e);
    }
};

const getBilibiliSongUrl = (bvid: string, page: number) => {
    // Bilibili App deep link uses `page` (0-based) for 分P.
    if (!page || page <= 1) return `bilibili://video/${bvid}?page=0`;
    return `bilibili://video/${bvid}?page=${page - 1}`;
};

const buildBilibiliSongTitle = (item: BilibiliSearchVideo, part: BilibiliVideoPart | null) => {
    if (!part || !item.parts || item.parts.length <= 1) return item.title;
    return `${item.title} - P${part.page} ${part.part}`;
};

const OFF_VOCAL_HINT_PATTERNS = [
    /\boff[\s_-]*vocal\b/i,
    /\boffvocal\b/i,
    /\bno[\s_-]*vocal\b/i,
    /\bwithout[\s_-]*vocal\b/i,
    /\binstrumental\b/i,
    /\binst(?:\.|rumental)?\b/i,
    /\bkaraoke(?:\s+ver(?:sion)?)?\b/i,
    /オフボーカル/i,
    /伴奏/i
];

const ON_VOCAL_HINT_PATTERNS = [
    /\bon[\s_-]*vocal\b/i,
    /\bonvocal\b/i,
    /\bwith[\s_-]*vocal\b/i,
    /人声/i,
    /原唱/i
];

const hasOffVocalHint = (text: unknown) => {
    const normalizedText = typeof text === 'string' ? text.trim() : '';
    if (!normalizedText) return false;
    return OFF_VOCAL_HINT_PATTERNS.some(pattern => pattern.test(normalizedText));
};

const hasOnVocalHint = (text: unknown) => {
    const normalizedText = typeof text === 'string' ? text.trim() : '';
    if (!normalizedText) return false;
    return ON_VOCAL_HINT_PATTERNS.some(pattern => pattern.test(normalizedText));
};

const getVocalHintState = (text: unknown) => {
    const normalizedText = typeof text === 'string' ? text.trim() : '';
    if (!normalizedText) return 'unknown';
    if (hasOnVocalHint(normalizedText)) return 'vocal';
    if (hasOffVocalHint(normalizedText)) return 'instrumental';
    return 'unknown';
};

const shouldWarnBilibiliInstrumental = (item: BilibiliSearchVideo, part: BilibiliVideoPart | null = null) => {
    if (!item) return false;

    const hasMultipleParts = Array.isArray(item.parts) && item.parts.length > 1;
    if (hasMultipleParts) {
        const currentPart = part || item.parts[0];
        const partHint = currentPart ? getVocalHintState(currentPart.part) : 'unknown';
        if (partHint === 'vocal') return false;
        if (partHint === 'instrumental') return true;
        return false;
    }

    const titleHint = getVocalHintState(item.title);
    if (titleHint === 'vocal') return false;
    if (titleHint === 'instrumental') return true;

    const tagCandidates = [
        item.title,
        ...(Array.isArray(item.tags) ? item.tags : []),
        ...(Array.isArray(item.rawTags) ? item.rawTags : []),
    ];
    if (tagCandidates.some(hasOnVocalHint)) return false;
    if (tagCandidates.some(hasOffVocalHint)) return true;
    return false;
};

const confirmBilibiliInstrumentalSelection = (item: BilibiliSearchVideo, part: BilibiliVideoPart | null = null) => {
    if (cfg.value.bilibiliInstrumentalWarning === false) return true;
    if (!shouldWarnBilibiliInstrumental(item, part)) return true;
    const songTitle = buildBilibiliSongTitle(item, part);
    return window.confirm(`检测到这首可能是仅伴奏 / off vocal 版本：\n\n${songTitle}\n\n可在搜索界面双击标题打开 B 站确认。\n如果这是误报，也可以在设置中关闭这个提示。\n\n是否继续点歌？`);
};

const addBilibiliSearchResult = async (item: BilibiliSearchVideo) => {
    const part = item.parts?.[0] || null;
    if (!confirmBilibiliInstrumentalSelection(item, part)) return;
    await enqueueSong({
        title: normalizeBilibiliTitle(buildBilibiliSongTitle(item, part)),
        url: getBilibiliSongUrl(item.bvid, part?.page || 1),
        onSuccess: async () => {
            await trackBilibiliSelection(item);
        }
    });
};

const addBilibiliPart = async ({ item, part }: BilibiliPartSelection) => {
    if (!confirmBilibiliInstrumentalSelection(item, part)) return;
    await enqueueSong({
        title: normalizeBilibiliTitle(buildBilibiliSongTitle(item, part)),
        url: getBilibiliSongUrl(item.bvid, part.page),
        onSuccess: async () => {
            await trackBilibiliSelection(item);
        }
    });
};

const toggleBilibiliParts = (bvid: string) => {
    expandedBvid.value = expandedBvid.value === bvid ? null : bvid;
};

const previewBilibiliSearchResult = (item: BilibiliSearchVideo) => {
    if (!item?.bvid) return;
    executeJump(getBilibiliSongUrl(item.bvid, 1), cfg.value.jumpMode);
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
    songObj.isDeleting = true;

    setTimeout(async () => {
        // 从 queued / singing / sung 中移除
        const qIdx = queued.value.findIndex(s => s.id === songObj.id);
        if (qIdx !== -1) queued.value.splice(qIdx, 1);
        else if (singing.value && singing.value.id === songObj.id) singing.value = null;
        else sung.value = sung.value.filter(s => s.id !== songObj.id);
        await commitOp({
            song: songObj, toIndex: -1
        });
    }, 400); // 调整为 400ms 以匹配 CSS 坍塌速度
};

const moveToTop = async (song: QueueItem) => {
    // 如果已经在第一位，无需操作
    if (queueList.value[0]?.id === song.id) return;

    // 这里的逻辑与 load 中的“主动移动”一致
    const oldIndex = queued.value.findIndex(s => s.id === song.id);
    if (oldIndex === -1) return;

    song.isDeleting = true;

    setTimeout(async () => {
        // 从原位置移除
        const [movedItem] = queued.value.splice(oldIndex, 1);
        // 插入到最前面 (待唱列表最前面)
        queued.value.unshift(movedItem);

        // 重置状态并触发高亮
        movedItem.isDeleting = false;
        movedItem.isNew = true;

        // 发送给后端，toIndex: 目标顺位
        const success = await commitOp({
            song: movedItem, toIndex: 0
        });

        setTimeout(() => {
            movedItem.isNewActive = true;
        }, 10);

        if (!success) {
            requestSync();
        } else {
            setTimeout(() => {
                movedItem.isNew = false;
                movedItem.isNewActive = false;
                movedItem.isTop = true;
                setTimeout(() => {
                    movedItem.isTop = false;
                }, 1200);
            }, 600);
        }
    }, 350);
};

const undoSung = async (song: Song) => {
    try {

        if (!song?.id) return;
        const body = { idArrayHash: lastHash.value, songId: song.id };
        const res: ApiResult = await fetch(`${undoSungUrl}?roomId=${roomId.value}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        }).then(r => r.json());

        if (res.code === 'REJECT') {
            lastHash.value = EMPTY_HASH;
        }
        requestSync();
    } catch (e) {
        console.error('Undo Sung Error:', e);
        requestSync();
    }
};

let songSwitchPending = false;

const switchSong = async (url: typeof nextSongUrl | typeof prevSongUrl) => {
    if (songSwitchPending || syncDisposed || roomNotFound.value) return false;
    songSwitchPending = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(`${url}?roomId=${encodeURIComponent(String(roomId.value ?? ''))}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idArrayHash: lastHash.value }),
            signal: controller.signal,
        });
        const res: ApiResult | null = await response.json().catch(() => null);
        if (!response.ok || !res) throw new Error('切歌失败');
        if (res.code === 'REJECT') {
            lastHash.value = EMPTY_HASH;
        } else if (res.success === false && res.msg && !syncDisposed) {
            showToast(res.msg);
        }
        // 成功或拒绝都拉一次，拿到服务端最新状态。
        requestSync();
        return res.success === true;
    } catch (error) {
        if (!syncDisposed) {
            const timedOut = (error instanceof Error || error instanceof DOMException) && error.name === 'AbortError';
            showToast(timedOut ? '切歌超时，请重试' : '切歌失败，请重试');
        }
        requestSync();
        return false;
    } finally {
        clearTimeout(timeout);
        songSwitchPending = false;
    }
};

const nextSong = () => switchSong(nextSongUrl);
const prevSong = () => switchSong(prevSongUrl);

async function shuffleSongs() {
    showShuffleConfirm.value = false;
    try {
        const response = await fetch(`${shuffleSongUrl}?roomId=${roomId.value}`, { method: 'POST' });
        const result: ApiResult = await response.json();
        if (result.success) {
            requestSync();
        }
    } catch (e) {
        console.error("Shuffle failed:", e);
    }
}


const load = async () => {
    if (isDragging.value) return;
    if (roomNotFound.value) return;
    const controller = new AbortController();
    syncAbortController = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const url = `${loadSongListUrl}?roomId=${roomId.value}&lastHash=${lastHash.value}`;
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (syncDisposed) return;
        if (res.status === 404) {
            roomNotFound.value = true;
            stopSyncDrivers();
            return;
        }
        const data: SongListResponse = await res.json();
        clearTimeout(timeout);
        if (syncDisposed) return;

        if (!res.ok) {
            serviceError.value = data.msg || '服务暂不可用，请稍后重试';
            throw new Error(serviceError.value);
        }
        serviceError.value = '';
        songStateVersion++;
        const loadedUuid = data.list?.uuid || data.uuid || '';
        if (roomUuid.value !== loadedUuid) {
            roomUuid.value = loadedUuid;
            try { rememberRoom({ uuid: loadedUuid, roomId: roomId.value as string }); }
            catch { showToast('无法保存历史房间，请检查浏览器本地存储权限'); }
        }
        if (data.changed) {
            const oldQueued = [...queued.value];

            // 直接处理新的 SongLists 返回结构
            const lists = data.list;
            const queuedArr = lists.queued || [];
            const newQueuedSongsData = [...queuedArr];

            // sung 和 singing 独立赋值
            sung.value = lists.sung || [];
            singing.value = lists.singing || null;
            // 如果新数据就是空的，直接赋值并更新 Hash，跳过后续复杂的 LIS 计算
            if (lists.queued.length === 0) {
                queued.value = [];
                lastHash.value = data.hash || EMPTY_HASH;
                return;
            }

            // 计算 ID 映射（仅基于 queued）
            const oldIdMap = new Map<string, number>();
            oldQueued.forEach((s, i) => {
                if (!s.isDeleting) oldIdMap.set(s.id, i);
            });

            // 识别“主动移动”的 ID（仅考虑 queued）
            const source = newQueuedSongsData.map(s => oldIdMap.get(s.id) ?? -1);
            const lisIndices = new Set(getLISIndices(source));

            const activeMoveIds = new Set<string>();
            newQueuedSongsData.forEach((s, newIdx) => {
                const oldIdx = oldIdMap.get(s.id);
                if (oldIdx !== undefined && oldIdx !== newIdx && !lisIndices.has(newIdx)) {
                    activeMoveIds.add(s.id);
                }
            });

            // 让删除项和“改动项”一起执行退出动画（仅针对老的 queued）
            const newIdSet = new Set(newQueuedSongsData.map(s => s.id));
            oldQueued.forEach(s => {
                if (!newIdSet.has(s.id) || activeMoveIds.has(s.id)) {
                    s.isDeleting = true;
                }
            });

            // 队列应用完成后再允许补拉，避免旧动画回调覆盖下一次结果。
            await new Promise<void>(resolve => setTimeout(resolve, 350));
            if (syncDisposed) return;
            queued.value = newQueuedSongsData.map((s, newIdx) => {
                const oldIdx = oldIdMap.get(s.id);
                const isNew = oldIdx === undefined;
                const isActiveMove = activeMoveIds.has(s.id);
                const isAffected = !isNew && !isActiveMove && oldIdx !== newIdx;
                return {
                    ...s,
                    isMoved: isActiveMove,
                    isNew: (isNew || isActiveMove),
                    isAffected: isAffected
                };
            });
            lastHash.value = data.hash;
            const appliedQueue = queued.value;

            setTimeout(() => {
                appliedQueue.forEach(s => {
                    if (s.isNew) s.isNewActive = true;
                });
            }, 10);

            // 清理状态
            setTimeout(() => {
                appliedQueue.forEach(s => {
                    s.isNew = s.isAffected = s.isNewActive = false;
                });
            }, 600);
        }
    } finally {
        clearTimeout(timeout);
        if (syncAbortController === controller) syncAbortController = null;
    }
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
        // 因为 queueList 在 songs 的最前面，所以 newIndex 就是最终 index
        await commitOp({
            song: element, toIndex: newIndex
        });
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
            if (Object.keys(patch).length === 0 || await commitOp({ songId: song.id as Song['id'], patch }, editSongUrl)) {
                editingSong.value = null;
            }
            return;
        }

        // 待唱歌曲暂沿用 /api/songOperation，失败时回退本地修改
        const index = queued.value.findIndex(s => s.id === song.id);
        const oldData = { title: song.title, url: song.url };
        song.title = updatedData.title;
        song.url = updatedData.url;
        if (index !== -1 && !await commitOp({ song: song as Song, toIndex: index })) {
            song.title = oldData.title;
            song.url = oldData.url;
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

let socket: WebSocket | null = null;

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
    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'remote:command', ...message }));
        return;
    }
    fetch(`/api/remote/command?roomId=${encodeURIComponent(String(roomId.value ?? ''))}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
    }).catch(error => console.error('Remote Command Error:', error));
};
let pollingTimer: ReturnType<typeof setInterval> | undefined;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let pongTimer: ReturnType<typeof setTimeout> | undefined;
let recoverySyncTimer: ReturnType<typeof setTimeout> | undefined;
const WS_PING_INTERVAL = 20000;
const WS_PONG_TIMEOUT = 10000;

const clearHeartbeat = () => {
    clearInterval(pingTimer);
    clearTimeout(pongTimer);
    pingTimer = undefined;
    pongTimer = undefined;
};

const closeSocket = () => {
    clearHeartbeat();
    if (!socket) return;
    const ws = socket;
    socket = null;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    ws.close();
};

// 合并 pageshow、visibilitychange、online 和连接成功的相邻通知。
const requestRecoverySync = () => {
    if (syncDisposed || roomNotFound.value || recoverySyncTimer !== undefined) return;
    recoverySyncTimer = setTimeout(() => {
        recoverySyncTimer = undefined;
        if (syncDisposed || roomNotFound.value) return;
        requestSync();
        refreshRemoteApps();
    }, 100);
};

const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') requestRecoverySync();
};

// 停止所有同步
const stopSyncDrivers = () => {
    clearTimeout(recoverySyncTimer);
    recoverySyncTimer = undefined;
    syncPending = false;
    clearTimeout(syncRetryTimer);
    syncRetryTimer = undefined;
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    closeSocket();
    if (pollingTimer) {
        clearInterval(pollingTimer);
        pollingTimer = undefined;
        console.log("Interval HTTP disabled")
    }
};

// WebSocket
const initWebSocket = () => {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    if (syncDisposed || roomNotFound.value || !cfg.value.wsMode) return;
    closeSocket();
    const ws = new WebSocket(wsUrl);
    socket = ws;
    const isCurrent = () => socket === ws && !syncDisposed && !roomNotFound.value && cfg.value.wsMode;
    const reconnect = () => {
        if (!isCurrent()) return;
        closeSocket();
        currentSync.value = SyncStatus.OFFLINE;
        // 不等待失效连接的 close 事件，避免关闭握手阻塞重连。
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(initWebSocket, 3000);
    };
    currentSync.value = SyncStatus.WS_CONNECTING;
    console.log("WebSocket connecting...");

    ws.onopen = () => {
        if (!isCurrent()) return;
        currentSync.value = SyncStatus.WS_ONLINE;
        requestRecoverySync();
        console.log("WebSocket connected");
        pingTimer = setInterval(() => {
            if (!isCurrent() || pongTimer !== undefined) return;
            if (ws.readyState !== WebSocket.OPEN) return reconnect();
            pongTimer = setTimeout(() => {
                if (!isCurrent()) return;
                console.warn('WS pong 超时，3秒后尝试重连...');
                reconnect();
            }, WS_PONG_TIMEOUT);
            try {
                ws.send(JSON.stringify({ type: 'ping' }));
            } catch (err) {
                console.error('WS 心跳发送失败:', err);
                reconnect();
            }
        }, WS_PING_INTERVAL);
    };

    ws.onmessage = async (event) => {
        if (!isCurrent()) return;
        try {
            const data: RoomSocketMessage = JSON.parse(event.data);
            if (data.type === 'pong') {
                clearTimeout(pongTimer);
                pongTimer = undefined;
                return;
            }
            if (data.type === 'remote:apps') {
                refreshRemoteApps();
                return;
            }
            if (data.type === 'remote:state') {
                applyRemoteState(data);
                return;
            }
            // 请求期间保留通知，即使 Hash 等于当前本地值，返回中的快照也可能不同。
            if (data.type === 'UPDATE' && (updateInFlight || data.hash !== lastHash.value)) {
                requestSync();
            }
        } catch (e) {
            console.error("WS Message Error:", e);
        }
    };

    ws.onclose = () => {
        if (!isCurrent()) return;
        console.warn('WS 连接已断开，3秒后尝试重连...');
        reconnect();
    };

    ws.onerror = (err) => {
        if (!isCurrent()) return;
        showTransientStatus(SyncStatus.FAILED);
        console.error('WS 发生错误:', err);
        reconnect();
    };
};

// HTTP轮询
const initPolling = () => {
    if (pollingTimer) return;
    currentSync.value = SyncStatus.POLLING_IDLE;
    pollingTimer = setInterval(() => {
        // 轮询与推送共用串行调度
        requestSync();
    }, 5000);
    console.log("Interval HTTP enabled")
};

// 监听模式变化，切换驱动源
watch(() => cfg.value.wsMode, (isWS) => {
    if (roomNotFound.value) return;
    stopSyncDrivers();
    if (isWS) {
        initWebSocket();
    } else {
        initPolling();
    }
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
        const response = await fetch(`/api/createRoom?roomId=${encodeURIComponent(roomId.value)}`, { method: 'POST' });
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
        const response = await fetch(`api/roomExists?roomId=${encodeURIComponent(String(roomId.value ?? ''))}`);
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

    if (syncDisposed) return;
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', requestRecoverySync);
    window.addEventListener('online', requestRecoverySync);

    if (!cfg.value.nickname) showNicknameModal.value = true;

    // 首次进入：触发状态机拉取数据
    requestSync();

    // 根据模式启动对应的驱动
    if (cfg.value.wsMode) {
        initWebSocket();
    } else {
        initPolling();
    }
});

onUnmounted(() => {
    syncDisposed = true;
    syncAbortController?.abort();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', requestRecoverySync);
    window.removeEventListener('online', requestRecoverySync);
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
        @toggle-parts="toggleBilibiliParts"
        @select-result="addBilibiliSearchResult"
        @select-part="addBilibiliPart"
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
        @import="handleImportFile"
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
