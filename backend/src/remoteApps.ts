import { randomUUID } from "node:crypto";
import type WebSocket from "ws";
import { WsReadyState } from "./types";
import ktvLogger from "./logger";

export type RemoteTargetMode = "dlna" | "bilibili" | "local";

export interface RemoteTarget {
  name: string;
  mode: RemoteTargetMode;
}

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

export interface RemotePlayback {
  seq: number;
  receivedAt: number;
  position: number | null;
  duration: number | null;
  volume: number | null;
  isPlaying: boolean;
  qualities: RemoteQuality[];
  capabilities: RemoteCapabilities;
}

export interface RemoteApp {
  appId: string;
  sessionId: string;
  name: string;
  target: RemoteTarget;
  playback: RemotePlayback | null;
}

export type RemoteErrorCode =
  | "INVALID_MESSAGE"
  | "INVALID_REGISTER"
  | "ALREADY_REGISTERED"
  | "NOT_REGISTERED"
  | "ROOM_NOT_FOUND"
  | "SERVICE_UNAVAILABLE";

export interface RemoteAppsOptions {
  /** 房间内执行端列表变化。 */
  notifyApps: (roomId: string) => void;
  /** 执行端上报了新的播放状态。 */
  notifyState: (
    roomId: string,
    appId: string,
    playback: RemotePlayback,
  ) => void;
  /** 房间存在性校验。 */
  checkRoom: (roomId: string) => Promise<boolean>;
}

interface RegisteredApp {
  app: RemoteApp;
  socket: WebSocket;
}

function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}

/** 校验 remote:register 消息；返回 null 表示字段不合法。 */
export function parseRegistration(
  value: unknown,
): Omit<RemoteApp, "sessionId" | "playback"> | null {
  if (!isRecord(value)) return null;
  if (value.v !== 1 || value.type !== "remote:register") return null;
  if (
    typeof value.appId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(value.appId)
  )
    return null;
  const name = parseText(value.name, 80);
  if (!name) return null;
  if (!isRecord(value.target)) return null;
  const targetName = parseText(value.target.name, 80);
  if (!targetName) return null;
  const mode = value.target.mode;
  if (mode !== "dlna" && mode !== "bilibili" && mode !== "local") return null;
  return { appId: value.appId, name, target: { name: targetName, mode } };
}

/** 校验 remote:playback 消息负载；返回 null 表示负载不合法。 */
export function parsePlayback(
  value: unknown,
): Omit<RemotePlayback, "receivedAt"> | null {
  if (!isRecord(value)) return null;
  const seq = parseNumber(value.seq);
  if (seq === null || seq < 0 || !Number.isInteger(seq)) return null;

  const position = parseNumber(value.position);
  const duration = parseNumber(value.duration);
  const volume = parseNumber(value.volume);
  const capabilities = isRecord(value.capabilities) ? value.capabilities : {};

  const qualities: RemoteQuality[] = [];
  let marked = false;
  if (Array.isArray(value.qualities)) {
    for (const item of value.qualities) {
      if (!isRecord(item)) continue;
      const qn = parseNumber(item.qn);
      const label = parseText(item.label, 80);
      if (qn === null || !label) continue;
      const quality: RemoteQuality = { qn, label };
      if (typeof item.format === "string" && item.format)
        quality.format = item.format;
      // 当前档位至多一条。
      if (item.now === true && !marked) {
        quality.now = true;
        marked = true;
      }
      qualities.push(quality);
    }
  }

  return {
    seq,
    position: position !== null && position >= 0 ? position : null,
    duration: duration !== null && duration > 0 ? duration : null,
    volume:
      volume !== null ? Math.min(100, Math.max(0, Math.round(volume))) : null,
    isPlaying: value.isPlaying === true,
    qualities,
    capabilities: {
      absoluteVolume: capabilities.absoluteVolume !== false,
      seek: capabilities.seek !== false,
      quality: capabilities.quality !== false,
    },
  };
}

export const REMOTE_COMMANDS = [
  "play",
  "pause",
  "seek",
  "setQuality",
  "setVolume",
  "changeVolume",
  "recast",
] as const;

