<script setup lang="ts">
import { computed, ref, type PropType } from "vue";
import type { RemoteAppOption } from "@/types/remote";
import { Pencil, RotateCw } from "@lucide/vue";
import BaseModal from "@/modals/components/BaseModal.vue";

const props = defineProps({
  modelValue: { type: String, default: "" },
  apps: { type: Array as PropType<RemoteAppOption[]>, default: () => [] },
  error: { type: String, default: "" },
});
const emit = defineEmits<{
  "update:modelValue": [appId: string];
  select: [appId: string];
  refresh: [];
}>();
const pickerTitle = "选择投屏 App";
const expanded = ref(false);
const refreshVersion = ref(0);
const refreshAnimating = ref(false);
const selectedApp = computed(() =>
  props.apps.find((app) => app.id === props.modelValue),
);

function closePicker() {
  expanded.value = false;
  refreshAnimating.value = false;
}

function selectApp(appId: string) {
  emit("update:modelValue", appId);
  emit("select", appId);
  closePicker();
}

function refreshApps() {
  refreshVersion.value += 1;
  refreshAnimating.value = true;
  emit("refresh");
}

function finishRefreshAnimation(event: AnimationEvent) {
  if (event.target instanceof Node && event.target.isConnected)
    refreshAnimating.value = false;
}
</script>

<template>
  <div class="remote-app-picker">
    <span class="remote-app-label">投屏 App</span>
    <button
      type="button"
      class="remote-app-chip"
      aria-label="切换投屏 App"
      aria-haspopup="dialog"
      aria-controls="remote-app-dialog"
      :aria-expanded="expanded"
      @click="expanded = true"
    >
      <span>{{ selectedApp?.name || pickerTitle }}</span>
      <Pencil aria-hidden="true" />
    </button>
  </div>
  <Teleport to="body">
    <BaseModal
      id="remote-app-dialog"
      :open="expanded"
      :label="pickerTitle"
      @close="closePicker"
    >
      <header class="remote-app-dialog-header">
        <h2>{{ pickerTitle }}</h2>
        <button
          type="button"
          class="remote-app-refresh"
          aria-label="刷新投屏 App 列表"
          title="刷新"
          @click="refreshApps"
        >
          <RotateCw
            :stroke-width="2.5"
            aria-hidden="true"
            :key="refreshVersion"
            :class="{ 'animate-spin-once': refreshAnimating }"
            @animationend="finishRefreshAnimation"
            @animationcancel="finishRefreshAnimation"
          />
        </button>
      </header>
      <div class="remote-app-list">
        <button
          v-for="app in apps"
          :key="app.id"
          type="button"
          class="remote-app-option"
          :class="{ 'is-selected': app.id === modelValue }"
          :aria-pressed="app.id === modelValue"
          @click="selectApp(app.id)"
        >
          {{ app.name }}
        </button>
        <p v-if="error" class="remote-app-error" role="alert">{{ error }}</p>
        <p v-else-if="!apps.length" class="remote-app-empty">
          暂无在线 App<br />
          <span class="remote-app-hint"
            >在 App 设置里开启「网页遥控」后才会出现</span
          >
        </p>
      </div>
      <button type="button" class="remote-dialog-cancel" @click="closePicker">
        取消
      </button>
    </BaseModal>
  </Teleport>
</template>
