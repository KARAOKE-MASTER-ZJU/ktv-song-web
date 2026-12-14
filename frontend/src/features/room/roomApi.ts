import type {
  EditSongOperation,
  InsertMode,
  QueueOperation,
  Song,
  SongMutationResponse,
} from "@/types/song";

export type RoomId = string | null | readonly (string | null)[] | undefined;
export type SongDirection = "next" | "prev";
export type RoomActionResponse = {
  success: boolean;
  code?: string;
  msg?: string;
};

const jsonHeaders = { "Content-Type": "application/json" };

export function requestRoomCreation(roomId: string) {
  return fetch(`/api/createRoom?roomId=${encodeURIComponent(roomId)}`, {
    method: "POST",
  });
}

export function requestRoomExists(roomId: RoomId) {
  return fetch(
    `api/roomExists?roomId=${encodeURIComponent(String(roomId ?? ""))}`,
  );
}

export function requestSongList(
  roomId: RoomId,
  lastHash: string,
  signal: AbortSignal,
) {
  return fetch(`api/songListInfo?roomId=${roomId}&lastHash=${lastHash}`, {
    signal,
    cache: "no-store",
  });
}

export function requestAddSong(
  roomId: RoomId,
  song: Song,
  requestId: string,
  insertMode?: InsertMode,
) {
  return fetch(`api/addSong?roomId=${encodeURIComponent(String(roomId))}`, {
    method: "POST",
    headers: { ...jsonHeaders, "request-id": requestId },
    body: JSON.stringify({ song, insertMode }),
  });
}

export function requestQueueOperation(
  roomId: RoomId,
  lastHash: string,
  { song, toIndex }: QueueOperation,
): Promise<SongMutationResponse> {
  // 只按 ID 移动或删除，歌曲内容以服务端为准；修改内容走 requestEditSong
  return fetch(`api/songOperation?roomId=${roomId}`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({
      idArrayHash: lastHash,
      toIndex,
      song: { id: song.id },
    }),
  }).then((response) => response.json());
}

export function requestEditSong(
  roomId: RoomId,
  operation: EditSongOperation,
): Promise<SongMutationResponse> {
  return fetch(`api/editSong?roomId=${roomId}`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(operation),
  }).then((response) => response.json());
}

export function requestUndoSung(
  roomId: RoomId,
  lastHash: string,
  songId: Song["id"],
): Promise<RoomActionResponse> {
  return fetch(`api/undoSung?roomId=${roomId}`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ idArrayHash: lastHash, songId }),
  }).then((response) => response.json());
}

export function requestSwitchSong(
  roomId: RoomId,
  direction: SongDirection,
  lastHash: string,
  signal: AbortSignal,
) {
  return fetch(
    `api/${direction}Song?roomId=${encodeURIComponent(String(roomId ?? ""))}`,
    {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ idArrayHash: lastHash }),
      signal,
    },
  );
}

export function requestShuffle(roomId: RoomId) {
  return fetch(`api/shuffle?roomId=${roomId}`, { method: "POST" });
}
