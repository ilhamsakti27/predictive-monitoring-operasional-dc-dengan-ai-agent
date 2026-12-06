<script setup>
// Row of labelled figures (stat tiles) above a chart: label first, value below in proportional digits.
defineProps({ stats: { type: Array, required: true } }); // [{ label, value, statusClass? }]
</script>

<template>
  <dl class="stat-row">
    <div v-for="stat in stats" :key="stat.label" :class="stat.statusClass">
      <dt><span v-if="stat.statusClass" class="status-dot" /> {{ stat.label }}</dt>
      <dd>{{ stat.value }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 1px; margin: 0; background: var(--separator); border-radius: 12px; overflow: hidden; }
.stat-row div { background: var(--bg-elevated); padding: 10px 12px; }
dt { font: var(--text-caption1); color: var(--label-secondary); }
dd { margin: 2px 0 0; font: 600 17px/22px var(--font-text); }
</style>
