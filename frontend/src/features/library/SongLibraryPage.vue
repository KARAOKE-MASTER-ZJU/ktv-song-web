<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from "vue";
import {
  bilibiliPartKey,
  bilibiliPartKeyFromUrl,
  getBilibiliVideoUrl,
} from "@/features/bilibili/bilibiliLinks";
import { useBilibiliSearch } from "@/features/bilibili/useBilibiliSearch";
import ComfirmButton from "@/modals/components/ComfirmButton.vue";
import type { RoomSettings } from "@/types";
import type { BilibiliSearchVideo, BilibiliVideoPart } from "@/types/bilibili";
import type { FavoriteSong, Song, SongDraft } from "@/types/song";
import LibrarySearchField from "./LibrarySearchField.vue";
import LibrarySongRow from "./LibrarySongRow.vue";
import LibraryStartContent from "./LibraryStartContent.vue";
import SongPartsSheet from "./SongPartsSheet.vue";

const props = defineProps<{
  singing: Song | null;
  queue: Song[];
  favorites: readonly Readonly<FavoriteSong>[];
  enqueue: (draft: SongDraft, notify: boolean) => Promise<boolean>;
  openPreview: (url: string) => void;
  instrumentalWarningEnabled: boolean;
  jumpMode: RoomSettings["jumpMode"];
}>();
const emit = defineEmits<{
  manageFavorites: [];
  previewFavorite: [song: SongDraft];
}>();

const RECENT_KEY = "ktv_library_recent_searches";
const RECENT_LIMIT = 8;

function readRecentQueries() {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(RECENT_KEY) ?? "[]",
    );
    if (!Array.isArray(stored)) return [];
    const queries = stored
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
    return [...new Set(queries)].slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

const recentQueries = ref(readRecentQueries());

function saveRecentQueries(queries: string[]) {
  recentQueries.value = queries;
  try {
    if (queries.length)
      localStorage.setItem(RECENT_KEY, JSON.stringify(queries));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    // 无法写入本地存储时，当前页面仍可使用最近搜索。
  }
}

const collection = ref<BilibiliSearchVideo | null>(null);

const {
  keyword,
  loading,
  searchFailed,
  results,
  reset,
  search,
  preview,
  selectPart,
  selectResult,
} = useBilibiliSearch({
  enqueue: (draft) => props.enqueue(draft, !collection.value),
  instrumentalWarningEnabled: () => props.instrumentalWarningEnabled,
  openPreview: (url) => props.openPreview(url),
});

const form = ref<HTMLFormElement>();
const resultsScroll = ref<HTMLElement>();
const submittedQuery = ref("");
const pending = reactive(new Set<string>());
const resultCount = computed(() => (loading.value ? 0 : results.value.length));

function queueKey(url: string) {
  const raw = url.trim();
  if (!raw) return "";
  if (/^BV[a-z0-9]{10}$/i.test(raw)) return bilibiliPartKey(raw, 1);
  if (/^av\d+$/i.test(raw)) return `https://www.bilibili.com/video/${raw}`;
  const partKey = bilibiliPartKeyFromUrl(raw);
  if (partKey) return partKey;
  return /^(?:https?|bilibili):\/\//i.test(raw) ? raw : `https://${raw}`;
}

const picked = computed(() => {
  const keys = new Set<string>();
  for (const song of [props.singing, ...props.queue]) {
    const key = song && queueKey(song.url);
    if (key) keys.add(key);
  }
  return keys;
});

const metadata = (item: BilibiliSearchVideo) =>
  [item.author, ...item.tags].filter(Boolean).join(" · ");
const firstPage = (item: BilibiliSearchVideo) => item.parts[0]?.page ?? 1;

function submitSearch(query: string) {
  if (!query || (loading.value && submittedQuery.value === query)) return;
  keyword.value = query;
  submittedQuery.value = query;
  saveRecentQueries(
    [query, ...recentQueries.value.filter((value) => value !== query)].slice(
      0,
      RECENT_LIMIT,
    ),
  );
  resultsScroll.value?.scrollTo({ top: 0 });
  void search();
}

function onEnter(event: KeyboardEvent) {
  event.preventDefault();
  if (event.isComposing || event.keyCode === 229) return;
  form.value?.requestSubmit();
}

function clearSearch() {
  reset();
  submittedQuery.value = "";
}

async function pickSong(key: string, enqueue: () => Promise<boolean | null>) {
  if (!key || picked.value.has(key) || pending.has(key)) return null;
  pending.add(key);
  try {
    return await enqueue();
  } finally {
    pending.delete(key);
  }
}

function add(item: BilibiliSearchVideo, part?: BilibiliVideoPart) {
  return pickSong(
    bilibiliPartKey(item.bvid, part?.page ?? firstPage(item)),
    () => (part ? selectPart({ item, part }) : selectResult(item)),
  );
}

