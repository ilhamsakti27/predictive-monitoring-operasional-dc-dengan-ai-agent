<script setup>
import { computed } from 'vue';
import { ROOM_TYPES, runsNorthSouth } from '../../data/floorPlan.js';
import { localized, t } from '../../i18n.js';
import { boxFaces, byDepth, createProjector, viewBoxFor } from './isometric.js';

// Isometric plan of one floor: room floors, back walls, equipment (racks, UPS cabinets, generators, NOC), labels and a compass.
// Racks come from the inventory (one box per rack); click one to select it.
const props = defineProps({
  floor: { type: Object, required: true },
  racks: { type: Array, required: true },               // racks of this floor (see toRacks)
  roomStatus: { type: Function, required: true },       // room -> status | null
  assetStatus: { type: Map, required: true },           // 'H3-A-05' | 'B4' | 'GEN-01' -> status
  selectedRoomId: { type: String, default: null },
  selectedRackId: { type: String, default: null },
  highlightedRackId: { type: String, default: null },   // rack hovered in the side panel
});
const emit = defineEmits(['select-room', 'select-rack', 'highlight-rack']);

const SCALE = 34, WALL_HEIGHT = 22, SLAB_THICKNESS = 6, RACK_HEIGHT = 18;
const project = createProjector(SCALE);

/**
 * Rack boxes of a hall. Rows run along the long side: row A at 25 % across (west or north), row B at 60 %;
 * position 1 at the north (or west) end. Same convention as describeRackPosition() in floorPlan.js.
 */
function rackBoxes(room, hallRacks) {
  const northSouth = runsNorthSouth(room);
  const length = northSouth ? room.depth : room.width;
  const across = northSouth ? room.width : room.depth;
  const rowOffsets = { A: 0.25, B: 0.6 };
  const racksPerRow = Math.max(...hallRacks.map((rack) => rack.position));
  const pitch = (length - 1.2) / racksPerRow;
  return hallRacks.map((rack) => {
    const along = 0.6 + (rack.position - 1) * pitch;
    const offset = (rowOffsets[rack.rowLabel] ?? 0.42) * across;
    const box = northSouth
      ? { x: room.x + offset, y: room.y + along, width: 0.7, depth: pitch * 0.8 }
      : { x: room.x + along, y: room.y + offset, width: pitch * 0.8, depth: 0.7 };
    return { ...box, height: RACK_HEIGHT, kind: 'rack', rack, assetKey: rack.rackId, roomId: room.id };
  });
}

/** Equipment boxes inside a room; `assetKey` links a box to the status of the latest data. */
function equipmentIn(room) {
  const items = [];
  const add = (x, y, width, depth, height, kind, assetKey = null) => items.push({ x, y, width, depth, height, kind, assetKey, roomId: room.id });
  if (room.type === 'datahall') {
    const hallRacks = props.racks.filter((rack) => rack.hall === room.hall);
    if (hallRacks.length) return rackBoxes(room, hallRacks);
    // No inventory loaded (API unreachable): draw generic racks without status.
    const northSouth = runsNorthSouth(room);
    for (const offset of [0.25, 0.6]) {
      for (let along = 0.6; along < (northSouth ? room.depth : room.width) - 0.8; along += 0.85) {
        if (northSouth) add(room.x + offset * room.width, room.y + along, 0.7, 0.7, RACK_HEIGHT, 'rack');
        else add(room.x + along, room.y + offset * room.depth, 0.7, 0.7, RACK_HEIGHT, 'rack');
      }
    }
  } else if (room.type === 'ups') {
    const cabinetCount = 6, spacing = (room.width - 0.8) / cabinetCount;
    for (let index = 0; index < cabinetCount; index++) {
      add(room.x + 0.4 + index * spacing, room.y + room.depth * 0.35, spacing * 0.75, 0.7, 12, 'cabinet', room.monitoredModule ? `B${index + 1}` : null);
    }
  } else if (room.type === 'genset') {
    add(room.x + 0.6, room.y + 0.8, 2.2, 1.8, 16, 'generator', 'GEN-01');
    add(room.x + room.width - 2.8, room.y + 0.8, 2.2, 1.8, 16, 'generator', 'GEN-02');
  } else if (room.type === 'noc') {
    add(room.x + 0.4, room.y + 0.3, room.width - 0.8, 0.25, 20, 'video-wall');
    add(room.x + 0.8, room.y + 1.8, 1.1, 0.6, 6, 'desk');
    add(room.x + room.width - 1.9, room.y + 1.8, 1.1, 0.6, 6, 'desk');
  } else if (room.type === 'meeting') {
    add(room.x + room.width * 0.25, room.y + room.depth * 0.35, room.width * 0.5, room.depth * 0.3, 6, 'desk');
  } else if (room.type === 'chiller') {
    const unitCount = Math.max(1, Math.floor(room.width / 2.4));
    for (let index = 0; index < unitCount; index++) add(room.x + 0.5 + index * 2.4, room.y + 1, 1.6, 1.8, 14, 'machine');
  }
  return items;
}

