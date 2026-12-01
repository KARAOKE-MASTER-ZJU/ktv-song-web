import { ref } from "vue";
import { normalizeBilibiliTitle } from "@/features/bilibili/bilibiliLinks";
import type {
  BilibiliPartSelection,
  BilibiliSearchResponse,
  BilibiliSearchVideo,
  BilibiliVideoPart,
} from "@/types/bilibili";
import type { SongDraft } from "@/types/song";

interface BilibiliSearchOptions {
  enqueue: (draft: SongDraft) => Promise<boolean>;
  instrumentalWarningEnabled: () => boolean;
  openPreview: (url: string) => void;
  previewHint?: string;
  onResults?: () => void;
}

const getBilibiliSongUrl = (bvid: string, page: number) => {
  // Bilibili App deep link uses `page` (0-based) for 分P.
  if (!page || page <= 1) return `bilibili://video/${bvid}?page=0`;
  return `bilibili://video/${bvid}?page=${page - 1}`;
};

const buildBilibiliSongTitle = (
  item: BilibiliSearchVideo,
  part: BilibiliVideoPart | null,
) => {
  if (!part || !item.parts || item.parts.length <= 1) return item.title;
  return `${item.title} - P${part.page} ${part.part}`;
};

const OFF_VOCAL_HINT_PATTERNS = [
  /\boff[\s_-]*vocal\b/i,
  /\boffvocal\b/i,
  /\bno[\s_-]*vocal\b/i,
  /\bwithout[\s_-]*vocal\b/i,
  /\binstrumental\b/i,
  /\binst(?:\.|rumental)?\b/i,
  /\bkaraoke(?:\s+ver(?:sion)?)?\b/i,
  /オフボーカル/i,
  /伴奏/i,
];

const ON_VOCAL_HINT_PATTERNS = [
  /\bon[\s_-]*vocal\b/i,
  /\bonvocal\b/i,
  /\bwith[\s_-]*vocal\b/i,
  /人声/i,
  /原唱/i,
];

const hasOffVocalHint = (text: unknown) => {
  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) return false;
  return OFF_VOCAL_HINT_PATTERNS.some((pattern) =>
    pattern.test(normalizedText),
  );
};

const hasOnVocalHint = (text: unknown) => {
  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) return false;
  return ON_VOCAL_HINT_PATTERNS.some((pattern) => pattern.test(normalizedText));
};

const getVocalHintState = (text: unknown) => {
  const normalizedText = typeof text === "string" ? text.trim() : "";
  if (!normalizedText) return "unknown";
  if (hasOnVocalHint(normalizedText)) return "vocal";
  if (hasOffVocalHint(normalizedText)) return "instrumental";
  return "unknown";
};

const shouldWarnBilibiliInstrumental = (
  item: BilibiliSearchVideo,
  part: BilibiliVideoPart | null = null,
) => {
  if (!item) return false;

  const hasMultipleParts = Array.isArray(item.parts) && item.parts.length > 1;
  if (hasMultipleParts) {
    const currentPart = part || item.parts[0];
    const partHint = currentPart
      ? getVocalHintState(currentPart.part)
      : "unknown";
    if (partHint === "vocal") return false;
    if (partHint === "instrumental") return true;
    return false;
  }

  const titleHint = getVocalHintState(item.title);
  if (titleHint === "vocal") return false;
  if (titleHint === "instrumental") return true;

  const tagCandidates = [
    item.title,
    ...(Array.isArray(item.tags) ? item.tags : []),
    ...(Array.isArray(item.rawTags) ? item.rawTags : []),
  ];
  if (tagCandidates.some(hasOnVocalHint)) return false;
  if (tagCandidates.some(hasOffVocalHint)) return true;
  return false;
};

const trackBilibiliSelection = async (item: BilibiliSearchVideo) => {
  try {
    await fetch("api/bilibiliSearch/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bvid: item.bvid }),
    });
  } catch (e) {
    console.error("Track Bilibili Selection Error:", e);
  }
};

export function useBilibiliSearch({
  enqueue,
  instrumentalWarningEnabled,
  openPreview,
  previewHint = "可在搜索界面双击标题打开 B 站确认。",
  onResults,
}: BilibiliSearchOptions) {
  const keyword = ref("");
  const loading = ref(false);
  const searchFailed = ref(false);
  const results = ref<BilibiliSearchVideo[]>([]);
  const expandedBvid = ref<string | null>(null);
  let currentSearch: AbortController | undefined;

  function reset({ clearLoading = false } = {}) {
    if (clearLoading) {
      currentSearch?.abort();
      currentSearch = undefined;
      loading.value = false;
    }
    keyword.value = "";
    searchFailed.value = false;
    results.value = [];
    expandedBvid.value = null;
  }

  const search = async () => {
    const query = keyword.value.trim();
    searchFailed.value = false;
    expandedBvid.value = null;
    currentSearch?.abort();
    if (!query) {
      currentSearch = undefined;
      loading.value = false;
      results.value = [];
      return;
    }

    const request = new AbortController();
    currentSearch = request;
    loading.value = true;
    try {
      const response = await fetch(
        `api/bilibiliSearch?keyword=${encodeURIComponent(query)}`,
        { signal: request.signal },
      );
      const res: BilibiliSearchResponse = await response.json();
      if (currentSearch !== request) return;
      searchFailed.value = !response.ok || !res.success;
      results.value = response.ok && res.success ? res.items || [] : [];
      if (results.value.length) onResults?.();
    } catch (e) {
      if (currentSearch !== request) return;
      console.error("Bilibili Search Error:", e);
      searchFailed.value = true;
      results.value = [];
    } finally {
      if (currentSearch === request) {
        currentSearch = undefined;
        loading.value = false;
      }
    }
  };

  const confirmSelection = (
    item: BilibiliSearchVideo,
    part: BilibiliVideoPart | null = null,
  ) => {
    if (!instrumentalWarningEnabled()) return true;
    if (!shouldWarnBilibiliInstrumental(item, part)) return true;
    const songTitle = buildBilibiliSongTitle(item, part);
    return window.confirm(
      `检测到这首可能是仅伴奏 / off vocal 版本：\n\n${songTitle}\n\n${previewHint}\n如果这是误报，也可以在设置中关闭这个提示。\n\n是否继续点歌？`,
    );
  };

  async function selectSong(
    item: BilibiliSearchVideo,
    part: BilibiliVideoPart | null,
    page: number,
  ) {
    if (!confirmSelection(item, part)) return null;
    const added = await enqueue({
      title: normalizeBilibiliTitle(buildBilibiliSongTitle(item, part)),
      url: getBilibiliSongUrl(item.bvid, page),
    });
    if (added) void trackBilibiliSelection(item);
    return added;
  }

  const selectResult = (item: BilibiliSearchVideo) => {
    const part = item.parts?.[0] || null;
    return selectSong(item, part, part?.page || 1);
  };

  const selectPart = ({ item, part }: BilibiliPartSelection) =>
    selectSong(item, part, part.page);

  const toggleParts = (bvid: string) => {
    expandedBvid.value = expandedBvid.value === bvid ? null : bvid;
  };

  const preview = (item: BilibiliSearchVideo) => {
    if (!item?.bvid) return;
    openPreview(getBilibiliSongUrl(item.bvid, 1));
  };

  return {
    keyword,
    loading,
    searchFailed,
    results,
    expandedBvid,
    reset,
    search,
    selectResult,
    selectPart,
    toggleParts,
    preview,
  };
}
