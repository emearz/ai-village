import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route, walkable, homes } from './navigation.mjs';

test('routes between all isometric doorstep homes stay on diagonal streets/sidewalks outside buildings', () => {
  const pts = Object.values(homes);
  for (const from of pts) {
    assert.ok(walkable(from), `Home ${from} must be walkable`);
    for (const to of pts) {
      const p = route(from, to);
      assert.ok(p.length > 0, `Route ${from} -> ${to} must exist`);
      assert.deepEqual(p.at(-1), to);
      for (let i = 0; i < p.length; i++) {
        assert.ok(walkable(p[i]), `Non-walkable step ${p[i]} on route ${from} -> ${to}`);
        if (i) {
          const dx = Math.abs(p[i][0] - p[i - 1][0]);
          const dy = Math.abs(p[i][1] - p[i - 1][1]);
          assert.ok((dx === 20 || dx === 0) && (dy === 20 || dy === 0) && (dx + dy > 0));
        }
      }
    }
  }
});

test('blocked isometric building interiors and off-map destinations snap to reachable pavement', () => {
  const blockedTargets = [
    [260, 260],   // inside Command Spire
    [760, 240],   // inside Data Forge
    [220, 560],   // inside Cafe Noirram
    [640, 700],   // inside Code Studio 24/7
    [1080, 580],  // inside Signal Tower 07
    [-100, -200], // off-map NW
    [1500, 1000], // off-map SE
  ];
  for (const target of blockedTargets) {
    assert.equal(walkable(target), false, `Blocked target ${target} must not be walkable`);
    const p = route(homes.edward, target);
    assert.ok(p.length > 0);
    assert.ok(p.every(walkable));
  }
});
