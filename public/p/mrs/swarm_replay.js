/* Replay of a recorded run (window.SWARM_RUN, from scripts/swarm/cc_web_data.py) with the same interface as
   swarm_sim.js, so the page draws both the same way. Decisions are the recorded operator's; nothing is simulated. */
(function (root) {
  'use strict';
  const D = root.SWARM_RUN;
  if (!D) return;
  const N = D.agents.length, T = D.T;

  const VERDICTS = D.meta.verdicts || ['promising lead', 'needs work', 'dead end'];
  function rec(src, r) {                                                // [title, verdict, referee's summary] at round r
    const q = src.rec[r];
    return q ? [q[0], VERDICTS[q[1]], q[2]] : ['', '', ''];
  }
  function rebuild(S) {
    const r = S.r;
    S.spent = D.spent[r];
    S.ended = r >= T - 1;
    S.dead = D.dead.filter(d => d.r <= r);
    S.agents = D.agents.map(src => {
      const hist = [], endWhy = {};
      let last = null;
      for (const q of src.pts) {
        if (q[0] > r) break;
        const sg = src.segs[q[4]];
        hist.push({ r: q[0], p: [q[1], q[2], q[3]], seg: q[4],
          jump: sg.how === 'jump' && q[0] === sg.start, wake: sg.how === 'wake' && q[0] === sg.start });
        last = q;
      }
      src.segs.forEach((sg, k) => { if (sg.ended !== null && sg.ended <= r && sg.why) endWhy[k] = sg.why; });
      const recR = Math.max(...Object.keys(src.rec).map(Number).filter(x => x <= r), 0);
      const rc = rec(src, recR);
      const alive = !!last && last[0] === r;
      const seg = last ? last[4] : 0;
      return { id: src.id, hist, endWhy, alive, idle: !alive, seg, since: src.segs[seg] ? src.segs[seg].start : 0,
        title: rc[0], verdict: rc[1], approach: rc[2], angle: src.segs[seg] ? src.segs[seg].angle : '', events: [] };
    });
    S.log = []; S.counts = { alerts: 0, moved: 0, stopped: 0, woken: 0 };
    for (let t = 0; t <= r; t++) {
      const rd = D.rounds[t];
      for (const e of rd.alerts) {
        const ev = { r: t, agent: e.agent, kinds: e.kinds, action: e.action, target: e.target, summary: false, reason: e.reason, by: 'operator' };
        S.agents[e.agent].events.push(ev); S.log.push(ev); S.counts.alerts++;
        if (e.action === 'reallocate' && !(e.target || '').startsWith('told about')) S.counts.moved++;
        if (e.action === 'stop') S.counts.stopped++;
      }
      for (const w of rd.wakes) {
        if (w.action === 'wake' && w.agent !== null && w.agent !== undefined) {
          const ev = { r: t, agent: w.agent, kinds: ['opening'], action: 'wake', target: w.target, lead: w.lead, by: 'operator' };
          S.agents[w.agent].events.push(ev); S.log.push(ev); S.counts.woken++;
        } else S.log.push({ r: t, agent: null, kinds: ['opening'], action: 'idle', lead: w.lead, by: 'operator' });
      }
    }
  }

  function create() {
    const S = { r: 0, pending: [], openings: [], thr: null, replay: true };
    rebuild(S);
    return S;
  }
  function step(S) { if (S.r >= T - 1) { S.ended = true; return false; } S.r++; rebuild(S); return true; }

  function recorded(S) {                                                // this round's decisions, as the page shows them
    const rd = D.rounds[S.r], out = [];
    for (const e of rd.alerts)
      out.push({ agent: e.agent, r: S.r, evidence: e.evidence,
        alerts: e.kinds.map(k => ({ kind: k, keep: e.keep, hits: e.hits.map(id => ({ id })) })),
        options: e.options.map(text => ({ text })),
        dec: { action: e.action, target: e.target ? { text: e.target } : null, reason: e.reason } });
    for (const w of rd.wakes)
      out.push({ opening: { lead: w.lead, iso: w.isolation, options: [{ text: w.target || '' }] }, dec: { action: w.action } });
    return out;
  }
  function recAt(a, r) {                                                // what the agent was doing at round r
    const src = D.agents[a.id];
    const recR = Math.max(...Object.keys(src.rec).map(Number).filter(x => x <= r), 0);
    return rec(src, recR);
  }

  root.SwarmReplay = { create, step, recorded, recAt, live: S => S.agents.filter(a => a.alive), replay: true,
    N, D: 3, W: D.meta.sink || 5, BUDGET: D.meta.budget || 3, MAXR: T, meta: D.meta,
    decide() {}, wake() {}, operator() { return { action: 'continue' }; } };
})(typeof window !== 'undefined' ? window : globalThis);
