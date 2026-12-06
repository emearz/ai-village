export const names = {
  edward: 'The Chief',
  glitch: 'The Director',
  gemini: 'Gemini',
  nova: 'Nova',
  chatgpt: 'ChatGPT',
};

export const active = m => ['queued', 'running'].includes(m?.status);

export function payload(p) {
  if (!p) return '';
  if (typeof p === 'string') return p;
  for (const k of ['text', 'question', 'summary', 'message', 'error', 'result', 'reason', 'prompt']) {
    if (typeof p[k] === 'string' && p[k].trim()) return p[k];
  }
  return Object.keys(p).length ? JSON.stringify(p, null, 2) : '';
}

export function sortEvents(events) {
  if (!Array.isArray(events)) return [];
  return events.slice().sort((a, b) => {
    const seqA = Number.isFinite(a?.seq) ? a.seq : null;
    const seqB = Number.isFinite(b?.seq) ? b.seq : null;
    if (seqA !== null && seqB !== null && seqA !== seqB) return seqA - seqB;
    const tA = Date.parse(a?.created_at || '') || 0;
    const tB = Date.parse(b?.created_at || '') || 0;
    return tA - tB;
  });
}

export function pendingQuestion(events) {
  let pending = null;
  for (const e of sortEvents(events)) {
    if (e?.type === 'mission_question') pending = e;
    else if (['mission_answer', 'mission_result', 'mission_completed', 'mission_failed', 'mission_cancelled'].includes(e?.type)) {
      pending = null;
    }
  }
  return pending;
}

export function extractDelegations(events) {
  const out = [];
  for (const e of sortEvents(events)) {
    if (e?.type === 'mission_note' && e?.payload && typeof e.payload === 'object' && e.payload.kind === 'delegation') {
      out.push({
        to: e.payload.to || '',
        childMissionId: e.payload.childMissionId || e.payload.child_mission_id || '',
        summary: payload(e.payload),
        created_at: e.created_at || '',
      });
    }
  }
  return out;
}

export function linkMissions(missions, eventsByMission = {}) {
  const childrenByParent = {};
  const parentByChild = {};
  const addLink = (parentId, childId) => {
    if (!parentId || !childId || parentId === childId) return;
    parentByChild[childId] = parentId;
    if (!childrenByParent[parentId]) childrenByParent[parentId] = [];
    if (!childrenByParent[parentId].includes(childId)) childrenByParent[parentId].push(childId);
  };
  for (const m of missions || []) {
    if (!m?.id) continue;
    const explicitParent = m.parentId || m.parent_id || m.thread?.parentId || m.metadata?.parentId || '';
    if (explicitParent) addLink(explicitParent, m.id);
    for (const d of extractDelegations(eventsByMission?.[m.id])) {
      if (d.childMissionId) addLink(m.id, d.childMissionId);
    }
  }
  return { childrenByParent, parentByChild };
}

export function deriveLastSeen(id, missions, eventsByMission = {}) {
  if (id === 'chatgpt' || !Array.isArray(missions)) return null;
  const agentEventTypes = new Set([
    'mission_started',
    'mission_progress',
    'mission_note',
    'mission_question',
    'mission_result',
    'mission_completed',
    'mission_failed',
  ]);
  let bestTs = 0;
  let bestIso = null;
  const consider = iso => {
    const ms = Date.parse(iso || '');
    if (Number.isFinite(ms) && ms > bestTs) {
      bestTs = ms;
      bestIso = iso;
    }
  };
  for (const m of missions) {
    if (!m?.id) continue;
    const evts = eventsByMission?.[m.id] || [];
    for (const e of evts) {
      const targetMatch = e?.target === id || (!e?.target && m.target === id);
      if (targetMatch && (e?.actor === 'agent' || agentEventTypes.has(e?.type))) {
        consider(e.created_at);
      }
    }
    if (m.target === id && ['running', 'completed', 'failed'].includes(m.status)) {
      consider(m.updated_at || m.completed_at || m.started_at);
    }
  }
  return bestIso;
}

export function resolve(id, village, missions, eventsByMission = null) {
  if (id === 'chatgpt') {
    return { slot: id, status: 'not connected', title: '', missionId: '', needsAnswer: false, delegationTo: '' };
  }
  const v = village?.villagers?.find(v => v.id === id);
  const home = { slot: id, status: v?.status || 'unknown', title: '', missionId: '', needsAnswer: false, delegationTo: '' };
  if (!v || v.status === 'dormant' || id === 'edward' || !['glitch', 'gemini'].includes(id)) return home;

  if (missions !== null) {
    const list = missions.filter(m => m.target === id && active(m));
    if (!list.length) return home;
    const withQuestion = eventsByMission
      ? list.find(m => !!pendingQuestion(eventsByMission[m.id]))
      : null;
    const m = withQuestion || list.find(m => m.status === 'running') || list[0];
    const evts = eventsByMission?.[m.id] || [];
    if (pendingQuestion(evts)) {
      return { slot: 'edward', status: 'needs answer', title: m.title || '', missionId: m.id, needsAnswer: true, delegationTo: '' };
    }
    const delegations = extractDelegations(evts);
    const activeDelegation = delegations
      .slice()
      .reverse()
      .find(d => {
        if (!d.to || d.to === id || !['glitch', 'gemini'].includes(d.to)) return false;
        if (!d.childMissionId) return true;
        const child = missions.find(x => x.id === d.childMissionId);
        return !child || active(child);
      });
    if (activeDelegation) {
      return {
        slot: activeDelegation.to,
        status: 'delegating',
        title: m.title || '',
        missionId: m.id,
        needsAnswer: false,
        delegationTo: activeDelegation.to,
      };
    }
    return { slot: 'edward', status: m.status, title: m.title || '', missionId: m.id, needsAnswer: false, delegationTo: '' };
  }

  const m = village.latestMission;
  if (m?.assignedTo === id && ['in-progress', 'active', 'running'].includes(m.status)) {
    return { slot: 'edward', status: 'reported active', title: m.title || '', missionId: m.id || '', needsAnswer: false, delegationTo: '' };
  }
  return home;
}
