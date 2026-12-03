import request from "supertest";
import { ArchiveStore } from "@/archiveStore";
import { runKTVServer } from "@/ktvServer";
import { createTestStorage } from "@/testStorage";
import type { Song } from "@/types";

const roomId = "batch-test";
const song = (id: string): Song => ({
  id,
  title: id,
  url: "https://example.com/video",
});

let archive: ArchiveStore;
let runtime: ReturnType<typeof runKTVServer>;
let api: ReturnType<typeof request>;

const add = (song: Song) =>
  api.post("/api/addSong").query({ roomId }).send({ song });
const addSongs = (songs: Song[]) =>
  api.post("/api/addSongs").query({ roomId }).send({ songs });
const getList = async () =>
  (await api.get("/api/songListInfo").query({ roomId }).expect(200)).body;

beforeEach(async () => {
  archive = new ArchiveStore(":memory:");
  runtime = runKTVServer(createTestStorage().storage, archive);
  api = request(runtime.app.callback());
  const { body } = await api
    .post("/api/createRoom")
    .query({ roomId })
    .expect(200);
  expect(body.success).toBe(true);
});

afterEach(() => {
  runtime.close();
  archive.close();
});

test("未通过歌曲校验时，整批都不入队", async () => {
  await add(song("A")).expect(200);
  const before = await getList();

  const { body } = await addSongs([
    song("B"),
    { ...song("C"), title: "" },
    song("D"),
  ]).expect(200);

  expect(body).toMatchObject({ success: false, index: 1 });
  expect(body.msg).toEqual(expect.any(String));
  expect(await getList()).toEqual(before);
});

test("按输入顺序追加，重试时跳过待唱、正在唱和已唱的相同 ID", async () => {
  await add(song("A")).expect(200);
  const batch = [song("B"), song("B"), song("A"), song("C")];
  const { body: added } = await addSongs(batch).expect(200);
  expect(added).toMatchObject({
    success: true,
    addedIds: ["B", "C"],
    skippedIds: ["B", "A"],
  });
  expect((await getList()).list.queued.map(({ id }: Song) => id)).toEqual([
    "A",
    "B",
    "C",
  ]);

  const { body: first } = await api
    .post("/api/nextSong")
    .query({ roomId })
    .send({ idArrayHash: added.hash })
    .expect(200);
  const { body: second } = await api
    .post("/api/nextSong")
    .query({ roomId })
    .send({ idArrayHash: first.hash })
    .expect(200);
  const { body: retried } = await addSongs(batch).expect(200);

  expect(retried).toEqual({
    success: true,
    hash: second.hash,
    addedIds: [],
    skippedIds: ["B", "B", "A", "C"],
  });
  const { list } = await getList();
  expect(list.queued.map(({ id }: Song) => id)).toEqual(["C"]);
  expect(list.singing.id).toBe("B");
  expect(list.sung.map(({ id }: Song) => id)).toEqual(["A"]);
});

test("旧客户端仍能基于批量追加前的歌单移动和删除歌曲", async () => {
  await add(song("A")).expect(200);
  const { body: before } = await add(song("B")).expect(200);
  const { body: batch } = await addSongs([song("C"), song("D")]).expect(200);
  expect(batch.success).toBe(true);

  const operate = (id: string, toIndex: number) =>
    api
      .post("/api/songOperation")
      .query({ roomId })
      .send({ idArrayHash: before.hash, song: song(id), toIndex })
      .expect(200);

  expect((await operate("B", 0)).body.success).toBe(true);
  expect((await getList()).list.queued.map(({ id }: Song) => id)).toEqual([
    "B",
    "A",
    "C",
    "D",
  ]);
  expect((await operate("A", -1)).body.success).toBe(true);
  expect((await getList()).list.queued.map(({ id }: Song) => id)).toEqual([
    "B",
    "C",
    "D",
  ]);
});
