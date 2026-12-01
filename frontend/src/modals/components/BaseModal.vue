<script setup lang="ts">
import { ref, watch } from "vue";
import { useBackdropClose } from "@/composables/useBackdropClose";

const props = withDefaults(
  defineProps<{
    open: boolean;
    label: string;
    id?: string;
    dismissible?: boolean;
  }>(),
  { dismissible: true },
);

const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement | null>(null);
const returnFocus = new WeakMap<HTMLDialogElement, HTMLElement>();

function requestClose() {
  if (props.dismissible) emit("close");
}

const { onBackdropPointerDown, onBackdropClick } =
  useBackdropClose(requestClose);

watch(
  dialog,
  (element) => {
    if (!element || element.open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body)
      returnFocus.set(element, active);
    element.showModal();
  },
  { flush: "post" },
);

function closeDialog(element: Element) {
  if (!(element instanceof HTMLDialogElement)) return;
  element.close();

  // 退场动画后节点可能已移除，浏览器无法自行恢复焦点。
  const opener = returnFocus.get(element);
  returnFocus.delete(element);
  if (opener?.isConnected && document.activeElement === document.body)
    opener.focus({ preventScroll: true });
}
</script>

<template>
  <Transition name="modal-fade" @after-leave="closeDialog">
    <dialog
      v-if="open"
      ref="dialog"
      class="base-modal-mask"
      :id="id"
      :aria-label="label"
      @cancel.prevent="requestClose"
      @pointerdown="onBackdropPointerDown"
      @click="onBackdropClick"
    >
      <div class="modal-container">
        <slot />
      </div>
    </dialog>
  </Transition>
</template>

<style scoped>
@reference "tailwindcss";

.base-modal-mask[open] {
  @apply fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm;
}

.base-modal-mask::backdrop {
  background-color: transparent;
}

.modal-container {
  @apply max-h-full w-full max-w-sm overflow-y-auto rounded-xl border p-6 text-slate-800 shadow-2xl;
  background-color: var(--brand-color-bg, white);
  border-color: var(--border-base, #e2e8f0);
}
</style>
