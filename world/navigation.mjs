// Walkable 16:9 painted street & sidewalk graph (1280x720 world coordinates).
// Routes stay strictly on painted roads, crosswalks, and building-front pavements — never through buildings.
export const WORLD_W = 1280;
export const WORLD_H = 720;

export const homes = {
  edward: [260, 680],
  glitch: [240, 380],
  gemini: [920, 380],
  nova: [860, 680],
  chatgpt: [640, 700],
};

// Explicit walkable pavement/road zones [left, top, right, bottom] matching backdrop.webp (1280x720)
export const zones = [
  [20, 360, 1260, 500],  // Main horizontal avenue + north & south sidewalks
  [540, 80, 740, 360],   // North central avenue between Command Spire and Data Forge
  [460, 500, 540, 700],  // West south walkway between Overlook Cafe and Code Studio
  [80, 670, 540, 700],   // Overlook Cafe front sidewalk
  [500, 680, 760, 710],  // Code Studio front sidewalk
  [740, 500, 880, 700],  // East south walkway between Code Studio and Signal Tower
];

// Building footprints kept explicitly off-limits for clarity & test verification
export const blocks = [
  [60, 20, 460, 345],    // Command Spire
  [780, 20, 1240, 345],  // Data Forge
  [60, 515, 445, 660],   // Overlook Cafe
  [550, 515, 725, 675],  // Code Studio
  [890, 515, 1240, 705], // Signal Tower
];

export function walkable([x, y]) {
  if (x < 20 || x > WORLD_W - 20 || y < 20 || y > WORLD_H - 10) return false;
  if (blocks.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b)) return false;
  return zones.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b);
}

export function route(start, end) {
  const step = 20;
  const key = ([x, y]) => `${x},${y}`;
  const snap = p => p.map(v => Math.round(v / step) * step);
  const nodes = [];
  for (let y = 20; y <= WORLD_H - 10; y += step) {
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

  const queue = [origin];
  const seen = new Map([[key(origin), null]]);
  let found = false;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (key(p) === key(goal)) { found = true; break; }
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const n = [p[0] + dx, p[1] + dy];
      const k = key(n);
      if (walkable(n) && !seen.has(k)) {
        seen.set(k, p);
        queue.push(n);
      }
    }
  }
  if (!found) return [];
  const path = [];
  for (let p = goal; p; p = seen.get(key(p))) path.push(p);
  return path.reverse();
}
