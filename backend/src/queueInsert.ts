import type { Song } from "@/types";

export const insertModes = ["rotation", "tail"] as const;
export type InsertMode = (typeof insertModes)[number];

export const isInsertMode = (value: unknown): value is InsertMode =>
  insertModes.includes(value as InsertMode);

// 最长不递减子序列的下标，跳过负数。多条同长时偏向结尾值更小的一条。
const longestNonDecreasingIndices = (values: number[]) => {
  const prev = new Array<number>(values.length).fill(-1);
  const tails: number[] = [];
  values.forEach((value, i) => {
    if (value < 0) return;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[tails[mid]] <= value) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const result: number[] = [];
  for (let i = tails.at(-1) ?? -1; i !== -1; i = prev[i]) result.push(i);
  return result.reverse();
};

/**
 * 轮流插入的位置。每首待唱的轮次是同一点歌人排在它前面的待唱数，
 * 轮次不递减的最长子序列视为正常轮流顺序，手动挪前或挪后的歌不参与定位。
 * 新歌排在该顺序中最后一首轮次不超过它的歌之后，且不早于点歌人自己的待唱。
 * 没有点歌人的歌无法归属，追加到队尾。
 */
export const getRotationInsertIndex = (
  queued: readonly Song[],
  addedBy: string | undefined,
) => {
  const singer = addedBy?.trim();
  if (!singer) return queued.length;
  const counts = new Map<string, number>();
  let ownLast = -1;
  const rounds = queued.map((song, i) => {
    const name = song.addedBy?.trim();
    if (!name) return -1;
    if (name === singer) ownLast = i;
    const round = counts.get(name) ?? 0;
    counts.set(name, round + 1);
    return round;
  });
  const round = counts.get(singer) ?? 0;
  let index = 0;
  for (const i of longestNonDecreasingIndices(rounds)) {
    if (rounds[i] > round) break;
    index = i + 1;
  }
  return Math.max(index, ownLast + 1);
};