export type RemoteCommandName = (typeof REMOTE_COMMANDS)[number];

export interface RemoteCommand {
  command: RemoteCommandName;
  payload: Record<string, unknown>;
}

export type RemoteCommandResult =
  { ok: true } | { ok: false; reason: "invalid" | "offline" };

function isCommandName(value: unknown): value is RemoteCommandName {
  return (
    typeof value === "string" &&
    (REMOTE_COMMANDS as readonly string[]).includes(value)
  );
}

/** 校验命令参数；返回 null 表示参数不合法。 */
export function parseCommandPayload(
  command: RemoteCommandName,
  value: unknown,
): Record<string, unknown> | null {
  const payload = isRecord(value) ? value : {};
  switch (command) {
    case "play":
    case "pause":
    case "recast":
      return {};
    case "seek": {
      const seconds = parseNumber(payload.seconds);
      return seconds !== null && seconds >= 0 ? { seconds } : null;
    }
    case "setQuality": {
      const qn = parseNumber(payload.qn);
      if (qn === null || !Number.isInteger(qn) || qn <= 0) return null;
      const parsed: Record<string, unknown> = { qn };
      if (typeof payload.format === "string" && payload.format)
        parsed.format = payload.format;
      return parsed;
    }
    case "setVolume": {
      const volume = parseNumber(payload.volume);
      return volume !== null && volume >= 0 && volume <= 100
        ? { volume }
        : null;
    }
    case "changeVolume":
      return typeof payload.increase === "boolean"
        ? { increase: payload.increase }
        : null;
  }
}

/**
 * 遥控协议。连接与心跳由 /api/ws 统一管理，这里处理 remote: 前缀的消息和维护注册表。
 */
export class RemoteApps {
  private readonly rooms = new Map<string, Map<string, RegisteredApp>>();
  private readonly sessions = new Map<WebSocket, RegisteredApp>();
  private readonly registering = new Map<WebSocket, symbol>();
  private closed = false;

  constructor(private readonly options: RemoteAppsOptions) {}

  list(roomId: string): RemoteApp[] {
    return [...(this.rooms.get(roomId)?.values() || [])]
      .filter((entry) => entry.socket.readyState === WsReadyState.OPEN)
      .map((entry) => entry.app);
  }

  /** 处理一条 remote: 前缀的消息，回复直接写回该连接。 */
  async handleMessage(
    roomId: string,
    socket: WebSocket,
    message: unknown,
  ): Promise<void> {
    const type = isRecord(message) ? message.type : undefined;
    if (type === "remote:unregister") {
      if (!isRecord(message) || message.v !== 1) {
        return this.sendError(socket, "INVALID_MESSAGE", "消息格式无效");
      }
      this.unregister(roomId, socket);
      this.send(socket, { v: 1, type: "remote:unregistered" });
      return;
    }
    if (type === "remote:register")
      return this.handleRegister(roomId, socket, message);
    if (type === "remote:playback")
      return this.handlePlayback(roomId, socket, message);
    if (type === "remote:command") return this.handleCommand(roomId, message);
    return this.sendError(socket, "INVALID_MESSAGE", "未知消息类型");
  }

  /** 无法解析或超限的消息仍按遥控协议回错误。 */
  handleInvalidMessage(socket: WebSocket) {
    this.sendError(socket, "INVALID_MESSAGE", "消息格式无效");
  }

  unregister(roomId: string, socket: WebSocket) {
    this.registering.delete(socket);
    const entry = this.sessions.get(socket);
    if (!entry) return;
    this.sessions.delete(socket);
    const apps = this.rooms.get(roomId);
    if (!apps || apps.get(entry.app.appId) !== entry) return;
    apps.delete(entry.app.appId);
    if (!apps.size) this.rooms.delete(roomId);
    if (!this.closed) this.options.notifyApps(roomId);
  }

  close() {
    this.closed = true;
    this.rooms.clear();
    this.sessions.clear();
    this.registering.clear();
  }

