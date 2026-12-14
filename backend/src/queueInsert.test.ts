import { getRotationInsertIndex } from "@/queueInsert";
import type { Song } from "@/types";

// 用字母串表示待唱队列，每个字母是一位点歌人；返回插入后的队列，新歌用大写标出。
const insert = (queue: string, singer: string) => {
  const queued: Song[] = [...queue].map((addedBy, i) => ({
    id: `${i}`,
    title: `${i}`,
    url: "https://example.com/video",
    addedBy,
  }));
  const index = getRotationInsertIndex(queued, singer);
  return queue.slice(0, index) + singer.toUpperCase() + queue.slice(index);
};

test("排在当前轮末尾，连续加歌会分摊到后续各轮", () => {
  expect(insert("", "a")).toBe("A");
  expect(insert("aaaaa", "b")).toBe("aBaaaa");
  expect(insert("abcabc", "d")).toBe("abcDabc");
  expect(insert("abcabc", "a")).toBe("abcabcA");
});

test("挪到队尾的歌不会把别人的新歌拖到它后面", () => {
  expect(insert("abcbcabcabcabd", "e")).toBe("abcEbcabcabcabd");
  expect(insert("abcbcabcabcabd", "a")).toBe("abcbcabcabcabAd");
  expect(insert("bcbcbcbcd", "a")).toBe("bcAbcbcbcd");
});

test("挤到队首的连续歌曲不会让新歌越过前一轮", () => {
  expect(insert("cccaaaaca", "b")).toBe("cccaBaaaca");
});

test("新歌不早于点歌人自己已有的待唱", () => {
  expect(insert("abcbcabcabcabd", "d")).toBe("abcbcabcabcabdD");
});

test("没有点歌人的歌追加到队尾，也不影响有人点的歌定位", () => {
  expect(insert("abab", " ")).toBe("abab ");
  expect(
    getRotationInsertIndex(
      [
        { id: "1", title: "1", url: "u", addedBy: "a" },
        { id: "2", title: "2", url: "u" },
        { id: "3", title: "3", url: "u", addedBy: "a" },
      ],
      "b",
    ),
  ).toBe(1);
});
