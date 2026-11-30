<script setup lang="ts">
import type { RoomId } from '@/features/room/roomApi';
import BaseModal from '@/modals/components/BaseModal.vue';
import ComfirmButton from '@/modals/components/ComfirmButton.vue';

defineProps<{
    open: boolean;
    roomId: RoomId;
    creating: boolean;
    error: string;
}>();

const emit = defineEmits<{
    create: [];
    back: [];
}>();

const title = '房间不存在或已失效';
</script>

<template>
    <BaseModal :open="open" :label="title" :dismissible="false">
        <div class="room-not-found-card text-center">
            <div class="inline-block relative">
                <img
                    src="/exclamation.svg"
                    class="absolute -left-9 top-2 w-10 h-10 object-contain"
                    alt=""
                />
                <div class="text-3xl font-black text-slate-800 mb-1">karalive</div>
                <div class="h-1 w-full bg-[var(--brand-color)] rounded-full"></div>
            </div>

            <h2 class="room-not-found-title">{{ title }}</h2>
            <p class="room-not-found-desc">房间可能已被删除，或链接已失效。可以直接创建当前房间，或返回首页创建或加入其他房间。</p>
            <p v-if="roomId" class="room-not-found-desc break-all">房间号：{{ roomId }}</p>
            <p v-if="error" role="alert" class="mt-4 text-sm font-bold text-red-500">{{ error }}</p>

            <div class="mt-6 grid grid-cols-2 gap-3">
                <ComfirmButton type="secondary" class="w-full" @click="emit('back')">
                    返回首页
                </ComfirmButton>
                <ComfirmButton
                    type="primary"
                    class="w-full disabled:opacity-50 disabled:cursor-wait"
                    :disabled="creating"
                    @click="emit('create')"
                >
                    {{ creating ? '创建中…' : '创建房间' }}
                </ComfirmButton>
            </div>
        </div>
    </BaseModal>
</template>

<style scoped>
@reference "tailwindcss";

.room-not-found-title {
    @apply mt-6 text-xl font-black;
    color: var(--text-main);
}

.room-not-found-desc {
    @apply mt-3 text-sm font-bold leading-relaxed;
    color: var(--text-sub);
}
</style>