  private async handleRegister(
    roomId: string,
    socket: WebSocket,
    message: unknown,
  ) {
    if (this.closed)
      return this.sendError(socket, "SERVICE_UNAVAILABLE", "服务暂不可用");
    if (this.sessions.has(socket) || this.registering.has(socket)) {
      return this.sendError(socket, "ALREADY_REGISTERED", "当前连接已注册");
    }
    const registration = parseRegistration(message);
    if (!registration)
      return this.sendError(socket, "INVALID_REGISTER", "注册信息无效");

    const attempt = Symbol();
    this.registering.set(socket, attempt);
    try {
      const exists = await this.options.checkRoom(roomId);
      if (this.registering.get(socket) !== attempt) return;
      if (!exists) {
        return this.sendError(socket, "ROOM_NOT_FOUND", "房间不存在");
      }
      if (this.closed)
        return this.sendError(socket, "SERVICE_UNAVAILABLE", "服务暂不可用");
      if (socket.readyState !== WsReadyState.OPEN) return;

      const apps = this.rooms.get(roomId) || new Map<string, RegisteredApp>();
      this.rooms.set(roomId, apps);
      const previous = apps.get(registration.appId);
      const entry: RegisteredApp = {
        app: { ...registration, sessionId: randomUUID(), playback: null },
        socket,
      };
      apps.set(registration.appId, entry);
      this.sessions.set(socket, entry);
      // 被顶替的连接不再属于任何会话，close 事件不会误删新条目。
      if (previous) {
        this.sessions.delete(previous.socket);
        if (previous.socket !== socket)
          previous.socket.close(1000, "Session replaced");
      }
      this.send(socket, {
        v: 1,
        type: "remote:registered",
        appId: entry.app.appId,
        sessionId: entry.app.sessionId,
      });
      this.options.notifyApps(roomId);
    } finally {
      if (this.registering.get(socket) === attempt)
        this.registering.delete(socket);
    }
  }

  private handlePlayback(roomId: string, socket: WebSocket, message: unknown) {
    const entry = this.sessions.get(socket);
    if (!entry) return this.sendError(socket, "NOT_REGISTERED", "需要先注册");
    const parsed = isRecord(message) ? parsePlayback(message.playback) : null;
    if (!parsed)
      return this.sendError(socket, "INVALID_MESSAGE", "播放状态无效");

    const playback: RemotePlayback = { ...parsed, receivedAt: Date.now() };
    entry.app.playback = playback;
    this.options.notifyState(roomId, entry.app.appId, playback);
  }

  /** 把控制端的命令转发给指定会话；无回执，失败只返回原因。 */
  forwardCommand(roomId: string, message: unknown): RemoteCommandResult {
    const data = isRecord(message) ? message : null;
    const appId = typeof data?.appId === "string" ? data.appId : null;
    const sessionId =
      typeof data?.sessionId === "string" ? data.sessionId : null;
    if (!appId || !sessionId || !isCommandName(data?.command)) {
      return { ok: false, reason: "invalid" };
    }
    const payload = parseCommandPayload(
      data!.command as RemoteCommandName,
      data?.payload,
    );
    if (!payload) return { ok: false, reason: "invalid" };

    const entry = this.rooms.get(roomId)?.get(appId);
    if (
      !entry ||
      entry.app.sessionId !== sessionId ||
      entry.socket.readyState !== WsReadyState.OPEN
    ) {
      return { ok: false, reason: "offline" };
    }
    this.send(entry.socket, {
      v: 1,
      type: "remote:command",
      appId,
      sessionId,
      command: data!.command,
      payload,
    });
    return { ok: true };
  }

  private handleCommand(roomId: string, message: unknown) {
    const result = this.forwardCommand(roomId, message);
    if (result.ok === false)
      ktvLogger.debug(`[remote] 命令丢弃: ${result.reason}`);
  }

  private send(socket: WebSocket, payload: unknown) {
    if (socket.readyState !== WsReadyState.OPEN) return;
    socket.send(JSON.stringify(payload));
  }

  private sendError(socket: WebSocket, code: RemoteErrorCode, msg: string) {
    this.send(socket, { v: 1, type: "remote:error", code, msg });
  }
}
