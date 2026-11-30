import { ref, watch } from "vue";
import { handleAutoRecognize } from "@/features/bilibili/bilibiliLinks";
import type { ToastType } from "@/types";
import type { SongDraft } from "@/types/song";

interface ManualSongEntryOptions {
  enqueue: (draft: SongDraft) => Promise<boolean>;
  addFavorite: (draft: SongDraft) => Promise<boolean>;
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

  const submit = async () => {
    const { title, url } = draft.value;
    if (!title || !url) return;
    if (!isAddingToFavorites.value) {
      await enqueue({ title, url });
      return;
    }

    reset();
    try {
      const added = await addFavorite({ title, url });
      showToast(added ? "收藏成功" : "已在收藏中", "success");
    } catch (error) {
      console.error("Add Favorite Error:", error);
      showToast("收藏失败，请重试");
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
  };
}
