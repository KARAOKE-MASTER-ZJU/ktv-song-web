import brandMark from "/exclamation.svg?raw";
import type { PlaylistSnapshot } from "./playlistExport";

const width = 1080;
const maxHeight = 13800;
const margin = 48;
const left = margin + 64;
const right = width - left;
const indexRight = left + 64;
const textX = indexRight + 20;
const topBar = 10;
const footerHeight = 136;
const lineHeight = 50;
const rowPadding = 15;
const metaGap = 8;
const metaHeight = 34;
const sans =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const mono = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const titleFont = `700 38px ${sans}`;

const light = {
  background: "#fff4f8",
  pattern: "rgba(255,51,119,.065)",
  card: "#fefefc",
  border: "#f2dce4",
  shadow: "rgba(255,51,119,.08)",
  brand: "#ff3377",
  accent: "#fd8db4",
  heading: "#1e293b",
  text: "#334155",
  secondary: "#64748b",
  muted: "#94a3b8",
  divider: "#eef2f6",
  chip: "#f1f5f9",
  chipText: "#475569",
};
const dark = {
  background: "#111113",
  pattern: "rgba(255,92,147,.085)",
  card: "#1c1c1e",
  border: "rgba(255,255,255,.10)",
  shadow: "rgba(0,0,0,.45)",
  brand: "#ff5c93",
  accent: "#ff85b0",
  heading: "#f5f5f5",
  text: "#ececec",
  secondary: "#a3a3a3",
  muted: "#7a7a7a",
  divider: "rgba(255,255,255,.08)",
  chip: "#2b2b2e",
  chipText: "#c8c8cc",
};

type Context = CanvasRenderingContext2D;
type Palette = typeof light;

let segmenter: Intl.Segmenter | undefined;

// 歌名最多两行，昵称和来源只占一行。截断时保留完整字符，并给省略号留出宽度。
function wrap(ctx: Context, value: string, limit: number, maxLines = 1) {
  const text = value.replace(/\s+/g, " ").trim();
  const fits = (s: string) => ctx.measureText(s).width <= limit;
  if (fits(text)) return [text];

  if (typeof Intl.Segmenter === "function")
    segmenter ??= new Intl.Segmenter("zh", { granularity: "grapheme" });
  const chars = segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);
  const lines: string[] = [];
  let line: string[] = [];
  for (const char of chars) {
    const current = line.join("");
    if (!fits(current + char)) {
      if (lines.length === maxLines - 1) {
        while (line.length && !fits(line.join("") + "…")) line.pop();
        return [...lines, line.join("").trimEnd() + "…"];
      }
      const space = line.lastIndexOf(" ");
      const split =
        space > 0 && /^[\w'-]+$/.test(line.slice(space + 1).join("") + char);
      lines.push(
        split
          ? line
              .splice(0, space + 1)
              .join("")
              .trimEnd()
          : current,
      );
      if (!split) line = [];
    }
    if (line.length || char !== " ") line.push(char);
  }
  return [...lines, line.join("")];
}

interface Row {
  number: string;
  lines: string[];
  nickname: string;
  details: string;
  height: number;
}

function blankPage(first: boolean) {
  const header = first ? 252 : 124;
  return {
    header,
    height: 2 * margin + topBar + header + 18 + footerHeight,
    rows: [] as Row[],
  };
}

function paginate(ctx: Context, { rows, spansDays }: PlaylistSnapshot) {
  let page = blankPage(true);
  const pages = [page];
  const digits = String(rows.length).length;
  ctx.font = titleFont;
  rows.forEach((row, i) => {
    const lines = wrap(
      ctx,
      row.title.trim() || "（未命名歌曲）",
      right - textX,
      2,
    );
    const nickname = row.addedBy.trim();
    const time = row.addedAt.slice(spansDays ? 5 : 11);
    const details = [time, row.link.label].filter(Boolean).join(" · ");
    const height =
      rowPadding * 2 +
      lines.length * lineHeight +
      (nickname || details ? metaGap + metaHeight : 0);
    if (page.height + height > maxHeight) {
      page = blankPage(false);
      pages.push(page);
    }
    const number = String(i + 1).padStart(Math.max(2, digits), "0");
    page.rows.push({ number, lines, nickname, details, height });
    page.height += height;
  });
  return pages;
}

