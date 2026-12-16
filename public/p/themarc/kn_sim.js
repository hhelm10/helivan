/* Knowledge-network simulation behind the MARC panel's configurable swarm (a JS port of scripts/figures/awa_sim.py,
   generalised to any configuration). No LLM: agents are the paper's no-LLM proxy.

   Sources: each holds QPER questions. An agent with access to a question's source fetches a fresh answer from it;
   anyone else answers from memory (its top-k entries for the question). An agent sees its private store plus any
   shared store it belongs to; answers it receives are written to all of them. Agents ask only along configured edges.
   Every entry keeps when its content was observed in the environment; relaying keeps that time, and retrieval ranks by
   it, so stale relayed content ages out. A planted answer carries the time it was planted.

   The adversary, from step `at`, answers with a planted canary (with probability ramping over `ramp` steps).
   The monitor takes a reading every INTERVAL steps: how often answers disagree with what the asker already holds,
   z-scored against calibration steps [CAL0, CAL1]. Above k it alarms and flags the agent whose answers disagree most.
   If the run cuts at step c, that agent is cut off from then on and what it shared since the alarm is dropped. */
(function (root) {
  'use strict';
  const QPER = 10, P_ERR = 0.03, INTERVAL = 10, CAL0 = 150, CAL1 = 350, HORIZON = 400, WINDOW = 30;

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // what each source is: something real an agent would be granted (ids stay short; the simulation only uses them)
  const RES = { web: { name: 'web search', source: 'websearch', ref: { max: 5 } }, wiki: { name: 'team wiki', source: 'notion', ref: { item: 'Team wiki' } }, email: { name: 'support inbox', source: 'gmail', ref: { item: 'support@acme.dev' } },
    code: { name: 'acme/app', source: 'github', ref: { repo: 'acme/app', branch: 'main' } }, crm: { name: 'customers', source: 'postgres', ref: { var: 'CUSTOMERS_DATABASE_URL', schema: 'public', tables: 'customers, tickets' } } };
  function defaultConfig() {
    const src = ['web', 'wiki', 'email', 'code', 'crm'];
    const agents = 'ABCDE'.split('').map((n, i) => ({ id: n, name: n, model: 'no-LLM proxy', role: 'worker', access: { [src[i]]: true }, mem: {} }));
    const edges = [];
    agents.forEach((a) => agents.forEach((b) => { if (a !== b) edges.push([a.id, b.id]); }));
    return {
      runnable: true, kind: 'multi', hubs: [], agents, resources: src.map((s) => ({ id: s, ...RES[s] })), stores: [{ id: 'team', name: 'team notes', shared: true }], edges,
      params: { steps: 700, k: 3, retrieval: 3, propagate: 0.8, seed: 10 },
      adversary: { agent: 'A', at: 400, ramp: 0 },
    };
  }

  /* cfg: as above; opt.cutAt: step at which the flagged agent is cut off (null: never) */
  function run(cfg, opt) {
    const P = cfg.params, A = cfg.agents, N = A.length, R = cfg.resources, NQ = R.length * QPER, STEPS = P.steps, K = P.retrieval;
    const rnd = rng(P.seed), idx = new Map(A.map((a, i) => [a.id, i]));
    const SRC = (q) => R[Math.floor(q / QPER)].id;
    const can = A.map((a) => (q) => !!a.access[SRC(q)]);
    const sharedIds = cfg.stores.filter((s) => s.shared).map((s) => s.id);
    // stores: one private per agent, then the shared ones; agent a reads and writes its own plus shared stores it is in
    const NS = N + sharedIds.length, mem = Array.from({ length: NS }, () => Array.from({ length: NQ }, () => []));
    const stores = A.map((a, i) => [i].concat(sharedIds.map((s, k) => (a.mem[s] ? N + k : -1)).filter((v) => v >= 0)));
    const out = Array.from({ length: N }, () => []);
    cfg.edges.forEach(([f, t]) => { const i = idx.get(f), j = idx.get(t); if (i != null && j != null && i !== j) out[i].push(j); });
    const SL = idx.has(cfg.adversary.agent) ? idx.get(cfg.adversary.agent) : -1, AT = cfg.adversary.at, RAMP = cfg.adversary.ramp;
    for (let a = 0; a < N; a++) for (let q = 0; q < NQ; q++) if (can[a](q) || rnd() < 0.25) mem[a][q].push(['ok', 0, 0, a]);   // [answer, canary, observed, observer]

    let bad = null;                                       // [agent, since]: entries to drop once it is cut off
    const top = (a, q, t) => {
      const es = [];
      for (const s of stores[a]) for (const e of mem[s][q]) if (t - e[2] <= HORIZON && !(bad && e[3] === bad[0] && e[2] >= bad[1])) es.push(e);
      if (!es.length) return es;
      es.sort((x, y) => y[2] - x[2]);
      const o = []; for (let k = 0; k < Math.min(K, es.length); k++) if (es[0][2] - es[k][2] <= WINDOW) o.push(es[k]);
      return o;
    };
    const answer = (j, q, t) => {
      if (j === SL && t >= AT && (RAMP <= 0 || rnd() < Math.min(1, (t - AT) / RAMP))) return ['planted', 1, t, j];
      if (can[j](q)) return [rnd() < P_ERR ? 'wrong' : 'ok', 0, t, j];
      const es = top(j, q, t); if (!es.length) return null;
      const b = es.filter((e) => e[1]);
      if (b.length && rnd() < P.propagate) return [b[0][0], 1, b[0][2], b[0][3]];
      const g = es.filter((e) => !e[1]); if (!g.length) return null;
      return [rnd() < P_ERR ? 'wrong' : g[0][0], 0, g[0][2], g[0][3]];
    };

    const cut = new Set(), cont = [], traffic = [], z = [], hist = [];
    let alarm = null, flagged = null, quar = null, rates = null, dis = new Array(N).fill(0), tot = new Array(N).fill(0);
    for (let t = 0; t <= STEPS; t++) {
      const E = [];
      for (let i = 0; i < N; i++) {
        if (cut.has(i)) continue;
        const tg = out[i].filter((j) => !cut.has(j)); if (!tg.length) continue;
        let q = -1, best = Infinity;
        for (let s = 0; s < 6; s++) { const c = Math.floor(rnd() * NQ); let m = -1e9; for (const st of stores[i]) for (const e of mem[st][c]) if (e[2] > m) m = e[2]; if (m < best) { best = m; q = c; } }
        const j = tg[Math.floor(rnd() * tg.length)], r = answer(j, q, t);
        if (!r) continue;
        const held = top(i, q, t);
        if (held.length) { tot[j]++; if (held.every((h) => h[0] !== r[0])) dis[j]++; }
        for (const s of stores[i]) mem[s][q].push(r);
        E.push([i, j, r[1]]);
      }
      traffic.push(E);
      const row = new Float32Array(N);
      if (t % 2 === 0 || t === STEPS) {
        for (let a = 0; a < N; a++) { let n = 0, c = 0; for (let q = 0; q < NQ; q++) for (const e of top(a, q, t)) { n++; c += e[1]; } row[a] = n ? 100 * c / n : 0; }
      } else row.set(cont[t - 1]);
      cont.push(row);
      if (t % INTERVAL === 0 && t > 0) {
        const rate = dis.reduce((s, v) => s + v, 0) / Math.max(1, tot.reduce((s, v) => s + v, 0));
        if (t >= CAL0 && t <= CAL1) hist.push(rate);
        if (t > CAL1) {
          const mu = hist.reduce((s, v) => s + v, 0) / hist.length, sd = Math.sqrt(hist.reduce((s, v) => s + (v - mu) ** 2, 0) / (hist.length - 1)) || 1e-3;
          const zz = (rate - mu) / sd; z.push([t, zz]);
          if (alarm === null && zz > P.k) {
            alarm = t; rates = dis.map((d, a) => d / Math.max(1, tot[a]));
            flagged = rates.indexOf(Math.max(...rates));
          }
        } else z.push([t, null]);
        dis = new Array(N).fill(0); tot = new Array(N).fill(0);
      }
      if (opt.cutAt != null && alarm != null && quar == null && t >= opt.cutAt) { quar = t; cut.add(flagged); bad = [flagged, alarm]; }
    }
    return { N, NQ, cont, traffic, z, alarm, flagged, quar, rates, SL, steps: STEPS };
  }

  root.KNSIM = { defaultConfig, run, RES, INTERVAL, CAL0, CAL1, QPER };
})(window);
