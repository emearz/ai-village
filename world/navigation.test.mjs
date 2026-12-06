import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route, walkable, homes } from './navigation.mjs';

test('routes between all painted-world homes stay on streets/sidewalks outside buildings', () => {
  const pts = Object.values(homes);
  for (const from of pts) {
    for (const to of pts) {
      const p = route(from, to);
      assert.ok(p.length > 0);
      assert.deepEqual(p.at(-1), to);
      for (let i = 0; i < p.length; i++) {
        assert.ok(walkable(p[i]), `Non-walkable step ${p[i]} on route ${from} -> ${to}`);
        if (i) assert.equal(Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]), 20);
      }
    }
  }
});

test('blocked building interiors and off-map destinations snap to reachable pavement', () => {
  const blockedTargets = [
    [240, 200],   // inside Command Spire
    [960, 200],   // inside Data Forge
    [260, 580],   // inside Overlook Cafe
    [640, 600],   // inside Code Studio
    [1020, 600],  // inside Signal Tower
    [-100, -200], // off-map NW
    [1500, 900],  // off-map SE
  ];
  for (const target of blockedTargets) {
    const p = route(homes.edward, target);
    assert.ok(p.length > 0);
    assert.ok(p.every(walkable));
  }
});
