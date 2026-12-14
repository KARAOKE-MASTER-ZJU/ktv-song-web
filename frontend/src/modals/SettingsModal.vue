<template>
  <transition name="modal-fade">
    <div
      v-if="modelValue"
      class="modal-overlay"
      @pointerdown="onBackdropPointerDown"
      @click="onBackdropClick"
    >
      <div class="settings-modal-container">
        <div class="modal-header">
          <h2 class="modal-title">系统设置</h2>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            @click="emit('update:modelValue', false)"
          >
            <X :size="24" aria-hidden="true" />
          </button>
        </div>

        <div class="modal-scroll-area custom-scrollbar">
          <SettingGroup title="常规与外观">
            <SettingText
              title="点歌台名称"
              action-text="修改"
              :model-value="cfg.nickname"
              @update:model-value="(val) => update('nickname', val)"
            />
            <SettingSegment
              title="主题"
              :options="themeOptions"
              :model-value="cfg.theme"
              @update:model-value="(val) => update('theme', val)"
            />
          </SettingGroup>

          <SettingGroup title="点歌与跳转">
            <SettingSegment
              title="加入位置"
              :options="insertModeOptions"
              :model-value="cfg.insertMode"
              @update:model-value="(val) => update('insertMode', val)"
            />
            <SettingSegment
              title="默认跳转"
              :options="jumpOptions"
              :model-value="cfg.jumpMode"
              @update:model-value="(val) => update('jumpMode', val)"
            />
            <SettingSwitch
              title="直接跳转"
              description="开启后，点击歌曲链接会跳过确认"
              :model-value="cfg.skipJumpConfirmation"
              @update:model-value="(val) => update('skipJumpConfirmation', val)"
            />
            <SettingSwitch
              title="伴奏提醒"
              description="检测到仅伴奏 / off vocal 结果时，点歌前弹出确认提示"
              :model-value="cfg.bilibiliInstrumentalWarning"
              @update:model-value="
                (val) => update('bilibiliInstrumentalWarning', val)
              "
            />
          </SettingGroup>

          <SettingCollapse title="进阶设置">
            <SettingSwitch
              title="主机模式"
              description="切歌时自动打开当前歌曲链接"
              :model-value="cfg.hostMode"
              @update:model-value="(val) => update('hostMode', val)"
            />
            <SettingSegment
              title="同步模式"
              description="推荐使用 WebSocket (ws)"
              :options="wsOptions"
              :model-value="cfg.wsMode"
              @update:model-value="(val) => update('wsMode', val)"
            />
          </SettingCollapse>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import type { PropType } from "vue";
import { X } from "@lucide/vue";
import type { RoomSettings } from "@/types";
import SettingGroup from "@/modals/components/SettingGroup.vue";
import SettingText from "@/modals/components/SettingText.vue";
import SettingSegment from "@/modals/components/SettingSegment.vue";
import SettingSwitch from "@/modals/components/SettingSwitch.vue";
import SettingCollapse from "@/modals/components/SettingCollapse.vue";
import { useBackdropClose } from "@/composables/useBackdropClose";

const props = defineProps({
  modelValue: Boolean,
  cfg: { type: Object as PropType<RoomSettings>, required: true },
});

const emit = defineEmits<{
  "update:modelValue": [isOpen: boolean];
  "update:cfg": [settings: RoomSettings];
}>();

const { onBackdropPointerDown, onBackdropClick } = useBackdropClose(() =>
  emit("update:modelValue", false),
);

const update = <K extends keyof RoomSettings>(key: K, value: RoomSettings[K]) =>
  emit("update:cfg", { ...props.cfg, [key]: value });

const insertModeOptions = [
  { label: "轮流", value: "rotation" },
  { label: "末尾", value: "tail" },
] as const;

const jumpOptions = [
  { label: "网页", value: "web" },
  { label: "App", value: "app" },
] as const;

const themeOptions = [
  { label: "系统", value: "system" },
  { label: "浅色", value: "light" },
  { label: "深色", value: "dark" },
] as const;

const wsOptions = [
  { label: "ws", value: true },
  { label: "http", value: false },
] as const;
</script>

<style scoped>
@reference "tailwindcss";

.modal-overlay {
  @apply fixed inset-0 z-60 flex items-center justify-center p-4 backdrop-blur-sm;
  background-color: var(--backdrop);
}

.settings-modal-container {
  @apply w-full max-w-sm rounded-xl shadow-2xl border flex flex-col max-h-[85vh] overflow-hidden;
  background-color: var(--surface-elevated);
  border-color: var(--border-base);
}

.modal-header {
  @apply flex items-center justify-between px-6 pt-6 pb-4 shrink-0;
}

.modal-title {
  @apply text-xl font-bold;
  color: var(--text-main);
}

.modal-close {
  @apply p-1 transition-colors;
  color: var(--text-sub);
}

.modal-close:hover {
  color: var(--text-main);
}

.modal-scroll-area {
  @apply flex-1 overflow-y-auto px-6 pb-6 space-y-4;
}

/* 自定义滚动条 */
.custom-scrollbar::-webkit-scrollbar {
  width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: var(--border-base);
  border-radius: var(--radius-xl);
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: var(--brand-tint);
}
</style>
