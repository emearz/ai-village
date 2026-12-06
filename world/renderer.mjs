// World V0.5 Pixel-Art Renderer
// Offscreen palette-mapped 380x280 logical pixel buffer (2x crisp upscale to 760x560).
// Static ground, wet neon reflections, buildings, and props render ONCE offscreen.
// Zero per-frame canvas gradient allocations. Strictly preserves gateway-driven honesty.

export const PW = 380;
export const PH = 280;

const PAL = {
  ink: '#080b16',
  sky0: '#0a0f20',
  sky1: '#101830',
  asphalt0: '#0d1324',
  asphalt1: '#131b30',
  asphalt2: '#1a243d',
  pave0: '#182136',
  pave1: '#1e2a42',
  pave2: '#273552',
  curbHi: '#3d5270',
  curbLo: '#111829',
  stripe: '#7e93ad',
  stripeLo: '#4c5f78',
  // Building materials
  brick0: '#3c2222',
  brick1: '#59332b',
  brick2: '#7a4737',
  brickHi: '#9b5e46',
  rust0: '#331f22',
  rust1: '#563128',
  rust2: '#7d4632',
  steel0: '#162133',
  steel1: '#23354d',
  steel2: '#354f6e',
  steelHi: '#537396',
  moss0: '#183830',
  moss1: '#265c45',
  moss2: '#3d8a5e',
  wood0: '#3b2419',
  wood1: '#5e3a24',
  wood2: '#875534',
  // Neon & light accents
  cyan0: '#186e7a',
  cyan1: '#35c7d4',
  cyan2: '#6bfaf0',
  cyanHi: '#d4fffc',
  blue0: '#1d4480',
  blue1: '#4982db',
  blue2: '#7fb2ff',
  pink0: '#781d58',
  pink1: '#d93b98',
  pink2: '#ff70c8',
  pinkHi: '#ffd1ee',
  gold0: '#8a5219',
  gold1: '#d98f29',
  gold2: '#ffd166',
  goldHi: '#fff3c4',
  fire0: '#b83c18',
  fire1: '#f07822',
  fire2: '#ffc847',
  green0: '#145938',
  green1: '#2bbd6e',
  green2: '#6df5a6',
  greenHi: '#d4ffea',
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  return [c, x];
}

// Deterministic pseudo-random helper for pixel dithering & weathering
function hash(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function px(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function box(c, x, y, w, h, fill, outline = PAL.ink) {
  px(c, x, y, w, h, outline);
  if (w > 2 && h > 2) px(c, x + 1, y + 1, w - 2, h - 2, fill);
}

// Draw weathered brick or metal panel texture inside a rectangle
function brickWall(c, x, y, w, h, dark, mid, hi, outline = PAL.ink) {
  box(c, x, y, w, h, mid, outline);
  for (let row = 0; row < h - 2; row += 3) {
    const ry = y + 1 + row;
    if (row > 0) px(c, x + 1, ry, w - 2, 1, dark);
    const offset = (row % 6 === 0) ? 0 : 3;
    for (let col = offset; col < w - 3; col += 6) {
      const r = hash(x + col, ry);
      if (r < 0.35) px(c, x + 1 + col, ry + 1, Math.min(5, w - 2 - col), Math.min(2, h - 2 - row), hi);
      else if (r > 0.78) px(c, x + 1 + col, ry + 1, Math.min(5, w - 2 - col), Math.min(2, h - 2 - row), dark);
      px(c, x + 1 + col, ry + 1, 1, Math.min(2, h - 2 - row), dark);
    }
  }
}

// Organic wet-asphalt neon reflection puddle (broken horizontal shimmer bands)
function puddle(c, cx, cy, rx, ry, colLo, colMid, colHi) {
  for (let dy = -ry; dy <= ry; dy++) {
    const rowWave = Math.sin((cy + dy) * 0.7) * 0.16;
    for (let dx = -rx; dx <= rx; dx++) {
      const nx = dx / rx, ny = dy / ry;
      const dist = nx * nx + ny * ny + rowWave * nx;
      const n = hash(cx + dx, cy + dy);
      if (dist + n * 0.32 > 0.98) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || x >= PW || y < 0 || y >= PH) continue;
      // Dark wet mirror base + broken horizontal neon shimmer
      if (dist < 0.75 && ((dy & 1) === 1)) px(c, x, y, 1, 1, '#091020');
      if ((dy % 2 === 0) && dist < 0.28 && n > 0.35) px(c, x, y, 1, 1, colHi);
      else if ((dy % 2 === 0) && dist < 0.62 && n > 0.42) px(c, x, y, 1, 1, colMid);
      else if (dist < 0.88 && n > 0.55) px(c, x, y, 1, 1, colLo);
    }
  }
}

// Catenary power cable between two pixel points
function cable(c, x0, y0, x1, y1, sag = 7, color = PAL.ink) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag);
    px(c, x, y, 1, 1, color);
  }
}

