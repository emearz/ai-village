import { route } from './navigation.mjs';
import {
  names,
  active,
  resolve,
  payload,
  sortEvents,
  pendingQuestion,
  extractDelegations,
  linkMissions,
  deriveLastSeen,
} from './model.mjs';

const $ = id => document.getElementById(id);
const ids = Object.keys(names);
const G = 'https://grid-gateway.emearz.workers.dev';
const U = 'grid_gateway_url';
const T = 'grid_user_token';
const SEL_KEY = 'grid_world_selected';
const FIL_KEY = 'grid_world_filter';

const sectors = {
  edward: 'The Overlook',
  glitch: 'Command Spire',
  gemini: 'Data Forge',
  nova: 'Signal Tower',
  chatgpt: 'Code Studio',
};
const colors = {
  edward: '#ffd166',
  glitch: '#64f6ef',
  gemini: '#76aaff',
  nova: '#ff66bc',
  chatgpt: '#9af5b6',
};
const homes = {
  edward: [180, 410],
  glitch: [180, 170],
  gemini: [580, 170],
  nova: [580, 410],
  chatgpt: [380, 510],
};

const storage = {
  get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  remove: k => { try { localStorage.removeItem(k); } catch {} },
};
const session = {
  get: k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch {} },
};

let village = null;
let missions = null;
let token = '';
let selected = session.get(SEL_KEY);
let filter = session.get(FIL_KEY) || null;
let busy = false;
let epoch = 0;
let timer;
let publicTimer;
let missionDetails = {};
let eventsByMission = {};
let stale = false;
let lastSync = '';
let publicError = '';
let mode = 'comms';
let composerOpen = false;

function gateway() {
  const url = (storage.get(U) || G).replace(/\/+$/, '');
  if (url !== G) {
    throw Error('Saved gateway differs from the approved production gateway. Unlock on the street page using ' + G);
  }
  return url;
}

