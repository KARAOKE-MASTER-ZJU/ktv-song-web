import process from "node:process";
import { randomUUID } from "node:crypto";
import { LRUCache } from "lru-cache";
import axios from "axios";
import ktvLogger from "@/logger";
import Koa from "koa";
import Router from "@koa/router";
import bodyParser from "koa-bodyparser";
import websockify from "koa-websocket";
import { Storage, StorageUnavailableError } from "@/storage";
import { ArchiveStore } from "@/archiveStore";
import {
  fetchBilibiliVideoParts,
  filterBilibiliSearchVideosByRelevance,
  filterCachedBilibiliSearchVideos,
  getHash,
  isBilibiliUrl,
  mergeBilibiliSearchVideos,
  normalizeBilibiliSearchVideo,
  normalizeSearchText,
  resolveBilibiliData,
  searchBilibiliKtvVideos,
  sortBilibiliSearchVideos,
  songListTools,
  songOperation,
} from "@/utils";
import {
  AddSongBody,
  BilibiliSearchVideo,
  DATABASE_NAME,
  IdentifiedWebSocket,
  OpLog,
  QueueOpLog,
  SEARCH_CACHE_NAMESPACE,
  SEARCH_CATALOG_NAMESPACE,
  SEARCH_CLICK_NAMESPACE,
  Song,
  SongLists,
  SongOperationBody,
  SongPatch,
  WsReadyState,
} from "@/types";
import {
  normalizeSongUrl,
  validateRoomId,
  validateSong,
  validateSongId,
  validateSongTitle,
} from "@/validation";
import { createRidMiddleware } from "./middleware";
import {
  getRotationInsertIndex,
  InsertMode,
  isInsertMode,
} from "@/queueInsert";
import { RemoteApps } from "./remoteApps";

const MAX_SONGS_PER_BATCH = 20;

const DURATION_MULTIPLIERS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
} as const;

function parseDurationMs(value: string | undefined, fallback: number) {
  if (!value) return fallback;

  const normalizedValue = value.trim().toLowerCase();
  if (!normalizedValue) return fallback;

  const durationMatch = normalizedValue.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/);
  if (durationMatch) {
    const amount = Number(durationMatch[1]);
    const unit = (durationMatch[2] ||
      "ms") as keyof typeof DURATION_MULTIPLIERS;
    const multiplier = DURATION_MULTIPLIERS[unit];
    if (Number.isFinite(amount) && amount > 0 && multiplier) {
      return Math.round(amount * multiplier);
    }
    return fallback;
  }

  const numericValue = Number(normalizedValue);
  return Number.isFinite(numericValue) && numericValue > 0
    ? numericValue
    : fallback;
}

