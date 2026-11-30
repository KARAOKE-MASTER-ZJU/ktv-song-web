<template>
  <div
    :class="[
      'mx-auto',
      typeof route.name === 'string' &&
      ['RoomHistory', 'RoomHistoryTransfer', 'RoomArchive'].includes(route.name)
        ? 'max-w-4xl'
        : 'max-w-md',
    ]"
  >
    <router-view></router-view>
  </div>
</template>

<script setup lang="ts">
import { useRoute } from "vue-router";
const route = useRoute();
</script>
