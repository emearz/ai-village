import assert from 'node:assert/strict';
import {resolve,payload} from './model.mjs';
const v={villagers:[{id:'glitch',status:'online'},{id:'gemini',status:'standby'},{id:'nova',status:'dormant'}],latestMission:{assignedTo:'glitch',status:'completed'},feed:[{to:'glitch',status:'in-progress'}]};
assert.equal(resolve('glitch',v,null).slot,'glitch');
assert.equal(resolve('glitch',v,[{target:'glitch',status:'queued'}]).status,'queued');
assert.equal(resolve('glitch',v,[{target:'glitch',status:'queued'},{target:'glitch',status:'running'}]).status,'running');
assert.equal(resolve('nova',v,[{target:'nova',status:'running'}]).slot,'nova');
assert.equal(resolve('gemini',v,[{target:'gemini',status:'completed'}]).slot,'gemini');
assert.equal(resolve('gemini',null,[]).status,'unknown');
assert.equal(resolve('glitch',{...v,latestMission:{assignedTo:'glitch',status:'running'}},[]).slot,'glitch');
assert.equal(payload({result:'verified'}),'verified');
console.log('8 model assertions passed');

// Public status and queued jobs cannot establish a ChatGPT connection.
for(const status of ['online','running','dormant']){const state=resolve('chatgpt',{villagers:[{id:'chatgpt',status}]},[{target:'chatgpt',status:'running'}]);assert.equal(state.slot,'chatgpt');assert.equal(state.status,'not connected');}
console.log('ChatGPT disconnected-state regressions passed');
