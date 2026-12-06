<script setup>
// Appearance symbols drawn after Apple's standard glyphs (circle.lefthalf.filled, sun.max, moon).
// SF Symbols themselves may only be used on Apple platforms, so these are equivalent SVG drawings.
defineProps({ name: { type: String, required: true } }); // 'system' | 'light' | 'dark'
const SUN_RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
</script>

<template>
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
    <template v-if="name === 'system'">
      <circle cx="10" cy="10" r="7" />
      <path d="M10 3a7 7 0 0 0 0 14z" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === 'light'">
      <circle cx="10" cy="10" r="3.4" />
      <line v-for="angle in SUN_RAY_ANGLES" :key="angle" x1="10" y1="2.2" x2="10" y2="3.8" :transform="`rotate(${angle} 10 10)`" />
    </template>
    <path v-else d="M15.6 12.6A6.5 6.5 0 0 1 7.4 4.4a6.5 6.5 0 1 0 8.2 8.2z" stroke-linejoin="round" />
  </svg>
</template>
