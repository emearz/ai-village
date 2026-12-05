(function () {
  'use strict';

  var SEED_SNAPSHOT = {
    feed: [
      {
        from: 'edward',
        status: 'in-progress',
        text: 'The Chief ordered the village built: Antigravity builds it, The Director writes all the prompts, cyberpunk theme, must work on his phone.',
        time: '2026-12-05T15:00:00-06:00',
        to: 'glitch'
      },
      {
        from: 'glitch',
        status: 'done',
        text: "The Director checked the village video's source site (TristenOBrien.ai): the village prompts are locked behind an email signup. The Chief decided to build without them.",
        time: '2026-12-05T14:56:00-06:00',
        to: 'gemini'
      },
      {
        from: 'glitch',
        status: 'done',
        text: 'First live orchestrator test logged in the AI Team shared Doc — the assign, wake, work, return loop is on the record.',
        time: '2026-12-05T14:55:00-06:00',
        to: 'gemini'
      },
      {
        from: 'gemini',
        status: 'done',
        text: 'Gemini returned its first dispatched piece: a 5-point feature list for a family grocery app. Hardest part, per Gemini: real-time sync with offline conflict resolution.',
        time: '2026-12-05T14:53:00-06:00',
        to: 'glitch'
      },
      {
        from: 'glitch',
        status: 'done',
        text: 'The Director dispatched a test job to Gemini via API. Gemini was not running — the call woke it, it did the piece and sent it back. The Chief never touched anything.',
        time: '2026-12-05T14:53:00-06:00',
        to: 'gemini'
      },
      {
        from: 'edward',
        status: 'done',
        text: 'The Chief created his first ChatGPT Dot and named her Nova. She looks a lot like The Director.',
        time: '2026-12-05T14:52:00-06:00',
        to: 'nova'
      }
    ],
    latestMission: {
      chain: ['edward', 'glitch', 'gemini', 'glitch'],
      summary: 'The Chief asked whether The Director could wake another AI and get work back without him. The Director dispatched Gemini, Gemini answered, The Director verified and logged it. Loop proven, cloud-only, PC not involved.',
      title: 'Mission 001 — First Contact'
    },
    updated: '2026-12-05T15:00:00-06:00',
    village: 'THE GRID — Cyberpunk AI Village',
    villagers: [
      {
        currentJob: 'Directed the village to be built',
        id: 'edward',
        name: 'The Chief',
        reachable: "He's the human. Everyone reports to him.",
        role: 'Chief Human',
        sector: 'The Overlook',
        status: 'online',
        statusLabel: 'In charge'
      },
      {
        currentJob: 'Wrote the village build brief; coordinating the team',
        id: 'glitch',
        name: 'The Director',
        reachable: 'The Chief talks to The Director; The Director dispatches everyone else.',
        role: 'Director / Chief of Staff (Muse)',
        sector: 'Command Spire',
        status: 'online',
        statusLabel: 'Online — directing'
      },
      {
        currentJob: 'Idle — last job completed Dec 5',
        id: 'gemini',
        name: 'Gemini',
        reachable: 'The Director reaches Gemini directly through its API. The call itself wakes it.',
        role: 'Cloud worker (Google Gemini)',
        sector: 'Data Forge',
        status: 'standby',
        statusLabel: 'Standby — wakes on dispatch'
      },
      {
        currentJob: 'None yet',
        id: 'nova',
        name: 'Nova',
        reachable: "Lives inside The Chief's ChatGPT. The Chief created her on Dec 5, 2026.",
        role: 'ChatGPT Dot',
        sector: 'Signal Tower',
        status: 'dormant',
        statusLabel: 'Dormant — wakes when The Chief opens ChatGPT'
      }
    ]
  };

  var OFFLINE_VILLAGER_SHELL = [
    {
      id: 'edward',
      name: 'The Chief',
      role: 'Chief Human',
      sector: 'The Overlook',
      status: 'offline',
      statusLabel: 'Signal lost',
      currentJob: 'Feed offline',
      reachable: 'Reconnect to village.json'
    },
    {
      id: 'glitch',
      name: 'The Director',
      role: 'Director / Chief of Staff (Muse)',
      sector: 'Command Spire',
      status: 'offline',
      statusLabel: 'Signal lost',
      currentJob: 'Feed offline',
      reachable: 'Reconnect to village.json'
    },
    {
      id: 'gemini',
      name: 'Gemini',
      role: 'Cloud worker (Google Gemini)',
      sector: 'Data Forge',
      status: 'offline',
      statusLabel: 'Signal lost',
      currentJob: 'Feed offline',
      reachable: 'Reconnect to village.json'
    },
    {
      id: 'nova',
      name: 'Nova',
      role: 'ChatGPT Dot',
      sector: 'Signal Tower',
      status: 'offline',
      statusLabel: 'Signal lost',
      currentJob: 'Feed offline',
      reachable: 'Reconnect to village.json'
    }
  ];

  var state = {
    data: null,
    sortedFeed: [],
    signature: null,
    mode: 'loading',
    selectedVillagerId: 'glitch',
    selectedFeedKey: null,
    lastFetchAt: null
  };

  var listeners = [];
  var isFetching = false;
  var pollTimerId = null;

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function onUpdate(fn) {
    if (typeof fn !== 'function') {
      return;
    }
    if (listeners.indexOf(fn) === -1) {
      listeners.push(fn);
    }
  }

  function notifyUpdate() {
    for (var i = 0; i < listeners.length; i += 1) {
      try {
        listeners[i](state);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('GridApp listener error:', err);
        }
      }
    }
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function sortFeedNewestFirst(feed) {
    if (!Array.isArray(feed)) {
      return [];
    }
    var indexed = [];
    for (var i = 0; i < feed.length; i += 1) {
      var entry = feed[i];
      var ts = entry && entry.time ? Date.parse(entry.time) : NaN;
      indexed.push({
        item: entry,
        index: i,
        ts: ts
      });
    }
    indexed.sort(function (a, b) {
      var aValid = !isNaN(a.ts);
      var bValid = !isNaN(b.ts);
      if (!aValid && !bValid) {
        return a.index - b.index;
      }
      if (!aValid) {
        return 1;
      }
      if (!bValid) {
        return -1;
      }
      var diff = b.ts - a.ts;
      if (diff !== 0) {
        return diff;
      }
      return a.index - b.index;
    });
    var sorted = [];
    for (var j = 0; j < indexed.length; j += 1) {
      sorted.push(indexed[j].item);
    }
    return sorted;
  }

  function formatTimestamp(iso) {
    if (!iso) {
      return '--';
    }
    var ts = Date.parse(iso);
    if (isNaN(ts)) {
      return '--';
    }
    var d = new Date(ts);
    try {
      var datePart = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
      });
      var timePart = d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit'
      });
      return datePart + ', ' + timePart;
    } catch (err) {
      return d.toLocaleString();
    }
  }

  function formatRelativeTime(iso) {
    if (!iso) {
      return '--';
    }
    var ts = Date.parse(iso);
    if (isNaN(ts)) {
      return '--';
    }
    var diffMs = Date.now() - ts;
    if (diffMs < 60000) {
      return 'just now';
    }
    var mins = Math.floor(diffMs / 60000);
    if (mins < 60) {
      return mins + 'm ago';
    }
    var hours = Math.floor(mins / 60);
    if (hours < 24) {
      return hours + 'h ago';
    }
    var days = Math.floor(hours / 24);
    return days + 'd ago';
  }

  function formatFeedTimeLabel(iso) {
    var abs = formatTimestamp(iso);
    if (abs === '--') {
      return '--';
    }
    var rel = formatRelativeTime(iso);
    return abs + ' · ' + rel;
  }

  function updateRelativeTimes() {
    var timeEls = document.querySelectorAll('.feed-time[data-iso]');
    for (var i = 0; i < timeEls.length; i += 1) {
      var el = timeEls[i];
      var iso = el.getAttribute('data-iso');
      el.textContent = formatFeedTimeLabel(iso);
    }
    var detailTimeEls = document.querySelectorAll('.detail-event-time[data-iso]');
    for (var j = 0; j < detailTimeEls.length; j += 1) {
      var detailEl = detailTimeEls[j];
      var detailIso = detailEl.getAttribute('data-iso');
      detailEl.textContent = formatRelativeTime(detailIso);
    }
    var lastUpdatedEl = getEl('last-updated');
    if (lastUpdatedEl && state.data) {
      lastUpdatedEl.textContent = 'Updated: ' + formatTimestamp(state.data.updated);
    }
  }

  function getVillagerById(id) {
    if (!id || !state.data || !Array.isArray(state.data.villagers)) {
      return null;
    }
    for (var i = 0; i < state.data.villagers.length; i += 1) {
      if (state.data.villagers[i] && state.data.villagers[i].id === id) {
        return state.data.villagers[i];
      }
    }
    return null;
  }

  function getLastEventForVillager(id) {
    if (!id || !Array.isArray(state.sortedFeed)) {
      return null;
    }
    for (var i = 0; i < state.sortedFeed.length; i += 1) {
      var item = state.sortedFeed[i];
      if (item && (item.from === id || item.to === id)) {
        return item;
      }
    }
    return null;
  }

  function getFeedKey(entry, index) {
    if (!entry) {
      return String(index || 0);
    }
    return (entry.time || '') + '|' + (entry.from || '') + '|' + (entry.to || '') + '|' + index;
  }

  function setBannerText(banner, message) {
    if (!banner) {
      return;
    }
    var textTarget =
      banner.querySelector('#data-banner-text') ||
      banner.querySelector('#banner-text') ||
      banner.querySelector('#banner-message') ||
      banner.querySelector('.data-banner-text') ||
      banner.querySelector('.banner-text') ||
      banner.querySelector('.banner-message');

    if (textTarget) {
      textTarget.textContent = message;
      return;
    }

    var retryBtn = getEl('banner-retry-btn');
    if (retryBtn && banner.contains(retryBtn)) {
      var msgSpan = document.createElement('span');
      msgSpan.className = 'banner-message';
      msgSpan.textContent = message;
      while (banner.firstChild && banner.firstChild !== retryBtn) {
        banner.removeChild(banner.firstChild);
      }
      banner.insertBefore(msgSpan, retryBtn);
      return;
    }

    banner.textContent = message;
  }

  function setConnectionStatus(mode, badgeText, bannerMessage, showBanner, showRetryBtn, showFeedNotice) {
    var badge = getEl('connection-badge');
    if (badge) {
      badge.setAttribute('data-mode', mode);
      badge.textContent = badgeText;
    }

    var banner = getEl('data-banner');
    if (banner) {
      banner.setAttribute('data-mode', mode);
      if (showBanner) {
        setBannerText(banner, bannerMessage);
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }

    var bannerRetryBtn = getEl('banner-retry-btn');
    if (bannerRetryBtn) {
      bannerRetryBtn.hidden = !showRetryBtn;
    }

    var feedNotice = getEl('feed-offline-notice');
    if (feedNotice) {
      feedNotice.hidden = !showFeedNotice;
    }
  }

  function renderHeader() {
    var titleEl = getEl('village-title');
    var subtitleEl = getEl('village-subtitle');
    var updatedEl = getEl('last-updated');
    var rawTitle = state.data && state.data.village ? String(state.data.village) : 'THE GRID — Cyberpunk AI Village';

    if (rawTitle.indexOf('—') !== -1) {
      var parts = rawTitle.split('—');
      if (titleEl) {
        titleEl.textContent = parts[0].trim();
      }
      if (subtitleEl) {
        subtitleEl.textContent = parts.slice(1).join('—').trim();
      }
    } else {
      if (titleEl) {
        titleEl.textContent = rawTitle;
      }
      if (subtitleEl) {
        subtitleEl.textContent = '';
      }
    }

    if (updatedEl) {
      var updatedVal = state.data ? state.data.updated : null;
      updatedEl.textContent = 'Updated: ' + formatTimestamp(updatedVal);
    }
  }

  function renderVillagers() {
    var cards = document.querySelectorAll('.sector-card[data-villager-id]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var id = card.getAttribute('data-villager-id');
      var v = getVillagerById(id);
      if (!v) {
        continue;
      }

      card.setAttribute('data-status', v.status || 'offline');

      var labelEl = card.querySelector('.sector-label');
      if (labelEl) {
        labelEl.textContent = v.sector || '';
      }

      var nameEl = card.querySelector('.sector-name');
      if (nameEl) {
        nameEl.textContent = v.name || id;
      }

      var statusTextEl = card.querySelector('.status-text');
      if (statusTextEl) {
        statusTextEl.textContent = String(v.status || 'offline').toUpperCase();
      }

      var jobEl = card.querySelector('.sector-job');
      if (jobEl) {
        jobEl.textContent = v.currentJob || 'Idle';
      }
    }
  }

  function renderMission() {
    var titleEl = getEl('mission-title');
    var summaryEl = getEl('mission-summary');
    var chainEl = getEl('mission-chain');
    var mission = state.data ? state.data.latestMission : null;

    if (!mission) {
      if (titleEl) {
        titleEl.textContent = 'Mission telemetry unavailable';
      }
      if (summaryEl) {
        summaryEl.textContent = 'Reconnect to village.json to load the latest mission dispatch chain.';
      }
      if (chainEl) {
        chainEl.textContent = '';
      }
      return;
    }

    if (titleEl) {
      titleEl.textContent = mission.title || 'Latest Mission';
    }
    if (summaryEl) {
      summaryEl.textContent = mission.summary || '';
    }
    if (chainEl) {
      chainEl.textContent = '';
      var chain = Array.isArray(mission.chain) ? mission.chain : [];
      for (var i = 0; i < chain.length; i += 1) {
        if (i > 0) {
          var arrow = document.createElement('span');
          arrow.className = 'mission-arrow';
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '→';
          chainEl.appendChild(arrow);
        }

        var villagerId = chain[i];
        var villager = getVillagerById(villagerId);
        var nodeBtn = document.createElement('button');
        nodeBtn.type = 'button';
        nodeBtn.className = 'mission-node';
        nodeBtn.setAttribute('data-villager-id', villagerId);
        if (villager && villager.status) {
          nodeBtn.setAttribute('data-status', villager.status);
        }
        nodeBtn.textContent = villager && villager.name ? villager.name : villagerId;
        chainEl.appendChild(nodeBtn);
      }
    }
  }

  function renderFeed() {
    var feedListEl = getEl('feed-list');
    var feedCountEl = getEl('feed-count');
    var feed = Array.isArray(state.sortedFeed) ? state.sortedFeed : [];

    if (feedCountEl) {
      feedCountEl.textContent = feed.length + (feed.length === 1 ? ' event' : ' events');
    }

    if (!feedListEl) {
      return;
    }

    feedListEl.textContent = '';

    for (var i = 0; i < feed.length; i += 1) {
      var entry = feed[i];
      if (!entry) {
        continue;
      }

      var key = getFeedKey(entry, i);
      var fromVillager = getVillagerById(entry.from);
      var toVillager = getVillagerById(entry.to);
      var fromName = fromVillager && fromVillager.name ? fromVillager.name : (entry.from || 'Unknown');
      var toName = toVillager && toVillager.name ? toVillager.name : (entry.to || 'Unknown');
      var isSelected = state.selectedFeedKey === key;

      var itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'feed-item';
      if (isSelected) {
        itemBtn.classList.add('is-selected');
      }
      itemBtn.setAttribute('role', 'listitem');
      itemBtn.setAttribute('data-feed-key', key);
      itemBtn.setAttribute('data-from', entry.from || '');
      itemBtn.setAttribute('data-to', entry.to || '');
      itemBtn.setAttribute('data-status', entry.status || '');
      itemBtn.setAttribute('data-time', entry.time || '');
      itemBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      var metaRow = document.createElement('div');
      metaRow.className = 'feed-meta';

      var routeEl = document.createElement('span');
      routeEl.className = 'feed-route';
      routeEl.textContent = fromName + ' → ' + toName;
      metaRow.appendChild(routeEl);

      var statusBadge = document.createElement('span');
      statusBadge.className = 'feed-status-badge';
      statusBadge.setAttribute('data-status', entry.status || '');
      statusBadge.textContent = entry.status || '';
      metaRow.appendChild(statusBadge);

      var timeEl = document.createElement('span');
      timeEl.className = 'feed-time';
      timeEl.setAttribute('data-iso', entry.time || '');
      timeEl.textContent = formatFeedTimeLabel(entry.time);
      metaRow.appendChild(timeEl);

      var bodyEl = document.createElement('p');
      bodyEl.className = 'feed-text';
      bodyEl.textContent = entry.text || '';

      itemBtn.appendChild(metaRow);
      itemBtn.appendChild(bodyEl);
      feedListEl.appendChild(itemBtn);
    }
  }

  function renderAll() {
    renderHeader();
    renderVillagers();
    renderMission();
    renderFeed();
  }

  function setControlsBusy(busy) {
    var ids = ['refresh-btn', 'banner-retry-btn', 'feed-retry-btn'];
    for (var i = 0; i < ids.length; i += 1) {
      var btn = getEl(ids[i]);
      if (!btn) {
        continue;
      }
      btn.disabled = busy;
      if (busy) {
        btn.classList.add('is-loading');
        btn.setAttribute('aria-busy', 'true');
      } else {
        btn.classList.remove('is-loading');
        btn.removeAttribute('aria-busy');
      }
    }
  }

  function handleLoadSuccess(parsed) {
    var sorted = sortFeedNewestFirst(parsed.feed);
    var signature = JSON.stringify(parsed);
    var needsRender = signature !== state.signature || state.mode !== 'live';

    state.data = parsed;
    state.sortedFeed = sorted;
    state.signature = signature;
    state.mode = 'live';
    state.lastFetchAt = Date.now();

    setConnectionStatus('live', 'LIVE · 30s', '', false, false, false);

    if (needsRender) {
      renderAll();
      notifyUpdate();
    } else {
      updateRelativeTimes();
    }
  }

  function handleLoadError() {
    var isFileProtocol = typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'file:';

    if (isFileProtocol && !state.data) {
      var snapshotClone = cloneJson(SEED_SNAPSHOT);
      state.data = snapshotClone;
      state.sortedFeed = sortFeedNewestFirst(snapshotClone.feed);
      state.signature = JSON.stringify(SEED_SNAPSHOT);
      state.mode = 'snapshot';
      state.lastFetchAt = Date.now();

      setConnectionStatus(
        'snapshot',
        'LOCAL SNAPSHOT',
        'LOCAL SNAPSHOT — Viewing embedded seed data because local file fetch is blocked by the browser. Host over HTTP (e.g. GitHub Pages) for live 30s updates.',
        true,
        false,
        false
      );

      renderAll();
      notifyUpdate();
      return;
    }

    if (isFileProtocol && state.mode === 'snapshot') {
      state.lastFetchAt = Date.now();
      updateRelativeTimes();
      notifyUpdate();
      return;
    }

    state.mode = 'offline';
    setConnectionStatus(
      'offline',
      'FEED OFFLINE',
      'FEED OFFLINE — Unable to load village.json. Retrying every 30s.',
      true,
      true,
      true
    );

    if (state.data) {
      updateRelativeTimes();
      notifyUpdate();
      return;
    }

    state.data = {
      village: 'THE GRID — Cyberpunk AI Village',
      updated: null,
      villagers: cloneJson(OFFLINE_VILLAGER_SHELL),
      latestMission: null,
      feed: []
    };
    state.sortedFeed = [];
    state.signature = null;

    renderAll();
    notifyUpdate();
  }

  function loadVillageData(isManual) {
    if (isFetching) {
      return Promise.resolve();
    }
    isFetching = true;
    if (isManual) {
      setControlsBusy(true);
    }

    var url = 'village.json?t=' + Date.now();

    return fetch(url, { cache: 'no-store' })
      .then(function (response) {
        if (!response || !response.ok) {
          throw new Error('Failed to fetch village.json: ' + (response ? response.status : 'no response'));
        }
        return response.json();
      })
      .then(function (parsed) {
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.villagers) || !Array.isArray(parsed.feed)) {
          throw new Error('Invalid village.json schema');
        }
        handleLoadSuccess(parsed);
      })
      .catch(function () {
        handleLoadError();
      })
      .then(function () {
        isFetching = false;
        if (isManual) {
          setControlsBusy(false);
        }
      });
  }

  function bindRetryControls() {
    var ids = ['refresh-btn', 'banner-retry-btn', 'feed-retry-btn'];
    for (var i = 0; i < ids.length; i += 1) {
      var btn = getEl(ids[i]);
      if (btn) {
        btn.addEventListener('click', function () {
          loadVillageData(true);
        });
      }
    }
  }

  function boot() {
    bindRetryControls();
    loadVillageData(false);
    if (pollTimerId === null) {
      pollTimerId = setInterval(function () {
        loadVillageData(false);
      }, 30000);
    }
  }

  window.GridApp = {
    state: state,
    onUpdate: onUpdate,
    notifyUpdate: notifyUpdate,
    loadVillageData: loadVillageData,
    getVillagerById: getVillagerById,
    getLastEventForVillager: getLastEventForVillager,
    getFeedKey: getFeedKey,
    formatTimestamp: formatTimestamp,
    formatRelativeTime: formatRelativeTime,
    updateRelativeTimes: updateRelativeTimes
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

/* =========================================================
   THE GRID — INTERACTIVITY MODULE
   Sector selection, dossier rendering, feed highlighting,
   dynamic SVG conduits, and < 10 min dispatch pulse.
   ========================================================= */
(function (GridApp) {
  'use strict';

  if (!GridApp) {
    return;
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PULSE_WINDOW_MS = 10 * 60 * 1000;
  var PULSE_FUTURE_SKEW_MS = -60000;
  var PULSE_DURATION_MS = 2200;

  var BASE_CONDUITS = [
    { from: 'edward', to: 'glitch', kind: 'primary' },
    { from: 'glitch', to: 'gemini', kind: 'primary' },
    { from: 'glitch', to: 'nova', kind: 'primary' },
    { from: 'edward', to: 'nova', kind: 'secondary-dashed' },
    { from: 'edward', to: 'gemini', kind: 'secondary-faint' }
  ];

  var lastCenters = null;
  var lastStageSize = { width: 0, height: 0 };
  var redrawRafId = null;
  var pulseRafId = null;
  var activePulseSignature = null;
  var pulseStartTime = 0;
  var refreshTimerId = null;
  var stageResizeObserver = null;
  var reducedMotionQuery = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function prefersReducedMotion() {
    if (!reducedMotionQuery && typeof window !== 'undefined' && window.matchMedia) {
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    }
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i += 1) {
        el.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    return el;
  }

  var DISPLAY_NAME_FALLBACK = {
    edward: 'The Chief',
    glitch: 'The Director',
    gemini: 'Gemini',
    nova: 'Nova'
  };

  function getVillagerDisplayName(id) {
    var v = GridApp.getVillagerById(id);
    if (v && v.name) {
      return v.name;
    }
    if (id && DISPLAY_NAME_FALLBACK[id]) {
      return DISPLAY_NAME_FALLBACK[id];
    }
    return id || 'Unknown';
  }

  /* -------------------------------------------------------
     1. Sector Selection & Detail Dossier (#detail-panel)
     ------------------------------------------------------- */
  function syncSectorSelectionUI() {
    var selectedId = GridApp.state.selectedVillagerId;
    var cards = document.querySelectorAll('.sector-card[data-villager-id]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var isSelected = card.getAttribute('data-villager-id') === selectedId;
      card.classList.toggle('is-selected', isSelected);
      card.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }

    var chainNodes = document.querySelectorAll('#mission-chain .mission-node[data-villager-id]');
    for (var j = 0; j < chainNodes.length; j += 1) {
      var node = chainNodes[j];
      var isActive = node.getAttribute('data-villager-id') === selectedId;
      node.classList.toggle('is-active', isActive);
      node.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  function renderDetailLastEvent(container, villagerId) {
    if (!container) {
      return;
    }
    container.textContent = '';

    var ev = GridApp.getLastEventForVillager(villagerId);
    if (!ev) {
      container.textContent = 'No events recorded yet';
      return;
    }

    var metaRow = document.createElement('div');
    metaRow.className = 'detail-event-meta';

    var dateSpan = document.createElement('span');
    dateSpan.className = 'detail-event-date';
    dateSpan.textContent = GridApp.formatTimestamp(ev.time);
    metaRow.appendChild(dateSpan);

    var sep = document.createTextNode(' · ');
    metaRow.appendChild(sep);

    var relSpan = document.createElement('span');
    relSpan.className = 'detail-event-time';
    relSpan.setAttribute('data-iso', ev.time || '');
    relSpan.textContent = GridApp.formatRelativeTime(ev.time);
    metaRow.appendChild(relSpan);

    var statusBadge = document.createElement('span');
    statusBadge.className = 'feed-status-badge';
    statusBadge.setAttribute('data-status', ev.status || '');
    statusBadge.textContent = ev.status || '';
    metaRow.appendChild(statusBadge);

    var routeEl = document.createElement('div');
    routeEl.className = 'detail-event-route';
    routeEl.textContent = getVillagerDisplayName(ev.from) + ' → ' + getVillagerDisplayName(ev.to);

    var textEl = document.createElement('p');
    textEl.className = 'detail-event-text';
    textEl.textContent = ev.text || '';

    container.appendChild(metaRow);
    container.appendChild(routeEl);
    container.appendChild(textEl);
  }

  function renderDetailDossier() {
    var id = GridApp.state.selectedVillagerId || 'glitch';
    var v = GridApp.getVillagerById(id);

    var sectorEl = byId('detail-sector');
    var statusBadgeEl = byId('detail-status-badge');
    var nameEl = byId('detail-name');
    var roleEl = byId('detail-role');
    var statusLabelEl = byId('detail-status-label');
    var reachableEl = byId('detail-reachable');
    var jobEl = byId('detail-job');
    var lastEventEl = byId('detail-last-event');

    if (!v) {
      if (sectorEl) { sectorEl.textContent = '--'; }
      if (statusBadgeEl) {
        statusBadgeEl.setAttribute('data-status', 'offline');
        statusBadgeEl.textContent = 'OFFLINE';
      }
      if (nameEl) { nameEl.textContent = 'Select a building'; }
      if (roleEl) { roleEl.textContent = 'Tap any building or character in the district to inspect its status and latest event.'; }
      if (statusLabelEl) { statusLabelEl.textContent = '--'; }
      if (reachableEl) { reachableEl.textContent = '--'; }
      if (jobEl) { jobEl.textContent = '--'; }
      if (lastEventEl) { lastEventEl.textContent = 'No events recorded yet'; }
      return;
    }

    var statusKey = v.status || 'offline';
    if (sectorEl) { sectorEl.textContent = v.sector || '--'; }
    if (statusBadgeEl) {
      statusBadgeEl.setAttribute('data-status', statusKey);
      statusBadgeEl.textContent = String(statusKey).toUpperCase();
    }
    if (nameEl) { nameEl.textContent = v.name || '--'; }
    if (roleEl) { roleEl.textContent = v.role || '--'; }
    if (statusLabelEl) { statusLabelEl.textContent = v.statusLabel || statusKey || '--'; }
    if (reachableEl) { reachableEl.textContent = v.reachable || '--'; }
    if (jobEl) { jobEl.textContent = v.currentJob || 'Idle'; }

    renderDetailLastEvent(lastEventEl, id);
  }

  function selectVillager(id) {
    if (!id) {
      return;
    }
    GridApp.state.selectedVillagerId = id;
    syncSectorSelectionUI();
    renderDetailDossier();
  }

  /* -------------------------------------------------------
     2. SVG Geometry, Conduits & Highlight Layer
     ------------------------------------------------------- */
  function clamp(val, minVal, maxVal) {
    if (val < minVal) { return minVal; }
    if (val > maxVal) { return maxVal; }
    return val;
  }

  function measureStageGeometry() {
    var stageEl = byId('district-stage');
    var svgEl = byId('conduit-svg');
    if (!stageEl || !svgEl) {
      return null;
    }

    var stageRect = stageEl.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) {
      return null;
    }

    svgEl.setAttribute('viewBox', '0 0 ' + stageRect.width + ' ' + stageRect.height);

    var centers = {};
    var cards = stageEl.querySelectorAll('.sector-card[data-villager-id]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var id = card.getAttribute('data-villager-id');
      var rect = card.getBoundingClientRect();
      var anchor = card.querySelector('.lot-anchor');
      var anchorRect = anchor ? anchor.getBoundingClientRect() : null;
      var anchorX = (rect.left - stageRect.left) + (rect.width / 2);
      var anchorY = anchorRect && anchorRect.top > 0
        ? (anchorRect.top - stageRect.top) + (anchorRect.height / 2)
        : (rect.top - stageRect.top) + (rect.height * 0.28);

      centers[id] = {
        x: anchorX,
        y: anchorY,
        width: rect.width,
        height: rect.height
      };
    }

    return {
      width: stageRect.width,
      height: stageRect.height,
      centers: centers
    };
  }

  function buildConduitPathD(fromId, toId, centers) {
    var p1 = centers && centers[fromId];
    var p2 = centers && centers[toId];
    if (!p1 || !p2 || fromId === toId) {
      return '';
    }

    var dx = Math.abs(p2.x - p1.x);
    var arcLift = clamp(24 + (dx * 0.24), 26, 92);
    var midX = (p1.x + p2.x) / 2;
    var ctrlY = clamp(Math.min(p1.y, p2.y) - arcLift, 18, Math.max(18, lastStageSize.height - 20));

    return 'M ' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) +
      ' Q ' + midX.toFixed(1) + ' ' + ctrlY.toFixed(1) + ' ' +
      p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
  }

  function renderBaseConduits(centers) {
    var linesGroup = byId('conduit-lines');
    if (!linesGroup || !centers) {
      return;
    }
    linesGroup.textContent = '';

    for (var i = 0; i < BASE_CONDUITS.length; i += 1) {
      var link = BASE_CONDUITS[i];
      var d = buildConduitPathD(link.from, link.to, centers);
      if (!d) {
        continue;
      }

      var attrs = {
        d: d,
        fill: 'none',
        'stroke-linecap': 'round'
      };

      if (link.kind === 'primary') {
        attrs.stroke = '#00f5d4';
        attrs['stroke-opacity'] = '0.38';
        attrs['stroke-width'] = '2';
        attrs.filter = 'url(#glow-cyan)';
      } else if (link.kind === 'secondary-dashed') {
        attrs.stroke = '#9b5de5';
        attrs['stroke-opacity'] = '0.42';
        attrs['stroke-width'] = '1.6';
        attrs['stroke-dasharray'] = '6 5';
      } else {
        attrs.stroke = '#00e5ff';
        attrs['stroke-opacity'] = '0.2';
        attrs['stroke-width'] = '1.2';
        attrs['stroke-dasharray'] = '3 5';
      }

      linesGroup.appendChild(createSvgEl('path', attrs));
    }
  }

  function renderHighlightConduit(fromId, toId) {
    var highlightLayer = byId('highlight-layer');
    if (!highlightLayer) {
      return;
    }
    highlightLayer.textContent = '';

    if (!fromId || !toId || !lastCenters) {
      return;
    }

    var pFrom = lastCenters[fromId];
    var pTo = lastCenters[toId];
    if (!pFrom || !pTo) {
      return;
    }

    if (fromId === toId) {
      var radius = Math.min(pFrom.width, pFrom.height) * 0.44 + 6;
      highlightLayer.appendChild(createSvgEl('circle', {
        cx: pFrom.x.toFixed(1),
        cy: pFrom.y.toFixed(1),
        r: radius.toFixed(1),
        fill: 'none',
        stroke: '#ff2a85',
        'stroke-width': '4',
        'stroke-opacity': '0.55',
        filter: 'url(#glow-pink)'
      }));
      highlightLayer.appendChild(createSvgEl('circle', {
        cx: pFrom.x.toFixed(1),
        cy: pFrom.y.toFixed(1),
        r: (radius - 4).toFixed(1),
        fill: 'none',
        stroke: '#00f5d4',
        'stroke-width': '2',
        'stroke-opacity': '0.9',
        filter: 'url(#glow-cyan)'
      }));
      return;
    }

    var d = buildConduitPathD(fromId, toId, lastCenters);
    if (!d) {
      return;
    }

    highlightLayer.appendChild(createSvgEl('path', {
      d: d,
      fill: 'none',
      stroke: '#ff2a85',
      'stroke-width': '6',
      'stroke-opacity': '0.45',
      'stroke-linecap': 'round',
      filter: 'url(#glow-pink)'
    }));

    highlightLayer.appendChild(createSvgEl('path', {
      d: d,
      fill: 'none',
      stroke: '#00f5d4',
      'stroke-width': '2.5',
      'stroke-opacity': '0.95',
      'stroke-linecap': 'round',
      filter: 'url(#glow-cyan)'
    }));

    highlightLayer.appendChild(createSvgEl('circle', {
      cx: pFrom.x.toFixed(1),
      cy: pFrom.y.toFixed(1),
      r: '5',
      fill: '#00f5d4',
      filter: 'url(#glow-cyan)'
    }));

    highlightLayer.appendChild(createSvgEl('circle', {
      cx: pTo.x.toFixed(1),
      cy: pTo.y.toFixed(1),
      r: '5',
      fill: '#ff2a85',
      filter: 'url(#glow-pink)'
    }));
  }

  /* -------------------------------------------------------
     3. Feed Entry Highlighting
     ------------------------------------------------------- */
  function syncFeedSelectionUI() {
    var selectedKey = GridApp.state.selectedFeedKey;
    var items = document.querySelectorAll('#feed-list .feed-item');
    var matchedItem = null;

    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      var match = Boolean(selectedKey && item.getAttribute('data-feed-key') === selectedKey);
      item.classList.toggle('is-selected', match);
      item.setAttribute('aria-pressed', match ? 'true' : 'false');
      if (match) {
        matchedItem = item;
      }
    }

    if (selectedKey && !matchedItem) {
      GridApp.state.selectedFeedKey = null;
    }

    return matchedItem;
  }

  function applySectorHighlight(fromId, toId) {
    var hasHighlight = Boolean(fromId || toId);
    var cards = document.querySelectorAll('.sector-card[data-villager-id]');

    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var vid = card.getAttribute('data-villager-id');
      var isSender = Boolean(hasHighlight && fromId && vid === fromId);
      var isReceiver = Boolean(hasHighlight && toId && vid === toId);

      card.classList.toggle('is-sender', isSender);
      card.classList.toggle('is-receiver', isReceiver);
      card.classList.toggle('is-dimmed', hasHighlight && !isSender && !isReceiver);

      var badgeSlot = card.querySelector('.sector-badge-slot');
      if (badgeSlot) {
        if (isSender && isReceiver) {
          badgeSlot.textContent = 'SELF';
        } else if (isSender) {
          badgeSlot.textContent = 'SENDER';
        } else if (isReceiver) {
          badgeSlot.textContent = 'RECEIVER';
        } else {
          badgeSlot.textContent = '';
        }
      }
    }

    var clearBtn = byId('clear-highlight-btn');
    if (clearBtn) {
      clearBtn.hidden = !hasHighlight;
    }
    var viewMapBtn = byId('view-map-btn');
    if (viewMapBtn) {
      viewMapBtn.hidden = !hasHighlight;
    }
  }

  function syncFeedHighlightState() {
    var matchedItem = syncFeedSelectionUI();
    if (matchedItem) {
      var fromId = matchedItem.getAttribute('data-from') || '';
      var toId = matchedItem.getAttribute('data-to') || '';
      applySectorHighlight(fromId, toId);
      renderHighlightConduit(fromId, toId);
    } else {
      applySectorHighlight(null, null);
      renderHighlightConduit(null, null);
    }
  }

  function clearFeedHighlight() {
    GridApp.state.selectedFeedKey = null;
    syncFeedHighlightState();
  }

  /* -------------------------------------------------------
     4. < 10 min Live Dispatch Pulse Animation
     ------------------------------------------------------- */
  function isPulseActiveEntry(entry) {
    if (!entry || !entry.time || GridApp.state.mode === 'offline') {
      return false;
    }
    var ts = Date.parse(entry.time);
    if (isNaN(ts)) {
      return false;
    }
    var ageMs = Date.now() - ts;
    return ageMs >= PULSE_FUTURE_SKEW_MS && ageMs < PULSE_WINDOW_MS;
  }

  function stopPulseAnimation() {
    if (pulseRafId !== null) {
      cancelAnimationFrame(pulseRafId);
      pulseRafId = null;
    }
    activePulseSignature = null;
    var pulseLayer = byId('pulse-layer');
    if (pulseLayer) {
      pulseLayer.textContent = '';
    }
  }

  function updateDispatchPulse(forceRedraw) {
    var newest = (Array.isArray(GridApp.state.sortedFeed) && GridApp.state.sortedFeed.length > 0)
      ? GridApp.state.sortedFeed[0]
      : null;
    var indicatorEl = byId('pulse-indicator');
    var pulseLayer = byId('pulse-layer');

    if (!isPulseActiveEntry(newest)) {
      stopPulseAnimation();
      if (indicatorEl) {
        indicatorEl.hidden = true;
        indicatorEl.textContent = '';
      }
      return;
    }

    var fromName = getVillagerDisplayName(newest.from).toUpperCase();
    var toName = getVillagerDisplayName(newest.to).toUpperCase();
    var relAge = GridApp.formatRelativeTime(newest.time);

    if (indicatorEl) {
      indicatorEl.textContent = '⚡ LIVE DISPATCH · ' + fromName + ' → ' + toName + ' · ' + relAge;
      indicatorEl.hidden = false;
    }

    if (!pulseLayer || !lastCenters) {
      return;
    }

    var pFrom = lastCenters[newest.from];
    var pTo = lastCenters[newest.to];
    if (!pFrom || !pTo) {
      stopPulseAnimation();
      return;
    }

    var reduced = prefersReducedMotion();
    var isSelf = newest.from === newest.to;
    var pathD = isSelf ? '' : buildConduitPathD(newest.from, newest.to, lastCenters);
    var sig = [
      newest.time,
      newest.from,
      newest.to,
      pathD,
      reduced ? 'reduced' : 'anim',
      pFrom.x.toFixed(1),
      pFrom.y.toFixed(1)
    ].join('|');

    if (!forceRedraw && activePulseSignature === sig) {
      return;
    }

    if (pulseRafId !== null) {
      cancelAnimationFrame(pulseRafId);
      pulseRafId = null;
    }
    activePulseSignature = sig;
    pulseLayer.textContent = '';

    if (isSelf) {
      var baseRingRadius = Math.min(pFrom.width, pFrom.height) * 0.36;
      var ringEl = createSvgEl('circle', {
        cx: pFrom.x.toFixed(1),
        cy: pFrom.y.toFixed(1),
        r: baseRingRadius.toFixed(1),
        fill: 'none',
        stroke: '#ff2a85',
        'stroke-width': '2.5',
        'stroke-opacity': '0.85',
        filter: 'url(#glow-pink)'
      });
      pulseLayer.appendChild(ringEl);

      if (reduced) {
        return;
      }

      if (!pulseStartTime) {
        pulseStartTime = performance.now();
      }
      var tickRing = function (now) {
        if (activePulseSignature !== sig) {
          return;
        }
        var progress = ((now - pulseStartTime) % PULSE_DURATION_MS) / PULSE_DURATION_MS;
        var currentR = baseRingRadius * 0.7 + progress * (baseRingRadius * 0.75);
        var opacity = Math.max(0.08, 0.92 * (1 - progress));
        ringEl.setAttribute('r', currentR.toFixed(1));
        ringEl.setAttribute('stroke-opacity', opacity.toFixed(2));
        pulseRafId = requestAnimationFrame(tickRing);
      };
      pulseRafId = requestAnimationFrame(tickRing);
      return;
    }

    var beamPath = createSvgEl('path', {
      d: pathD,
      fill: 'none',
      stroke: '#ff2a85',
      'stroke-width': '3',
      'stroke-opacity': '0.52',
      'stroke-linecap': 'round',
      filter: 'url(#glow-pink)'
    });
    pulseLayer.appendChild(beamPath);

    if (reduced) {
      pulseLayer.appendChild(createSvgEl('path', {
        d: pathD,
        fill: 'none',
        stroke: '#00f5d4',
        'stroke-width': '1.5',
        'stroke-opacity': '0.82',
        'stroke-linecap': 'round',
        filter: 'url(#glow-cyan)'
      }));
      return;
    }

    if (typeof beamPath.getTotalLength !== 'function') {
      return;
    }
    var totalLength = beamPath.getTotalLength();
    if (!totalLength || totalLength <= 0) {
      return;
    }

    var trailGlow = createSvgEl('circle', {
      cx: pFrom.x.toFixed(1),
      cy: pFrom.y.toFixed(1),
      r: '10',
      fill: '#ff2a85',
      'fill-opacity': '0.45',
      filter: 'url(#glow-pink)'
    });
    var pulseOrb = createSvgEl('circle', {
      cx: pFrom.x.toFixed(1),
      cy: pFrom.y.toFixed(1),
      r: '4.5',
      fill: '#00f5d4',
      stroke: '#ffffff',
      'stroke-width': '1.5',
      filter: 'url(#glow-cyan)'
    });
    pulseLayer.appendChild(trailGlow);
    pulseLayer.appendChild(pulseOrb);

    if (!pulseStartTime) {
      pulseStartTime = performance.now();
    }

    var tickPath = function (now) {
      if (activePulseSignature !== sig) {
        return;
      }
      var progress = ((now - pulseStartTime) % PULSE_DURATION_MS) / PULSE_DURATION_MS;
      var pt = beamPath.getPointAtLength(progress * totalLength);
      var xStr = pt.x.toFixed(1);
      var yStr = pt.y.toFixed(1);
      trailGlow.setAttribute('cx', xStr);
      trailGlow.setAttribute('cy', yStr);
      pulseOrb.setAttribute('cx', xStr);
      pulseOrb.setAttribute('cy', yStr);
      pulseRafId = requestAnimationFrame(tickPath);
    };

    pulseRafId = requestAnimationFrame(tickPath);
  }

  /* -------------------------------------------------------
     5. Layout Sync, Event Bindings & 15s Ticker
     ------------------------------------------------------- */
  function recomputeAndDrawConduits() {
    var geo = measureStageGeometry();
    if (!geo) {
      return;
    }
    lastStageSize = { width: geo.width, height: geo.height };
    lastCenters = geo.centers;
    renderBaseConduits(lastCenters);
    syncFeedHighlightState();
    updateDispatchPulse(true);
  }

  function scheduleConduitRedraw() {
    if (redrawRafId !== null) {
      cancelAnimationFrame(redrawRafId);
    }
    redrawRafId = requestAnimationFrame(function () {
      redrawRafId = null;
      recomputeAndDrawConduits();
    });
  }

  function handleGridUpdate() {
    syncSectorSelectionUI();
    renderDetailDossier();
    syncFeedHighlightState();
    scheduleConduitRedraw();
  }

  function bindInteractiveEvents() {
    var stageEl = byId('district-stage');
    if (stageEl) {
      stageEl.addEventListener('click', function (e) {
        var card = e.target && e.target.closest ? e.target.closest('.sector-card[data-villager-id]') : null;
        if (!card || !stageEl.contains(card)) {
          return;
        }
        selectVillager(card.getAttribute('data-villager-id'));
      });
    }

    var missionChainEl = byId('mission-chain');
    if (missionChainEl) {
      missionChainEl.addEventListener('click', function (e) {
        var node = e.target && e.target.closest ? e.target.closest('.mission-node[data-villager-id]') : null;
        if (!node || !missionChainEl.contains(node)) {
          return;
        }
        selectVillager(node.getAttribute('data-villager-id'));
      });
    }

    var feedListEl = byId('feed-list');
    if (feedListEl) {
      feedListEl.addEventListener('click', function (e) {
        var item = e.target && e.target.closest ? e.target.closest('.feed-item') : null;
        if (!item || !feedListEl.contains(item)) {
          return;
        }
        var key = item.getAttribute('data-feed-key');
        if (!key) {
          return;
        }
        GridApp.state.selectedFeedKey = (GridApp.state.selectedFeedKey === key) ? null : key;
        syncFeedHighlightState();
      });
    }

    var clearBtn = byId('clear-highlight-btn');
    if (clearBtn) {
      clearBtn.addEventListener('click', clearFeedHighlight);
    }

    var viewMapBtn = byId('view-map-btn');
    if (viewMapBtn) {
      viewMapBtn.addEventListener('click', function () {
        var districtSection = byId('district-section');
        if (districtSection && typeof districtSection.scrollIntoView === 'function') {
          districtSection.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'start'
          });
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', scheduleConduitRedraw);
    }

    if (stageEl && typeof ResizeObserver !== 'undefined') {
      stageResizeObserver = new ResizeObserver(function () {
        scheduleConduitRedraw();
      });
      stageResizeObserver.observe(stageEl);
    }

    if (typeof window !== 'undefined' && window.matchMedia) {
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', function () {
          updateDispatchPulse(true);
        });
      }
    }
  }

  function initInteractivity() {
    GridApp.onUpdate(handleGridUpdate);
    bindInteractiveEvents();

    if (GridApp.state.data) {
      handleGridUpdate();
    } else {
      syncSectorSelectionUI();
      scheduleConduitRedraw();
    }

    if (refreshTimerId === null) {
      refreshTimerId = setInterval(function () {
        GridApp.updateRelativeTimes();
        updateDispatchPulse(false);
      }, 15000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInteractivity);
  } else {
    initInteractivity();
  }
})(window.GridApp);