function addFavorite(song: SongDraft) {
  return pickSong(queueKey(song.url), () => props.enqueue(song, true));
}

onUnmounted(clearSearch);
</script>

<template>
  <section class="library-page" aria-label="歌曲库">
    <header class="library-header">
      <form
        ref="form"
        class="library-search"
        aria-label="B站搜索"
        @submit.prevent="submitSearch(keyword.trim())"
      >
        <LibrarySearchField
          v-model="keyword"
          class="library-query"
          label="搜索 B 站歌曲"
          placeholder="搜索歌名或关键词"
          @clear="clearSearch"
          @enter="onEnter"
        />
        <ComfirmButton
          type="primary"
          native-type="submit"
          class="search-button"
          :aria-disabled="
            !keyword.trim() || (loading && keyword.trim() === submittedQuery)
          "
        >
          搜索
        </ComfirmButton>
      </form>
      <div class="source-strip">
        <div class="source-list">
          <span class="source-name" aria-current="true">B站搜索</span>
        </div>
        <span v-if="resultCount" class="result-count"
          >{{ resultCount }} 首</span
        >
      </div>
    </header>

    <div ref="resultsScroll" class="library-results">
      <p v-if="loading" class="search-status" role="status">搜索中…</p>
      <div v-else-if="searchFailed" class="search-status">
        <p role="alert">搜索失败</p>
        <button type="button" @click="submitSearch(submittedQuery)">
          重试
        </button>
      </div>
      <ul v-else-if="results.length" class="song-list" aria-label="搜索结果">
        <LibrarySongRow
          v-for="item in results"
          :key="item.bvid"
          :title="item.title"
          :preview-href="
            getBilibiliVideoUrl(item.bvid, firstPage(item), jumpMode)
          "
          :cover="item.pic"
          :cover-proxy="item.picProxy"
          :metadata="metadata(item)"
          :part-count="item.parts.length"
          :picked="picked.has(bilibiliPartKey(item.bvid, firstPage(item)))"
          :pending="pending.has(bilibiliPartKey(item.bvid, firstPage(item)))"
          @preview="preview(item)"
          @open-parts="collection = item"
          @select="add(item)"
        />
      </ul>
      <p v-else-if="submittedQuery" class="search-status" role="status">
        没有找到相关歌曲
      </p>
      <LibraryStartContent
        v-else
        :recent-queries="recentQueries"
        :favorites="favorites"
        :is-picked="(url) => picked.has(queueKey(url))"
        :is-pending="(url) => pending.has(queueKey(url))"
        @search="submitSearch"
        @clear-recent="saveRecentQueries([])"
        @manage-favorites="emit('manageFavorites')"
        @preview-favorite="emit('previewFavorite', $event)"
        @pick-favorite="addFavorite"
      />
    </div>

    <SongPartsSheet
      v-if="collection"
      :title="collection.title"
      :metadata="metadata(collection)"
      :cover="collection.pic"
      :cover-proxy="collection.picProxy"
      :parts="collection.parts"
      :part-href="
        (page) => getBilibiliVideoUrl(collection!.bvid, page, jumpMode)
      "
      :is-picked="(page) => picked.has(bilibiliPartKey(collection!.bvid, page))"
      :is-pending="
        (page) => pending.has(bilibiliPartKey(collection!.bvid, page))
      "
      :select-part="(part) => add(collection!, part)"
      @preview="preview(collection)"
      @close="collection = null"
    />
  </section>
</template>

<style scoped>
.library-page {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.library-header {
  flex: none;
  border-bottom: 1px solid var(--color-slate-100);
}

.library-search {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px 8px;
}

.source-strip,
.source-list {
  display: flex;
  align-items: center;
  gap: 18px;
}

.source-strip {
  justify-content: space-between;
  padding-inline: 16px;
  font-size: 13px;
}

.source-name {
  position: relative;
  padding-block: 5px 9px;
  color: var(--color-slate-800);
  font-weight: 700;
}

.source-name[aria-current="true"]::after {
  position: absolute;
  inset: auto 0 0;
  height: 2.5px;
  border-radius: 2px;
  background: var(--brand-color);
  content: "";
}

.result-count {
  color: var(--text-sub);
  font-variant-numeric: tabular-nums;
}

.library-query {
  flex: 1;
}

.search-button {
  min-width: 56px;
  min-height: 38px;
  padding-inline: 12px;
  font-size: 14px;
  line-height: 1;
  white-space: nowrap;
}

.search-button[aria-disabled="true"] {
  opacity: 0.65;
  cursor: default;
}

.library-results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 8px;
}

.song-list {
  padding-block: 4px;
}

.search-status {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 48px 16px;
  color: var(--color-slate-500);
  font-size: 14px;
}

.search-status button {
  color: var(--brand-color-dark);
  font-weight: 700;
  cursor: pointer;
}
</style>
