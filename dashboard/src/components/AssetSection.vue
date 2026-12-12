<script setup>
import { ref, watch } from 'vue';
import AssetProfile from './AssetProfile.vue';
import { fetchAsset } from '../api.js';
import { t } from '../i18n.js';

// Asset record (SOP-AST-01) in the detail sheets opened from the floor plan or panels. Same data and code path as the
// ticket (attach-asset-context.js), but computed now instead of at alarm time.
const props = defineProps({
  module: { type: String, required: true },  // temperature | battery | genset
  asset: { type: String, required: true },   // T-<rack_id>, UPS-03-S1-B<n> or GEN-0<n>
});

const items = ref([]);
const failed = ref(false);
async function load() {
  failed.value = false;
  try {
    items.value = (await fetchAsset(props.module, props.asset)).items || [];
  } catch {
    items.value = [];
    failed.value = true;
  }
}
watch(() => [props.module, props.asset], load, { immediate: true });
</script>

<template>
  <section class="asset-section" aria-labelledby="asset-section-title">
    <h3 id="asset-section-title">{{ t('findingSheet.assets') }}</h3>
    <AssetProfile v-if="items.length" :items="items" :snapshot="false" />
    <p v-else class="empty">{{ failed ? t('assetProfile.loadFailed') : t('assetProfile.none') }}</p>
  </section>
</template>

<style scoped>
.asset-section { display: flex; flex-direction: column; gap: 8px; }
h3 { margin: 0 4px; font: var(--text-headline); font-size: 15px; }
.empty { margin: 0; padding: 12px 16px; background: var(--bg-elevated); border-radius: 12px; font: var(--text-subheadline); color: var(--label-secondary); }
</style>
