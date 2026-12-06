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
// CYBERPUNK NIGHT DISTRICT RENDERER (V0.4 Visual Overhaul)
// Illustrative geography; agent states and links remain strictly gateway-driven.
// ============================================================================
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let W = 1, H = 1, scale = 1, ox = 0, oy = 0, zoom = 1;
let player = [180, 410], destination = player.slice(), arrival = null, agents = {}, last = 0, frame = 0;
let playerFacing = 1;
for (const id of ids.slice(1)) agents[id] = { pos: homes[id].slice(), want: homes[id].slice(), facing: 1 };

// Deterministic rain particles for cyberpunk atmosphere
const rain = Array.from({ length: 42 }, (_, i) => ({
  x: (i * 97) % 760,
  y: (i * 53) % 560,
  len: 10 + (i % 4) * 4,
  spd: 220 + (i % 5) * 45,
}));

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
function label(s, x, y, c = '#dceaff', size = 14, weight = 700) {
  ctx.fillStyle = c;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(s, x, y);
}
function glowCircle(x, y, r, color, alpha = 0.25) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function roundRect(x, y, w, h, r, fill, stroke = '') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
}

function streets(now) {
  const pulse = reduced.matches ? 0.5 : (Math.sin(now / 1200) + 1) / 2;

  // Deep midnight gradient ground
  const bg = ctx.createLinearGradient(0, 0, 0, 560);
  bg.addColorStop(0, '#050914');
  bg.addColorStop(0.5, '#091120');
  bg.addColorStop(1, '#060c18');
  rect(0, 0, 760, 560, bg);

  // Subtle paved plaza tiles with wet specular sheen
  for (let x = 0; x < 760; x += 24) {
    for (let y = 0; y < 560; y += 24) {
      const checker = (x + y) % 48 === 0;
      rect(x, y, 23, 23, checker ? '#0d1726' : '#101d2e');
      if ((x * 3 + y * 7) % 11 === 0) rect(x + 2, y + 2, 19, 1, '#1b3149');
    }
  }

  // Main cyberpunk boulevard (horizontal + vertical crossroads)
  rect(0, 212, 760, 66, '#050a12');
  rect(328, 0, 104, 560, '#050a12');

  // Wet asphalt neon puddle reflections along intersection
  glowCircle(180, 235, 90, '#64f6ef', 0.12);
  glowCircle(580, 235, 90, '#76aaff', 0.12);
  glowCircle(180, 265, 80, '#ffd166', 0.08);
  glowCircle(580, 265, 80, '#ff66bc', 0.1);
  glowCircle(380, 480, 70, '#9af5b6', 0.08);

  // Sidewalk beveled curbs with glowing neon trim
  rect(0, 210, 760, 4, '#234254');
  rect(0, 276, 760, 4, '#234254');
  rect(326, 0, 4, 560, '#234254');
  rect(430, 0, 4, 560, '#234254');
  line(0, 214, 760, 214, '#4fd8e066', 1.5);
  line(0, 276, 760, 276, '#4fd8e066', 1.5);
  line(330, 0, 330, 560, '#4fd8e066', 1.5);
  line(430, 0, 430, 560, '#4fd8e066', 1.5);

  // Amber dashed centerlines
  for (let x = 10; x < 760; x += 42) {
    if (x > 315 && x < 435) continue;
    rect(x, 243, 22, 3, '#c89b3c');
  }
  for (let y = 10; y < 560; y += 42) {
    if (y > 200 && y < 285) continue;
    rect(378, y, 3, 20, '#c89b3c');
  }

  // Neon-accented zebra crosswalks at all 4 sides of the central intersection
  for (let i = 0; i < 6; i++) {
    rect(300, 220 + i * 9, 22, 4, '#7d98ab');
    rect(438, 220 + i * 9, 22, 4, '#7d98ab');
    rect(338 + i * 15, 184, 8, 20, '#7d98ab');
    rect(338 + i * 15, 286, 8, 20, '#7d98ab');
  }

  // Central holographic plaza emblem in the intersection
  ctx.save();
  ctx.strokeStyle = '#64f6ef30';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(380, 245, 24, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(380, 245, 14, 0, Math.PI * 2); ctx.stroke();
  label('GRID', 380, 248, '#64f6ef55', 8, 800);
  ctx.restore();

  // Holographic vending kiosks & street terminals
  const kiosks = [
    [34, 322, '#64f6ef', '#ff66bc'],
    [704, 88, '#76aaff', '#64f6ef'],
    [296, 76, '#ffd166', '#64f6ef'],
    [454, 358, '#ff66bc', '#76aaff'],
  ];
  for (const [x, y, c1, c2] of kiosks) {
    rect(x - 2, y + 26, 26, 6, '#030710aa');
    rect(x, y, 22, 28, '#172738');
    rect(x + 2, y + 2, 18, 2, c1);
    rect(x + 3, y + 6, 16, 12, '#091826');
    rect(x + 5, y + 8, 12, 3, c1);
    rect(x + 5, y + 13, 8, 2, c2);
    rect(x + 5, y + 21, 12, 4, '#0c1522');
    glowCircle(x + 11, y + 14, 24, c1, 0.14);
  }

  // Cyber-planters & benches
  for (const [x, y] of [[68, 466], [646, 466], [42, 86]]) {
    rect(x, y + 10, 48, 5, '#030710aa');
    rect(x, y, 46, 12, '#1c3040');
    rect(x + 2, y + 1, 42, 2, '#64f6ef55');
    rect(x + 4, y - 5, 38, 7, '#1b473d');
    rect(x + 8, y - 8, 10, 5, '#2b6e5b');
    rect(x + 24, y - 9, 12, 6, '#235e4f');
  }

  // Atmospheric streetlamps with volumetric glow pools
  for (const x of [42, 310, 450, 720]) {
    for (const y of [196, 464]) {
      rect(x - 2, y - 30, 4, 30, '#3a5366');
      rect(x - 10, y - 32, 20, 4, '#243a4a');
      rect(x - 8, y - 29, 16, 2, '#9bfcf5');
      glowCircle(x, y - 28, 18, '#64f6ef', 0.25 + pulse * 0.1);
      glowCircle(x, y + 4, 34, '#64f6ef', 0.1);
    }
  }

  // District road stencils
  label('NIGHT MARKET  //  DISTRICT 01', 180, 534, '#56788e', 10, 700);
  label('SIGNAL WALK  //  EAST', 580, 534, '#56788e', 10, 700);
  label('01', 380, 126, '#1a3245', 34, 800);
  label('02', 380, 392, '#1a3245', 34, 800);
}

function building(id, now) {
  const [x, y] = homes[id];
  const c = colors[id];
  const pulse = reduced.matches ? 0.6 : (Math.sin(now / 900 + x) + 1) / 2;

  if (id === 'chatgpt') {
    // Code Studio — sleek boutique neon storefront (compact footprint matching navigation.mjs)
    rect(x - 44, y - 22, 88, 10, '#02060ecc');
    glowCircle(x, y - 42, 52, c, 0.14);
    rect(x - 40, y - 72, 80, 50, '#102124');
    // 2.5D roof ledge
    rect(x - 42, y - 75, 84, 5, '#1d3a3c');
    rect(x - 40, y - 72, 80, 2, c);
    // Shuttered storefront screen
    rect(x - 32, y - 58, 64, 28, '#061215');
    line(x - 32, y - 58, x + 32, y - 58, c + '88', 1);
    line(x - 32, y - 30, x + 32, y - 30, c + '88', 1);
    for (let sy = y - 54; sy < y - 32; sy += 4) line(x - 30, sy, x + 30, sy, '#9af5b612', 1);
    label('CODE STUDIO', x, y - 61, c, 8, 800);
    label('</>', x, y - 40, c + 'cc', 13, 800);
    // Subtle entry mat
    rect(x - 14, y - 22, 28, 3, c + '55');
    return;
  }

  const h = id === 'glitch' ? 114 : id === 'nova' ? 104 : 84;
  // Ground shadow & neon puddle under facade
  rect(x - 102, y - 22, 212, 18, '#02060edd');
  glowCircle(x, y - 14, 95, c, id === 'nova' ? 0.08 : 0.16);

  // Main tower body + 2.5D right bevel face
  const bodyGrad = ctx.createLinearGradient(x - 90, y - h - 30, x + 90, y - 14);
  bodyGrad.addColorStop(0, '#0f1c2e');
  bodyGrad.addColorStop(1, '#09121f');
  rect(x - 90, y - h - 28, 180, h + 14, bodyGrad);

  // Right depth face
  ctx.fillStyle = '#182b3f';
  ctx.beginPath();
  ctx.moveTo(x + 90, y - h - 28);
  ctx.lineTo(x + 102, y - h - 38);
  ctx.lineTo(x + 102, y - 24);
  ctx.lineTo(x + 90, y - 14);
  ctx.closePath();
  ctx.fill();

  // Top roof deck
  ctx.fillStyle = '#20384e';
  ctx.beginPath();
  ctx.moveTo(x - 90, y - h - 28);
  ctx.lineTo(x - 78, y - h - 38);
  ctx.lineTo(x + 102, y - h - 38);
  ctx.lineTo(x + 90, y - h - 28);
  ctx.closePath();
  ctx.fill();

  // Neon vertical accent rails
  rect(x - 90, y - h - 28, 3, h + 14, c);
  rect(x + 87, y - h - 28, 2, h + 14, c + '88');
  line(x - 90, y - h - 28, x + 90, y - h - 28, c, 2);

  // Illuminated window matrix with depth
  const rows = Math.floor((h - 46) / 14);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < 8; i++) {
      const wx = x - 76 + i * 20;
      const wy = y - h - 18 + j * 14;
      const lit = (i * 5 + j * 3 + x) % 5 < 2;
      const accent = (i + j) % 7 === 0;
      rect(wx, wy, 12, 6, lit ? (accent ? '#ffffffcc' : c + 'bb') : '#16273b');
      if (lit) rect(wx, wy + 5, 12, 1, c);
    }
  }

  // Architectural rooftop features unique to each tower
  if (id === 'glitch') {
    // Command Spire: penthouse deck + telemetry mast + blinking beacon
    rect(x - 36, y - h - 54, 72, 18, '#142a3d');
    rect(x - 32, y - h - 50, 64, 5, '#64f6ef55');
    line(x, y - h - 54, x, y - h - 74, '#95b9cc', 2);
    line(x - 16, y - h - 54, x - 16, y - h - 66, '#64f6ef99', 1.5);
    glowCircle(x, y - h - 75, 12, '#64f6ef', 0.35 + pulse * 0.45);
    rect(x - 2, y - h - 77, 4, 4, '#ffffff');
  } else if (id === 'gemini') {
    // Data Forge: twin compute cores + glowing conduit pipes
    for (let i = 0; i < 3; i++) {
      const cx = x - 64 + i * 48;
      rect(cx, y - h - 52, 32, 16, '#1a2f44');
      rect(cx + 3, y - h - 49, 26, 3, c);
      rect(cx + 5, y - h - 43, 22, 4, `rgba(118,170,255,${0.35 + pulse * 0.45})`);
    }
  } else if (id === 'nova') {
    // Signal Tower: broadcast mast + dish + subtle dormant arcs
    line(x, y - h - 38, x, y - h - 70, c, 2.5);
    ctx.strokeStyle = c + '77';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x, y - h - 58, 14, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - h - 64, 22, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    rect(x - 2, y - h - 72, 4, 4, c);
  } else if (id === 'edward') {
    // The Overlook: golden command terrace + landing pad marker
    rect(x - 68, y - h - 52, 136, 16, '#1f333a');
    for (let i = 0; i < 6; i++) rect(x - 58 + i * 21, y - h - 48, 13, 5, '#ffd166aa');
    rect(x - 68, y - h - 54, 136, 2, c);
  }

  // Holographic marquee sign with crisp framing
  roundRect(x - 80, y - 68, 160, 21, 3, '#040a12ee', c + 'bb');
  label(sectors[id].toUpperCase(), x, y - 54, c, 10, 800);

  // Glowing entry portal
  rect(x - 40, y - 42, 80, 28, '#050d17');
  rect(x - 38, y - 40, 76, 3, c);
  rect(x - 14, y - 34, 28, 20, '#13283a');
  rect(x - 11, y - 31, 22, 17, c + '33');
  line(x - 90, y - 14, x + 90, y - 14, c, 2);

  // Illuminated plaza chevron strips in front of entrance
  for (let i = 0; i < 5; i++) rect(x - 60 + i * 29, y + 8, 18, 2, c + '45');
}

