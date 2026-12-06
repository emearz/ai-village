// Walkable 3:2 isometric street & sidewalk network (1280x854 world coordinates matching backdrop-isometric.webp).
// Uses diagonal isometric avenue polygons + explicit building exclusion polygons with 8-connected shortest-path routing.
export const WORLD_W = 1280;
export const WORLD_H = 854;

export const homes = {
  edward: [340, 660],   // Cafe Noirram doorstep
  glitch: [400, 420],   // Command Spire doorstep
  gemini: [680, 460],   // Data Forge furnace courtyard
  nova: [920, 680],     // Signal Tower 07 entrance
  chatgpt: [800, 740],  // Code Studio 24/7 green doorway
};

// Walkable isometric street & sidewalk polygons
export const zones = [
  // NW -> SE diagonal avenue (Command Spire -> crossroads -> between Code Studio & Signal Tower)
  [[280, 400], [430, 340], [1160, 780], [880, 845]],
  // SW -> NE diagonal avenue (Cafe Noirram -> crossroads -> Data Forge furnace courtyard)
  [[180, 740], [740, 380], [890, 445], [340, 835]],
  // Data Forge furnace doorstep apron
  [[610, 430], [740, 410], [780, 490], [630, 510]],
  // Code Studio southwest street wrap
  [[340, 780], [500, 680], [650, 845], [470, 845]],
];

// Explicit building footprint exclusion polygons
export const blocks = [
  [[140, 20], [380, 20], [380, 410], [140, 460]],                            // Command Spire
  [[410, 20], [1080, 20], [1080, 355], [760, 435], [410, 305]],              // Data Forge & Datastream
  [[20, 460], [390, 460], [410, 590], [160, 725], [20, 680]],                // Cafe Noirram
  [[515, 650], [650, 580], [775, 650], [735, 755], [630, 810], [505, 745]],  // Code Studio 24/7
  [[950, 360], [1260, 360], [1260, 800], [1045, 745], [930, 635]],           // Signal Tower 07
];

function inPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function walkable(pt) {
  const [x, y] = pt;
  if (x < 20 || x > WORLD_W - 20 || y < 20 || y > WORLD_H - 14) return false;
  if (blocks.some(poly => inPoly(pt, poly))) return false;
  return zones.some(poly => inPoly(pt, poly));
}

export function route(start, end) {
  const step = 20;
  const key = ([x, y]) => `${x},${y}`;
  const snap = p => p.map(v => Math.round(v / step) * step);
  const nodes = [];
  for (let y = 20; y <= WORLD_H - 14; y += step) {
    for (let x = 20; x <= WORLD_W - 20; x += step) {
      if (walkable([x, y])) nodes.push([x, y]);
    }
  }
  const nearest = pt =>
    nodes.reduce((a, b) => (Math.hypot(b[0] - pt[0], b[1] - pt[1]) < Math.hypot(a[0] - pt[0], a[1] - pt[1]) ? b : a));

  let goal = snap(end);
  if (!walkable(goal)) goal = nearest(end);
  let origin = snap(start);
  if (!walkable(origin)) origin = nearest(start);

  // 8-direction Dijkstra so routes follow diagonal isometric streets cleanly
  const dirs = [
    [step, 0, 1], [-step, 0, 1], [0, step, 1], [0, -step, 1],
    [step, step, 1.414], [step, -step, 1.414], [-step, step, 1.414], [-step, -step, 1.414],
  ];
  const dist = new Map([[key(origin), 0]]);
  const prev = new Map([[key(origin), null]]);
  const open = [[0, origin]];
  let found = false;

  while (open.length) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bestIdx][0]) bestIdx = i;
    const [d, p] = open.splice(bestIdx, 1)[0];
    const pk = key(p);
    if (d > (dist.get(pk) ?? Infinity)) continue;
    if (pk === key(goal)) { found = true; break; }

    for (const [dx, dy, w] of dirs) {
      const n = [p[0] + dx, p[1] + dy];
      if (!walkable(n)) continue;
      // Prevent diagonal corner-cutting across building edges
      if (dx && dy && (!walkable([p[0] + dx, p[1]]) || !walkable([p[0], p[1] + dy]))) continue;
      const nk = key(n);
      const nd = d + w;
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        prev.set(nk, p);
        open.push([nd, n]);
      }
    }
  }

  if (!found) return [];
  const path = [];
  for (let p = goal; p; p = prev.get(key(p))) path.push(p);
  return path.reverse();
}
