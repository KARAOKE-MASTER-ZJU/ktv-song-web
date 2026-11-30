import { onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import {
  requestRoomCreation,
  requestRoomExists,
} from "@/features/room/roomApi";
import { rememberRoom } from "@/features/room/roomHistory";
import type { useRoomConnection } from "@/features/room/useRoomConnection";
import type { useRoomPlaylist } from "@/features/room/useRoomPlaylist";
import type { CreateRoomResponse, RoomExistsResponse } from "@/types";

interface RoomSessionSync {
  playlist: Pick<
    ReturnType<typeof useRoomPlaylist>,
    "requestSync" | "clearPendingSync" | "isDisposed" | "dispose"
  >;
  connection: Pick<
    ReturnType<typeof useRoomConnection>,
    "start" | "stop" | "listenForRecovery" | "stopListeningForRecovery"
  >;
  isWebSocketMode: () => boolean;
  onEntry: () => void;
}

export function useRoomSession(onHistoryError: (message: string) => void) {
  const route = useRoute();
  const roomIdFromUrl = route.query.roomId;
  const roomId = ref(roomIdFromUrl);
  const roomUuid = ref("");

  watch(
    () => route.query.roomId,
    (newRoomId) => {
      roomId.value = newRoomId;
    },
    { immediate: true },
  );

  watch(
    roomId,
    (newRoomId) => {
      document.title = newRoomId ? `karalive 房间 ${newRoomId}` : "karalive";
    },
    { immediate: true },
  );

  const roomNotFound = ref(false);
  const createRoomLoading = ref(false);
  const createRoomError = ref("");
  const serviceError = ref("");

  const setServiceError = (message: string) => {
    serviceError.value = message;
  };

  const recordRoom = (uuid: string) => {
    if (roomUuid.value === uuid) return;
    roomUuid.value = uuid;
    try {
      rememberRoom({ uuid, roomId: roomId.value as string });
    } catch {
      onHistoryError("无法保存历史房间，请检查浏览器本地存储权限");
    }
  };

  const backHome = () => {
    window.location.href = "./";
  };

  const createMissingRoom = async () => {
    if (createRoomLoading.value) return;
    createRoomError.value = "";
    if (typeof roomId.value !== "string" || !roomId.value.trim()) {
      createRoomError.value = "房间号无效，请返回首页输入房间号";
      return;
    }
    createRoomLoading.value = true;
    try {
      const response = await requestRoomCreation(roomId.value);
      const data: CreateRoomResponse | null = await response
        .json()
        .catch(() => null);
      if (!response.ok || !data) {
        createRoomError.value = data?.msg || "服务暂不可用，请稍后重试";
      } else if (data.success) {
        // 重新执行房间初始化，启动歌单同步、连接和昵称设置。
        window.location.reload();
      } else if (data.msg === "房间已存在") {
        createRoomError.value =
          "该房间号已被占用，请返回首页更换房间号或加入已有房间";
      } else {
        createRoomError.value = data.msg || "创建房间失败，请重试";
      }
    } catch (e) {
      console.error("Create Room Error:", e);
      createRoomError.value = "无法连接服务器，请检查网络后重试";
    } finally {
      createRoomLoading.value = false;
    }
  };

  function bindSync({
    playlist,
    connection,
    isWebSocketMode,
    onEntry,
  }: RoomSessionSync) {
    const stopSyncDrivers = () => {
      playlist.clearPendingSync();
      connection.stop();
    };

    // 监听模式变化，切换驱动源
    watch(isWebSocketMode, () => {
      if (roomNotFound.value) return;
      stopSyncDrivers();
      connection.start();
    });

    onMounted(async () => {
      // 房间存在性校验：不存在则进入“房间不存在”全屏状态
      try {
        const response = await requestRoomExists(roomId.value);
        const res: RoomExistsResponse = await response.json();
        if (!response.ok) {
          serviceError.value = res.msg || "服务暂不可用，请稍后重试";
        } else if (res.exists === false) {
          roomNotFound.value = true;
          return;
        }
      } catch (e) {
        // 网络异常时按房间存在处理，避免误报
        console.error("Room Exists Check Error:", e);
      }

      if (playlist.isDisposed()) return;
      connection.listenForRecovery();

      onEntry();

      // 首次进入：触发状态机拉取数据
      playlist.requestSync();

      connection.start();
    });

    onUnmounted(() => {
      playlist.dispose();
      connection.stopListeningForRecovery();
      stopSyncDrivers();
    });

    // 已进入的房间收到失效响应时立即停止同步。
    return () => {
      roomNotFound.value = true;
      stopSyncDrivers();
    };
  }

  return {
    roomId,
    roomUuid,
    roomNotFound,
    createRoomLoading,
    createRoomError,
    serviceError,
    setServiceError,
    recordRoom,
    backHome,
    createMissingRoom,
    bindSync,
  };
}
