import { once } from "node:events";
import type { Server } from "node:http";
import request from "supertest";
import { ArchiveStore } from "@/archiveStore";
import { runKTVServer } from "@/ktvServer";
import { createTestStorage } from "@/testStorage";

const roomId = "ws-summary";
const song = (id: string) => ({
  id,
  title: `歌曲 ${id}`,
  url: `https://example.com/${id}`,
  addedBy: "点歌人",
});
let storage: ReturnType<typeof createTestStorage>;
let archive: ArchiveStore;
let runtime: ReturnType<typeof runKTVServer>;
let server: Server;
const sockets: WebSocket[] = [];

const post = (path: string, body: object) =>
  request(server).post(`/api/${path}`).query({ roomId }).send(body).expect(200);
const getList = async () =>
  (await request(server).get("/api/songListInfo").query({ roomId }).expect(200))
    .body;

async function connect(features?: string) {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("缺少监听端口");
  const url = new URL(`ws://127.0.0.1:${address.port}/api/ws?roomId=${roomId}`);
  if (features) url.searchParams.set("features", features);
  const socket = new WebSocket(url);
  sockets.push(socket);
  await once(socket, "open");
  return socket;
}

async function nextMessage(socket: WebSocket): Promise<string> {
  const [event] = await once(socket, "message");
  return event.data;
}

beforeEach(async () => {
  storage = createTestStorage();
  archive = new ArchiveStore(":memory:");
  runtime = runKTVServer(storage.storage, archive);
  server = runtime.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  expect((await post("createRoom", {})).body.success).toBe(true);
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await new Promise<void>((resolve) =>
    runtime.app.ws.server!.close(() => resolve()),
  );
  runtime.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  archive.close();
});

test("同一房间只向声明 summary 的连接推送摘要，其他连接保留原消息格式", async () => {
  const added = await post("addSongs", {
    songs: [song("A"), song("B"), song("C")],
  });
  const { body } = await post("nextSong", { idArrayHash: added.body.hash });
  const legacy = await connect();
  const caster = await connect("other,summary");
  const plain = nextMessage(legacy);
  const detailed = nextMessage(caster);
  await post("nextSong", { idArrayHash: body.hash });
  const { list, hash } = await getList();
  expect(await plain).toBe(`{"type":"UPDATE","hash":"${hash}"}`);
  expect(JSON.parse(await detailed)).toEqual({
    type: "UPDATE",
    hash,
    summary: {
      singing: list.singing,
      next: list.queued[0],
      queuedCount: 1,
      sungCount: 1,
    },
  });
});

test("删除最后一首待唱歌曲后，摘要明确清空当前歌和下一首", async () => {
  const { body } = await post("addSong", { song: song("A") });
  const socket = await connect("summary");
  const message = nextMessage(socket);
  await post("songOperation", {
    idArrayHash: body.hash,
    song: { id: "A" },
    toIndex: -1,
  });
  expect(JSON.parse(await message)).toEqual({
    type: "UPDATE",
    hash: "EMPTY_LIST_HASH",
    summary: { singing: null, next: null, queuedCount: 0, sungCount: 0 },
  });
});

test("较早的请求最后完成持久化时，仍推送最新歌单的 hash 和摘要", async () => {
  const socket = await connect("summary");
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const write = storage.mocks.set.getMockImplementation()!;
  storage.mocks.set.mockImplementationOnce(async (...args) => {
    await write(...args);
    started.resolve();
    await release.promise;
  });

  // 第一首已写入，但点歌请求还在等存储响应。让切歌先完成并广播。
  const add = post("addSong", { song: song("A") }).then((res) => res.body);
  await started.promise;
  const queued = await getList();
  const first = nextMessage(socket);
  await post("nextSong", { idArrayHash: queued.hash });
  const latest = await getList();
  const expected = {
    type: "UPDATE",
    hash: latest.hash,
    summary: {
      singing: latest.list.singing,
      next: null,
      queuedCount: 0,
      sungCount: 0,
    },
  };
  const firstUpdate = await first;

  const last = nextMessage(socket);
  release.resolve();
  expect((await add).hash).not.toBe(latest.hash);
  expect(JSON.parse(firstUpdate)).toEqual(expected);
  expect(JSON.parse(await last)).toEqual(expected);
});
