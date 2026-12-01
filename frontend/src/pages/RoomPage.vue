<script setup lang="ts">
import { ref, computed } from "vue";
import ShuffleConfirmModal from "@/modals/ShuffleConfirmModal.vue";
import SettingsModal from "@/modals/SettingsModal.vue";
import JumpConfirmModal from "@/features/room/JumpConfirmModal.vue";
import DeleteConfirmModal from "@/modals/DeleteConfirmModal.vue";
import EditSongModal from "@/features/room/EditSongModal.vue";
import AddSongModal from "@/features/song-picker/AddSongModal.vue";
import { useManualSongEntry } from "@/features/song-picker/useManualSongEntry";
import BilibiliSearchModal from "@/modals/BilibiliSearchModal.vue";
import NicknameModal from "@/modals/NicknameModal.vue";
import BottomNav from "@/modals/BottomNav.vue";
import Toast from "@/components/Toast.vue";
import SongLibraryPage from "@/features/library/SongLibraryPage.vue";
import RemoteControlPage from "@/components/RemoteControlPage.vue";
import { useRoomRemote } from "@/features/remote/useRoomRemote";
import { useBilibiliSearch } from "@/features/bilibili/useBilibiliSearch";
import FavoritesModal from "@/features/favorites/FavoritesModal.vue";
import { useFavorites } from "@/features/favorites/useFavorites";
import { parseBilibiliShortLink } from "@/features/bilibili/bilibiliLinks";
import PlaylistControlSection from "@/features/room/PlaylistControlSection.vue";
import RoomHeader from "@/features/room/RoomHeader.vue";
import RoomUnavailableModal from "@/features/room/RoomUnavailableModal.vue";
import { useRoomPlaylist } from "@/features/room/useRoomPlaylist";
import { useRoomConnection } from "@/features/room/useRoomConnection";
import { useRoomSession } from "@/features/room/useRoomSession";
import { useRoomSettings } from "@/features/room/useRoomSettings";
import { useRoomSongEdit } from "@/features/room/useRoomSongEdit";
import { useRoomSongJump } from "@/features/room/useRoomSongJump";

import type { RoomPage, RoomSyncStatus, ToastType } from "@/types";
import type { QueueDragChange, QueueItem, SongDraft } from "@/types/song";

const session = useRoomSession((message) => showToast(message));
const {
  roomId,
  roomUuid,
  roomNotFound,
  createRoomLoading,
  createRoomError,
  serviceError,
  backHome,
  createMissingRoom,
} = session;

const settings = useRoomSettings();

// 控制页面元素的变量
const activePage = ref<RoomPage>("control");
const isDragging = ref(false);
const deletingSong = ref<QueueItem | null>(null);
const showNicknameModal = ref(false);
const showShuffleConfirm = ref(false);
const showSettings = ref(false);
const showBiliSearchModal = ref(false);
const {
  apps: remoteApps,
  error: remoteAppsError,
  refresh: refreshRemoteApps,
  selectedAppId: remoteAppId,
  playback: remotePlayback,
  onNotice: onRemoteNotice,
  sendCommand: sendRemoteCommand,
} = useRoomRemote({
  roomId,
  enabled: computed(() => activePage.value === "remote" && !roomNotFound.value),
  polling: computed(() => !settings.value.wsMode),
  sendViaSocket: (message) => connection.send(message),
});
const currentSync = ref<RoomSyncStatus>("WS_CONNECTING");

// 临时变量
const tempNickname = ref<string | null>("");
// const fileInput = ref(null);
const isRefreshing = ref(false);

const {
  favorites,
  draftOpen: showFavoritesModal,
  draftBusy: favoritesDraftBusy,
  draftFavorites,
  editingFavorite,
  searchQuery: favSearchQuery,
  filteredFavorites,
  isFavorited,
  toggleFavorite,
  openDraft: openFavorites,
  cancelDraft: cancelFavorites,
  saveDraft: saveFavorites,
  editDraftSong: editFavorite,
  saveDraftSong: saveFavoriteEdit,
  removeFromDraft: removeFavorite,
  addFromDraft: addFavoriteFromDraft,
  exportDraft: exportFavorites,
  importToDraft: importFavorites,
} = useFavorites(parseBilibiliShortLink);

const {
  keyword: biliSearchKeyword,
  loading: biliSearchLoading,
  results: biliSearchResults,
  expandedBvid,
  reset: resetBilibiliSearch,
  search: searchBilibiliSongs,
  selectResult: addBilibiliSearchResult,
  selectPart: addBilibiliPart,
  toggleParts: toggleBilibiliParts,
  preview: previewBilibiliSearchResult,
} = useBilibiliSearch({
  enqueue: async (draft): Promise<boolean> => {
    if (!isAddingToFavorites.value) return enqueueSong(draft);
    showBiliSearchModal.value = false;
    await submitFavoriteEntry(draft);
    return false;
  },
  instrumentalWarningEnabled: (): boolean =>
    !isAddingToFavorites.value &&
    settings.value.bilibiliInstrumentalWarning !== false,
  openPreview: (url) => openSongLink(url),
  onResults: () => {
    if (showAddModal.value) showBiliSearchModal.value = true;
  },
});

