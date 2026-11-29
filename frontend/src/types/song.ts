export interface SongDraft {
    title: string;
    url: string;
}

export interface Song extends SongDraft {
    id: string;
    addedBy?: string;
}

export interface SongLists {
    queued: Song[];
    singing: Song | null;
    sung: Song[];
    uuid?: string;
    createdAt?: number;
    updatedAt?: number;
}

export interface QueueItem extends Song {
    isDeleting?: boolean;
    isNew?: boolean;
    isNewActive?: boolean;
    isMoved?: boolean;
    isTop?: boolean;
    isAffected?: boolean;
}

export interface QueueDragChange {
    moved?: { element: QueueItem; oldIndex: number; newIndex: number };
}

export interface FavoriteSong extends SongDraft {
    id: string | number;
}

export type SongPatch = Partial<SongDraft>;
export type QueueOperation = { song: Song & { state?: unknown }; toIndex: number };
export type EditSongOperation = { songId: Song['id']; patch: SongPatch; song?: never; toIndex?: never };

export type SongListResponse = (
    | { changed: true; list: SongLists; hash: string }
    | { changed: false; list?: never; hash: string }
    | { success: false; changed?: never; list?: never }
) & { uuid?: string; msg?: string };

export type SongMutationResponse =
    | { success: true; hash: string; song?: Song; msg?: never }
    | { success: false; code?: string; msg?: string };