async function api(path, method = 'GET', data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const r = await fetch(gateway() + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(data ? { 'Content-Type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    const b = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(Error(b?.error || 'Request failed'), { status: r.status });
    if (!b) throw Error('Invalid gateway response');
    return b;
  } finally {
    clearTimeout(timeout);
  }
}

function say(s) { $('notice').textContent = s; }
function text(tag, s, cls = '') {
  const e = document.createElement(tag);
  e.textContent = s;
  if (cls) e.className = cls;
  return e;
}
function article(parent, title, body, time, cls = '') {
  const a = text('article', '', cls);
  a.append(text('strong', title));
  if (time) a.append(text('small', ' · ' + new Date(time).toLocaleString()));
  if (body) a.append(text('p', body));
  parent.append(a);
  return a;
}

function status() {
  $('connection').textContent = !token
    ? 'Locked · public map'
    : stale
      ? 'Connection lost · live activity unavailable'
      : missions
        ? 'Private channel · ' + lastSync
        : 'Connecting…';
  $('snapshot').textContent = publicError || (village ? 'Public snapshot: ' + new Date(village.updated).toLocaleString() : 'Loading village data…');
}

function selectMission(id, newFilter = undefined) {
  selected = id || '';
  if (newFilter !== undefined) filter = newFilter;
  session.set(SEL_KEY, selected);
  session.set(FIL_KEY, filter || '');
  render();
  if (token && selected && !missionDetails[selected]) refresh();
}

function renderAlerts() {
  const bar = $('alerts');
  bar.replaceChildren();
  if (!token || stale || !Array.isArray(missions)) {
    bar.hidden = true;
    return;
  }
  const pills = [];
  for (const m of missions) {
    if (!active(m)) continue;
    const evts = eventsByMission[m.id] || [];
    const q = pendingQuestion(evts);
    if (q) {
      const b = text('button', `? ${names[m.target] || 'Agent'} needs answer · ${m.title}`);
      b.onclick = () => {
        filter = m.target === 'chatgpt' ? null : m.target;
        selected = m.id;
        session.set(SEL_KEY, selected);
        session.set(FIL_KEY, filter || '');
        open(filter, false, m.id);
      };
      pills.push(b);
    } else {
      const dels = extractDelegations(evts);
      const latestDel = dels.at(-1);
      if (latestDel && latestDel.childMissionId) {
        const child = missions.find(x => x.id === latestDel.childMissionId);
        if (child && active(child)) {
          const b = text('button', `↳ ${names[m.target] || 'Agent'} → ${names[child.target] || 'Agent'} · ${child.title}`, 'delegation-pill');
          b.onclick = () => open(child.target, false, child.id);
          pills.push(b);
        }
      }
    }
  }
  bar.hidden = !pills.length;
  for (const p of pills) bar.append(p);
}

function updateDestinationBadges() {
  const buttons = $('destinations').querySelectorAll('button');
  buttons.forEach((b, i) => {
    const id = ids[i];
    if (!id || id === 'edward' || id === 'chatgpt') return;
    const s = resolve(id, village, stale ? [] : missions, stale ? null : eventsByMission);
    b.classList.toggle('has-alert', !!s.needsAnswer);
    const sub = b.querySelector('small');
    if (sub) sub.textContent = s.needsAnswer ? `${names[id]} · ? needs answer` : names[id];
  });
}

function renderPublicInfo(id, log) {
  const p = $('public-content');
  p.replaceChildren();
  if (log) {
    for (const e of village?.feed || []) {
      article(p, (names[e.from] || 'Unknown') + ' → ' + (names[e.to] || 'Unknown') + ' · ' + e.status, e.text, e.time);
    }
    return;
  }
  if (id === 'chatgpt') {
    article(
      p,
      'ChatGPT · Development lead · Not connected',
      'Architecture, world development and technical review. Separate from Nova, your personal assistant. A live village connection has not been verified. Continue development in The Grid project in ChatGPT; this panel does not send messages or wake that session.'
    );
    return;
  }
  if (id) {
    const v = village?.villagers?.find(v => v.id === id);
    if (v) {
      const a = article(p, v.sector + ' · ' + v.statusLabel, v.reachable + '\n' + v.currentJob);
      if (token && !stale && Array.isArray(missions)) {
        const live = resolve(id, village, missions, eventsByMission);
        const seen = deriveLastSeen(id, missions, eventsByMission);
        const parts = ['Live state: ' + live.status];
        parts.push('Last seen: ' + (seen ? new Date(seen).toLocaleString() : 'no gateway events yet'));
        a.append(text('p', parts.join(' · '), 'meta-line'));
      }
    }
    if (id === 'nova') {
      p.append(text('p', 'Messages become queued missions for mailbox delivery, not a live chat.'));
    }
  }
}

function render() {
  status();
  renderAlerts();
  updateDestinationBadges();
  if ($('panel').open) renderPublicInfo(filter, mode === 'log');

  $('unlock').hidden = !!token || mode === 'log' || filter === 'chatgpt';
  $('private-content').hidden = !token || mode === 'log' || filter === 'chatgpt';

  const visibleMissions = (missions || []).filter(m => !filter || m.target === filter);
  const { childrenByParent, parentByChild } = linkMissions(missions || [], eventsByMission);
  const byId = new Map((missions || []).map(m => [m.id, m]));

  // Keep composer open if user toggled it or there are no missions in this channel
  const showComposer = composerOpen || !visibleMissions.length;
  $('dispatch').hidden = !showComposer;
  $('toggle-dispatch').textContent = showComposer ? 'Hide new goal' : '+ New goal';

  const list = $('missions');
  list.replaceChildren();
  const rendered = new Set();

  const appendMissionBtn = (m, isChild = false) => {
    if (!m || rendered.has(m.id)) return;
    rendered.add(m.id);
    const evts = eventsByMission[m.id] || [];
    const needsQ = active(m) && !!pendingQuestion(evts);
    const b = document.createElement('button');
    if (isChild) b.className = 'child-mission';
    b.setAttribute('aria-current', String(m.id === selected));
    const labelSpan = text('span', `${isChild ? '↳ ' : ''}${m.title} · ${names[m.target] || 'Unknown agent'}`);
    const badgeCls = needsQ ? 'badge q' : m.status === 'failed' ? 'badge failed' : m.status === 'completed' ? 'badge completed' : 'badge';
    const badge = text('span', needsQ ? '? needs answer' : m.status, badgeCls);
    b.append(labelSpan, badge);
    b.onclick = () => selectMission(m.id);
    list.append(b);
  };

  for (const m of visibleMissions) {
    if (parentByChild[m.id] && visibleMissions.some(p => p.id === parentByChild[m.id])) continue;
    appendMissionBtn(m, false);
    for (const childId of childrenByParent[m.id] || []) {
      const child = byId.get(childId);
      if (child) appendMissionBtn(child, true);
    }
  }
  if (!list.children.length) list.append(text('p', 'No missions in this channel yet.'));

  const detail = selected ? (missionDetails[selected] || byId.get(selected) || null) : null;
  const events = selected ? sortEvents(eventsByMission[selected] || []) : [];

  // Thread header: parent link, child delegation links, and retry on failure
  const head = $('thread-head');
  head.replaceChildren();
  if (detail) {
    head.hidden = false;
    head.append(text('strong', `${detail.title} · ${names[detail.target] || 'Agent'} (${detail.status})`));
    const subLinks = text('div', '', 'sub-links');
    const parentId = parentByChild[detail.id];
    if (parentId) {
      const parent = byId.get(parentId);
      const btn = text('button', `↑ Parent: ${parent ? parent.title : parentId}`);
      btn.type = 'button';
      btn.onclick = () => selectMission(parentId, parent?.target || null);
      subLinks.append(btn);
    }
    for (const childId of childrenByParent[detail.id] || []) {
      const child = byId.get(childId);
      const btn = text('button', `↳ Subtask (${names[child?.target] || 'Agent'}): ${child ? `${child.title} [${child.status}]` : childId}`);
      btn.type = 'button';
      btn.onclick = () => selectMission(childId, child?.target || null);
      subLinks.append(btn);
    }
    if (detail.status === 'failed' && detail.target !== 'chatgpt') {
      const retry = text('button', '↻ Retry mission');
      retry.type = 'button';
      retry.disabled = busy || stale;
      retry.onclick = () => {
        const promptText = detail.prompt || detail.title;
        mutate('/missions', { title: detail.title, prompt: promptText, target: detail.target }, b => {
          composerOpen = false;
          selectMission(b.mission.id, detail.target);
        });
      };
      subLinks.append(retry);
    }
    if (subLinks.children.length) head.append(subLinks);
  } else {
    head.hidden = true;
  }

  // Unanswered question banner
  const qBanner = $('question-banner');
  const q = detail && active(detail) ? pendingQuestion(events) : null;
  if (q && !stale) {
    qBanner.replaceChildren();
    qBanner.hidden = false;
    qBanner.append(text('strong', `${names[detail.target] || 'Agent'} is waiting for your answer:`));
    qBanner.append(text('p', payload(q.payload) || 'Please reply below to continue.'));
  } else {
    qBanner.hidden = true;
  }

  // Conversation thread
  const thread = $('thread');
  thread.replaceChildren();
  if (stale) thread.append(text('p', 'Live data unavailable. Sync to reconnect.'));
  if (detail) {
    if (detail.prompt && !events.some(e => e.type === 'mission_created')) {
      article(thread, `${names.edward} · GOAL`, detail.prompt, detail.created_at, 'msg-user');
    }
    for (const e of events) {
      const who = e.actor === 'user' ? names.edward : e.actor === 'agent' ? names[e.target || detail.target] || 'Agent' : e.actor;
      const labelTxt = e.type.replace(/^mission_/, '').replaceAll('_', ' ').toUpperCase() + ' · ' + who;
      const isDel = e.type === 'mission_note' && e.payload?.kind === 'delegation';
      const cls =
        e.actor === 'user'
          ? 'msg-user'
          : e.type === 'mission_question'
            ? 'msg-question'
            : isDel
              ? 'msg-delegation'
              : e.type === 'mission_result'
                ? 'msg-result'
                : e.type === 'mission_failed'
                  ? 'msg-error'
                  : '';
      const a = article(thread, labelTxt, payload(e.payload), e.created_at, cls);
      if (isDel && e.payload.childMissionId) {
        const cid = e.payload.childMissionId;
        const child = byId.get(cid);
        const jump = text('button', `Open delegated subtask (${names[e.payload.to] || 'Agent'}${child ? ' · ' + child.status : ''})`);
        jump.type = 'button';
        jump.onclick = () => selectMission(cid, child?.target || e.payload.to || null);
        a.append(jump);
      }
    }
    if (detail.result && !events.some(e => e.type === 'mission_result')) {
      article(thread, 'RESULT', payload(detail.result), detail.completed_at, 'msg-result');
    }
    if (detail.error && !events.some(e => e.type === 'mission_failed')) {
      article(thread, 'ERROR', payload(detail.error), detail.updated_at, 'msg-error');
    }
  }

  $('answer').hidden = stale || !detail || !active(detail);
  $('dispatch').querySelector('button[type="submit"]').disabled = busy || stale || !missions;
  $('answer').querySelectorAll('button').forEach(b => (b.disabled = busy || stale));
}

async function refresh() {
  if (!token || busy || document.hidden) return;
  busy = true;
  const version = epoch;
  try {
    const b = await api('/missions');
    if (version !== epoch) return;
    if (!Array.isArray(b.missions)) throw Error('Invalid mission list');
    missions = b.missions;
    stale = false;
    lastSync = new Date().toLocaleTimeString();

    if (!missions.some(m => m.id === selected)) {
      selected = missions.find(m => !filter || m.target === filter)?.id || '';
      session.set(SEL_KEY, selected);
    }

    // Fetch events for selected mission + active missions (bounded to 8) so map states & delegations are live
    const toFetch = new Set();
    if (selected) toFetch.add(selected);
    for (const m of missions) {
      if (active(m) && toFetch.size < 8) toFetch.add(m.id);
    }
    // Also fetch up to 2 most recent completed/failed missions for derived last-seen accuracy
    for (const m of missions) {
      if (toFetch.size < 8 && !toFetch.has(m.id)) toFetch.add(m.id);
    }

    const fetched = await Promise.all(
      [...toFetch].map(id =>
        api('/missions/' + encodeURIComponent(id))
          .then(d => [id, d])
          .catch(() => null)
      )
    );
    if (version !== epoch) return;
    for (const item of fetched) {
      if (!item) continue;
      const [id, d] = item;
      if (d?.mission) missionDetails[id] = d.mission;
      if (Array.isArray(d?.events)) eventsByMission[id] = sortEvents(d.events);
    }
    say('Synced');
  } catch (e) {
    if (version !== epoch) return;
    if (e.status === 401) {
      lock();
      say('Access key rejected.');
    } else {
      stale = true;
      say('Sync failed: ' + e.message);
    }
  } finally {
    busy = false;
    render();
    schedule();
  }
}

function schedule() {
  clearTimeout(timer);
  if (token && !document.hidden) timer = setTimeout(refresh, 15000);
}

function lock() {
  epoch++;
  token = '';
  storage.remove(T);
  missions = null;
  selected = '';
  session.set(SEL_KEY, '');
  missionDetails = {};
  eventsByMission = {};
  stale = false;
  clearTimeout(timer);
  $('dispatch').reset();
  $('answer').reset();
  $('key').value = '';
  render();
}

async function mutate(path, data, onSuccess) {
  if (busy || !token || stale) return;
  busy = true;
  render();
  const version = epoch;
  try {
    const b = await api(path, 'POST', data);
    if (version !== epoch) return;
    onSuccess(b);
    say('Accepted by gateway');
  } catch (e) {
    if (version !== epoch) return;
    if (e.status === 401) lock();
    say('Request not confirmed: ' + e.message + ' · Sync before retrying.');
  } finally {
    busy = false;
    render();
    if (version === epoch) await refresh();
  }
}

$('unlock').onsubmit = async e => {
  e.preventDefault();
  if (busy) return;
  token = $('key').value.trim();
  if (!token) return;
  await refresh();
  if (token && missions && !stale) {
    storage.set(U, G);
    storage.set(T, token);
    $('key').value = '';
  } else if (token) {
    lock();
    say('Unlock not confirmed. Check connection and gateway configuration.');
  }
};

$('dispatch').onsubmit = e => {
  e.preventDefault();
  const title = $('mission-title').value.trim();
  const prompt = $('prompt').value.trim();
  const target = $('target').value;
  if (target === 'chatgpt') {
    say('ChatGPT is not connected. No mission was sent.');
    return;
  }
  if (!title || !prompt) return;
  mutate('/missions', { title, prompt, target }, b => {
    composerOpen = false;
    $('mission-title').value = '';
    $('prompt').value = '';
    selectMission(b.mission.id, target);
  });
};

$('answer').onsubmit = e => {
  e.preventDefault();
  const value = $('reply').value.trim();
  if (value && selected) {
    mutate(
      '/missions/' + encodeURIComponent(selected) + '/events',
      { type: 'mission_answer', actor: 'user', payload: { text: value } },
      () => ($('reply').value = '')
    );
  }
};

$('cancel').onclick = () => {
  if (selected && confirm('Cancel this mission? External work may continue.')) {
    mutate(
      '/missions/' + encodeURIComponent(selected) + '/events',
      { type: 'mission_cancelled', actor: 'user', payload: { reason: 'Cancelled by Chief' } },
      () => {}
    );
  }
};

$('toggle-dispatch').onclick = () => {
  composerOpen = !composerOpen;
  render();
};
$('sync').onclick = refresh;
$('lock').onclick = lock;

function open(id = null, log = false, missionId = null) {
  mode = log ? 'log' : 'comms';
  filter = id && id !== 'edward' ? id : null;
  session.set(FIL_KEY, filter || '');
  $('panel-title').textContent = log ? 'Public activity log' : filter ? names[filter] + ' / channel' : 'Secure comms';
  if (filter && filter !== 'chatgpt') $('target').value = filter;
  if (missionId) {
    selected = missionId;
  } else if (!selected || (filter && missions?.find(m => m.id === selected)?.target !== filter)) {
    selected = missions?.find(m => !filter || m.target === filter)?.id || '';
  }
  session.set(SEL_KEY, selected);
  say('');
  render();
  if (!$('panel').open) $('panel').showModal();
  if (token && !log && filter !== 'chatgpt') refresh();
}

$('close').onclick = () => $('panel').close();
$('open-comms').onclick = () => open();
$('public-log').onclick = () => open(null, true);

async function loadVillage() {
  clearTimeout(publicTimer);
  try {
    const r = await fetch('../village.json', { cache: 'no-store' });
    if (!r.ok) throw Error('HTTP ' + r.status);
    const v = await r.json();
    if (!Array.isArray(v.villagers)) throw Error('Invalid village data');
    village = v;
    publicError = '';
  } catch (e) {
    publicError = 'Public snapshot unavailable: ' + e.message;
  } finally {
    status();
    if (!document.hidden) publicTimer = setTimeout(loadVillage, 30000);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearTimeout(timer);
    clearTimeout(publicTimer);
  } else {
    loadVillage();
    refresh();
  }
});

window.addEventListener('storage', e => {
  if (e.key === T || e.key === U || e.key === null) {
    epoch++;
    token = storage.get(T);
    missions = null;
    missionDetails = {};
    eventsByMission = {};
    selected = '';
    stale = false;
    render();
    if (busy) setTimeout(() => { refresh(); schedule(); }, 16000);
    else refresh();
  }
});

// Canvas world: illustrative geography, never a claim of physical agent location.
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let W = 1, H = 1, scale = 1, ox = 0, oy = 0, zoom = 1;
let player = [180, 410], destination = player.slice(), arrival = null, agents = {}, last = 0, frame = 0;
for (const id of ids.slice(1)) agents[id] = { pos: homes[id].slice(), want: homes[id].slice() };

function resize() {
  const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  W = r.width; H = r.height;
  canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
  ctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(resize).observe(canvas);
resize();

function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function line(x, y, X, Y, c, w = 1) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(X, Y); ctx.stroke(); }
function label(s, x, y, c = '#dceaff', size = 14) { ctx.fillStyle = c; ctx.font = `600 ${size}px system-ui`; ctx.textAlign = 'center'; ctx.fillText(s, x, y); }

function building(id) {
  if (id === 'chatgpt') {
    const [x, y] = homes[id], c = colors[id];
    rect(x - 40, y - 70, 80, 48, '#142b2a');
    rect(x - 36, y - 66, 72, 4, c);
    rect(x - 30, y - 56, 60, 25, '#071713');
    label('CODE STUDIO', x, y - 42, c, 9);
    label('</>', x, y - 29, c, 12);
    return;
  }
  const [x, y] = homes[id], c = colors[id], h = id === 'glitch' ? 110 : id === 'nova' ? 100 : 78;
  rect(x - 99, y - 20, 204, 15, '#030810');
  rect(x - 94, y - h - 28, 188, h + 12, '#111c2b');
  ctx.fillStyle = '#1c3041';
  ctx.beginPath(); ctx.moveTo(x + 84, y - h - 28); ctx.lineTo(x + 98, y - h - 40); ctx.lineTo(x + 98, y - 28); ctx.lineTo(x + 84, y - 16); ctx.fill();
  rect(x - 84, y - h - 37, 168, 10, '#284051');
  rect(x - 84, y - h - 28, 168, h + 12, '#0d1827');
  for (let j = 0; j < Math.floor(h / 18); j++) {
    for (let i = 0; i < 8; i++) {
      const lit = (i * 7 + j * 3) % 5 < 2;
      rect(x - 74 + i * 19, y - h - 20 + j * 16, 9, 5, lit ? c : '#203349');
    }
  }
  if (id === 'glitch') { rect(x - 28, y - h - 55, 56, 18, '#193347'); line(x, y - h - 55, x, y - h - 70, c, 2); rect(x - 82, y - h - 28, 4, h, c); }
  if (id === 'gemini') { for (let i = 0; i < 3; i++) { rect(x - 62 + i * 50, y - h - 48, 30, 14, '#304052'); line(x - 60 + i * 50, y - h - 48, x - 36 + i * 50, y - h - 48, c, 3); } rect(x + 72, y - h - 28, 4, h, c); }
  if (id === 'nova') { line(x, y - h - 37, x, y - h - 65, c, 3); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - h - 55, 18, 0, Math.PI); ctx.stroke(); }
  if (id === 'edward') { rect(x - 65, y - h - 52, 130, 15, '#263e43'); for (let i = 0; i < 5; i++) rect(x - 56 + i * 25, y - h - 48, 14, 3, c); }
  rect(x - 42, y - 42, 84, 24, '#040b14'); rect(x - 38, y - 39, 76, 3, c); rect(x - 10, y - 33, 20, 17, '#284455');
  rect(x - 78, y - 68, 156, 19, '#050b13'); label(sectors[id].toUpperCase(), x, y - 55, c, 11);
  line(x - 84, y - 16, x + 84, y - 16, c, 2);
  for (let i = 0; i < 5; i++) rect(x - 60 + i * 29, y + 9, 18, 2, c + '35');
}