// Rack ids are shown for the selected hall only; its room name moves to the side panel to keep the labels apart.
const selectedHall = computed(() => props.floor.rooms.find((room) => room.id === props.selectedRoomId)?.hall ?? null);

const rooms = computed(() => [...props.floor.rooms].sort(byDepth).map((room) => ({
  ...room,
  slab: boxFaces(project, room, SLAB_THICKNESS, -SLAB_THICKNESS),
  floorFace: boxFaces(project, room, 0).top,
  northWall: [project(room.x, room.y, 0), project(room.x + room.width, room.y, 0), project(room.x + room.width, room.y, WALL_HEIGHT), project(room.x, room.y, WALL_HEIGHT)].map((point) => point.join(',')).join(' '),
  westWall: [project(room.x, room.y, 0), project(room.x, room.y + room.depth, 0), project(room.x, room.y + room.depth, WALL_HEIGHT), project(room.x, room.y, WALL_HEIGHT)].map((point) => point.join(',')).join(' '),
  labelPosition: project(room.x + 0.25, room.y + room.depth - 0.25, 0),
  showsLabel: !(room.hall && room.hall === selectedHall.value),
  status: props.roomStatus(room),
})));

const equipment = computed(() => props.floor.rooms.flatMap(equipmentIn).sort(byDepth).map((item) => ({
  ...item,
  faces: boxFaces(project, item, item.height),
  status: item.assetKey ? props.assetStatus.get(item.assetKey) ?? null : null,
})));
const rackLabels = computed(() => equipment.value.filter((item) => item.rack && item.rack.hall === selectedHall.value));

const viewBox = computed(() => viewBoxFor(props.floor.rooms.flatMap((room) => [
  project(room.x, room.y, WALL_HEIGHT), project(room.x + room.width, room.y, WALL_HEIGHT),
  project(room.x + room.width, room.y + room.depth, -SLAB_THICKNESS), project(room.x, room.y + room.depth, -SLAB_THICKNESS), project(room.x, room.y, -SLAB_THICKNESS),
]), 24));

// Compass in the empty top-left corner; the needle points to plan north (towards -y).
const compass = computed(() => {
  const [minLeft, minTop] = viewBox.value.split(' ').map(Number);
  const [northLeft, northTop] = project(0, -1);
  const length = Math.hypot(northLeft, northTop);
  return { left: minLeft + 26, top: minTop + 26, directionX: northLeft / length, directionY: northTop / length };
});

function onEquipmentClick(item) {
  if (item.rack) emit('select-rack', item.rack.rackId);
  else emit('select-room', item.roomId);
}
</script>

