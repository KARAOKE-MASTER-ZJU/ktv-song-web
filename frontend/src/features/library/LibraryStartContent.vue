<script setup lang="ts">
import { useId } from "vue";
import type { FavoriteSong, SongDraft } from "@/types/song";
import LibrarySongAction from "./LibrarySongAction.vue";

defineProps<{
  recentQueries: readonly string[];
  favorites: readonly Readonly<FavoriteSong>[];
  isPicked: (url: string) => boolean;
  isPending: (url: string) => boolean;
}>();
const emit = defineEmits<{
  search: [query: string];
  clearRecent: [];
  manageFavorites: [];
  previewFavorite: [song: SongDraft];
  pickFavorite: [song: SongDraft];
}>();
const favoritesTitle = useId();
</script>

<template>
  <section class="recent-section" aria-label="最近搜索">
    <template v-if="recentQueries.length">
      <header class="section-heading">
        <h2>最近搜索</h2>
        <button
          type="button"
          aria-label="清空最近搜索"
          @click="emit('clearRecent')"
        >
          清空
        </button>
      </header>
      <ul class="recent-list">
        <li v-for="query in recentQueries" :key="query">
          <button
            type="button"
            class="recent-query"
            @click="emit('search', query)"
          >
            {{ query }}
          </button>
        </li>
      </ul>
    </template>
    <p v-else class="recent-empty">暂无搜索记录</p>
  </section>

  <hr v-if="favorites.length" class="section-divider" />

  <section
    v-if="favorites.length"
    class="favorites-section"
    :aria-labelledby="favoritesTitle"
  >
    <header class="section-heading">
      <h2 :id="favoritesTitle">我的收藏 ({{ favorites.length }})</h2>
      <button type="button" @click="emit('manageFavorites')">管理</button>
    </header>
    <ul>
      <li v-for="song in favorites" :key="song.id" class="favorite-row">
        <button
          type="button"
          class="favorite-info"
          :aria-label="`预览：${song.title}`"
          @click="emit('previewFavorite', song)"
        >
          <span class="favorite-title">{{ song.title }}</span>
          <span class="favorite-url">{{ song.url }}</span>
        </button>
        <LibrarySongAction
          :title="song.title"
          :picked="isPicked(song.url)"
          :pending="isPending(song.url)"
          @select="emit('pickFavorite', song)"
        />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.recent-section,
.favorites-section {
  padding: 12px 16px 8px;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--color-slate-500);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.section-heading button {
  min-height: 28px;
  color: inherit;
  cursor: pointer;
}

.recent-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-block: 4px 6px;
}

.recent-list li {
  min-width: 0;
  max-width: 100%;
}

.recent-query {
  display: block;
  max-width: 100%;
  min-height: 30px;
  padding-inline: 11px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--color-slate-100);
  color: var(--color-slate-700);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.recent-empty {
  padding-block: 6px 10px;
  color: var(--color-slate-500);
  font-size: 13px;
  text-align: center;
}

.section-divider {
  margin-inline: 16px;
  border: 0;
  border-top: 1px solid var(--color-slate-100);
}

.favorite-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding-block: 10px;
}

.favorite-row + .favorite-row {
  border-top: 1px solid var(--color-slate-100);
}

.favorite-info {
  display: grid;
  min-width: 0;
  gap: 2px;
  border-radius: 4px;
  text-align: start;
  cursor: pointer;
}

.favorite-title,
.favorite-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.favorite-title {
  color: var(--color-slate-800);
  font-size: 15px;
  font-weight: 700;
}

.favorite-url {
  color: var(--text-sub);
  font-size: 13px;
}

@media (hover: hover) {
  .section-heading button:hover,
  .favorite-info:hover .favorite-title {
    color: var(--brand-color-dark);
  }

  .recent-query:hover {
    background: var(--color-slate-200);
  }
}
</style>
