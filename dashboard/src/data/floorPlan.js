// Floor plan of NeutraDC Serpong for the isometric map on the home page.
// Source: site-visit transcript, 23 Nov 2026 (Mbak Melinda, Pak Riki). Every room has a `source`:
//   'site_visit' = mentioned during the visit, 'assumption' = placement or numbering by the team (replace with the official plan).
// Coordinates are plan units: x grows east, y grows south. The building is an upside-down U (∩) with three wings.
// Names and labels are Indonesian because they are shown to users.

export const SITE_PROFILE = {
  name: 'NeutraDC Serpong',
  facts: [
    { label: 'IT load', value: '7,5 MW' },
    { label: 'Data hall', value: '8' },
    { label: 'Sertifikasi', value: 'Tier III' },
    { label: 'Lantai', value: '7 + chiller' },
  ],
};

const WINGS = {
  west: { x: 0, y: 0, width: 4, depth: 10 },
  middle: { x: 4, y: 0, width: 8, depth: 4 },
  east: { x: 12, y: 0, width: 4, depth: 10 },
};

/** Room types with their legend label and fill color token (see styles/tokens.css). */
export const ROOM_TYPES = {
  datahall: { label: 'Data hall', color: 'var(--room-datahall)' },
  ups: { label: 'Ruang UPS & baterai', color: 'var(--room-ups)' },
  genset: { label: 'Power house genset', color: 'var(--room-genset)' },
  noc: { label: 'Command center (NOC)', color: 'var(--room-noc)' },
  meeting: { label: 'Ruang rapat', color: 'var(--room-meeting)' },
  workroom: { label: 'Working room customer', color: 'var(--room-workroom)' },
  office: { label: 'Area non-DC / office', color: 'var(--room-office)' },
  utility: { label: 'Utility', color: 'var(--room-utility)' },
  chiller: { label: 'Chiller / outdoor AC', color: 'var(--room-chiller)' },
  prayer: { label: 'Musala', color: 'var(--room-prayer)' },
  vacant: { label: 'Area tersedia / tidak disebut', color: 'var(--room-vacant)' },
};