export function runKTVServer(storage: Storage, archiveStore: ArchiveStore) {
  const app = websockify(new Koa());
  const router = new Router();
  app.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      if (!(error instanceof StorageUnavailableError)) throw error;
      ktvLogger.error(
        "[Redis unavailable]",
        ctx.method,
        ctx.path,
        error.cause instanceof Error ? error.cause.message : error.message,
      );
      ctx.status = 503;
      ctx.set("Retry-After", "5");
      ctx.body = {
        success: false,
        code: "REDIS_UNAVAILABLE",
        msg: error.message,
      };
    }
  });
  app.use(bodyParser());

  const DEFAULT_CACHE_DATA_EXPIRE_TIME = 24 * 60 * 60 * 1000;
  const DEFAULT_CACHE_OP_EXPIRE_TIME = 5 * 60 * 1000;
  const DEFAULT_SEARCH_CACHE_EXPIRE_TIME = 24 * 60 * 60 * 1000;
  const DEFAULT_SEARCH_CATALOG_EXPIRE_TIME = 14 * 24 * 60 * 60 * 1000;
  const DEFAULT_IMAGE_CACHE_EXPIRE_TIME = 24 * 60 * 60 * 1000;
  const DEFAULT_IMAGE_CACHE_MAX_SIZE = 50 * 1024 * 1024;
  const DEFAULT_IMAGE_CACHE_MAX = 500;
  const DEFAULT_IMAGE_PROXY_MAX_BYTES = 5 * 1024 * 1024;
  const DEFAULT_IMAGE_PROXY_TIMEOUT_MS = 8000;
  const SEARCH_CLICK_TTL_MS = 365 * 24 * 60 * 60 * 1000;
  const DEFAULT_RID_EXPIRED_TIME = 1 * 60 * 1000;

  // 校验 roomId
  const BVID_REGEX = /^BV[a-zA-Z0-9]{10}$/;
  const CACHE_EXPIRE_TIME = parseDurationMs(
    process.env.CACHE_DATA_EXPIRE_TIME,
    DEFAULT_CACHE_DATA_EXPIRE_TIME,
  );
  const CACHE_OP_EXPIRE_TIME = parseDurationMs(
    process.env.CACHE_OP_EXPIRE_TIME,
    DEFAULT_CACHE_OP_EXPIRE_TIME,
  );
  const SEARCH_CACHE_EXPIRE_TIME = parseDurationMs(
    process.env.SEARCH_CACHE_EXPIRE_TIME,
    DEFAULT_SEARCH_CACHE_EXPIRE_TIME,
  );
  const SEARCH_CATALOG_EXPIRE_TIME = parseDurationMs(
    process.env.SEARCH_CATALOG_EXPIRE_TIME,
    DEFAULT_SEARCH_CATALOG_EXPIRE_TIME,
  );
  const IMAGE_CACHE_EXPIRE_TIME = parseDurationMs(
    process.env.IMAGE_CACHE_EXPIRE_TIME,
    DEFAULT_IMAGE_CACHE_EXPIRE_TIME,
  );
  const IMAGE_CACHE_MAX_SIZE =
    Number(process.env.IMAGE_CACHE_MAX_SIZE) || DEFAULT_IMAGE_CACHE_MAX_SIZE;
  const IMAGE_CACHE_MAX =
    Number(process.env.IMAGE_CACHE_MAX) || DEFAULT_IMAGE_CACHE_MAX;
  const ENABLE_BILIBILI_IMAGE_PROXY =
    process.env.ENABLE_BILIBILI_IMAGE_PROXY === "true";
  const IMAGE_PROXY_MAX_BYTES =
    Number(process.env.IMAGE_PROXY_MAX_BYTES) || DEFAULT_IMAGE_PROXY_MAX_BYTES;
  const IMAGE_PROXY_TIMEOUT_MS =
    Number(process.env.IMAGE_PROXY_TIMEOUT_MS) ||
    DEFAULT_IMAGE_PROXY_TIMEOUT_MS;
  const RID_EXPIRED_TIME = parseDurationMs(
    process.env.RID_EXPIRED_TIME,
    DEFAULT_RID_EXPIRED_TIME,
  );

  // 缓存变量，按 roomId 分隔
  const roomOpCache: Record<string, OpLog[]> = {};
  const roomSongsCache: Record<string, SongLists> = {};
  const imageCache = new LRUCache<
    string,
    {
      buffer: Buffer;
      contentType: string;
    }
  >({
    max: IMAGE_CACHE_MAX, // 限制最多缓存 500 张图片
    maxSize: IMAGE_CACHE_MAX_SIZE, // 限制总体积最大 50MB
    sizeCalculation: (value) => value.buffer.length, // 按 Buffer 实际字节数计算
    ttl: IMAGE_CACHE_EXPIRE_TIME, // 统一过期时间：24小时
  });

  const getSearchCacheKey = (keyword: string) => normalizeSearchText(keyword);
  const getImageProxyUrl = (url: string) =>
    `/api/bilibiliImage?url=${encodeURIComponent(url)}`;
  const SEARCH_CATALOG_KEY = "global";

  const getSearchClickCounts = async (items: BilibiliSearchVideo[]) => {
    const bvids = [...new Set(items.map((item) => item.bvid).filter(Boolean))];
    if (bvids.length === 0) return {};

    const counts = await storage.getMany<number>(SEARCH_CLICK_NAMESPACE, bvids);
    return bvids.reduce<Record<string, number>>((acc, bvid) => {
      acc[bvid] = Number(counts[bvid]) || 0;
      return acc;
    }, {});
  };

  const getSearchCatalog = async () => {
    return (
      (await storage.get<BilibiliSearchVideo[]>(
        SEARCH_CATALOG_NAMESPACE,
        SEARCH_CATALOG_KEY,
      )) || []
    );
  };

  const saveSearchCatalog = async (items: BilibiliSearchVideo[]) => {
    await storage.set(
      SEARCH_CATALOG_NAMESPACE,
      SEARCH_CATALOG_KEY,
      items,
      SEARCH_CATALOG_EXPIRE_TIME,
    );
  };

  const attachProxyImage = (items: BilibiliSearchVideo[]) => {
    return items.map((item) => ({
      ...normalizeBilibiliSearchVideo(item),
      picProxy:
        ENABLE_BILIBILI_IMAGE_PROXY && item.pic
          ? getImageProxyUrl(item.pic)
          : undefined,
    }));
  };

  // 检测并清理缓存
  const cacheCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const roomId in roomOpCache) {
      roomOpCache[roomId] = roomOpCache[roomId].filter(
        (log) => now - log.timestamp < CACHE_OP_EXPIRE_TIME,
      );
      if (!roomOpCache[roomId]?.length) {
        delete roomOpCache[roomId];
        delete roomSongsCache[roomId];
      }
    }
  }, CACHE_OP_EXPIRE_TIME);

  (app as any).closeAll = () => {
    clearInterval(cacheCleanupTimer);
    remoteApps.close();
  };

  // 存储房间 ID 与客户端集合的映射
  const roomClients = new Map<string, Set<IdentifiedWebSocket>>();
  // 遥控通知发给房间内所有连接，执行端忽略即可。
  const broadcastRemote = (roomId: string, payload: unknown) => {
    const message = JSON.stringify(payload);
    roomClients.get(roomId)?.forEach((ws) => {
      if (ws.readyState === WsReadyState.OPEN) ws.send(message);
    });
  };
  const remoteApps = new RemoteApps({
    notifyApps: (roomId) =>
      broadcastRemote(roomId, { v: 1, type: "remote:apps" }),
    notifyState: (roomId, appId, playback) =>
      broadcastRemote(roomId, { v: 1, type: "remote:state", appId, playback }),
    checkRoom: async (roomId) => (await ensureRoom(roomId)) !== null,
  });
  // 不同请求的持久化可能先后颠倒。发送时从同一份缓存计算 hash 和摘要。
  const notifyUpdate = (roomId: string) => {
    const lists = roomSongsCache[roomId];
    if (!lists) {
      ktvLogger.warn("房间缓存已清理，跳过歌单通知", roomId);
      return;
    }
    const clients = roomClients.get(roomId);
    if (!clients?.size) return;

    const hash = getHash(lists);
    const update = { type: "UPDATE", hash };
    let basic: string | undefined;
    let withSummary: string | undefined;
    for (const ws of clients) {
      if (ws.readyState !== WsReadyState.OPEN) continue;
      if (ws.features.has("summary")) {
        withSummary ??= JSON.stringify({
          ...update,
          summary: {
            singing: lists.singing ?? null,
            next: lists.queued[0] ?? null,
            queuedCount: lists.queued.length,
            sungCount: lists.sung.length,
          },
        });
        ws.send(withSummary);
      } else {
        basic ??= JSON.stringify(update);
        ws.send(basic);
      }
      ktvLogger.debug(
        `[WS-NOTIFY] -> Room: ${roomId} | Target: ${ws.clientId} | Hash: ${hash.slice(0, 6)}`,
      );
    }
  };

  // 持久化房间数据并自动刷新最后修改时间（hash 不受影响，因为哈希只由三个歌单数组计算）
  const persistRoom = async (roomId: string, songLists: SongLists) => {
    songLists.updatedAt = Date.now();
    await storage.set(DATABASE_NAME, roomId, songLists, CACHE_EXPIRE_TIME);
    // 写透存档（只读维度）；存量房间无 uuid 时跳过
    if (songLists.uuid) {
      archiveStore.upsert(songLists.uuid, roomId, songLists);
    }
  };

  // 统一房间存在性校验：缓存命中直接返回；缓存未命中查 Redis；Redis 也没有 → null（调用方拒绝）
  const ensureRoom = async (roomId: string): Promise<SongLists | null> => {
    storage.assertReady();
    if (roomSongsCache[roomId]) return roomSongsCache[roomId];
    const lists = await songListTools.initSongLists(storage, roomId);
    // 冷加载期间可能已有其他请求发布了更新，不能用旧 Redis 快照覆盖。
    if (roomSongsCache[roomId]) return roomSongsCache[roomId];
    if (lists === null) return null;
    roomSongsCache[roomId] = lists;
    return lists;
  };

  // 新旧歌曲接口共用解析与校验，保持 B 站链接和分 P 处理一致。
  const prepareSong = async (song: Song): Promise<string | null> => {
    // 链接归一化：非 http/https/bilibili 开头自动补 https://；纯 BV/av 号转成 B 站视频链接
    if (song && typeof song.url === "string") {
      song.url = normalizeSongUrl(song.url);
    }

    // 歌曲字段校验（解析前拦截非法数据，也避免非字符串 url 触发后续解析报错）
    const songError = validateSong(song);
    if (songError) return songError;

    // 如果是 B 站链接
    if (
      song &&
      song.url &&
      (song.url.startsWith("bilibili://") ||
        isBilibiliUrl(song.url) ||
        song.url.match(/BV[a-zA-Z0-9]{10}/i))
    ) {
      const biliData = await resolveBilibiliData(song.url);
      if (biliData) {
        // 更新 URL
        song.url = biliData.url;
        if (!song.title) {
          song.title = `${song.title}${biliData.pNum ? `(p${biliData.pNum})` : ""}`;
        }
      }
    }

    // 解析后再次校验（B站解析可能改写 url / 追加分P到标题）
    const finalSongError = validateSong(song);
    if (finalSongError) return finalSongError;

    return null;
  };

  const publishRoomOperation = (
    roomId: string,
    songLists: SongLists,
    ...ops: OpLog[]
  ) => {
    const logs = (roomOpCache[roomId] ??= []);
    logs.push(...ops);
    if (logs.length > 50) logs.splice(0, logs.length - 50);
    roomSongsCache[roomId] = songLists;
  };

  // 按加歌方式逐首插入房间当前队列。逐首记录插入前的队列和 hash，供旧请求变基。
  // 中间状态不对外发布，整批只保存和广播最后一份歌单。
  const addRoomSongs = async (
    roomId: string,
    songs: Song[],
    insertMode: InsertMode,
  ) => {
    const loaded = await ensureRoom(roomId);
    if (loaded === null) return null;
    const lists = roomSongsCache[roomId] || loaded;
    const queued = [...lists.queued];
    const finalSongLists = { ...lists, queued };
    const knownSongs = new Map<string, Song>();
    for (const item of [...lists.queued, ...lists.sung, lists.singing]) {
      if (item && !knownSongs.has(item.id)) knownSongs.set(item.id, item);
    }

    const added: Song[] = [];
    const skipped: Song[] = [];
    const ops: QueueOpLog[] = [];
    const timestamp = Date.now();
    let hash = getHash(lists);
    for (const song of songs) {
      const existing = knownSongs.get(song.id);
      if (existing) {
        skipped.push(existing);
        continue;
      }
      song.addedAt = timestamp;
      const toIndex =
        insertMode === "rotation"
          ? getRotationInsertIndex(queued, song.addedBy)
          : queued.length;
      ops.push({
        type: "queue",
        baseIdArray: queued.map((item) => item.id),
        baseHash: hash,
        song,
        toIndex,
        timestamp,
      });
      queued.splice(toIndex, 0, song);
      knownSongs.set(song.id, song);
      added.push(song);
      hash = getHash(finalSongLists);
    }

    if (ops.length > 0) {
      publishRoomOperation(roomId, finalSongLists, ...ops);
      try {
        await persistRoom(roomId, finalSongLists);
      } catch (error) {
        // 若这次追加仍是最新快照，下次从 Redis 重新读取，避免重试时把未保存的歌当成已入队。
        if (roomSongsCache[roomId] === finalSongLists) {
          delete roomSongsCache[roomId];
          delete roomOpCache[roomId];
        }
        throw error;
      }
      notifyUpdate(roomId);
    }
    return { hash, added, skipped, queued };
  };

  // 歌单和操作日志在同一段同步代码中发布。
  const applyRoomSongOperation = (
    roomId: string,
    allSongLists: SongLists,
    baseIdArray: string[],
    laterOps: OpLog[],
    currentOp: QueueOpLog,
  ) => {
    const queued = songOperation(
      [...allSongLists.queued],
      baseIdArray,
      laterOps,
      currentOp,
    );
    const finalSongLists = { ...allSongLists, queued };
    const finalHash = getHash(finalSongLists);
    publishRoomOperation(roomId, finalSongLists, currentOp);
    return { finalSongLists, finalHash };
  };

  // 按 ID 在待唱、正在唱和已唱列表中查找歌曲
  const findRoomSong = ({ queued, singing, sung }: SongLists, songId: string) =>
    queued.find((song) => song.id === songId) ??
    (singing?.id === songId
      ? singing
      : sung.find((song) => song.id === songId));

  // 保存歌曲的标题或链接修改；只有 hash 实际变化时才记日志、持久化并广播
  const saveRoomSongEdit = async (
    roomId: string,
    lists: SongLists,
    song: Song,
    patch: SongPatch,
    baseHash: string,
  ) => {
    const updatedSong = { ...song, ...patch };
    const update = (item: Song) =>
      item.id === song.id ? { ...item, ...patch } : item;
    const finalSongLists = {
      ...lists,
      queued: lists.queued.map(update),
      singing: lists.singing && update(lists.singing),
      sung: lists.sung.map(update),
    };
    const hash = getHash(finalSongLists);
    if (hash !== baseHash) {
      publishRoomOperation(roomId, finalSongLists, {
        type: "editSong",
        songId: song.id,
        patch,
        baseHash,
        baseIdArray: lists.queued.map((item) => item.id),
        timestamp: Date.now(),
      });
      await persistRoom(roomId, finalSongLists);
      notifyUpdate(roomId);
    }
    return { success: true, hash, song: updatedSong };
  };

  // WebSocket 路由：歌单广播与遥控共用一条连接
  const wsRouter = new Router();
  wsRouter.all("/api/ws", async (ctx) => {
    const { roomId: roomIds } = ctx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    if (!roomId || validateRoomId(roomId)) return ctx.websocket.close();
    const clientId =
      (ctx.query.nickname as string) ||
      `anon-${Math.random().toString(36).slice(-4)}`;
    const ws = ctx.websocket as IdentifiedWebSocket;
    ws.clientId = clientId;
    const features = ctx.query.features;
    ws.features = new Set(
      (Array.isArray(features) ? features.join(",") : (features ?? ""))
        .split(",")
        .map((feature) => feature.trim())
        .filter(Boolean),
    );
    if (!roomClients.has(roomId)) roomClients.set(roomId, new Set());
    const clients = roomClients.get(roomId)!;
    clients.add(ws);

    ktvLogger.info(
      `WS Connected: Room ${roomId} | Client: ${clientId} | Total: ${clients.size}`,
    );

    ctx.websocket.on("close", () => {
      clients.delete(ws);
      if (clients.size === 0) roomClients.delete(roomId);
      remoteApps.unregister(roomId, ws);
      ktvLogger.info(`WS Leave: Room: ${roomId} | Client: ${clientId}`);
    });
    ctx.websocket.on("message", (message: any, isBinary: boolean) => {
      if (isBinary || (Buffer.isBuffer(message) && message.length > 16384)) {
        return remoteApps.handleInvalidMessage(ws);
      }
      let data: any;
      try {
        data = JSON.parse(message.toString());
      } catch {
        return remoteApps.handleInvalidMessage(ws);
      }
      if (data?.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
        return;
      }
      // remote: 前缀的消息全部交给遥控模块。
      if (typeof data?.type === "string" && data.type.startsWith("remote:")) {
        void remoteApps.handleMessage(roomId, ws, data);
      }
    });
    ctx.websocket.on("error", (err: unknown) =>
      console.error("WS Error Details:", err),
    );
    ctx.websocket.on("close", (code: string, reason: string) =>
      console.log("Closed with:", code, reason),
    );
  });

  // rid中间件
  const ridMiddleware = createRidMiddleware(storage, RID_EXPIRED_TIME);
  router.use(ridMiddleware);

  router.get("/api/remote/state", async (ctx) => {
    ctx.set("Cache-Control", "no-store");
    const roomId = Array.isArray(ctx.query.roomId)
      ? ctx.query.roomId[0]
      : ctx.query.roomId;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      ctx.status = 400;
      ctx.body = { success: false, msg: roomIdError };
      return;
    }
    if (!(await ensureRoom(roomId))) {
      ctx.status = 404;
      ctx.body = { success: false, msg: "房间不存在" };
      return;
    }
    ctx.body = { success: true, apps: remoteApps.list(roomId) };
  });

  // WS 关闭时控制端用 HTTP 下发命令；与 WS 通道共用转发逻辑。
  router.post("/api/remote/command", async (ctx) => {
    ctx.set("Cache-Control", "no-store");
    const roomId = Array.isArray(ctx.query.roomId)
      ? ctx.query.roomId[0]
      : ctx.query.roomId;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      ctx.status = 400;
      ctx.body = { success: false, msg: roomIdError };
      return;
    }
    if (!(await ensureRoom(roomId))) {
      ctx.status = 404;
      ctx.body = { success: false, msg: "房间不存在" };
      return;
    }
    const result = remoteApps.forwardCommand(roomId, ctx.request.body);
    if (result.ok === false) {
      ctx.status = result.reason === "offline" ? 409 : 400;
      ctx.body = {
        success: false,
        msg: result.reason === "offline" ? "执行端不在线" : "命令不合法",
      };
      return;
    }
    ctx.body = { success: true };
  });

  // 创建房间：已存在则拒绝，防止两拨人用同一房间号串房
  router.post("/api/createRoom", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError)
      return (koaCtx.body = { success: false, msg: roomIdError });
    // 生成存档身份 uuid（live 维度仍以 roomId 为指针）
    const uuid = randomUUID();
    const emptySongLists = songListTools.getEmptySongLists(uuid);
    const created = await storage.setIfAbsent(
      DATABASE_NAME,
      roomId,
      emptySongLists,
      CACHE_EXPIRE_TIME,
    );
    if (!created) {
      ktvLogger.debug("CREATE REJECT", roomId, "already exists");
      return (koaCtx.body = { success: false, msg: "房间已存在" });
    }
    // 落一条空存档（尽力而为，失败不影响 live）
    archiveStore.upsert(uuid, roomId, emptySongLists);
    roomSongsCache[roomId] = emptySongLists;
    roomOpCache[roomId] = [];
    ktvLogger.info("Room created:", roomId);
    koaCtx.body = { success: true, roomId };
  });

  // 检查房间是否存在（用于加入房间前的校验）
  router.get("/api/roomExists", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    if (!roomId || validateRoomId(roomId)) {
      return (koaCtx.body = { exists: false });
    }
    const roomData = await storage.get(DATABASE_NAME, roomId);
    const expectedUuid = koaCtx.query.uuid;
    koaCtx.body = {
      exists:
        roomData !== undefined &&
        (!expectedUuid || (roomData as SongLists).uuid === expectedUuid),
    };
  });

  // 存档只读接口：按 uuid 查看历史房间数据（存档维度，与 live 房间无关，不写任何缓存）
  router.get("/api/roomArchive", async (koaCtx) => {
    const { uuid: uuids } = koaCtx.query;
    const uuid = Array.isArray(uuids) ? uuids.at(0) : uuids;
    if (typeof uuid !== "string" || uuid.length === 0) {
      koaCtx.status = 400;
      koaCtx.body = { success: false, msg: "缺少 uuid" };
      return;
    }
    const archive = archiveStore.getByUuid(uuid);
    if (!archive) {
      koaCtx.status = 404;
      koaCtx.body = { success: false, msg: "存档不存在" };
      return;
    }
    let active: boolean | null = null;
    try {
      const live = await storage.get<SongLists>(DATABASE_NAME, archive.roomId);
      active = live?.uuid === archive.uuid;
    } catch (error) {
      if (!(error instanceof StorageUnavailableError)) throw error;
      ktvLogger.warn("[RoomArchive]", "Redis unavailable; live status unknown");
    }
    koaCtx.body = {
      success: true,
      uuid: archive.uuid,
      roomId: archive.roomId,
      songLists: archive.songLists,
      createdAt: archive.createdAt,
      updatedAt: archive.updatedAt,
      active,
    };
  });

  // 获取歌曲列表及当前哈希
  router.get("/api/songListInfo", async (koaCtx) => {
    const { roomId: roomIds, lastHash: clientHashs } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    if (!roomId || validateRoomId(roomId)) {
      return (koaCtx.body = { success: false, msg: "无效的房间号" });
    }
    const clientHash = Array.isArray(clientHashs)
      ? clientHashs.at(0)
      : clientHashs;
    ktvLogger.debug("get: ", roomId, clientHash);
    // 房间不存在时返回 404（不再自动创建空房，避免串房）
    const currentSongLists = await ensureRoom(roomId);
    if (currentSongLists === null) {
      ktvLogger.debug("ROOM NOT FOUND:", roomId);
      koaCtx.status = 404;
      koaCtx.body = { success: false, msg: "房间不存在" };
      return;
    }
    const serverHash = getHash(currentSongLists);

    // clientHash 为空或不匹配时
    if (clientHash && clientHash === serverHash) {
      return (koaCtx.body = {
        changed: false,
        hash: serverHash,
        uuid: currentSongLists.uuid,
      });
    }

    koaCtx.body = {
      changed: true,
      list: currentSongLists,
      hash: serverHash,
    };
  });

  // 打乱歌曲接口
  router.post("/api/shuffle", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    ktvLogger.debug("shuffle: ", roomId);
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      ktvLogger.debug("REJECT", "Room not found");
      koaCtx.body = { success: false, msg: roomIdError || "无效的房间号" };
      return;
    }

    const loaded = await ensureRoom(roomId);
    if (loaded === null) {
      ktvLogger.debug("REJECT", "Room not found");
      koaCtx.body = { success: false, msg: "房间不存在" };
      return;
    }
    // await 恢复后取当前内存版本，后续读写在同一同步段内完成
    const allSongLists = roomSongsCache[roomId] ?? loaded;
    const groups = new Map<string, Song[]>();
    for (const song of allSongLists.queued) {
      const addedBy = song.addedBy?.trim() || "";
      if (!groups.has(addedBy)) groups.set(addedBy, []);
      groups.get(addedBy)!.push(song);
    }

    const positionedSongs: { song: Song; position: number }[] = [];
    for (const group of groups.values()) {
      for (let i = group.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [group[i], group[j]] = [group[j], group[i]];
      }

      const step = 1 / group.length;
      const offset = Math.random() * step;
      group.forEach((song, i) => {
        // 沿圆环分散，同组相邻位置的间隔为基础间隔的 80%～120%。
        const jitter = (Math.random() - 0.5) * 0.2 * step;
        const position = (offset + i * step + jitter + 1) % 1;
        positionedSongs.push({ song, position });
      });
    }
    const pendingSongs = positionedSongs
      .sort((a, b) => a.position - b.position)
      .map(({ song }) => song);

    const finalSongLists: SongLists = {
      ...allSongLists,
      queued: pendingSongs,
    };

    // 重置缓存
    roomSongsCache[roomId] = finalSongLists;
    roomOpCache[roomId] = [];
    await persistRoom(roomId, finalSongLists);
    const finalHash = getHash(finalSongLists);
    koaCtx.body = { success: true, hash: finalHash };
    notifyUpdate(roomId);
  });

  // 切歌接口 (下一首)
  router.post("/api/nextSong", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const { idArrayHash } = koaCtx.request.body as { idArrayHash: string };
    ktvLogger.debug("nextSong: ", roomId, idArrayHash);

    const loaded = await ensureRoom(roomId);
    if (loaded === null)
      return (koaCtx.body = { success: false, msg: "房间不存在" });
    // await 恢复后取当前内存版本，后续读写在同一同步段内完成
    const currentSongLists = roomSongsCache[roomId] ?? loaded;
    const currentQueue = currentSongLists.queued;

    if (!currentQueue?.length) {
      // 队列为空：如果有正在唱的歌，把它放到已唱（避免重复）并清空 singing
      if (currentSongLists.singing) {
        // 旧请求可能刚把最后一首切上来，不能再次用它结束这首歌
        if (idArrayHash !== getHash(currentSongLists)) {
          return (koaCtx.body = { success: false, code: "REJECT" });
        }
        if (
          !currentSongLists.sung.length ||
          currentSongLists.sung[currentSongLists.sung.length - 1].id !==
            currentSongLists.singing.id
        ) {
          currentSongLists.sung.push(currentSongLists.singing);
        }
        const finishedSong = currentSongLists.singing;
        currentSongLists.singing = null;
        const finalHash = getHash(roomSongsCache[roomId]);
        await persistRoom(roomId, roomSongsCache[roomId]);
        koaCtx.body = { success: true, hash: finalHash, song: finishedSong };
        notifyUpdate(roomId);
        return;
      }
      return (koaCtx.body = { success: false, msg: "队列中没有待唱歌曲" });
    }

    // 把他从待唱列表中删除
    const toIndex = -1;

    const serverHash = getHash(currentSongLists);
    const nowIdArray = currentQueue.map((s) => s.id);
    const logs = roomOpCache[roomId] || [];
    const latest = idArrayHash === serverHash;
    let hitIdx = -1;
    if (!latest) {
      for (let i = logs.length - 1; i >= 0; i--) {
        if (logs[i].baseHash === idArrayHash) {
          hitIdx = i;
          break;
        }
      }
      if (hitIdx === -1)
        return (koaCtx.body = { success: false, code: "REJECT" });
    }

    const baseIdArray = latest ? nowIdArray : [...logs[hitIdx].baseIdArray];
    const laterOps = latest ? [] : [...logs.slice(hitIdx)];
    // 按调用方当时所见队列的队首（baseIdArray[0]）切歌，支持投屏端等在未完成全量同步时乐观切歌
    // TODO(next-song-stale-check) 目标歌已在唱时旧请求目前返回 REJECT，而更旧版本的队首若仍在待唱反而能继续切走；后续需结合请求时的 singing 区分重试与过期切歌。
    const nextSong = currentQueue.find((s) => s.id === baseIdArray[0]);
    if (!nextSong) return (koaCtx.body = { success: false, code: "REJECT" });
    // 记录执行前的服务端快照，供后续请求变基。
    const currentOp: QueueOpLog = {
      type: "queue",
      baseIdArray: nowIdArray,
      baseHash: serverHash,
      song: nextSong,
      toIndex: toIndex,
      timestamp: Date.now(),
    };
    ktvLogger.trace("nextSong OP: ", roomId, currentOp);
    try {
      const finalQueuedSongs = songOperation(
        [...currentQueue],
        baseIdArray,
        laterOps,
        currentOp,
      );
      logs.push(currentOp);
      if (logs.length > 50) logs.shift();
      roomOpCache[roomId] = logs;
      roomSongsCache[roomId].queued = finalQueuedSongs;
      // 把singing的歌曲放到sung, 把nextSong放到singing
      // 为了避免重复添加，检查id是否为nextSong，如果已经是了就不添加
      if (
        currentSongLists.singing &&
        currentSongLists.singing.id !== nextSong.id
      ) {
        currentSongLists.sung.push(currentSongLists.singing);
      }
      currentSongLists.singing = nextSong;

      const finalHash = getHash(roomSongsCache[roomId]);
      await persistRoom(roomId, roomSongsCache[roomId]);
      koaCtx.body = { success: true, hash: finalHash };
      notifyUpdate(roomId);
    } catch (e) {
      if (e instanceof StorageUnavailableError) throw e;
      ktvLogger.debug("REJECT");
      koaCtx.body = { success: false, code: "REJECT" };
    }
  });

  // 切回上一首 (上一首)
  router.post("/api/prevSong", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const { idArrayHash } = koaCtx.request.body as { idArrayHash: string };
    ktvLogger.debug("prevSong: ", roomId, idArrayHash);

    const loaded = await ensureRoom(roomId);
    if (loaded === null)
      return (koaCtx.body = { success: false, msg: "房间不存在" });
    // await 恢复后取当前内存版本，后续读写在同一同步段内完成
    const currentSongLists = roomSongsCache[roomId] ?? loaded;
    const currentQueue = currentSongLists.queued;

    // 上一首按当前播放状态执行，拒绝旧请求，避免重复回退。
    if (idArrayHash !== getHash(currentSongLists)) {
      return (koaCtx.body = { success: false, code: "REJECT" });
    }
    const baseIdArray = currentQueue.map((s) => s.id);
    const logs = roomOpCache[roomId] || [];

    if (!currentSongLists.sung?.length) {
      if (currentSongLists.singing) {
        // 把正在唱的歌放到队列头（通过 songOperation，记录到 OpLog）
        const currentSinging = currentSongLists.singing as Song;
        const currentOp: QueueOpLog = {
          type: "queue",
          baseIdArray: baseIdArray,
          baseHash: idArrayHash,
          song: currentSinging,
          toIndex: 0,
          timestamp: Date.now(),
        };
        const finalQueuedSongs = songOperation(
          [...currentQueue],
          baseIdArray,
          [],
          currentOp,
        );
        logs.push(currentOp);
        if (logs.length > 50) logs.shift();
        roomOpCache[roomId] = logs;
        roomSongsCache[roomId].queued = finalQueuedSongs;

        currentSongLists.singing = null;
        const finalHash = getHash(roomSongsCache[roomId]);
        await persistRoom(roomId, roomSongsCache[roomId]);
        koaCtx.body = { success: true, hash: finalHash };
        notifyUpdate(roomId);
        return;
      }
      return (koaCtx.body = { success: false, msg: "没有上一首可返回" });
    }

    const prevSong = currentSongLists.sung[currentSongLists.sung.length - 1];
    const currentSinging = currentSongLists.singing;

    // 如果 currentSinging 与 prevSong 相同，直接移出 sung 并返回（避免重复操作/插入队列）
    if (currentSinging && currentSinging.id === prevSong.id) {
      const lastIdx = currentSongLists.sung.findIndex(
        (s) => s.id === prevSong.id,
      );
      if (lastIdx !== -1) currentSongLists.sung.splice(lastIdx, 1);
      // singing already equals prevSong, 不改变 queued
      const finalHash = getHash(roomSongsCache[roomId]);
      await persistRoom(roomId, roomSongsCache[roomId]);
      koaCtx.body = { success: true, hash: finalHash, song: prevSong };
      notifyUpdate(roomId);
      return;
    }

    // 如果有正在唱的歌，则构造 OpLog 将其移回队列头
    const currentOp: QueueOpLog | null = currentSinging
      ? {
          type: "queue",
          baseIdArray: baseIdArray,
          baseHash: idArrayHash,
          song: currentSinging,
          toIndex: 0,
          timestamp: Date.now(),
        }
      : null;

    try {
      const finalQueuedSongs = currentOp
        ? songOperation([...currentQueue], baseIdArray, [], currentOp)
        : [...currentQueue];
      if (currentOp) {
        logs.push(currentOp);
        if (logs.length > 50) logs.shift();
        roomOpCache[roomId] = logs;
        roomSongsCache[roomId].queued = finalQueuedSongs;
      }
      // 把 prevSong 从 sung 移出并设为 singing（避免重复）
      const lastIdx = currentSongLists.sung.findIndex(
        (s) => s.id === prevSong.id,
      );
      if (lastIdx !== -1) currentSongLists.sung.splice(lastIdx, 1);

      if (
        currentSongLists.singing &&
        currentSongLists.singing.id === prevSong.id
      ) {
        // already singing; do nothing
      } else {
        currentSongLists.singing = prevSong;
      }

      const finalHash = getHash(roomSongsCache[roomId]);
      await persistRoom(roomId, roomSongsCache[roomId]);
      koaCtx.body = { success: true, hash: finalHash, song: prevSong };
      notifyUpdate(roomId);
    } catch (e) {
      if (e instanceof StorageUnavailableError) throw e;
      ktvLogger.debug("REJECT");
      koaCtx.body = { success: false, code: "REJECT" };
    }
  });

  // 把已唱歌曲撤回到待唱顶部
  router.post("/api/undoSung", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const { idArrayHash, songId } = koaCtx.request.body as {
      idArrayHash: string;
      songId?: string;
    };
    ktvLogger.debug("undoSung: ", roomId, idArrayHash, songId);

    const loaded = await ensureRoom(roomId);
    if (loaded === null)
      return (koaCtx.body = { success: false, msg: "房间不存在" });
    // await 恢复后取当前内存版本，后续读写在同一同步段内完成
    const currentSongLists = roomSongsCache[roomId] ?? loaded;
    const currentQueue = currentSongLists.queued;

    const serverHash = getHash(currentSongLists);
    const nowIdArray = currentQueue.map((s) => s.id);
    const logs = roomOpCache[roomId] || [];
    const latest = idArrayHash === serverHash;
    let hitIdx = -1;
    if (!latest) {
      for (let i = logs.length - 1; i >= 0; i--) {
        if (logs[i].baseHash === idArrayHash) {
          hitIdx = i;
          break;
        }
      }
      if (hitIdx === -1)
        return (koaCtx.body = { success: false, code: "REJECT" });
    }

    const baseIdArray = latest ? nowIdArray : [...logs[hitIdx].baseIdArray];
    const laterOps = latest ? [] : [...logs.slice(hitIdx)];

    // 找到目标已唱歌曲
    let targetSong = songId
      ? currentSongLists.sung.find((s) => s.id === songId)
      : undefined;
    // 如果未指定 songId，则默认取最后一首已唱
    if (!targetSong && currentSongLists.sung.length > 0) {
      targetSong = currentSongLists.sung[currentSongLists.sung.length - 1];
    }

    if (!targetSong)
      return (koaCtx.body = { success: false, msg: "未找到已唱歌曲" });

    // 如果已在队列中，则直接从 sung 中移除并返回
    if (currentQueue.some((s) => s.id === targetSong.id)) {
      const idx = currentSongLists.sung.findIndex(
        (s) => s.id === targetSong.id,
      );
      if (idx !== -1) currentSongLists.sung.splice(idx, 1);
      const finalHash = getHash(roomSongsCache[roomId]);
      await persistRoom(roomId, roomSongsCache[roomId]);
      koaCtx.body = { success: true, hash: finalHash };
      notifyUpdate(roomId);
      return;
    }

    // 记录执行前的服务端快照，供后续请求变基。
    const currentOp: QueueOpLog = {
      type: "queue",
      baseIdArray: nowIdArray,
      baseHash: serverHash,
      song: targetSong,
      toIndex: 0,
      timestamp: Date.now(),
    };

    try {
      const finalQueuedSongs = songOperation(
        [...currentQueue],
        baseIdArray,
        laterOps,
        currentOp,
      );
      logs.push(currentOp);
      if (logs.length > 50) logs.shift();
      roomOpCache[roomId] = logs;
      roomSongsCache[roomId].queued = finalQueuedSongs;

      // 从 sung 中移除
      const lastIdx = currentSongLists.sung.findIndex(
        (s) => s.id === targetSong.id,
      );
      if (lastIdx !== -1) currentSongLists.sung.splice(lastIdx, 1);

      const finalHash = getHash(roomSongsCache[roomId]);
      await persistRoom(roomId, roomSongsCache[roomId]);
      koaCtx.body = { success: true, hash: finalHash, song: targetSong };
      notifyUpdate(roomId);
    } catch (e) {
      if (e instanceof StorageUnavailableError) throw e;
      ktvLogger.debug("REJECT");
      koaCtx.body = { success: false, code: "REJECT" };
    }
  });

  // 解析 B 站视频、番剧和分享短链接。
  router.post("/api/parseLink", async (koaCtx) => {
    const { link: rawLink } = (koaCtx.request.body || {}) as { link?: unknown };
    if (typeof rawLink !== "string") {
      koaCtx.status = 400;
      koaCtx.body = { success: false, msg: "链接不能为空" };
      return;
    }
    let link = rawLink.trim();
    ktvLogger.debug("parse link: ", link);
    // 如果是 B 站链接
    if (
      link &&
      (link.startsWith("bilibili://") ||
        isBilibiliUrl(link) ||
        link.match(/BV[a-zA-Z0-9]{10}/i))
    ) {
      const biliData = await resolveBilibiliData(link);
      if (biliData) {
        // 更新 URL
        link = biliData.url;
      }
    }
    koaCtx.body = { success: true, link };
  });

  router.get("/api/bilibiliSearch", async (koaCtx) => {
    const { keyword: keywords } = koaCtx.query;
    const keyword = Array.isArray(keywords) ? keywords.at(0) : keywords;
    if (!keyword?.trim()) {
      koaCtx.body = { success: true, items: [] };
      return;
    }

    try {
      const cacheKey = getSearchCacheKey(keyword);
      const catalog = await getSearchCatalog();
      const catalogClickCounts = await getSearchClickCounts(catalog);
      const localMatches = filterCachedBilibiliSearchVideos(
        catalog,
        keyword,
        catalogClickCounts,
      );
      ktvLogger.info(
        `[Search] keyword="${keyword}" cacheKey="${cacheKey}" catalog=${catalog.length} localMatches=${localMatches.length}`,
      );

      let items: BilibiliSearchVideo[] = localMatches.slice(0, 20);

      if (items.length < 8) {
        let remoteOrExact = await storage.get<BilibiliSearchVideo[]>(
          SEARCH_CACHE_NAMESPACE,
          cacheKey,
        );
        const fromSearchCache = !!remoteOrExact?.length;
        if (!remoteOrExact?.length) {
          ktvLogger.info(`[Search] calling Bilibili API for "${keyword}"`);
          const { items: rawItems, directBvids } =
            await searchBilibiliKtvVideos(keyword);
          const beforeFilter = rawItems.length;
          remoteOrExact = filterBilibiliSearchVideosByRelevance(
            rawItems,
            keyword,
            directBvids,
          );
          ktvLogger.info(
            `[Search] API raw=${beforeFilter} direct=${directBvids.size} after-filter=${remoteOrExact.length}`,
          );
          await fetchBilibiliVideoParts(remoteOrExact);
          await storage.set(
            SEARCH_CACHE_NAMESPACE,
            cacheKey,
            remoteOrExact,
            SEARCH_CACHE_EXPIRE_TIME,
          );
        } else {
          ktvLogger.info(
            `[Search] search-cache hit for "${cacheKey}" items=${remoteOrExact.length}`,
          );
        }

        /*TODO
                    /api/bilibiliSearch 在缓存回写时会把 mergedCatalog 整体写回 Redis，
                    但没有任何上限或裁剪逻辑（mergeBilibiliSearchVideos(catalog, remoteOrExact) 会持续累加）。
                    在搜索频繁/关键词多的情况下，这个全局目录可能无限增长，
                    导致 Redis 单 key 体积膨胀、getSearchClickCounts(mergedCatalog) 的 mget 变大、
                    以及每次请求合并/排序的 CPU 开销上升。
                    建议在写入前对 catalog 做容量控制
                    （例如只保留 Top-N 的高分/高点击/有优先 tag 的条目，或按时间/点击做淘汰），
                    并避免对超大 catalog 做全量 clickCounts 拉取。
                 */
        const mergedCatalog = mergeBilibiliSearchVideos(catalog, remoteOrExact);
        await saveSearchCatalog(mergedCatalog);

        const mergedClickCounts = await getSearchClickCounts(mergedCatalog);
        const refreshedLocalMatches = filterCachedBilibiliSearchVideos(
          mergedCatalog,
          keyword,
          mergedClickCounts,
        );
        const remoteSorted = sortBilibiliSearchVideos(
          remoteOrExact,
          keyword,
          mergedClickCounts,
        );
        items = mergeBilibiliSearchVideos(
          refreshedLocalMatches,
          remoteSorted,
        ).slice(0, 20);
        ktvLogger.info(
          `[Search] fromSearchCache=${fromSearchCache} refreshedLocalMatches=${refreshedLocalMatches.length} remoteSorted=${remoteSorted.length} finalItems=${items.length}`,
        );
      } else {
        ktvLogger.info(`[Search] catalog-only path items=${items.length}`);
      }

      const clickCounts = await getSearchClickCounts(items);
      const sortedItems = sortBilibiliSearchVideos(items, keyword, clickCounts);
      ktvLogger.info(
        `[Search] returning ${sortedItems.length} items for "${keyword}"`,
      );
      koaCtx.body = {
        success: true,
        keyword: normalizeSearchText(keyword),
        items: attachProxyImage(sortedItems),
      };
    } catch (error) {
      if (error instanceof StorageUnavailableError) throw error;
      ktvLogger.error("Bilibili search failed", error);
      koaCtx.status = 500;
      koaCtx.body = {
        success: false,
        msg: error instanceof Error ? error.message : "Bilibili search failed",
      };
    }
  });

  router.post("/api/bilibiliSearch/select", async (koaCtx) => {
    const { bvid } = koaCtx.request.body as { bvid?: string };
    if (!bvid) {
      koaCtx.body = { success: false, msg: "Missing bvid" };
      return;
    } else if (!BVID_REGEX.test(bvid)) {
      koaCtx.body = { success: false, msg: "Invalid bvid" };
      return;
    }

    const updated = await storage.increment(
      SEARCH_CLICK_NAMESPACE,
      bvid,
      SEARCH_CLICK_TTL_MS,
    );
    if (typeof updated !== "number") {
      koaCtx.status = 503;
      koaCtx.body = { success: false, msg: "Click counter unavailable" };
      return;
    }
    koaCtx.body = { success: true };
  });

  router.get("/api/bilibiliImage", async (koaCtx) => {
    if (!ENABLE_BILIBILI_IMAGE_PROXY) {
      koaCtx.status = 500;
      koaCtx.body = {
        success: false,
        msg: "Image proxy is disabled",
      };
      return;
    }
    const { url: urls } = koaCtx.query;
    const imageUrl = Array.isArray(urls) ? urls.at(0) : urls;
    if (!imageUrl) {
      koaCtx.status = 400;
      koaCtx.body = "Missing url";
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(imageUrl);
    } catch {
      koaCtx.status = 400;
      koaCtx.body = "Invalid url";
      return;
    }

    if (parsedUrl.protocol !== "https:") {
      koaCtx.status = 403;
      koaCtx.body = "Forbidden protocol";
      return;
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (!(hostname === "hdslb.com" || hostname.endsWith(".hdslb.com"))) {
      koaCtx.status = 403;
      koaCtx.body = "Forbidden host";
      return;
    }

    const cached = imageCache.get(imageUrl);
    if (cached) {
      koaCtx.set("Content-Type", cached.contentType);
      koaCtx.set("Cache-Control", "public, max-age=86400");
      koaCtx.body = cached.buffer;
      return;
    }

    try {
      const response = await axios.get<ArrayBuffer>(imageUrl, {
        responseType: "arraybuffer",
        maxRedirects: 0,
        timeout: IMAGE_PROXY_TIMEOUT_MS,
        maxContentLength: IMAGE_PROXY_MAX_BYTES,
        maxBodyLength: IMAGE_PROXY_MAX_BYTES,
        validateStatus: (status) => status >= 200 && status < 300,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
          Referer: "https://www.bilibili.com/",
        },
      });
      const buffer = Buffer.from(response.data);
      const contentType = response.headers["content-type"] || "image/jpeg";
      const contentTypeStr = typeof contentType === "string" ? contentType : "";
      if (!contentTypeStr.startsWith("image/")) {
        koaCtx.status = 502;
        koaCtx.body = "Image fetch failed";
        return;
      }
      imageCache.set(imageUrl, {
        buffer,
        contentType: contentTypeStr,
      });
      koaCtx.set("Content-Type", contentTypeStr);
      koaCtx.set("Cache-Control", "public, max-age=86400");
      koaCtx.body = buffer;
    } catch (error) {
      ktvLogger.warn(
        "Bilibili image proxy failed",
        imageUrl,
        error instanceof Error ? error.message : error,
      );
      koaCtx.status = 502;
      koaCtx.body = "Image fetch failed";
    }
  });

  const readInsertMode = (value: unknown) =>
    value === undefined ? "rotation" : isInsertMode(value) ? value : null;

  // 添加歌曲：按加歌方式由服务端决定位置，不依赖客户端 Hash 或位置。
  router.post("/api/addSong", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const { song, insertMode: rawInsertMode } = (koaCtx.request.body ||
      {}) as AddSongBody;
    const insertMode = readInsertMode(rawInsertMode);
    if (!insertMode)
      return (koaCtx.body = { success: false, msg: "无效的加歌方式" });

    const songError = await prepareSong(song);
    if (songError) return (koaCtx.body = { success: false, msg: songError });

    const result = await addRoomSongs(roomId, [song], insertMode);
    if (!result) return (koaCtx.body = { success: false, msg: "房间不存在" });
    const { hash, added, skipped, queued } = result;
    const index = added[0] ? queued.indexOf(added[0]) : undefined;
    koaCtx.body = { success: true, hash, song: added[0] ?? skipped[0], index };
  });

  router.post("/api/addSongs", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError)
      return (koaCtx.body = { success: false, msg: roomIdError });

    const { songs, insertMode: rawInsertMode } = (koaCtx.request.body ||
      {}) as { songs?: unknown; insertMode?: unknown };
    const insertMode = readInsertMode(rawInsertMode);
    if (!insertMode)
      return (koaCtx.body = { success: false, msg: "无效的加歌方式" });
    if (!Array.isArray(songs) || songs.length === 0)
      return (koaCtx.body = { success: false, msg: "请选择要添加的歌曲" });
    if (songs.length > MAX_SONGS_PER_BATCH)
      return (koaCtx.body = {
        success: false,
        msg: `每次最多添加 ${MAX_SONGS_PER_BATCH} 首歌曲`,
      });

    const errors = await Promise.all(songs.map((song) => prepareSong(song)));
    const index = errors.findIndex((error) => error !== null);
    if (index !== -1)
      return (koaCtx.body = { success: false, index, msg: errors[index] });

    const result = await addRoomSongs(roomId, songs, insertMode);
    if (!result) return (koaCtx.body = { success: false, msg: "房间不存在" });
    const { hash, added, skipped } = result;
    koaCtx.body = {
      success: true,
      hash,
      addedIds: added.map(({ id }) => id),
      skippedIds: skipped.map(({ id }) => id),
    };
  });

  // 编辑歌曲信息：按 songId 更新标题或链接，并写入 editSong 日志
  router.post("/api/editSong", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError)
      return (koaCtx.body = { success: false, msg: roomIdError });

    const { songId, patch } = (koaCtx.request.body || {}) as {
      songId: string;
      patch: SongPatch;
    };
    const songIdError = validateSongId(songId);
    if (songIdError)
      return (koaCtx.body = { success: false, msg: songIdError });
    if (
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch) ||
      (patch.title === undefined && patch.url === undefined)
    ) {
      return (koaCtx.body = {
        success: false,
        msg: "请填写要修改的歌曲名称或链接",
      });
    }
    const changes: SongPatch = {};
    if (patch.title !== undefined) {
      const titleError = validateSongTitle(patch.title);
      if (titleError)
        return (koaCtx.body = { success: false, msg: titleError });
      changes.title = patch.title;
    }

    // 确保房间存在，防止对不存在的房间写入数据
    const loaded = await ensureRoom(roomId);
    if (!loaded) return (koaCtx.body = { success: false, msg: "房间不存在" });
    // 修改链接时走 prepareSong 归一化并解析 B 站分 P
    if (patch.url !== undefined) {
      if (typeof patch.url !== "string" || !patch.url.trim()) {
        return (koaCtx.body = { success: false, msg: "歌曲链接不能为空" });
      }
      const song = findRoomSong(roomSongsCache[roomId] || loaded, songId);
      if (!song)
        return (koaCtx.body = {
          success: false,
          code: "REJECT",
          msg: "歌曲已移除",
        });
      const candidate = { ...song, ...changes, url: patch.url };
      const songError = await prepareSong(candidate);
      if (songError) return (koaCtx.body = { success: false, msg: songError });
      changes.url = candidate.url;
    }

    // await 恢复后重取当前内存歌单并再次确认歌曲还在，后续更新在同步段内完成
    const lists = roomSongsCache[roomId] || loaded;
    const song = findRoomSong(lists, songId);
    if (!song)
      return (koaCtx.body = {
        success: false,
        code: "REJECT",
        msg: "歌曲已移除",
      });
    koaCtx.body = await saveRoomSongEdit(
      roomId,
      lists,
      song,
      changes,
      getHash(lists),
    );
  });

  // TODO(legacy-song-edit) 客户端迁移到 /api/editSong 后，删除旧入口。
  router.post("/api/editCurrentSong", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const { idArrayHash, song } = (koaCtx.request.body || {}) as {
      idArrayHash: string;
      song: Song;
    };

    const songError = await prepareSong(song);
    if (songError) return (koaCtx.body = { success: false, msg: songError });

    const loadedSongLists = await ensureRoom(roomId);
    if (loadedSongLists === null)
      return (koaCtx.body = { success: false, msg: "房间不存在" });
    const allSongLists = roomSongsCache[roomId] || loadedSongLists;
    const currentSong = allSongLists.singing;
    if (!currentSong || currentSong.id !== song.id) {
      return (koaCtx.body = {
        success: false,
        code: "REJECT",
        msg: "当前歌曲已切换",
      });
    }
    if (idArrayHash !== getHash(allSongLists)) {
      return (koaCtx.body = { success: false, code: "REJECT" });
    }

    const updatedSong: Song = {
      ...currentSong,
      title: song.title,
      url: song.url,
    };
    const finalSongLists: SongLists = { ...allSongLists, singing: updatedSong };
    const finalHash = getHash(finalSongLists);
    roomSongsCache[roomId] = finalSongLists;
    await persistRoom(roomId, finalSongLists);
    koaCtx.body = { success: true, hash: finalHash, song: updatedSong };
    notifyUpdate(roomId);
  });

  // Move/Add/Delete 逻辑
  router.post("/api/songOperation", async (koaCtx) => {
    const { roomId: roomIds } = koaCtx.query;
    const roomId = Array.isArray(roomIds) ? roomIds.at(0) : roomIds;
    const roomIdError = validateRoomId(roomId);
    if (!roomId || roomIdError) {
      ktvLogger.debug("REJECT", "Invalid Room ID");
      return (koaCtx.body = { success: false, msg: roomIdError });
    }
    const body = (koaCtx.request.body || {}) as SongOperationBody;
    const { idArrayHash, song: input, toIndex } = body;
    ktvLogger.debug(
      "post:",
      roomId,
      "base on",
      idArrayHash,
      "put",
      input?.id,
      "to",
      toIndex,
    );

    const songIdError = validateSongId(input?.id);
    if (songIdError)
      return (koaCtx.body = { success: false, msg: songIdError });

    // 确保房间存在，防止对不存在的房间写入数据
    const loadedSongLists = await ensureRoom(roomId);
    if (loadedSongLists === null)
      return (koaCtx.body = { success: false, msg: "房间不存在" });

    // 只按 ID 移动或删除，歌曲内容以服务端为准。
    // 带 title/url 时按顺带修改处理，兼容旧客户端原位移动改歌和插入新歌。
    const hasContent = input.title !== undefined || input.url !== undefined;
    let candidate: Song | null = null;
    if (toIndex !== -1 && hasContent) {
      const stored = findRoomSong(
        roomSongsCache[roomId] || loadedSongLists,
        input.id,
      );
      candidate = {
        ...(stored ?? { id: input.id, addedBy: input.addedBy }),
        title: input.title ?? stored?.title ?? "",
        url: input.url ?? stored?.url ?? "",
      };
      const songError = await prepareSong(candidate);
      if (songError) return (koaCtx.body = { success: false, msg: songError });
    }

    // await 恢复后取当前内存版本，后续计算和发布在同一同步执行段完成。
    const allSongLists = roomSongsCache[roomId] || loadedSongLists;
    const queueSongList = [...allSongLists.queued];
    const serverHash = getHash(allSongLists);
    const queuedSong = queueSongList.find((s) => s.id === input.id);
    const alreadyHad = queuedSong !== undefined;

    let song: Song;
    if (toIndex === -1) {
      // 要删的歌已不在待唱队列，结果已经达成
      if (!queuedSong)
        return (koaCtx.body = { success: true, hash: serverHash });
      song = queuedSong;
    } else if (queuedSong) {
      song = candidate
        ? { ...queuedSong, title: candidate.title, url: candidate.url }
        : queuedSong;
    } else if (
      // TODO(legacy-song-add) v0.7.0 之前的客户端借此接口点歌（不带 request-id），不再兼容后删除此分支，ID 不在待唱队列时一律 REJECT。
      candidate &&
      !findRoomSong(allSongLists, input.id) &&
      // 客户端所见的待唱队列里有这首歌，说明是移动一首已被删除的歌，不能当新歌插回
      !(
        idArrayHash !== serverHash &&
        (roomOpCache[roomId] ?? [])
          .findLast((log) => log.baseHash === idArrayHash)
          ?.baseIdArray.includes(input.id)
      )
    ) {
      song = { ...candidate, addedAt: Date.now() };
    } else {
      return (koaCtx.body = {
        success: false,
        code: "REJECT",
        msg: "歌曲已移除",
      });
    }

    const currentOp: QueueOpLog = {
      type: "queue",
      // 这是提前配置好了操作
      baseIdArray: queueSongList.map((s) => s.id),
      baseHash: serverHash,
      song: song,
      // 这里的toIndex不是变基后的，songOperation函数内会自动修正
      toIndex:
        toIndex >= queueSongList?.length
          ? queueSongList.length - (alreadyHad ? 1 : 0)
          : toIndex,
      timestamp: Date.now(),
    };

    const logs: OpLog[] = roomOpCache[roomId] || [];
    const latest: boolean = idArrayHash === serverHash;
    // 这里是找最后一位匹配项
    let hitIdx = -1;
    for (let i = logs.length - 1; i >= 0; i--) {
      if (logs[i].baseHash === idArrayHash) {
        hitIdx = i;
        break;
      }
    }
    ktvLogger.trace(
      "server queued song lists:",
      queueSongList.map((s) => s.id),
    );
    ktvLogger.trace(song?.title, "FIND INDEX:", {
      hitIdx,
      latest,
      serverHash,
      logsLength: logs?.length,
    });

    // REJECT 逻辑：如果前端传来的 Hash 在日志里找不到
    // 可能是因为服务器重启导致 Log 丢失，或者前端落后太多
    if (!latest && hitIdx === -1) {
      ktvLogger.debug("REJECT");
      return (koaCtx.body = { success: false, code: "REJECT" });
    }

    const baseLog = logs.at(hitIdx);
    // 当前请求已基于最新列表时不需要历史操作日志；只有变基才依赖 baseLog。
    if (
      !latest &&
      (!baseLog?.baseIdArray || !Array.isArray(baseLog.baseIdArray))
    ) {
      return (koaCtx.body = { success: false, code: "REJECT" });
    }
    const baseIdArray = latest
      ? queueSongList.map((s) => s.id)
      : [...(baseLog?.baseIdArray ?? [])];
    const laterOps = latest ? [] : [...logs.slice(hitIdx)];

    try {
      // 执行重演逻辑，与新添加接口共用日志记录和内存更新。
      const { finalSongLists, finalHash } = applyRoomSongOperation(
        roomId,
        allSongLists,
        baseIdArray,
        laterOps,
        currentOp,
      );
      ktvLogger.debug("new hash:", finalHash);
      await persistRoom(roomId, finalSongLists);
      koaCtx.body = { success: true, hash: finalHash, song };
      notifyUpdate(roomId);
    } catch (e) {
      if (e instanceof StorageUnavailableError) throw e;
      ktvLogger.error("Operation re-run failed:", e);
      koaCtx.body = { success: false, code: "REJECT" };
      ktvLogger.debug("REJECT");
    }
  });

  /*     router.get('/test',async (koaCtx)=>{
        console.log(koaCtx.header)
        if(koaCtx.header["request-id"]==='111')
            koaCtx.body = { success: true, rid: true }
        else koaCtx.body = { success: true }
    }) */

  app.ws.use(wsRouter.routes() as any);
  app.use(router.routes()).use(router.allowedMethods());

  // 返回 app
  return {
    app,
    close: () => {
      clearInterval(cacheCleanupTimer);
      remoteApps.close();
    },
  };
}
