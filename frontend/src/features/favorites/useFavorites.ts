import { computed, readonly, ref, watch } from "vue";
import type { FavoriteSong, SongDraft } from "@/types/song";

type FavoriteDraft = {
  songs: FavoriteSong[];
  pending: number;
};

const createFavorite = ({ title, url }: SongDraft): FavoriteSong => ({
  id: "fav-" + Math.random().toString(36).slice(2, 11),
  title,
  url,
});

const isSongDraft = (value: unknown): value is SongDraft => {
  if (!value || typeof value !== "object") return false;
  const song = value as Partial<SongDraft>;
  return (
    typeof song.title === "string" &&
    !!song.title &&
    typeof song.url === "string" &&
    !!song.url
  );
};

export function useFavorites(
  parseLink: (url: string) => Promise<string | undefined>,
) {
  const favorites = ref<FavoriteSong[]>(
    JSON.parse(localStorage.getItem("ktv_favorites") || "[]"),
  );
  const draft = ref<FavoriteDraft | null>(null);
  const editingFavorite = ref<FavoriteSong | null>(null);
  const searchQuery = ref("");
  const draftOpen = computed(() => draft.value !== null);
  const draftBusy = computed(() => (draft.value?.pending ?? 0) > 0);
  const draftFavorites = computed(() => draft.value?.songs ?? []);

  const filteredFavorites = computed(() => {
    if (!searchQuery.value.trim()) return draftFavorites.value;
    const query = searchQuery.value.toLowerCase();
    return draftFavorites.value.filter(
      (fav) =>
        fav.title.toLowerCase().includes(query) ||
        fav.url.toLowerCase().includes(query),
    );
  });

  watch(
    favorites,
    (val) => localStorage.setItem("ktv_favorites", JSON.stringify(val)),
    { deep: true },
  );

  const openDraft = () => {
    if (draft.value) return;
    draft.value = {
      songs: favorites.value.map((song) => ({ ...song })),
      pending: 0,
    };
  };

  const cancelDraft = () => {
    editingFavorite.value = null;
    draft.value = null;
  };

  const saveDraft = () => {
    const session = draft.value;
    if (!session || session.pending > 0) return;
    favorites.value = session.songs;
    cancelDraft();
  };

  const isFavorited = (song: Pick<SongDraft, "url">) => {
    return favorites.value.some((f) => f.url === song.url);
  };

  const toggleFavorite = (song: SongDraft) => {
    const index = favorites.value.findIndex((f) => f.url === song.url);
    if (index > -1) {
      favorites.value.splice(index, 1);
    } else {
      favorites.value.push(createFavorite(song));
    }
  };

  const editDraftSong = (song: FavoriteSong) => {
    if (draft.value?.songs.includes(song)) editingFavorite.value = song;
  };

  const saveDraftSong = ({ title, url }: SongDraft) => {
    const song = editingFavorite.value;
    if (!song || !draft.value?.songs.includes(song) || !title || !url) return;
    Object.assign(song, { title, url });
    editingFavorite.value = null;
  };

  const removeFromDraft = (song: FavoriteSong) => {
    const items = draft.value?.songs;
    if (!items) return;
    const index = items.indexOf(song);
    if (index !== -1) items.splice(index, 1);
  };

  const addFromDraft = async ({ title, url }: SongDraft) => {
    const session = draft.value;
    if (!session) return null;

    session.pending++;
    try {
      const parsedUrl = await parseLink(url);
      if (draft.value !== session) return null;
      if (parsedUrl === undefined) throw new Error("未返回歌曲链接");
      if (session.songs.some((song) => song.url === parsedUrl)) return false;
      session.songs.push(createFavorite({ title, url: parsedUrl }));
      return true;
    } catch (error) {
      if (draft.value !== session) return null;
      throw error;
    } finally {
      session.pending--;
    }
  };

  const exportDraft = () => {
    const session = draft.value;
    if (!session || session.pending > 0 || !session.songs.length) return;
    const dataStr = JSON.stringify(session.songs, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      "ktv_favorites_" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const importToDraft = async (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const session = draft.value;
    if (!file || !session) return;
    input.value = "";

    session.pending++;
    try {
      const imported: unknown = JSON.parse(await file.text());
      if (draft.value !== session) return;
      if (!Array.isArray(imported)) {
        alert("无效的 JSON 格式：应为数组");
        return;
      }

      const urls = new Set(session.songs.map((song) => song.url));
      const newItems: FavoriteSong[] = [];
      for (const item of imported) {
        if (!isSongDraft(item) || urls.has(item.url)) continue;
        urls.add(item.url);
        newItems.push(createFavorite(item));
      }
      if (newItems.length > 0) {
        session.songs.push(...newItems);
        alert("已导入 " + newItems.length + " 首歌曲到收藏草稿");
      } else {
        alert("没有发现新的歌曲或文件格式不正确");
      }
    } catch (error) {
      if (draft.value !== session) return;
      console.error(error);
      alert("解析 JSON 失败");
    } finally {
      session.pending--;
    }
  };

  return {
    favorites: readonly(favorites),
    draftOpen,
    draftBusy,
    draftFavorites,
    editingFavorite,
    searchQuery,
    filteredFavorites,
    isFavorited,
    toggleFavorite,
    openDraft,
    cancelDraft,
    saveDraft,
    editDraftSong,
    saveDraftSong,
    removeFromDraft,
    addFromDraft,
    exportDraft,
    importToDraft,
  };
}