function figure(p, id, state, chief = false, needsAnswer = false) {
  const [x, y] = p;
  const c = colors[id];
  const a = agents[id];
  const walking = chief ? playerWalking : a?.walking;
  const facing = chief ? playerFacing : (a?.facing || 1);
  const dormant = state === 'dormant' || state === 'not connected';
  const stride = walking && !reduced.matches ? Math.sin(last / 85) * 5 : 0;
  const bob = !walking && !dormant && !reduced.matches ? Math.sin(last / 480 + x) * 1.2 : 0;

  ctx.save();
  ctx.globalAlpha = dormant ? 0.55 : 1;

  // Ground shadow + subtle under-glow ring for active agents
  if (!dormant) glowCircle(x, y + 2, 18, c, chief ? 0.22 : 0.16);
  ctx.fillStyle = '#020611cc';
  ctx.beginPath(); ctx.ellipse(x, y + 3, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();

  // Legs (cyber boots)
  rect(x - 6, y - 12 + stride, 5, 13, '#2d4459');
  rect(x + 1, y - 12 - stride, 5, 13, '#2d4459');
  rect(x - 6, y - 2 + stride, 5, 3, c + '99');
  rect(x + 1, y - 2 - stride, 5, 3, c + '99');

  // Torso / cyberpunk jacket
  const ty = y - 28 + bob;
  rect(x - 10, ty, 20, 17, id === 'edward' ? '#2c2718' : id === 'nova' ? '#331c2e' : '#1b2f45');
  // Jacket lapels & neon shoulder trim
  rect(x - 10, ty, 3, 15, c);
  rect(x + 7, ty, 3, 15, c);
  rect(x - 5, ty + 3, 10, 11, '#0e1b2a');
  rect(x - 2, ty + 6, 4, 4, c); // chest core badge

  // Head + visor / hood
  const hy = y - 42 + bob;
  rect(x - 7, hy, 14, 13, id === 'nova' ? '#c87b68' : '#c6d4dc');
  // Hair / hood top
  rect(x - 8, hy - 3, 16, 6, id === 'edward' ? '#2c2419' : '#111b2a');
  // Glowing directional cyber-visor
  const vx = facing >= 0 ? x - 3 : x - 7;
  rect(vx, hy + 4, 10, 4, c);
  rect(vx + 2, hy + 5, 6, 1.5, '#ffffffcc');

  // Holographic datapad when actively working or delegating
  if ((state === 'running' || state === 'delegating') && !walking) {
    const px = facing >= 0 ? x + 13 : x - 29;
    roundRect(px, ty + 1, 16, 12, 2, '#0c2938ee', c);
    rect(px + 3, ty + 4, 10, 2, c);
    rect(px + 3, ty + 8, 7, 1.5, '#ffffffaa');
    glowCircle(px + 8, ty + 7, 16, c, 0.22);
  }

  // Floating gold '?' beacon when an agent needs The Chief's answer
  if (needsAnswer) {
    const qBob = reduced.matches ? 0 : Math.sin(last / 210) * 3.5;
    glowCircle(x, hy - 14 + qBob, 18, '#ffd166', 0.35);
    roundRect(x - 11, hy - 24 + qBob, 22, 18, 5, '#ffd166', '#fff5cc');
    label('?', x, hy - 11 + qBob, '#080d1b', 13, 800);
  }

  // Crisp pill nameplate with status indicator dot
  roundRect(x - 54, y + 9, 108, 28, 6, '#060e1be8', needsAnswer ? '#ffd166' : c + '55');
  const dotColor = needsAnswer ? '#ffd166' : state === 'delegating' ? '#76aaff' : dormant ? '#64788a' : c;
  ctx.fillStyle = dotColor;
  ctx.beginPath(); ctx.arc(x - 44, y + 20, 3, 0, Math.PI * 2); ctx.fill();
  label(names[id], x + 3, y + 22, c, 10, 700);
  label(chief ? 'YOU' : state, x + 3, y + 33, needsAnswer ? '#ffd166' : '#9fb4cb', 9, 600);
  ctx.restore();
}

function drawRain(dt) {
  if (reduced.matches) return;
  ctx.save();
  ctx.strokeStyle = '#79d8f522';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const drop of rain) {
    drop.y += drop.spd * dt;
    drop.x -= drop.spd * dt * 0.18;
    if (drop.y > 560) { drop.y = -drop.len; drop.x = (drop.x + 760) % 760; }
    if (drop.x < 0) drop.x += 760;
    ctx.moveTo(drop.x, drop.y);
    ctx.lineTo(drop.x - 2, drop.y + drop.len);
  }
  ctx.stroke();
  ctx.restore();
}

