// Grid comms panel — Work Order 001 frontend, built to the chat spec.
//
// Talks to the Grid Gateway (gateway/src/index.mjs):
//   POST /missions, GET /missions, GET /missions/:id/events,
//   POST /missions/:id/events  (mission_answer / mission_cancelled from here)
//
// The gateway URL and Edward's user token live in localStorage under
// grid_gateway_url / grid_user_token (spec §5/§7). The token is only ever
// sent as an Authorization header to the gateway Edward configured — it is
// never embedded in this file or in the repo. window.GRID_GATEWAY_URL from
// comms-config.js is used as a fallback URL when localStorage has none.
//
// The panel prepends a full-width "04 // SECURE COMMS" section to
// .grid-layout and leaves the existing district/dossier/mission/feed panels
// untouched. All dynamic text is rendered with textContent.
(() => {
  const mount = document.querySelector('.grid-layout');
  if (!mount) return;

  const LS_URL = 'grid_gateway_url';
  const LS_TOKEN = 'grid_user_token';
  const POLL_MS = 15000;

  const EVENT_LABELS = {
    mission_created: 'MISSION FILED',
    mission_queued: 'QUEUED',
    mission_started: 'WORK STARTED',
    mission_progress: 'PROGRESS',
    mission_note: 'NOTE',
    mission_question: 'QUESTION FOR YOU',
    mission_answer: 'YOUR ANSWER',
    mission_result: 'RESULT',
    mission_completed: 'COMPLETED',
    mission_failed: 'FAILED',
    mission_cancelled: 'CANCELLED',
  };
  const ACTIVE = ['queued', 'running'];

  // --- Static skeleton (static strings only; dynamic data uses textContent)
  const panel = document.createElement('section');
  panel.id = 'grid-comms';
  panel.className = 'cyber-panel grid-comms';
  panel.setAttribute('aria-label', 'Secure comms');
  panel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title-group">
        <span class="panel-code">04 //</span>
        <h2 class="panel-title">SECURE COMMS</h2>
      </div>
      <span class="gc-status mono-meta" role="status" aria-live="polite">Locked</span>
    </div>

    <form class="gc-unlock">
      <label>Gateway URL
        <input class="gc-url" type="url" inputmode="url" autocomplete="off"
               placeholder="https://grid-gateway.example.workers.dev">
      </label>
      <label>Chief access key
        <input class="gc-key" type="password" autocomplete="off" required>
      </label>
      <button class="cyber-btn" type="submit">UNLOCK</button>
      <p class="gc-error" role="alert" hidden></p>
    </form>

    <div class="gc-private" hidden>
      <div class="gc-toolbar">
        <button type="button" class="cyber-btn cyber-btn--sm gc-sync">SYNC</button>
        <button type="button" class="cyber-btn cyber-btn--sm gc-lock">LOCK</button>
      </div>

      <form class="gc-submit">
        <label>Send to
          <select class="gc-target">
            <option value="glitch">The Director (Glitch)</option>
            <option value="gemini">Gemini via the Director</option>
            <option value="nova">Nova (delivers when she wakes)</option>
            <option value="nova">Nova (delivers when she wakes)</option>
          </select>
        </label>
        <label>Mission title
          <input class="gc-title" type="text" required maxlength="200" autocomplete="off"
                 placeholder="e.g. Summarise the village">
        </label>
        <label>Mission brief
          <textarea class="gc-prompt" required maxlength="8000" rows="4"
                    placeholder="What should the team do?"></textarea>
        </label>
        <button class="cyber-btn" type="submit">DISPATCH MISSION</button>
      </form>

      <div class="gc-missions" role="list" aria-label="Missions"></div>

      <div class="gc-thread-wrap">
        <h3 class="gc-thread-title">MISSION THREAD</h3>
        <div class="gc-thread" aria-label="Mission thread"></div>
        <form class="gc-answer" hidden>
          <label>Your answer
            <textarea class="gc-answer-text" maxlength="8000" rows="3"></textarea>
          </label>
          <div class="gc-answer-actions">
            <button class="cyber-btn cyber-btn--sm" type="submit">SEND ANSWER</button>
            <button class="cyber-btn cyber-btn--sm gc-cancel" type="button">CANCEL MISSION</button>
          </div>
        </form>
      </div>
    </div>`;
  mount.prepend(panel);

  const $ = (s) => panel.querySelector(s);
  const statusEl = $('.gc-status');
  const unlockForm = $('.gc-unlock');
  const urlInput = $('.gc-url');
  const keyInput = $('.gc-key');
  const errorEl = $('.gc-error');
  const priv = $('.gc-private');
  const submitForm = $('.gc-submit');
  const missionsEl = $('.gc-missions');
  const threadEl = $('.gc-thread');
  const answerForm = $('.gc-answer');

  // --- State -----------------------------------------------------------------
  let gatewayUrl = '';
  let token = '';
  let missions = [];
  let selectedId = '';
  let busy = false;
  let timer = null;

  const say = (s) => { statusEl.textContent = s; };
  const showError = (msg) => {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  };

  function storedUrl() {
    return (localStorage.getItem(LS_URL) || window.GRID_GATEWAY_URL || '').replace(/\/+$/, '');
  }

  async function api(path, method = 'GET', data) {
    if (!gatewayUrl) throw new Error('Gateway URL not configured');
    const res = await fetch(gatewayUrl + path, {
      method,
      headers: {
        'Authorization': 'Bearer ' + token,
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
    });
    let body = null;
    try { body = await res.json(); } catch { /* leave null */ }
    if (!res.ok) throw new Error(`${res.status}: ${(body && body.error) || 'Request failed'}`);
    return body;
  }

  // --- Rendering ---------------------------------------------------------------
  function payloadText(payload) {
    if (!payload || typeof payload !== 'object') return '';
    if (typeof payload.text === 'string') return payload.text;
    if (typeof payload.summary === 'string') return payload.summary;
    if (typeof payload.error === 'string') return payload.error;
    if (typeof payload.result === 'string') return payload.result;
    return JSON.stringify(payload, null, 2);
  }

  function renderMissions() {
    missionsEl.replaceChildren();
    if (!missions.length) {
      const p = document.createElement('p');
      p.className = 'gc-empty';
      p.textContent = 'No missions yet. Dispatch the first one above.';
      missionsEl.append(p);
      return;
    }
    for (const m of missions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gc-mission' + (m.id === selectedId ? ' is-selected' : '');
      btn.setAttribute('role', 'listitem');
      const title = document.createElement('span');
      title.className = 'gc-mission-title';
      title.textContent = m.title || '(untitled mission)';
      const pill = document.createElement('span');
      pill.className = 'gc-pill gc-pill--' + m.status;
      pill.textContent = m.status.toUpperCase();
      const meta = document.createElement('span');
      meta.className = 'gc-mission-meta mono-meta';
      meta.textContent = `${(m.target || 'glitch').toUpperCase()} · ${new Date(m.created_at).toLocaleString()}`;
      btn.append(title, pill, meta);
      btn.addEventListener('click', () => { selectedId = m.id; renderMissions(); refreshThread(); });
      missionsEl.append(btn);
    }
  }

  function renderThread(mission, events) {
    threadEl.replaceChildren();
    if (!mission) {
      threadEl.textContent = 'Select a mission to see its thread.';
      answerForm.hidden = true;
      return;
    }
    for (const e of events) {
      const article = document.createElement('article');
      article.className = 'gc-event gc-event--' + e.type;
      const head = document.createElement('strong');
      head.textContent = `${EVENT_LABELS[e.type] || e.type} · ${String(e.actor).toUpperCase()}`;
      const time = document.createElement('small');
      time.textContent = new Date(e.created_at).toLocaleString();
      const body = document.createElement('p');
      body.textContent = e.type === 'mission_created'
        ? (e.payload && e.payload.prompt) || ''
        : payloadText(e.payload);
      article.append(head, time, body);
      threadEl.append(article);
    }
    if (mission.result) {
      const article = document.createElement('article');
      article.className = 'gc-event gc-event--mission_result';
      const head = document.createElement('strong');
      head.textContent = 'FINAL RESULT';
      const body = document.createElement('p');
      body.textContent = payloadText(mission.result);
      article.append(head, body);
      threadEl.append(article);
    }
    answerForm.hidden = !ACTIVE.includes(mission.status);
  }

  // --- Sync / polling -----------------------------------------------------------
  async function refreshList() {
    const data = await api('/missions');
    missions = data.missions || [];
    if (!missions.some((m) => m.id === selectedId)) selectedId = missions[0] ? missions[0].id : '';
    renderMissions();
  }

  async function refreshThread() {
    if (!selectedId) { renderThread(null, []); return; }
    const data = await api(`/missions/${selectedId}/events`);
    const mission = missions.find((m) => m.id === selectedId);
    if (mission) mission.status = data.status;
    renderMissions();
    renderThread(mission || { status: data.status, result: null }, data.events || []);
  }

  async function refresh() {
    if (!token || busy || document.hidden) return;
    busy = true;
    try {
      await refreshList();
      await refreshThread();
      say('Private channel · synced ' + new Date().toLocaleTimeString());
    } catch (e) {
      if (String(e.message).startsWith('401:')) { lock(); showError('Access key rejected. Unlock again.'); }
      else say('Sync failed; shown data may be stale. ' + e.message);
    } finally {
      busy = false;
    }
  }

  function selectedActive() {
    const m = missions.find((x) => x.id === selectedId);
    return m && ACTIVE.includes(m.status);
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!token || document.hidden) return;
    timer = setTimeout(async () => {
      // Spec: poll while a mission is queued/running; otherwise stay quiet
      // (manual SYNC still works).
      if (selectedActive() || missions.some((m) => ACTIVE.includes(m.status))) await refresh();
      schedule();
    }, POLL_MS);
  }

  // --- Lock / unlock -------------------------------------------------------------
  function lock() {
    token = '';
    localStorage.removeItem(LS_TOKEN);
    missions = [];
    selectedId = '';
    clearTimeout(timer);
    timer = null;
    priv.hidden = true;
    unlockForm.hidden = false;
    unlockForm.reset();
    urlInput.value = storedUrl();
    missionsEl.replaceChildren();
    threadEl.replaceChildren();
    say('Locked');
  }

  unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    gatewayUrl = (urlInput.value.trim() || storedUrl()).replace(/\/+$/, '');
    token = keyInput.value.trim();
    if (!gatewayUrl || !token) { showError('Enter the gateway URL and your access key.'); return; }
    try {
      await api('/missions'); // validates URL + token before we persist them
      localStorage.setItem(LS_URL, gatewayUrl);
      localStorage.setItem(LS_TOKEN, token);
      unlockForm.hidden = true;
      priv.hidden = false;
      say('Unlocked');
      await refresh();
      schedule();
    } catch (err) {
      token = '';
      showError('Unlock failed. ' + err.message);
    }
  });

  $('.gc-lock').addEventListener('click', lock);
  $('.gc-sync').addEventListener('click', refresh);

  // --- Mission submit / answer / cancel -------------------------------------------
  submitForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!token || busy) return;
    const title = $('.gc-title').value.trim();
    const prompt = $('.gc-prompt').value.trim();
    const target = $('.gc-target').value;
    if (!title || !prompt) return;
    busy = true;
    try {
      const data = await api('/missions', 'POST', { title, prompt, target });
      selectedId = data.mission.id;
      submitForm.reset();
      say('Mission dispatched · ' + data.mission.status.toUpperCase());
      await refresh();
      schedule();
    } catch (err) {
      say('Dispatch failed. ' + err.message);
    } finally {
      busy = false;
    }
  });

  async function postEvent(type, payload) {
    if (!token || busy || !selectedId) return;
    busy = true;
    try {
      await api(`/missions/${selectedId}/events`, 'POST', { type, actor: 'user', payload });
      await refresh();
      schedule();
    } catch (err) {
      say('Send failed. ' + err.message);
    } finally {
      busy = false;
    }
  }

  answerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('.gc-answer-text').value.trim();
    if (!text) return;
    $('.gc-answer-text').value = '';
    postEvent('mission_answer', { text });
  });

  $('.gc-cancel').addEventListener('click', () => {
    if (confirm('Cancel this mission? This does not interrupt external work already running.')) {
      postEvent('mission_cancelled', { reason: 'Cancelled by Chief' });
    }
  });

  // Preselect the recipient when a district building is tapped (INSTALL.md).
  document.querySelector('#district-stage')?.addEventListener('click', (e) => {
    const id = e.target.closest('[data-villager-id]')?.dataset.villagerId;
    if (id === 'glitch' || id === 'gemini' || id === 'nova') $('.gc-target').value = id;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(timer); timer = null; }
    else if (token) { refresh(); schedule(); }
  });

  // --- Boot: restore a saved unlock ------------------------------------------------
  urlInput.value = storedUrl();
  const savedToken = localStorage.getItem(LS_TOKEN);
  if (savedToken && storedUrl()) {
    gatewayUrl = storedUrl();
    token = savedToken;
    (async () => {
      try {
        await refreshList();
        await refreshThread();
        unlockForm.hidden = true;
        priv.hidden = false;
        say('Private channel · synced ' + new Date().toLocaleTimeString());
        schedule();
      } catch {
        lock(); // stale key/URL: fall back to the unlock form
      }
    })();
  }
})();
