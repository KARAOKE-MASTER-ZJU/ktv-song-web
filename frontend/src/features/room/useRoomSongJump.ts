import { ref, watch, type Ref } from "vue";
import { executeJump } from "@/features/bilibili/bilibiliLinks";
import type { RoomSettings } from "@/types";
import type { Song, SongDraft } from "@/types/song";

type SongJumpSettings = Pick<
  RoomSettings,
  "hostMode" | "skipJumpConfirmation" | "jumpMode"
>;

export function useRoomSongJump(
  singing: Readonly<Ref<Song | null>>,
  settings: Readonly<Ref<SongJumpSettings>>,
) {
  const pendingJumpUrl = ref<string | null>(null);
  const jumpSongTitle = ref("");
  const openLink = (url: string) => executeJump(url, settings.value.jumpMode);

  const goToLink = (song: SongDraft | null) => {
    if (song && song.url) {
      const url = song.url.trim();
      pendingJumpUrl.value = /^(?:https?|bilibili):\/\//i.test(url)
        ? url
        : `https://${url}`;
      jumpSongTitle.value = song.title;

      if (settings.value.skipJumpConfirmation) {
        confirmJump();
      }
    }
  };

  const confirmJump = () => {
    if (pendingJumpUrl.value) {
      openLink(pendingJumpUrl.value);
      pendingJumpUrl.value = null;
    }
  };

  watch(singing, (newSong, oldSong) => {
    if (
      settings.value.hostMode &&
      newSong &&
      (!oldSong || newSong.id !== oldSong.id)
    ) {
      console.log("主机模式：检测到切歌，正在自动跳转...", newSong.title);

      if (newSong.url) {
        // 主机模式下直接跳转，不弹窗确认
        // 为了保证稳定性，延迟 800ms 等待数据同步完成
        setTimeout(() => {
          window.location.href = newSong.url;
        }, 800);
      }
    }
  });

  return { pendingJumpUrl, jumpSongTitle, goToLink, confirmJump, openLink };
}
