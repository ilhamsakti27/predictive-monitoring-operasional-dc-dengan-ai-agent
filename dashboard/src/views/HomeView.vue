<script setup>
import { computed, inject, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { FLOORS, ROOM_TYPES, SITE_PROFILE, findHallRoom } from '../data/floorPlan.js';
import { groupStatus, siteStatus } from '../assets.js';
import { statusRank } from '../thresholds.js';
import { STATUS_LABEL } from '../format.js';
import { localized, t } from '../i18n.js';
import Card from '../components/Card.vue';
import SourceLabel from '../components/SourceLabel.vue';
import DataSourceNote from '../components/DataSourceNote.vue';
import BuildingStack from '../components/floor/BuildingStack.vue';
import FloorPlan from '../components/floor/FloorPlan.vue';
import HallRackList from '../components/floor/HallRackList.vue';
import RackInfo from '../components/floor/RackInfo.vue';

const { run, racks, batteryBlocks, gensets, latestFindings } = inject('dashboard');
const route = useRoute();
const router = useRouter();

const status = computed(() => siteStatus(racks.value, batteryBlocks.value, gensets.value, latestFindings.value));
const hallRacks = (hall) => racks.value.filter((rack) => rack.hall === hall);
/** Data halls: worst status of their racks. UPS / genset rooms: status of their module. */
const roomStatus = (room) => {
  if (room.hall) return groupStatus(status.value.assets, hallRacks(room.hall).map((rack) => rack.rackId));
  return room.monitoredModule ? status.value.modules[room.monitoredModule] ?? null : null;
};

// Selection: floor -> room -> rack. "?rack=H3-A-05" (link from the monitoring page) selects a rack directly.
const selectedFloorId = ref('L3');
const selectedRoomId = ref('L3-H3');
const selectedRackId = ref(null);
const highlightedRackId = ref(null);
const selectedFloor = computed(() => FLOORS.find((floor) => floor.id === selectedFloorId.value));
const selectedRoom = computed(() => selectedFloor.value.rooms.find((room) => room.id === selectedRoomId.value) ?? null);
const selectedRack = computed(() => racks.value.find((rack) => rack.rackId === selectedRackId.value) ?? null);
const floorRacks = computed(() => racks.value.filter((rack) => rack.floor === selectedFloorId.value));

function selectFloor(floorId) {
  selectedFloorId.value = floorId;
  selectedRoomId.value = null;
  selectedRackId.value = null;
  highlightedRackId.value = null;
}
function selectRoom(roomId) {
  selectedRoomId.value = roomId;
  selectedRackId.value = null;
}
function selectRack(rackId) {
  const rack = racks.value.find((candidate) => candidate.rackId === rackId);
  const found = rack && findHallRoom(rack.hall);
  if (!found) return;
  selectedFloorId.value = found.floor.id;
  selectedRoomId.value = found.room.id;
  selectedRackId.value = rackId;
}
watch([() => route.query.rack, () => racks.value.length], ([rackId]) => { if (rackId) selectRack(String(rackId)); }, { immediate: true });
watch(selectedRackId, (rackId) => {
  if ((route.query.rack || null) !== rackId) router.replace({ query: rackId ? { rack: rackId } : {} });
});

const selectedRackFinding = computed(() => latestFindings.value.find((finding) => finding.asset === selectedRack.value?.id) ?? null);

const HALL_COUNT = FLOORS.flatMap((floor) => floor.rooms).filter((room) => room.hall).length;
const SUBSYSTEMS = [
  { module: 'temperature', floorId: 'L3', roomId: 'L3-H3' },
  { module: 'battery', floorId: 'L3', roomId: 'L3-UPS' },
  { module: 'genset', floorId: 'L1', roomId: 'L1-GEN' },
];
const subsystemLocation = (subsystem) => (subsystem.module === 'temperature'
  ? t('home.locations.racks', { racks: racks.value.length, halls: HALL_COUNT })
  : t(`home.locations.${subsystem.module}`));
function focusSubsystem(subsystem) {
  if (subsystem.module === 'temperature') {
    // Go to the hall that needs attention most.
    const halls = FLOORS.flatMap((floor) => floor.rooms.filter((room) => room.hall).map((room) => ({ floor, room, status: roomStatus(room) })));
    const worst = halls.reduce((best, hall) => (statusRank(hall.status) > statusRank(best.status) ? hall : best), halls[0]);
    selectFloor(worst.floor.id);
    selectedRoomId.value = worst.room.id;
    return;
  }
  selectFloor(subsystem.floorId);
  selectedRoomId.value = subsystem.roomId;
}

// Monitored assets of a UPS or genset room, each linking to its detail on the monitoring page.
const roomAssets = computed(() => {
  const module = selectedRoom.value?.monitoredModule;
  const assetsByModule = {
    battery: batteryBlocks.value.map((block) => ({ key: `B${block.blockNo}`, label: t('home.block', { number: block.blockNo }), assetId: block.id })),
    genset: gensets.value.map((genset) => ({ key: genset.id, label: genset.id, assetId: genset.id })),
  };
  return (assetsByModule[module] || []).map((asset) => ({ ...asset, status: status.value.assets.get(asset.key) }));
});

// The legend lists only the room types on the selected floor.
const legend = computed(() => [...new Set(selectedFloor.value.rooms.map((room) => room.type))].map((type) => ({ type, ...ROOM_TYPES[type] })));
</script>

<template>
  <main class="home">
    <header class="page-header">
      <h1>{{ SITE_PROFILE.name }}</h1>
      <dl class="facts">
        <div v-for="fact in SITE_PROFILE.facts" :key="fact.label"><dt>{{ localized(fact, 'label') }}</dt><dd>{{ localized(fact, 'value') }}</dd></div>
      </dl>
    </header>

    <DataSourceNote :run="run" />

    <section class="subsystems card" :aria-label="t('home.subsystemsLabel')">
      <button
        v-for="subsystem in SUBSYSTEMS"
        :key="subsystem.module"
        type="button"
        :class="['subsystem', `status-${status.modules[subsystem.module] || 'none'}`]"
        @click="focusSubsystem(subsystem)"
      >
        <span class="status-dot" />
        <span class="subsystem-name">{{ t(`home.subsystems.${subsystem.module}`) }}<small>{{ subsystemLocation(subsystem) }}</small></span>
        <span class="subsystem-status">{{ status.modules[subsystem.module] ? STATUS_LABEL[status.modules[subsystem.module]] : t('common.noData') }}</span>
      </button>
    </section>

    <section class="map">
      <Card :title="t('home.floors')">
        <BuildingStack :floors="FLOORS" :selected-floor-id="selectedFloorId" :room-status="roomStatus" @select-floor="selectFloor" />
        <ul class="floor-list">
          <li v-for="floor in [...FLOORS].reverse()" :key="floor.id">
            <button type="button" :aria-pressed="floor.id === selectedFloorId" @click="selectFloor(floor.id)">
              <b>{{ localized(floor, 'name') }}</b><span>{{ localized(floor, 'summary') }}</span>
            </button>
          </li>
        </ul>
      </Card>

      <Card :title="localized(selectedFloor, 'name')" :subtitle="localized(selectedFloor, 'summary')">
        <div class="plan-layout">
          <FloorPlan
            :floor="selectedFloor"
            :racks="floorRacks"
            :room-status="roomStatus"
            :asset-status="status.assets"
            :selected-room-id="selectedRoomId"
            :selected-rack-id="selectedRackId"
            :highlighted-rack-id="highlightedRackId"
            @select-room="selectRoom"
            @select-rack="selectRack"
            @highlight-rack="(rackId) => (highlightedRackId = rackId)"
          />

          <aside class="room-info" :style="selectedRoom ? { '--room-color': ROOM_TYPES[selectedRoom.type].color } : null">
            <RackInfo
              v-if="selectedRack"
              :rack="selectedRack"
              :status="status.assets.get(selectedRack.rackId)"
              :finding="selectedRackFinding"
              @back="selectedRackId = null"
            />
            <template v-else-if="selectedRoom">
              <span class="room-type">{{ localized(ROOM_TYPES[selectedRoom.type], 'label') }}</span>
              <h3>{{ localized(selectedRoom, 'name') }}</h3>
              <SourceLabel v-if="selectedRoom.source === 'assumption'" kind="assumption" />
              <p v-if="selectedRoom.note" class="note">{{ localized(selectedRoom, 'note') }}</p>
              <template v-if="selectedRoom.hall || selectedRoom.monitoredModule">
                <p :class="['room-status', `status-${roomStatus(selectedRoom) || 'none'}`]">
                  <span class="status-dot" /> {{ STATUS_LABEL[roomStatus(selectedRoom) || 'none'] }}
                </p>
                <HallRackList
                  v-if="selectedRoom.hall"
                  :racks="hallRacks(selectedRoom.hall)"
                  :asset-status="status.assets"
                  :highlighted-rack-id="highlightedRackId"
                  @select-rack="selectRack"
                  @highlight-rack="(rackId) => (highlightedRackId = rackId)"
                />
                <ul v-else class="asset-list">
                  <li v-for="asset in roomAssets" :key="asset.key" :class="`status-${asset.status || 'none'}`">
                    <RouterLink :to="{ path: '/monitoring', query: { asset: asset.assetId } }"><span class="status-dot" /> {{ asset.label }}</RouterLink>
                  </li>
                </ul>
              </template>
            </template>
            <p v-else class="note">{{ t('home.pickRoom') }}</p>
          </aside>
        </div>

        <ul class="legend">
          <li v-for="entry in legend" :key="entry.type"><span class="swatch" :style="{ background: entry.color }" /> {{ localized(entry, 'label') }}</li>
        </ul>
      </Card>
    </section>
  </main>
</template>

<style scoped>
.home { padding: 24px 24px 40px; display: flex; flex-direction: column; gap: 16px; max-width: 1600px; margin: 0 auto; }
.page-header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 32px; }
h1 { margin: 0; font: var(--text-large-title); }
.facts { display: flex; gap: 28px; margin: 0; }
.facts dt { font: var(--text-caption1); color: var(--label-secondary); }
.facts dd { margin: 0; font: var(--text-headline); }
/* Subsystem rows, inset-grouped */
.subsystems { display: grid; grid-template-columns: repeat(3, 1fr); padding: 6px; }
.subsystem { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; text-align: left; background: transparent; color: var(--label); border-radius: 10px; padding: 10px 12px; font-weight: 400; }
.subsystem + .subsystem { box-shadow: -.5px 0 0 var(--separator); border-radius: 0 10px 10px 0; }
.subsystem-name { font: 600 15px/20px var(--font-text); }
.subsystem-name small { display: block; font: var(--text-caption1); color: var(--label-secondary); }
.subsystem-status { font: 600 14px/19px var(--font-text); color: var(--status-color); }
.map { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 16px; align-items: start; }
.floor-list { list-style: none; padding: 0; margin: 10px -6px 0; }
.floor-list button { width: 100%; text-align: left; display: flex; gap: 10px; align-items: baseline; color: var(--label); background: transparent; padding: 6px 10px; border-radius: 8px; font: var(--text-footnote); }
.floor-list b { font-weight: 600; min-width: 64px; }
.floor-list span { color: var(--label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.floor-list button[aria-pressed="true"] { background: var(--tint); color: var(--on-tint); }
.floor-list button[aria-pressed="true"] span { color: color-mix(in srgb, var(--on-tint) 80%, transparent); }
.plan-layout { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 16px; align-items: start; }
.room-info { background: var(--bg-tertiary); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.room-info::before { content: ''; width: 24px; height: 4px; border-radius: 2px; background: var(--room-color, var(--gray)); }
.room-type { font: var(--text-caption1); color: var(--label-secondary); }
.room-info h3 { margin: 0; font: var(--text-headline); }
.note { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
.room-status { margin: 6px 0 0; font: 600 14px/19px var(--font-text); color: var(--status-color); }
.asset-list { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 12px; font: var(--text-footnote); width: 100%; }
.asset-list a { color: var(--label); text-decoration: none; display: inline-flex; align-items: center; gap: 6px; padding: 2px 0; }
.asset-list a:hover { color: var(--tint); }
.legend { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font: var(--text-caption1); color: var(--label-secondary); margin: 12px 0 0; }
.swatch { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 4px; }
@media (max-width: 1100px) {
  .map, .plan-layout, .subsystems { grid-template-columns: 1fr; }
  .subsystem + .subsystem { box-shadow: 0 -.5px 0 var(--separator); border-radius: 0; }
}
</style>