/* =========================================================
   THE GRID — AGENT STAGE MODULE
   Movable street characters driven ONLY by real state:
   the Grid Gateway (when comms is unlocked) and village.json.
   No mission active -> agents idle at their home building.
   Dormant agents never walk.
   ========================================================= */
(function (GridApp) {
  'use strict';

  if (!GridApp) {
    return;
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var AGENT_IDS = ['edward', 'glitch', 'gemini', 'nova'];
  var MOVERS = { glitch: true, gemini: true };
  var GATEWAY_POLL_MS = 15000;
  var WALK_SPEED_PX_S = 120;

  /* Crops of each building SVG that frame just the character figure */
  var AGENT_VIEWBOX = {
    edward: '50 140 40 66',
    glitch: '48 176 56 70',
    gemini: '50 110 40 66',
    nova: '50 148 40 64'
  };

  /* Leg segments in each figure's original SVG coordinates.
     Drawn behind the coat: covered at rest, swinging out while walking. */
  var AGENT_LEGS = {
    edward: { color: '#ffd166', x1: 65, x2: 75, y1: 186, y2: 201 },
    glitch: { color: '#00f5d4', x1: 65.5, x2: 74.5, y1: 226, y2: 241 },
    gemini: { color: '#00e5ff', x1: 65.5, x2: 74.5, y1: 156, y2: 171 },
    nova: { color: '#f72585', x1: 66, x2: 74, y1: 193, y2: 208 }
  };

  /* Horizontal offset (px) so a visiting agent stands beside the resident */
  var VISITOR_OFFSET = { glitch: 20, gemini: 40 };

  var DISPLAY_NAME_FALLBACK = {
    edward: 'The Chief',
    glitch: 'The Director',
    gemini: 'Gemini',
    nova: 'Nova'
  };

  var agents = {};        /* id -> agent record */
  var built = false;
  var gatewayMissions = null;  /* null = gateway not unlocked / unreachable */
  var gatewayBusy = false;
  var gatewayTimerId = null;
  var stageResizeObserver = null;
  var reducedMotionQuery = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function prefersReducedMotion() {
    if (!reducedMotionQuery && typeof window !== 'undefined' && window.matchMedia) {
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    }
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function displayName(id) {
    var v = GridApp.getVillagerById(id);
    if (v && v.name) {
      return v.name;
    }
    return DISPLAY_NAME_FALLBACK[id] || id;
  }

  function villagerStatus(id) {
    var v = GridApp.getVillagerById(id);
    return (v && v.status) || 'offline';
  }

  /* -------------------------------------------------------
     1. Build the movable figures (clones of the in-SVG art)
     ------------------------------------------------------- */
  function makeLeg(x, y1, y2, color, cls) {
    var leg = document.createElementNS(SVG_NS, 'line');
    leg.setAttribute('x1', String(x));
    leg.setAttribute('y1', String(y1));
    leg.setAttribute('x2', String(x));
    leg.setAttribute('y2', String(y2));
    leg.setAttribute('stroke', color);
    leg.setAttribute('stroke-width', '3.4');
    leg.setAttribute('stroke-linecap', 'round');
    leg.setAttribute('class', cls);
    return leg;
  }

  function buildAgentFigure(id) {
    var card = document.querySelector('.sector-card[data-villager-id="' + id + '"]');
    var sourceGroup = card ? card.querySelector('.char-group') : null;
    if (!sourceGroup) {
      return null;
    }

    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', AGENT_VIEWBOX[id]);
    svg.setAttribute('class', 'agent-svg');
    svg.setAttribute('aria-hidden', 'true');

    var group = sourceGroup.cloneNode(true);

    var legs = AGENT_LEGS[id];
    if (legs) {
      var legL = makeLeg(legs.x1, legs.y1, legs.y2, legs.color, 'agent-leg agent-leg--l');
      var legR = makeLeg(legs.x2, legs.y1, legs.y2, legs.color, 'agent-leg agent-leg--r');
      var anchor = group.children.length > 0 ? group.children[0].nextSibling : null;
      group.insertBefore(legL, anchor);
      group.insertBefore(legR, anchor);
    }

    svg.appendChild(group);
    return svg;
  }

  function buildAgents() {
    var layer = byId('agent-layer');
    var stage = byId('district-stage');
    if (!layer || !stage || built) {
      return;
    }

    for (var i = 0; i < AGENT_IDS.length; i += 1) {
      var id = AGENT_IDS[i];
      var svg = buildAgentFigure(id);
      if (!svg) {
        continue;
      }

      var el = document.createElement('div');
      el.className = 'agent is-idle';
      el.setAttribute('data-agent-id', id);
      el.setAttribute('data-status', 'offline');

      var bubble = document.createElement('div');
      bubble.className = 'agent-bubble';
      bubble.hidden = true;
      el.appendChild(bubble);

      var bob = document.createElement('div');
      bob.className = 'agent-bob';
      bob.appendChild(svg);
      el.appendChild(bob);

      var motes = document.createElement('div');
      motes.className = 'agent-motes';
      motes.setAttribute('aria-hidden', 'true');
      for (var m = 1; m <= 3; m += 1) {
        var mote = document.createElement('span');
        mote.className = 'agent-mote agent-mote--' + m;
        motes.appendChild(mote);
      }
      el.appendChild(motes);

      var progress = document.createElement('div');
      progress.className = 'agent-progress';
      progress.hidden = true;
      progress.appendChild(document.createElement('span'));
      el.appendChild(progress);

      var tag = document.createElement('div');
      tag.className = 'agent-tag';
      var nameEl = document.createElement('span');
      nameEl.className = 'agent-name';
      nameEl.textContent = displayName(id);
      var stateEl = document.createElement('span');
      stateEl.className = 'agent-state';
      stateEl.textContent = 'IDLE';
      tag.appendChild(nameEl);
      tag.appendChild(stateEl);
      el.appendChild(tag);

      layer.appendChild(el);

      agents[id] = {
        id: id,
        el: el,
        bubbleEl: bubble,
        nameEl: nameEl,
        stateEl: stateEl,
        progressEl: progress,
        slot: id,              /* building id the agent is at / heading to */
        phase: 'idle',         /* idle | walking | queued | working */
        desired: { slot: id, mode: 'idle', title: '' },
        curX: null,
        curY: null,
        placed: false,
        arriveTimerId: null,
        workCard: null
      };
    }

    built = true;
    stage.classList.add('agents-live');
  }

  /* -------------------------------------------------------
     2. Geometry: street slots measured from the buildings
     ------------------------------------------------------- */
  function measureSlots() {
    var stage = byId('district-stage');
    if (!stage) {
      return null;
    }
    var stageRect = stage.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) {
      return null;
    }

    var slots = {};
    var cards = stage.querySelectorAll('.sector-card[data-villager-id]');
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var id = card.getAttribute('data-villager-id');
      var rect = card.getBoundingClientRect();
      var visual = card.querySelector('.lot-visual');
      var visualRect = visual ? visual.getBoundingClientRect() : rect;
      slots[id] = {
        cx: (rect.left - stageRect.left) + (rect.width / 2),
        feetY: visualRect.bottom - stageRect.top,
        stageWidth: stageRect.width
      };
    }
    return slots;
  }

  function slotTarget(agent, slots) {
    var slot = slots[agent.slot];
    if (!slot) {
      return null;
    }
    var x = slot.cx - (agent.el.offsetWidth / 2);
    if (agent.slot !== agent.id) {
      var offset = VISITOR_OFFSET[agent.id] || 20;
      if (slot.cx > slot.stageWidth * 0.72) {
        offset = -offset;
      }
      x += offset;
    }
    var y = slot.feetY - agent.el.offsetHeight;
    return { x: x, y: y };
  }

  function setFacing(agent, dx) {
    if (dx < -2) {
      agent.el.classList.add('face-left');
    } else if (dx > 2) {
      agent.el.classList.remove('face-left');
    }
  }

  function placeAgent(agent, slots, animate) {
    var target = slotTarget(agent, slots);
    if (!target) {
      return;
    }

    var first = !agent.placed;
    var dx = first || agent.curX === null ? 0 : target.x - agent.curX;
    var dy = first || agent.curY === null ? 0 : target.y - agent.curY;
    var dist = Math.sqrt((dx * dx) + (dy * dy));

    setFacing(agent, dx);

    if (!animate || first || prefersReducedMotion() || dist < 2) {
      agent.el.style.transition = 'none';
      agent.el.style.transform = 'translate(' + target.x + 'px, ' + target.y + 'px)';
      /* force reflow so the snap lands before transitions are restored */
      void agent.el.offsetWidth;
      agent.el.style.transition = '';
      agent.curX = target.x;
      agent.curY = target.y;
      agent.placed = true;
      return 0;
    }

    var duration = Math.min(6.5, Math.max(1.6, dist / WALK_SPEED_PX_S));
    agent.el.style.transition = 'transform ' + duration + 's ease-in-out';
    agent.el.style.transform = 'translate(' + target.x + 'px, ' + target.y + 'px)';
    agent.curX = target.x;
    agent.curY = target.y;
    agent.placed = true;
    return duration;
  }

  /* -------------------------------------------------------
     3. Phase / presentation
     ------------------------------------------------------- */
  function setWorkCard(agent, buildingId) {
    if (agent.workCard === buildingId) {
      return;
    }
    if (agent.workCard) {
      var oldCard = document.querySelector('.sector-card[data-villager-id="' + agent.workCard + '"]');
      if (oldCard) {
        oldCard.classList.remove('has-worker');
      }
    }
    agent.workCard = buildingId;
    if (buildingId) {
      var card = document.querySelector('.sector-card[data-villager-id="' + buildingId + '"]');
      if (card) {
        card.classList.add('has-worker');
      }
    }
  }

  function present(agent) {
    var el = agent.el;
    el.classList.toggle('is-walking', agent.phase === 'walking');
    el.classList.toggle('is-queued', agent.phase === 'queued');
    el.classList.toggle('is-working', agent.phase === 'working');
    el.classList.toggle('is-idle', agent.phase === 'idle');
    el.setAttribute('data-status', villagerStatus(agent.id));
    agent.nameEl.textContent = displayName(agent.id);

    var bubbleText = '';
    var stateText = 'IDLE';
    if (agent.phase === 'walking') {
      var returning = agent.slot === agent.id;
      stateText = returning ? 'RETURNING' : 'EN ROUTE';
      bubbleText = returning ? 'RETURNING' : 'EN ROUTE';
    } else if (agent.phase === 'queued') {
      stateText = 'QUEUED';
      bubbleText = agent.desired.title ? 'QUEUED — ' + agent.desired.title : 'QUEUED';
    } else if (agent.phase === 'working') {
      stateText = 'WORKING';
      bubbleText = agent.desired.title || 'WORKING';
    } else {
      var status = villagerStatus(agent.id);
      if (status === 'dormant') {
        stateText = 'DORMANT';
        bubbleText = 'DORMANT';
      } else if (status === 'standby') {
        stateText = 'STANDBY';
      } else if (status === 'offline') {
        stateText = 'OFFLINE';
      }
    }

    agent.stateEl.textContent = stateText;
    if (bubbleText) {
      agent.bubbleEl.textContent = bubbleText;
      agent.bubbleEl.hidden = false;
    } else {
      agent.bubbleEl.hidden = true;
    }
    agent.progressEl.hidden = agent.phase !== 'working';

    setWorkCard(agent, agent.phase === 'working' ? agent.slot : null);
  }

  function onArrive(agent) {
    if (agent.arriveTimerId !== null) {
      clearTimeout(agent.arriveTimerId);
      agent.arriveTimerId = null;
    }
    if (agent.phase !== 'walking') {
      return;
    }
    agent.phase = agent.slot === agent.id ? 'idle' : agent.desired.mode;
    present(agent);
  }

  function startWalk(agent, slots) {
    var duration = placeAgent(agent, slots, true);
    agent.phase = 'walking';
    present(agent);
    if (agent.arriveTimerId !== null) {
      clearTimeout(agent.arriveTimerId);
    }
    agent.arriveTimerId = setTimeout(function () {
      onArrive(agent);
    }, (duration * 1000) + 250);
  }

  /* -------------------------------------------------------
     4. Desired state from real sources
        Priority: gateway (when unlocked & reachable)
                  > village.json latestMission
                  > village.json newest in-progress feed entry
     ------------------------------------------------------- */
  function isActiveMissionStatus(status) {
    return status === 'in-progress' || status === 'active' || status === 'running';
  }

  function resolveDesired() {
    var desired = {};
    var i;
    for (i = 0; i < AGENT_IDS.length; i += 1) {
      desired[AGENT_IDS[i]] = { slot: AGENT_IDS[i], mode: 'idle', title: '' };
    }

    if (gatewayMissions !== null) {
      /* Gateway is the live source of truth for the movers. */
      var best = {};
      for (i = 0; i < gatewayMissions.length; i += 1) {
        var mission = gatewayMissions[i];
        if (!mission || !MOVERS[mission.target]) {
          continue;
        }
        if (mission.status !== 'queued' && mission.status !== 'running') {
          continue;
        }
        var current = best[mission.target];
        if (!current || (current.status === 'queued' && mission.status === 'running')) {
          best[mission.target] = mission;
        }
      }
      var targets = Object.keys(best);
      for (i = 0; i < targets.length; i += 1) {
        var m = best[targets[i]];
        desired[targets[i]] = {
          slot: 'edward',
          mode: m.status === 'running' ? 'working' : 'queued',
          title: m.title || ''
        };
      }
      return desired;
    }

    var data = GridApp.state ? GridApp.state.data : null;
    var lm = data ? data.latestMission : null;
    var lmTime = lm && lm.time ? Date.parse(lm.time) : NaN;

    if (lm && MOVERS[lm.assignedTo] && isActiveMissionStatus(lm.status)) {
      desired[lm.assignedTo] = {
        slot: 'edward',
        mode: 'working',
        title: lm.title || ''
      };
      return desired;
    }

    var feed = Array.isArray(GridApp.state.sortedFeed) ? GridApp.state.sortedFeed : [];
    var assigned = {};
    for (i = 0; i < feed.length; i += 1) {
      var entry = feed[i];
      if (!entry || entry.status !== 'in-progress') {
        continue;
      }
      if (!MOVERS[entry.to] || !entry.from || entry.from === entry.to || assigned[entry.to]) {
        continue;
      }
      if (AGENT_IDS.indexOf(entry.from) === -1) {
        continue;
      }
      var entryTime = entry.time ? Date.parse(entry.time) : NaN;
      if (!isNaN(lmTime) && (isNaN(entryTime) || entryTime <= lmTime)) {
        continue;  /* older than the latest mission verdict — superseded */
      }
      desired[entry.to] = { slot: entry.from, mode: 'working', title: '' };
      assigned[entry.to] = true;
    }

    return desired;
  }

  function applyDesired() {
    if (!built) {
      return;
    }
    var slots = measureSlots();
    if (!slots) {
      return;
    }
    var desired = resolveDesired();

    for (var i = 0; i < AGENT_IDS.length; i += 1) {
      var agent = agents[AGENT_IDS[i]];
      if (!agent) {
        continue;
      }
      var want = desired[agent.id];
      agent.desired = want;

      if (!agent.placed) {
        agent.slot = agent.id;
        placeAgent(agent, slots, false);
        agent.phase = 'idle';
        present(agent);
        continue;
      }

      if (want.slot !== agent.slot) {
        agent.slot = want.slot;
        startWalk(agent, slots);
      } else if (agent.phase !== 'walking') {
        agent.phase = want.slot === agent.id ? 'idle' : want.mode;
        present(agent);
      } else {
        present(agent);  /* retarget mid-walk: refresh bubble/state text */
      }
    }
  }

  function snapAll() {
    if (!built) {
      return;
    }
    var slots = measureSlots();
    if (!slots) {
      return;
    }
    for (var i = 0; i < AGENT_IDS.length; i += 1) {
      var agent = agents[AGENT_IDS[i]];
      if (!agent) {
        continue;
      }
      if (agent.phase === 'walking') {
        /* Layout shifted mid-walk: retarget the destination with a fresh
           duration instead of snapping (a ResizeObserver fires once on
           observe, so this also covers the startup pass). If the target
           has not actually moved, leave the walk untouched. */
        var target = slotTarget(agent, slots);
        if (target && agent.curX !== null &&
            (Math.abs(target.x - agent.curX) > 2 || Math.abs(target.y - agent.curY) > 2)) {
          startWalk(agent, slots);
        }
      } else {
        placeAgent(agent, slots, false);
      }
    }
  }

  /* -------------------------------------------------------
     5. Gateway polling (mirrors comms.js credentials)
     ------------------------------------------------------- */
  function gatewayCreds() {
    var url = '';
    var token = '';
    try {
      url = (window.localStorage.getItem('grid_gateway_url') || window.GRID_GATEWAY_URL || '').replace(/\/+$/, '');
      token = window.localStorage.getItem('grid_user_token') || '';
    } catch (err) {
      return null;
    }
    if (!url || !token) {
      return null;
    }
    return { url: url, token: token };
  }

  function pollGateway() {
    var creds = gatewayCreds();
    if (!creds) {
      if (gatewayMissions !== null) {
        gatewayMissions = null;
        applyDesired();
      }
      return Promise.resolve();
    }
    if (gatewayBusy || document.hidden) {
      return Promise.resolve();
    }
    gatewayBusy = true;

    var options = {
      method: 'GET',
      headers: { 'Authorization': 'Bearer ' + creds.token },
      cache: 'no-store',
      credentials: 'omit'
    };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      options.signal = AbortSignal.timeout(15000);
    }

    return fetch(creds.url + '/missions', options)
      .then(function (response) {
        if (!response || !response.ok) {
          throw new Error('gateway ' + (response ? response.status : 'no response'));
        }
        return response.json();
      })
      .then(function (body) {
        gatewayMissions = body && Array.isArray(body.missions) ? body.missions : [];
        applyDesired();
      })
      .catch(function () {
        if (gatewayMissions !== null) {
          gatewayMissions = null;
          applyDesired();
        }
      })
      .then(function () {
        gatewayBusy = false;
      });
  }

  function scheduleGatewayPoll() {
    if (gatewayTimerId !== null) {
      clearTimeout(gatewayTimerId);
    }
    gatewayTimerId = setTimeout(function () {
      gatewayTimerId = null;
      pollGateway().then(scheduleGatewayPoll);
    }, GATEWAY_POLL_MS);
  }

  /* -------------------------------------------------------
     6. Init
     ------------------------------------------------------- */
  function initAgentStage() {
    buildAgents();
    if (!built) {
      return;
    }

    for (var i = 0; i < AGENT_IDS.length; i += 1) {
      (function (agent) {
        if (!agent) {
          return;
        }
        agent.el.addEventListener('transitionend', function (e) {
          if (e.propertyName === 'transform') {
            onArrive(agent);
          }
        });
      })(agents[AGENT_IDS[i]]);
    }

    GridApp.onUpdate(function () {
      applyDesired();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', snapAll);
      window.addEventListener('load', snapAll);
    }

    var stage = byId('district-stage');
    if (stage && typeof ResizeObserver !== 'undefined') {
      stageResizeObserver = new ResizeObserver(function () {
        snapAll();
      });
      stageResizeObserver.observe(stage);
    }

    if (typeof window !== 'undefined' && window.matchMedia) {
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', snapAll);
      }
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        pollGateway();
      }
    });

    requestAnimationFrame(function () {
      applyDesired();
    });
    pollGateway();
    scheduleGatewayPoll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAgentStage);
  } else {
    initAgentStage();
  }
})(window.GridApp);