// Draw mini pixel text (3x5 bitmap font) for crisp signs like FORGE, OVERLOOK, CODE STUDIO
const FONT3X5 = {
  A: ['010', '101', '111', '101', '101'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  I: ['111', '010', '010', '010', '111'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  N: ['110', '101', '101', '101', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['101', '101', '111', '111', '101'],
  '/': ['001', '001', '010', '100', '100'],
  ' ': ['000', '000', '000', '000', '000'],
};

function pxText(c, str, cx, y, color) {
  const s = str.toUpperCase();
  const totalW = s.length * 4 - 1;
  let x = Math.round(cx - totalW / 2);
  for (const ch of s) {
    const g = FONT3X5[ch] || FONT3X5[' '];
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < 3; col++) {
        if (g[r][col] === '1') px(c, x + col, y + r, 1, 1, color);
      }
    }
    x += 4;
  }
}

// ============================================================================
// STATIC GROUND, STREETS, WET REFLECTIONS & PROPS
// ============================================================================
function drawGroundAndStreets(c) {
  // Base textured stone-tile sidewalk across entire district
  px(c, 0, 0, PW, PH, PAL.pave0);
  for (let ty = 0; ty < PH; ty += 8) {
    for (let tx = 0; tx < PW; tx += 8) {
      const r = hash(tx, ty);
      const tone = ((tx + ty) % 16 === 0) ? PAL.pave1 : PAL.pave0;
      px(c, tx, ty, 7, 7, tone);
      if (r < 0.25) px(c, tx + 1, ty + 1, 5, 1, PAL.pave2);
      if (r > 0.85) px(c, tx + 2, ty + 5, 3, 1, PAL.curbLo);
    }
  }

  // Horizontal & vertical asphalt avenues
  px(c, 0, 106, PW, 33, PAL.asphalt0);
  px(c, 164, 0, 52, PH, PAL.asphalt0);

  // Subtle asphalt grain
  for (let y = 0; y < PH; y += 2) {
    for (let x = 0; x < PW; x += 2) {
      const onRoad = (y >= 107 && y <= 138) || (x >= 165 && x <= 215);
      if (!onRoad) continue;
      const r = hash(x, y);
      if (r < 0.14) px(c, x, y, 2, 1, PAL.asphalt1);
      else if (r > 0.93) px(c, x, y, 1, 1, PAL.asphalt2);
    }
  }

  // Wet neon puddles reflecting the 5 buildings & streetlamps
  puddle(c, 92, 114, 42, 10, PAL.cyan0, PAL.cyan1, PAL.cyan2);     // Command Spire cyan
  puddle(c, 274, 113, 34, 7, PAL.fire0, PAL.gold1, PAL.gold2);     // Data Forge furnace amber
  puddle(c, 98, 132, 38, 9, PAL.gold0, PAL.gold1, PAL.gold2);      // Overlook Cafe warm gold
  puddle(c, 256, 131, 28, 7, PAL.pink0, PAL.pink1, PAL.pink2);     // Signal Tower hot pink
  puddle(c, 190, 212, 24, 14, PAL.green0, PAL.green1, PAL.green2); // Code Studio neon green
  puddle(c, 190, 122, 22, 12, PAL.cyan0, PAL.pink0, PAL.cyan1);    // Central intersection mix
  puddle(c, 190, 62, 18, 14, PAL.cyan0, PAL.blue0, PAL.cyan1);     // North avenue wet sheen

  // Beveled stone curbs bordering the roads
  const drawHCurb = y => {
    px(c, 0, y, 165, 1, PAL.ink);
    px(c, 0, y + 1, 165, 1, PAL.curbHi);
    px(c, 0, y + 2, 165, 1, PAL.curbLo);
    px(c, 215, y, PW - 215, 1, PAL.ink);
    px(c, 215, y + 1, PW - 215, 1, PAL.curbHi);
    px(c, 215, y + 2, PW - 215, 1, PAL.curbLo);
  };
  drawHCurb(104);
  drawHCurb(139);

  const drawVCurb = x => {
    px(c, x, 0, 1, 105, PAL.ink);
    px(c, x + 1, 0, 1, 105, PAL.curbHi);
    px(c, x, 140, 1, PH - 140, PAL.ink);
    px(c, x + 1, 140, 1, PH - 140, PAL.curbHi);
  };
  drawVCurb(163);
  drawVCurb(215);

  // Dashed amber road centerlines
  for (let x = 6; x < PW; x += 20) {
    if (x > 148 && x < 224) continue;
    px(c, x, 122, 10, 1, PAL.gold1);
  }
  for (let y = 6; y < PH; y += 18) {
    if (y > 92 && y < 146) continue;
    if (y > 200) continue; // Keep clear near Code Studio plaza
    px(c, 189, y, 2, 8, PAL.gold1);
  }

  // 4-way weathered pixel zebra crosswalks
  for (let i = 0; i < 6; i++) {
    // West & East crosswalks
    const cy = 109 + i * 5;
    px(c, 148, cy, 12, 3, PAL.stripe);
    px(c, 148, cy + 2, 12, 1, PAL.stripeLo);
    px(c, 220, cy, 12, 3, PAL.stripe);
    px(c, 220, cy + 2, 12, 1, PAL.stripeLo);
  }
  for (let i = 0; i < 6; i++) {
    // North & South crosswalks
    const cx = 169 + i * 7;
    px(c, cx, 92, 4, 10, PAL.stripe);
    px(c, cx + 3, 92, 1, 10, PAL.stripeLo);
    px(c, cx, 144, 4, 10, PAL.stripe);
    px(c, cx + 3, 144, 1, 10, PAL.stripeLo);
  }

  // Sidewalk steam grates (smoke animates from these coords)
  for (const [gx, gy] of [[154, 144], [224, 98]]) {
    box(c, gx, gy, 8, 6, PAL.steel0);
    px(c, gx + 2, gy + 1, 1, 4, PAL.ink);
    px(c, gx + 4, gy + 1, 1, 4, PAL.ink);
    px(c, gx + 6, gy + 1, 1, 4, PAL.ink);
  }
}

// ============================================================================
// THE 5 CONCEPT-ART PIXEL BUILDINGS
// ============================================================================

// 1. COMMAND SPIRE (Glitch — top-left, block px [41..139, 18..75])
function drawCommandSpire(c) {
  // Ground shadow
  px(c, 42, 74, 98, 5, '#050812');

  // Lower obsidian base wing
  brickWall(c, 42, 34, 96, 42, PAL.steel0, PAL.steel1, PAL.steel2);
  // Stepped mid-tower
  brickWall(c, 58, 16, 64, 58, PAL.steel0, PAL.steel1, PAL.steelHi);
  // Upper central spire core
  brickWall(c, 74, 6, 32, 24, PAL.steel0, PAL.steel2, PAL.steelHi);

  // Cyan vertical energy conduits along stepped edges
  px(c, 44, 36, 2, 38, PAL.cyan1);
  px(c, 134, 36, 2, 38, PAL.cyan1);
  px(c, 60, 18, 2, 54, PAL.cyan2);
  px(c, 118, 18, 2, 54, PAL.cyan2);

  // Antenna spire + twin glowing cyan antenna rings (from concept art!)
  px(c, 89, 1, 2, 7, PAL.steelHi);
  // Upper cyan ring
  px(c, 84, 3, 12, 1, PAL.cyan2);
  px(c, 83, 4, 1, 1, PAL.cyan1);
  px(c, 96, 4, 1, 1, PAL.cyan1);
  px(c, 84, 5, 12, 1, PAL.cyan2);
  // Lower wider cyan ring
  px(c, 81, 7, 18, 1, PAL.cyan2);
  px(c, 80, 8, 1, 1, PAL.cyan1);
  px(c, 99, 8, 1, 1, PAL.cyan1);
  px(c, 81, 9, 18, 1, PAL.cyan2);
  // Beacon tip
  px(c, 89, 0, 2, 2, PAL.cyanHi);

  // Glowing cyan slit windows across tower tiers
  for (let wy = 14; wy <= 50; wy += 6) {
    const startX = wy < 20 ? 78 : wy < 36 ? 64 : 49;
    const endX = wy < 20 ? 100 : wy < 36 ? 114 : 129;
    for (let wx = startX; wx <= endX; wx += 7) {
      const lit = hash(wx, wy) > 0.28;
      box(c, wx, wy, 5, 4, lit ? (hash(wx + 1, wy) > 0.7 ? PAL.cyanHi : PAL.cyan2) : PAL.sky0);
    }
  }

  // Marquee sign: COMMAND SPIRE
  box(c, 52, 53, 76, 9, PAL.sky0, PAL.cyan1);
  pxText(c, 'COMMAND SPIRE', 90, 55, PAL.cyan2);

  // Armored neon entrance arch
  box(c, 74, 63, 32, 13, PAL.sky0, PAL.ink);
  px(c, 75, 64, 30, 1, PAL.cyan2);
  box(c, 83, 66, 14, 10, PAL.cyan0, PAL.ink);
  px(c, 86, 67, 8, 8, PAL.cyan1);
  px(c, 89, 67, 2, 8, PAL.cyanHi);
}

// 2. DATA FORGE (Gemini — top-right, block px [241..339, 18..75])
function drawDataForge(c) {
  // Ground shadow
  px(c, 240, 74, 100, 5, '#050812');

  // Heavy rusted industrial main hall
  brickWall(c, 242, 22, 96, 54, PAL.rust0, PAL.rust1, PAL.rust2);
  // Left furnace annex
  brickWall(c, 244, 34, 36, 42, PAL.steel0, PAL.steel1, PAL.steel2);

  // Twin smokestacks on the roof
  box(c, 252, 8, 10, 18, PAL.steel1);
  px(c, 253, 9, 2, 16, PAL.steelHi);
  box(c, 250, 7, 14, 3, PAL.steel2);
  box(c, 294, 10, 10, 14, PAL.steel1);
  px(c, 295, 11, 2, 12, PAL.steelHi);
  box(c, 292, 9, 14, 3, PAL.steel2);

  // Thick overhead industrial exhaust pipes across roof & facade
  box(c, 256, 17, 68, 5, PAL.steel2);
  px(c, 257, 18, 66, 1, PAL.steelHi);
  box(c, 320, 17, 6, 26, PAL.steel2);
  px(c, 321, 18, 1, 24, PAL.steelHi);
  box(c, 266, 26, 48, 4, PAL.rust2);
  px(c, 267, 27, 46, 1, PAL.gold1);

  // Glowing blue data conduits along right flank
  px(c, 333, 24, 2, 48, PAL.blue1);
  px(c, 335, 24, 1, 48, PAL.blue2);
  for (let wy = 32; wy <= 48; wy += 8) {
    box(c, 308, wy, 18, 5, PAL.blue0, PAL.ink);
    px(c, 310, wy + 1, 14, 2, PAL.blue2);
  }

  // Glowing molten furnace hearth arch at base (matching concept art!)
  box(c, 264, 52, 34, 24, PAL.ink, PAL.ink);
  px(c, 266, 54, 30, 20, PAL.fire0);
  px(c, 268, 57, 26, 17, PAL.fire1);
  px(c, 271, 61, 20, 13, PAL.fire2);
  px(c, 275, 65, 12, 9, PAL.goldHi);
  // Furnace iron grate bars
  px(c, 273, 54, 2, 20, PAL.rust0);
  px(c, 281, 54, 2, 20, PAL.rust0);
  px(c, 289, 54, 2, 20, PAL.rust0);

  // Warm furnace light spilling onto doorstep
  puddle(c, 281, 77, 18, 4, PAL.fire0, PAL.gold1, PAL.gold2);

  // Sign: FORGE // DATA
  box(c, 288, 36, 46, 9, PAL.sky0, PAL.gold1);
  pxText(c, 'FORGE DATA', 311, 38, PAL.gold2);

  // Stacked wooden crates beside the foundry entrance
  box(c, 244, 66, 9, 9, PAL.wood1);
  px(c, 245, 67, 7, 1, PAL.wood2);
  px(c, 248, 67, 1, 7, PAL.wood0);
  box(c, 253, 68, 8, 7, PAL.wood1);
  px(c, 254, 69, 6, 1, PAL.wood2);
  box(c, 316, 66, 10, 9, PAL.wood1);
  px(c, 317, 67, 8, 1, PAL.wood2);
  box(c, 326, 68, 8, 7, PAL.wood2);
}

// 3. OVERLOOK CAFE (The Chief / Edward — bottom-left, block px [41..139, 141..195])
function drawOverlookCafe(c) {
  // Ground shadow
  px(c, 42, 194, 98, 5, '#050812');

  // Two-story warm weathered brick cafe
  brickWall(c, 44, 140, 92, 55, PAL.brick0, PAL.brick1, PAL.brick2);

  // Roof parapet, AC unit, & smoking brick chimney
  box(c, 42, 137, 96, 5, PAL.brick2);
  px(c, 43, 138, 94, 1, PAL.brickHi);
  box(c, 52, 129, 11, 10, PAL.brick1); // chimney
  px(c, 51, 128, 13, 2, PAL.steel2);
  box(c, 112, 131, 16, 8, PAL.steel1); // rooftop HVAC
  px(c, 114, 133, 5, 4, PAL.steel0);
  px(c, 121, 133, 5, 4, PAL.steel2);

  // Upper floor warm glowing cafe windows
  for (const wx of [54, 72, 102, 118]) {
    box(c, wx, 146, 12, 11, PAL.gold2, PAL.ink);
    px(c, wx + 1, 147, 10, 4, PAL.goldHi);
    px(c, wx + 6, 147, 1, 9, PAL.brick0); // window mullion
    px(c, wx + 1, 151, 10, 1, PAL.brick0);
    px(c, wx - 1, 157, 14, 2, PAL.brickHi); // sill
  }

  // Sign: OVERLOOK CAFE
  box(c, 60, 159, 64, 9, PAL.goldHi, PAL.brick0);
  pxText(c, 'OVERLOOK CAFE', 92, 161, PAL.brick0);

  // Yellow & brown striped cafe awning!
  px(c, 50, 169, 82, 1, PAL.ink);
  for (let ax = 50; ax < 132; ax += 4) {
    const isGold = ((ax - 50) / 4) % 2 === 0;
    px(c, ax, 170, 4, 8, isGold ? PAL.gold2 : PAL.brick2);
    px(c, ax, 177, 4, 2, isGold ? PAL.gold1 : PAL.brick1);
  }
  px(c, 50, 179, 82, 1, PAL.ink);

  // Warm string fairy lights draped under awning eaves
  for (let lx = 52; lx < 130; lx += 6) {
    px(c, lx, 180, 2, 2, (lx % 12 === 0) ? PAL.goldHi : PAL.gold2);
  }

  // Glowing ground-floor storefront & cafe doorway
  box(c, 54, 181, 34, 14, PAL.gold1, PAL.ink);
  px(c, 55, 182, 32, 6, PAL.goldHi);
  box(c, 92, 181, 16, 14, PAL.wood1, PAL.ink); // cafe door
  px(c, 95, 183, 10, 6, PAL.gold2);
  box(c, 112, 181, 18, 14, PAL.gold1, PAL.ink);
  px(c, 113, 182, 16, 5, PAL.goldHi);

  // Planter box with lush green foliage outside cafe
  box(c, 54, 191, 22, 6, PAL.wood1);
  px(c, 56, 189, 18, 4, PAL.moss1);
  px(c, 58, 188, 6, 3, PAL.moss2);
  px(c, 67, 188, 5, 3, PAL.moss2);

  // Outdoor cafe table & stools
  box(c, 114, 192, 10, 5, PAL.wood2);
  px(c, 118, 194, 2, 4, PAL.wood0);

  // Blue COLA // RAM vending machine at the left corner (iconic concept prop!)
  box(c, 34, 176, 11, 19, PAL.blue1, PAL.ink);
  px(c, 35, 177, 9, 1, PAL.blue2);
  px(c, 36, 179, 7, 8, PAL.cyanHi);
  px(c, 37, 181, 5, 2, PAL.pink1);
  px(c, 37, 184, 5, 2, PAL.blue1);
  px(c, 36, 189, 7, 4, PAL.sky0);
}

// 4. SIGNAL TOWER (Nova — bottom-right, block px [241..339, 141..195])
function drawSignalTower(c) {
  // Ground shadow
  px(c, 244, 194, 92, 5, '#050812');

  // Industrial brick & steel relay bunker at base
  brickWall(c, 246, 166, 88, 29, PAL.steel0, PAL.steel1, PAL.steel2);
  // Side glowing pink relay sign
  box(c, 250, 172, 18, 12, PAL.sky0, PAL.pink1);
  pxText(c, 'NOVA', 259, 175, PAL.pink2);

  // Central steel lattice tower rising cleanly from the bunker
  px(c, 278, 130, 24, 38, PAL.ink);
  px(c, 280, 130, 2, 38, PAL.steel2);
  px(c, 298, 130, 2, 38, PAL.steel2);
  // Diagonal cross-braces
  for (let ly = 133; ly < 165; ly += 8) {
    px(c, 280, ly, 20, 1, PAL.steel1);
    for (let s = 0; s < 8; s++) {
      px(c, 282 + s * 2, ly + s, 2, 1, PAL.steel2);
      px(c, 296 - s * 2, ly + s, 2, 1, PAL.steel2);
    }
  }

  // Hot-pink neon spiral wrapping the tower (from concept image!)
  for (let i = 0; i < 34; i++) {
    const sy = 132 + i;
    const wave = Math.sin(i * 0.48);
    const sx = Math.round(290 + wave * 13);
    px(c, sx - 1, sy, 3, 2, PAL.pink1);
    if (wave > -0.2) px(c, sx, sy, 2, 1, PAL.pinkHi);
  }

  // Observation deck + pink satellite dish at top
  box(c, 271, 123, 38, 9, PAL.steel1);
  px(c, 273, 125, 34, 3, PAL.sky0);
  px(c, 275, 126, 6, 2, PAL.pink2);
  px(c, 285, 126, 8, 2, PAL.cyan2);
  px(c, 297, 126, 8, 2, PAL.pink2);
  // Railing
  px(c, 269, 120, 42, 3, PAL.steel2);
  px(c, 270, 121, 40, 1, PAL.pink2);
  // Pink-lit satellite dish
  box(c, 283, 110, 14, 9, PAL.pink1, PAL.ink);
  px(c, 285, 111, 10, 6, PAL.pink2);
  px(c, 287, 112, 6, 3, PAL.pinkHi);
  px(c, 289, 119, 2, 4, PAL.steelHi);

  // Bunker doorway & sign
  box(c, 276, 174, 28, 8, PAL.sky0, PAL.pink1);
  pxText(c, 'SIGNAL', 290, 176, PAL.pink2);
  box(c, 284, 183, 12, 12, PAL.sky0, PAL.ink);
  px(c, 286, 185, 8, 9, PAL.pink0);
}

// 5. CODE STUDIO (ChatGPT — bottom-center, block px [170..210, 220..244])
function drawCodeStudio(c) {
  // Ground shadow
  px(c, 168, 243, 44, 4, '#050812');

  // Weathered green-slate brick boutique studio
  brickWall(c, 170, 212, 40, 32, PAL.moss0, '#1c3b38', '#29574e');

  // Mossy pitched roof ledge
  box(c, 168, 208, 44, 6, '#1f423d');
  px(c, 170, 209, 12, 2, PAL.moss2);
  px(c, 188, 210, 16, 2, PAL.moss1);
  px(c, 170, 213, 40, 1, PAL.green1);

  // Glowing green CODE STUDIO sign
  box(c, 171, 215, 38, 8, PAL.sky0, PAL.green1);
  pxText(c, 'CODE', 190, 217, PAL.green2);

  // Terminal code window + shuttered doorway
  box(c, 173, 225, 16, 14, PAL.sky0, PAL.ink);
  px(c, 174, 226, 14, 12, PAL.green0);
  // Tiny green code lines on screen
  px(c, 176, 228, 8, 1, PAL.green2);
  px(c, 176, 230, 10, 1, PAL.greenHi);
  px(c, 176, 232, 6, 1, PAL.green2);
  px(c, 176, 234, 9, 1, PAL.green1);

  // Doorway
  box(c, 192, 226, 14, 18, PAL.steel0, PAL.ink);
  px(c, 194, 228, 10, 6, PAL.green0);
  px(c, 196, 229, 6, 4, PAL.green1);

  // Hanging green pixel circuit sign on left wall
  box(c, 163, 220, 7, 8, PAL.sky0, PAL.green2);
  px(c, 165, 222, 3, 4, PAL.greenHi);

  // Planter box in front
  box(c, 172, 239, 15, 5, PAL.wood1);
  px(c, 174, 238, 11, 2, PAL.moss2);
}

// Street props: vintage lamps, central street kiosk, crates, planters, cables
function drawStreetProps(c) {
  // Vintage cyberpunk streetlamps with warm glowing lanterns
  for (const [lx, ly] of [[24, 98], [154, 98], [226, 98], [356, 98], [24, 228], [154, 228], [226, 228], [356, 228]]) {
    px(c, lx, ly - 15, 2, 16, PAL.steel2);
    px(c, lx - 1, ly, 4, 2, PAL.steel1);
    px(c, lx - 3, ly - 16, 8, 2, PAL.ink);
    px(c, lx - 2, ly - 15, 6, 3, PAL.gold2);
    px(c, lx - 1, ly - 14, 4, 2, PAL.goldHi);
    puddle(c, lx + 1, ly + 3, 7, 2, PAL.gold0, PAL.gold1, PAL.gold2);
  }

  // Central plaza street terminal / kiosk (from concept art!)
  const kx = 224, ky = 148;
  box(c, kx, ky, 14, 16, PAL.steel1);
  px(c, kx + 2, ky + 2, 10, 6, PAL.cyan1);
  px(c, kx + 3, ky + 3, 8, 4, PAL.cyanHi);
  px(c, kx + 3, ky + 10, 8, 3, PAL.steel0);
  px(c, kx + 4, ky + 11, 6, 1, PAL.cyan2);
  puddle(c, kx + 7, ky + 18, 10, 3, PAL.cyan0, PAL.cyan1, PAL.cyan2);

  // Corner cyber-planters & wooden crates
  for (const [bx, by] of [[18, 156], [344, 156], [18, 52]]) {
    box(c, bx, by, 16, 7, PAL.steel1);
    px(c, bx + 2, by - 3, 12, 4, PAL.moss1);
    px(c, bx + 4, by - 4, 5, 3, PAL.moss2);
  }
  box(c, 338, 184, 10, 9, PAL.wood1);
  px(c, 339, 185, 8, 1, PAL.wood2);
  box(c, 347, 187, 8, 6, PAL.wood2);

  // Overhead draped power cables tying the district together
  cable(c, 138, 38, 242, 30, 10, '#0a1020');
  cable(c, 138, 44, 242, 36, 12, '#0c1528');
  cable(c, 136, 144, 272, 118, 11, '#0a1020');
  cable(c, 298, 116, 356, 90, 8, '#0a1020');
  cable(c, 24, 84, 52, 134, 9, '#0a1020');
}

// ============================================================================
// PRE-RENDERED 4-DIRECTION PIXEL-ART VILLAGER SPRITE SHEETS
// ============================================================================
const SPRITE_STYLES = {
  edward:  { hair: '#e88b28', skin: '#f0c097', coat: '#e6b43c', trim: '#fff0a6', pants: '#273854', visor: '#ffd166', hat: true },
  glitch:  { hair: '#1a2438', skin: '#d9e3eb', coat: '#1e324a', trim: '#6bfaf0', pants: '#131d2e', visor: '#6bfaf0', hat: false },
  gemini:  { hair: '#253c63', skin: '#dce6f0', coat: '#2b5bb8', trim: '#8cc0ff', pants: '#192640', visor: '#7fb2ff', hat: false },
  nova:    { hair: '#ff5eb8', skin: '#d9957d', coat: '#381e3d', trim: '#ff70c8', pants: '#20182b', visor: '#6bfaf0', hat: false },
  chatgpt: { hair: '#1d3832', skin: '#d7e6df', coat: '#1f4f42', trim: '#6df5a6', pants: '#142624', visor: '#6df5a6', hat: false },
};

// Draw a crisp 16x22 logical pixel sprite for (id, dir, stepFrame 0..2)
function renderSpriteFrame(id, dir, step) {
  const [cv, c] = makeCanvas(16, 22);
  const s = SPRITE_STYLES[id] || SPRITE_STYLES.glitch;
  const legL = step === 1 ? -1 : step === 2 ? 1 : 0;
  const legR = -legL;

  // Outline silhouette helper
  // Head (y=2..9)
  box(c, 4, 2, 8, 8, s.skin);
  // Hair / Beanie
  if (s.hat) {
    px(c, 4, 1, 8, 4, s.hair);
    px(c, 5, 2, 6, 1, s.trim);
  } else {
    px(c, 4, 2, 8, 3, s.hair);
    if (dir === 'up') px(c, 4, 3, 8, 5, s.hair);
    if (dir === 'left') px(c, 7, 3, 4, 4, s.hair);
    if (dir === 'right') px(c, 5, 3, 4, 4, s.hair);
  }

  // Eyes / cyber-visor based on 4-direction facing
  if (dir === 'down') {
    px(c, 5, 6, 6, 2, s.visor);
    px(c, 6, 6, 4, 1, '#ffffffcc');
  } else if (dir === 'left') {
    px(c, 4, 6, 4, 2, s.visor);
  } else if (dir === 'right') {
    px(c, 8, 6, 4, 2, s.visor);
  }

  // Torso / Jacket (y=9..16)
  box(c, 3, 9, 10, 8, s.coat);
  if (dir === 'down') {
    px(c, 4, 10, 2, 6, s.trim);
    px(c, 10, 10, 2, 6, s.trim);
    px(c, 7, 11, 2, 3, s.visor);
  } else if (dir === 'up') {
    px(c, 5, 11, 6, 3, s.trim); // backpack / back stripe
  } else if (dir === 'left') {
    px(c, 4, 10, 2, 6, s.trim);
  } else {
    px(c, 10, 10, 2, 6, s.trim);
  }

  // Legs & boots (y=16..21)
  box(c, 4, 16 + legL, 4, 5, s.pants);
  box(c, 8, 16 + legR, 4, 5, s.pants);
  px(c, 5, 19 + legL, 2, 1, s.trim);
  px(c, 9, 19 + legR, 2, 1, s.trim);

  return cv;
}

export function createPixelWorld() {
  // 1. Pre-render the entire static scene ONCE offscreen
  const [staticCanvas, sc] = makeCanvas(PW, PH);
  drawGroundAndStreets(sc);
  drawCommandSpire(sc);
  drawDataForge(sc);
  drawOverlookCafe(sc);
  drawSignalTower(sc);
  drawCodeStudio(sc);
  drawStreetProps(sc);

  // 2. Pre-render 4-direction sprite sheets for all 5 villagers
  const sprites = {};
  for (const id of Object.keys(SPRITE_STYLES)) {
    sprites[id] = {};
    for (const dir of ['down', 'up', 'left', 'right']) {
      sprites[id][dir] = [0, 1, 2].map(step => renderSpriteFrame(id, dir, step));
    }
  }

  // 3. Deterministic ambient particles (rain & chimney/grate smoke)
  const rain = Array.from({ length: 48 }, (_, i) => ({
    x: (i * 59) % PW,
    y: (i * 37) % PH,
    len: 4 + (i % 3) * 2,
    spd: 110 + (i % 4) * 24,
  }));

  const smokeSources = [
    [256, 7],   // Data Forge stack 1
    [298, 9],   // Data Forge stack 2
    [57, 128],  // Overlook Cafe chimney
    [158, 146], // West street steam grate
    [228, 100], // East street steam grate
  ];

  function drawStatic(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(staticCanvas, 0, 0, PW, PH, 0, 0, 760, 560);
  }

  function drawAmbient(ctx, now, dt, reducedMotion) {
    ctx.imageSmoothingEnabled = false;
    const t = now / 1000;

    // Animated pixel chimney smoke & steam vents (pure rects, zero gradients)
    if (!reducedMotion) {
      for (let sIdx = 0; sIdx < smokeSources.length; sIdx++) {
        const [sx, sy] = smokeSources[sIdx];
        for (let p = 0; p < 3; p++) {
          const phase = (t * 0.45 + p / 3 + sIdx * 0.17) % 1;
          const pxX = Math.round((sx + Math.sin(phase * 5 + sIdx) * 3 + phase * 4) * 2);
          const pxY = Math.round((sy - phase * 18) * 2);
          const sz = Math.round((2 + phase * 3) * 2);
          ctx.fillStyle = phase < 0.5 ? 'rgba(180,204,226,0.32)' : 'rgba(140,165,195,0.16)';
          ctx.fillRect(pxX, pxY, sz, sz);
        }
      }

      // Subtle furnace flicker at Data Forge hearth & spire beacon blink
      const flick = Math.floor(t * 6) % 2 === 0;
      ctx.fillStyle = flick ? PAL.goldHi : PAL.fire2;
      ctx.fillRect(275 * 2, 66 * 2, 12 * 2, 7 * 2);
      ctx.fillStyle = (Math.floor(t * 2) % 2 === 0) ? PAL.cyanHi : PAL.cyan2;
      ctx.fillRect(89 * 2, 0, 4, 4);

      // Crisp pixel rain streaks
      ctx.fillStyle = 'rgba(140, 220, 255, 0.22)';
      for (const r of rain) {
        r.y += r.spd * dt;
        r.x -= r.spd * dt * 0.15;
        if (r.y > PH) { r.y = -r.len; r.x = (r.x + PW) % PW; }
        if (r.x < 0) r.x += PW;
        ctx.fillRect(Math.round(r.x) * 2, Math.round(r.y) * 2, 2, r.len * 2);
      }
    }
  }

  function drawVillager(ctx, { id, pos, dir, walking, state, chief, needsAnswer, names, colors, now, reducedMotion }) {
    const [x, y] = pos;
    const c = colors[id] || '#64f6ef';
    const dormant = state === 'dormant' || state === 'not connected';
    const step = walking && !reducedMotion ? (Math.floor(now / 140) % 2 === 0 ? 1 : 2) : 0;
    const sprite = sprites[id]?.[dir || 'down']?.[step] || sprites.glitch.down[0];

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = dormant ? 0.58 : 1;

    // Ground pixel shadow
    ctx.fillStyle = 'rgba(4, 7, 16, 0.72)';
    ctx.fillRect(Math.round(x - 12), Math.round(y - 2), 24, 6);

    // Blit crisp 32x44 pixel sprite (16x22 * 2) anchored at feet
    ctx.drawImage(sprite, Math.round(x - 16), Math.round(y - 42), 32, 44);

    // Holographic datapad when actively running or delegating (never for dormant/not connected)
    if ((state === 'running' || state === 'delegating') && !walking && !dormant) {
      const pxX = dir === 'left' ? Math.round(x - 28) : Math.round(x + 14);
      const pxY = Math.round(y - 26);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(pxX - 1, pxY - 1, 16, 12);
      ctx.fillStyle = '#0e2d3d';
      ctx.fillRect(pxX, pxY, 14, 10);
      ctx.fillStyle = c;
      ctx.fillRect(pxX + 2, pxY + 2, 10, 2);
      ctx.fillRect(pxX + 2, pxY + 6, 6, 2);
    }

    // Crisp pixel '?' alert speech bubble when agent needs Chief's answer
    if (needsAnswer) {
      const bob = reducedMotion ? 0 : Math.round(Math.sin(now / 200) * 3);
      const bx = Math.round(x - 10), by = Math.round(y - 64 + bob);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx - 2, by - 2, 24, 20);
      ctx.fillStyle = PAL.gold2;
      ctx.fillRect(bx, by, 20, 16);
      ctx.fillStyle = PAL.goldHi;
      ctx.fillRect(bx, by, 20, 2);
      ctx.fillStyle = PAL.ink;
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, by + 13);
    }

    // Compact pixel-framed nameplate with status indicator dot
    const nx = Math.round(x - 50), ny = Math.round(y + 8);
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(nx - 1, ny - 1, 102, 28);
    ctx.fillStyle = 'rgba(8, 13, 27, 0.92)';
    ctx.fillRect(nx, ny, 100, 26);
    ctx.fillStyle = needsAnswer ? PAL.gold2 : c;
    ctx.fillRect(nx, ny, 100, 2);

    const dotColor = needsAnswer ? PAL.gold2 : state === 'delegating' ? PAL.blue2 : dormant ? '#64788a' : c;
    ctx.fillStyle = dotColor;
    ctx.fillRect(nx + 5, ny + 8, 5, 5);

    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = c;
    ctx.fillText(names[id], x + 4, ny + 14);
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.fillStyle = needsAnswer ? PAL.gold2 : '#a6bad1';
    ctx.fillText(chief ? 'YOU' : state, x + 4, ny + 23);

    ctx.restore();
  }

  return { drawStatic, drawAmbient, drawVillager };
}
