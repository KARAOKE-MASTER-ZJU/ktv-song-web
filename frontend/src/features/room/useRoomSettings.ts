import { ref, watch } from "vue";
import type { RoomSettings } from "@/types";
import { applyTheme } from "@/theme";

const SETTINGS_KEY = "ktv_config";

export function useRoomSettings() {
  const localData: Partial<RoomSettings> = JSON.parse(
    localStorage.getItem(SETTINGS_KEY) || "{}",
  );

  // 统一配置中缺失的字段仍读取旧存储键。
  const settings = ref<RoomSettings>({
    nickname:
      localData.nickname ?? (localStorage.getItem("ktv_nickname") || ""),
    insertMode: localData.insertMode === "tail" ? "tail" : "rotation",
    jumpMode:
      localData.jumpMode ??
      ((localStorage.getItem("ktv_jump_mode") as
        RoomSettings["jumpMode"] | null) ||
        "web"),
    skipJumpConfirmation: localData.skipJumpConfirmation ?? false,
    hostMode:
      localData.hostMode ?? localStorage.getItem("ktv_host_mode") === "true",
    wsMode: localData.wsMode ?? localStorage.getItem("ktv_ws_mode") !== "false",
    bilibiliInstrumentalWarning: localData.bilibiliInstrumentalWarning ?? true,
    theme: localData.theme ?? "system",
  });

  watch(
    settings,
    (value) => {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
    },
    { deep: true },
  );

  watch(() => settings.value.theme, applyTheme);

  return settings;
}
