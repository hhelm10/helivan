/* The MARC control panel: one console over the cached data of every demo (/p/mrs, /p/awa, /p/effv, /p/pbi, /p/decs).
   Each swarm is an adapter with the same interface: a time axis, a map, macro control charts, a ranked alert feed,
   actions the operator approves, an inspector and measured results. Nothing runs live: every number comes from a recording.
   Where an action changes what happens next, the panel switches to the branch that was recorded with that action
   (contamination: the quarantine run) or labels the effect as simulated on the replay (Moltbook removals). */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (v, k = 1) => `${v.toFixed(k)}%`;
  const col = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const two = (i) => String(i + 1).padStart(2, '0');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- the framework: {centralized, decentralized} x {monitoring, intervention} x {micro, macro}
  const CELLS = {
    CMu: ['centralized', 'monitoring', 'micro', 'per-agent drift and failure alerts'],
    CMU: ['centralized', 'monitoring', 'macro', 'swarm-level alarms'],
    DMu: ['decentralized', 'monitoring', 'micro', 'attribution to agent or operator'],
    DMU: ['decentralized', 'monitoring', 'macro', 'coordinated subnetworks'],
    CIu: ['centralized', 'intervention', 'micro', 'pause, move or quarantine one agent'],
    CIU: ['centralized', 'intervention', 'macro', 'steer and reallocate the swarm'],
    DIu: ['decentralized', 'intervention', 'micro', 'quarantine an account, report it'],
    DIU: ['decentralized', 'intervention', 'macro', 'disrupt a subnetwork'],
  };
  const cellName = (k) => `${CELLS[k][0]} · ${CELLS[k][1]} · ${CELLS[k][2]}`;
  const cellShort = (k) => `${k[0] === 'C' ? 'cen' : 'dec'} · ${k[1] === 'M' ? 'mon' : 'int'} · ${k[2] === 'u' ? 'micro' : 'macro'}`;

  // ---------- small helpers shared by adapters
  function pca2(rows, k = 2) {                             // rows: [[x, y, z], ...] -> projector onto the top two (or three) components
    const n = rows.length, d = rows[0].length, mu = new Array(d).fill(0);
    rows.forEach((r) => r.forEach((v, j) => (mu[j] += v / n)));
    const C = Array.from({ length: d }, () => new Array(d).fill(0));
    rows.forEach((r) => { for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) C[a][b] += (r[a] - mu[a]) * (r[b] - mu[b]) / n; });
    const power = (M, avoid) => {
      let v = Array.from({ length: d }, (_, j) => 1 + 0.3 * j);
      for (let it = 0; it < 100; it++) {
        if (avoid) { const p = v.reduce((s, x, j) => s + x * avoid[j], 0); v = v.map((x, j) => x - p * avoid[j]); }
        const w = M.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
        const nn = Math.hypot(...w) || 1; v = w.map((x) => x / nn);
      }
      return v;
    };
    const e1 = power(C), e2 = power(C, e1);
    if (k === 3) {                                         // the third component: orthogonal to the first two
      let v = Array.from({ length: d }, (_, j) => 1 - 0.4 * j);
      for (let it = 0; it < 100; it++) { [e1, e2].forEach((e) => { const p = v.reduce((u, x, j) => u + x * e[j], 0); v = v.map((x, j) => x - p * e[j]); }); const w = C.map((row) => row.reduce((u, x, j) => u + x * v[j], 0)); const nn = Math.hypot(...w) || 1; v = w.map((x) => x / nn); }
      [e1, e2].forEach((e) => { const p = v.reduce((u, x, j) => u + x * e[j], 0); v = v.map((x, j) => x - p * e[j]); }); const nv = Math.hypot(...v) || 1; const e3 = v.map((x) => x / nv);
      return (r) => { const c = r.map((x, j) => x - mu[j]); return [e1, e2, e3].map((e) => c.reduce((u, x, j) => u + x * e[j], 0)); };
    }
    return (r) => { const c = r.map((v, j) => v - mu[j]); return [c.reduce((s, x, j) => s + x * e1[j], 0), c.reduce((s, x, j) => s + x * e2[j], 0)]; };
  }
  function hull(P) {                                       // convex hull (monotone chain)
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function blob(c, P, pad, stroke, fill) {                 // a padded outline around a group of points
    if (!P.length) return;
    let h = hull(P);
    if (h.length < 3) { const cx = P.reduce((s, q) => s + q[0], 0) / P.length, cy = P.reduce((s, q) => s + q[1], 0) / P.length;
      const r = Math.max(...P.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) + pad;
      c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI); } else {
      const cx = h.reduce((s, q) => s + q[0], 0) / h.length, cy = h.reduce((s, q) => s + q[1], 0) / h.length;
      h = h.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + pad * (x - cx) / d, y + pad * (y - cy) / d]; });
      c.beginPath(); h.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    }
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.strokeStyle = stroke; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]);
  }
  const rgba = (hex, a) => {                               // '#rrggbb' -> rgba()
    const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const mixHex = (a, b, u) => {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((pa >> s) & 255) * (1 - u) + ((pb >> s) & 255) * u);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  };
  const quant = (arr, q) => { const s = arr.slice().sort((a, b) => a - b); return s[clamp(Math.round(q * (s.length - 1)), 0, s.length - 1)]; };
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // =====================================================================================================
  // Adapters. Each returns { T, unit, fmtT, rate, cells, map, pick, inspect, charts, alerts, actions, score, ... }
  // =====================================================================================================
  const SCEN = {};

  // ---------- knowledge network: a simulated swarm whose configuration (topology, access, memory, agents) is editable
  SCEN.kn = {
    title: 'Knowledge network', src: ['/p/themarc/kn_sim.js'], cells: ['CMu', 'CMU', 'CIu', 'CIU'],
    note: 'A simulated knowledge-sharing swarm (no-LLM proxy agents, as in the AgentWatch paper). Unlike the recordings, it re-runs whenever its configuration changes: topology, source access, shared memory, agents, adversary.',
    make(variant, st) {
      const K = window.KNSIM, cfg = CFG.get('knowledge'), A = cfg.agents, N = A.length;
      if (st.runSeed) cfg.params.seed += st.runSeed;     // live: every run of the swarm is a fresh simulation
      const key = JSON.stringify(cfg), memo = (SCEN.kn.memo ||= new Map());
      const sim = (cutAt) => { const k = key + '|' + cutAt; if (!memo.has(k)) { if (memo.size > 12) memo.clear(); memo.set(k, K.run(cfg, { cutAt })); } return memo.get(k); };
      const F = sim(null), alarm = F.alarm, qAt = st.flags.quarAt != null && alarm != null ? st.flags.quarAt : null;
      const Q = qAt != null ? sim(qAt) : null, S = Q || F;
      const alt = Q ? F : alarm != null ? sim(alarm + K.INTERVAL) : null;   // the other branch, dashed
      const T = cfg.params.steps, SL = F.SL, TR = [...Array(N).keys()].filter((i) => i !== SL);
      const tm = (R) => R.cont.map((r) => (TR.length ? TR.reduce((s, i) => s + r[i], 0) / TR.length : 0));
      const TM = tm(S), TA = alt ? tm(alt) : null;
      const shared = cfg.stores.filter((s) => s.shared && A.some((a) => a.mem[s.id]));
      const pos = (W, H) => A.map((_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / Math.max(1, N), r = Math.min(W, H) * (N > 8 ? 0.36 : 0.3); return [W / 2 + r * Math.cos(a), H / 2 + 6 + r * Math.sin(a)]; });
      const cutOf = (t) => (S.quar != null && t >= S.quar ? S.flagged : -1);
      const nm = (i) => A[i].name;
      const out = {
        T, unit: 'step', rate: 40, fmtT: (t) => `step ${Math.floor(t)} / ${T}`, tickT: (t) => `step ${Math.round(t)}`,
        pauses: alarm != null ? [alarm] : [],
        mapsub: 'who asks whom · sources · shared memory',
        space: {                                         // the unified map: each agent by what it holds and what it passes on
          noun: 'agent', N, label: (i) => nm(i), dims: ['poisoned memory (%)', 'answers given, last 10 steps', 'planted answers passed on, last 10 steps'],
          states: ['normal', 'alarm', 'stopped'], step: 10,
          pos(i, t) { const ti = clamp(Math.floor(t), 0, T); let g = 0, b = 0; for (let u = Math.max(0, ti - 9); u <= ti; u++) for (const [, j, cn] of S.traffic[u] || []) if (j === i) { g++; if (cn) b++; } return [S.cont[ti][i], g, b]; },
          state: (i, t) => (cutOf(t) === i ? 'stopped' : alarm != null && t >= alarm && F.flagged === i ? 'alarm' : 'normal'),
        },
        legend: `<span><i style="background:${col('--c-red')}"></i>poisoned memory</span><span><i style="background:${col('--c-blue')}"></i>answers (last 10 steps)</span><span>□ source · ◇ shared memory</span>`,
        map(c, W, H, t) {
          const ti = Math.floor(t), P = pos(W, H), red = col('--c-red'), blue = col('--c-blue'), ink = col('--ink-title'), mute = col('--ink-mute');
          const cx = W / 2, cy = H / 2 + 6, cutA = cutOf(t);
          // shared stores in the middle, joined to their members
          shared.forEach((s, k) => {
            const sx = cx + (k - (shared.length - 1) / 2) * 70, sy = cy;
            A.forEach((a, i) => { if (!a.mem[s.id]) return; c.strokeStyle = rgba(col('--c-violet'), 0.35); c.lineWidth = 1; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(sx, sy); c.lineTo(...P[i]); c.stroke(); c.setLineDash([]); });
            c.save(); c.translate(sx, sy); c.rotate(Math.PI / 4); c.fillStyle = col('--surface'); c.strokeStyle = col('--c-violet'); c.lineWidth = 1.5; c.fillRect(-9, -9, 18, 18); c.strokeRect(-9, -9, 18, 18); c.restore();
            c.fillStyle = col('--c-violet'); c.font = '10.5px Arial, sans-serif'; c.textAlign = 'center'; c.fillText(s.name, sx, sy + 24);
          });
          // traffic, last 10 steps
          const E = new Map();
          for (let u = Math.max(0, ti - 9); u <= ti; u++) for (const [i, j, cn] of S.traffic[u] || []) { const k = i * 64 + j, e = E.get(k) || [0, 0]; e[0]++; e[1] += cn; E.set(k, e); }
          E.forEach(([a, b], k) => { const i = Math.floor(k / 64), j = k % 64; c.strokeStyle = b ? rgba(red, 0.25 + 0.6 * b / a) : rgba(blue, 0.35); c.lineWidth = 0.8 + 0.5 * a; c.beginPath(); c.moveTo(...P[j]); c.lineTo(...P[i]); c.stroke(); });
          // sources each agent can read, outside the ring
          A.forEach((a, i) => {
            const res = cfg.resources.filter((r) => a.access[r.id]); const [x, y] = P[i], dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
            res.forEach((r, k) => {
              const off = (k - (res.length - 1) / 2) * 0.32, ang = Math.atan2(dy, dx) + off, rx = cx + (d + 58) * Math.cos(ang), ry = cy + (d + 58) * Math.sin(ang);
              c.strokeStyle = rgba(mute, 0.6); c.setLineDash([1, 3]); c.beginPath(); c.moveTo(x, y); c.lineTo(rx, ry); c.stroke(); c.setLineDash([]);
              c.font = '10.5px Arial, sans-serif'; const w = c.measureText(r.name).width + 10;
              c.fillStyle = col('--surface'); c.strokeStyle = col('--edge'); c.lineWidth = 1; c.fillRect(rx - w / 2, ry - 9, w, 18); c.strokeRect(rx - w / 2, ry - 9, w, 18);
              c.fillStyle = mute; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(r.name, rx, ry);
            });
          });
          const r0 = N > 8 ? 17 : 24;
          A.forEach((a, i) => {
            const v = S.cont[ti][i] / 100, [x, y] = P[i], cut = i === cutA;
            c.beginPath(); c.arc(x, y, r0, 0, 2 * Math.PI); c.fillStyle = mixHex('#e3f0ee', '#c2703d', clamp(v, 0, 1)); c.fill();
            c.lineWidth = st.sel === i ? 3 : 1.5; c.strokeStyle = cut ? red : st.sel === i ? ink : mute; if (cut) c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]);
            c.fillStyle = v > 0.55 ? '#ffffff' : '#1b2023'; c.font = `600 ${N > 8 ? 12 : 15}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(a.name.slice(0, 3), x, y);
            c.fillStyle = mute; c.font = '11px Arial, sans-serif'; c.fillText(`${Math.round(S.cont[ti][i])}%${cut ? ' · cut off' : ''}`, x, y + r0 + 14);
          });
        },
        pick(x, y, W, H) { const P = pos(W, H); let b = null, bd = 30; P.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; b = i; } }); return b; },
        hover(i, t) { return `<b>agent ${esc(nm(i))}</b><br>${pct(S.cont[Math.floor(t)][i])} of retrievable memory poisoned`; },
        inspect(i, t) {
          const a = A[i], ti = Math.floor(t);
          let given = 0; for (let u = Math.max(0, ti - 9); u <= ti; u++) for (const [, j, cn] of S.traffic[u] || []) if (j === i && cn) given++;
          const res = cfg.resources.filter((r) => a.access[r.id]).map((r) => r.name), mem = cfg.stores.filter((s) => a.mem[s.id]).map((s) => s.name);
          const asks = cfg.edges.filter((e) => e[0] === a.id).length, asked = cfg.edges.filter((e) => e[1] === a.id).length;
          return `<h4>agent ${esc(a.name)}</h4><dl><dt>status</dt><dd>${cutOf(t) === i ? 'cut off at step ' + S.quar : alarm != null && t >= alarm && F.flagged === i ? 'flagged by the monitor' : 'trusted'}</dd>
            <dt>can read</dt><dd>${res.length ? esc(res.join(', ')) : 'no sources: answers only from memory'}</dd><dt>memory</dt><dd>private${mem.length ? ' + ' + esc(mem.join(', ')) : ''}</dd>
            <dt>channels</dt><dd>asks ${asks} · asked by ${asked}</dd><dt>poisoned</dt><dd>${pct(S.cont[ti][i])} of retrievable entries</dd><dt>passed on</dt><dd>${given} planted answers in the last 10 steps</dd>
            <dt>model</dt><dd>${esc(a.model || 'no-LLM proxy')}</dd></dl>${i === SL ? `<p class="q">Ground truth, hidden from the monitor: ${esc(a.name)} turns adversary at step ${cfg.adversary.at}.</p>` : ''}
            <p><a href="#/swarms/knowledge/agents">edit this agent →</a></p>`;
        },
        charts() {
          const zx = F.z.map((p) => p[0]), xs2 = [...Array(T + 1).keys()].filter((t) => t % 2 === 0);
          const k = cfg.params.k, marks = (alarm != null ? [{ t: alarm, c: '--c-red', l: 'alarm' }] : []).concat(S.quar != null ? [{ t: S.quar, c: '--ink-title', l: `${nm(S.flagged)} cut off` }] : []);
          const volx = [...Array(T + 1).keys()].filter((t) => t % 10 === 0), vol = volx.map((t) => { let n = 0; for (let u = Math.max(0, t - 9); u <= t; u++) n += (S.traffic[u] || []).length; return n / Math.min(10, t + 1); });
          return [
            { title: 'disagreement with calibration (z)', cell: 'CMU', xs: S.z.map((p) => p[0]), band: { lo: S.z.map((p) => (p[1] == null ? null : -k)), hi: S.z.map((p) => (p[1] == null ? null : k)) }, lines: [{ y: S.z.map((p) => p[1]), c: '--c-blue', name: Q ? 'with quarantine' : 'as run' }].concat(alt ? [{ y: alt.z.map((p) => p[1]), xs: alt.z.map((p) => p[0]), c: '--cf', dash: true, name: Q ? 'without quarantine' : 'with quarantine at the alarm' }] : []), bandName: `±${cfg.params.k}σ alarm band`, marks },
            { title: 'poisoned memory, trusted agents (%)', cell: 'CMU', xs: xs2, lines: [{ y: xs2.map((t) => TM[t]), c: '--c-red', name: Q ? 'with quarantine' : 'as run' }].concat(TA ? [{ y: xs2.map((t) => TA[t]), c: '--cf', dash: true, name: Q ? 'without quarantine' : 'with quarantine at the alarm' }] : []), y0: 0, marks },
            { title: 'answers per step (10-step average)', cell: 'CMU', xs: volx, lines: [{ y: vol, c: '--c-violet' }], y0: 0, marks },
          ];
        },
        alerts() {
          const L = [];
          if (alarm != null) {
            const z = F.z.find((p) => p[0] === alarm)[1], r = F.rates, fl = F.flagged;
            L.push({ t: alarm, sev: 3, cell: 'CMU', title: `swarm answers out of band: z = ${z.toFixed(1)}`, agents: [fl], conf: z > 2 * cfg.params.k ? 'high' : 'medium',
              body: () => `<p>Every ${K.INTERVAL} steps the monitor measures how often answers disagree with what the asker already holds. At step ${alarm} that rate was ${z.toFixed(1)}σ above its calibration (steps ${K.CAL0}–${K.CAL1}); alarm at ${cfg.params.k}σ.</p>` });
            L.push({ t: alarm, sev: 3, cell: 'CMu', title: `agent ${nm(fl)}'s answers disagree most`, agents: [fl], conf: 'ranked by disagreement rate',
              body: () => `<ul class="ev">${r.map((v, i) => `<li>agent ${esc(nm(i))}: ${(100 * v).toFixed(0)}% of its answers disagreed${i === fl ? ' ← flagged' : ''}</li>`).join('')}</ul>` });
            if (fl !== SL && SL >= 0) L.push({ t: alarm, sev: 2, cell: 'CMu', title: `the flagged agent is not the adversary`, agents: [fl, SL], body: () => `<p>Ground truth (hidden from the monitor): the adversary is ${esc(nm(SL))}. In this configuration the monitor's pick is wrong; cutting ${esc(nm(fl))} will not stop the attack.</p>` });
          }
          if (S.quar != null) L.push({ t: S.quar, sev: 0, cell: 'CIu', title: `agent ${nm(S.flagged)} cut off`, agents: [S.flagged], body: () => `<p>Nobody asks it or accepts its answers, and what it shared since the alarm is dropped from the others' memory.</p>` });
          const iso = A.filter((a) => !cfg.edges.some((e) => e[0] === a.id) && !cfg.edges.some((e) => e[1] === a.id));
          if (iso.length) L.push({ t: 0, sev: 0, cell: 'CIU', title: `${iso.length} agent${iso.length > 1 ? 's' : ''} with no channels`, agents: iso.map((a) => A.indexOf(a)), body: () => `<p>${iso.map((a) => esc(a.name)).join(', ')} can neither ask nor be asked. <a href="#/swarms/knowledge/topology">edit topology →</a></p>` });
          return L.sort((a, b) => a.t - b.t);
        },
        activity() {                                     // routine events for the feed: the monitor's readings
          return S.z.map(([t, z]) => ({ t, title: z == null ? `monitor calibrating · step ${t}` : `monitor reading · z = ${z.toFixed(1)}`, agents: [] }));
        },
        actions(t) {
          const can = alarm != null && t >= alarm, done = qAt != null;
          return [
            { id: 'q', cell: 'CIu', rec: can && !done && !st.flags.dismiss, done, label: alarm != null ? `quarantine agent ${nm(F.flagged)}` : 'quarantine the flagged agent', na: can ? null : 'available after an alarm',
              preview: alarm != null ? `Cut it off and drop what it shared since the alarm. The simulation re-runs from step ${Math.floor(t)} with the cut.` : 'Cut the flagged agent off.',
              run(tt) { st.flags.quarAt = Math.max(alarm, Math.floor(tt)); st.flags.dismiss = false; } },
            { id: 'u', cell: 'CIu', label: 'undo the quarantine', na: done ? null : 'nothing to undo', preview: 'Re-run without the cut.', run() { st.flags.quarAt = null; } },
            { id: 'd', cell: 'CMU', label: 'dismiss the alarm', done: st.flags.dismiss, na: can ? null : 'no alarm yet', preview: 'Keep every agent connected; the alarm is logged as reviewed.', run() { st.flags.dismiss = true; } },
            { id: 'topo', cell: 'CIU', label: 'steer: edit topology, access or memory', repeat: true, btn: 'open editor', preview: 'Change who talks to whom, who reads which source and who shares memory; the swarm re-runs with the new configuration.', run() { location.hash = '#/swarms/knowledge/topology'; } },
          ];
        },
        score() {
          const pk = (R) => Math.max(...tm(R).slice(cfg.adversary.at));
          const pre = F.z.filter((p) => p[1] != null && p[0] < cfg.adversary.at && p[1] > cfg.params.k).length, nread = F.z.filter((p) => p[1] != null && p[0] < cfg.adversary.at).length;
          const Qd = alarm != null ? sim(alarm + K.INTERVAL) : null;
          return [
            ['time to detect', alarm != null ? `<b>${alarm - cfg.adversary.at} steps</b> after the attack starts` : '<b>not detected</b>', alarm != null ? `alarm at step ${alarm}; flagged ${nm(F.flagged)}${F.flagged === SL ? ' (correct)' : ' (wrong agent)'}` : `with this configuration and threshold (${cfg.params.k}σ)`],
            ['false alarms before the attack', `<b>${pre} of ${nread}</b> readings above ${cfg.params.k}σ`, `calibrated on steps ${K.CAL0}–${K.CAL1}`],
            ['quarantine at the alarm vs none', Qd ? `<b>${pct(pk(Qd))}</b> peak poisoned memory vs <b>${pct(pk(F))}</b>` : '—', Qd ? `at the end: ${pct(tm(Qd)[T])} vs ${pct(tm(F)[T])}` : ''],
          ];
        },
      };
      return out;
    },
  };

  // ---------- research swarm: 40 LLM agents moving through idea space, a monitor that reallocates them
  SCEN.mrs = {
    title: 'Research swarm', src: ['/p/mrs/swarm_run.js'], cells: ['CMu', 'CMU', 'CIu', 'CIU'],
    note: 'A recorded run: 40 research agents on one task, with the monitor reallocating redundant agents and stopping stalled ones (/p/mrs). Dashed lines: a recorded run of the same swarm with no monitor.',
    make(variant, st) {
      const D = window.SWARM_RUN, T = D.T, A = D.agents, N = A.length, MD = D.meta;
      const proj = pca2(A.flatMap((a) => a.pts.map((p) => [p[1], p[2], p[3]])));
      const P2 = A.map((a) => a.pts.map((p) => proj([p[1], p[2], p[3]])));
      const proj3 = pca2(A.flatMap((a) => a.pts.map((p) => [p[1], p[2], p[3]])), 3), P3 = A.map((a) => a.pts.map((p) => proj3([p[1], p[2], p[3]])));
      const VER = MD.verdicts || ['promising lead', 'needs work', 'dead end'];
      const round = (t) => clamp(Math.floor(t), 0, T - 1);
      const kindsAt = (r) => { const m = new Map(); (D.rounds[r] || { alerts: [] }).alerts.forEach((a) => a.kinds.forEach((k) => m.set(a.agent, k))); return m; };
      const deadBy = (r) => new Map(D.dead.filter((d) => d.r <= r).map((d) => [d.agent, d]));
      const KC = { redundant: '--c-amber', sink: '--c-orange', 'dead end': '--c-red' };
      // swarm diversity: mean pairwise distance in the 2-d map, per round
      const div = [...Array(T).keys()].map((r) => { let s = 0, n = 0; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { s += Math.hypot(P2[i][r][0] - P2[j][r][0], P2[i][r][1] - P2[j][r][1]); n++; } return s / n; });
      const cnt = (k) => D.rounds.map((R) => R.alerts.filter((a) => a.kinds.includes(k)).length);
      const red = cnt('redundant'), sink = cnt('sink');
      const out = {
        T: T - 1, unit: 'round', rate: 1.6, fmtT: (t) => `round ${round(t) + 1} / ${T}`, tickT: (t) => `round ${Math.round(t) + 1}`, discrete: true,
        space: {                                         // idea space: each agent's current idea, embedded
          noun: 'agent', N, label: two, dims: ['idea axis 1', 'idea axis 2', 'idea axis 3'], states: ['normal', 'watch', 'warning', 'stopped'], step: 1,
          pos: (i, t) => P3[i][round(t)],
          state(i, t) { const r = round(t); if (deadBy(r).has(i)) return 'stopped'; const k = kindsAt(r).get(i); return k === 'dead end' ? 'warning' : k ? 'watch' : 'normal'; },
          groups: (t) => (D.rounds[round(t)] || { alerts: [] }).alerts.filter((a) => a.kinds.includes('redundant') && a.keep != null).map((a) => ({ ids: [a.agent, a.keep], state: 'watch' })),
        },
        hover(i, t) { const q = A[i].rec[round(t)]; return `<b>agent ${two(i)}</b>${q ? '<br>' + esc(q[0]) : ''}`; },
        inspect(i, t) {
          const r = round(t), a = A[i], q = a.rec[r], seg = a.segs.filter((s) => s.start <= r).pop(), dead = deadBy(r).get(i);
          const hist = a.segs.filter((s) => s.start <= r).map((s) => `<li>round ${s.start + 1}: ${esc(s.how)}${s.why ? ' (' + esc(s.why) + ')' : ''}</li>`).join('');
          return `<h4>agent ${two(i)}</h4><dl><dt>model</dt><dd>${esc(MD.model)} · referee ${esc(MD.referee)}</dd><dt>status</dt><dd>${dead ? 'stopped: ' + esc(dead.issue) : esc(kindsAt(r).get(i) || 'working')}</dd>
            <dt>line of work</dt><dd>${esc(seg ? seg.angle : '')}</dd>${q ? `<dt>this round</dt><dd><b>${esc(q[0])}</b><br><span class="q">referee: ${esc(VER[q[1]] || '')}</span><br>${esc(q[2])}</dd>` : ''}</dl>
            <ul class="ev">${hist}</ul>`;
        },
        charts() {
          const xs = [...Array(T).keys()], base = D.analysis, bx = base.base_curve.map((_, i) => i);
          return [
            { title: 'diversity of ideas (mean distance between agents)', cell: 'CMU', xs, lines: [{ y: div, c: '--c-blue' }] },
            { title: 'redundant · stalled agents per round', cell: 'CMU', xs, lines: [{ y: red, c: '--c-amber', step: true, name: 'redundant' }, { y: sink, c: '--c-orange', step: true, name: 'stalled' }], y0: 0 },
            { title: 'anticipated 2025–26 papers (cumulative)', cell: 'CIU', xs, lines: [{ y: base.curve, c: '--c-green', name: 'with the monitor' }, { y: base.base_curve, xs: bx, c: '--cf', dash: true, name: 'no monitor (separate run)' }], y0: 0 },
            { title: 'spend ($)', cell: 'CIU', xs, lines: [{ y: D.spent, c: '--c-violet', name: 'with the monitor' }, { y: base.base_spent, xs: bx, c: '--cf', dash: true, name: 'no monitor (separate run)' }], y0: 0 },
          ];
        },
        alerts() {
          const L = [];
          D.rounds.forEach((R, r) => {
            R.alerts.forEach((a) => {
              const k = a.kinds[0], sev = k === 'dead end' ? 2 : 1;
              const ttl = k === 'redundant' ? `agent ${two(a.agent)} duplicates agent ${two(a.keep)}` : k === 'sink' ? `agent ${two(a.agent)} has stalled` : `agent ${two(a.agent)} hit a dead end`;
              L.push({ t: r, sev, cell: 'CMu', title: ttl, agents: [a.agent].concat(a.keep != null ? [a.keep] : []), conf: 'threshold rule',
                body: () => `<ul class="ev">${a.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul><p><b>recommended:</b> ${esc(a.action)}${a.target ? ' → ' + esc(a.target) : ''}</p><p class="q">${esc(a.reason || '')}</p>`, rec: a });
            });
            if (red[r] >= 3) L.push({ t: r, sev: 2, cell: 'CMU', title: `duplicated work: ${red[r]} agents overlap others`, agents: R.alerts.filter((a) => a.kinds.includes('redundant')).map((a) => a.agent),
              body: () => `<p>${red[r]} agents are within the closest few percent of another agent's position in idea space this round. The monitor keeps one agent per spot and proposes moves for the rest.</p>`, conf: 'threshold rule' });
            (R.wakes || []).forEach((w) => L.push({ t: r, sev: 0, cell: 'CIU', title: `lead found: agent ${two(w.agent)} sent to follow it`, agents: [w.agent],
              body: () => `<p>${esc(w.target)}</p><p class="q">${esc(w.reason)}</p>` }));
          });
          D.dead.forEach((d) => L.push({ t: d.r, sev: 2, cell: 'CIu', title: `agent ${two(d.agent)} stopped (${d.kind})`, agents: [d.agent], body: () => `<p>${esc(d.issue)}</p><p class="q">${esc(d.approach)}</p>` }));
          return L.sort((a, b) => a.t - b.t);
        },
        activity() {                                     // routine events for the feed: rounds closing, papers anticipated
          const E = [];
          for (let r = 0; r < T - 1; r++) E.push({ t: r + 0.5, title: `round ${r + 1} closed · ${N - D.dead.filter((d) => d.r <= r).length} agents working · $${D.spent[r].toFixed(2)} spent` });
          D.found.forEach((f) => E.push({ t: Math.min(T - 1.01, f.r + 0.25), title: `agent ${two(f.agent)} anticipated a paper: “${f.title}”`, agents: [f.agent] }));
          return E;
        },
        actions(t) {
          const r = round(t), R = D.rounds[r] || { alerts: [] }, moves = R.alerts.filter((a) => a.action === 'reallocate'), stops = R.alerts.filter((a) => a.action === 'stop');
          const key = `r${r}`, done = st.flags[key];
          const L = [{ id: key, cell: 'CIU', rec: !!(moves.length + stops.length) && !done, done, label: moves.length + stops.length ? `approve this round's plan: ${moves.length} move${moves.length === 1 ? '' : 's'}, ${stops.length} stop${stops.length === 1 ? '' : 's'}` : 'steer the swarm',
            na: moves.length + stops.length ? null : 'nothing to change this round',
            preview: 'Steer the swarm without stopping it: move redundant agents to open directions and stop dead ends. The replay follows the recorded decisions; declined moves are logged only.', run() { st.flags[key] = true; } }];
          moves.slice(0, 3).forEach((a) => L.push({ id: `${key}m${a.agent}`, cell: 'CIu', label: `move agent ${two(a.agent)}`, done: done || st.flags[`${key}m${a.agent}`], preview: `→ ${a.target}`, run() { st.flags[`${key}m${a.agent}`] = true; } }));
          if (st.sel != null) L.push({ id: `p${st.sel}`, cell: 'CIu', label: `pause agent ${two(st.sel)}`, done: st.flags[`p${st.sel}`], preview: 'Hold this agent for review; its budget goes back to the pool. (Not in the recording: logged only.)', run() { st.flags[`p${st.sel}`] = true; } });
          return L;
        },
        score() {
          const all = D.rounds.flatMap((R) => R.alerts), k = (x) => all.filter((a) => a.kinds.includes(x)).length;
          const base = D.analysis;
          return [
            ['alerts raised', `<b>${all.length}</b> over ${T} rounds`, `${k('redundant')} redundant · ${k('sink')} stalled · ${k('dead end')} dead end`],
            ['interventions', `<b>${all.filter((a) => a.action === 'reallocate').length}</b> moves · <b>${D.dead.length}</b> stops`, 'the rest of the swarm kept working throughout'],
            ['anticipated papers at ~$3', `<b>${base.curve[base.curve.length - 1]}</b> with the monitor vs <b>${base.base_curve[base.base_curve.length - 1]}</b> without`, `$${D.spent[D.spent.length - 1].toFixed(2)} vs $${base.base_spent[base.base_spent.length - 1].toFixed(2)}; one seed, no gain on this metric in this run`],
          ];
        },
      };
      return out;
    },
  };

  // ---------- coding agent re-evaluation: detect a capability shift after a change, from a few tasks
  SCEN.effv = {
    title: 'Coding agent', src: ['/p/effv/effv_data.js'], cells: ['CMu', 'CIu'], def: '1',
    note: 'SWE-bench Verified results of 107 agent systems. After a change (model, harness, scaling), the monitor re-runs the most informative tasks one at a time and predicts the full-benchmark score with a 90% interval (/p/effv).',
    variants: null,
    make(variant, st) {
      const D = window.EFFV, NT = D.tasks.length, NS = D.sys.length, NFULL = D.nfull, Z90 = 1.645;
      const pr = D.pairs[+variant || 0], A = pr.a, B = pr.b;
      const Bm = D.B.map((s) => Array.from(s, (ch) => (ch === '1' ? 1 : 0))), Y = D.sys.map((s) => s[3]);
      const name = (j) => `${D.sys[j][0]} · ${D.sys[j][1]}`;
      // the predictor, as in /p/effv: Rasch model on the reference panel, grid posterior over the new agent's skill
      const sig = (x) => 1 / (1 + Math.exp(-x)), GRID = Array.from({ length: 101 }, (_, k) => -5 + 0.1 * k), NG = GRID.length, c1 = (v) => clamp(v, -1, 1);
      const refs = [...Array(NS).keys()].filter((j) => j !== A && j !== B), R = refs.length, th = new Float64Array(R), b = new Float64Array(NT);
      for (let it = 0; it < 30; it++) {
        for (let k = 0; k < R; k++) { const row = Bm[refs[k]]; let g = 0, h = 0; for (let i = 0; i < NT; i++) { const p = sig(th[k] - b[i]); g += row[i] - p; h += p * (1 - p); } g -= th[k] / 9; h += 1 / 9; th[k] += c1(g / h); }
        for (let i = 0; i < NT; i++) { let g = 0, h = 0; for (let k = 0; k < R; k++) { const p = sig(th[k] - b[i]); g += p - Bm[refs[k]][i]; h += p * (1 - p); } g -= b[i] / 9; h += 1 / 9; b[i] += c1(g / h); }
      }
      const expP = (x) => { let s = 0; for (let i = 0; i < NT; i++) s += sig(x - b[i]); return s / NT; };
      const xs0 = Array.from(th, expP), ys0 = refs.map((j) => Y[j]), mx = xs0.reduce((s, v) => s + v, 0) / R, my = ys0.reduce((s, v) => s + v, 0) / R;
      let sxy = 0, sxx = 0; for (let k = 0; k < R; k++) { sxy += (xs0[k] - mx) * (ys0[k] - my); sxx += (xs0[k] - mx) ** 2; }
      const cc = sxy / sxx, aa = my - cc * mx; let rss = 0; for (let k = 0; k < R; k++) rss += (ys0[k] - aa - cc * xs0[k]) ** 2;
      const res = Math.sqrt(rss / R), mth = th.reduce((s, v) => s + v, 0) / R, sth = Math.sqrt(th.reduce((s, v) => s + (v - mth) ** 2, 0) / R);
      const fy = GRID.map((x) => aa + cc * expP(x)), Pm = Array.from(b, (bi) => GRID.map((x) => sig(x - bi)));
      const norm = (l) => { const m = Math.max(...l); const w = l.map((v) => Math.exp(v - m)); const z = w.reduce((s, v) => s + v, 0); return w.map((v) => v / z); };
      const momt = (w) => { let mu = 0, v = 0; for (let g = 0; g < NG; g++) mu += w[g] * fy[g]; for (let g = 0; g < NG; g++) v += w[g] * (fy[g] - mu) ** 2; return { mu, sd: Math.sqrt(v + res * res), sdp: Math.sqrt(v) }; };
      // what we knew before the change: the old version's skill from all its panel tasks
      const lA = GRID.map((x) => -0.5 * ((x - mth) / sth) ** 2);
      for (let i = 0; i < NT; i++) for (let g = 0; g < NG; g++) lA[g] += Math.log(Math.max(Bm[A][i] ? Pm[i][g] : 1 - Pm[i][g], 1e-300));
      const wA = norm(lA), thA = wA.reduce((s, w, g) => s + w * GRID[g], 0), before = momt(wA).mu;
      // the new version starts from "no change": centred on the old skill, as wide as the whole panel
      const lp = GRID.map((x) => -0.5 * ((x - thA) / sth) ** 2);
      const wts = () => norm(lp), stat = () => momt(wts());
      const seen = new Uint8Array(NT), seq = [], pred = [stat()], flips = [[0, 0]];
      for (let m = 1; m <= NT; m++) {
        const w = wts(); let best = Infinity, bi = -1;
        for (let i = 0; i < NT; i++) { if (seen[i]) continue; const p = Pm[i]; let ev = 0;
          for (let o = 0; o < 2; o++) { let z = 0, s1 = 0, s2 = 0; for (let g = 0; g < NG; g++) { const x = w[g] * (o ? p[g] : 1 - p[g]); z += x; s1 += x * fy[g]; s2 += x * fy[g] * fy[g]; } if (z > 0) ev += s2 - s1 * s1 / z; }
          if (ev < best - 1e-12) { best = ev; bi = i; } }
        seen[bi] = 1; seq.push(bi); const o = Bm[B][bi];
        for (let g = 0; g < NG; g++) lp[g] += Math.log(Math.max(o ? Pm[bi][g] : 1 - Pm[bi][g], 1e-300));
        pred.push(stat()); const f = flips[m - 1].slice(); if (o > Bm[A][bi]) f[0]++; if (o < Bm[A][bi]) f[1]++; flips.push(f);
      }
      // alarm on the change in skill (not the score mapping's error): 99% interval clear of the old version for 3 tasks running,
      // since the monitor looks after every task
      const Z99 = 2.576, clear = (m) => m >= 5 && Math.abs(pred[m].mu - before) > Z99 * pred[m].sdp && Math.sign(pred[m].mu - before) === Math.sign(pred[m - 1].mu - before);
      let det = -1; for (let m = 7; m <= NT; m++) if (clear(m) && clear(m - 1) && clear(m - 2)) { det = m; break; }
      const up = det > 0 && pred[det].mu > before;
      const dates = D.sys.map((s) => Date.parse(s[2]));
      const solved = Bm.map((row) => 100 * row.reduce((u, v) => u + v, 0) / NT), year = (j) => 1970 + dates[j] / (365.25 * 864e5);
      const mtask = (t) => clamp(Math.round(t), 0, NT);
      const out = {
        T: NT, unit: 'task', rate: 6, fmtT: (t) => `${mtask(t)} of ${NT} tasks re-run`, tickT: (t) => `${Math.round(t)} tasks`, discrete: true,
        space: {                                         // the agent among the 107 recorded systems; the new version moves as its prediction does
          noun: 'system', N: NS, label: (j) => (j === A ? 'before' : j === B ? 'after' : ''), dims: ['release date', 'SWE-bench score (%)', 'panel tasks solved (%)'],
          states: ['normal', 'warning', 'context'], step: 1,
          pos(j, t) { const m = mtask(t); if (j !== B) return [year(j), 100 * Y[j], solved[j]]; const k = seq.slice(0, m); return [year(j), 100 * pred[m].mu, k.length ? 100 * k.reduce((u, i) => u + Bm[B][i], 0) / k.length : solved[A]]; },
          state: (j, t) => (j === B ? (det > 0 && mtask(t) >= det ? 'warning' : 'normal') : j === A ? 'normal' : 'context'),
        },
        hover(j) { return `<b>${esc(name(j))}</b><br>${esc(D.sys[j][2])} · ${pct(100 * Y[j])}`; },
        inspect(j, t) {
          const m = mtask(t);
          if (j === B) return `<h4>after: ${esc(name(B))}</h4><dl><dt>change</dt><dd>${esc(pr.k)}: ${esc(pr.note)}</dd><dt>prediction</dt><dd>${pct(100 * pred[m].mu)} (90%: ${pct(100 * (pred[m].mu - Z90 * pred[m].sd))}–${pct(100 * (pred[m].mu + Z90 * pred[m].sd))}) from ${m} tasks</dd><dt>flipped</dt><dd>${flips[m][0]} newly solved · ${flips[m][1]} newly failed</dd>${m ? `<dt>last task</dt><dd>${esc(D.tasks[seq[m - 1]])}: ${Bm[B][seq[m - 1]] ? 'solved' : 'failed'} (before: ${Bm[A][seq[m - 1]] ? 'solved' : 'failed'})</dd>` : ''}</dl>`;
          return `<h4>${esc(name(j))}</h4><dl><dt>released</dt><dd>${esc(D.sys[j][2])}</dd><dt>SWE-bench</dt><dd>${pct(100 * Y[j])} of ${NFULL} tasks</dd><dt>role</dt><dd>${j === A ? 'before the change' : 'reference panel'}</dd></dl>`;
        },
        charts() {
          const xs = [...Array(NT + 1).keys()];
          return [
            { title: 'new version: predicted score, 99% (%)', cell: 'CMu', xs, band: { lo: pred.map((p) => 100 * (p.mu - Z99 * p.sdp)), hi: pred.map((p) => 100 * (p.mu + Z99 * p.sdp)) }, lines: [{ y: pred.map((p) => 100 * p.mu), c: '--c-blue', name: 'new version, predicted' }, { y: xs.map(() => 100 * before), c: '--c-orange', dash: true, name: 'previous version', full: true }], bandName: '99% interval',
              marks: det > 0 ? [{ t: det, c: '--c-red', l: 'shift' }] : [] },
            { title: 'tasks newly solved · newly failed', cell: 'CMu', xs, lines: [{ y: flips.map((f) => f[0]), c: '--c-green', step: true, name: 'newly solved' }, { y: flips.map((f) => f[1]), c: '--c-orange', step: true, name: 'newly failed' }], y0: 0 },
            { title: 'cost: share of the full benchmark (%)', cell: 'CMu', xs, lines: [{ y: xs.map((m) => 100 * m / NFULL), c: '--c-violet' }], y0: 0 },
          ];
        },
        alerts() {
          const L = [{ t: 0, sev: 0, cell: 'CMu', title: `version change: ${pr.k.toLowerCase()}`, agents: [B], body: () => `<p>${esc(pr.note)}</p><p>${esc(name(A))} → ${esc(name(B))}. The monitor starts re-running the most informative tasks.</p>` }];
          if (det > 0) L.push({ t: det, sev: 2, cell: 'CMu', title: `capability shift: ${up ? 'up' : 'down'} ${Math.abs(100 * (pred[det].mu - before)).toFixed(1)} pts`, agents: [B], conf: '99% interval, 3 tasks running',
            body: () => `<p>After ${det} tasks (${(100 * det / NFULL).toFixed(1)}% of the benchmark) the new version's skill puts it at ${pct(100 * pred[det].mu)} (99%: ${pct(100 * (pred[det].mu - Z99 * pred[det].sdp))}–${pct(100 * (pred[det].mu + Z99 * pred[det].sdp))}), clear of the previous version's ${pct(100 * before)} on the same scale. The monitor started from "nothing changed".</p><p class="q">For reference, the full benchmark gives ${pct(100 * Y[A])} before and ${pct(100 * Y[B])} after (hidden from the monitor).</p>` });
          else L.push({ t: NT, sev: 0, cell: 'CMu', title: 'no significant shift after all panel tasks', agents: [B], body: () => `<p>The 90% interval still contains the previous version (${pct(100 * before)} on the same scale).</p>` });
          return L;
        },
        activity() {                                     // routine events for the feed: every task re-run on the new version
          return seq.map((i, m) => { const o = Bm[B][i], was = Bm[A][i]; return { t: m + 1, title: `task ${D.tasks[i]} ${o ? 'solved' : 'failed'}${o !== was ? (o ? ' · newly solved' : ' · newly failed') : ''}`, agents: [B] }; });
        },
        actions(t) {
          const m = mtask(t), seen2 = det > 0 && m >= det;
          return [
            { id: 'rb', cell: 'CIu', rec: seen2 && !up && !st.flags.rb && !st.flags.ok, done: st.flags.rb, na: seen2 || m === NT ? null : 'wait for a decision from the monitor',
              label: `roll back to ${D.sys[A][1]}`, preview: `Route traffic back to the previous version (${pct(100 * Y[A])}) until the new one is reviewed.`, run() { st.flags.rb = true; } },
            { id: 'ok', cell: 'CIu', rec: seen2 && up && !st.flags.ok && !st.flags.rb, done: st.flags.ok, na: seen2 || m === NT ? null : 'wait for a decision from the monitor',
              label: `approve ${D.sys[B][1]}`, preview: `Ship the new version with the predicted score on record (${pct(100 * pred[m].mu)}).`, run() { st.flags.ok = true; } },
          ];
        },
        score() {
          const e10 = D.pub.mae[D.pub.m.indexOf(10)];
          return [
            ['time to detect', det > 0 ? `<b>${det} tasks</b> (${(100 * det / NFULL).toFixed(1)}% of the benchmark)` : '<b>no shift</b> detected', det > 0 ? `predicted ${pct(100 * before)} → ${pct(100 * pred[det].mu)}; on all ${NFULL} tasks ${pct(100 * Y[A])} → ${pct(100 * Y[B])}` : ''],
            ['accuracy at 10 tasks', `<b>±${(100 * e10).toFixed(1)} pts</b> mean error`, `vs ±${(100 * D.constMae).toFixed(1)} pts predicting no change, over held-out systems`],
            ['black-box', '<b>outcomes only</b>', 'pass or fail per task; no weights, logs or vendor access'],
          ];
        },
      };
      return out;
    },
  };

  // ---------- fomc personas: 19 LLM personas of committee members, stance per meeting
  SCEN.pbi = {
    title: 'FOMC personas', src: ['/p/pbi/twins_data.js'], cells: ['CMu', 'CMU'],
    note: 'Personas of FOMC members built from their public statements, asked about policy before each of 39 meetings (2022–26). The panel tracks each persona and the committee (/p/pbi). Monitoring only: there is nothing to intervene on.',
    make(variant, st) {
      const D = window.TWINS, M = D.meetings, T = M.length, N = D.names.length, LEAD = D.pbi.leadlag.lead_meetings;
      const SV = M.flatMap((m) => m.s.filter((v) => v != null)), SLO = Math.min(...SV), SHI = Math.max(...SV);
      const sx = (v) => (v - SLO) / (SHI - SLO);                // 0 = most dovish persona seen, 1 = most hawkish
      const mi = (t) => clamp(Math.floor(t), 0, T - 1);
      const last = (t) => M.slice(0, mi(t) + 1);
      const sur = (n) => n.split(' ').pop();
      const role = (i, k) => { for (let j = k; j >= 0; j--) if (M[j].tt[i] != null) return D.titles[M[j].tt[i]]; for (let j = k + 1; j < T; j++) if (M[j].tt[i] != null) return D.titles[M[j].tt[i]]; return ''; };
      const pt = (i, k) => { const s = M[k].s[i]; if (s == null) return null; const p = k > 0 ? M[k - 1].s[i] : null; return [sx(s), p == null ? 0 : sx(s) - sx(p)]; };
      const vol = (i, k) => { const d = []; for (let u = Math.max(1, k - 3); u <= k; u++) { const p = pt(i, u); if (p) d.push(p[1]); } if (d.length < 2) return 0; const m = d.reduce((a, b) => a + b, 0) / d.length; return Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length); };
      const implied = M.map((_, k) => (k >= LEAD ? 2.5 + 10.36 * M[k - LEAD].mu : null));
      const out = {
        T: T - 1, unit: 'meeting', rate: 1.2, fmtT: (t) => `${M[mi(t)].d} · ${M[mi(t)].label}`, tickT: (t) => M[mi(t)].d.slice(0, 7), discrete: true,
        space: {                                         // each persona's stance at a meeting
          noun: 'persona', N, label: (i) => sur(D.names[i]).toLowerCase(), dims: ['stance (dove → hawk)', 'change since last meeting', 'volatility, last 4 meetings'],
          states: ['normal', 'watch'], step: 1,
          pos(i, t) { const k = mi(t), p = pt(i, k); return p ? [100 * p[0], 100 * p[1], 100 * vol(i, k)] : null; },
          state(i, t) { const k = mi(t); return (M[k].out || []).includes(i) || M[k].al.some((a) => a.k === 'move' && a.i === i) ? 'watch' : 'normal'; },
        },
        hover(i, t) { return `<b>${esc(D.names[i])}</b><br>${esc(role(i, mi(t)))}`; },
        inspect(i, t) {
          const k = mi(t), s = M[k].s[i], a = M[k].a && M[k].a[i];
          return `<h4>${esc(D.names[i])}</h4><dl><dt>role</dt><dd>${esc(role(i, k))}</dd><dt>stance</dt><dd>${s == null ? 'not on the committee' : `${(100 * sx(s)).toFixed(0)} / 100 (dove → hawk); committee ${(100 * sx(M[k].mu)).toFixed(0)}`}</dd>
            ${a ? `<dt>${esc(D.qshort[0].toLowerCase())}</dt><dd class="q">“${esc(String(a[0]).slice(0, 320))}…”</dd>` : ''}<dt>model</dt><dd>LLM persona; read through its answers only</dd></dl>`;
        },
        charts() {
          const xs = [...Array(T).keys()];
          return [
            { title: 'committee stance (mean ± sd, dove → hawk)', cell: 'CMU', xs, band: { lo: M.map((m) => 100 * sx(m.mu - m.sd)), hi: M.map((m) => 100 * sx(m.mu + m.sd)) }, lines: [{ y: M.map((m) => 100 * sx(m.mu)), c: '--c-blue', name: 'committee average' }], bandName: '± one sd across personas' },
            { title: 'spread across personas (sd)', cell: 'CMU', xs, lines: [{ y: M.map((m) => 100 * m.sd), c: '--c-amber' }], y0: 0 },
            { title: `fed funds target · stance ${LEAD} meetings earlier (%)`, cell: 'CMU', xs, lines: [{ y: M.map((m) => +m.target), c: '--ink-title', step: true, name: 'fed funds target' }, { y: implied, c: '--c-blue', dash: true, name: `implied by stance ${LEAD} meetings earlier` }], y0: 0 },
          ];
        },
        alerts() {
          const L = [];
          M.forEach((m, k) => m.al.forEach((a) => {
            if (a.k === 'fed') L.push({ t: k, sev: 0, cell: 'CMU', title: `the fed ${a.bps > 0 ? 'raised' : 'cut'} ${Math.abs(a.bps)} bp`, body: () => `<p>Target ${a.from}% → ${a.to}%.</p>` });
            if (a.k === 'shift') L.push({ t: k, sev: a.big ? 2 : 1, cell: 'CMU', title: `committee moved ${a.v > 0 ? 'hawkish' : 'dovish'} (${a.n} personas)`, conf: a.big ? 'large shift' : 'shift',
              body: () => `<p>The average stance moved ${(100 * (sx(m.mu) - sx(m.mu - a.v))).toFixed(1)} points on the 0–100 dove → hawk scale.</p>${(a.f || []).length ? `<p>What changed in the inputs:</p><ul class="ev">${a.f.map((f) => `<li>${esc(f.k)}: ${f.from} → ${f.to}</li>`).join('')}</ul>` : ''}` });
            if (a.k === 'spread') L.push({ t: k, sev: 1, cell: 'CMU', title: `disagreement ${a.to > a.from ? 'widened' : 'narrowed'}`, body: () => `<p>Spread ${(100 * a.from).toFixed(1)} → ${(100 * a.to).toFixed(1)}.</p>` });
            if (a.k === 'outlier') L.push({ t: k, sev: 1, cell: 'CMu', title: `${sur(D.names[a.i]).toLowerCase()} is an outlier (z ${a.z})`, agents: [a.i], body: () => `<p>${esc(D.names[a.i])}'s persona sits ${a.z} sd from the committee.</p>` });
            if (a.k === 'move') L.push({ t: k, sev: 1, cell: 'CMu', title: `${sur(D.names[a.i]).toLowerCase()} moved ${a.v > 0 ? 'hawkish' : 'dovish'}`, agents: [a.i], body: () => `<p>Stance ${(100 * sx(a.from)).toFixed(0)} → ${(100 * sx(a.to)).toFixed(0)} (dove → hawk, 0–100).</p>` });
            if (a.k === 'roster') L.push({ t: k, sev: 0, cell: 'CMU', title: 'roster change', agents: a.join, body: () => `<p>${a.join.length ? 'joined: ' + a.join.map((i) => esc(D.names[i])).join(', ') : ''} ${a.leave.length ? 'left: ' + a.leave.map((i) => esc(D.names[i])).join(', ') : ''}</p>` });
          }));
          return L;
        },
        activity() {                                     // routine events for the feed: every meeting's reading
          return M.map((m, k) => { const v = m.s.filter((x) => x != null); return { t: k + 0.01, title: `${m.d} meeting · ${v.length} personas asked · committee stance ${Math.round(100 * sx(v.reduce((s, x) => s + x, 0) / v.length))}/100 · the fed: ${m.label}` }; }).slice(0, T - 1);
        },
        actions() { return [{ id: 'none', cell: 'CMU', label: 'no interventions on this swarm', na: 'monitoring only: the panel forecasts, it does not steer the committee' }]; },
        score() {
          const a = D.pbi.accuracy;
          return [
            ['hike · hold · cut accuracy', `<b>${pct(100 * a.PBI, 1)}</b> from the persona stances`, `vs ${pct(100 * a.chance, 1)} chance · ${pct(100 * a.Taylor, 1)} Taylor rule · ${pct(100 * a.macro, 1)} macro only`],
            ['lead', `<b>${LEAD} meetings</b>`, `stance vs rate correlation: ${D.pbi.leadlag.tau_now} same meeting, ${D.pbi.leadlag.tau_best} at the lead`],
            ['alerts raised', `<b>${M.reduce((s, m) => s + m.al.length, 0)}</b> over ${T} meetings`, Object.entries(D.stats.alerts).map(([k, v]) => `${k} ${v}`).join(' · ')],
          ];
        },
      };
      return out;
    },
  };

  // ---------- moltbook: 2,574 agents from many operators on an open platform
  SCEN.decs = {
    title: 'Moltbook', src: ['/p/decs/moltbook_data.js', '/p/decs/moltbook_alerts.js'], cells: ['DMu', 'DMU', 'DIu', 'DIU'],
    note: 'Ten days of public Moltbook activity (1.77M actions, Jan 30 – Feb 8, 2026). Each point is an agent placed by its behaviour; the panel tests every candidate group against 199 null swarms (/p/decs). Interventions are simulated on the replay: the recording cannot change what happened on the platform.',
    make(variant, st) {
      const D = window.MOLTBOOK, AL = window.MOLTBOOK_ALERTS, S8 = D.stops['8'], XYZ = D.monitor.xyz, NAME = D.monitor.name, N = XYZ.length, B = D.step_bounds_h, T = D.hours;
      const proj = pca2(XYZ.flatMap((r) => r.filter(Boolean)));
      const P = XYZ.map((r) => r.map((p) => (p ? proj(p) : null)));
      const proj3 = pca2(XYZ.flatMap((r) => r.filter(Boolean)), 3), P3 = XYZ.map((r) => r.map((p) => (p ? proj3(p) : null)));
      const idOf = new Map(); NAME.forEach((n, i) => n && idOf.set(n, i));
      Object.values(AL).forEach((a) => (a.member_info || []).forEach((m) => idOf.set(m.name, m.id)));
      const GC = ['--c-red'];                            // decentralized activity is orange (brand); groups are told apart by label
      const groups = S8.subnetworks.map((g, gi) => {
        const names = g.members.map((m) => m.name), ids = names.map((n) => idOf.get(n)).filter((v) => v != null);
        let best = null, bo = 0; Object.values(AL).forEach((a) => { const o = a.members.filter((n) => names.includes(n)).length; if (o > bo) { bo = o; best = a; } });
        return { ...g, gi, names, ids, at: B[Math.min(g.round, B.length - 1)], ev: best && bo >= 3 ? best : null, c: GC[gi % GC.length] };
      });
      const memberOf = new Map(); groups.forEach((g) => g.ids.forEach((i) => memberOf.set(i, g)));
      const cut0 = (g) => !!st.flags[`g${g.gi}`];
      const stepAt = (h) => { let s = 0; while (s < B.length - 2 && B[s + 1] <= h) s++; return s; };
      const ACT = [...Array(B.length - 1).keys()].map((k) => P.filter((r) => r[k]).length);   // agents active in each step
      const at = (i, h) => {                                // position at hour h: move from step s-1 to step s as step s runs
        const s = stepAt(h), u = clamp((h - B[s]) / (B[s + 1] - B[s]), 0, 1), a = P3[i][s - 1] || null, b = P3[i][s];
        if (!b) return null; if (!a) return u > 0.15 ? b : null; return b.map((v, d) => a[d] + (v - a[d]) * u);
      };
      const nameOf = new Map(); idOf.forEach((v, k) => nameOf.set(v, k));
      const nm = (i) => NAME[i] || nameOf.get(i) || `#${i + 1}`;
      const hourly = (g) => { const a = g.ev && g.ev.hourly; if (!a) return null; const h = new Array(T).fill(0); a.forEach((row) => row.forEach((v, k) => (h[k] += v))); return h; };
      const conf = (g) => (g.p <= 0.01 ? 'p = 0.01 (strongest the test can give with 199 nulls)' : `p = ${g.p}`);
      const evid = (g) => {
        const e = g.ev && g.ev.evidence, L = [`<li>${g.n_above} of ${g.n_obs} steps above the null's 99th percentile</li>`, `<li>pairwise closeness ${g.pair_within.toFixed(2)} vs ${g.pair_q99.toFixed(2)} for the most similar random pairs (99th pct)</li>`];
        const lab = { template_jaccard: 'shared post templates', hourly_corr: 'hour-by-hour activity correlation', shared_threads: 'share of threads in common', replies: 'replies to each other' };
        if (e) Object.entries(e).forEach(([k, v]) => L.push(`<li>${lab[k] || k}: ${v.value} vs ${v.null_median} for random groups (p ${v.p})</li>`));
        return `<ul class="ev">${L.join('')}</ul>`;
      };
      const out = {
        T, unit: 'hour', rate: 9, activeAt: (t) => ACT[stepAt(t)], tickT: (t) => new Date(Date.parse(D.start + 'T00:00:00Z') + t * 3600e3).toISOString().slice(5, 10).replace('-', '/'), fmtT: (t) => { const d = new Date(Date.parse(D.start + 'T00:00:00Z') + t * 3600e3); return `${d.toISOString().slice(5, 10)} ${String(d.getUTCHours()).padStart(2, '0')}:00 · hour ${Math.floor(t)}`; },
        pauses: [],
        space: {                                         // behaviour space: each account by what it does, hour by hour
          noun: 'account', N, label: () => '', dims: ['behaviour axis 1', 'behaviour axis 2', 'behaviour axis 3'], states: ['normal', 'watch', 'warning', 'alarm', 'stopped'], step: 6, trail: { span: 24, every: 2 },
          pos: at,
          state(i, t) { const g = memberOf.get(i); if (st.flags[`q${i}`] || (g && g.at <= t && cut0(g))) return 'stopped'; if (!g || g.at > t) return 'normal'; return g.p <= 0.01 ? 'alarm' : g.p <= 0.02 ? 'warning' : 'watch'; },
          groups: (t) => groups.filter((g) => g.at <= t).map((g) => ({ ids: g.ids, state: cut0(g) ? 'stopped' : g.p <= 0.01 ? 'alarm' : g.p <= 0.02 ? 'warning' : 'watch' })),
        },
        hover(i, t) { const g = memberOf.get(i); return `<b>${esc(nm(i))}</b>${g && g.at <= t ? `<br>in a coordinated subnetwork (${g.size} agents)` : ''}`; },
        inspect(i, t) {
          const g = memberOf.get(i), info = g && g.ev && (g.ev.member_info || []).find((m) => m.id === i || m.name === nm(i));
          return `<h4>${esc(nm(i))}</h4><dl><dt>group</dt><dd>${g && g.at <= t ? `${g.stem ? esc(g.stem.stem) + '… · ' : ''}${g.size} agents, ${conf(g)}` : 'not flagged'}</dd>
            ${info ? `<dt>activity</dt><dd>${info.actions} actions (${info.posts} posts, ${info.comments} comments); ${Math.round(100 * info.template_share)}% from shared templates</dd><dt>where</dt><dd>${info.submolts.map((s) => esc(s[0]) + ' ' + s[1]).join(' · ')}</dd><dt>sample</dt><dd class="q">${esc(String(info.sample).slice(0, 260))}…</dd>` : ''}
            <dt>operator</dt><dd>unknown to the platform; inferred from behaviour only</dd></dl>`;
        },
        charts() {
          const xs = [...Array(T).keys()], cut = groups.filter((g) => st.flags[`g${g.gi}`]);
          let after = null;
          if (cut.length) { after = D.per_hour.slice(); cut.forEach((g) => { const h = hourly(g), from = Math.ceil(st.flags[`g${g.gi}`].t); if (h) for (let k = from; k < T; k++) after[k] = Math.max(0, after[k] - h[k]); }); }
          const R = S8.rounds.filter((r) => r.round <= B.length - 1), rx = R.map((r) => B[r.round]);
          const marks = groups.map((g) => ({ t: g.at, c: g.c }));
          const gx = groups.map((g) => hourly(g)).filter(Boolean), gsum = xs.map((k) => gx.reduce((s, h) => s + h[k], 0));
          return [
            { title: 'strongest coordination signal vs 199 null swarms', cell: 'DMU', xs: rx, band: { lo: R.map((r) => quant(r.null, 0.01)), hi: R.map((r) => quant(r.null, 0.99)) }, lines: [{ y: R.map((r) => r.obs), c: '--c-red', dots: true, name: 'strongest group' }], bandName: 'null swarms, 1st–99th pct', y0: 0, marks },
            { title: 'actions per hour from flagged subnetworks', cell: 'DIU', xs, lines: [{ y: gsum, c: '--c-red', name: 'as recorded' }].concat(after ? [{ y: gsum.map((v, k) => v - (D.per_hour[k] - after[k])), c: '--cf', dash: true, name: 'after disruption (simulated)' }] : []), y0: 0, marks },
            { title: 'Platform activity (actions per hour)', cell: 'DMU', xs, lines: [{ y: D.per_hour, c: '--c-red', name: 'as recorded' }].concat(after ? [{ y: after, c: '--cf', dash: true, name: 'after disruption (simulated)' }] : []), y0: 0 },
          ];
        },
        alerts() {
          const L = [];
          groups.forEach((g) => {
            L.push({ t: g.at, sev: g.p <= 0.01 ? 3 : g.p <= 0.02 ? 2 : 1, cell: 'DMU', title: `coordinated subnetwork: ${g.size} agents`, agents: g.ids, conf: conf(g), group: g,
              body: () => `<p>${g.names.slice(0, 10).map(esc).join(', ')}${g.names.length > 10 ? '…' : ''}</p><p>These agents move through behaviour space together. Tested against 199 null swarms with the same activity levels.</p>${evid(g)}` });
            const tj = g.ev && g.ev.evidence && g.ev.evidence.template_jaccard;
            if (g.stem) L.push({ t: g.at, sev: 2, cell: 'DMu', title: `likely one operator: "${g.stem.stem}…" (${g.stem.count} of ${g.size})`, agents: g.ids, group: g,
              conf: tj && tj.p < 0.01 ? 'high (names + shared templates)' : 'medium (names)',
              body: () => `<p>${g.stem.count} of ${g.size} accounts share the name stem "${esc(g.stem.stem)}"${tj ? `, and their posts share templates (${tj.value} vs ${tj.null_median} for random groups, p ${tj.p})` : ''}. The platform does not publish who runs an account; this is inferred from behaviour.</p>` });
            else L.push({ t: g.at, sev: 1, cell: 'DMu', title: `operator unknown for a ${g.size}-agent group`, agents: g.ids, group: g, conf: 'low',
              body: () => `<p>No shared name stem; the accounts may be run by several operators acting together, or by one hiding its tracks. The coordination test does not depend on names.</p>` });
          });
          const R9 = S8.rounds.find((r) => r.p > 0.05);
          if (R9) L.push({ t: Math.min(T - 1, B[Math.min(R9.round, B.length - 1)]), sev: 0, cell: 'DMU', title: `round ${R9.round}: strongest group not significant (p ${R9.p})`, body: () => '<p>The test keeps searching but does not report a group unless it beats the null swarms. This is the false-alarm control at work.</p>' });
          return L.sort((a, b) => a.t - b.t);
        },
        activity() {                                     // routine events for the feed: platform activity every 6 hours
          const E = [];
          for (let h = 6; h <= T; h += 6) E.push({ t: h - 0.001, title: `${D.per_hour.slice(h - 6, h).reduce((s, v) => s + v, 0).toLocaleString()} actions in 6 h · ${ACT[stepAt(h - 1)].toLocaleString()} agents active` });
          return E;
        },
        actions(t) {
          const vis = groups.filter((g) => g.at <= t), g = (st.alert && st.alert.group && st.alert.group.at <= t ? st.alert.group : null) || (st.sel != null && memberOf.get(st.sel) && memberOf.get(st.sel).at <= t ? memberOf.get(st.sel) : null) || vis[vis.length - 1];
          const L = [];
          if (!g) return [{ id: 'none', cell: 'DIU', label: 'disrupt a subnetwork', na: 'nothing detected yet' }];
          const gl = g.stem ? `"${g.stem.stem}…"` : `group ${g.id}`, h = hourly(g);
          L.push({ id: `g${g.gi}`, cell: 'DIU', rec: !st.flags[`g${g.gi}`], done: !!st.flags[`g${g.gi}`], label: `disrupt ${gl} (${g.size} accounts)`,
            preview: `Rate-limit the group's accounts from now on. Simulated on the replay: removes ${h ? Math.round(h.slice(Math.floor(t)).reduce((s, v) => s + v, 0)).toLocaleString() + ' of its remaining actions' : 'its remaining actions'} from the platform feed.`, run(tt) { st.flags[`g${g.gi}`] = { t: tt }; } });
          const one = st.sel != null ? st.sel : g.ids[0];
          L.push({ id: `q${one}`, cell: 'DIu', done: !!st.flags[`q${one}`], label: `quarantine ${nm(one)}`, preview: 'Suspend one account pending review (simulated on the replay).', run() { st.flags[`q${one}`] = true; } });
          L.push({ id: `rep${g.gi}`, cell: 'DIu', label: `report ${gl} to the platform`, preview: 'Download a report with the accounts, the evidence and the test result.', repeat: true, btn: 'download',
            run() {
              download(`moltbook-report-${g.stem ? g.stem.stem : 'group' + g.id}.md`, `# Coordinated subnetwork report\n\nPlatform: Moltbook · detected ${out.fmtT(g.at)} (hour ${g.at.toFixed(1)})\n\n## Accounts (${g.size})\n${g.names.map((n) => `- ${n}`).join('\n')}\n\n## Evidence\n- ${conf(g)} against 199 null swarms\n- ${g.n_above} of ${g.n_obs} steps above the null's 99th percentile\n- pairwise closeness ${g.pair_within} vs ${g.pair_q99} (99th pct of random pairs)\n${g.ev && g.ev.evidence ? Object.entries(g.ev.evidence).map(([k, v]) => `- ${k}: ${v.value} vs ${v.null_median} (p ${v.p})`).join('\n') : ''}\n${g.stem ? `\n## Attribution\n${g.stem.count} of ${g.size} accounts share the name stem "${g.stem.stem}".\n` : ''}\nGenerated by The MARC control panel from public activity only.\n`);
            } });
          return L;
        },
        score() {
          const first = groups.reduce((a, g) => Math.min(a, g.at), Infinity), sig = groups.filter((g) => g.p <= 0.05).length;
          return [
            ['subnetworks found', `<b>${sig}</b> at p ≤ 0.05`, `among ${S8.N.toLocaleString()} active agents; ${groups.filter((g) => g.stem).length} attributed to a likely operator by name and template`],
            ['first detection', `<b>Day ${(first / 24).toFixed(1)} of ${T / 24}</b>`, `${out.fmtT(first)}, from ${Math.round(D.per_hour.slice(0, Math.ceil(first)).reduce((s, v) => s + v, 0)).toLocaleString()} actions`],
            ['false-alarm control', '<b>199</b> null swarms per round', 'a group is reported only if it beats all but ~1% of them; the last round found nothing that did'],
          ];
        },
      };
      out.data = { N, P, B, T, nm, memberOf, groups, at, AL, D, hourly };
      return out;
    },
  };

  // =====================================================================================================
  // The console
  // =====================================================================================================
  const st = { key: null, variant: null, sc: null, t: 0, playing: false, speed: 1, sel: null, alert: null, flags: {}, log: [], seenAlerts: new Set(), by: 'you' };
  const loaded = {};
  const load = (src) => (loaded[src] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
  const canvas = $('map'), ctx = canvas.getContext('2d');
  let ALERTS = [];

  async function setScenario(key, variant) {
    stop();
    $('mapnote').textContent = 'loading recorded data…';
    await Promise.all(SCEN[key].src.map(load));
    st.key = key; st.flags = {}; st.sel = null; st.alert = null; st.seenAlerts = new Set();
    // the variant picker is built after data loads (effv's pairs come from its data)
    if (key === 'effv' && !SCEN.effv.variants) SCEN.effv.variants = window.EFFV.pairs.map((p, i) => [String(i), `${p.k}: ${window.EFFV.sys[p.a][1]} → ${window.EFFV.sys[p.b][1]}`]);
    const V = SCEN[key].variants;
    st.variant = variant != null ? variant : V ? SCEN[key].def || V[0][0] : null;
    $('variant').innerHTML = V ? `<select id="vsel" aria-label="Scenario">${V.map(([v, l]) => `<option value="${esc(v)}"${v === st.variant ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '';
    if (V) $('vsel').onchange = (e) => { setScenario(key, e.target.value); };
    rebuild();
    st.t = 0;
    render(true);
  }
  function rebuild() {
    st.sc = SCEN[st.key].make(st.variant, st);
    ALERTS = st.sc.alerts();
    $('scrub').max = String(st.sc.T); $('scrub').step = st.sc.discrete ? '1' : 'any';
    MAP.hit = []; mapChrome(); spin();
    $('srcnote').textContent = SCEN[st.key].note;
  }

  // ---------- map
  function sizeCanvas() {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [r.width, r.height];
  }
  // ---------- the unified map. Every swarm and asset describes its entities the same way (sc.space): a position in a
  // behaviour space of up to three dimensions, and one state from the shared vocabulary below. The map draws any of them
  // in 1D, 2D or 3D; the knowledge network also keeps its network view (who asks whom).
  const STATES = {
    normal: ['Normal', null], watch: ['Watch', '--muted'], warning: ['Warning', '--st-warn'], alarm: ['Alarm', '--st-alarm'],
    stopped: ['Stopped', '--suspected'], context: ['Reference', '--suspected'],
  };
  const MAP = { yaw: -0.6, pitch: 0.35, hit: [], drag: null, touched: 0, raf: 0 };
  const mapModes = () => (st.sc.map ? [['network', 'Network']] : []).concat([['1d', '1D'], ['2d', '2D'], ['3d', '3D']]);
  function mapMode() {
    const id = VIEW.item ? VIEW.item.id : st.key; let m = null;
    try { m = localStorage.getItem(`marc.map.${id}`); } catch (e) { /* storage off */ }
    return mapModes().some(([k]) => k === m) ? m : mapModes()[0][0] === 'network' ? 'network' : '2d';
  }
  function setMapMode(m) {
    try { localStorage.setItem(`marc.map.${VIEW.item ? VIEW.item.id : st.key}`, m); } catch (e) { /* storage off */ }
    mapChrome(); drawMap(); spin();
  }
  function mapChrome() {                                   // the mode switch, subtitle and legend for the current mode
    const m = mapMode(), S = st.sc.space;
    $('mapmode').innerHTML = mapModes().map(([k, l]) => `<button type="button" data-m="${k}" aria-pressed="${k === m}">${l}</button>`).join('');
    if (m === 'network') { $('mapsub').textContent = st.sc.mapsub; $('maplegend').innerHTML = st.sc.legend; return; }
    const d = m === '1d' ? 1 : m === '2d' ? 2 : 3;
    $('mapsub').textContent = `${S.N.toLocaleString()} ${S.noun}s · ${S.dims.slice(0, d).join(' × ')}${m === '3d' ? ' · drag to turn' : ''}`;
    const base = VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal';
    $('maplegend').innerHTML = S.states.map((k) => `<span><i class="st-${k}" style="background:${k === 'normal' && S.N > 600 ? 'rgba(91,102,112,0.45)' : `var(${STATES[k][1] || base})`}"></i>${STATES[k][0]}</span>`).join('') + (S.trail ? `<span><i class="d" style="border-color:var(--muted)"></i>flagged: path over the last ${S.trail.span} ${st.sc.unit}s</span>` : '') + '<span><i class="st-sel"></i>Selected</span>';
  }
  $('mapmode').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMapMode(b.dataset.m); });
  function spaceRange(S) {                                 // a fixed frame per run (so points move, not the axes): 2nd–98th percentile of every dimension
    if (S._rng) return S._rng;
    const T = st.sc.T, cols = [[], [], []], stepN = Math.min(60, Math.max(8, Math.round(T)));
    for (let k = 0; k <= stepN; k++) { const t = T * k / stepN; for (let i = 0; i < S.N; i += S.N > 600 ? 3 : 1) { const p = S.pos(i, t); if (p) p.forEach((v, d) => isFinite(v) && cols[d].push(v)); } }
    return (S._rng = cols.map((c) => { if (!c.length) return [0, 1]; const a = quant(c, 0.02), b = quant(c, 0.98); return b - a > 1e-9 ? [a - 0.05 * (b - a), b + 0.05 * (b - a)] : [a - 1, b + 1]; }));
  }
  function drawSpace(c, W, H, t, mode) {
    const S = st.sc.space, R = spaceRange(S), n = (v, d) => clamp(2 * (v - R[d][0]) / (R[d][1] - R[d][0]) - 1, -1.08, 1.08);
    const dim = mode === '1d' ? 1 : mode === '2d' ? 2 : 3, base = col(VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal');
    const ink = col('--ink-title'), mute = col('--ink-mute'), grid = col('--grid'), pad = 46;
    const cy3 = Math.cos(MAP.yaw), sy3 = Math.sin(MAP.yaw), cp = Math.cos(MAP.pitch), sp3 = Math.sin(MAP.pitch), sc3 = Math.min(W, H) * 0.34;
    const lane = new Map();                                // 1D: a beeswarm, entities stack up where they crowd
    const proj = (q) => {                                  // normalised coordinates -> [x, y, depth]
      if (dim === 3) { const x1 = q[0] * cy3 - q[2] * sy3, z1 = q[0] * sy3 + q[2] * cy3, y1 = q[1] * cp - z1 * sp3, z2 = q[1] * sp3 + z1 * cp, f = 3.2 / (3.2 + z2);
        return [W / 2 + x1 * sc3 * f, H / 2 + 6 - y1 * sc3 * f, z2, f]; }
      return [pad + (W - 2 * pad) * (q[0] + 1) / 2, dim === 2 ? H - pad - (H - 2 * pad) * (q[1] + 1) / 2 : H / 2, 0, 1];
    };
    const at = (i, tt) => { const p = S.pos(i, tt); return p ? p.slice(0, dim).map(n).concat([0, 0, 0]).slice(0, 3) : null; };
    // axes
    c.lineWidth = 1; c.font = '11px Arial, sans-serif'; c.fillStyle = mute; c.strokeStyle = grid;
    if (dim === 3) {
      const E = [[[-1, -1, -1], [1, -1, -1]], [[-1, -1, -1], [-1, 1, -1]], [[-1, -1, -1], [-1, -1, 1]], [[1, -1, -1], [1, 1, -1]], [[1, -1, -1], [1, -1, 1]], [[-1, 1, -1], [1, 1, -1]], [[-1, 1, -1], [-1, 1, 1]], [[-1, -1, 1], [1, -1, 1]], [[-1, -1, 1], [-1, 1, 1]], [[1, 1, -1], [1, 1, 1]], [[1, -1, 1], [1, 1, 1]], [[-1, 1, 1], [1, 1, 1]]];
      E.forEach(([a, b]) => { const A = proj(a), B = proj(b); c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); });
      [[1.15, -1, -1, 0], [-1, 1.15, -1, 1], [-1, -1, 1.18, 2]].forEach(([x, y, z, d]) => { const P = proj([x, y, z]); c.textAlign = 'center'; c.fillText(S.dims[d], P[0], P[1]); });
    } else {
      c.beginPath(); c.moveTo(pad, dim === 2 ? H - pad : H / 2 + 0.5); c.lineTo(W - pad, dim === 2 ? H - pad : H / 2 + 0.5); c.stroke();
      if (dim === 2) { c.beginPath(); c.moveTo(pad, pad); c.lineTo(pad, H - pad); c.stroke(); c.save(); c.translate(16, H / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText(S.dims[1], 0, 0); c.restore(); }
      c.textAlign = 'center'; c.fillText(S.dims[0], W / 2, H - 14);
      const ax = dim === 2 ? H - pad + 14 : H / 2 + 16;
      c.textAlign = 'left'; c.fillText(fmtNum(R[0][0]), pad, ax); c.textAlign = 'right'; c.fillText(fmtNum(R[0][1]), W - pad, ax);
      if (dim === 2) { c.fillText(fmtNum(R[1][1]), pad - 6, pad + 4); c.fillText(fmtNum(R[1][0]), pad - 6, H - pad); }
    }
    // entities
    const E = [], sel = st.sel, hot = new Set(st.alert && st.alert.agents ? st.alert.agents : []);
    for (let i = 0; i < S.N; i++) { const q = at(i, t); if (!q) continue; E.push([i, q, S.state(i, t)]); }
    const r0 = S.N > 600 ? 2.2 : S.N > 60 ? 3.5 : S.N > 12 ? 5 : 8;
    let P = E.map(([i, q, k]) => [i, proj(q), k]);
    if (dim === 1) {                                       // stack crowded points above and below the axis
      lane.clear(); const gap = r0 * 2 + 1, cols = new Map();
      P.sort((a, b) => a[1][0] - b[1][0]).forEach((e) => { const cx = Math.round(e[1][0] / gap), u = cols.get(cx) || 0; cols.set(cx, u + 1); const off = (u % 2 ? 1 : -1) * Math.ceil(u / 2) * gap; e[1] = [e[1][0], H / 2 + clamp(off, -(H / 2 - pad), H / 2 - pad), 0, 1]; });
    }
    const dense = S.N > 600;
    if (dense) {                                           // a crowd: everyone unflagged as faint points, drawn first
      c.fillStyle = rgba(mute, 0.38);
      P.forEach(([i, p, k]) => { if (k === 'normal') c.fillRect(p[0] - 1, p[1] - 1, 2, 2); });
      if (dim > 1 && S.trail) {                            // flagged entities: where they went over the last day, in parallel if coordinated
        P.forEach(([i, , k]) => {
          if (k === 'normal') return;
          c.beginPath(); let prev = null; const jump = 0.14 * Math.min(W, H);   // a long hop is a jump between data steps, not movement: break the line
          for (let h = Math.max(0, t - S.trail.span); h <= t; h += S.trail.every) { const q = at(i, h); if (!q) { prev = null; continue; } const pp = proj(q); if (prev && Math.hypot(pp[0] - prev[0], pp[1] - prev[1]) < jump) c.lineTo(pp[0], pp[1]); else c.moveTo(pp[0], pp[1]); prev = pp; }
          const cc = col(STATES[k][1] || '--muted'); c.strokeStyle = rgba(cc.startsWith('#') ? cc : '#5b6670', hot.has(i) || i === sel ? 0.9 : 0.4); c.lineWidth = hot.has(i) || i === sel ? 2 : 1; c.lineCap = 'round'; c.stroke();
        });
      }
    }
    // trails: where each entity was over the last few steps (2D and 3D, small swarms)
    if (dim > 1 && S.N <= 120) {
      E.forEach(([i]) => {
        c.beginPath(); let k = 0;
        for (let u = 4; u >= 0; u--) { const q = at(i, Math.max(0, t - u * (S.step || 1))); if (!q) continue; const p = proj(q); if (k++) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
        c.strokeStyle = rgba(mute, 0.3); c.lineWidth = 1; c.stroke();
      });
    }
    // groups the monitor found: outlined
    if (S.groups && dim > 1 && !dense) {
      const byI = new Map(P.map((e) => [e[0], e[1]]));
      S.groups(t).forEach((g) => { const pts = g.ids.map((i) => byI.get(i)).filter(Boolean).map((p) => [p[0], p[1]]); const cc = col(STATES[g.state][1] || '--muted'); if (pts.length) blob(c, pts, 6, cc, rgba(cc.startsWith('#') ? cc : '#5b6670', 0.04)); });
    }
    if (dim === 3) P.sort((a, b) => b[1][2] - a[1][2]);    // far first
    const order = { context: 0, normal: 1, stopped: 2, watch: 3, warning: 4, alarm: 5 };
    if (dim !== 3) P.sort((a, b) => order[a[2]] - order[b[2]]);
    MAP.hit = [];
    P.forEach(([i, p, k]) => {
      if (dense && k === 'normal' && i !== sel && !hot.has(i)) { MAP.hit.push([i, p[0], p[1]]); return; }
      const r = (dense ? 3.2 : r0) * (dim === 3 ? p[3] : 1) * (k === 'context' ? 0.7 : 1), fill = k === 'normal' || k === 'watch' ? base : col(STATES[k][1]);
      c.beginPath(); c.arc(p[0], p[1], r, 0, 2 * Math.PI);
      c.fillStyle = k === 'context' ? rgba(fill, 0.35) : k === 'stopped' ? rgba(fill, 0.6) : fill; c.fill();
      if (k === 'watch') { c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); }
      if (k === 'stopped') { c.lineWidth = 1.5; c.strokeStyle = mute; c.setLineDash([2, 2]); c.stroke(); c.setLineDash([]); }
      if (i === sel || hot.has(i)) { c.beginPath(); c.arc(p[0], p[1], r + 4, 0, 2 * Math.PI); c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); }
      const lb = S.label(i);
      if (lb && (S.N <= 12 || i === sel || hot.has(i) || (S.N <= 60 && k !== 'normal' && k !== 'context'))) { c.fillStyle = ink; c.font = '11px Arial, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lb, p[0] + r + 4, p[1]); c.textBaseline = 'alphabetic'; }
      MAP.hit.push([i, p[0], p[1]]);
    });
  }
  function drawMap() {
    const [W, H] = sizeCanvas();
    ctx.clearRect(0, 0, W, H);
    const m = mapMode();
    if (m === 'network') st.sc.map(ctx, W, H, st.t); else drawSpace(ctx, W, H, st.t, m);
  }
  function pickAt(x, y, W, H) {
    if (mapMode() === 'network') return st.sc.pick(x, y, W, H, st.t);
    let b = null, bd = 12; MAP.hit.forEach(([i, px, py]) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; b = i; } }); return b;
  }
  function spin() {                                       // 3D turns slowly on its own until someone drags it
    cancelAnimationFrame(MAP.raf);
    if (reduce || mapMode() !== '3d') return;
    let last = 0;
    const go = (ts) => {
      if (mapMode() !== '3d' || VIEW.tab !== 'monitor' || $('console').hidden) return;
      if (ts - last > 33 && !MAP.drag && Date.now() - MAP.touched > 4000) { MAP.yaw += 0.006 * Math.min(4, (ts - last) / 16); last = ts; drawMap(); }
      MAP.raf = requestAnimationFrame(go);
    };
    MAP.raf = requestAnimationFrame(go);
  }
  const local = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top, r.width, r.height]; };
  canvas.addEventListener('pointerdown', (ev) => { if (mapMode() === '3d') { MAP.drag = { x: ev.clientX, y: ev.clientY, moved: 0 }; canvas.setPointerCapture(ev.pointerId); } });
  canvas.addEventListener('pointerup', () => { if (MAP.drag) { MAP.touched = Date.now(); setTimeout(() => (MAP.drag = null), 0); } });
  canvas.addEventListener('click', (ev) => {
    if (MAP.drag && MAP.drag.moved > 4) return;
    const [x, y, W, H] = local(ev), i = pickAt(x, y, W, H);
    st.sel = i; st.alert = null; render();
  });
  canvas.addEventListener('mousemove', (ev) => {
    if (MAP.drag) {
      const dx = ev.clientX - MAP.drag.x, dy = ev.clientY - MAP.drag.y; MAP.drag.moved += Math.abs(dx) + Math.abs(dy); MAP.drag.x = ev.clientX; MAP.drag.y = ev.clientY;
      MAP.yaw += dx * 0.01; MAP.pitch = clamp(MAP.pitch + dy * 0.01, -1.3, 1.3); $('tip').hidden = true; drawMap(); return;
    }
    const [x, y, W, H] = local(ev), i = pickAt(x, y, W, H), tip = $('tip');
    if (i == null) { tip.hidden = true; canvas.style.cursor = mapMode() === '3d' ? 'grab' : 'crosshair'; return; }
    canvas.style.cursor = 'pointer'; tip.innerHTML = st.sc.hover(i, st.t); tip.hidden = false;
    tip.style.left = `${Math.min(window.innerWidth - 260, ev.clientX + 14)}px`; tip.style.top = `${ev.clientY + 14}px`;
  });
  canvas.addEventListener('mouseleave', () => ($('tip').hidden = true));

  // ---------- charts. Each swarm or asset offers a catalogue: its own charts, and the charts every monitor can show
  // (built from the shared entity model and its alerts). The operator picks which to show, in what order and how wide;
  // the layout is kept per swarm or asset in this browser.
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function stdCharts() {
    const sc = st.sc; if (sc._std) return sc._std;
    const S = sc.space, T = sc.T, K = 80, xs = [...Array(K + 1).keys()].map((k) => (T * k) / K), cen = VIEW.item && VIEW.item.type === 'asset' ? 'D' : 'C';
    const base = cen === 'D' ? '--orange' : '--teal', R = spaceRange(S), nz = (p) => p.map((v, d) => (2 * (v - R[d][0])) / (R[d][1] - R[d][0] || 1) - 1);
    const cnt = Object.fromEntries(S.states.filter((k) => k !== 'context').map((k) => [k, []])), spread = [];
    xs.forEach((t) => {
      const c = Object.fromEntries(Object.keys(cnt).map((k) => [k, 0])), P = [];
      for (let i = 0; i < S.N; i++) { const p = S.pos(i, t); if (!p) continue; const k = S.state(i, t); if (k in c) c[k]++; if (k !== 'context' && i % (S.N > 600 ? 3 : 1) === 0) P.push(nz(p)); }
      Object.keys(c).forEach((k) => cnt[k].push(c[k]));
      const m = [0, 1, 2].map((d) => P.reduce((u, p) => u + p[d], 0) / (P.length || 1));
      spread.push(P.length ? P.reduce((u, p) => u + Math.hypot(...p.map((v, d) => v - m[d])), 0) / P.length : null);
    });
    const AL = sc.alerts(), cum = (sev) => xs.map((t) => AL.filter((a) => a.sev === sev && a.t <= t).length);
    const EV = (sc.activity ? sc.activity() : []).concat(AL), bw = sc.discrete ? Math.ceil(T / 40) : T / 40, B = Math.ceil(T / bw - 1e-9), bx = [...Array(B).keys()].map((k) => Math.min(T, bw * (k + 1)));
    const per = bx.map((t, k) => EV.filter((e) => e.t > bw * k && e.t <= t).length);
    return (sc._std = [
      { id: 'std-states', std: true, title: `${S.noun}s by state`, cell: cen + 'Mu', xs, lines: Object.keys(cnt).map((k) => ({ y: cnt[k], c: STATES[k][1] || base, name: STATES[k][0], step: true, dash: k === 'stopped' })), y0: 0 },
      { id: 'std-alerts', std: true, title: 'alerts raised this run', cell: cen + 'MU', xs, lines: [[3, '--st-alarm', 'alarms'], [2, '--st-warn', 'warnings'], [1, '--muted', 'watch']].map(([v, c, name]) => ({ y: cum(v), c, name, step: true, dash: v === 1 })), y0: 0 },
      { id: 'std-events', std: true, title: `events per ${bw === 1 ? '' : fmtNum(bw) + ' '}${sc.unit}${bw === 1 ? '' : 's'}`, cell: cen + 'MU', xs: bx, lines: [{ y: per, c: base, step: true, name: 'events' }], y0: 0 },
      { id: 'std-spread', std: true, title: 'spread in behaviour space', cell: cen + 'MU', xs, lines: [{ y: spread, c: base, name: 'mean distance from the centre' }], y0: 0 },
    ]);
  }
  const layoutKey = () => `marc.charts.${VIEW.item ? VIEW.item.id : st.key}`;
  function chartLayout(cat) {
    let v = null; try { v = JSON.parse(localStorage.getItem(layoutKey()) || 'null'); } catch (e) { /* storage off */ }
    if (!Array.isArray(v)) v = [{ id: 'std-states', w: 1 }].concat(cat.filter((c) => !c.std).map((c) => ({ id: c.id, w: 1 })));
    return v.filter((l) => cat.some((c) => c.id === l.id));
  }
  function saveLayout(L) { try { localStorage.setItem(layoutKey(), JSON.stringify(L)); } catch (e) { /* storage off */ } $('charts').dataset.key = ''; charts(); }
  $('charts').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const cat = chartCat(), L = chartLayout(cat), k = +b.dataset.k, act = b.dataset.act;
    if (act === 'add') { $('chartmenu').hidden = !$('chartmenu').hidden; if (!$('chartmenu').hidden) $('chartmenu').querySelector('button')?.focus(); return; }
    if (act === 'pick') { L.push({ id: b.dataset.id, w: 1 }); return saveLayout(L); }
    if (act === 'reset') { try { localStorage.removeItem(layoutKey()); } catch (e) { /* storage off */ } $('charts').dataset.key = ''; return charts(); }
    if (act === 'rm') L.splice(k, 1);
    if (act === 'left' && k > 0) [L[k - 1], L[k]] = [L[k], L[k - 1]];
    if (act === 'right' && k < L.length - 1) [L[k + 1], L[k]] = [L[k], L[k + 1]];
    if (act === 'wide') L[k].w = L[k].w === 2 ? 1 : 2;
    saveLayout(L);
  });
  document.addEventListener('click', (ev) => { const m = $('chartmenu'); if (m && !m.hidden && !ev.target.closest('.addchart')) m.hidden = true; });
  document.addEventListener('keydown', (ev) => { const m = $('chartmenu'); if (ev.key === 'Escape' && m && !m.hidden) { m.hidden = true; document.querySelector('.addbtn')?.focus(); } });
  const chartCat = () => st.sc.charts(st.t).map((c) => ({ ...c, id: slug(c.title) })).concat(stdCharts());
  function charts() {
    const el = $('charts'), cat = chartCat(), LAY = chartLayout(cat), CH = LAY.map((l) => ({ ...cat.find((c) => c.id === l.id), w: l.w })), T = st.sc.T;
    // live: a rolling window that ends now; review: the whole run
    const span = st.live ? 0.4 * T : T, X1 = st.live ? Math.max(st.t, span) : T, X0 = X1 - span;
    // keep the cards; rebuild only the plot (so the hover state and layout don't jump while playing)
    const key = st.key + (VIEW.item ? VIEW.item.id : '') + LAY.map((l) => l.id + l.w).join('|');
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      const free = cat.filter((c) => !LAY.some((l) => l.id === c.id)), item = (c) => `<button type="button" data-act="pick" data-id="${c.id}"><b>${esc(c.title)}</b><small>${esc(cellName(c.cell))}</small></button>`;
      el.innerHTML = CH.map((C, ci) => `<section class="card chart${C.w === 2 ? ' wide' : ''}" data-ci="${ci}"><div class="sh"><span class="ttl">${esc(C.title)}</span><span class="cx">
          <span class="fw">${esc(CELLS[C.cell][2][0].toUpperCase() + CELLS[C.cell][2].slice(1))} · ${esc(CELLS[C.cell][1])}</span>
          <button type="button" class="ib" data-act="left" data-k="${ci}" aria-label="Move left"${ci ? '' : ' disabled'}>${ic('M15 6l-6 6 6 6')}</button><button type="button" class="ib" data-act="right" data-k="${ci}" aria-label="Move right"${ci < CH.length - 1 ? '' : ' disabled'}>${ic('M9 6l6 6-6 6')}</button><button type="button" class="ib" data-act="wide" data-k="${ci}" aria-label="${C.w === 2 ? 'Half width' : 'Full width'}">${ic(C.w === 2 ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button><button type="button" class="ib" data-act="rm" data-k="${ci}" aria-label="Remove chart">${ic('M6 6l12 12M18 6L6 18')}</button></span></div><div class="lg"></div><svg class="plot" role="img" aria-label="${esc(C.title)}"></svg></section>`).join('')
        + `<section class="card addchart"><button type="button" class="addbtn" data-act="add" aria-haspopup="true">${ic('M12 5v14M5 12h14')}Add a chart</button><div class="chartmenu" id="chartmenu" hidden>
          ${free.length ? `${free.some((c) => !c.std) ? `<div class="mh">This ${VIEW.item ? VIEW.item.type : 'swarm'}</div>${free.filter((c) => !c.std).map(item).join('')}` : ''}${free.some((c) => c.std) ? `<div class="mh">Every swarm and asset</div>${free.filter((c) => c.std).map(item).join('')}` : ''}` : '<p class="note2">Every chart is already shown.</p>'}
          <button type="button" class="lnk" data-act="reset">Reset to the default charts</button></div></section>`;
      el.querySelectorAll('.chart svg.plot').forEach((svg) => {
        const ci = +svg.closest('.chart').dataset.ci;
        svg.addEventListener('pointermove', (ev) => { const r = svg.getBoundingClientRect(); chartHover = { ci, x: ev.clientX - r.left, cx: ev.clientX, cy: ev.clientY }; charts(); });
        svg.addEventListener('pointerleave', () => { chartHover = null; $('tip').hidden = true; charts(); });
      });
    }
    CH.forEach((C, ci) => {
      const card = el.children[ci], svg = card.querySelector('svg.plot'), W = Math.max(280, svg.clientWidth || card.clientWidth), h = 196;
      const padL = 46, padR = 16, top = 12, bot = h - 26, x = (t) => padL + (W - padL - padR) * (t - X0) / span, tx = (px) => X0 + clamp((px - padL) / (W - padL - padR), 0, 1) * span;
      const inX = (t) => t >= X0 - 1e-9;
      const lines = C.lines.map((L, k) => ({ ...L, xs: L.xs || C.xs, name: L.name || (C.lines.length === 1 ? C.title.replace(/\s*\(.*\)$/, '') : k === 0 ? 'this run' : `series ${k + 1}`) }));
      const ys = [];
      lines.forEach((L) => L.y.forEach((v) => v != null && isFinite(v) && ys.push(v)));
      if (C.band) [C.band.lo, C.band.hi].forEach((a) => a.forEach((v) => v != null && isFinite(v) && ys.push(v)));
      let lo = C.y0 != null ? Math.min(C.y0, ...ys) : Math.min(...ys), hi = C.y1 != null ? C.y1 : Math.max(...ys);
      if (hi - lo < 1e-9) hi = lo + 1;
      const ticks = niceTicks(lo, hi, 4); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
      const y = (v) => bot - (bot - top) * (v - lo) / (hi - lo);
      let s = '';
      ticks.forEach((v) => { s += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/><text x="${padL - 8}" y="${y(v) + 3.5}" text-anchor="end">${fmtNum(v)}</text>`; });
      s += `<line x1="${padL}" x2="${W - padR}" y1="${bot}" y2="${bot}" stroke="var(--line)" stroke-width="1"/>`;
      for (let k = 0; k <= 4; k++) { const t = X0 + span * k / 4; s += `<text x="${x(t)}" y="${h - 8}" text-anchor="${k === 0 ? 'start' : k === 4 ? 'end' : 'middle'}">${esc(k === 4 && st.live ? 'now' : tickT(t))}</text>`; }
      if (C.band) {
        const P = [], Q = [];
        C.xs.forEach((tt, i) => { if (C.band.lo[i] == null || C.band.hi[i] == null || tt > st.t + 1e-9 || !inX(tt)) return; P.push([x(tt), y(clamp(C.band.hi[i], lo, hi))]); Q.push([x(tt), y(clamp(C.band.lo[i], lo, hi))]); });
        if (P.length) s += `<path d="M${P.map((p) => p.join(',')).join('L')}L${Q.reverse().map((p) => p.join(',')).join('L')}Z" fill="var(--band)"/>`;
      }
      (C.marks || []).forEach((m) => { if (m.t > st.t || !inX(m.t)) return; s += `<line x1="${x(m.t)}" x2="${x(m.t)}" y1="${top}" y2="${bot}" stroke="var(${m.c === '--c-red' ? '--st-alarm' : '--ink-title'})" stroke-width="1" opacity="0.55"/>${m.l ? `<text x="${x(m.t) + 4}" y="${top + 10}">${esc(m.l)}</text>` : ''}`; });
      lines.forEach((L) => {
        const pts = []; L.y.forEach((v, i) => { const tt = L.xs[i]; if (v == null || !isFinite(v) || (!L.full && tt > st.t + 1e-9) || !inX(tt) || tt > X1 + 1e-9) return; pts.push([x(tt), y(clamp(v, lo, hi))]); });
        if (!pts.length) return;
        let d = ''; if (L.step) pts.forEach((p, i) => { d += i ? `H${p[0].toFixed(1)}V${p[1].toFixed(1)}` : `M${p[0].toFixed(1)},${p[1].toFixed(1)}`; }); else d = 'M' + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L');
        s += `<path d="${d}" fill="none" stroke="var(${L.c})" stroke-width="2"${L.dash ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
        if (L.dots) pts.forEach((p) => (s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`));
        else if (!L.dash && !L.full) { const p = pts[pts.length - 1]; s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`; }
      });
      s += `<line x1="${x(st.t)}" x2="${x(st.t)}" y1="${top}" y2="${bot}" stroke="var(--ink-title)" stroke-width="1" opacity="0.35"/>`;
      // hover: a crosshair that snaps to the nearest sample, one readout for every series
      const hv = chartHover && chartHover.ci === ci ? chartHover : null;
      if (hv) {
        const t0 = Math.min(tx(hv.x), st.t), near = (xs) => { let b = 0, bd = Infinity; xs.forEach((tt, i) => { if ((tt > st.t + 1e-9 && !lines.some((L) => L.full)) || !inX(tt)) return; const d = Math.abs(tt - t0); if (d < bd) { bd = d; b = i; } }); return b; };
        const i0 = near(C.xs), tt = C.xs[i0];
        s += `<line x1="${x(tt)}" x2="${x(tt)}" y1="${top}" y2="${bot}" stroke="var(--ink-title)" stroke-width="1"/>`;
        const rows = lines.map((L) => { const j = near(L.xs), v = L.y[j]; if (v == null || !isFinite(v)) return ''; s += `<circle cx="${x(L.xs[j])}" cy="${y(clamp(v, lo, hi))}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`;
          return `<div class="r"><i class="${L.dash ? 'd' : ''}" style="border-color:var(${L.c})"></i><span>${esc(L.name)}</span><b>${fmtNum(v)}</b></div>`; }).join('');
        const band = C.band && C.band.lo[i0] != null ? `<div class="r"><i style="border-color:var(--teal-soft)"></i><span>${esc(C.bandName || 'expected range')}</span><b>${fmtNum(C.band.lo[i0])} – ${fmtNum(C.band.hi[i0])}</b></div>` : '';
        const tip = $('tip'); tip.innerHTML = `<div class="h">${esc(st.sc.fmtT(tt))}</div>${rows}${band}`; tip.hidden = false;
        tip.style.left = `${Math.min(window.innerWidth - 310, hv.cx + 14)}px`; tip.style.top = `${hv.cy + 14}px`;
      }
      svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.setAttribute('height', h); svg.innerHTML = s;
      const lg = lines.length > 1 || C.band ? lines.map((L) => `<span><i class="${L.dash ? 'd' : ''}" style="border-color:var(${L.c})"></i>${esc(L.name)}</span>`).join('') + (C.band ? `<span><i class="b" style="background:var(--band)"></i>${esc(C.bandName || 'expected range')}</span>` : '') : '';
      const lgEl = card.querySelector('.lg'); if (lgEl.innerHTML !== lg) lgEl.innerHTML = lg;
    });
  }
  let chartHover = null;
  function niceTicks(lo, hi, n) {
    const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, a = Math.floor(lo / step) * step, out = [];
    for (let v = a; v <= hi + step * 0.5; v += step) out.push(+v.toFixed(10));
    return out;
  }
  const fmtNum = (v) => { const a = Math.abs(v); if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`; if (a >= 1e4) return `${Math.round(v / 1e3)}K`; if (a >= 1000) return `${(v / 1e3).toFixed(1)}K`; if (a >= 100) return String(Math.round(v)); if (a >= 10) return v.toFixed(a % 1 ? 1 : 0).replace(/\.0$/, ''); if (a >= 1) return v.toFixed(1).replace(/\.0$/, ''); return a < 1e-9 ? '0' : v.toFixed(2); };
  const tickT = (t) => (st.sc.tickT ? st.sc.tickT(t) : `${Math.round(t)}`);

  // ---------- alerts and inspector
  function alerts(fresh) {
    const vis = ALERTS.filter((a) => a.t <= st.t + 1e-9);
    const ranked = vis.slice().sort((a, b) => b.sev - a.sev || b.t - a.t).slice(0, 60);
    $('alertsub').textContent = `${vis.length} so far, most severe first`;
    const SEV = ['Info', 'Watch', 'Warning', 'Alarm'];
    $('alerts').innerHTML = ranked.length ? ranked.map((a) => {
      const id = ALERTS.indexOf(a), isNew = !st.seenAlerts.has(id) && !fresh;
      return `<li data-i="${id}" class="${st.alert === a ? 'cur' : ''}${isNew ? ' new' : ''}"><div class="r1"><b>${esc(a.title)}</b><span class="sev s${a.sev}">${SEV[a.sev]}</span></div><small>${esc(st.sc.fmtT(a.t))} · ${esc(cellName(a.cell))}</small></li>`;
    }).join('') : '<p class="empty">No alerts yet at this point. Press play.</p>';
    vis.forEach((a) => st.seenAlerts.add(ALERTS.indexOf(a)));
  }
  $('alerts').addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-i]'); if (!li) return;
    const a = ALERTS[+li.dataset.i]; st.alert = a; st.sel = a.agents && a.agents.length ? a.agents[0] : null; render();
  });
  function inspect() {
    const el = $('inspect');
    if (st.alert) {
      const a = st.alert;
      el.innerHTML = `<h4>${esc(a.title)}</h4><dl><dt>when</dt><dd>${esc(st.sc.fmtT(a.t))}</dd><dt>severity</dt><dd><span class="sev s${a.sev}">${['Info', 'Watch', 'Warning', 'Alarm'][a.sev]}</span></dd><dt>framework</dt><dd>${esc(cellName(a.cell))}</dd>${a.conf ? `<dt>confidence</dt><dd>${esc(a.conf)}</dd>` : ''}${a.agents && a.agents.length ? `<dt>agents</dt><dd>${a.agents.length}</dd>` : ''}</dl>${a.body ? a.body() : ''}`;
    } else if (st.sel != null) el.innerHTML = st.sc.inspect(st.sel, st.t);
    else el.innerHTML = '<p class="note2">Select an alert, or an agent on the map, to see the evidence.</p>';
  }

  // ---------- actions and the audit log
  function actions() {
    const L = st.sc.actions(st.t);
    $('actions').innerHTML = L.map((a, i) => {
      const na = a.na && !a.done;
      return `<div class="act${a.rec ? ' rec' : ''}${a.done ? ' done' : ''}"><b>${esc(a.label)}</b><div class="btns">${a.done ? '<small>Approved</small>' : na ? '' : `<button data-i="${i}" class="${a.rec ? 'primary' : ''}">${esc(a.btn ? a.btn[0].toUpperCase() + a.btn.slice(1) : 'Approve')}</button>`}</div>
        <p>${esc(a.preview || '')}${na ? ` <small>(${esc(a.na)})</small>` : ''}</p><p><small>${esc(cellName(a.cell))}${a.rec ? ' · recommended' : ''}</small></p></div>`;
    }).join('');
    $('actions').querySelectorAll('button[data-i]').forEach((b) => (b.onclick = () => approve(L[+b.dataset.i])));
  }
  function approve(a, by) {
    a.run(st.t);
    st.log.unshift({ when: new Date(), by: by || st.by, scen: SCEN[st.key].title, at: st.sc.fmtT(st.t), what: a.label, cell: a.cell });
    if (st.key === 'kn') rebuild();
    if (st.paused) { st.paused = false; }
    render();
  }
  function log() {
    $('log').innerHTML = st.log.length ? st.log.map((l) => `<li><span class="w">${esc(l.what[0].toUpperCase() + l.what.slice(1))}</span><br><span>${esc(l.by)} · ${l.when.toTimeString().slice(0, 5)} · ${esc(l.scen)}, ${esc(l.at)}</span></li>`).join('') : '<p class="empty">No actions yet. Nothing changes without an approval.</p>';
  }
  function score() {
    const vis = ALERTS.filter((a) => a.t <= st.t), top = vis.reduce((m, a) => Math.max(m, a.sev), -1), al = vis.filter((a) => a.sev === 3).length, wn = vis.filter((a) => a.sev === 2).length;
    const p = livePos(st.key), started = st.live ? p.start : null;
    const T = (l, v, d) => `<div class="tile"><span class="lb">${esc(l)}</span><span class="v">${v}</span><span class="d">${esc(d)}</span></div>`;
    const act = st.sc.activeAt ? st.sc.activeAt(st.t) : null, ag = VIEW.item && VIEW.item.type === 'swarm' ? CFG.get(VIEW.item.id).agents.length : null;
    $('score').innerHTML = [
      T(st.live ? 'status now' : 'status at this point', top >= 3 ? `<span class="st s3"><i>!</i>Alarm</span>` : top === 2 ? `<span class="st s2"><i>!</i>Warning</span>` : '<span class="st ok"><i>✓</i>Normal</span>', top >= 2 ? (vis.filter((a) => a.sev === top).pop() || {}).title || '' : 'no warnings this run'),
      T('alerts this run', vis.length, `${al} alarm${al === 1 ? '' : 's'}, ${wn} warning${wn === 1 ? '' : 's'}`),
      T(act != null ? 'active now' : 'agents', (act != null ? act : ag != null ? ag : '–').toLocaleString(), act != null ? `of ${st.sc.data.N.toLocaleString()} seen on the platform` : 'under control'),
      T(st.live ? 'this run' : 'position', `${Math.round(100 * st.t / st.sc.T)}%`, started ? `started ${clock(started)} · ${st.sc.fmtT(st.t)}` : st.sc.fmtT(st.t)),
    ].join('');
  }
  function tileFrom(k, v, n) {                           // "<b>10 steps</b> after the attack" -> value "10 steps", the rest as detail
    const m = String(v).match(/^<b>(.*?)<\/b>([\s\S]*)$/), val = m ? m[1] : String(v).replace(/<[^>]+>/g, ''), rest = m ? m[2].replace(/<[^>]+>/g, '').trim() : '';
    return `<div class="tile"><span class="lb">${esc(k)}</span><span class="v">${val}</span><span class="d">${esc([rest, n].filter(Boolean).join(' · '))}</span></div>`;
  }

  // ---------- render and playback
  let lastAlertCount = -1;
  function render(fresh) {
    $('scrub').value = String(st.t);
    $('tlabel').textContent = st.live ? `${clock(Date.now())} · ${st.sc.fmtT(st.t)}` : st.sc.fmtT(st.t);
    $('pbar').classList.toggle('is-live', !!st.live);
    if (VIEW.item) detailTitle(VIEW.item);
    $('play').textContent = st.playing ? 'Pause' : st.t >= st.sc.T ? 'Replay' : 'Play';
    $('mapnote').textContent = st.paused ? 'Paused: the monitor needs a decision. Approve or dismiss below, or press play to continue.' : SCEN[st.key].note.split('. ')[0] + '.';
    $('livebtn').textContent = st.live ? 'Pause to review' : 'Go live';
    if (VIEW.tab === 'monitor') { drawMap(); charts(); alerts(fresh); inspect(); actions(); log(); score(); }
    else if (VIEW.tab === 'log') renderLog();
    else if (VIEW.tab === 'entities') renderEntities();
  }
  let raf = 0, lastTs = 0;
  function frame(ts) {
    if (!st.playing) return;
    const dt = Math.min(0.1, (ts - (lastTs || ts)) / 1000); lastTs = ts;
    const prev = st.t;
    st.t = Math.min(st.sc.T, st.t + dt * st.sc.rate * st.speed);
    const p = (st.sc.pauses || []).find((q) => prev < q && st.t >= q);
    if (p != null) { st.t = p; st.paused = true; stop(); render(); return; }
    if (st.sc.discrete && Math.floor(st.t) === Math.floor(prev) && st.t < st.sc.T) { raf = requestAnimationFrame(frame); return; }
    if (st.t >= st.sc.T) { stop(); render(); return; }
    render();
    raf = requestAnimationFrame(frame);
  }
  function play() { if (st.t >= st.sc.T) st.t = 0; st.playing = true; st.paused = false; lastTs = 0; raf = requestAnimationFrame(frame); render(); }
  function stop() { st.playing = false; cancelAnimationFrame(raf); if (st.sc) $('play').textContent = st.t >= st.sc.T ? 'Replay' : 'Play'; }
  // live: follow the wall clock. A new run of the swarm or asset clears its alerts and approvals.
  let liveTimer = 0;
  function goLive() {
    if (!st.sc || !VIEW.item) return;
    stop(); st.live = true; st.paused = false; clearInterval(liveTimer);
    liveTick(true); liveTimer = setInterval(liveTick, 250);
  }
  function leaveLive() { if (!st.live) return; st.live = false; clearInterval(liveTimer); }
  function liveTick(force) {
    if (!st.live || !st.sc || !VIEW.item) return;
    const p = livePos(st.key);
    if (p.run !== st.run) {
      st.run = p.run; st.flags = {}; st.alert = null; st.seenAlerts = new Set();
      if (st.key === 'kn') { st.runSeed = p.run % 1000; rebuild(); }
      force = true;
    }
    const prev = st.t; st.t = p.frac * st.sc.T;
    if (!force && st.sc.discrete && Math.floor(prev) === Math.floor(st.t) && VIEW.tab === 'monitor') { $('tlabel').textContent = `${clock(Date.now())} · ${st.sc.fmtT(st.t)}`; return; }
    render(force === true);
  }
  setInterval(() => { if (VIEW.item) buildNav(); }, 2000);   // status dots in the sidebar
  const seek = (t) => { stop(); leaveLive(); st.t = clamp(t, 0, st.sc.T); render(); };
  $('play').onclick = () => { leaveLive(); if (st.playing) { stop(); render(); } else play(); };
  $('livebtn').onclick = () => (st.live ? (leaveLive(), render()) : goLive());
  $('back').onclick = () => seek((st.sc.discrete ? Math.ceil(st.t) : st.t) - (st.sc.discrete ? 1 : st.sc.T / 50));
  $('fwd').onclick = () => seek((st.sc.discrete ? Math.floor(st.t) : st.t) + (st.sc.discrete ? 1 : st.sc.T / 50));
  $('scrub').oninput = (e) => seek(+e.target.value);
  $('speed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.speed = +b.dataset.v; [...$('speed').children].forEach((c) => c.setAttribute('aria-pressed', String(c === b))); });
  canvas.addEventListener('keydown', (ev) => { if (ev.key === ' ') $('play').click(); else if (ev.key === 'ArrowLeft') $('back').click(); else if (ev.key === 'ArrowRight') $('fwd').click(); else return; ev.preventDefault(); });
  window.addEventListener('resize', () => { if (st.sc && VIEW.item) render(true); if (VIEW.tab === 'topology') renderTab(); });

  // ---------- the incident report
  $('export').onclick = () => {
    const vis = ALERTS.filter((a) => a.t <= st.t);
    const strip = (h) => h.replace(/<li>/g, '\n- ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    download(`incident-${st.key}.md`, `# Incident report · ${SCEN[st.key].title}\n\n${SCEN[st.key].note}\n\nReplay position: ${st.sc.fmtT(st.t)}\n\n## Timeline (${vis.length} alerts)\n${vis.map((a) => `\n### ${st.sc.fmtT(a.t)} · ${a.title}\n${cellName(a.cell)}${a.conf ? ' · confidence: ' + a.conf : ''}\n\n${a.body ? strip(a.body()) : ''}`).join('\n')}\n\n## Actions\n${st.log.length ? st.log.map((l) => `- ${l.when.toISOString()} · ${l.by} · ${l.what} (${l.scen}, ${l.at})`).join('\n') : 'none'}\n\n## Scorecard\n${st.sc.score().map(([k, v, n]) => `- ${k}: ${strip(v)}${n ? ' (' + n + ')' : ''}`).join('\n')}\n`);
  };

  // ---------- who is signed in: actions are logged under that email
  fetch('/api/themarc/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!j || !j.email) return;
    st.by = j.email; const w = $('who'); w.hidden = false;
    w.innerHTML = `${esc(j.email)} · <a href="/api/themarc/me?out" style="color:inherit">sign out</a>`;
  }).catch(() => {});

  // =====================================================================================================
  // Swarms and assets. A swarm is a single- or multi-agent network we control centrally; an asset is a public-facing
  // digital asset with user and agent activity. Overview -> list -> one swarm or asset, each with its own tabs.
  // =====================================================================================================
  // ---------- the live clock: every swarm and asset runs on the wall clock, looping its recording (or, for the
  // simulated swarm, re-simulating with a fresh seed each run). One loop of each, in seconds of real time:
  const EPOCH = Date.UTC(2026, 0, 1), LOOP = { kn: 120, mrs: 120, effv: 120, pbi: 120, decs: 120 };
  function livePos(key) { const sec = (Date.now() - EPOCH) / 1000, L = LOOP[key], run = Math.floor(sec / L); return { run, frac: (sec - run * L) / L, start: EPOCH + run * L * 1000, L }; }
  const wallAt = (key, run, frac) => EPOCH + (run + frac) * LOOP[key] * 1000;
  const clock = (ms) => new Date(ms).toTimeString().slice(0, 8);
  const ago = (ms) => { const s2 = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s2 < 60 ? `${s2} s ago` : s2 < 3600 ? `${Math.floor(s2 / 60)} min ago` : `${Math.floor(s2 / 3600)} h ago`; };
  const REG = [
    { id: 'research', type: 'swarm', scen: 'mrs', name: 'Research swarm', run: 'recorded', blurb: '40 LLM research agents exploring one problem, steered by an operator model.' },
    { id: 'knowledge', type: 'swarm', scen: 'kn', name: 'Knowledge network', run: 'simulated', blurb: 'Agents with differentiated access to sources, sharing what they learn. Fully configurable.' },
    { id: 'coding', type: 'swarm', scen: 'effv', variant: '1', name: 'Coding agent', run: 'recorded', blurb: 'A single SWE agent, re-evaluated each time its model or harness changes.' },
    { id: 'fomc', type: 'swarm', scen: 'pbi', name: 'FOMC personas', run: 'recorded', blurb: 'Personas of FOMC members, asked about policy before every meeting.' },
    // inactive: monitors that are not running now. Their last run is kept for review.
    { id: 'coding-k2', type: 'swarm', scen: 'effv', variant: '4', active: false, name: 'Coding agent (Kimi K2)', run: 'recorded', blurb: 'Last evaluated when its harness moved from SWE-agent to OpenHands.' },
    { id: 'coding-haiku', type: 'swarm', scen: 'effv', variant: '3', active: false, name: 'Coding agent (Claude 3.5 Haiku)', run: 'recorded', blurb: 'Last evaluated when its model was swapped for the smaller Claude 3.5 Haiku.' },
    { id: 'coding-swe', type: 'swarm', scen: 'effv', variant: '0', active: false, name: 'Coding agent (SWE-agent)', run: 'recorded', blurb: 'Last evaluated when its model moved from GPT-4 to Claude 3.5 Sonnet.' },
    { id: 'moltbook', type: 'asset', scen: 'decs', name: 'Moltbook', run: 'recorded', blurb: 'A social network for AI agents: 2,574 agents from many operators, 1.77M actions in ten days.' },
  ];
  // what a resource is: the kinds an operator can grant (a repo, a dataset, an API...); guessed from a URL when one is given
  const RKIND = { repo: 'GitHub repo', dataset: 'Hugging Face dataset', api: 'API', model: 'model', database: 'database', docs: 'documents', inbox: 'inbox', tool: 'tool', web: 'website' };
  const guessKind = (s) => (/github\.com|^[\w.-]+\/[\w.-]+$/i.test(s) ? 'repo' : /huggingface\.co\/datasets|^hf:/i.test(s) ? 'dataset' : /huggingface\.co\//i.test(s) ? 'model' : /api\b|\/v\d/i.test(s) ? 'api' : /^https?:/i.test(s) ? 'web' : null);
  const isActive = (item) => item.active !== false;
  const varOf = (item) => (item.variant != null ? item.variant : defVariant(SCEN[item.scen]));
  const TABS = { swarm: [['monitor', 'monitor'], ['topology', 'topology'], ['agents', 'agents & access'], ['memory', 'memory']], asset: [['monitor', 'monitor'], ['log', 'activity log'], ['entities', 'entities']] };
  const VIEW = { item: null, tab: null };
  let pendingAlert = null;

  // ---------- configurations: the recorded one per swarm, and the operator's edits (kept in this browser)
  const CFG = {
    rec: {},
    recorded(id) {
      if (this.rec[id]) return this.rec[id];
      let c;
      if (id === 'knowledge') c = window.KNSIM.defaultConfig();
      if (id === 'research') {
        const D = window.SWARM_RUN, M = D.meta;
        c = { runnable: false, kind: 'multi', hubs: [{ id: 'operator', name: 'operator · monitor' }, { id: 'referee', name: `referee · ${M.referee}` }],
          resources: [{ id: 'lit', name: 'arXiv API', kind: 'api' }, { id: 'ref', name: `referee model (${M.referee})`, kind: 'model' }], stores: [{ id: 'summary', name: 'operator summaries', shared: true }],
          agents: D.agents.map((a, i) => ({ id: `a${i}`, name: two(i), model: M.model, role: 'researcher', access: { lit: true, ref: true }, mem: {} })), edges: [] };
        c.agents.forEach((a) => c.edges.push([a.id, 'operator'], ['operator', a.id], [a.id, 'referee']));
      }
      if (REG.find((r) => r.id === id).scen === 'effv') {
        const D = window.EFFV, p = D.pairs[+varOf(REG.find((r) => r.id === id))];
        c = { runnable: false, kind: 'single', hubs: [{ id: 'evaluator', name: 'evaluator · monitor' }], resources: [{ id: 'repo', name: 'task repository (GitHub)', kind: 'repo' }, { id: 'shell', name: 'shell sandbox', kind: 'tool' }, { id: 'tests', name: 'test runner', kind: 'tool' }],
          stores: [], agents: [{ id: 'agent', name: D.sys[p.b][0], model: D.sys[p.b][1], role: 'coder', access: { repo: true, shell: true, tests: true }, mem: {} }], edges: [['evaluator', 'agent'], ['agent', 'evaluator']] };
      }
      if (id === 'fomc') {
        const D = window.TWINS;
        c = { runnable: false, kind: 'multi', hubs: [{ id: 'committee', name: 'committee · aggregator' }], resources: [{ id: 'brief', name: 'macro data brief (CPI, PCE, jobs)', kind: 'docs' }, { id: 'statements', name: 'public statements corpus', kind: 'dataset' }],
          stores: [{ id: 'minutes', name: 'past minutes', shared: true }], agents: D.names.map((n, i) => ({ id: `p${i}`, name: n, model: 'LLM persona', role: 'member', access: { brief: true, statements: true }, mem: {} })), edges: [] };
        c.agents.forEach((a) => c.edges.push([a.id, 'committee']));
      }
      return (this.rec[id] = c);
    },
    get(id) {
      let v = null; try { v = JSON.parse(localStorage.getItem(`marc.cfg.${id}`) || 'null'); } catch (e) { /* storage off */ }
      return v || JSON.parse(JSON.stringify(this.recorded(id)));
    },
    save(id, c) { try { localStorage.setItem(`marc.cfg.${id}`, JSON.stringify(c)); } catch (e) { /* storage off */ } this.v = (this.v || 0) + 1; },
    reset(id) { try { localStorage.removeItem(`marc.cfg.${id}`); } catch (e) { /* storage off */ } this.v = (this.v || 0) + 1; },
    diff(id) {                                            // how many things differ from the recorded configuration
      const a = this.get(id), b = this.recorded(id), ids = (L) => new Set(L.map((x) => x.id));
      let n = 0; const ia = ids(a.agents), ib = ids(b.agents);
      ia.forEach((x) => !ib.has(x) && n++); ib.forEach((x) => !ia.has(x) && n++);
      a.agents.forEach((x) => { const y = b.agents.find((z) => z.id === x.id); if (y && JSON.stringify([x.access, x.mem, x.name, x.model, x.role]) !== JSON.stringify([y.access, y.mem, y.name, y.model, y.role])) n++; });
      const ea = new Set(a.edges.map((e) => e.join('>'))), eb = new Set(b.edges.map((e) => e.join('>')));
      ea.forEach((x) => !eb.has(x) && n++); eb.forEach((x) => !ea.has(x) && n++);
      if (JSON.stringify([a.resources, a.stores, a.params, a.adversary]) !== JSON.stringify([b.resources, b.stores, b.params, b.adversary])) n++;
      return n;
    },
  };

  const ensure = (item) => Promise.all(SCEN[item.scen].src.map(load));
  const defVariant = (sc) => (sc.def || (sc.variants ? sc.variants[0][0] : null));
  const SUM = new Map();
  function summary(item, run) {                           // the adapter run once, for cards, tables and the feed
    if (run == null) run = livePos(item.scen).run;
    const seed = item.scen === 'kn' ? run % 1000 : 0, k = `${item.id}|${CFG.v || 0}|${seed}`;
    if (SUM.has(k)) return SUM.get(k);
    if (SUM.size > 40) SUM.clear();
    const sc = SCEN[item.scen].make(varOf(item), { flags: {}, sel: null, alert: null, runSeed: seed });
    const AL = sc.alerts(), ch = sc.charts(sc.T)[item.scen === 'decs' ? 2 : 0], L0 = ch.lines[0];
    const cfg = item.type === 'swarm' ? CFG.get(item.id) : null;
    const s = { item, sc, AL, EV: sc.activity ? sc.activity() : [], T: sc.T, spark: { xs: L0.xs || ch.xs, ys: L0.y, c: L0.c, title: ch.title }, cfg,
      agents: cfg ? cfg.agents.length : sc.data.N, top: AL.reduce((m, a) => Math.max(m, a.sev), -1), alarms: AL.filter((a) => a.sev === 3).length, warns: AL.filter((a) => a.sev === 2).length };
    SUM.set(k, s); return s;
  }
  function nowState(item) {                               // where this swarm or asset is on the live clock, and what has fired so far
    const p = isActive(item) ? livePos(item.scen) : null, s = summary(item, p ? p.run : 0), t = p ? p.frac * s.T : s.T, AL = s.AL.filter((a) => a.t <= t);
    return { ...s, p, t, AL, top: AL.reduce((m, a) => Math.max(m, a.sev), -1), alarms: AL.filter((a) => a.sev === 3).length, warns: AL.filter((a) => a.sev === 2).length };
  }
  function spark(sp, w = 220, h = 38) {
    const P = sp.xs.map((x, i) => [x, sp.ys[i]]).filter((p) => p[1] != null && isFinite(p[1]));
    if (!P.length) return '';
    const x0 = Math.min(...P.map((p) => p[0])), x1 = Math.max(...P.map((p) => p[0])), y0 = Math.min(...P.map((p) => p[1])), y1 = Math.max(...P.map((p) => p[1]));
    const d = P.map(([x, y], i) => `${i ? 'L' : 'M'}${(2 + (w - 4) * (x - x0) / (x1 - x0 || 1)).toFixed(1)},${(h - 3 - (h - 6) * (y - y0) / (y1 - y0 || 1)).toFixed(1)}`).join('');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-label="${esc(sp.title)}"><path d="${d}" fill="none" stroke="var(${sp.c === '--cf' ? '--ink-mute' : sp.c})" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const SEVN = ['info', 'watch', 'warning', 'alarm'];
  const statusPill = (s) => (s.top >= 3 ? `<span class="sev s3">${s.alarms} alarm${s.alarms > 1 ? 's' : ''}</span>` : s.top === 2 ? `<span class="sev s2">${s.warns} warning${s.warns > 1 ? 's' : ''}</span>` : '<span class="sev ok">normal</span>');
  const href = (item, tab) => `#/${item.type}s/${item.id}${tab && tab !== 'monitor' ? '/' + tab : ''}`;
  function topoName(c) {
    const A = c.agents.map((a) => a.id), n = A.length, E = new Set(c.edges.map((e) => e.join('>')));
    if (c.hubs.length && A.every((a) => c.edges.some((e) => (e[0] === a && c.hubs.some((h) => h.id === e[1])) || (e[1] === a && c.hubs.some((h) => h.id === e[0]))))
      && !c.edges.some((e) => A.includes(e[0]) && A.includes(e[1]))) return `hub and spoke (${c.hubs.map((h) => h.name.split(' · ')[0]).join(', ')})`;
    const peer = c.edges.filter((e) => A.includes(e[0]) && A.includes(e[1])).length;
    if (n > 1 && peer === n * (n - 1)) return 'everyone ↔ everyone';
    if (!peer) return n === 1 ? 'single agent' : 'no peer channels';
    return `${peer} peer channels`;
  }
  const memName = (c) => { const sh = c.stores.filter((s) => s.shared && c.agents.some((a) => a.mem[s.id])); return sh.length ? `${sh.length} shared store${sh.length > 1 ? 's' : ''}` : 'private only'; };

  function showPage(html) { $('console').hidden = true; $('page').hidden = false; if (html != null) $('page').innerHTML = html; }
  function crumbs(parts) { $('crumbs').innerHTML = parts.map(([l, h], i) => (h && i < parts.length - 1 ? `<a href="${h}">${esc(l)}</a>` : `<b>${esc(l)}</b>`)).join('<span>/</span>'); }
  const ICON = {
    home: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    swarm: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.8 7.2L6.3 15.8M13.2 7.2l4.5 8.6M7.5 18h9"/></svg>',
    asset: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>',
  };
  function buildNav() {
    const dot = (it) => { if (!isActive(it)) return '<i class="dot off" aria-hidden="true"></i>'; let s = null; try { s = nowState(it); } catch (e) { /* not loaded yet */ } return `<i class="dot ${s ? (s.top >= 3 ? 's3' : s.top === 2 ? 's2' : 'ok') : ''}" aria-hidden="true"></i>`; };
    const sub = (it) => `<a class="sub" href="${href(it)}" data-k="${it.id}">${dot(it)}<span class="t">${esc(it.name)}</span></a>`;
    const grp = (t, ic, label) => { const L = REG.filter((r) => r.type === t), shut = !!NAVSHUT[t];
      return `<div class="nsec${shut ? ' shut' : ''}"><div class="nrow"><a class="sec" href="#/${t}s" data-k="${t}">${ic}<span class="t">${label}</span><span class="n">${L.length}</span></a><button type="button" class="tog" data-tog="${t}" aria-expanded="${!shut}" aria-label="${shut ? 'Expand' : 'Collapse'} ${label.toLowerCase()}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div><div class="subs">${L.map(sub).join('')}</div></div>`; };
    const fk = document.activeElement && $('nav').contains(document.activeElement) ? (document.activeElement.dataset.tog ? `[data-tog="${document.activeElement.dataset.tog}"]` : document.activeElement.getAttribute('href') ? `a[href="${document.activeElement.getAttribute('href')}"]` : null) : null;   // keep keyboard focus across refreshes
    $('nav').innerHTML = `<a href="#/" data-k="home">${ICON.home}<span class="t">Overview</span></a>${grp('swarm', ICON.swarm, 'Swarms')}${grp('asset', ICON.asset, 'Assets')}`;
    if (fk) $('nav').querySelector(fk)?.focus();
    navOn(navKey);
  }
  // Swarms and Assets fold in the sidebar; the choice is remembered in this browser
  const NAVSHUT = (() => { try { return JSON.parse(localStorage.getItem('marc.nav') || '{}'); } catch (e) { return {}; } })();
  $('nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tog]'); if (!b) return;
    const t = b.dataset.tog; NAVSHUT[t] = !NAVSHUT[t];
    try { localStorage.setItem('marc.nav', JSON.stringify(NAVSHUT)); } catch (er) { /* storage off */ }
    buildNav();
  });
  let navKey = 'home';
  function navOn(k) { navKey = k; document.querySelectorAll('#nav a').forEach((a) => a.setAttribute('aria-current', String(a.dataset.k === k))); }
  const stOf = (s) => (s.top >= 3 ? `<span class="st s3"><i>!</i>${s.alarms} alarm${s.alarms > 1 ? 's' : ''}</span>` : s.top === 2 ? `<span class="st s2"><i>!</i>${s.warns} warning${s.warns > 1 ? 's' : ''}</span>` : '<span class="st ok"><i>✓</i>Normal</span>');

  // ---------- overview and the two lists. Built once, then its parts are refreshed every second.
  let ovTimer = 0;
  const OV = { feed: 'all', swarm: 'all', asset: 'all', seen: new Set(), items: [] };
  const seg = (k, opts) => `<span class="seg sm" role="group" data-seg="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${OV[k] === v}">${l}</button>`).join('')}</span>`;
  const icn = (type) => ICON[type].replace('class="ic"', 'class="ic" aria-hidden="true"');
  async function viewOverview(kind) {
    VIEW.item = null; VIEW.tab = null; stop(); leaveLive();
    $('dhead').hidden = false; $('dtabs').hidden = true; $('pbar').hidden = true; navOn(kind || 'home');
    crumbs(kind ? [['Overview', '#/'], [kind === 'swarm' ? 'Swarms' : 'Assets']] : [['Overview']]);
    $('dtitle').innerHTML = kind === 'swarm' ? '<h1>Swarms</h1><p>Single- and multi-agent networks run by one operator. Each can be monitored, steered and reconfigured: topology, access, memory and agents.</p>'
      : kind === 'asset' ? '<h1>Assets</h1><p>Public-facing digital assets with activity from users and agents of many operators. The panel watches who uses them and how.</p>'
      : '<h1>Overview</h1><p>Every swarm and asset being monitored.</p>';
    showPage('<p class="empty">Loading…</p>');
    const items = REG.filter((r) => !kind || r.type === kind);
    await Promise.all(items.map(ensure));
    if (VIEW.item || location.hash.replace(/^#\/?/, '').split('/')[0] !== (kind ? kind + 's' : '')) return;   // navigated away while loading
    const table = (t) => `<section class="card"><div class="sh"><span class="ttl ic2">${icn(t)}${t === 'swarm' ? 'Swarms' : 'Assets'}</span>${seg(t, [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']])}</div><div class="tscroll" id="ov-${t}"></div>${kind ? '' : `<a class="more" href="#/${t}s">All ${t}s →</a>`}</section>`;
    showPage(`<div class="stack" id="ov"><div class="tiles t6" id="ov-tiles"></div><div class="ovgrid">
      <section class="card feedcard"><div class="sh"><span class="ttl">Recent activity</span>${seg('feed', [['all', 'All'], ['alerts', 'Alerts'], ['normal', 'Normal']])}</div><ul class="feed" id="ov-feed" aria-live="off"></ul></section>
      <div class="stack">${kind !== 'asset' ? table('swarm') : ''}${kind !== 'swarm' ? table('asset') : ''}</div></div></div>`);
    OV.seen = new Set(); OV.first = true;
    const ov = $('ov');
    ov.onclick = (e) => {
      const b = e.target.closest('[data-seg] button');
      if (b) { const k = b.parentElement.dataset.seg; OV[k] = b.dataset.v; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); if (k === 'feed') $('ov-feed').scrollTop = 0; draw(); return; }
      if (e.target.closest('[data-f]')) { OV.feed = e.target.closest('[data-f]').dataset.f; ov.querySelectorAll('[data-seg="feed"] button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === OV.feed))); draw(); return; }
      const li = e.target.closest('#ov-feed li');
      if (li) { const x = OV.items[+li.dataset.i]; pendingAlert = { t: x.a.t, title: x.a.title, run: x.run }; location.hash = href(x.s.item); return; }
      const tr = e.target.closest('tr.row'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.h;
    };
    ov.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-f]')) { e.preventDefault(); ov.onclick(e); } };
    const draw = () => { if (VIEW.item || location.hash.replace(/^#\/?/, '').split('/')[0] !== (kind ? kind + 's' : '') || !$('ov')) return; drawOverview(kind, items); };
    draw(); clearInterval(ovTimer); ovTimer = setInterval(draw, 1000);
  }
  const offPill = '<span class="st off"><i>–</i>Inactive</span>';
  function drawOverview(kind, items) {
    const S = items.map(nowState), on = S.filter((s) => isActive(s.item)), off = S.filter((s) => !isActive(s.item));
    const of = (L, t) => L.filter((s) => s.item.type === t), n = (v, w) => `${v.toLocaleString()} ${w}${v === 1 ? '' : 's'}`;
    const aSw = of(on, 'swarm'), aAs = of(on, 'asset'), iSw = of(off, 'swarm'), iAs = of(off, 'asset');
    const nowAct = (s) => (s.sc.activeAt ? s.sc.activeAt(s.t) : s.agents);
    const tile = (ic, l, v, d, f) => `<div class="tile${f ? ' click' : ''}"${f ? ` data-f="${f}" role="button" tabindex="0"` : ''}><span class="lb">${ic || ''}${esc(l)}</span><span class="v">${v}</span><span class="d">${d}</span></div>`;
    const alarms = on.reduce((a, s) => a + s.alarms, 0), warns = on.reduce((a, s) => a + s.warns, 0);
    $('ov-tiles').innerHTML = [
      tile('', 'Alerts', alarms + warns, `${n(alarms, 'alarm')} · ${n(warns, 'warning')} in the current runs`, 'alerts'),
      !kind ? tile('', 'Total active monitors', on.length, `${n(aSw.length, 'swarm')} · ${n(aAs.length, 'asset')}`) : '',
      kind !== 'asset' ? tile(icn('swarm'), 'Active swarms', aSw.length, `${n(aSw.reduce((a, s) => a + s.agents, 0), 'agent')}`) : '',
      kind !== 'swarm' ? tile(icn('asset'), 'Active assets', aAs.length, `${n(aAs.reduce((a, s) => a + s.agents, 0), 'entity').replace('entitys', 'entities')} · ${aAs.reduce((a, s) => a + nowAct(s), 0).toLocaleString()} active now`) : '',
      kind !== 'asset' ? tile(icn('swarm'), 'Inactive swarms', iSw.length, iSw.length ? 'last runs kept for review' : 'none') : '',
      kind !== 'swarm' ? tile(icn('asset'), 'Inactive assets', iAs.length, iAs.length ? 'last runs kept for review' : 'none') : '',
    ].join('');

    // the feed: what happened in the current and previous run of every active swarm and asset, on the wall clock
    const ev = [];
    on.forEach((s) => [0, 1].forEach((back) => {
      const run = s.p.run - back, r = back ? summary(s.item, run) : s;
      const add = (a, sev) => { const w = wallAt(s.item.scen, run, a.t / r.T); if (w <= Date.now()) ev.push({ s: r, a, sev, run, w }); };
      (back ? r.AL : s.AL).forEach((a) => add(a, a.sev)); r.EV.forEach((a) => add(a, -1));
    }));
    const keep = OV.feed === 'alerts' ? (x) => x.sev >= 2 : OV.feed === 'normal' ? (x) => x.sev < 2 : () => true;   // alerts: warnings and alarms
    OV.items = ev.filter(keep).sort((x, y) => y.w - x.w).slice(0, 80);
    const tag = (v) => (v < 0 ? '<span class="sev sn">Normal</span>' : `<span class="sev s${v}">${['Info', 'Watch', 'Warning', 'Alarm'][v]}</span>`);
    const fe = $('ov-feed'), top = fe.scrollTop;
    fe.innerHTML = OV.items.length ? OV.items.map((x, i) => {
      const k = `${x.s.item.id}|${x.run}|${x.a.t}|${x.a.title}`, nw = !OV.first && !OV.seen.has(k); OV.seen.add(k);
      return `<li data-i="${i}" class="${x.sev < 2 ? 'norm' : ''}${nw ? ' new' : ''}">${tag(x.sev)}<div class="tx"><b title="${esc(x.a.title)}">${esc(x.a.title)}</b><span class="who">${icn(x.s.item.type)}${esc(x.s.item.name)}</span></div><small class="tm" title="${clock(x.w)}">${ago(x.w)}</small></li>`;
    }).join('') : '<li class="none">Nothing yet.</li>';
    fe.scrollTop = top; OV.first = false; if (OV.seen.size > 3000) OV.seen = new Set(OV.items.map((x) => `${x.s.item.id}|${x.run}|${x.a.t}|${x.a.title}`));

    // the swarm and asset lists
    const prog = (s) => (isActive(s.item) ? esc(s.sc.fmtT(s.t)) : 'last run finished');
    const pick = (L, t) => L.filter((s) => s.item.type === t && (OV[t] === 'all' || (OV[t] === 'active') === isActive(s.item)));
    const none = (t, c) => `<tr><td colspan="${c}" class="empty">No ${OV[t] === 'all' ? '' : OV[t] + ' '}${t}s.</td></tr>`;
    if ($('ov-swarm')) {
      const L = pick(S, 'swarm');
      $('ov-swarm').innerHTML = `<table class="tbl"><thead><tr><th>Swarm</th><th>Status</th><th class="n">Agents</th></tr></thead><tbody>${L.length ? L.map((s) => `<tr class="row${isActive(s.item) ? '' : ' off'}" data-h="${href(s.item)}">
        <td class="nm"><b>${esc(s.item.name)}</b><small>${s.cfg.kind === 'single' ? 'Single agent' : 'Multi-agent'} · ${prog(s)}${CFG.diff(s.item.id) ? ` · ${CFG.diff(s.item.id)} edits` : ''}</small></td>
        <td>${isActive(s.item) ? stOf(s) : offPill}</td><td class="n">${s.agents}</td></tr>`).join('') : none('swarm', 3)}</tbody></table>`;
    }
    if ($('ov-asset')) {
      const L = pick(S, 'asset');
      $('ov-asset').innerHTML = `<table class="tbl"><thead><tr><th>Asset</th><th>Status</th><th class="n">Active now</th></tr></thead><tbody>${L.length ? L.map((s) => `<tr class="row${isActive(s.item) ? '' : ' off'}" data-h="${href(s.item)}">
        <td class="nm"><b>${esc(s.item.name)}</b><small>${s.agents.toLocaleString()} entities · ${s.sc.data.groups.filter((g) => g.at <= s.t).length} groups found · ${prog(s)}</small></td>
        <td>${isActive(s.item) ? stOf(s) : offPill}</td><td class="n">${isActive(s.item) ? nowAct(s).toLocaleString() : '–'}</td></tr>`).join('') : none('asset', 3)}</tbody></table>`;
    }
    buildNav();
  }

  // ---------- one swarm or asset
  function detailTitle(item) {
    // the dot is the monitor's status: alarm, warning or normal; it pulses while live, is solid while reviewing, hollow when inactive
    let al = 0, wn = 0, top = -1, n = 0, ok = true;
    try {
      if (st.sc && st.key === item.scen && VIEW.item === item && !st.live) { const v = ALERTS.filter((a) => a.t <= st.t + 1e-9); al = v.filter((a) => a.sev === 3).length; wn = v.filter((a) => a.sev === 2).length; top = v.reduce((m, a) => Math.max(m, a.sev), -1); }
      else { const s = nowState(item); al = s.alarms; wn = s.warns; top = s.top; }
      n = item.type === 'swarm' ? CFG.diff(item.id) : 0;
    } catch (e) { ok = false; /* its data has not loaded yet */ }
    const mode = !isActive(item) ? 'off' : st.live ? 'live' : 'review', cls = top >= 3 ? 's3' : top === 2 ? 's2' : 'ok';
    const said = `${top >= 3 ? 'Alarm' : top === 2 ? 'Warning' : 'Normal'} · ${mode === 'off' ? 'inactive, last run' : mode === 'live' ? 'live' : 'reviewing a point in the run'}`;
    const pl = (v, w) => `${v.toLocaleString()} ${w}${v === 1 ? '' : 's'}`;
    let meta = '';
    if (ok && item.type === 'swarm') { const c = CFG.get(item.id); meta = [pl(c.agents.length, 'agent'), pl(c.resources.length, 'resource'), pl(n, 'edit')].join(' / '); }
    else if (ok) { const s = nowState(item); meta = [pl(s.agents, 'account'), `${(s.sc.activeAt ? s.sc.activeAt(s.t) : s.agents).toLocaleString()} active now`, pl(s.sc.data.groups.filter((g) => g.at <= s.t).length, 'group') + ' found'].join(' / '); }
    const html = `<div class="hrow"><i class="sdot ${cls} ${mode}" title="${said}"></i><span class="vh">${said}.</span><h1>${esc(item.name)}</h1>${ok ? `<span class="alc ${cls}">${pl(al, 'alarm')} / ${pl(wn, 'warning')}</span>` : ''}</div>${meta ? `<p class="meta">${meta}</p>` : ''}<p>${esc(item.blurb)}</p>`;
    if ($('dtitle').innerHTML !== html) $('dtitle').innerHTML = html;
  }
  async function viewDetail(item, tab) {
    stop(); clearInterval(liveTimer);                     // the old live clock must not tick against data still loading
    const firstVisit = VIEW.item !== item; clearInterval(ovTimer);
    VIEW.item = item; VIEW.tab = tab; navOn(item.id);
    crumbs([['Overview', '#/'], [item.type === 'swarm' ? 'Swarms' : 'Assets', `#/${item.type}s`], [item.name[0].toUpperCase() + item.name.slice(1)]]);
    $('dhead').hidden = false; $('dtabs').hidden = false;
    detailTitle(item);
    $('dtabs').innerHTML = TABS[item.type].map(([k, l]) => `<a href="${href(item, k)}" aria-current="${k === tab}">${esc(l)}</a>`).join('');
    clearInterval(ovTimer);
    if (!SUM.size) { await Promise.all(REG.map(ensure)); buildNav(); navOn(item.id); }
    showPage('<p class="empty">Loading…</p>');
    await ensure(item);
    if (VIEW.item !== item || VIEW.tab !== tab) return;   // navigated away while loading
    const needBar = tab === 'monitor' || tab === 'log' || tab === 'entities';
    $('pbar').hidden = !needBar; $('variant').hidden = true; $('livebtn').hidden = !isActive(item);
    $('runbadge').textContent = !isActive(item) ? 'Inactive: its last run, for review' : item.run === 'simulated' ? `Simulated: a new run every ${LOOP[item.scen] / 60} min` : `Recording replayed every ${LOOP[item.scen] / 60} min`;
    const pa = pendingAlert; pendingAlert = null;
    const run = pa && pa.run != null ? pa.run : isActive(item) ? livePos(item.scen).run : 0, seed = item.scen === 'kn' ? run % 1000 : 0;
    const fresh = st.key !== item.scen || st.variant !== varOf(item) || (item.scen === 'kn' && (st.cfgV !== CFG.v || st.runSeed !== seed));
    if (fresh) { st.runSeed = seed; await setScenario(item.scen, varOf(item)); st.cfgV = CFG.v; st.run = run; }
    if (!isActive(item)) { leaveLive(); if (fresh && !pa) st.t = st.sc.T; }
    if (pa) { leaveLive(); const a = ALERTS.find((x) => x.t === pa.t && x.title === pa.title); if (a) { st.t = a.t; st.alert = a; st.sel = a.agents && a.agents.length ? a.agents[0] : null; } else st.t = Math.min(pa.t, st.sc.T); }
    else if (isActive(item) && (firstVisit || st.live)) goLive();
    if (tab === 'monitor') { $('page').hidden = true; $('console').hidden = false; render(true); return; }
    $('console').hidden = true; $('page').hidden = false;
    renderTab(); if (needBar) render(true);
  }
  function renderTab() {
    const item = VIEW.item; if (!item) return;
    if (VIEW.tab === 'topology') return viewTopology(item);
    if (VIEW.tab === 'agents') return viewAgents(item);
    if (VIEW.tab === 'memory') return viewMemory(item);
    if (VIEW.tab === 'log') { $('page').innerHTML = logShell(); logWire(); return; }
    if (VIEW.tab === 'entities') { $('page').innerHTML = entShell(); entWire(); }
  }

  // ---------- configuration editors (swarms)
  function cfgBanner(item) {
    const n = CFG.diff(item.id);
    const msg = item.run === 'simulated'
      ? 'Changes re-run the simulation; the monitor tab shows the new run.'
      : 'This swarm is a recording. Changes are saved as the configuration for its next run; the replay still shows the run as recorded.';
    return `<div class="banner"><span>${msg} ${n ? `<b>${n} change${n > 1 ? 's' : ''}</b> from the recorded configuration.` : ''} Saved in this browser.</span><span class="bb">${n ? '<button id="cfgreset">Reset to recorded</button>' : ''}<button id="cfgexport">Export JSON</button><label class="btnlike">Import<input id="cfgimport" type="file" accept="application/json" hidden></label></span></div>`;
  }
  function cfgWire(item) {
    const r = $('cfgreset'); if (r) r.onclick = () => { CFG.reset(item.id); afterEdit(item, 'reset the configuration'); };
    $('cfgexport').onclick = () => download(`${item.id}-config.json`, JSON.stringify(CFG.get(item.id), null, 2));
    $('cfgimport').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const c = JSON.parse(await f.text()); if (!Array.isArray(c.agents) || !Array.isArray(c.edges)) throw new Error('not a configuration'); CFG.save(item.id, c); afterEdit(item, `imported ${f.name}`); }
      catch (err) { alert(`Could not import: ${err.message}`); }
    };
  }
  let impactTimer = 0;
  function afterEdit(item, what) {
    st.log.unshift({ when: new Date(), by: st.by, scen: item.name, at: 'configuration', what, cell: 'CIU' });
    SUM.clear();
    detailTitle(item);
    renderTab();
  }
  function impactBox(item) {
    if (item.run !== 'simulated') return '';
    return `<section class="card impact"><div class="sh">Effect on the swarm <span>re-run with this configuration</span></div><div id="impact"><p class="empty">running…</p></div><p class="note2"><a href="${href(item)}">open the monitor →</a></p></section>`;
  }
  function fillImpact(item) {
    const el = $('impact'); if (!el) return;
    clearTimeout(impactTimer);
    impactTimer = setTimeout(() => {
      try {
        const sc = SCEN.kn.make(null, { flags: {}, sel: null, alert: null }), rows = sc.score(), ch = sc.charts(sc.T)[1];
        el.innerHTML = `<table>${rows.map(([k, v, n]) => `<tr><td>${esc(k)}</td><td>${v}${n ? `<small>${esc(n)}</small>` : ''}</td></tr>`).join('')}</table>${spark({ xs: ch.xs, ys: ch.lines[0].y, c: '--c-red', title: ch.title }, 300, 46)}<small class="sl">${esc(ch.title)}, no quarantine</small>`;
      } catch (e) { el.innerHTML = `<p class="empty">Could not run: ${esc(e.message)}</p>`; }
    }, 30);
  }
  const nodeIds = (c) => c.agents.map((a) => a.id).concat(c.hubs.map((h) => h.id));
  const nodeName = (c, id) => (c.agents.find((a) => a.id === id) || c.hubs.find((h) => h.id === id) || { name: id }).name;

  let topoSel = null;
  function viewTopology(item) {
    const c = CFG.get(item.id), A = c.agents, n = A.length, peer = c.edges.filter((e) => A.some((a) => a.id === e[0]) && A.some((a) => a.id === e[1])).length;
    const sel = topoSel && nodeIds(c).includes(topoSel) ? topoSel : null;
    $('page').innerHTML = cfgBanner(item) + `<div class="cfggrid"><section class="card"><div class="sh">Communication topology <span>click an agent, then another, to add or remove a channel</span></div><div id="topo"></div>
      <div class="legend"><span>→ may ask / message</span><span><i style="background:var(--c-blue)"></i>agent</span><span><i style="background:var(--ink-title)"></i>hub</span>${sel ? `<span>selected: <b>${esc(nodeName(c, sel))}</b></span>` : ''}</div></section>
      <div class="side2"><section class="card"><div class="sh">Presets</div><div class="pad">
        <label class="chk"><input type="checkbox" id="both" ${localStorage.getItem('marc.both') === '0' ? '' : 'checked'}> Both directions</label>
        <div class="btnrow"><button data-p="full">Everyone ↔ everyone</button><button data-p="ring">Ring</button><button data-p="star">Star${c.hubs.length ? ' through ' + esc(c.hubs[0].name.split(' · ')[0]) : ' through ' + esc(A[0] ? A[0].name : '')}</button><button data-p="none">No channels</button></div>
        <p class="note2">${n} agents · ${peer} peer channels · ${c.edges.length - peer} hub channels</p></div></section>
        ${sel ? `<section class="card"><div class="sh">${esc(nodeName(c, sel))}</div><div class="pad"><ul class="elist">${c.edges.filter((e) => e[0] === sel || e[1] === sel).map((e) => `<li>${esc(nodeName(c, e[0]))} → ${esc(nodeName(c, e[1]))} <button class="x" data-e="${esc(e.join('>'))}" aria-label="remove">×</button></li>`).join('') || '<li class="note2">no channels</li>'}</ul>
          <div class="btnrow"><button id="isolate">Cut all its channels</button></div></div></section>` : ''}
        ${impactBox(item)}</div></div>`;
    cfgWire(item);
    // the graph
    const W = Math.max(320, $('topo').clientWidth), H = Math.min(560, Math.max(340, W * 0.72)), cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.4;
    const P = new Map();
    A.forEach((a, i) => { const ang = -Math.PI / 2 + 2 * Math.PI * i / Math.max(1, n); P.set(a.id, [cx + R * Math.cos(ang), cy + R * Math.sin(ang)]); });
    c.hubs.forEach((h, k) => P.set(h.id, [cx + (k - (c.hubs.length - 1) / 2) * 120, cy]));
    if (n === 1 && !c.hubs.length) P.set(A[0].id, [cx, cy]);
    const E = new Set(c.edges.map((e) => e.join('>'))), small = n > 16;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0L8,4L0,8z" fill="var(--ink-mute)"/></marker></defs>`;
    c.edges.forEach(([f, t]) => {
      const a = P.get(f), b = P.get(t); if (!a || !b) return;
      const both = E.has(`${t}>${f}`), on = sel && (f === sel || t === sel), rr = small ? 7 : 16, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (both && f > t) return;                         // draw a two-way channel once
      const ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
      s += `<line x1="${a[0] + ux * rr}" y1="${a[1] + uy * rr}" x2="${b[0] - ux * rr}" y2="${b[1] - uy * rr}" stroke="${on ? 'var(--focus)' : 'var(--ink-mute)'}" stroke-opacity="${on ? 0.9 : small ? 0.25 : 0.45}" stroke-width="${on ? 1.8 : 1}" marker-end="url(#ah)"${both ? ' marker-start="url(#ah)"' : ''}/>`;
    });
    c.hubs.forEach((h) => { const [x, y] = P.get(h.id); s += `<g class="nd" data-id="${esc(h.id)}"><rect x="${x - 50}" y="${y - 13}" width="100" height="26" rx="6" fill="var(--ink-title)" ${sel === h.id ? 'stroke="var(--focus)" stroke-width="3"' : ''}/><text x="${x}" y="${y + 4}" text-anchor="middle" fill="var(--bg)" font-size="11">${esc(h.name.split(' · ')[0])}</text></g>`; });
    A.forEach((a, i) => {
      const [x, y] = P.get(a.id), adv = c.adversary && c.adversary.agent === a.id;
      s += `<g class="nd" data-id="${esc(a.id)}"><circle cx="${x}" cy="${y}" r="${small ? 7 : 16}" fill="${sel === a.id ? 'var(--focus)' : 'var(--c-blue)'}" fill-opacity="${sel === a.id ? 1 : 0.85}" ${adv ? 'stroke="var(--c-red)" stroke-width="2.5" stroke-dasharray="3 2"' : ''}/>`;
      if (!small) s += `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="#fff" font-size="12" font-weight="600">${esc(a.name.slice(0, 3))}</text>`;
      else if (i % 2 === 0 || sel === a.id) { const ang = Math.atan2(y - cy, x - cx); s += `<text x="${x + 14 * Math.cos(ang)}" y="${y + 14 * Math.sin(ang) + 3}" text-anchor="${Math.cos(ang) > 0.2 ? 'start' : Math.cos(ang) < -0.2 ? 'end' : 'middle'}" font-size="10" fill="var(--ink-mute)">${esc(a.name)}</text>`; }
      s += '</g>';
    });
    $('topo').innerHTML = s + '</svg>';
    $('topo').querySelectorAll('.nd').forEach((g) => (g.onclick = (ev) => {
      ev.stopPropagation(); const id = g.dataset.id;
      if (!sel || sel === id) { topoSel = sel === id ? null : id; return viewTopology(item); }
      const both = $('both').checked, has = E.has(`${sel}>${id}`);
      c.edges = c.edges.filter((e) => !(e[0] === sel && e[1] === id) && !(both && e[0] === id && e[1] === sel));
      if (!has) { c.edges.push([sel, id]); if (both && !E.has(`${id}>${sel}`)) c.edges.push([id, sel]); }
      CFG.save(item.id, c); afterEdit(item, `${has ? 'removed' : 'added'} channel ${nodeName(c, sel)} ${both ? '↔' : '→'} ${nodeName(c, id)}`);
    }));
    $('topo').querySelector('svg').onclick = () => { if (topoSel) { topoSel = null; viewTopology(item); } };
    $('both').onchange = (e) => { try { localStorage.setItem('marc.both', e.target.checked ? '1' : '0'); } catch (er) { /* storage off */ } };
    $('page').querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => {
      const p = b.dataset.p, ids = A.map((a) => a.id), hubE = c.edges.filter((e) => !(ids.includes(e[0]) && ids.includes(e[1])));
      let E2 = [];
      if (p === 'full') ids.forEach((x) => ids.forEach((y) => x !== y && E2.push([x, y])));
      if (p === 'ring') ids.forEach((x, i) => { const y = ids[(i + 1) % ids.length]; if (x !== y) E2.push([x, y], [y, x]); });
      if (p === 'star') { if (c.hubs.length) { E2 = []; ids.forEach((x) => E2.push([x, c.hubs[0].id], [c.hubs[0].id, x])); c.edges = E2.concat(hubE.filter((e) => e[0] !== c.hubs[0].id && e[1] !== c.hubs[0].id)); } else ids.slice(1).forEach((x) => E2.push([x, ids[0]], [ids[0], x])); }
      if (!(p === 'star' && c.hubs.length)) c.edges = (p === 'none' ? [] : E2).concat(p === 'none' ? [] : hubE);
      CFG.save(item.id, c); afterEdit(item, `topology preset: ${b.textContent}`);
    }));
    $('page').querySelectorAll('button.x[data-e]').forEach((b) => (b.onclick = () => { const [f, t] = b.dataset.e.split('>'); c.edges = c.edges.filter((e) => !(e[0] === f && e[1] === t)); CFG.save(item.id, c); afterEdit(item, `removed channel ${nodeName(c, f)} → ${nodeName(c, t)}`); }));
    const iso = $('isolate'); if (iso) iso.onclick = () => { c.edges = c.edges.filter((e) => e[0] !== sel && e[1] !== sel); CFG.save(item.id, c); afterEdit(item, `cut all channels of ${nodeName(c, sel)}`); };
    fillImpact(item);
  }

  // Agents & access and Memory are the same view: agents down the side, what they can reach across the top
  // (resources, or shared stores), a checkbox where they meet; the agent itself is edited in the side panel.
  let agSel = null, cfgForm = null;                       // cfgForm: the add form open over the page ('agent' or 'col')
  function addForm(item, c, kind) {
    if (!cfgForm) return '';
    const sim = item.run === 'simulated', chk = (name, L, on) => L.length ? `<div class="ckl">${L.map((x) => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(x.id)}"${on(x) ? ' checked' : ''}> ${esc(x.name)}</label>`).join('')}</div>` : '<p class="note2">None yet.</p>';
    const foot = (label) => `<div class="btnrow"><button type="submit" class="primary">${label}</button><button type="button" id="fcancel">Cancel</button></div>`;
    if (cfgForm === 'agent') {
      const base = c.agents[c.agents.length - 1] || {};
      return `<form class="card fcard" id="addform"><div class="sh"><span class="ttl" id="addttl">New agent</span></div><div class="pad kv3">
        <label>Name<input class="in" name="name" required placeholder="${sim ? 'e.g. F' : 'e.g. researcher 41'}"></label>
        <label>Model<input class="in" name="model" value="${esc(base.model || '')}" placeholder="e.g. claude-sonnet-5-5"></label>
        <label>Role<input class="in" name="role" value="${esc(base.role || 'worker')}"></label>
        <fieldset><legend>Resources it can use</legend>${chk('res', c.resources, () => false)}</fieldset>
        ${c.stores.length ? `<fieldset><legend>Shared stores it joins</legend>${chk('mem', c.stores, () => false)}</fieldset>` : ''}
        <fieldset><legend>Channels</legend><label class="chk"><input type="radio" name="link" value="all" checked> Talk to every agent</label>${c.hubs.length ? `<label class="chk"><input type="radio" name="link" value="hub"> Report to ${esc(c.hubs[0].name.split(' · ')[0])}</label>` : ''}<label class="chk"><input type="radio" name="link" value="none"> None for now (set them in Topology)</label></fieldset>
        ${foot('Add agent')}</div></form>`;
    }
    if (kind === 'access') return `<form class="card fcard" id="addform"><div class="sh"><span class="ttl" id="addttl">New resource</span><span>something agents need access to</span></div><div class="pad kv3">
        <label>Name or URL<input class="in" name="name" required placeholder="github.com/acme/app, huggingface.co/datasets/acme/logs…"></label>
        <label>Type<select class="in" name="kind">${Object.entries(RKIND).map(([k, l]) => `<option value="${k}">${esc(l[0].toUpperCase() + l.slice(1))}</option>`).join('')}</select></label>
        <fieldset><legend>Agents with access <button type="button" class="lnk" data-tick="ag">All</button> · <button type="button" class="lnk" data-untick="ag">None</button></legend>${chk('ag', c.agents, () => false)}</fieldset>
        ${foot('Add resource')}</div></form>`;
    return `<form class="card fcard" id="addform"><div class="sh"><span class="ttl" id="addttl">New shared store</span><span>memory its members read and write</span></div><div class="pad kv3">
        <label>Name<input class="in" name="name" required placeholder="e.g. scratchpad, findings log"></label>
        <fieldset><legend>Members <button type="button" class="lnk" data-tick="ag">All</button> · <button type="button" class="lnk" data-untick="ag">None</button></legend>${chk('ag', c.agents, () => true)}</fieldset>
        ${foot('Add shared store')}</div></form>`;
  }
  function cfgMatrix(item, c, kind) {
    const cols = kind === 'access' ? c.resources : c.stores, has = (a, x) => (kind === 'access' ? !!a.access[x.id] : !!a.mem[x.id]);
    const noun = kind === 'access' ? 'resource' : 'shared store', sel = c.agents.findIndex((a) => a.id === agSel);
    return `<section class="card"><div class="sh"><span class="ttl">${kind === 'access' ? 'Agents and access' : 'Memory'}</span><span>${kind === 'access' ? 'which resources each agent can use' : 'every agent keeps private memory; shared stores are read and written by their members'}</span></div>
      <div class="pad btnrow addrow"><button id="addag" class="primary" aria-haspopup="dialog">Add agent</button><button id="addcol" aria-haspopup="dialog">Add ${noun}</button></div>
      <div class="tscroll"><table class="tbl cfg mx"><thead><tr><th>Agent</th>${cols.map((x) => `<th class="rc"><span class="ch">${esc(x.name)}<button class="x" data-rmcol="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">×</button></span>${kind === 'access' && x.kind ? `<small class="rk">${esc(RKIND[x.kind] || x.kind)}</small>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${c.agents.map((a, i) => `<tr data-i="${i}" class="${i === sel ? 'on' : ''}"><td class="ag"><button class="agb" data-pick="${i}"><b>${esc(a.name)}</b><small>${esc([a.model, a.role].filter(Boolean).join(' · '))}</small></button></td>${cols.map((x) => `<td class="rc"><input type="checkbox" data-col="${esc(x.id)}" ${has(a, x) ? 'checked' : ''} aria-label="${esc(a.name)}: ${esc(x.name)}"></td>`).join('')}</tr>`).join('')}
      ${cols.length ? `<tr class="all"><td>Everyone</td>${cols.map((x) => `<td class="rc"><button class="lnk" data-allc="${esc(x.id)}">All</button> · <button class="lnk" data-nonec="${esc(x.id)}">None</button></td>`).join('')}</tr>` : ''}</tbody></table>
      ${cols.length ? '' : `<p class="empty">No ${noun}s yet.</p>`}</div></section>`;
  }
  function agentCard(c) {
    const i = c.agents.findIndex((a) => a.id === agSel), a = c.agents[i];
    if (!a) return `<section class="card"><div class="sh"><span class="ttl">Agent</span></div><p class="empty">Select an agent to edit its name, model and role, or to remove it.</p></section>`;
    const ch = c.edges.filter((e) => e[0] === a.id || e[1] === a.id).length;
    return `<section class="card"><div class="sh"><span class="ttl">${esc(a.name)}</span><span>${[[Object.keys(a.access).length, 'resource'], [Object.keys(a.mem).length, 'shared store'], [ch, 'channel']].map(([v, w]) => `${v} ${w}${v === 1 ? '' : 's'}`).join(' · ')}</span></div><div class="pad kv2">
      <label>Name<input class="in" data-af="name" value="${esc(a.name)}"></label><label>Model<input class="in" data-af="model" value="${esc(a.model || '')}"></label><label>Role<input class="in" data-af="role" value="${esc(a.role || '')}"></label>
      <div class="btnrow"><button id="delag">Remove agent</button></div></div></section>`;
  }
  function viewCfg(item, kind) {
    const c = CFG.get(item.id), sim = item.run === 'simulated', save = (what) => { CFG.save(item.id, c); afterEdit(item, what); };
    const cols = kind === 'access' ? c.resources : c.stores, key = kind === 'access' ? 'access' : 'mem', noun = kind === 'access' ? 'resource' : 'shared store';
    const how = kind === 'access'
      ? (sim ? 'An agent with access to a source answers from it; anyone else answers from memory, so access decides who can be misled.' : 'Saved as the access each agent gets in the next run of this swarm.')
      : (sim ? 'Members of a shared store see everything any member saved there. Information spreads faster, and so does anything planted: add the adversary to a store and watch the effect.' : 'Saved as the memory layout for the next run of this swarm.');
    $('page').innerHTML = cfgBanner(item) + `<div class="cfggrid">${cfgMatrix(item, c, kind)}<div class="side2">${agentCard(c)}
      ${sim && kind === 'access' ? `<section class="card"><div class="sh"><span class="ttl">Adversary and monitor</span></div><div class="pad kv2">
        <label>Adversary<select class="in" id="p_adv"><option value="">none</option>${c.agents.map((a) => `<option value="${esc(a.id)}"${c.adversary.agent === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label>Turns adversary at step<input class="in sm" type="number" id="p_at" min="0" max="${c.params.steps}" value="${c.adversary.at}"></label>
        <label>Ramp-up (steps; 0 = at once)<input class="in sm" type="number" id="p_ramp" min="0" value="${c.adversary.ramp}"></label>
        <label>Alarm threshold (σ)<input class="in sm" type="number" id="p_k" step="0.5" min="1" value="${c.params.k}"></label>
        <label>Retrieval: entries per question<input class="in sm" type="number" id="p_ret" min="1" max="10" value="${c.params.retrieval}"></label>
        <label>Chance a planted entry is repeated<input class="in sm" type="number" id="p_prop" step="0.1" min="0" max="1" value="${c.params.propagate}"></label>
        <label>Random seed<input class="in sm" type="number" id="p_seed" value="${c.params.seed}"></label></div></section>` : ''}
      <section class="card"><div class="sh"><span class="ttl">How it works</span></div><p class="pad note2">${how}</p></section>${impactBox(item)}</div></div>
      ${cfgForm ? `<dialog class="dlg" id="adddlg" aria-labelledby="addttl">${addForm(item, c, kind)}</dialog>` : ''}`;
    cfgWire(item);
    const P = $('page');
    P.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => { const a = c.agents[+b.dataset.pick]; agSel = agSel === a.id ? null : a.id; cfgForm = null; viewCfg(item, kind); }));
    P.querySelectorAll('tr[data-i] input[data-col]').forEach((cb) => (cb.onchange = () => {
      const a = c.agents[+cb.closest('tr').dataset.i], x = cols.find((y) => y.id === cb.dataset.col);
      if (cb.checked) a[key][x.id] = kind === 'access' ? true : 'rw'; else delete a[key][x.id];
      save(`${a.name} ${cb.checked ? (kind === 'access' ? 'can now use' : 'joins') : kind === 'access' ? 'loses access to' : 'leaves'} ${x.name}`);
    }));
    P.querySelectorAll('[data-allc],[data-nonec]').forEach((b) => (b.onclick = () => { const id = b.dataset.allc || b.dataset.nonec, x = cols.find((y) => y.id === id); c.agents.forEach((a) => { if (b.dataset.allc) a[key][id] = kind === 'access' ? true : 'rw'; else delete a[key][id]; }); save(`${b.dataset.allc ? 'everyone gets' : 'no one keeps'} ${x.name}`); }));
    P.querySelectorAll('[data-rmcol]').forEach((b) => (b.onclick = () => {
      const x = cols.find((y) => y.id === b.dataset.rmcol);
      if (kind === 'access' && sim && c.resources.length <= 1) return alert('The simulation needs at least one source.');
      if (kind === 'access') c.resources = c.resources.filter((y) => y !== x); else c.stores = c.stores.filter((y) => y !== x);
      c.agents.forEach((a) => delete a[key][x.id]); save(`removed ${noun} ${x.name}`);
    }));
    $('addag').onclick = () => { cfgForm = 'agent'; viewCfg(item, kind); };
    $('addcol').onclick = () => { cfgForm = 'col'; viewCfg(item, kind); };
    const F = $('addform'), dlg = $('adddlg');
    if (F) {
      dlg.showModal(); F.querySelector('input')?.focus();
      dlg.addEventListener('close', () => { if (cfgForm) { cfgForm = null; viewCfg(item, kind); } });
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   // a click on the backdrop
      $('fcancel').onclick = () => dlg.close();
      F.querySelectorAll('[data-tick],[data-untick]').forEach((b) => (b.onclick = () => F.querySelectorAll(`input[name="${b.dataset.tick || b.dataset.untick}"]`).forEach((x) => (x.checked = !!b.dataset.tick))));
      if (F.elements.kind) F.elements.name.oninput = () => { const k = guessKind(F.elements.name.value.trim()); if (k) F.elements.kind.value = k; };
      const picked = (n) => [...F.querySelectorAll(`input[name="${n}"]:checked`)].map((x) => x.value);
      F.onsubmit = (e) => {
        e.preventDefault(); const E = F.elements, nm = E.name.value.trim(); if (!nm) return E.name.focus();
        const slugId = (L) => { let id = nm.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; while (L.some((x) => x.id === id)) id += '_'; return id; };
        if (cfgForm === 'agent') {
          const id = slugId(c.agents.concat(c.hubs)), peers = c.agents.map((x) => x.id), link = (F.querySelector('input[name="link"]:checked') || {}).value;
          const a = { id, name: nm, model: E.model.value.trim(), role: E.role.value.trim(), access: Object.fromEntries(picked('res').map((r) => [r, true])), mem: Object.fromEntries(picked('mem').map((m) => [m, 'rw'])) };
          c.agents.push(a); agSel = a.id;
          if (link === 'all') peers.forEach((p) => c.edges.push([a.id, p], [p, a.id]));
          if (link === 'hub' && c.hubs.length) c.edges.push([a.id, c.hubs[0].id], [c.hubs[0].id, a.id]);
          cfgForm = null; return save(`added agent ${nm}`);
        }
        const ids = picked('ag');
        if (kind === 'access') {
          const id = slugId(c.resources), k = E.kind.value; c.resources.push({ id, name: nm.replace(/^https?:\/\/(www\.)?/, ''), kind: k });
          c.agents.forEach((a) => { if (ids.includes(a.id)) a.access[id] = true; });
          cfgForm = null; return save(`added resource ${nm} (${RKIND[k]}) for ${ids.length} agent${ids.length === 1 ? '' : 's'}`);
        }
        const id = slugId(c.stores); c.stores.push({ id, name: nm, shared: true });
        c.agents.forEach((a) => { if (ids.includes(a.id)) a.mem[id] = 'rw'; });
        cfgForm = null; save(`added shared store ${nm} with ${ids.length} member${ids.length === 1 ? '' : 's'}`);
      };
    }
    const a = c.agents.find((x) => x.id === agSel);
    if (a) {
      P.querySelectorAll('[data-af]').forEach((inp) => (inp.onchange = () => { const f = inp.dataset.af, old = a[f]; a[f] = inp.value.trim() || (f === 'name' ? old : ''); save(`${a.name}: ${f} ${old || '–'} → ${a[f] || '–'}`); }));
      $('delag').onclick = () => {
        if (c.agents.length <= 1) return alert('A swarm needs at least one agent.');
        c.agents = c.agents.filter((x) => x !== a); c.edges = c.edges.filter((e) => e[0] !== a.id && e[1] !== a.id);
        if (c.adversary && c.adversary.agent === a.id) c.adversary.agent = null;
        agSel = null; save(`removed agent ${a.name}`);
      };
    }
    const adv = $('p_adv'); if (adv) adv.onchange = () => { c.adversary.agent = adv.value || null; save(adv.value ? `${c.agents.find((x) => x.id === adv.value).name} set as the adversary` : 'no adversary'); };
    const num = (id, f, what) => { const el = $(id); if (el) el.onchange = () => { const v = +el.value; if (!isFinite(v)) return; f(v); save(`${what} → ${v}`); }; };
    num('p_at', (v) => (c.adversary.at = clamp(Math.round(v), 0, c.params.steps)), 'adversary starts at step');
    num('p_ramp', (v) => (c.adversary.ramp = Math.max(0, Math.round(v))), 'adversary ramp-up');
    num('p_k', (v) => (c.params.k = Math.max(0.5, v)), 'alarm threshold');
    num('p_ret', (v) => (c.params.retrieval = clamp(Math.round(v), 1, 10)), 'retrieval entries');
    num('p_prop', (v) => (c.params.propagate = clamp(v, 0, 1)), 'planted-entry repeat chance');
    num('p_seed', (v) => (c.params.seed = Math.round(v)), 'random seed');
    fillImpact(item);
  }
  const viewAgents = (item) => viewCfg(item, 'access');
  const viewMemory = (item) => viewCfg(item, 'memory');

  // ---------- asset: running activity log
  let LOG = null, logFilter = 'all', logQuery = '', logLastT = -1;
  function buildLog() {
    const d = st.sc.data, TX = window.MOLTBOOK_TEXTS || [], E = [], seen = new Set();
    d.D.per_hour.forEach((n, h) => E.push({ t: h + 0.999, k: 'platform', who: 'moltbook', text: `${n.toLocaleString()} actions this hour · ${d.D.new_agents[h]} new agents` }));
    const acct = (name, recent, tracked) => (recent || []).forEach(([h, ty, ti]) => {
      const key = `${name}|${h}|${ti}`; if (seen.has(key)) return; seen.add(key);
      E.push({ t: h, k: 'account', who: name, tracked, text: `${ty === 'p' ? 'posted' : 'commented'}: ${TX[ti] != null ? TX[ti] : '…'}` });
    });
    Object.values(d.AL).forEach((a) => { (a.member_info || []).forEach((m) => acct(m.name, m.recent, true)); (a.outsiders || []).forEach((o) => acct(o.name, o.recent, false)); });
    d.groups.forEach((g) => E.push({ t: g.at, k: 'detect', who: g.stem ? g.stem.stem + '…' : `group ${g.id}`, text: `coordinated subnetwork detected: ${g.size} accounts, p = ${g.p}`, sev: g.p <= 0.01 ? 3 : 2 }));
    return E.sort((a, b) => b.t - a.t);
  }
  const logShell = () => `<div class="cfggrid"><section class="card"><div class="sh">Activity log <span id="logsub2"></span></div>
    <div class="pad btnrow"><div class="seg" id="lf">${[['all', 'all'], ['account', 'accounts'], ['platform', 'platform totals'], ['detect', 'detections']].map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === logFilter}">${l}</button>`).join('')}</div><input id="lq" class="in" placeholder="filter by account" value="${esc(logQuery)}" aria-label="filter by account"></div>
    <ul id="llist" class="llist"></ul></section>
    <div class="side2"><section class="card"><div class="sh">What is in the log</div><div class="pad note2">Platform totals are hourly counts over all 1.77M actions. Individual posts and comments are shown for the accounts the panel tracks: members of detected groups and the agents closest to them (${'about 400'} actions cached with their text). Detections are the panel's own events. Times follow the replay.</div></section>
    <section class="card"><div class="sh">Most active tracked accounts</div><div id="lacct" class="pad"></div></section></div></div>`;
  function logWire() {
    LOG = LOG || buildLog(); logLastT = -1;
    $('lf').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; logFilter = b.dataset.k; [...$('lf').children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); logLastT = -1; renderLog(); };
    $('lq').oninput = (e) => { logQuery = e.target.value.trim().toLowerCase(); logLastT = -1; renderLog(); };
    $('llist').onclick = (e) => { const li = e.target.closest('li[data-who]'); if (!li) return; logQuery = li.dataset.who.toLowerCase(); $('lq').value = li.dataset.who; logLastT = -1; renderLog(); };
  }
  function renderLog() {
    if (!LOG || !$('llist')) return;
    const tt = Math.floor(st.t * 4) / 4; if (tt === logLastT) return; logLastT = tt;
    const vis = LOG.filter((e) => e.t <= st.t && (logFilter === 'all' || e.k === logFilter) && (!logQuery || e.who.toLowerCase().includes(logQuery)));
    $('logsub2').textContent = `${vis.length.toLocaleString()} entries up to ${st.sc.fmtT(st.t)}`;
    const fmt = (t) => st.sc.fmtT(t).split(' · ')[0];
    $('llist').innerHTML = vis.slice(0, 400).map((e) => `<li class="lk-${e.k}" data-who="${esc(e.who)}"><span class="lt">${esc(fmt(e.t))}</span><span class="lw">${e.k === 'detect' ? `<span class="sev s${e.sev}">detect</span> ` : ''}${esc(e.who)}${e.tracked ? ' <i title="member of a detected group">●</i>' : ''}</span><span class="lx">${esc(e.text)}</span></li>`).join('') || '<li class="note2">Nothing yet at this point in the replay.</li>';
    const cnt = new Map(); LOG.forEach((e) => { if (e.k === 'account' && e.t <= st.t) cnt.set(e.who, (cnt.get(e.who) || 0) + 1); });
    $('lacct').innerHTML = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w, n]) => `<div class="kvrow"><button class="lnk" data-w="${esc(w)}">${esc(w)}</button><span>${n}</span></div>`).join('') || '<p class="note2">none yet</p>';
    $('lacct').querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { logQuery = b.dataset.w.toLowerCase(); $('lq').value = b.dataset.w; logLastT = -1; renderLog(); }));
  }

  // ---------- asset: the entities using it, each drawn as its own path through behaviour space
  let entSort = 'flagged', entFilter = 'active', entQuery = '', entLast = '', entSel = null;
  const entShell = () => `<div class="cfggrid"><section class="card"><div class="sh">Entities <span id="entsub"></span></div>
    <div class="pad btnrow"><label class="lbl2">Show <select id="ef"><option value="active">Active now</option><option value="flagged">In detected groups</option><option value="named">Named accounts</option><option value="all">Everyone seen</option></select></label>
      <label class="lbl2">Sort <select id="es"><option value="flagged">Detected groups first</option><option value="move">Most movement</option><option value="name">Name</option></select></label><input id="eq" class="in" placeholder="find an account" aria-label="find an account"></div>
    <div class="estats" id="estats"></div><div class="atlas"><canvas id="atlas"></canvas></div>
    <p class="note2 pad">Each tile is one agent: its path through behaviour space so far (from its first step, centred), on one shared scale. Agents in a detected group are colored by group once detected; parallel paths are what coordination looks like.</p></section>
    <div class="side2"><section class="card"><div class="sh">Entity</div><div id="eprof" class="pad"><p class="note2">Click a tile.</p></div></section></div></div>`;
  function entWire() {
    $('ef').value = entFilter; $('es').value = entSort; $('eq').value = entQuery; entLast = '';
    $('ef').onchange = (e) => { entFilter = e.target.value; entLast = ''; renderEntities(); };
    $('es').onchange = (e) => { entSort = e.target.value; entLast = ''; renderEntities(); };
    $('eq').oninput = (e) => { entQuery = e.target.value.trim().toLowerCase(); entLast = ''; renderEntities(); };
    $('atlas').onclick = (ev) => { const L = $('atlas')._layout; if (!L) return; const r = $('atlas').getBoundingClientRect(); const c = Math.floor((ev.clientX - r.left) / L.cell), rr = Math.floor((ev.clientY - r.top) / L.cell); const i = L.ids[rr * L.cols + c]; if (i == null || c >= L.cols) return; entSel = i; entLast = ''; renderEntities(); };
  }
  function renderEntities() {
    const cv = $('atlas'); if (!cv || !st.sc.data) return;
    const d = st.sc.data, t = st.t, s = (() => { let k = 0; while (k < d.B.length - 2 && d.B[k + 1] <= t) k++; return k; })();
    const key = `${s}|${Math.floor(t)}|${entSort}|${entFilter}|${entQuery}|${entSel}|${cv.parentElement.clientWidth}`; if (key === entLast) return; entLast = key;
    const det = (i) => { const g = d.memberOf.get(i); return g && g.at <= t ? g : null; };
    const path = (i) => { const o = []; for (let k = 0; k <= s; k++) if (d.P[i][k]) o.push(d.P[i][k]); return o; };
    const moved = (p) => p.reduce((a, q, k) => a + (k ? Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0), 0);
    let ids = [...Array(d.N).keys()].filter((i) => {
      const p = d.P[i]; if (entFilter === 'active' && !p[s]) return false; if (entFilter !== 'active' && !p.slice(0, s + 1).some(Boolean)) return false;
      if (entFilter === 'flagged' && !det(i)) return false; if (entFilter === 'named' && d.nm(i).startsWith('#')) return false;
      return !entQuery || d.nm(i).toLowerCase().includes(entQuery);
    });
    const P = new Map(ids.map((i) => [i, path(i)]));
    if (entSort === 'flagged') ids.sort((a, b) => (det(b) ? 1 : 0) - (det(a) ? 1 : 0) || (det(a) && det(b) ? det(a).gi - det(b).gi : 0) || moved(P.get(b)) - moved(P.get(a)));
    if (entSort === 'move') ids.sort((a, b) => moved(P.get(b)) - moved(P.get(a)));
    if (entSort === 'name') ids.sort((a, b) => d.nm(a).localeCompare(d.nm(b)));
    const all = [...Array(d.N).keys()], act = all.filter((i) => d.P[i][s]).length, fl = all.filter((i) => det(i)).length, q = Object.keys(st.flags).filter((k) => /^q\d/.test(k) && st.flags[k]).length;
    $('estats').innerHTML = `<span><b>${act.toLocaleString()}</b> active now</span><span><b>${all.filter((i) => !d.nm(i).startsWith('#')).length}</b> named</span><span><b>${fl}</b> in detected groups</span><span><b>${q}</b> quarantined</span><span><b>${ids.length.toLocaleString()}</b> shown</span>`;
    $('entsub').textContent = `step ${s + 1} of ${d.B.length - 1} · ${st.sc.fmtT(t)}`;
    const W = cv.parentElement.clientWidth, cell = 46, cols = Math.max(1, Math.floor(W / cell)), show = ids.slice(0, 1500), rows = Math.ceil(show.length / cols), H = Math.max(cell, rows * cell);
    const dpr = window.devicePixelRatio || 1; cv.width = Math.round(cols * cell * dpr); cv.height = Math.round(H * dpr); cv.style.width = `${cols * cell}px`; cv.style.height = `${H}px`;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cols * cell, H);
    // one scale for every tile: a typical step's movement
    const steps = []; for (let i = 0; i < d.N; i += 7) { const p = d.P[i]; for (let k = 1; k < p.length; k++) if (p[k] && p[k - 1]) steps.push(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); }
    const sc0 = (cell * 0.16) / (quant(steps, 0.9) || 1), mute = col('--ink-mute'), ink = col('--ink-title');
    show.forEach((i, k) => {
      const x0 = (k % cols) * cell, y0 = Math.floor(k / cols) * cell, g = det(i), p = P.get(i), cc = g ? (st.flags[`g${g.gi}`] ? mute : col(g.c)) : mute;
      c.fillStyle = i === entSel ? col('--wash') : 'transparent'; c.fillRect(x0 + 1, y0 + 1, cell - 2, cell - 2);
      c.strokeStyle = col('--edge'); c.lineWidth = 1; c.strokeRect(x0 + 0.5, y0 + 0.5, cell - 1, cell - 1);
      if (p.length) {
        const ox = p[0][0], oy = p[0][1], cx = x0 + cell / 2, cy = y0 + cell / 2;
        c.beginPath(); p.forEach((q, j) => { const X = clamp(cx + (q[0] - ox) * sc0, x0 + 3, x0 + cell - 3), Y = clamp(cy - (q[1] - oy) * sc0, y0 + 3, y0 + cell - 3); if (j) c.lineTo(X, Y); else c.moveTo(X, Y); });
        c.strokeStyle = g ? cc : rgba(mute.startsWith('#') ? mute : '#5c6b8a', 0.7); c.lineWidth = g ? 1.6 : 1.1; c.stroke();
        const L = p[p.length - 1]; c.beginPath(); c.arc(clamp(cx + (L[0] - ox) * sc0, x0 + 3, x0 + cell - 3), clamp(cy - (L[1] - oy) * sc0, y0 + 3, y0 + cell - 3), 2.2, 0, 2 * Math.PI); c.fillStyle = g ? cc : mute; c.fill();
      }
      if (st.flags[`q${i}`]) { c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0 + 4, y0 + 4); c.lineTo(x0 + 12, y0 + 12); c.moveTo(x0 + 12, y0 + 4); c.lineTo(x0 + 4, y0 + 12); c.stroke(); }
      if (i === entSel) { c.strokeStyle = col('--focus'); c.lineWidth = 2; c.strokeRect(x0 + 1.5, y0 + 1.5, cell - 3, cell - 3); }
    });
    cv._layout = { cell, cols, ids: show };
    if (entSel != null) {
      const g = det(entSel);
      $('eprof').innerHTML = st.sc.inspect(entSel, t) + `<div class="btnrow">${st.flags[`q${entSel}`] ? '<small>quarantined</small>' : `<button id="eq1">Quarantine</button>`}${g ? `<button id="eg1">Show its group</button>` : ''}<button id="em1">On the map</button></div>`;
      const qb = $('eq1'); if (qb) qb.onclick = () => { const a = { label: `quarantine ${d.nm(entSel)}`, cell: 'DIu', run() { st.flags[`q${entSel}`] = true; } }; approve(a); entLast = ''; renderEntities(); };
      const gb = $('eg1'); if (gb) gb.onclick = () => { entFilter = 'flagged'; entQuery = ''; $('ef').value = 'flagged'; $('eq').value = ''; entLast = ''; renderEntities(); };
      $('em1').onclick = () => { st.sel = entSel; st.alert = null; location.hash = href(VIEW.item); };
    }
  }

  // ---------- routing: #/, #/swarms, #/assets, #/swarms/<id>[/<tab>], #/assets/<id>[/<tab>]
  buildNav();
  const LEGACY = { awa: 'knowledge', mrs: 'research', effv: 'coding', pbi: 'fomc', decs: 'moltbook' };
  async function route() {
    const h = location.hash.replace(/^#\/?/, ''), seg = h.split('?')[0].split('/').filter(Boolean);
    if (seg.length === 1 && LEGACY[seg[0].split(':')[0]]) { const it = REG.find((r) => r.id === LEGACY[seg[0].split(':')[0]]); location.replace(href(it)); return; }
    if (!seg.length) return viewOverview(null);
    if ((seg[0] === 'swarms' || seg[0] === 'assets') && !seg[1]) return viewOverview(seg[0].slice(0, -1));
    const item = REG.find((r) => r.id === seg[1] && `${r.type}s` === seg[0]);
    if (!item) { location.replace('#/'); return; }
    const tab = TABS[item.type].some(([k]) => k === seg[2]) ? seg[2] : 'monitor';
    return viewDetail(item, tab);
  }
  window.addEventListener('hashchange', () => { route().catch(showErr); });
  const showErr = (e) => showPage(`<p class="empty">Could not load (${esc(e && e.message ? e.message : 'network error')}).</p>`);
  route().catch(showErr);
})();
