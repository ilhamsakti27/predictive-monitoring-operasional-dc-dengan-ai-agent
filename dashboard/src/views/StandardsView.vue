<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import RangeAxis from '../components/RangeAxis.vue';
import { locale } from '../i18n.js';
import { SEVERITY_STATUS, getStandardsContent } from '../data/standards.js';

// Standards & thresholds: a reference page, one parameter at a time (master-detail). It shows the limits and
// their basis only; live readings belong to the Home and Monitoring pages. Bilingual (ID/EN); the selected
// parameter is kept in the URL (?topic=); the language follows the toolbar switch (or ?lang= in a link).
const route = useRoute();
const router = useRouter();

const content = computed(() => getStandardsContent(locale.value));
const statusLabel = computed(() => ({
  ok: 'Normal', watch: content.value.severity.WATCH, warning: content.value.severity.WARNING,
  critical: content.value.severity.CRITICAL, emergency: content.value.severity.EMERGENCY, check: content.value.severity.SENSOR_CHECK,
}));

const RESPONSE_TOPIC = 'response';
const navigation = computed(() => [
  ...content.value.topics.map((topic) => ({ id: topic.id, title: topic.title })),
  { id: RESPONSE_TOPIC, title: locale.value === 'en' ? 'Response & escalation' : 'Respons & eskalasi' },
]);
const selectedId = computed(() => (navigation.value.some((item) => item.id === route.query.topic) ? route.query.topic : 'temperature'));
const selectedTopic = computed(() => content.value.topics.find((topic) => topic.id === selectedId.value) || null);
const selectTopic = (id) => router.replace({ query: { ...route.query, topic: id } });
</script>