// 辅助函数：显示瞬时状态并恢复
const showTransientStatus = (status: RoomSyncStatus, delay = 1000) => {
  currentSync.value = status;
  setTimeout(() => {
    // 根据当前模式恢复基础状态
    if (settings.value.wsMode) {
      currentSync.value = connection.isSocketOpen()
        ? "WS_ONLINE"
        : "WS_CONNECTING";
    } else {
      currentSync.value = "POLLING_IDLE";
    }
  }, delay);
};

// 全局操作提示
const toastMsg = ref("");
const toastType = ref<ToastType>("error");
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const showToast = (msg: string, type: ToastType = "error") => {
  toastMsg.value = msg;
  toastType.value = type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg.value = "";
  }, 2500);
};

const {
  open: showAddModal,
  isAddingToFavorites,
  autoInput,
  draft: form,
  recognize: recognizeSongShare,
  reset: resetSongEntry,
  submit: submitSongEntry,
  submitFavorite: submitFavoriteEntry,
} = useManualSongEntry({
  enqueue: (draft) => enqueueSong(draft),
  addFavorite: addFavoriteFromDraft,
  showToast,
  onReset: (reason) =>
    resetBilibiliSearch({ clearLoading: reason === "close" }),
});

const playlist = useRoomPlaylist({
  roomId,
  roomNotFound,
  isDragging,
  isRefreshing,
  onSyncStatus: (status) => {
    if (status === "FETCHING") currentSync.value = status;
    else showTransientStatus(status);
  },
  onRoomNotFound: () => markRoomNotFound(),
  onServiceError: session.setServiceError,
  onRoomUuid: session.recordRoom,
  showToast,
});
const {
  queueList,
  singing,
  historyList,
  requestSync,
  moveToTop,
  undoSung,
  nextSong,
  prevSong,
} = playlist;
const { editingSong, startEdit, saveEdit } = useRoomSongEdit(playlist);

const {
  pendingJumpUrl,
  jumpSongTitle,
  goToLink,
  confirmJump,
  openLink: openSongLink,
} = useRoomSongJump(singing, settings);

const enqueueSong = (draft: SongDraft) =>
  playlist.enqueueSong(draft, settings.value.nickname, {
    beforeSubmit: () => {
      showBiliSearchModal.value = false;
      resetSongEntry();
    },
  });

const enqueueLibrarySong = (draft: SongDraft, notify: boolean) =>
  playlist.enqueueSong(draft, settings.value.nickname, { notify });

// 点击垃圾桶图标，仅记录要删除的对象并显示弹窗
const remove = (songObj: QueueItem) => {
  deletingSong.value = songObj;
};

// 用户在弹窗点击“确认移除”
const confirmDelete = async () => {
  const songObj = deletingSong.value;
  if (!songObj) return;

  deletingSong.value = null;
  playlist.removeSong(songObj);
};

const shuffleSongs = () => {
  showShuffleConfirm.value = false;
  return playlist.shuffleSongs();
};

const onDragChange = async (evt: QueueDragChange) => {
  isDragging.value = false;
  if (evt.moved) {
    const { element, newIndex } = evt.moved;
    await playlist.reorderSong(element, newIndex);
  }
};

const handleRefresh = async () => {
  if (isRefreshing.value) return; // 防止连续点击

  isRefreshing.value = true;

  // 执行原有的 load 逻辑
  requestSync();

  // 动画结束后重置状态
  setTimeout(() => {
    isRefreshing.value = false;
  }, 600);
};

const saveNickname = () => {
  if (tempNickname.value?.trim()) {
    settings.value.nickname = tempNickname.value.trim();
    tempNickname.value = null;
    showNicknameModal.value = false;
  }
};

const connection = useRoomConnection({
  roomId: String(roomId.value),
  nickname: settings.value.nickname,
  isActive: () => !playlist.isDisposed() && !roomNotFound.value,
  isWebSocketMode: () => settings.value.wsMode,
  onStatus: (status) => {
    currentSync.value = status;
  },
  onSocketError: () => showTransientStatus("FAILED"),
  onPoll: requestSync,
  onRecovery: () => {
    requestSync();
    refreshRemoteApps();
  },
  onNotice: (data) => {
    if (data.type === "UPDATE") playlist.onServerUpdate(data.hash);
    else onRemoteNotice(data);
  },
});

const markRoomNotFound = session.bindSync({
  playlist,
  connection,
  isWebSocketMode: () => settings.value.wsMode,
  onEntry: () => {
    if (!settings.value.nickname) showNicknameModal.value = true;
  },
});
</script>

