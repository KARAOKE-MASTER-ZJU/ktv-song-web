import { ref } from "vue";
import type { useRoomPlaylist } from "@/features/room/useRoomPlaylist";
import type { FavoriteSong, Song, SongDraft, SongPatch } from "@/types/song";

type EditableSong = Song | FavoriteSong;
type RoomSongEditOptions = Pick<
  ReturnType<typeof useRoomPlaylist>,
  "singing" | "editCurrentSong" | "editQueuedSong"
>;

export function useRoomSongEdit({
  singing,
  editCurrentSong,
  editQueuedSong,
}: RoomSongEditOptions) {
  const editingSong = ref<EditableSong | null>(null);
  let isEditingCurrentSong = false;
  let saving = false;
  let originalDraft: SongDraft = { title: "", url: "" };

  const startEdit = (song: EditableSong) => {
    if (!song || saving) return;
    editingSong.value = song;
    isEditingCurrentSong = song === singing.value;
    originalDraft = { title: song.title, url: song.url };
  };

  const saveEdit = async (updatedData: SongDraft) => {
    if (saving || !updatedData || !updatedData.title || !updatedData.url)
      return;

    const song = editingSong.value;
    if (!song) return;
    saving = true;

    try {
      if (isEditingCurrentSong) {
        // 当前歌曲只提交改动字段，避免覆盖其他人同时修改的标题或链接。
        const patch: SongPatch = {};
        for (const field of ["title", "url"] as const) {
          if (updatedData[field] !== originalDraft[field])
            patch[field] = updatedData[field];
        }
        if (
          Object.keys(patch).length === 0 ||
          (await editCurrentSong(song.id as Song["id"], patch))
        ) {
          editingSong.value = null;
        }
        return;
      }

      const pending = editQueuedSong(song, updatedData);
      if (pending) {
        await pending;
      } else {
        // 收藏和已唱歌曲沿用本地编辑。
        song.title = updatedData.title;
        song.url = updatedData.url;
      }
      editingSong.value = null;
    } finally {
      saving = false;
    }
  };

  return { editingSong, startEdit, saveEdit };
}