let playerPath = [], playerWalking = false;
function follow(p, path, dt, onFace) {
  if (!path.length) return false;
  if (onFace && Math.abs(path[0][0] - p[0]) > 1) onFace(path[0][0] >= p[0] ? 1 : -1);
  if (move(p, path[0], dt)) path.shift();
  return path.length > 0;
}

function move(p, t, dt) {
  const dx = t[0] - p[0], dy = t[1] - p[1], d = Math.hypot(dx, dy);
  if (d < 1 || reduced.matches || d <= dt * 155) { p[0] = t[0]; p[1] = t[1]; return true; }
  p[0] += dx / d * dt * 155; p[1] += dy / d * dt * 155;
  return false;
}

function draw(now) {
  const dt = Math.min((now - last) / 1000 || 0, 0.05);
  last = now;
  if (!document.hidden) {
    playerWalking = follow(player, playerPath, dt, f => (playerFacing = f));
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

    streets(now);

    if (playerPath.length) {
      ctx.strokeStyle = '#ffd16688'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(...player); for (const p of playerPath) ctx.lineTo(...p); ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const id of ids) building(id, now);

    const states = {};
    for (const id of ids.slice(1)) {
      states[id] = resolve(id, village, stale ? [] : missions, stale ? null : eventsByMission);
    }

    // Draw live delegation beams between agents (strictly from real delegation notes)
    for (const id of ids.slice(1)) {
      const s = states[id];
      if (!stale && s.delegationTo && agents[s.delegationTo]) {
        const from = agents[id].pos, to = agents[s.delegationTo].pos;
        ctx.save();
        ctx.strokeStyle = '#76aaffcc';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = reduced.matches ? 0 : -(now / 40);
        ctx.beginPath(); ctx.moveTo(from[0], from[1] - 20); ctx.lineTo(to[0], to[1] - 20); ctx.stroke();
        ctx.restore();
      }
    }

    // Depth-sort characters by Y so foreground sprites overlap cleanly
    const drawList = [{ id: 'edward', pos: player, chief: true, state: '', needsAnswer: false }];
    for (const id of ids.slice(1)) {
      const a = agents[id], s = states[id], h = homes[s.slot];
      const offset = s.slot === 'edward' ? (id === 'glitch' ? 75 : 125) : s.slot !== id ? -45 : 0;
      const want = [h[0] + offset, h[1]];
      if (a.want.join() !== want.join()) { a.want = want; a.path = route(a.pos, want); }
      if (stale || !village || (!token && missions === null) || s.status === 'dormant' || s.status === 'not connected' || s.status === 'unknown') {
        a.pos = want.slice(); a.path = []; a.walking = false;
      } else {
        a.walking = follow(a.pos, a.path || [], dt, f => (a.facing = f));
      }
      drawList.push({
        id,
        pos: a.pos,
        chief: false,
        state: id === 'chatgpt' ? s.status : stale ? 'unverified' : s.status,
        needsAnswer: !stale && s.needsAnswer,
      });
    }

    drawList.sort((a, b) => a.pos[1] - b.pos[1]);
    for (const item of drawList) figure(item.pos, item.id, item.state, item.chief, item.needsAnswer);

    if (playerPath.length) {
      glowCircle(destination[0], destination[1], 16, '#ffd166', 0.25);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(...destination, 9, 0, Math.PI * 2); ctx.stroke();
    }

    drawRain(dt);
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
