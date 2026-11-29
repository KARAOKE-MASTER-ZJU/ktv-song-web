import type { QueueItem, Song } from '../../types/song';

const SNAPSHOT_EXIT_MS = 350;
const LOCAL_MOVE_EXIT_MS = 350;
const LOCAL_REMOVE_EXIT_MS = 400;
const ENTRY_START_MS = 10;
const ENTRY_CLEANUP_MS = 600;
const TOP_HIGHLIGHT_MS = 1200;

export function prepareQueueTransition(previous: readonly QueueItem[], next: readonly Song[]) {
    // 计算 ID 映射（仅基于 queued）
    const oldIdMap = new Map<string, number>();
    previous.forEach((s, i) => {
        if (!s.isDeleting) oldIdMap.set(s.id, i);
    });

    // 识别“主动移动”的 ID（仅考虑 queued）
    const source = next.map(s => oldIdMap.get(s.id) ?? -1);
    const lisIndices = new Set(getLISIndices(source));

    const activeMoveIds = new Set<string>();
    next.forEach((s, newIdx) => {
        const oldIdx = oldIdMap.get(s.id);
        if (oldIdx !== undefined && oldIdx !== newIdx && !lisIndices.has(newIdx)) {
            activeMoveIds.add(s.id);
        }
    });

    // 让删除项和“改动项”一起执行退出动画（仅针对老的 queued）
    const newIdSet = new Set(next.map(s => s.id));
    previous.forEach(s => {
        if (!newIdSet.has(s.id) || activeMoveIds.has(s.id)) {
            s.isDeleting = true;
        }
    });

    const createItems = () => next.map((s, newIdx) => {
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

    const exitFinished = new Promise<void>(resolve => setTimeout(resolve, SNAPSHOT_EXIT_MS));
    return { exitFinished, createItems };
}

export function animateQueueEntry(appliedQueue: readonly QueueItem[]) {
    setTimeout(() => {
        appliedQueue.forEach(s => {
            if (s.isNew) s.isNewActive = true;
        });
    }, ENTRY_START_MS);

    // 清理状态
    setTimeout(() => {
        appliedQueue.forEach(s => {
            s.isNew = s.isAffected = s.isNewActive = false;
        });
    }, ENTRY_CLEANUP_MS);
}

export function afterQueueItemExit(item: QueueItem, action: 'remove' | 'move', apply: () => void | Promise<void>) {
    item.isDeleting = true;
    setTimeout(apply, action === 'remove' ? LOCAL_REMOVE_EXIT_MS : LOCAL_MOVE_EXIT_MS);
}

export function prepareTopEntry(item: QueueItem) {
    item.isDeleting = false;
    item.isNew = true;
}

export function animateTopEntry(item: QueueItem, success: boolean) {
    setTimeout(() => {
        item.isNewActive = true;
    }, ENTRY_START_MS);

    if (!success) return;
    setTimeout(() => {
        item.isNew = false;
        item.isNewActive = false;
        item.isTop = true;
        setTimeout(() => {
            item.isTop = false;
        }, TOP_HIGHLIGHT_MS);
    }, ENTRY_CLEANUP_MS);
}

// 获取最长递增子序列的索引下标
function getLISIndices(arr: number[]) {
    const p = arr.slice();
    const result = [0];
    let i: number, j: number, u: number, v: number, c: number;
    const len = arr.length;
    for (i = 0; i < len; i++) {
        const arrI = arr[i];
        if (arrI !== -1) {
            j = result[result.length - 1];
            if (arr[j] < arrI) {
                p[i] = j;
                result.push(i);
                continue;
            }
            u = 0;
            v = result.length - 1;
            while (u < v) {
                c = (u + v) >> 1;
                if (arr[result[c]] < arrI) u = c + 1;
                else v = c;
            }
            if (arrI < arr[result[u]]) {
                if (u > 0) p[i] = result[u - 1];
                result[u] = i;
            }
        }
    }
    u = result.length;
    v = result[u - 1];
    while (u-- > 0) {
        result[u] = v;
        v = p[v];
    }
    return result;
}
