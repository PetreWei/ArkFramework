<script setup lang="ts">
import {roster} from "./roster"
defineProps<{category:string}>()
const symbols:Record<string,string>={
  PIONEER:"M3 17 13 5l-2 6 10-4-10 12 2-6Z",
  WARRIOR:"M4 3 9 5 18 15 15 18 5 9Z M13 20 20 13 M17 17 21 21",
  TANK:"M4 5 12 3 20 5V12Q19 17 12 21 5 17 4 12Z M12 6V17",
  SNIPER:"M4 5Q19 4 19 20L4 5 M3 21 20 4 M14 4H20V10",
  CASTER:"M4 20 12 4 20 20Z M10 15H20",
  MEDIC:"M12 3V21 M3 12H21 M6 6 18 18 M6 18 18 6",
  SUPPORT:"M3 19V5L16 19V5 M8 19V5L21 19V5",
  SPECIAL:"M12 3 3 19H15L10 11H16L21 19"
}
</script>
<template>
  <svg v-if="symbols[category]" class="classBadge" viewBox="0 0 24 24" role="img" :aria-label="roster.classes[category]">
    <title>{{ roster.classes[category] }}</title>
    <path :d="symbols[category]" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/>
  </svg>
</template>
<style scoped>
.classBadge{position:absolute;top:0;left:0;width:24px;padding:2px;background:#09111dea;color:white;border-bottom-right-radius:4px}
</style>
