<script setup lang="ts">
import { ref, watch } from 'vue';
import NowPlayingCard from '@/features/room/NowPlayingCard.vue';
import FloatingSongActions from '@/modals/FloatingSongActions.vue';
import HistoryList from '@/modals/HistoryList.vue';
import QueueList from '@/modals/QueueList.vue';
import type { QueueDragChange, QueueItem, Song } from '@/types/song';

defineProps<{
    active: boolean;
    isRefreshing: boolean;
    singing: Song | null;
    historyList: Song[];
    isFavorited: (song: Song) => boolean;
}>();

const queueList = defineModel<QueueItem[]>('queueList', { required: true });
const dragging = defineModel<boolean>('dragging', { required: true });

const emit = defineEmits<{
    'go-to': [song: Song];
    'toggle-favorite': [song: Song];
    'move-top': [song: QueueItem];
    edit: [song: Song];
    remove: [song: QueueItem];
    undo: [song: Song];
    're-add': [song: Song];
    'drag-change': [change: QueueDragChange];
    refresh: [];
    add: [];
    prev: [];
    next: [];
    shuffle: [];
}>();

const activeTab = ref(localStorage.getItem('ktv_active_tab') || 'queue');
watch(activeTab, (val) => localStorage.setItem('ktv_active_tab', val));
</script>

<template>
    <section v-show="active" aria-label="歌单控制">
        <NowPlayingCard :song="singing" @open="emit('go-to', $event)" @edit="emit('edit', $event)" />

        <div class="tab-container">
            <div class="tab-slider"
                 :style="{ transform: activeTab === 'history' ? 'translateX(100%)' : 'translateX(0)' }">
            </div>
            <button @click="activeTab = 'queue'"
                    :class="['tab-btn', activeTab === 'queue' ? 'active' : 'inactive']">
                待唱 ({{ queueList.length }})
            </button>
            <button @click="activeTab = 'history'"
                    :class="['tab-btn', activeTab === 'history' ? 'active' : 'inactive']">
                已唱 ({{ historyList.length }})
            </button>
        </div>

        <!-- 待唱列表 -->
        <QueueList
            :active="activeTab === 'queue'"
            v-model:queueList="queueList"
            :is-favorited="isFavorited"
            :dragging="dragging"
            @drag-start="dragging = true"
            @end="dragging = false"
            @drag-change="emit('drag-change', $event)"
            @go-to="emit('go-to', $event)"
            @toggle-favorite="emit('toggle-favorite', $event)"
            @move-top="emit('move-top', $event)"
            @edit="emit('edit', $event)"
            @remove="emit('remove', $event)"
        />

        <!-- 已唱列表 -->
        <HistoryList
            :active="activeTab === 'history'"
            :history-list="historyList"
            :is-favorited="isFavorited"
            @go-to="emit('go-to', $event)"
            @toggle-favorite="emit('toggle-favorite', $event)"
            @undo="emit('undo', $event)"
            @re-add="emit('re-add', $event)"
        />

        <FloatingSongActions
            v-if="active"
            :is-refreshing="isRefreshing"
            :history-empty="historyList.length === 0"
            :queue-empty="queueList.length === 0"
            :singing-empty="!singing"
            @refresh="emit('refresh')"
            @add="emit('add')"
            @prev="emit('prev')"
            @next="emit('next')"
            @shuffle="emit('shuffle')"
        />
    </section>
</template>

<style scoped>
@reference "tailwindcss";

.tab-container {
    @apply mb-6 flex p-1 rounded-2xl relative border;
    border-color: var(--brand-color-light);
    background-color: var(--bg-light);
}

.tab-slider {
    @apply absolute top-1 left-1 bottom-1 w-[calc(50%-4px)] bg-white rounded-xl shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.4,1.2,0.3,1)];
}

.tab-btn {
    @apply relative z-10 flex-1 py-2.5 text-sm font-bold rounded-xl transition-all duration-200;
}
.tab-btn.active {
    color: var(--brand-color);
}
.tab-btn.inactive {
    @apply text-slate-400 hover:text-slate-600;
}
</style>
