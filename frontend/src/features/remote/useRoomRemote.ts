import { computed, onUnmounted, ref, watch, type Ref } from "vue";
import type { RoomId } from "@/features/room/roomApi";
import type {
  RemoteAppOption,
  RemoteAppState,
  RemoteCommand,
  RemoteNotice,
} from "@/types/remote";

type RemoteStateResponse = (
  { success: true; apps: RemoteAppState[] } | { success: false }
) & { msg?: string };

interface RoomRemoteOptions {
  roomId: Readonly<Ref<RoomId>>;
  enabled: Readonly<Ref<boolean>>;
  polling: Readonly<Ref<boolean>>;
  sendViaSocket: (message: object) => boolean;
}

export function useRoomRemote({
  roomId,
  enabled,
  polling,
  sendViaSocket,
}: RoomRemoteOptions) {
  const apps = ref<RemoteAppOption[]>([]);
  const error = ref("");
  let request: Promise<boolean> | null = null;
  let controller: AbortController | null = null;
  let pending = false;
  let generation = 0;
  let disposed = false;
  let pollingTimer: ReturnType<typeof setInterval> | undefined;

  function refresh(): Promise<boolean> {
    if (disposed || !enabled.value || typeof roomId.value !== "string")
      return Promise.resolve(false);
    if (request) {
      pending = true;
      return request;
    }
    const currentGeneration = generation;
    const currentRoom = roomId.value;
    request = (async () => {
      do {
        pending = false;
        const abort = new AbortController();
        controller = abort;
        const timeout = setTimeout(() => abort.abort(), 10000);
        try {
          const response = await fetch(
            `/api/remote/state?roomId=${encodeURIComponent(currentRoom)}`,
            {
              signal: abort.signal,
              cache: "no-store",
            },
          );
          const data: RemoteStateResponse | null = await response
            .json()
            .catch(() => null);
          if (disposed || currentGeneration !== generation) return false;
          if (!response.ok || !data?.success || !Array.isArray(data.apps)) {
            throw new Error(data?.msg || "获取投屏 App 列表失败");
          }
          // Keep the API identity separate from the picker's view model.
          apps.value = data.apps.map((app) => ({ ...app, id: app.appId }));
          error.value = "";
        } catch (err) {
          if (disposed || currentGeneration !== generation) return false;
          const cause =
            err instanceof Error || err instanceof DOMException
              ? err
              : undefined;
          const timedOut = cause?.name === "AbortError";
          error.value = timedOut
            ? "获取投屏 App 列表超时"
            : "获取投屏 App 列表失败，请重试";
          if (!timedOut && cause?.message && !(cause instanceof TypeError))
            error.value = cause.message;
        } finally {
          clearTimeout(timeout);
          if (controller === abort) controller = null;
        }
      } while (pending && !disposed && currentGeneration === generation);
      return !error.value;
    })().finally(() => {
      if (currentGeneration === generation) request = null;
    });
    return request;
  }

  watch(
    [roomId, enabled, polling],
    ([room, active, usePolling], previous) => {
      generation += 1;
      controller?.abort();
      controller = null;
      request = null;
      pending = false;
      clearInterval(pollingTimer);
      if (!previous || room !== previous[0]) {
        apps.value = [];
        error.value = "";
      }
      if (!active) return;
      refresh();
      if (usePolling) pollingTimer = setInterval(refresh, 5000);
    },
    { immediate: true },
  );

  onUnmounted(() => {
    disposed = true;
    generation += 1;
    controller?.abort();
    clearInterval(pollingTimer);
  });

  const selectedAppId = ref("");
  const playback = computed(
    () =>
      apps.value.find((app) => app.id === selectedAppId.value)?.playback ?? {},
  );
  // 状态推送直接合并进列表，不再回拉；更旧的快照按 seq 丢弃。
  const applyRemoteState = ({
    appId,
    playback,
  }: Extract<RemoteNotice, { type: "remote:state" }>) => {
    if (!appId || !playback) return;
    const app = apps.value.find((item) => item.appId === appId);
    if (!app) {
      // 快照可能比列表新（例如刚上线），补拉一次。
      refresh();
      return;
    }
    const current = app.playback;
    if (
      current &&
      typeof current.seq === "number" &&
      playback.seq <= current.seq
    )
      return;
    app.playback = playback;
  };

  const onNotice = (notice: RemoteNotice) => {
    if (notice.type === "remote:apps") {
      refresh();
      return;
    }
    if (notice.type === "remote:state") applyRemoteState(notice);
  };

  // 遥控命令：优先走房间 WS，没有 WS 时退回 HTTP。
  const sendCommand = ({ command, payload }: Partial<RemoteCommand> = {}) => {
    if (!command) return;
    const app = apps.value.find((item) => item.id === selectedAppId.value);
    if (!app) return;
    const message: {
      appId: string;
      sessionId: string;
      command: RemoteCommand["command"];
      payload?: RemoteCommand["payload"];
    } = { appId: app.appId, sessionId: app.sessionId, command };
    if (payload && Object.keys(payload).length) message.payload = payload;
    if (sendViaSocket({ type: "remote:command", ...message })) return;
    fetch(
      `/api/remote/command?roomId=${encodeURIComponent(String(roomId.value ?? ""))}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
      },
    ).catch((error) => console.error("Remote Command Error:", error));
  };

  return {
    apps,
    error,
    refresh,
    selectedAppId,
    playback,
    onNotice,
    sendCommand,
  };
}
