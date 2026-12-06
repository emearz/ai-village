import { route, homes, blocks, WORLD_W, WORLD_H } from './navigation.mjs';
import { createPaintedWorld } from './renderer.mjs';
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
// Home ground points imported from navigation.mjs (16:9 painted world)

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

    const toFetch = new Set();
    if (selected) toFetch.add(selected);
    for (const m of missions) {
      if (active(m) && toFetch.size < 8) toFetch.add(m.id);
    }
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

// ============================================================================
// WORLD V0.6 PAINTED WORLD RENDERER GLUE (16:9 backdrop + prepped sprite sheets)
// Illustrative geography; agent states and links remain strictly gateway-driven.
// ============================================================================
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const paintedWorld = createPaintedWorld('./assets');

const buildingHitboxes = [
  ['glitch', blocks[0]],
  ['gemini', blocks[1]],
  ['edward', blocks[2]],
  ['chatgpt', blocks[3]],
  ['nova', blocks[4]],
];

let W = 1, H = 1, scale = 1, ox = 0, oy = 0, zoom = 1;
let player = homes.edward.slice(), destination = player.slice(), arrival = null, agents = {}, last = 0, frame = 0;
let playerDir = 'down';
let playerPath = [], playerWalking = false;

for (const id of ids.slice(1)) {
  agents[id] = { pos: homes[id].slice(), want: homes[id].slice(), dir: 'down', path: [], walking: false };
}

function resize() {
  const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  W = r.width; H = r.height;
  canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
  ctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(resize).observe(canvas);
resize();

function dirFromDelta(dx, dy, fallback) {
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return fallback;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

function move(p, t, dt) {
  const dx = t[0] - p[0], dy = t[1] - p[1], d = Math.hypot(dx, dy);
  if (d < 1 || reduced.matches || d <= dt * 230) { p[0] = t[0]; p[1] = t[1]; return true; }
  p[0] += dx / d * dt * 230; p[1] += dy / d * dt * 230;
  return false;
}

function follow(p, path, dt, onDir) {
  if (!path.length) return false;
  if (onDir) onDir(dirFromDelta(path[0][0] - p[0], path[0][1] - p[1], 'down'));
  if (move(p, path[0], dt)) path.shift();
  return path.length > 0;
}

function draw(now) {
  const dt = Math.min((now - last) / 1000 || 0, 0.05);
  last = now;
  if (!document.hidden) {
    playerWalking = follow(player, playerPath, dt, d => (playerDir = d));
    if (!playerPath.length && arrival) {
      const id = arrival; arrival = null;
      $('location').textContent = 'The Chief · visiting ' + names[id];
      open(id);
    }
    scale = Math.min(W / WORLD_W, H / WORLD_H) * zoom;
    ox = (W - WORLD_W * scale) / 2;
    oy = (H - WORLD_H * scale) / 2;
    if (zoom > 1) {
      ox = Math.min(0, Math.max(W - WORLD_W * scale, W / 2 - player[0] * scale));
      oy = Math.min(0, Math.max(H - WORLD_H * scale, H / 2 - player[1] * scale));
    }

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 1. Draw the 2048x1152 painted district backdrop
    paintedWorld.drawStatic(ctx);

    // 2. Player walk route preview
    if (playerPath.length) {
      ctx.strokeStyle = '#ffd166bb';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(...player);
      for (const p of playerPath) ctx.lineTo(...p);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Resolve gateway-driven states for all agents
    const states = {};
    for (const id of ids.slice(1)) {
      states[id] = resolve(id, village, stale ? [] : missions, stale ? null : eventsByMission);
    }

    // 4. Live delegation beam strictly from real mission_note delegation events
    for (const id of ids.slice(1)) {
      const s = states[id];
      if (!stale && s.delegationTo && agents[s.delegationTo]) {
        const from = agents[id].pos, to = agents[s.delegationTo].pos;
        ctx.save();
        ctx.strokeStyle = '#7fb2ffdd';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = reduced.matches ? 0 : -(now / 35);
        ctx.beginPath();
        ctx.moveTo(from[0], from[1] - 48);
        ctx.lineTo(to[0], to[1] - 48);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Update agent positions & Y-sort all 5 villagers
    const drawList = [{ id: 'edward', pos: player, dir: playerDir, walking: playerWalking, chief: true, state: '', needsAnswer: false }];
    for (const id of ids.slice(1)) {
      const a = agents[id], s = states[id], h = homes[s.slot];
      const offset = s.slot === 'edward' ? (id === 'glitch' ? 70 : 130) : s.slot !== id ? -60 : 0;
      const want = [h[0] + offset, h[1]];
      if (a.want.join() !== want.join()) { a.want = want; a.path = route(a.pos, want); }
      if (stale || !village || (!token && missions === null) || s.status === 'dormant' || s.status === 'not connected' || s.status === 'unknown') {
        a.pos = want.slice(); a.path = []; a.walking = false; a.dir = 'down';
      } else {
        a.walking = follow(a.pos, a.path || [], dt, d => (a.dir = d));
      }
      drawList.push({
        id,
        pos: a.pos,
        dir: a.dir,
        walking: a.walking,
        chief: false,
        state: id === 'chatgpt' ? s.status : stale ? 'unverified' : s.status,
        needsAnswer: !stale && s.needsAnswer,
      });
    }

    drawList.sort((a, b) => a.pos[1] - b.pos[1]);
    for (const item of drawList) {
      paintedWorld.drawVillager(ctx, { ...item, names, colors, now, reducedMotion: reduced.matches });
    }

    if (playerPath.length) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(destination[0], destination[1], 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6. Lightweight rain ambient layer
    paintedWorld.drawAmbient(ctx, now, dt, reduced.matches);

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
  p[0] += id === 'edward' ? 0 : 20;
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
    if (Math.hypot(x - p[0], y - (p[1] - 54)) < 58) { go(id); return; }
  }
  const inPoly = (px, py, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  for (const [id, poly] of buildingHitboxes) {
    if (inPoly(x, y, poly)) { go(id); return; }
  }
  arrival = null;
  travel([Math.max(20, Math.min(WORLD_W - 20, x)), Math.max(20, Math.min(WORLD_H - 10, y))]);
  $('location').textContent = 'The Chief · exploring';
});

canvas.addEventListener('keydown', e => {
  const d = { ArrowUp: [0, -60], ArrowDown: [0, 60], ArrowLeft: [-60, 0], ArrowRight: [60, 0] }[e.key];
  if (!d) return;
  e.preventDefault();
  arrival = null;
  travel([Math.max(20, Math.min(WORLD_W - 20, player[0] + d[0])), Math.max(20, Math.min(WORLD_H - 10, player[1] + d[1]))]);
});

$('plus').onclick = () => (zoom = Math.min(2.5, zoom + 0.25));
$('minus').onclick = () => (zoom = Math.max(1, zoom - 0.25));
$('home').onclick = () => (zoom = 1);

loadVillage();
token = storage.get(T);
render();
if (token) refresh();
frame = requestAnimationFrame(draw);