function figure(p, id, state, chief = false, needsAnswer = false) {
  const [x, y] = p, c = colors[id], a = agents[id];
  const walking = chief ? playerWalking : a?.walking;
  const stride = walking && !reduced.matches ? Math.sin(last / 90) * 5 : 0;
  ctx.globalAlpha = state === 'dormant' ? 0.5 : 1;
  ctx.fillStyle = '#020611aa'; ctx.beginPath(); ctx.ellipse(x, y + 3, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
  rect(x - 7, y - 12 + stride, 5, 13, '#557287'); rect(x + 2, y - 12 - stride, 5, 13, '#557287');
  rect(x - 9, y - 27, 18, 17, '#25394d'); rect(x - 8, y - 26, 3, 14, c); rect(x + 6, y - 24, 4, 10, c);
  rect(x - 7, y - 40, 14, 12, id === 'nova' ? '#b76352' : '#b2c2c9'); rect(x - 7, y - 35, 14, 4, c); rect(x - 9, y - 42, 18, 5, '#152132');
  if ((state === 'running' || state === 'delegating') && !walking) {
    rect(x + 12, y - 25, 15, 10, '#163b43'); rect(x + 14, y - 23, 11, 2, c);
  }
  if (needsAnswer) {
    const bob = reduced.matches ? 0 : Math.sin(last / 220) * 3;
    rect(x - 11, y - 64 + bob, 22, 18, '#ffd166');
    label('?', x, y - 51 + bob, '#080d1b', 13);
  }
  rect(x - 52, y + 10, 104, 28, '#07101ee8');
  label(names[id], x, y + 21, c, 10);
  label(chief ? 'YOU' : state, x, y + 33, needsAnswer ? '#ffd166' : '#a5b7d0', 9);
  ctx.globalAlpha = 1;
}

let playerPath = [], playerWalking = false;
function follow(p, path, dt) { if (!path.length) return false; if (move(p, path[0], dt)) path.shift(); return path.length > 0; }

function streets() {
  rect(0, 0, 760, 560, '#080f1b');
  for (let x = 0; x < 760; x += 24) for (let y = 0; y < 560; y += 24) rect(x, y, 23, 23, (x + y) % 48 ? '#101c29' : '#12202c');
  rect(0, 214, 760, 62, '#070c15'); rect(330, 0, 100, 560, '#070c15');
  line(0, 215, 760, 215, '#305465', 2); line(0, 275, 760, 275, '#305465', 2);
  line(330, 0, 330, 560, '#305465', 2); line(430, 0, 430, 560, '#305465', 2);
  for (let x = 10; x < 760; x += 48) rect(x, 244, 24, 2, '#9a7c3b');
  for (let y = 0; y < 560; y += 45) rect(379, y, 2, 20, '#9a7c3b');
  for (let i = 0; i < 6; i++) { rect(302, 220 + i * 9, 23, 4, '#70828c'); rect(435, 220 + i * 9, 23, 4, '#70828c'); }
  for (const x of [42, 310, 450, 720]) for (const y of [195, 462]) {
    rect(x - 2, y - 27, 4, 27, '#4a6171'); rect(x - 8, y - 29, 16, 3, '#7cf5ed');
    ctx.fillStyle = '#5bf5e909'; ctx.beginPath(); ctx.ellipse(x, y + 4, 24, 9, 0, 0, 7); ctx.fill();
  }
  for (const [x, y] of [[38, 325], [702, 90], [300, 80], [455, 360]]) {
    rect(x, y, 19, 26, '#233846'); rect(x + 3, y + 4, 13, 10, '#357e89'); rect(x + 4, y + 6, 9, 2, '#79f3dd');
  }
  for (const [x, y] of [[75, 465], [645, 465], [45, 90]]) {
    rect(x, y, 42, 12, '#253b46'); rect(x + 3, y - 4, 36, 8, '#315347');
  }
  label('NIGHT MARKET  /  DISTRICT 01', 180, 520, '#627e8e', 11);
  label('SIGNAL WALK', 580, 520, '#627e8e', 11);
  label('01', 380, 130, '#233a4a', 36);
  label('02', 380, 415, '#233a4a', 36);
}

function move(p, t, dt) {
  const dx = t[0] - p[0], dy = t[1] - p[1], d = Math.hypot(dx, dy);
  if (d < 1 || reduced.matches || d <= dt * 150) { p[0] = t[0]; p[1] = t[1]; return true; }
  p[0] += dx / d * dt * 150; p[1] += dy / d * dt * 150;
  return false;
}

function draw(now) {
  const dt = Math.min((now - last) / 1000 || 0, 0.05);
  last = now;
  if (!document.hidden) {
    playerWalking = follow(player, playerPath, dt);
    if (!playerPath.length && arrival) {
      const id = arrival; arrival = null;
      $('location').textContent = 'The Chief · visiting ' + names[id];
      open(id);
    }
    scale = Math.min(W / 800, H / 600) * zoom;
    ox = (W - 760 * scale) / 2;
    oy = (H - 560 * scale) / 2;
    if (zoom > 1) {
      ox = Math.min(0, Math.max(W - 760 * scale, W / 2 - player[0] * scale));
      oy = Math.min(0, Math.max(H - 560 * scale, H / 2 - player[1] * scale));
    }
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    streets();
    if (playerPath.length) {
      ctx.strokeStyle = '#ffd16670'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(...player); for (const p of playerPath) ctx.lineTo(...p); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const id of ids) building(id);

    const states = {};
    for (const id of ids.slice(1)) {
      states[id] = resolve(id, village, stale ? [] : missions, stale ? null : eventsByMission);
    }

    // Draw real active delegation links between agents
    for (const id of ids.slice(1)) {
      const s = states[id];
      if (!stale && s.delegationTo && agents[s.delegationTo]) {
        ctx.strokeStyle = '#76aaffaa'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(...agents[id].pos); ctx.lineTo(...agents[s.delegationTo].pos); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    for (const id of ids.slice(1)) {
      const a = agents[id], s = states[id], h = homes[s.slot];
      const offset = s.slot === 'edward' ? (id === 'glitch' ? 75 : 125) : s.slot !== id ? -45 : 0;
      const want = [h[0] + offset, h[1]];
      if (a.want.join() !== want.join()) { a.want = want; a.path = route(a.pos, want); }
      if (stale || !village || (!token && missions === null) || s.status === 'dormant' || s.status === 'not connected' || s.status === 'unknown') {
        a.pos = want.slice(); a.path = []; a.walking = false;
      } else {
        a.walking = follow(a.pos, a.path || [], dt);
      }
      figure(a.pos, id, id === 'chatgpt' ? s.status : stale ? 'unverified' : s.status, false, !stale && s.needsAnswer);
    }
    if (playerPath.length) {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(...destination, 9, 0, Math.PI * 2); ctx.stroke();
    }
    figure(player, 'edward', '', true);
    ctx.restore();
  }
  frame = requestAnimationFrame(draw);
}

function travel(p) {
  playerPath = route(player, p);
  destination = playerPath.at(-1)?.slice() || player.slice();
}
function go(id) {
  const p = (id === 'edward' ? homes.edward : agents[id].pos).slice();
  p[0] += id === 'edward' ? 0 : 30;
  travel(p);
  arrival = id;
  $('location').textContent = 'Approaching ' + names[id];
}

for (const id of ids) {
  const b = text('button', sectors[id]);
  b.append(text('small', names[id]));
  b.onclick = () => go(id);
  $('destinations').append(b);
}

canvas.addEventListener('pointerup', e => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left - ox) / scale;
  const y = (e.clientY - r.top - oy) / scale;
  for (const id of ids.slice(1)) {
    const p = agents[id].pos;
    if (Math.hypot(x - p[0], y - p[1] + 18) < 36) { go(id); return; }
  }
  for (const id of ids) {
    const p = homes[id];
    if (Math.abs(x - p[0]) < (id === 'chatgpt' ? 44 : 90) && y < p[1] + 20 && y > p[1] - (id === 'chatgpt' ? 74 : 170)) { go(id); return; }
  }
  arrival = null;
  travel([Math.max(20, Math.min(740, x)), Math.max(20, Math.min(540, y))]);
  $('location').textContent = 'The Chief · exploring';
});

canvas.addEventListener('keydown', e => {
  const d = { ArrowUp: [0, -35], ArrowDown: [0, 35], ArrowLeft: [-35, 0], ArrowRight: [35, 0] }[e.key];
  if (!d) return;
  e.preventDefault();
  arrival = null;
  travel([Math.max(20, Math.min(740, player[0] + d[0])), Math.max(20, Math.min(540, player[1] + d[1]))]);
});

$('plus').onclick = () => (zoom = Math.min(2.5, zoom + 0.25));
$('minus').onclick = () => (zoom = Math.max(1, zoom - 0.25));
$('home').onclick = () => (zoom = 1);

loadVillage();
token = storage.get(T);
render();
if (token) refresh();
frame = requestAnimationFrame(draw);
