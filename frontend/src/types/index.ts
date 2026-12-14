import type { InsertMode } from "./song";

export interface RoomSettings {
  nickname: string;
  insertMode: InsertMode;
  jumpMode: "web" | "app";
  skipJumpConfirmation: boolean;
  hostMode: boolean;
  wsMode: boolean;
  bilibiliInstrumentalWarning: boolean;
  theme: "system" | "light" | "dark";
}

export type CreateRoomResponse =
  | { success: true; roomId: string; msg?: never }
  | { success: false; msg?: string };

export interface RoomExistsResponse {
  exists?: boolean;
  msg?: string;
}

export type ToastType = "error" | "success";
export type RoomPage = "control" | "remote" | "library";

export type RoomSyncStatus =
  | "WS_CONNECTING"
  | "WS_ONLINE"
  | "POLLING_IDLE"
  | "OFFLINE"
  | "FETCHING"
  | "SUCCESS"
  | "FAILED";
