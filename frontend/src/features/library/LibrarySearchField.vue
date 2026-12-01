<script setup lang="ts">
import { ref, useId } from "vue";
import { Search, X } from "@lucide/vue";
import TextField, { type TextFieldHandle } from "@/components/TextField.vue";

const query = defineModel<string>({ required: true });
defineProps<{
  label: string;
  placeholder: string;
  autofocus?: boolean;
}>();
const emit = defineEmits<{ clear: []; enter: [event: KeyboardEvent] }>();
const input = ref<TextFieldHandle>();
const inputId = useId();

function clear() {
  query.value = "";
  input.value?.focus();
  emit("clear");
}
</script>

<template>
  <div class="search-field">
    <label class="sr-only" :for="inputId">{{ label }}</label>
    <Search class="search-icon" :size="17" aria-hidden="true" />
    <TextField
      :id="inputId"
      ref="input"
      v-model="query"
      class="library-text-field"
      role="searchbox"
      inputmode="search"
      :placeholder="placeholder"
      :autofocus="autofocus"
      @keydown.enter="emit('enter', $event)"
    />
    <button
      v-if="query"
      type="button"
      class="clear-query"
      aria-label="清空"
      @click="clear"
    >
      <X :size="16" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.search-field {
  position: relative;
  min-width: 0;
}

.search-icon,
.clear-query {
  position: absolute;
  inset-block-start: 50%;
  translate: 0 -50%;
  color: var(--text-sub);
}

.search-icon {
  inset-inline-start: 12px;
  pointer-events: none;
}

.library-text-field {
  min-height: 38px;
  padding-block: 8px;
  padding-inline: 37px 40px;
  font-size: 16px;
  line-height: 22px;
}

.clear-query {
  inset-inline-end: 4px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  cursor: pointer;
}

.clear-query:hover {
  color: var(--color-slate-700);
}
</style>
