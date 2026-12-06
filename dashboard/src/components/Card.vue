<script setup>
defineProps({ title: { type: String, required: true }, subtitle: { type: String, default: '' } });
</script>

<template>
  <section class="card-panel">
    <header>
      <h2>{{ title }}<span v-if="subtitle" class="subtitle">{{ subtitle }}</span></h2>
      <div class="actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.card-panel { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 14px 16px 16px; min-width: 0; }
header { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; }
h2 { margin: 0; font: var(--text-headline); font-size: 15px; }
.subtitle { font: var(--text-footnote); color: var(--label-secondary); margin-left: 6px; }
.actions { display: flex; gap: 6px; align-items: center; }
</style>