<template>
  <svg :viewBox="viewBox" class="floor-plan" role="img" :aria-label="t('floorPlan.label', { floor: localized(floor, 'name') })">
    <!-- slabs and back walls -->
    <g v-for="room in rooms" :key="`room-${room.id}`" :style="{ '--room-color': ROOM_TYPES[room.type].color }" class="room" @click="emit('select-room', room.id)">
      <title>{{ localized(room, 'name') }}</title>
      <polygon :points="room.slab.south" class="slab darker" />
      <polygon :points="room.slab.east" class="slab" />
      <polygon :points="room.northWall" class="wall" />
      <polygon :points="room.westWall" class="wall" />
      <polygon
        :points="room.floorFace"
        :class="['room-floor', room.status && `status-${room.status}`, { 'has-status': room.status && room.status !== 'ok', selected: room.id === selectedRoomId }]"
      />
    </g>

    <!-- equipment -->
    <g
      v-for="(item, index) in equipment"
      :key="item.assetKey || `item-${index}`"
      :class="['equipment', `kind-${item.kind}`, item.status && `status-${item.status}`, {
        'has-status': item.status && item.status !== 'none',
        selected: item.rack && item.rack.rackId === selectedRackId,
        highlighted: item.rack && item.rack.rackId === highlightedRackId,
      }]"
      @click="onEquipmentClick(item)"
      @mouseenter="item.rack && emit('highlight-rack', item.rack.rackId)"
      @mouseleave="item.rack && emit('highlight-rack', null)"
    >
      <title v-if="item.assetKey">{{ item.assetKey }}</title>
      <polygon :points="item.faces.south" class="side darker" />
      <polygon :points="item.faces.east" class="side" />
      <polygon :points="item.faces.top" class="top" />
    </g>

    <!-- rack ids of the selected hall -->
    <text
      v-for="item in rackLabels"
      :key="`rack-label-${item.assetKey}`"
      :x="item.faces.topCenter[0]"
      :y="item.faces.topCenter[1]"
      :class="['rack-label', { emphasized: item.rack.rackId === selectedRackId || item.rack.rackId === highlightedRackId }]"
      pointer-events="none"
    >{{ item.rack.label }}</text>

    <!-- room names -->
    <g v-for="room in rooms" :key="`label-${room.id}`" class="label" pointer-events="none">
      <text v-if="room.showsLabel" :x="room.labelPosition[0]" :y="room.labelPosition[1] - 4">{{ localized(room, 'name') }}</text>
    </g>

    <!-- compass: U (utara) / N (north) -->
    <g class="compass" :transform="`translate(${compass.left} ${compass.top})`" aria-hidden="true">
      <circle r="13" class="compass-face" />
      <line x1="0" y1="0" :x2="compass.directionX * 11" :y2="compass.directionY * 11" class="compass-needle" />
      <text :x="compass.directionX * 21" :y="compass.directionY * 21" class="compass-letter">{{ t('floorPlan.north') }}</text>
    </g>
  </svg>
</template>

<style scoped>
.floor-plan { width: 100%; height: auto; display: block; }
.room { cursor: pointer; }
.slab { fill: var(--iso-slab); }
.slab.darker { fill: var(--iso-slab-dark); }
.wall { fill: var(--room-color); opacity: .25; stroke: var(--room-color); stroke-width: .6; }
.room-floor { fill: var(--room-color); stroke: var(--iso-edge); stroke-width: 1; transition: stroke var(--duration) var(--easing); }
.room-floor.has-status { stroke: var(--status-color); stroke-width: 2.5; }
.room-floor.selected { stroke: var(--tint); stroke-width: 2.5; }
.equipment { cursor: pointer; }
.equipment .top { fill: var(--iso-item); }
.equipment .side { fill: var(--iso-item-side); }
.equipment .side.darker { fill: var(--iso-item-dark); }
.kind-rack .top { fill: var(--iso-rack); }
.equipment.has-status .top { fill: var(--status-color); }
.equipment.has-status .side { fill: var(--status-color); filter: brightness(.8); }
.equipment.has-status .side.darker { filter: brightness(.62); }
.equipment.highlighted .top, .equipment.selected .top { stroke: var(--tint); stroke-width: 2.5; stroke-linejoin: round; }
.kind-video-wall .top, .kind-video-wall .side { fill: var(--cyan); }
.kind-generator .top { fill: var(--brown); }
.rack-label { fill: var(--label); font: 600 9px var(--font-text); text-anchor: middle; dominant-baseline: central; paint-order: stroke; stroke: var(--bg-elevated); stroke-width: 2.5px; stroke-linejoin: round; }
.rack-label.emphasized { fill: var(--tint); font-size: 11px; }
.label text { fill: var(--label); font: 600 11px var(--font-text); paint-order: stroke; stroke: var(--bg-elevated); stroke-width: 3px; stroke-linejoin: round; }
.compass-face { fill: var(--bg-tertiary); stroke: var(--separator); stroke-width: 1; }
.compass-needle { stroke: var(--status-critical); stroke-width: 2.5; stroke-linecap: round; }
.compass-letter { fill: var(--label-secondary); font: 600 10px var(--font-text); text-anchor: middle; dominant-baseline: central; }
</style>