// `hall`: data hall id; its racks come from the `racks` table (GET /dashboard) and drive the room status.
// `monitoredModule`: for non-hall rooms, which data drives the room status ('battery' | 'genset').
export const FLOORS = [
  {
    id: 'L1', name: 'Lantai 1', summary: 'Utility, area tersedia, ruang rapat, command center',
    rooms: [
      { id: 'L1-UTIL', name: 'Ruang utility (panel & trafo)', type: 'utility', x: 0, y: 0, width: 4, depth: 5, source: 'assumption' },
      { id: 'L1-AVB', name: 'Area tersedia', type: 'vacant', x: 0, y: 5, width: 4, depth: 5, source: 'site_visit' },
      { id: 'L1-MTG', name: 'Ruang rapat / presentasi', type: 'meeting', x: 4, y: 0, width: 4, depth: 4, source: 'site_visit', note: 'Lokasi sesi kunjungan (lantai 1 sayap tengah).' },
      { id: 'L1-NOC', name: 'Command center (NOC DC Operation)', type: 'noc', x: 8, y: 0, width: 4, depth: 4, source: 'assumption', note: 'NOC DC Operation memantau genset, UPS, trafo. Dashboard EWS ditampilkan di sini.' },
      { id: 'L1-EAST', name: 'Area utility & tersedia', type: 'vacant', x: 12, y: 0, width: 4, depth: 10, source: 'site_visit' },
      { id: 'L1-GEN', name: 'Power house genset (GEN-01, GEN-02)', type: 'genset', x: 5, y: 6, width: 6, depth: 3.5, source: 'assumption', monitoredModule: 'genset', note: 'Konfigurasi N+1.' },
    ],
  },
  {
    id: 'L2', name: 'Lantai 2', summary: 'Data center hanya di sayap tengah',
    rooms: [
      { id: 'L2-W', name: 'Area non-DC', type: 'office', ...WINGS.west, source: 'assumption' },
      { id: 'L2-H1', name: 'Data hall H1', type: 'datahall', ...WINGS.middle, source: 'site_visit', hall: 'H1' },
      { id: 'L2-E', name: 'Area non-DC', type: 'office', ...WINGS.east, source: 'assumption' },
    ],
  },
  {
    id: 'L3', name: 'Lantai 3', summary: 'Data center di sayap barat dan timur',
    rooms: [
      { id: 'L3-H2', name: 'Data hall H2', type: 'datahall', ...WINGS.west, source: 'site_visit', hall: 'H2' },
      { id: 'L3-MID', name: 'Area non-DC', type: 'office', ...WINGS.middle, source: 'assumption' },
      { id: 'L3-H3', name: 'Data hall H3', type: 'datahall', x: 12, y: 0, width: 4, depth: 7, source: 'site_visit', hall: 'H3', note: 'Nomor hall asumsi.' },
      { id: 'L3-UPS', name: 'Ruang UPS-03 & baterai', type: 'ups', x: 12, y: 7, width: 4, depth: 3, source: 'assumption', monitoredModule: 'battery', note: 'String baterai VRLA yang dipantau EWS.' },
    ],
  },
  {
    id: 'L4', name: 'Lantai 4', summary: 'Working room customer',
    rooms: [
      { id: 'L4-W', name: 'Working room customer', type: 'workroom', ...WINGS.west, source: 'site_visit' },
      { id: 'L4-MID', name: 'Working room customer', type: 'workroom', ...WINGS.middle, source: 'site_visit' },
      { id: 'L4-E', name: 'Working room customer', type: 'workroom', x: 12, y: 0, width: 4, depth: 6, source: 'site_visit' },
      { id: 'L4-PRY', name: 'Musala', type: 'prayer', x: 12, y: 6, width: 4, depth: 4, source: 'site_visit', note: 'Dari lift sisi timur, keluar ke kanan.' },
    ],
  },
  {
    id: 'L5', name: 'Lantai 5', summary: 'Data center dan working room customer',
    rooms: [
      { id: 'L5-H4', name: 'Data hall H4', type: 'datahall', x: 0, y: 0, width: 4, depth: 7, source: 'site_visit', hall: 'H4' },
      { id: 'L5-UPS', name: 'Ruang UPS (Emerson)', type: 'ups', x: 0, y: 7, width: 4, depth: 3, source: 'site_visit', note: 'Lantai 5 barat memakai UPS Emerson.' },
      { id: 'L5-MID', name: 'Working room customer', type: 'workroom', ...WINGS.middle, source: 'site_visit' },
      { id: 'L5-H5', name: 'Data hall H5', type: 'datahall', ...WINGS.east, source: 'assumption', hall: 'H5' },
    ],
  },
  {
    id: 'L6', name: 'Lantai 6', summary: 'Penuh data center',
    rooms: [
      { id: 'L6-H6', name: 'Data hall H6', type: 'datahall', ...WINGS.west, source: 'site_visit', hall: 'H6' },
      { id: 'L6-H7', name: 'Data hall H7', type: 'datahall', ...WINGS.middle, source: 'site_visit', hall: 'H7' },
      { id: 'L6-H8', name: 'Data hall H8', type: 'datahall', ...WINGS.east, source: 'site_visit', hall: 'H8' },
    ],
  },
  {
    id: 'L7', name: 'Lantai 7', summary: 'Working room customer dan outdoor AC (sayap tengah)',
    rooms: [
      { id: 'L7-W', name: 'Tidak disebut', type: 'vacant', ...WINGS.west, source: 'assumption' },
      { id: 'L7-WR', name: 'Working room customer', type: 'workroom', x: 4, y: 0, width: 5, depth: 4, source: 'site_visit' },
      { id: 'L7-AC', name: 'Outdoor AC', type: 'chiller', x: 9, y: 0, width: 3, depth: 4, source: 'site_visit' },
      { id: 'L7-E', name: 'Tidak disebut', type: 'vacant', ...WINGS.east, source: 'assumption' },
    ],
  },
  {
    id: 'L7+', name: 'Level 7+', summary: 'Plant chiller (di tengah)',
    rooms: [
      { id: 'L8-CH', name: 'Plant chiller', type: 'chiller', ...WINGS.middle, source: 'site_visit' },
    ],
  },
];

/** The data hall room of a hall id ("H3") and the floor it is on, or null. */
export function findHallRoom(hall) {
  for (const floor of FLOORS) {
    const room = floor.rooms.find((candidate) => candidate.hall === hall);
    if (room) return { floor, room };
  }
  return null;
}

/** Rack rows run along the long side of a hall: north-south in the wings, west-east in the middle wing. */
export const runsNorthSouth = (room) => room.depth > room.width;

/**
 * Plain-language position of a rack, matching the floor plan drawing (FloorPlan.vue) and the compass on it:
 * row A is the west (or north) row, position 1 is the north (or west) end.
 */
export function describeRackPosition(rack) {
  const found = findHallRoom(rack.hall);
  if (!found) return { floorName: rack.floor, hallName: `Data hall ${rack.hall}`, rowText: `Baris ${rack.rowLabel}`, positionText: `rak ke-${rack.position}` };
  const northSouth = runsNorthSouth(found.room);
  const rowSides = northSouth ? { A: 'barat', B: 'timur' } : { A: 'utara', B: 'selatan' };
  const side = rowSides[rack.rowLabel];
  return {
    floorName: found.floor.name,
    hallName: found.room.name,
    rowText: side ? `Baris ${rack.rowLabel} (sisi ${side})` : `Baris ${rack.rowLabel}`,
    positionText: `rak ke-${rack.position} dari ujung ${northSouth ? 'utara' : 'barat'}`,
  };
}
