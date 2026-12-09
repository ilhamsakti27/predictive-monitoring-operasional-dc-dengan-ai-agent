<script setup>
import { computed } from 'vue';
import { ROOM_TYPES } from '../../data/floorPlan.js';
import { localized, t } from '../../i18n.js';
import { boxFaces, byDepth, createProjector, viewBoxFor } from './isometric.js';

// The whole building as stacked floors (exploded view). Click a floor to show its plan.
const props = defineProps({
  floors: { type: Array, required: true },
  selectedFloorId: { type: String, required: true },
  roomStatus: { type: Function, required: true }, // room -> 'ok' | 'warning' | 'critical' | 'check' | null
});
const emit = defineEmits(['select-floor']);

const SCALE = 10, FLOOR_GAP = 50, SLAB_THICKNESS = 5;
const project = createProjector(SCALE);

const stackedFloors = computed(() => props.floors.map((floor, index) => {
  const baseZ = index * FLOOR_GAP;
  const rooms = [...floor.rooms].sort(byDepth).map((room) => ({ ...room, faces: boxFaces(project, room, SLAB_THICKNESS, baseZ), status: props.roomStatus(room) }));
  return { ...floor, rooms, labelPosition: project(0, 10, baseZ) };
}));
const viewBox = computed(() => {
  const topZ = (props.floors.length - 1) * FLOOR_GAP + SLAB_THICKNESS;
  const corners = [project(0, 0, 0), project(16, 0, 0), project(16, 10, 0), project(0, 10, 0), project(0, 0, topZ), project(16, 0, topZ)];
  return viewBoxFor([...corners, ...stackedFloors.value.map((floor) => [floor.labelPosition[0] - 60, floor.labelPosition[1]])]);
});
</script>

<template>
  <svg :viewBox="viewBox" class="stack" role="img" :aria-label="t('floorPlan.building')">
    <g
      v-for="floor in stackedFloors"
      :key="floor.id"
      :class="['floor', { selected: floor.id === selectedFloorId }]"
      tabindex="0"
      role="button"
      :aria-label="`${localized(floor, 'name')}: ${localized(floor, 'summary')}`"
      @click="emit('select-floor', floor.id)"
      @keydown.enter="emit('select-floor', floor.id)"
    >
      <title>{{ localized(floor, 'name') }}: {{ localized(floor, 'summary') }}</title>
      <g v-for="room in floor.rooms" :key="room.id" :style="{ '--room-color': ROOM_TYPES[room.type].color }">
        <polygon :points="room.faces.south" class="side darker" />
        <polygon :points="room.faces.east" class="side" />
        <polygon :points="room.faces.top" class="top" />
        <circle v-if="room.status && room.status !== 'ok'" :cx="room.faces.topCenter[0]" :cy="room.faces.topCenter[1]" r="4" :class="['alarm-dot', `status-${room.status}`]" />
      </g>
      <text :x="floor.labelPosition[0] - 8" :y="floor.labelPosition[1] + 4" text-anchor="end" class="label">{{ floor.id }}</text>
    </g>
  </svg>
</template>

<style scoped>
.stack { width: 100%; height: auto; display: block; }
.floor { cursor: pointer; opacity: .45; transition: opacity var(--duration) var(--easing); outline: none; }
.floor:hover, .floor:focus-visible, .floor.selected { opacity: 1; }
.top { fill: var(--room-color); stroke: var(--iso-edge); stroke-width: .6; }
.floor.selected .top { stroke: var(--tint); stroke-width: 1.2; }
.side { fill: var(--room-color); filter: brightness(.78); }
.side.darker { filter: brightness(.6); }
.label { fill: var(--label-secondary); font: 600 11px var(--font-text); }
.floor.selected .label { fill: var(--tint); }
.alarm-dot { fill: var(--status-color); stroke: var(--bg-elevated); stroke-width: 1.5; }
</style>
