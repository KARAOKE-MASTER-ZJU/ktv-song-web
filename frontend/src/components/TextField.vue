<script lang="ts">
import {
  defineComponent,
  h,
  ref,
  vModelText,
  withDirectives,
  type PropType,
} from "vue";

export interface TextFieldHandle {
  focus: () => void;
  blur: () => void;
}

export default defineComponent({
  props: {
    as: {
      type: String as PropType<"input" | "textarea">,
      default: "input",
    },
    outlined: Boolean,
    modelValue: { type: String, default: "" },
    modelModifiers: Object as PropType<Record<string, boolean>>,
  },
  emits: {
    "update:modelValue": (_value: string) => true,
  },
  setup(props, { emit, expose }) {
    const field = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
    const handle: TextFieldHandle = {
      focus: () => field.value?.focus(),
      blur: () => field.value?.blur(),
    };
    expose(handle);

    // 保留原生 v-model 的输入法组合与 trim 行为。
    return () =>
      withDirectives(
        h(props.as, {
          ref: field,
          class: ["text-field", props.outlined && "text-field--outlined"],
          "onUpdate:modelValue": (value: string) =>
            emit("update:modelValue", value),
        }),
        [[vModelText, props.modelValue, undefined, props.modelModifiers ?? {}]],
      );
  },
});
</script>
