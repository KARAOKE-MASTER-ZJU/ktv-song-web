export interface SongDraft {
  title: string;
  url: string;
}

export interface Song extends SongDraft {
  id: string;
  addedBy?: string;
  addedAt?: number;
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
export type QueueOperation = {
  song: Pick<Song, "id">;
  toIndex: number;
};
export type EditSongOperation = {
  songId: Song["id"];
  patch: SongPatch;
  song?: never;
  toIndex?: never;
};

export type SongListResponse = (
  | { changed: true; list: SongLists; hash: string }
  | { changed: false; list?: never; hash: string }
  | { success: false; changed?: never; list?: never }
) & { uuid?: string; msg?: string };

/** rotation 轮流插入，tail 加到末尾 */
export type InsertMode = "rotation" | "tail";

export type SongMutationResponse =
  | {
      success: true;
      hash: string;
      song?: Song;
      /** 新加歌曲在待唱中的位置，由服务端按加歌方式决定 */
      index?: number;
      msg?: never;
    }
  | { success: false; code?: string; msg?: string };
