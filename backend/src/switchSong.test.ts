import request from "supertest";
import { runKTVServer } from "@/ktvServer";
import { Storage } from "@/storage";
import { ArchiveStore } from "@/archiveStore";
import { createTestStorage } from "@/testStorage";

let server: any;
let KTVServer: any;
let storage: Storage;
let archive: ArchiveStore;

beforeAll(async () => {
  storage = createTestStorage().storage;
  archive = new ArchiveStore(":memory:");
  KTVServer = runKTVServer(storage, archive);
  const koaApp = KTVServer.app;
  server = koaApp.listen();
});

afterAll(async () => {
  archive?.close();
  if (storage) {
    storage.close();
  }
  if (KTVServer) {
    KTVServer.close();
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function getList(roomId: string) {
  const res = await request(server).get(`/api/songListInfo?roomId=${roomId}`);
  return res.body;
}

async function op(roomId: string, body: any) {
  return request(server)
    .post(`/api/songOperation?roomId=${roomId}`)
    .send(body)
    .set("Content-Type", "application/json");
}

async function next(roomId: string, hash: string) {
  return request(server)
    .post(`/api/nextSong?roomId=${roomId}`)
    .send({ idArrayHash: hash })
    .set("Content-Type", "application/json");
}

async function prev(roomId: string, hash: string) {
  return request(server)
    .post(`/api/prevSong?roomId=${roomId}`)
    .send({ idArrayHash: hash })
    .set("Content-Type", "application/json");
}

const createSong = (id: string) => ({
  id,
  title: `Song ${id}`,
  url: `https://example.com/${id}`,
});

async function createRoom(roomId: string) {
  return request(server).post(`/api/createRoom?roomId=${roomId}`);
}

describe("SwitchSong next/prev flows", () => {
  test("nextSong moves queued -> singing and previous singing -> sung", async () => {
    const room = `r-${Date.now()}-1`;
    await createRoom(room);
    let list = await getList(room);
    expect(list.changed).toBe(true);
    let hash = list.hash;

    // add A
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    expect(res.body.success).toBe(true);
    hash = res.body.hash;

    // add B
    res = await op(room, {
      idArrayHash: hash,
      song: createSong("B"),
      toIndex: 1,
    });
    expect(res.body.success).toBe(true);
    hash = res.body.hash;

    // next -> A becomes singing
    res = await next(room, hash);
    expect(res.body.success).toBe(true);
    hash = res.body.hash;
    list = await getList(room);
    expect(list.list.singing.id).toBe("A");
    expect(list.list.queued.map((s: any) => s.id)).toEqual(["B"]);

    // next -> B becomes singing, A moves to sung
    res = await next(room, hash);
    expect(res.body.success).toBe(true);
    //hash = res.body.hash;
    list = await getList(room);
    expect(list.list.singing.id).toBe("B");
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);
  });

  test("nextSong when queue empty moves singing to sung and returns song", async () => {
    const room = `r-${Date.now()}-2`;
    await createRoom(room);
    let list = await getList(room);
    let hash = list.hash;

    // add A
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;

    // next -> A singing
    res = await next(room, hash);
    hash = res.body.hash;
    list = await getList(room);
    expect(list.list.singing.id).toBe("A");

    // next -> move singing to sung
    res = await next(room, hash);
    expect(res.body.success).toBe(true);
    expect(res.body.song.id).toBe("A");
    list = await getList(room);
    expect(list.list.singing).toBe(null);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);
  });

  test("nextSong with stale hash when queue empty does not finish singing", async () => {
    const room = `r-${Date.now()}-6`;
    let res = await createRoom(room);
    expect(res.body.success).toBe(true);
    let list = await getList(room);
    let hash = list.hash;

    // add A, B
    res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;
    res = await op(room, {
      idArrayHash: hash,
      song: createSong("B"),
      toIndex: 1,
    });
    hash = res.body.hash;

    // next -> A singing, B in queue
    res = await next(room, hash);
    hash = res.body.hash;
    const oldHash = hash;

    // next -> B singing, queue empty
    res = await next(room, hash);
    expect(res.body.success).toBe(true);
    hash = res.body.hash;
    list = await getList(room);
    expect(list.list.singing.id).toBe("B");
    expect(list.list.queued.map((s: any) => s.id)).toEqual([]);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);

    // repeat next with old hash -> reject, B remains singing
    res = await next(room, oldHash);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe("REJECT");
    list = await getList(room);
    expect(list.hash).toBe(hash);
    expect(list.list.singing.id).toBe("B");
    expect(list.list.queued.map((s: any) => s.id)).toEqual([]);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);

    // next with current hash -> B moves to sung
    res = await next(room, hash);
    expect(res.body.success).toBe(true);
    expect(res.body.song.id).toBe("B");
    list = await getList(room);
    expect(list.list.singing).toBe(null);
    expect(list.list.queued.map((s: any) => s.id)).toEqual([]);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A", "B"]);
  });

  test("prevSong when sung non-empty and singing exists swaps correctly", async () => {
    const room = `r-${Date.now()}-3`;
    await createRoom(room);
    let list = await getList(room);
    let hash = list.hash;

    // add A, B
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;
    res = await op(room, {
      idArrayHash: hash,
      song: createSong("B"),
      toIndex: 1,
    });
    hash = res.body.hash;

    // next -> A singing
    res = await next(room, hash);
    hash = res.body.hash;
    // next -> B singing, A to sung
    res = await next(room, hash);
    hash = res.body.hash;

    // prev -> A back to singing, B to queued head
    res = await prev(room, hash);
    expect(res.body.success).toBe(true);
    list = await getList(room);
    expect(list.list.singing.id).toBe("A");
    expect(list.list.queued[0].id).toBe("B");
    expect(list.list.sung.map((s: any) => s.id)).toEqual([]);
  });

  test("undoSung moves sung -> queued head", async () => {
    const room = `r-${Date.now()}-undo`;
    await createRoom(room);
    let list = await getList(room);
    let hash = list.hash;

    // add A, B
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;
    res = await op(room, {
      idArrayHash: hash,
      song: createSong("B"),
      toIndex: 1,
    });
    hash = res.body.hash;

    // next -> A singing
    res = await next(room, hash);
    hash = res.body.hash;
    // next -> B singing, A to sung
    res = await next(room, hash);
    hash = res.body.hash;

    list = await getList(room);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);

    // undo A
    res = await request(server)
      .post(`/api/undoSung?roomId=${room}`)
      .send({ idArrayHash: hash, songId: "A" })
      .set("Content-Type", "application/json");

    expect(res.body.success).toBe(true);
    list = await getList(room);
    expect(list.list.queued[0].id).toBe("A");
    expect(list.list.sung.map((s: any) => s.id)).toEqual([]);
  });

  test("prevSong when sung empty and singing exists moves singing -> queued", async () => {
    const room = `r-${Date.now()}-4`;
    await createRoom(room);
    let list = await getList(room);
    let hash = list.hash;

    // add A
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;

    // next -> A singing
    res = await next(room, hash);
    hash = res.body.hash;
    list = await getList(room);
    expect(list.list.singing.id).toBe("A");

    // prev -> singing moved back to queued, singing cleared
    res = await prev(room, hash);
    expect(res.body.success).toBe(true);
    list = await getList(room);
    expect(list.list.singing).toBe(null);
    expect(list.list.queued[0].id).toBe("A");
  });

  test("prevSong when sung non-empty and singing null brings last sung to singing", async () => {
    const room = `r-${Date.now()}-5`;
    await createRoom(room);
    let list = await getList(room);
    let hash = list.hash;

    // add A
    let res = await op(room, {
      idArrayHash: hash,
      song: createSong("A"),
      toIndex: 0,
    });
    hash = res.body.hash;

    // next -> A singing
    res = await next(room, hash);
    hash = res.body.hash;
    // next -> move singing to sung, singing null
    res = await next(room, hash);
    hash = res.body.hash;

    list = await getList(room);
    expect(list.list.singing).toBe(null);
    expect(list.list.sung.map((s: any) => s.id)).toEqual(["A"]);

    // prev -> bring A back to singing
    res = await prev(room, hash);
    expect(res.body.success).toBe(true);
    list = await getList(room);
    expect(list.list.singing.id).toBe("A");
    expect(list.list.sung.map((s: any) => s.id)).toEqual([]);
  });
});