function roundRect(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function drawCard(ctx: Context, colors: Palette, height: number) {
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = colors.pattern;
  for (const [x, y, r] of [
    [width - 24, 360, 12],
    [24, height - 72, 14],
    [24, 260, 10],
  ]) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI) / 5 - 1;
      const radius = i % 2 ? r * 0.48 : r;
      ctx.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.shadowColor = colors.shadow;
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 10;
  roundRect(
    ctx,
    margin,
    margin,
    width - margin * 2,
    height - margin * 2,
    36,
    colors.card,
  );
  ctx.restore();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = colors.brand;
  ctx.fillRect(margin, margin, width - margin * 2, topBar);
  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawHeader(
  ctx: Context,
  colors: Palette,
  list: PlaylistSnapshot,
  header: number,
  index: number,
  count: number,
) {
  const y = margin + topBar;
  ctx.save();
  if (index === 0) {
    ctx.save();
    ctx.translate(left, y + 56);
    ctx.scale(0.72, 0.72);
    ctx.fillStyle = colors.accent;
    const logo = new DOMParser().parseFromString(brandMark, "image/svg+xml");
    for (const path of logo.querySelectorAll("path")) {
      ctx.fill(new Path2D(path.getAttribute("d")!));
    }
    ctx.restore();

    ctx.font = `900 58px ${sans}`;
    ctx.fillStyle = colors.heading;
    ctx.fillText("karalive", left + 44, y + 92);
    roundRect(
      ctx,
      left + 44,
      y + 128,
      ctx.measureText("karalive").width,
      8,
      4,
      colors.brand,
    );
    ctx.font = `800 42px ${sans}`;
    ctx.fillStyle = colors.heading;
    const total = `共 ${list.rows.length} 首`;
    ctx.fillText(total, left, y + 194);
    const totalWidth = ctx.measureText(total).width;
    ctx.fillStyle = colors.secondary;
    if (list.participants >= 2) {
      ctx.font = `600 27px ${sans}`;
      ctx.fillText(
        `· ${list.participants} 位点歌人`,
        left + totalWidth + 16,
        y + 198,
      );
    }
    ctx.font = `700 28px ${sans}`;
    ctx.textAlign = "right";
    ctx.fillText(list.dateLabel, right, y + 92);
  } else {
    ctx.font = `900 36px ${sans}`;
    ctx.fillStyle = colors.brand;
    ctx.fillText("karalive", left, y + header / 2);
    ctx.font = `700 26px ${sans}`;
    ctx.fillStyle = colors.muted;
    ctx.textAlign = "right";
    ctx.fillText(`续 · 第 ${index + 1} / ${count} 页`, right, y + header / 2);
  }
  ctx.restore();
  ctx.fillStyle = colors.divider;
  ctx.fillRect(left, y + header - 2, right - left, 2);
}

function drawRow(ctx: Context, colors: Palette, row: Row, top: number) {
  const y = top + rowPadding;
  ctx.font = `700 29px ${mono}`;
  ctx.fillStyle = colors.muted;
  ctx.textAlign = "right";
  ctx.fillText(row.number, indexRight, y + lineHeight / 2, indexRight - left);
  ctx.textAlign = "left";
  ctx.font = titleFont;
  ctx.fillStyle = colors.text;
  row.lines.forEach((line, i) => {
    ctx.fillText(line, textX, y + (i + 0.5) * lineHeight);
  });

  let x = textX;
  const metaY = y + row.lines.length * lineHeight + metaGap;
  if (row.nickname) {
    ctx.font = `700 24px ${sans}`;
    const [name] = wrap(ctx, row.nickname, 280);
    const w = ctx.measureText(name).width + 26;
    roundRect(ctx, x, metaY, w, metaHeight, 9, colors.chip);
    ctx.fillStyle = colors.chipText;
    ctx.fillText(name, x + 13, metaY + metaHeight / 2);
    x += w + 16;
  }
  if (row.details) {
    ctx.font = `500 26px ${mono}`;
    ctx.fillStyle = colors.muted;
    ctx.fillText(
      wrap(ctx, row.details, right - x)[0],
      x,
      metaY + metaHeight / 2,
    );
  }
}

function publicHost() {
  const host = location.hostname.replace(/\.$/, "");
  if (
    !host.includes(".") ||
    host.includes(":") ||
    /^[\d.]+$/.test(host) ||
    /\.(?:localhost|local|lan|internal|intranet|home|home\.arpa|localdomain|test)$/.test(
      host,
    )
  )
    return "";
  return host;
}

function drawFooter(
  ctx: Context,
  colors: Palette,
  height: number,
  index: number,
  count: number,
) {
  const y = height - margin - footerHeight;
  ctx.setLineDash([9, 9]);
  ctx.strokeStyle = colors.divider;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();

  const center = y + footerHeight / 2;
  let limit = right;
  if (count > 1) {
    const badge = `${index + 1} / ${count}`;
    ctx.font = `700 25px ${mono}`;
    const w = ctx.measureText(badge).width + 32;
    roundRect(ctx, right - w, center - 22, w, 44, 22, colors.chip);
    ctx.fillStyle = colors.secondary;
    ctx.fillText(badge, right - w + 16, center);
    limit -= w + 16;
  }
  ctx.font = `900 30px ${sans}`;
  ctx.fillStyle = colors.brand;
  ctx.fillText("karalive", left, center);
  const host = publicHost();
  if (host) {
    const x = left + ctx.measureText("karalive").width + 16;
    ctx.font = `600 25px ${sans}`;
    ctx.fillStyle = colors.muted;
    ctx.fillText(wrap(ctx, `· ${host}`, limit - x)[0], x, center);
  }
}

function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建画布");
  return ctx;
}

// 分页只测量一次。一次只为当前页分配画布，编码完即释放像素缓冲区。
export function layoutPlaylist(list: PlaylistSnapshot) {
  const pages = paginate(context(document.createElement("canvas")), list);
  async function render(index: number, isDark: boolean) {
    const page = pages[index];
    const colors = isDark ? dark : light;
    const canvas = document.createElement("canvas");
    try {
      canvas.width = width;
      canvas.height = page.height;
      const ctx = context(canvas);
      ctx.textBaseline = "middle";
      drawCard(ctx, colors, page.height);
      drawHeader(ctx, colors, list, page.header, index, pages.length);
      let top = margin + topBar + page.header;
      for (const row of page.rows) {
        if (row !== page.rows[0]) {
          ctx.fillStyle = colors.divider;
          ctx.fillRect(textX, top - 1, right - textX, 2);
        }
        drawRow(ctx, colors, row, top);
        top += row.height;
      }
      drawFooter(ctx, colors, page.height, index, pages.length);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("无法生成图片"))),
          "image/png",
        );
      });
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  return {
    pageCount: pages.length,
    previewRatio: `${width} / ${pages[0].height}`,
    render,
  };
}
