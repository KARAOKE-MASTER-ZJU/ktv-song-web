<script setup lang="ts">
import type { PropType } from 'vue';
import type { RemoteQualityGroup } from '@/types/remote';
import ControlPanel from '@/components/remote/ControlPanel.vue';
import ControlIcon from '@/components/icons/ControlIcon.vue';

defineProps({
    quality: { type: String, default: '' },
    // 与播放页一致：按取源方式分组，组内是具体档位。
    qualityGroups: { type: Array as PropType<RemoteQualityGroup[]>, default: () => [] },
    disabled: Boolean
});
defineEmits<{ 'quality-change': [value: string] }>();
</script>

<template>
    <ControlPanel>
        <div class="remote-setting-row remote-setting-row--quality">
            <label for="remote-quality" class="remote-setting-label">清晰度</label>
            <div class="remote-quality-select">
                <select id="remote-quality" :value="quality" :disabled="disabled || !qualityGroups.length"
                        @change="$emit('quality-change', ($event.target as HTMLSelectElement).value)">
                    <option value="" disabled>{{ qualityGroups.length ? '选择清晰度' : '暂无清晰度' }}</option>
                    <template v-for="group in qualityGroups" :key="group.format">
                        <optgroup v-if="group.label" :label="group.label">
                            <option v-for="option in group.options" :key="option.value" :value="option.value">
                                {{ option.label }}
                            </option>
                        </optgroup>
                        <template v-else>
                            <option v-for="option in group.options" :key="option.value" :value="option.value">
                                {{ option.label }}
                            </option>
                        </template>
                    </template>
                </select>
                <ControlIcon name="chevron-down" class="remote-select-chevron" />
            </div>
        </div>
        <slot />
    </ControlPanel>
</template>
