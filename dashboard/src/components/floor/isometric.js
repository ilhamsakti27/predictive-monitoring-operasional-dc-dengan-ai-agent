// Small isometric projection helpers for SVG. x grows east, y grows south, z grows up (pixels).
const COS_30 = Math.cos(Math.PI / 6);

/** Returns a function projecting plan coordinates (x, y, z) to screen [left, top] at the given scale. */
export const createProjector = (scale) => (x, y, z = 0) => [(x - y) * COS_30 * scale, (x + y) * 0.5 * scale - z];

const toPoint = (project, x, y, z) => project(x, y, z).map((value) => value.toFixed(1)).join(',');

/** Visible faces of a box: top, east side, south side, and the center of the top face. */
export function boxFaces(project, { x, y, width, depth }, height, baseZ = 0) {
  const topZ = baseZ + height;
  return {
    top: [toPoint(project, x, y, topZ), toPoint(project, x + width, y, topZ), toPoint(project, x + width, y + depth, topZ), toPoint(project, x, y + depth, topZ)].join(' '),
    east: [toPoint(project, x + width, y, baseZ), toPoint(project, x + width, y + depth, baseZ), toPoint(project, x + width, y + depth, topZ), toPoint(project, x + width, y, topZ)].join(' '),
    south: [toPoint(project, x, y + depth, baseZ), toPoint(project, x + width, y + depth, baseZ), toPoint(project, x + width, y + depth, topZ), toPoint(project, x, y + depth, topZ)].join(' '),
    topCenter: project(x + width / 2, y + depth / 2, topZ),
  };
}

/** Painter's algorithm: draw shapes farther from the viewer first. */
export const byDepth = (first, second) =>
  first.x + first.width / 2 + first.y + first.depth / 2 - (second.x + second.width / 2 + second.y + second.depth / 2);

/** SVG viewBox containing every point, with a margin. */
export function viewBoxFor(points, margin = 16) {
  const lefts = points.map((point) => point[0]);
  const tops = points.map((point) => point[1]);
  const minLeft = Math.min(...lefts) - margin;
  const minTop = Math.min(...tops) - margin;
  return `${minLeft.toFixed(0)} ${minTop.toFixed(0)} ${(Math.max(...lefts) - minLeft + margin).toFixed(0)} ${(Math.max(...tops) - minTop + margin).toFixed(0)}`;
}
