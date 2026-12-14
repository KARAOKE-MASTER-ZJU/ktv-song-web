import {
  parseBangumiUrl,
  parseBilibiliVideo,
} from "@/features/bilibili/bilibiliLinks";
import type { SongLists } from "@/types/song";

export type PlaylistSource = Pick<
  SongLists,
  "sung" | "singing" | "createdAt" | "updatedAt"
>;

function songLink(raw: string) {
  const link = raw.trim();
  const video = parseBilibiliVideo(link);
  if (video) {
    const { bvid, page } = video;
    const part = page > 1 ? `P${page}` : "";
    return {
      bvid,
      part,
      label: part ? `${bvid} · ${part}` : bvid,
      webUrl: `https://www.bilibili.com/video/${bvid}${part ? `?p=${page}` : ""}`,
    };
  }

  const result = { bvid: "", part: "", label: "", webUrl: "" };
  try {
    const url = new URL(link);
    const bangumi = parseBangumiUrl(url);
    if (bangumi) {
      result.label = bangumi.type + bangumi.id;
      result.webUrl = `https://www.bilibili.com/bangumi/play/${result.label}`;
    } else if (url.protocol === "https:" || url.protocol === "http:") {
      result.label = url.hostname.replace(/^www\./, "");
      result.webUrl = link;
    }
  } catch {
    // 无法解析的旧链接仅保留在 CSV 原始链接列。
  }
  return result;
}

const pad = (value: number) => String(value).padStart(2, "0");

function dateTime(timestamp?: number) {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp < 0) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function snapshotPlaylist({
  sung,
  singing,
  createdAt,
  updatedAt,
}: PlaylistSource) {
  // 只取导出所需的值，房间同步或编辑歌曲不会改变已打开的预览和下载。
  const songs = [...(sung ?? [])];
  if (singing) songs.push(singing);
  const rows = songs.map(({ title, url, addedBy, addedAt }) => ({
    title: title ?? "",
    url: url ?? "",
    addedBy: addedBy ?? "",
    addedAt: dateTime(addedAt),
    link: songLink(url ?? ""),
  }));

  const dates = rows.map((row) => row.addedAt).filter(Boolean);
  if (!dates.length)
    dates.push(...[createdAt, updatedAt].map(dateTime).filter(Boolean));
  dates.sort();
  const first = dates[0]?.slice(0, 10) ?? "";
  const last = dates.at(-1)?.slice(0, 10) ?? "";
  const end = first.slice(0, 4) === last.slice(0, 4) ? last.slice(5) : last;
  const range = first === last ? first : `${first} – ${end}`;
  const fileDate = (first || dateTime(Date.now()).slice(0, 10)).replaceAll(
    "-",
    "",
  );
  return {
    rows,
    dateLabel: range.replaceAll("-", "."),
    spansDays: first !== last,
    participants: new Set(rows.map((row) => row.addedBy.trim()).filter(Boolean))
      .size,
    fileName: `karalive-playlist-${fileDate}`,
  };
}

export type PlaylistSnapshot = ReturnType<typeof snapshotPlaylist>;

function csvCell(text: string) {
  // 表格软件可能跳过前导空白和控制字符后再识别公式。
  const safe = /^(?:[\t\r\n]|[\s\x00-\x1f\p{Cf}]*[=+\-@＝＋－＠])/u.test(text)
    ? "'" + text
    : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function playlistCsv({ rows }: PlaylistSnapshot) {
  const lines = ["序号,歌名,点歌人,点歌时间,BV 号,分 P,网页链接,原始链接"];
  rows.forEach(({ title, addedBy, addedAt, link, url }, i) => {
    lines.push(
      [
        String(i + 1),
        title,
        addedBy,
        addedAt,
        link.bvid,
        link.part,
        link.webUrl,
        url,
      ]
        .map(csvCell)
        .join(","),
    );
  });
  return new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
}
