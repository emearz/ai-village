// World V0.6 Painted World Renderer
// Renders Glitch's painted cyberpunk district (backdrop, shipped as a data-URI module — the repo
// push path is UTF-8 text only) as the 16:9 static scene, and draws villagers from prepped
// 139x218 sprite sheets, likewise data-URI modules (rows: down, left, right; reuse down for up).
// Zero per-frame canvas gradient allocations. Strictly preserves gateway-driven honesty.

import { WORLD_W, WORLD_H } from './navigation.mjs';
import BACKDROP_DATA from './assets-data/backdrop.mjs';
import SPRITES_DATA from './assets-data/sprites.mjs';

const SPRITE_MAP = {
  edward: 'chief',
  glitch: 'director',
  gemini: 'gemini',
  nova: 'nova',
  chatgpt: 'chatgpt',
};

const ROW_INDEX = {
  down: 0,
  up: 0, // No up row in sprite sheets; reuse down row per spec
  left: 1,
  right: 2,
};

// Target sprite height ~0.155 of scene height (112px on 720px scene)
const SPRITE_H = Math.round(WORLD_H * 0.155);
const DEFAULT_FW = 139;
const DEFAULT_FH = 218;

function loadImage(src) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}

export function createPaintedWorld(assetBase = './assets') {
  const backdrop = loadImage(BACKDROP_DATA);
  const sheets = {};
  let manifest = {
    frameWidth: DEFAULT_FW,
    frameHeight: DEFAULT_FH,
    rows: ['down', 'left', 'right'],
    characters: {
      director: { file: 'sprites-director.png', rows: 3, cols: 4 },
      chief: { file: 'sprites-chief.png', rows: 3, cols: 4 },
      gemini: { file: 'sprites-gemini.png', rows: 3, cols: 4 },
      nova: { file: 'sprites-nova.png', rows: 3, cols: 4 },
      chatgpt: { file: 'sprites-chatgpt.png', rows: 3, cols: 4 },
    },
  };

  for (const [key, meta] of Object.entries(manifest.characters)) {
    sheets[key] = loadImage(SPRITES_DATA[key]);
  }

  // Load manifest asynchronously if available (keeps default values ready immediately)
  fetch(`${assetBase}/sprites-manifest.json`, { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(m => {
      if (!m || !m.characters) return;
      manifest = m;
      for (const [key, meta] of Object.entries(m.characters)) {
        if (!sheets[key]) sheets[key] = loadImage(`${assetBase}/${meta.file}`);
      }
    })
    .catch(() => {});

  // Subtle ambient rain streaks (pure fillRect, zero gradients)
  const rain = Array.from({ length: 44 }, (_, i) => ({
    x: (i * 113) % WORLD_W,
    y: (i * 67) % WORLD_H,
    len: 10 + (i % 3) * 4,
    spd: 260 + (i % 4) * 55,
  }));

  function drawStatic(ctx) {
    if (backdrop.complete && backdrop.naturalWidth > 0) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(backdrop, 0, 0, WORLD_W, WORLD_H);
    } else {
      ctx.fillStyle = '#080d1b';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }
  }

  function drawAmbient(ctx, now, dt, reducedMotion) {
    if (reducedMotion) return;
    ctx.save();
    ctx.fillStyle = 'rgba(155, 225, 255, 0.16)';
    for (const r of rain) {
      r.y += r.spd * dt;
      r.x -= r.spd * dt * 0.14;
      if (r.y > WORLD_H) { r.y = -r.len; r.x = (r.x + WORLD_W) % WORLD_W; }
      if (r.x < 0) r.x += WORLD_W;
      ctx.fillRect(Math.round(r.x), Math.round(r.y), 1.5, r.len);
    }
    ctx.restore();
  }

  function drawVillager(ctx, { id, pos, dir, walking, state, chief, needsAnswer, names, colors, now, reducedMotion }) {
    const [x, y] = pos;
    const c = colors[id] || '#64f6ef';
    const dormant = state === 'dormant' || state === 'not connected';
    const charKey = SPRITE_MAP[id] || 'director';
    const img = sheets[charKey];
    const fw = manifest.frameWidth || DEFAULT_FW;
    const fh = manifest.frameHeight || DEFAULT_FH;
    const cols = manifest.characters?.[charKey]?.cols || 4;
    const drawH = SPRITE_H;
    const drawW = Math.round(drawH * (fw / fh));

    // Row from direction (down/left/right; up reuses down); col cycles only when walking.
    // Idle uses col 1 — the standing frame in the prepped sheets (col 0 is mid-stride).
    const row = ROW_INDEX[dir] ?? 0;
    const col = walking && !reducedMotion && !dormant ? Math.floor(now / 145) % cols : 1;

    ctx.save();
    ctx.globalAlpha = dormant ? 0.56 : 1;

    // Ground contact shadow ellipse anchored at feet (x, y)
    ctx.fillStyle = 'rgba(4, 7, 16, 0.62)';
    ctx.beginPath();
    ctx.ellipse(x, y - 2, drawW * 0.34, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw sprite anchored bottom-center at (x, y)
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        col * fw,
        row * fh,
        fw,
        fh,
        Math.round(x - drawW / 2),
        Math.round(y - drawH),
        drawW,
        drawH
      );
    } else {
      // Minimal fallback silhouette while image loads
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x - 14), Math.round(y - 60), 28, 56);
    }

    // Holographic datapad when actively running or delegating (never for dormant/not connected).
    // Restored by Glitch at integration — V0.5 feature that the V0.6 renderer dropped.
    if ((state === 'running' || state === 'delegating') && !walking && !dormant) {
      const pxX = dir === 'left' ? Math.round(x - drawW / 2 - 24) : Math.round(x + drawW / 2 - 2);
      const pxY = Math.round(y - drawH * 0.58);
      ctx.fillStyle = '#080b16';
      ctx.fillRect(pxX - 1, pxY - 1, 24, 17);
      ctx.fillStyle = '#0e2d3d';
      ctx.fillRect(pxX, pxY, 22, 15);
      ctx.fillStyle = c;
      ctx.fillRect(pxX + 3, pxY + 3, 16, 3);
      ctx.fillRect(pxX + 3, pxY + 9, 10, 3);
    }

    // Floating gold '?' beacon when agent has an unanswered mission_question
    if (needsAnswer) {
      const bob = reducedMotion ? 0 : Math.round(Math.sin(now / 200) * 4);
      const bx = Math.round(x - 13);
      const by = Math.round(y - drawH - 26 + bob);
      ctx.fillStyle = '#080b16';
      ctx.fillRect(bx - 2, by - 2, 30, 24);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(bx, by, 26, 20);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(bx, by, 26, 2);
      ctx.fillStyle = '#080b16';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, by + 16);
    }

    // Crisp dark pill nameplate below feet (clamped so bottom-row villagers stay inside 720px frame)
    const nx = Math.round(x - 58);
    const ny = Math.min(WORLD_H - 32, Math.round(y + 4));
    ctx.fillStyle = '#060a14';
    ctx.fillRect(nx - 1, ny - 1, 118, 30);
    ctx.fillStyle = 'rgba(9, 14, 28, 0.90)';
    ctx.fillRect(nx, ny, 116, 28);
    ctx.fillStyle = needsAnswer ? '#ffd166' : c;
    ctx.fillRect(nx, ny, 116, 2);

    const dotColor = needsAnswer ? '#ffd166' : state === 'delegating' ? '#76aaff' : dormant ? '#64788a' : c;
    ctx.fillStyle = dotColor;
    ctx.fillRect(nx + 6, ny + 9, 6, 6);

    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = c;
    ctx.fillText(names[id], x + 4, ny + 14);
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = needsAnswer ? '#ffd166' : '#a8bdd4';
    ctx.fillText(chief ? 'YOU' : state, x + 4, ny + 25);

    ctx.restore();
  }

  return { drawStatic, drawAmbient, drawVillager };
}