<template>
  <div
    class="brand-theme room-page"
    :class="{ 'room-library-active': activePage === 'library' }"
  >
    <p
      v-if="serviceError"
      role="alert"
      class="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-600"
    >
      {{ serviceError }}
    </p>

    <RoomUnavailableModal
      :open="roomNotFound"
      :room-id="roomId"
      :creating="createRoomLoading"
      :error="createRoomError"
      @create="createMissingRoom"
      @back="backHome"
    />

    <RoomHeader
      v-show="activePage === 'control'"
      v-model:host-mode="settings.hostMode"
      :room-id="roomId"
      :room-uuid="roomUuid"
      :sync-status="currentSync"
      @go-home="backHome"
      @open-favorites="openFavorites"
      @open-settings="showSettings = true"
    />

    <PlaylistControlSection
      :active="activePage === 'control'"
      :is-refreshing="isRefreshing"
      v-model:queue-list="queueList"
      v-model:dragging="isDragging"
      :singing="singing"
      :history-list="historyList"
      :is-favorited="isFavorited"
      @drag-change="onDragChange"
      @go-to="goToLink"
      @toggle-favorite="toggleFavorite"
      @move-top="moveToTop"
      @edit="startEdit"
      @remove="remove"
      @undo="undoSung"
      @re-add="enqueueSong"
      @refresh="handleRefresh"
      @add="showAddModal = true"
      @prev="prevSong"
      @next="nextSong"
      @shuffle="showShuffleConfirm = true"
    />

    <RemoteControlPage
      v-show="activePage === 'remote'"
      v-model:app-id="remoteAppId"
      :song="singing"
      :apps="remoteApps"
      :room-id="(roomId || '') as string"
      :playback="remotePlayback"
      :apps-error="remoteAppsError"
      @previous="prevSong"
      @next="nextSong"
      @refresh-apps="refreshRemoteApps"
      @command="sendRemoteCommand"
    />

    <SongLibraryPage
      v-if="!roomNotFound"
      v-show="activePage === 'library'"
      :singing="singing"
      :queue="queueList"
      :favorites="favorites"
      :enqueue="enqueueLibrarySong"
      :instrumental-warning-enabled="settings.bilibiliInstrumentalWarning"
      :open-preview="openSongLink"
      @manage-favorites="openFavorites"
      @preview-favorite="goToLink"
    />

    <NicknameModal
      v-model="showNicknameModal"
      v-model:tempNickname="tempNickname"
      :has-nickname="!!settings.nickname"
      @save="saveNickname"
    />

    <AddSongModal
      v-model="showAddModal"
      v-model:isAddingToFavorites="isAddingToFavorites"
      v-model:searchKeyword="biliSearchKeyword"
      v-model:autoInput="autoInput"
      v-model:form="form"
      :search-loading="biliSearchLoading"
      @auto-recognize="recognizeSongShare"
      @search="searchBilibiliSongs"
      @submit="submitSongEntry"
    />

    <BilibiliSearchModal
      v-model="showBiliSearchModal"
      v-model:searchKeyword="biliSearchKeyword"
      :search-loading="biliSearchLoading"
      :search-results="biliSearchResults"
      :expanded-bvid="expandedBvid"
      :collecting="isAddingToFavorites"
      @search="searchBilibiliSongs"
      @toggle-parts="toggleBilibiliParts"
      @select-result="addBilibiliSearchResult"
      @select-part="addBilibiliPart"
      @preview="previewBilibiliSearchResult"
    />

    <EditSongModal v-model="editingSong" @save="saveEdit" />
    <EditSongModal v-model="editingFavorite" @save="saveFavoriteEdit" />

    <DeleteConfirmModal v-model="deletingSong" @confirm="confirmDelete" />

    <JumpConfirmModal
      v-model="pendingJumpUrl"
      :song-title="jumpSongTitle"
      @confirm="confirmJump"
    />

    <FavoritesModal
      :model-value="showFavoritesModal"
      v-model:searchQuery="favSearchQuery"
      :favorites="draftFavorites"
      :filteredFavorites="filteredFavorites"
      :busy="favoritesDraftBusy"
      @update:model-value="cancelFavorites"
      @confirm="saveFavorites"
      @add-new="
        isAddingToFavorites = true;
        editingSong = null;
        showAddModal = true;
      "
      @edit="editFavorite"
      @remove="removeFavorite"
      @enqueue="enqueueSong"
      @export="exportFavorites"
      @import="importFavorites"
      @go-to="goToLink"
    />

    <SettingsModal v-model="showSettings" v-model:cfg="settings" />

    <ShuffleConfirmModal v-model="showShuffleConfirm" @confirm="shuffleSongs" />

    <!-- 全局操作提示 -->
    <Toast :message="toastMsg" :type="toastType" />

    <BottomNav v-model="activePage" />

    <div
      v-if="activePage !== 'library'"
      class="bottom-controls-spacer"
      :class="{ 'bottom-controls-spacer-compact': activePage !== 'control' }"
      aria-hidden="true"
    ></div>
  </div>
</template>
<style scoped>
.room-page {
  --room-nav-height: calc(65px + env(safe-area-inset-bottom, 0px));
}

.room-library-active {
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--room-nav-height));
}

:global(body:has(.room-library-active)) {
  padding: 0;
}

.bottom-controls-spacer {
  height: calc(180px + env(safe-area-inset-bottom, 0px));
}

.bottom-controls-spacer-compact {
  height: calc(88px + env(safe-area-inset-bottom, 0px));
}
</style>