<template>
  <main class="standards">
    <header class="page-header">
      <h1>{{ content.ui.title }}</h1>
      <p>{{ content.ui.lead }}</p>
    </header>

    <div class="layout">
      <aside class="sidebar">
        <nav :aria-label="content.ui.topics">
          <button
            v-for="item in navigation"
            :key="item.id"
            type="button"
            class="topic"
            :aria-current="item.id === selectedId ? 'page' : undefined"
            @click="selectTopic(item.id)"
          >
            {{ item.title }}
          </button>
        </nav>

        <section class="how-to-read">
          <h2>{{ content.ui.howToRead }}</h2>
          <p v-for="(principle, index) in content.ui.principles" :key="index">{{ principle }}</p>
        </section>
      </aside>

      <article v-if="selectedTopic" class="detail">
        <p class="impact">{{ content.impact[selectedTopic.impact] }}</p>
        <h2 class="topic-heading">{{ selectedTopic.title }}</h2>
        <p class="why">{{ selectedTopic.why }}</p>

        <div v-if="selectedTopic.axes.length" class="axes">
          <RangeAxis
            v-for="axis in selectedTopic.axes"
            :key="axis.label"
            :label="axis.label"
            :unit="axis.unit"
            :min="axis.min"
            :max="axis.max"
            :bands="axis.bands"
            :status-label="statusLabel"
            :format="content.num"
          />
        </div>
        <p class="normal"><span>{{ content.ui.normal }}</span> {{ selectedTopic.normal }}</p>

        <h3>{{ content.ui.whenItActs }}</h3>
        <table class="rules">
          <thead>
            <tr><th>{{ content.ui.columns.level }}</th><th>{{ content.ui.columns.condition }}</th><th>{{ content.ui.columns.respond }}</th><th>{{ content.ui.columns.notify }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="(rule, index) in selectedTopic.rules" :key="index" :class="`status-${SEVERITY_STATUS[rule.severity]}`">
              <td class="level"><span class="status-dot" /> {{ content.severity[rule.severity] }}</td>
              <td>{{ rule.condition }}</td>
              <td class="tabular nowrap">{{ rule.respond }}</td>
              <td class="secondary">{{ rule.channels.join(', ') }}</td>
            </tr>
          </tbody>
        </table>

        <div class="footer-grid">
          <section>
            <h3>{{ content.ui.sources }}</h3>
            <ol class="sources">
              <li v-for="([type, text], index) in selectedTopic.sources" :key="index">
                <span class="source-type">{{ content.sourceType[type] }}</span> {{ text }}
              </li>
            </ol>
          </section>
          <section>
            <h3>{{ content.ui.documents }}</h3>
            <ul class="documents">
              <li v-for="id in selectedTopic.documents" :key="id">
                <RouterLink :to="{ path: '/documents', query: { id } }">{{ id }}</RouterLink>
              </li>
            </ul>
          </section>
        </div>
      </article>

      <article v-else class="detail">
        <h2 class="topic-heading">{{ navigation.at(-1).title }}</h2>
        <p class="why">{{ content.ui.responseNote }}</p>
        <table class="rules">
          <thead>
            <tr><th>{{ content.ui.columns.level }}</th><th>{{ content.ui.columns.condition }}</th><th>{{ content.ui.columns.respond }}</th><th>{{ content.ui.escalation }}</th><th>{{ content.ui.columns.notify }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in content.responses" :key="row.severity" :class="`status-${SEVERITY_STATUS[row.severity]}`">
              <td class="level"><span class="status-dot" /> {{ content.severity[row.severity] }}</td>
              <td>{{ row.condition }}</td>
              <td class="tabular nowrap">{{ row.respond }}</td>
              <td>{{ row.escalation }}</td>
              <td class="secondary">{{ row.channels.join(', ') }}</td>
            </tr>
          </tbody>
        </table>

        <h3>{{ content.ui.glossary }}</h3>
        <dl class="glossary">
          <div v-for="[term, meaning] in content.glossary" :key="term"><dt>{{ term }}</dt><dd>{{ meaning }}</dd></div>
        </dl>
      </article>
    </div>
  </main>
</template>

<style scoped>
.standards { max-width: 1240px; margin: 0 auto; padding: 28px 24px 48px; }
.page-header { margin-bottom: 22px; }
.page-header h1 { margin: 0; font: var(--text-large-title); letter-spacing: -.01em; }
.page-header p { margin: 4px 0 0; font: var(--text-body); color: var(--label-secondary); }

.layout { display: grid; grid-template-columns: 248px minmax(0, 1fr); gap: 28px; align-items: start; }

/* Sidebar: a source list, like macOS Settings */
.sidebar { position: sticky; top: 76px; display: flex; flex-direction: column; gap: 24px; }
nav { display: flex; flex-direction: column; gap: 2px; }
.topic {
  display: flex; align-items: center; gap: 10px; width: 100%; text-align: left;
  padding: 8px 10px; border-radius: 8px; background: transparent; color: var(--label); font: 500 14px/19px var(--font-text);
}
.topic:hover { background: var(--fill-quaternary); }
.topic[aria-current='page'] { background: var(--fill-tertiary); font-weight: 600; }
.how-to-read { padding: 0 10px; }
.how-to-read h2 { margin: 0 0 6px; font: 600 12px/16px var(--font-text); color: var(--label-secondary); }
.how-to-read p { margin: 0 0 8px; font: var(--text-caption1); color: var(--label-secondary); }

/* Detail: one parameter, read top to bottom */
.detail { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 26px 30px 30px; min-width: 0; }
.impact { margin: 0; font: 600 12px/16px var(--font-text); color: var(--label-secondary); }
.topic-heading { margin: 2px 0 6px; font: var(--text-title1); }
.why { margin: 0; margin-bottom: 8px; font: var(--text-body); color: var(--label-secondary); }

.axes { display: flex; flex-direction: column; gap: 18px; margin-top: 22px; padding-top: 20px; border-top: .5px solid var(--separator); }
.normal { margin: 14px 0 0; font: var(--text-footnote); color: var(--label-secondary); }
.normal span { font-weight: 600; color: var(--label); }

h3 { margin: 30px 0 8px; font: var(--text-headline); }
.rules { width: 100%; border-collapse: collapse; font: var(--text-subheadline); }
.rules th { white-space: nowrap; text-align: left; font: 500 12px/16px var(--font-text); color: var(--label-secondary); padding: 0 12px 6px 0; border-bottom: .5px solid var(--separator); }
.rules td { padding: 10px 12px 10px 0; border-bottom: .5px solid var(--separator); vertical-align: top; }
.rules tr:last-child td { border-bottom: none; }
.level { font-weight: 600; color: var(--status-color); white-space: nowrap; }
.nowrap { white-space: nowrap; }
.secondary { color: var(--label-secondary); }

.footer-grid { display: grid; grid-template-columns: minmax(0, 1fr) 200px; gap: 28px; }
.sources { margin: 0; padding-left: 20px; font: var(--text-footnote); display: flex; flex-direction: column; gap: 6px; }
.sources li::marker { color: var(--label-secondary); }
.source-type { font-weight: 600; }
.documents { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.documents a { font: 500 13px/18px var(--font-mono); color: var(--tint); text-decoration: none; }
.documents a:hover { text-decoration: underline; }

.glossary { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 28px; }
.glossary dt { font: 600 14px/19px var(--font-text); }
.glossary dd { margin: 2px 0 0; font: var(--text-footnote); color: var(--label-secondary); }

@media (max-width: 960px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .sidebar { position: static; }
  nav { flex-direction: row; flex-wrap: wrap; }
  .topic { width: auto; }
  .how-to-read { display: none; }
  .footer-grid, .glossary { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .detail { padding: 20px 18px 24px; }
  .rules th:nth-child(4), .rules td:nth-child(4) { display: none; }
}
</style>
