import { computed, ref, watch, type Ref } from 'vue';
import type { ToastType } from '../../types';
import type {
    EditSongOperation, QueueItem, QueueOperation, Song,
    SongDraft, SongLists, SongListResponse, SongMutationResponse, SongPatch,
} from '../../types/song';
import {
    requestAddSong, requestEditSong, requestQueueOperation, requestShuffle,
    requestSongList, requestSwitchSong, requestUndoSung,
    type RoomActionResponse, type RoomId, type SongDirection,
} from './roomApi';
import { EMPTY_LIST_HASH, getLISIndices, getSongListHash } from './songList';

type AddSongAttempt = { roomId: RoomId; song: Song };
type PlaylistSyncStatus = 'FETCHING' | 'SUCCESS' | 'FAILED';

interface RoomPlaylistOptions {
    roomId: Readonly<Ref<RoomId>>;
    roomNotFound: Readonly<Ref<boolean>>;
    isDragging: Readonly<Ref<boolean>>;
    isRefreshing: Readonly<Ref<boolean>>;
    onSyncStatus: (status: PlaylistSyncStatus) => void;
    onRoomNotFound: () => void;
    onServiceError: (message: string) => void;
    onRoomUuid: (uuid: string) => void;
    showToast: (message: string, type?: ToastType) => void;
}

const UpdateStatus = Object.freeze({
    IDLE: 0,
    WAITING: 1,
    FETCHING: 2
});

export function useRoomPlaylist({
    roomId, roomNotFound, isDragging, isRefreshing,
    onSyncStatus, onRoomNotFound, onServiceError, onRoomUuid, showToast,
}: RoomPlaylistOptions) {
    // 歌单状态，待唱项可带界面动画标记
    const queued = ref<QueueItem[]>([]);
    const singing = ref<Song | null>(null);
    const sung = ref<Song[]>([]);

    const lastHash = ref(EMPTY_LIST_HASH);
    let songStateVersion = 0;

    const queueList = computed({
        get: () => queued.value,
        set: (newList: QueueItem[]) => { queued.value = newList; }
    });
    const historyList = computed(() => sung.value);

    const updateStatus = ref<(typeof UpdateStatus)[keyof typeof UpdateStatus]>(UpdateStatus.IDLE);
    const allowUpdate = computed(() => !isDragging.value && !isRefreshing.value);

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
        onSyncStatus('FETCHING');
        let failed = false;

        try {
            await load();
            if (!syncDisposed && !roomNotFound.value) onSyncStatus('SUCCESS');
        } catch (e) {
            failed = true;
            if (!syncDisposed && !roomNotFound.value) {
                console.error(e);
                onSyncStatus('FAILED');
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

    const load = async () => {
        if (isDragging.value) return;
        if (roomNotFound.value) return;
        const controller = new AbortController();
        syncAbortController = controller;
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const res = await requestSongList(roomId.value, lastHash.value, controller.signal);
            if (syncDisposed) return;
            if (res.status === 404) {
                onRoomNotFound();
                return;
            }
            const data: SongListResponse = await res.json();
            clearTimeout(timeout);
            if (syncDisposed) return;

            if (!res.ok) {
                const message = data.msg || '服务暂不可用，请稍后重试';
                onServiceError(message);
                throw new Error(message);
            }
            onServiceError('');
            songStateVersion++;
            onRoomUuid(data.list?.uuid || data.uuid || '');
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
                    lastHash.value = data.hash || EMPTY_LIST_HASH;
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

    const commitOp = async (opData: QueueOperation | EditSongOperation) => {
        try {
            const res = opData.song
                ? await requestQueueOperation(roomId.value, lastHash.value, opData)
                : await requestEditSong(roomId.value, opData);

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
                lastHash.value = EMPTY_LIST_HASH; // 重置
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
        const hash = await getSongListHash(lists);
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

    const createUUId = () => {
        // randomUUID依赖安全上下文
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };

    const enqueueSong = async ({ title, url }: SongDraft, nickname: string, beforeSubmit: () => void) => {
        const rawUrl = (url || '').trim();
        if (!title || !rawUrl) return false;
        const content = { title, url: rawUrl, addedBy: nickname };
        const attempt = {
            roomId: roomId.value,
            rid: createUUId(),
            song: { id: createUUId(), ...content }
        };
        const expectedVersion = songStateVersion;
        beforeSubmit();
        try {
            const response = await requestAddSong(attempt.roomId, attempt.song, attempt.rid);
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
            return true;
        } catch (e) {
            console.error('Add Song Error:', e);
            if (!syncDisposed) showToast('添加结果未确认，请重试');
            return false;
        }
    };

    const removeSong = (songObj: QueueItem) => {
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
            const res = await requestUndoSung(roomId.value, lastHash.value, song.id);

            if (res.code === 'REJECT') {
                lastHash.value = EMPTY_LIST_HASH;
            }
            requestSync();
        } catch (e) {
            console.error('Undo Sung Error:', e);
            requestSync();
        }
    };

    let songSwitchPending = false;

    const switchSong = async (direction: SongDirection) => {
        if (songSwitchPending || syncDisposed || roomNotFound.value) return false;
        songSwitchPending = true;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await requestSwitchSong(roomId.value, direction, lastHash.value, controller.signal);
            const res: RoomActionResponse | null = await response.json().catch(() => null);
            if (!response.ok || !res) throw new Error('切歌失败');
            if (res.code === 'REJECT') {
                lastHash.value = EMPTY_LIST_HASH;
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

    const nextSong = () => switchSong('next');
    const prevSong = () => switchSong('prev');

    async function shuffleSongs() {
        try {
            const response = await requestShuffle(roomId.value);
            const result: RoomActionResponse = await response.json();
            if (result.success) {
                requestSync();
            }
        } catch (e) {
            console.error("Shuffle failed:", e);
        }
    }

    const reorderSong = (song: QueueItem, toIndex: number) => commitOp({ song, toIndex });

    const editCurrentSong = (songId: Song['id'], patch: SongPatch) => commitOp({ songId, patch });

    const editQueuedSong = (song: SongDraft & { id: string | number }, draft: SongDraft) => {
        const index = queued.value.findIndex(s => s.id === song.id);
        if (index === -1) return;

        // 先显示修改，提交失败时回退。
        const oldData = { title: song.title, url: song.url };
        song.title = draft.title;
        song.url = draft.url;

        return commitOp({ song: song as Song, toIndex: index }).then(success => {
            if (!success) {
                song.title = oldData.title;
                song.url = oldData.url;
            }
        });
    };

    const onServerUpdate = (hash: string) => {
        // 请求期间保留通知，即使 Hash 等于当前本地值，返回中的快照也可能不同。
        if (updateInFlight || hash !== lastHash.value) requestSync();
    };

    const clearPendingSync = () => {
        syncPending = false;
        clearTimeout(syncRetryTimer);
        syncRetryTimer = undefined;
    };

    const dispose = () => {
        syncDisposed = true;
        syncAbortController?.abort();
    };

    return {
        queueList, singing: computed(() => singing.value), historyList,
        requestSync, onServerUpdate, clearPendingSync, dispose, isDisposed: () => syncDisposed,
        enqueueSong, removeSong, moveToTop, reorderSong, editCurrentSong, editQueuedSong,
        undoSung, nextSong, prevSong, shuffleSongs,
    };
}
