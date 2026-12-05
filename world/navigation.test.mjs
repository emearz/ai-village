import {test} from 'node:test';
import assert from 'node:assert/strict';
import {route,walkable} from './navigation.mjs';
test('routes between all towers stay outside buildings',()=>{const homes=[[180,410],[180,170],[580,170],[580,410],[380,510]];for(const from of homes)for(const to of homes){const p=route(from,to);assert.deepEqual(p.at(-1),to);for(let i=0;i<p.length;i++){assert.ok(walkable(p[i]));if(i)assert.equal(Math.abs(p[i][0]-p[i-1][0])+Math.abs(p[i][1]-p[i-1][1]),10);}}});
test('blocked and off-map destinations snap to reachable pavement',()=>{for(const target of [[180,100],[580,320],[-100,-200],[900,900]]){const p=route([180,410],target);assert.ok(p.length);assert.ok(p.every(walkable));}});
