export interface RoomSettings {
    nickname: string;
    jumpMode: 'web' | 'app';
    autoJump: boolean;
    hostMode: boolean;
    wsMode: boolean;
    bilibiliInstrumentalWarning: boolean;
    autoPlay?: boolean;
}

export type CreateRoomResponse =
    | { success: true; roomId: string; msg?: never }
    | { success: false; msg?: string };

export interface RoomExistsResponse {
    exists?: boolean;
    msg?: string;
}

export type ToastType = 'error' | 'success';
export type RoomPage = 'control' | 'remote' | 'library';

export type RoomSyncStatus =
    | 'WS_CONNECTING' | 'WS_ONLINE' | 'POLLING_IDLE' | 'OFFLINE'
    | 'FETCHING' | 'SUCCESS' | 'FAILED';
