import assert from 'node:assert/strict';
import {
  resolve,
  payload,
  pendingQuestion,
  extractDelegations,
  linkMissions,
  deriveLastSeen,
} from './model.mjs';

const v = {
  villagers: [
    { id: 'glitch', status: 'online' },
    { id: 'gemini', status: 'standby' },
    { id: 'nova', status: 'dormant' },
  ],
  latestMission: { assignedTo: 'glitch', status: 'completed' },
  feed: [{ to: 'glitch', status: 'in-progress' }],
};

// Original 8 model assertions (preserved verbatim)
assert.equal(resolve('glitch', v, null).slot, 'glitch');
assert.equal(resolve('glitch', v, [{ target: 'glitch', status: 'queued' }]).status, 'queued');
assert.equal(resolve('glitch', v, [{ target: 'glitch', status: 'queued' }, { target: 'glitch', status: 'running' }]).status, 'running');
assert.equal(resolve('nova', v, [{ target: 'nova', status: 'running' }]).slot, 'nova');
assert.equal(resolve('gemini', v, [{ target: 'gemini', status: 'completed' }]).slot, 'gemini');
assert.equal(resolve('gemini', null, []).status, 'unknown');
assert.equal(resolve('glitch', { ...v, latestMission: { assignedTo: 'glitch', status: 'running' } }, []).slot, 'glitch');
assert.equal(payload({ result: 'verified' }), 'verified');
console.log('8 model assertions passed');

// ChatGPT disconnected-state regressions
for (const status of ['online', 'running', 'dormant']) {
  const state = resolve('chatgpt', { villagers: [{ id: 'chatgpt', status }] }, [{ target: 'chatgpt', status: 'running' }]);
  assert.equal(state.slot, 'chatgpt');
  assert.equal(state.status, 'not connected');
}
assert.equal(deriveLastSeen('chatgpt', [{ id: 'm-c', target: 'chatgpt', status: 'completed', updated_at: '2026-12-05T18:00:00Z' }], {}), null);
console.log('ChatGPT disconnected-state regressions passed');

// Functional-village event-driven assertions: Q&A, delegation, parent/child linking, derived last-seen
const missions = [
  { id: 'm-parent', target: 'glitch', status: 'running', title: 'Plan Q1 sprint' },
  { id: 'm-child', target: 'gemini', status: 'running', title: 'Draft subtask', thread: { parentId: 'm-parent' } },
];
const eventsByMission = {
  'm-parent': [
    { seq: 1, type: 'mission_started', actor: 'agent', created_at: '2026-12-05T17:00:00Z', payload: { text: 'On it' } },
    { seq: 2, type: 'mission_note', actor: 'agent', created_at: '2026-12-05T17:01:00Z', payload: { kind: 'delegation', to: 'gemini', childMissionId: 'm-child' } },
  ],
  'm-child': [
    { seq: 1, type: 'mission_started', actor: 'agent', created_at: '2026-12-05T17:01:30Z', payload: { text: 'Started subtask' } },
    { seq: 2, type: 'mission_question', actor: 'agent', created_at: '2026-12-05T17:02:00Z', payload: { question: 'Which region?' } },
  ],
};

// Director delegating to Gemini moves to Gemini's slot while child is active
const dirState = resolve('glitch', v, missions, eventsByMission);
assert.equal(dirState.status, 'delegating');
assert.equal(dirState.slot, 'gemini');
assert.equal(dirState.delegationTo, 'gemini');

// Gemini with unanswered question moves to Chief's slot with needsAnswer flag
const gemState = resolve('gemini', v, missions, eventsByMission);
assert.equal(gemState.status, 'needs answer');
assert.equal(gemState.slot, 'edward');
assert.equal(gemState.needsAnswer, true);

// Answering the question clears pendingQuestion and returns Gemini to running
eventsByMission['m-child'].push({ seq: 3, type: 'mission_answer', actor: 'user', created_at: '2026-12-05T17:03:00Z', payload: { text: 'Northeast Missouri' } });
assert.equal(pendingQuestion(eventsByMission['m-child']), null);
assert.equal(resolve('gemini', v, missions, eventsByMission).status, 'running');

// Parent/child linking from both delegation note and thread.parentId
const links = linkMissions(missions, eventsByMission);
assert.deepEqual(links.childrenByParent['m-parent'], ['m-child']);
assert.equal(links.parentByChild['m-child'], 'm-parent');
assert.equal(extractDelegations(eventsByMission['m-parent']).length, 1);

// Derived last-seen comes strictly from real agent gateway events
assert.equal(deriveLastSeen('glitch', missions, eventsByMission), '2026-12-05T17:01:00Z');
assert.equal(deriveLastSeen('gemini', missions, eventsByMission), '2026-12-05T17:02:00Z');
assert.equal(deriveLastSeen('nova', missions, eventsByMission), null);

// Regression: a gateway-actor bookkeeping note on a queued Nova mailbox
// mission is not Nova activity — her last-seen stays null.
const novaMissions = [{ id: 'm-nova', target: 'nova', status: 'queued', updated_at: '2026-12-05T17:11:00Z' }];
const novaEvents = { 'm-nova': [{ seq: 1, type: 'mission_note', actor: 'gateway', created_at: '2026-12-05T17:11:00Z', text: 'Queued for Nova.' }] };
assert.equal(deriveLastSeen('nova', novaMissions, novaEvents), null);
console.log('Functional-village event-driven assertions passed');
