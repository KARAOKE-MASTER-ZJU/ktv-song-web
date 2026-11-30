export interface RemoteQuality {
  qn: number;
  format?: string;
  label: string;
  now?: boolean;
}

export interface RemoteCapabilities {
  absoluteVolume: boolean;
  seek: boolean;
  quality: boolean;
}

export interface RemotePlaybackSnapshot {
  seq: number;
  receivedAt: number;
  position: number | null;
  duration: number | null;
  volume: number | null;
  isPlaying: boolean;
  qualities: RemoteQuality[];
  capabilities: RemoteCapabilities;
}

export type RemoteNotice =
  | { type: "remote:apps" }
  | { type: "remote:state"; appId: string; playback: RemotePlaybackSnapshot };

export interface RemoteAppState {
  appId: string;
  sessionId: string;
  name: string;
  target: {
    name: string;
    mode: "dlna" | "bilibili" | "local";
  };
  playback: RemotePlaybackSnapshot | null;
}

export type RemoteAppOption = RemoteAppState & { id: string };

export type RemoteCommand =
  | { command: "play" | "pause" | "recast"; payload?: never }
  | { command: "seek"; payload: { seconds: number } }
  | { command: "setVolume"; payload: { volume: number } }
  | { command: "changeVolume"; payload: { increase: boolean } }
  | { command: "setQuality"; payload: { qn: number; format?: string } };

export interface RemoteQualityGroup {
  format: string;
  label: string;
  options: (Pick<RemoteQuality, "qn" | "format" | "label"> & {
    value: string;
  })[];
}

export interface RemoteSong {
  id: string;
  title: string;
}
