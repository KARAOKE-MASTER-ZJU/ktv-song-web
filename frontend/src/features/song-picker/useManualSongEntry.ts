import { ref, watch } from "vue";
import { handleAutoRecognize } from "@/features/bilibili/bilibiliLinks";
import type { ToastType } from "@/types";
import type { SongDraft } from "@/types/song";

interface ManualSongEntryOptions {
  enqueue: (draft: SongDraft) => Promise<boolean>;
  addFavorite: (draft: SongDraft) => Promise<boolean | null>;
  showToast: (message: string, type?: ToastType) => void;
  onReset: (reason: "close" | "submit") => void;
}

export function useManualSongEntry({
  enqueue,
  addFavorite,
  showToast,
  onReset,
}: ManualSongEntryOptions) {
  const open = ref(false);
  const isAddingToFavorites = ref(false);
  const autoInput = ref("");
  const draft = ref<SongDraft>({ title: "", url: "" });

  const clearDraft = () => {
    autoInput.value = "";
    draft.value = { title: "", url: "" };
  };

  watch(open, (visible) => {
    if (visible) return;
    onReset("close");
    clearDraft();
    isAddingToFavorites.value = false;
  });

  const recognize = (value: string) => handleAutoRecognize(value, draft.value);

  const reset = () => {
    open.value = false;
    isAddingToFavorites.value = false;
    clearDraft();
    onReset("submit");
  };

  const submitFavorite = async (song: SongDraft) => {
    reset();
    try {
      const added = await addFavorite(song);
      if (added === null) return;
      showToast(added ? "已加入收藏草稿" : "草稿中已有这首歌", "success");
    } catch (error) {
      console.error("Add Favorite Error:", error);
      showToast("添加到收藏草稿失败，请重试");
    }
  };

  const submit = async () => {
    const { title, url } = draft.value;
    if (!title || !url) return;
    if (isAddingToFavorites.value) {
      await submitFavorite({ title, url });
    } else {
      await enqueue({ title, url });
    }
  };

  return {
    open,
    isAddingToFavorites,
    autoInput,
    draft,
    recognize,
    reset,
    submit,
    submitFavorite,
  };
}
