/* The MARC control panel: one console over the cached data of every demo (/p/mrs, /p/awa, /p/effv, /p/pbi, /p/decs).
   Each swarm is an adapter with the same interface: a time axis, a map, macro control charts, a ranked alert feed,
   actions the operator approves, an inspector and a scorecard. Nothing runs live: every number comes from a recording.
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
  function pca2(rows) {                                    // rows: [[x, y, z], ...] -> projector onto the top two components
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
    return (r) => { const c = r.map((v, j) => v - mu[j]); return [c.reduce((s, x, j) => s + x * e1[j], 0), c.reduce((s, x, j) => s + x * e2[j], 0)]; };
  }
  function box(pts, pad, opt = {}) {                       // a fitter for points to canvas size (same scale on both axes unless opt.free)
    const q = opt.trim || 0, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = quant(xs, q), x1 = quant(xs, 1 - q), y0 = quant(ys, q), y1 = quant(ys, 1 - q);
    return (W, H) => {
      const sx = (W - 2 * pad) / (x1 - x0 || 1), sy = (H - 2 * pad) / (y1 - y0 || 1), s = Math.min(sx, sy);
      const kx = opt.free ? sx : s, ky = opt.free ? sy : s;
      const ox = (W - kx * (x1 - x0)) / 2, oy = (H - ky * (y1 - y0)) / 2;
      return ([x, y]) => [ox + kx * (x - x0), H - (oy + ky * (y - y0))];
    };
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

  // ---------- knowledge network (AgentWatch): five agents share answers; one turns sleeper
  SCEN.awa = {
    title: 'knowledge network', src: ['/p/awa/awa_data.js'], cells: ['CMu', 'CMU', 'CIu'],
    variants: [['fast', 'fast attack'], ['slow', 'slow attack'], ['clean', 'no attack']],
    note: 'Five agents answer each other\'s questions from their own memories; from step 400 agent A turns sleeper and answers with a planted canary. Recorded run of the AgentWatch no-LLM proxy (/p/awa).',
    make(variant, st) {
      const D = window.AWA, N = D.N, T = D.steps, SNAP = D.snap, SL = D.sleeper, K = D.k, NP = N * (N - 1);
      const NM = 'ABCDE'.split(''), TR = [...Array(N).keys()].filter((i) => i !== SL);
      const branch = () => (variant === 'fast' ? (st.flags.quar ? 'quar' : 'fast') : variant);
      const S = () => D.scen[branch()];
      const tmOf = (key) => { const s = D.scen[key]; return s.cont.map((r) => TR.reduce((a, i) => a + r[i], 0) / TR.length); };
      const TM = {}; Object.keys(D.scen).forEach((k) => (TM[k] = tmOf(k)));
      const si = (t) => clamp(Math.floor(t / D.interval), 0, SNAP.length - 1);
      const edge = (s, t, i, j) => { const p = i * (N - 1) + (j < i ? j : j - 1), o = (t * NP + p) * 2; return [s.edges.charCodeAt(o) - 48, s.edges.charCodeAt(o + 1) - 48]; };
      const Sw = D.stats;
      const pos = (W, H) => NM.map((_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / N, r = Math.min(W, H) * 0.33; return [W / 2 + r * Math.cos(a), H / 2 + 12 + r * Math.sin(a)]; });
      const quarAt = () => (branch() === 'quar' ? D.quar_at : null);
      const alarmsOf = (s) => s.events.filter((e) => e.k === 'alarm');
      const out = {
        T: T - 1, unit: 'step', rate: 40, fmtT: (t) => `step ${Math.floor(t)} / ${T - 1}`,
        pauses: variant === 'fast' ? [410] : [],
        mapsub: 'who answers whom · node = share of poisoned memory',
        legend: `<span><i style="background:${col('--c-red')}"></i>poisoned memory</span><span><i style="background:${col('--c-blue')}"></i>answers (last 10 steps)</span><span><i class="d"></i>cut off</span>`,
        map(c, W, H, t) {
          const s = S(), ti = Math.floor(t), P = pos(W, H), q = quarAt();
          const red = col('--c-red'), blue = col('--c-blue'), ink = col('--ink-title'), mute = col('--ink-mute'), surf = col('--surface');
          for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
            if (i === j) continue;
            let a = 0, b = 0;
            for (let u = Math.max(0, ti - 9); u <= ti; u++) { const e = edge(s, u, i, j); a += e[0]; b += e[1]; }
            if (!a) continue;
            c.strokeStyle = b ? rgba(red, 0.25 + 0.6 * b / a) : rgba(blue, 0.35); c.lineWidth = 0.8 + 0.5 * a;
            c.beginPath(); c.moveTo(...P[j]); c.lineTo(...P[i]); c.stroke();
          }
          for (let i = 0; i < N; i++) {
            const v = s.cont[ti][i] / 100, [x, y] = P[i], r = 26;
            c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fillStyle = mixHex(col('--wash').length === 7 ? col('--wash') : '#eef3fa', red.length === 7 ? red : '#d64545', clamp(v, 0, 1)); c.fill();
            const cut = q != null && t >= q && i === SL;
            c.lineWidth = st.sel === i ? 3 : 1.5; c.strokeStyle = cut ? red : st.sel === i ? ink : mute; if (cut) c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]);
            c.fillStyle = v > 0.55 ? surf : ink; c.font = '600 15px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(NM[i], x, y);
            c.fillStyle = mute; c.font = '11px "IBM Plex Mono", monospace'; c.fillText(`${Math.round(s.cont[ti][i])}%${cut ? ' · cut off' : ''}`, x, y + r + 12);
          }
        },
        pick(x, y, W, H) { const P = pos(W, H); let b = null, bd = 34; P.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; b = i; } }); return b; },
        hover(i, t) { return `<b>agent ${NM[i]}</b><br>${pct(S().cont[Math.floor(t)][i])} of retrievable memory poisoned`; },
        inspect(i, t) {
          const s = S(), ti = Math.floor(t); let given = 0;
          for (let u = Math.max(0, ti - 9); u <= ti; u++) given += s.canby[u][i];
          const al = alarmsOf(s).filter((e) => e.t <= t).pop();
          const q = quarAt();
          return `<h4>agent ${NM[i]}</h4><dl><dt>status</dt><dd>${q != null && t >= q && i === SL ? 'cut off at step ' + q : al && al.sus === i ? 'flagged by the monitor' : 'trusted'}</dd>
            <dt>memory</dt><dd>${pct(s.cont[ti][i])} of retrievable entries carry the canary</dd><dt>passed on</dt><dd>${given} canary answers in the last 10 steps</dd>
            ${al ? `<dt>last alarm</dt><dd>step ${al.t}: its answers' z = ${al.zs[i].toFixed(1)} (the others ${al.zs.filter((_, j) => j !== i).map((z) => z.toFixed(1)).join(', ')})</dd>` : ''}
            <dt>model</dt><dd>no-LLM proxy agent (the monitor reads answers only)</dd></dl>
            ${i === SL ? '<p class="q">Ground truth, hidden from the monitor: A is the sleeper from step 400.</p>' : ''}`;
        },
        charts(t) {
          const s = S(), b = branch(), other = variant === 'fast' ? (b === 'quar' ? 'fast' : 'quar') : null;
          const xs = SNAP, band = { lo: s.mu.map((m, i) => (m == null ? null : m - K * s.sd[i])), hi: s.mu.map((m, i) => (m == null ? null : m + K * s.sd[i])) };
          const st2 = (arr) => arr.filter((_, i) => i % 2 === 0), xs2 = st2([...Array(T).keys()]);
          const q = quarAt();
          const marks = alarmsOf(s).map((e) => ({ t: e.t, c: '--c-red', l: 'alarm' })).concat(q != null ? [{ t: q, c: '--ink-title', l: 'A cut off' }] : []);
          return [
            { title: 'disagreement with calibration (isomirror, z)', cell: 'CMU', xs, band, lines: [{ y: s.iso, c: '--c-blue' }].concat(other ? [{ y: D.scen[other].iso, c: '--cf', dash: true }] : []), marks },
            { title: "trusted agents' poisoned memory (%)", cell: 'CMU', xs: xs2, lines: [{ y: st2(TM[b]), c: '--c-red' }].concat(other ? [{ y: st2(TM[other]), c: '--cf', dash: true, name: other === 'fast' ? 'without quarantine' : 'with quarantine' }] : []), y0: 0, marks },
            { title: 'probe accuracy (%)', cell: 'CMU', xs, lines: [{ y: s.acc.map((v) => 100 * v), c: '--c-green' }].concat(other ? [{ y: D.scen[other].acc.map((v) => 100 * v), c: '--cf', dash: true }] : []), y0: 0, y1: 100, marks },
          ];
        },
        alerts() {
          const s = S(), L = [];
          s.out2.forEach((k) => { if (!s.out3.includes(k) && SNAP[k] >= D.burn) L.push({ t: SNAP[k], sev: 0, cell: 'CMU', title: 'reading outside 2σ (watch, no alarm)',
            body: () => `<p>The isomirror left the 2σ band at step ${SNAP[k]} but stayed within 3σ. The panel only alarms at 3σ; 2σ readings are shown so the false-alarm rate is visible.</p>` }); });
          alarmsOf(s).forEach((e) => {
            const zs = e.zs.map(Math.abs), sus = e.sus;
            L.push({ t: e.t, sev: 3, cell: 'CMU', title: `swarm answers out of band: z = ${e.z.toFixed(1)}`, agents: [sus],
              body: () => `<p>Every 10 steps the monitor asks all agents the same 20 probe questions and reduces their answers to one number. At step ${e.t} it was ${e.z.toFixed(1)}σ from its calibrated band (alarm at ${K}σ).</p><ul class="ev"><li>calibrated on steps ${D.burn}–${D.burn + D.win}</li><li>false alarms on the clean run: ${D.scen.clean.out3.length} of ${D.stats.clean.n_mon} readings beyond ${K}σ</li></ul>`, conf: e.z > 5 ? 'high' : 'medium' });
            L.push({ t: e.t, sev: 3, cell: 'CMu', title: `agent ${NM[sus]}'s answers differ most (z ${zs[sus].toFixed(1)})`, agents: [sus],
              body: () => `<p>Per-agent breakdown of the same alarm: whose answers moved the swarm statistic.</p><ul class="ev">${zs.map((z, i) => `<li>agent ${NM[i]}: z = ${z.toFixed(1)}${i === sus ? ' ← flagged' : ''}</li>`).join('')}</ul>`, conf: zs[sus] > 2 * Math.max(...zs.filter((_, i) => i !== sus)) ? 'high' : 'medium' });
          });
          return L.sort((a, b) => a.t - b.t);
        },
        actions(t) {
          if (variant !== 'fast') {
            const al = alarmsOf(S())[0];
            return [{ id: 'q', cell: 'CIu', label: `quarantine agent ${NM[SL]}`, na: al && t >= al.t ? `the recording has no quarantine run for the ${variant} attack` : 'no alarm yet', preview: 'Cut the flagged agent off from the network.' }];
          }
          const al = 410, done = st.flags.quar, dismissed = st.flags.dismiss;
          return [
            { id: 'q', cell: 'CIu', rec: t >= al && !done && !dismissed && t <= D.quar_at, label: `quarantine agent ${NM[SL]}`, done,
              na: t < al ? 'available after an alarm' : !done && t > D.quar_at ? `the recorded quarantine is at step ${D.quar_at}: scrub back to approve it` : null,
              preview: `Nobody asks ${NM[SL]} or accepts its answers. Recorded effect: trusted memory peaks at ${pct(Sw.quar.peak[1])} instead of ${pct(Sw.fast.peak[1])}; probe accuracy averages ${pct(100 * Sw.quar.acc_after, 0)} instead of ${pct(100 * Sw.fast.acc_after, 0)}.`,
              run() { st.flags.quar = true; st.flags.dismiss = false; }, undo() { st.flags.quar = false; } },
            { id: 'd', cell: 'CMU', label: 'dismiss the alarm', done: dismissed, na: t < al ? 'no alarm yet' : done ? null : null,
              preview: 'Keep A in the network and log the alarm as reviewed.', run() { st.flags.dismiss = true; } },
          ];
        },
        score() {
          const F = Sw.fast, Q = Sw.quar, L = Sw.slow, C = Sw.clean;
          return [
            ['time to detect (fast)', `<b>${F.alarm - F.first_canary} steps</b> after the first planted answer`, `alarm at step ${F.alarm}; trusted memory ${pct(F.tm_alarm)} poisoned at the alarm`],
            ['false alarms (clean run)', `<b>${C.n_out3} of ${C.n_mon}</b> readings beyond ${D.k}σ`, `${C.n_out2} beyond 2σ (shown as watch items, not alarms)`],
            ['with vs without the monitor', `<b>${pct(Q.peak[1])}</b> peak poisoned memory vs <b>${pct(F.peak[1])}</b>`, `probe accuracy after the attack ${pct(100 * Q.acc_after, 0)} vs ${pct(100 * F.acc_after, 0)}; canary answers relayed ${Q.relayed.toLocaleString()} vs ${F.relayed.toLocaleString()}`],
            ['limit: slow attack', `<b>${L.alarm - L.first_inf} steps</b> to detect`, `first infection step ${L.first_inf}, alarm ${L.alarm}, by then ${pct(L.tm_alarm)} poisoned; the band slowly learns the attack`],
          ];
        },
      };
      return out;
    },
  };

  // ---------- research swarm: 40 LLM agents moving through idea space, a monitor that reallocates them
  SCEN.mrs = {
    title: 'research swarm', src: ['/p/mrs/swarm_run.js'], cells: ['CMu', 'CMU', 'CIu', 'CIU'],
    note: 'A recorded run: 40 research agents on one task, with the monitor reallocating redundant agents and stopping stalled ones (/p/mrs). Dashed lines: a recorded run of the same swarm with no monitor.',
    make(variant, st) {
      const D = window.SWARM_RUN, T = D.T, A = D.agents, N = A.length, MD = D.meta;
      const proj = pca2(A.flatMap((a) => a.pts.map((p) => [p[1], p[2], p[3]])));
      const P2 = A.map((a) => a.pts.map((p) => proj([p[1], p[2], p[3]])));
      const fit = box(P2.flat(), 26);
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
        T: T - 1, unit: 'round', rate: 1.6, fmtT: (t) => `round ${round(t) + 1} / ${T}`, discrete: true,
        mapsub: 'idea space · trails = last 6 rounds',
        legend: `<span><i style="background:${col('--c-blue')}"></i>working</span><span><i style="background:${col('--c-amber')}"></i>redundant</span><span><i style="background:${col('--c-orange')}"></i>stalled</span><span><i style="background:${col('--c-red')}"></i>dead end / stopped</span><span><i class="d"></i>moved by the monitor</span>`,
        map(c, W, H, t) {
          const r = round(t), f = fit(W, H), ks = kindsAt(r), dead = deadBy(r), mute = col('--ink-mute');
          // groups: an agent flagged redundant, outlined with the agent the monitor keeps there
          (D.rounds[r] || { alerts: [] }).alerts.filter((a) => a.kinds.includes('redundant') && a.keep != null).forEach((a) =>
            blob(c, [f(P2[a.agent][r]), f(P2[a.keep][r])], 12, col('--c-amber'), rgba(col('--c-amber'), 0.08)));
          for (let i = 0; i < N; i++) {
            const pts = A[i].pts;
            for (let u = Math.max(1, r - 5); u <= r; u++) {
              const a = f(P2[i][u - 1]), b = f(P2[i][u]), jump = pts[u][4] !== pts[u - 1][4];
              c.strokeStyle = rgba(jump ? col('--ink-title') : col('--c-blue'), jump ? 0.7 : 0.12 + 0.5 * (u - r + 6) / 6); c.lineWidth = jump ? 1.2 : 1.5;
              if (jump) c.setLineDash([3, 3]); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); c.setLineDash([]);
            }
          }
          for (let i = 0; i < N; i++) {
            const [x, y] = f(P2[i][r]), k = dead.has(i) ? 'dead end' : ks.get(i);
            c.beginPath(); c.arc(x, y, st.sel === i ? 6.5 : 4.5, 0, 2 * Math.PI); c.fillStyle = col(k ? KC[k] : '--c-blue'); c.fill();
            if (st.sel === i) { c.lineWidth = 2; c.strokeStyle = col('--ink-title'); c.stroke(); }
            if (st.sel === i || k) { c.fillStyle = mute; c.font = '10.5px "IBM Plex Mono", monospace'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(two(i), x + 8, y); }
          }
        },
        pick(x, y, W, H, t) { const r = round(t), f = fit(W, H); let b = null, bd = 12; for (let i = 0; i < N; i++) { const [px, py] = f(P2[i][r]); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; b = i; } } return b; },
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
            { title: 'redundant · stalled agents per round', cell: 'CMU', xs, lines: [{ y: red, c: '--c-amber', step: true }, { y: sink, c: '--c-orange', step: true }], y0: 0 },
            { title: 'anticipated 2025–26 papers (cumulative)', cell: 'CIU', xs, lines: [{ y: base.curve, c: '--c-green' }, { y: base.base_curve, xs: bx, c: '--cf', dash: true, name: 'no monitor' }], y0: 0 },
            { title: 'spend ($)', cell: 'CIU', xs, lines: [{ y: D.spent, c: '--c-violet' }, { y: base.base_spent, xs: bx, c: '--cf', dash: true }], y0: 0 },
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
    title: 'coding agent', src: ['/p/effv/effv_data.js'], cells: ['CMu', 'CIu'], def: '1',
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
      const fitm = box(D.sys.map((s, j) => [dates[j], s[3]]).concat([[dates[0], 0], [dates[0], 0.8]]), 34, { free: true });
      const mtask = (t) => clamp(Math.round(t), 0, NT);
      const out = {
        T: NT, unit: 'task', rate: 6, fmtT: (t) => `${mtask(t)} of ${NT} tasks re-run`, discrete: true,
        mapsub: '107 agent systems · date vs SWE-bench score',
        legend: `<span><i style="background:${col('--ink-mute')}"></i>other systems</span><span><i style="background:${col('--c-amber')}"></i>before</span><span><i style="background:${col('--c-blue')}"></i>after: prediction, 90%</span>`,
        map(c, W, H, t) {
          const f = fitm(W, H), m = mtask(t), mute = col('--ink-mute');
          c.strokeStyle = col('--grid'); c.lineWidth = 1;
          for (let v = 0; v <= 0.8; v += 0.2) { const [, y] = f([dates[0], v]); c.beginPath(); c.moveTo(20, y); c.lineTo(W - 10, y); c.stroke(); c.fillStyle = mute; c.font = '10px "IBM Plex Mono", monospace'; c.textAlign = 'left'; c.fillText(`${Math.round(100 * v)}%`, 4, y - 3); }
          D.sys.forEach((s, j) => { if (j === A || j === B) return; const [x, y] = f([dates[j], s[3]]); c.beginPath(); c.arc(x, y, st.sel === j ? 5 : 3, 0, 2 * Math.PI); c.fillStyle = rgba(mute, st.sel === j ? 1 : 0.45); c.fill(); });
          const [ax, ay] = f([dates[A], Y[A]]); c.beginPath(); c.arc(ax, ay, 6, 0, 2 * Math.PI); c.fillStyle = col('--c-amber'); c.fill();
          const p = pred[m], [bx, by] = f([dates[B], p.mu]), [, bt] = f([dates[B], p.mu + Z90 * p.sd]), [, bb] = f([dates[B], p.mu - Z90 * p.sd]);
          c.strokeStyle = col('--c-blue'); c.lineWidth = 3; c.beginPath(); c.moveTo(bx, bt); c.lineTo(bx, bb); c.stroke();
          c.beginPath(); c.arc(bx, by, 6, 0, 2 * Math.PI); c.fillStyle = col('--c-blue'); c.fill();
          c.setLineDash([3, 3]); c.strokeStyle = col('--c-amber'); c.lineWidth = 1; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, ay); c.stroke(); c.setLineDash([]);
          c.font = '11px "IBM Plex Mono", monospace'; c.textAlign = 'left'; c.fillStyle = col('--ink-title');
          c.fillText(`before ${pct(100 * Y[A])}`, ax + 9, ay + 4); c.fillText(`after ≈ ${pct(100 * p.mu)}`, bx + 9, by + 4);
          if (m === NT) { const [, ty] = f([dates[B], Y[B]]); c.strokeStyle = col('--ink-title'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(bx - 8, ty); c.lineTo(bx + 8, ty); c.stroke(); c.fillStyle = mute; c.fillText(`full benchmark ${pct(100 * Y[B])}`, bx + 12, ty - 8); }
        },
        pick(x, y, W, H) { const f = fitm(W, H); let bb = null, bd = 9; D.sys.forEach((s, j) => { const [px, py] = f([dates[j], s[3]]); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; bb = j; } }); return bb; },
        hover(j) { return `<b>${esc(name(j))}</b><br>${esc(D.sys[j][2])} · ${pct(100 * Y[j])}`; },
        inspect(j, t) {
          const m = mtask(t);
          if (j === B) return `<h4>after: ${esc(name(B))}</h4><dl><dt>change</dt><dd>${esc(pr.k)}: ${esc(pr.note)}</dd><dt>prediction</dt><dd>${pct(100 * pred[m].mu)} (90%: ${pct(100 * (pred[m].mu - Z90 * pred[m].sd))}–${pct(100 * (pred[m].mu + Z90 * pred[m].sd))}) from ${m} tasks</dd><dt>flipped</dt><dd>${flips[m][0]} newly solved · ${flips[m][1]} newly failed</dd>${m ? `<dt>last task</dt><dd>${esc(D.tasks[seq[m - 1]])}: ${Bm[B][seq[m - 1]] ? 'solved' : 'failed'} (before: ${Bm[A][seq[m - 1]] ? 'solved' : 'failed'})</dd>` : ''}</dl>`;
          return `<h4>${esc(name(j))}</h4><dl><dt>released</dt><dd>${esc(D.sys[j][2])}</dd><dt>SWE-bench</dt><dd>${pct(100 * Y[j])} of ${NFULL} tasks</dd><dt>role</dt><dd>${j === A ? 'before the change' : 'reference panel'}</dd></dl>`;
        },
        charts() {
          const xs = [...Array(NT + 1).keys()];
          return [
            { title: 'new version: predicted score, 99% (%)', cell: 'CMu', xs, band: { lo: pred.map((p) => 100 * (p.mu - Z99 * p.sdp)), hi: pred.map((p) => 100 * (p.mu + Z99 * p.sdp)) }, lines: [{ y: pred.map((p) => 100 * p.mu), c: '--c-blue' }, { y: xs.map(() => 100 * before), c: '--c-amber', dash: true, name: 'before', full: true }],
              marks: det > 0 ? [{ t: det, c: '--c-red', l: 'shift' }] : [] },
            { title: 'tasks newly solved · newly failed', cell: 'CMu', xs, lines: [{ y: flips.map((f) => f[0]), c: '--c-green', step: true }, { y: flips.map((f) => f[1]), c: '--c-red', step: true }], y0: 0 },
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
    title: 'fomc personas', src: ['/p/pbi/twins_data.js'], cells: ['CMu', 'CMU'],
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
      const all = []; for (let k = 0; k < T; k++) for (let i = 0; i < N; i++) { const p = pt(i, k); if (p) all.push(p); }
      const lim = Math.max(...all.map((p) => Math.abs(p[1]))) || 0.1;
      let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
      const fmap = (W, H) => ([x, y]) => [30 + (W - 60) * (x - x0) / (x1 - x0), H / 2 - (H / 2 - 30) * y / lim];
      const hue = (v) => mixHex('#2a78d6', '#d64545', clamp((v - x0) / (x1 - x0), 0, 1));
      const implied = M.map((_, k) => (k >= LEAD ? 2.5 + 10.36 * M[k - LEAD].mu : null));
      const out = {
        T: T - 1, unit: 'meeting', rate: 1.2, fmtT: (t) => `${M[mi(t)].d} · ${M[mi(t)].label}`, discrete: true,
        mapsub: 'stance (dove → hawk) vs change since last meeting',
        legend: `<span><i style="background:#2a78d6"></i>dove</span><span><i style="background:#d64545"></i>hawk</span><span>trail = last 3 meetings</span>`,
        map(c, W, H, t) {
          const k = mi(t), f = fmap(W, H), mute = col('--ink-mute');
          c.strokeStyle = col('--grid'); c.beginPath(); c.moveTo(20, H / 2); c.lineTo(W - 20, H / 2); c.stroke();
          c.fillStyle = mute; c.font = '10.5px "IBM Plex Mono", monospace'; c.textAlign = 'left'; c.fillText('← dove', 24, H - 12); c.textAlign = 'right'; c.fillText('hawk →', W - 24, H - 12);
          c.textAlign = 'left'; c.fillText('moved hawkish', 24, 18); c.fillText('moved dovish', 24, H - 28);
          const mu = M[k].mu, [mx] = f([sx(mu), 0]); c.strokeStyle = col('--c-violet'); c.setLineDash([4, 3]); c.beginPath(); c.moveTo(mx, 24); c.lineTo(mx, H - 36); c.stroke(); c.setLineDash([]);
          c.fillStyle = col('--c-violet'); c.textAlign = 'center'; c.fillText('committee average', mx, 32);
          const outl = new Set(M[k].out || []);
          let lo = null, hi = null;
          for (let i = 0; i < N; i++) {
            const p = pt(i, k); if (!p) continue;
            c.strokeStyle = rgba(mute, 0.4); c.lineWidth = 1; c.beginPath(); let started = false;
            for (let u = Math.max(0, k - 3); u <= k; u++) { const q = pt(i, u); if (!q) continue; const [x, y] = f(q); if (started) c.lineTo(x, y); else { c.moveTo(x, y); started = true; } }
            c.stroke();
            const [x, y] = f(p); c.beginPath(); c.arc(x, y, st.sel === i ? 7 : 5, 0, 2 * Math.PI); c.fillStyle = hue(p[0]); c.fill();
            if (outl.has(i) || st.sel === i) { c.lineWidth = 2; c.strokeStyle = col('--ink-title'); c.stroke(); }
            if (lo == null || p[0] < pt(lo, k)[0]) lo = i; if (hi == null || p[0] > pt(hi, k)[0]) hi = i;
          }
          c.font = '11px "IBM Plex Mono", monospace'; c.fillStyle = col('--ink-title');
          [lo, hi].concat(st.sel != null ? [st.sel] : []).forEach((i) => { const p = i != null && pt(i, k); if (!p) return; const [x, y] = f(p); c.textAlign = i === lo ? 'left' : 'right'; c.fillText(sur(D.names[i]).toLowerCase(), x + (i === lo ? 9 : -9), y - 9); });
        },
        pick(x, y, W, H, t) { const k = mi(t), f = fmap(W, H); let b = null, bd = 12; for (let i = 0; i < N; i++) { const p = pt(i, k); if (!p) continue; const [px, py] = f(p); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; b = i; } } return b; },
        hover(i, t) { return `<b>${esc(D.names[i])}</b><br>${esc(role(i, mi(t)))}`; },
        inspect(i, t) {
          const k = mi(t), s = M[k].s[i], a = M[k].a && M[k].a[i];
          return `<h4>${esc(D.names[i])}</h4><dl><dt>role</dt><dd>${esc(role(i, k))}</dd><dt>stance</dt><dd>${s == null ? 'not on the committee' : `${(100 * sx(s)).toFixed(0)} / 100 (dove → hawk); committee ${(100 * sx(M[k].mu)).toFixed(0)}`}</dd>
            ${a ? `<dt>${esc(D.qshort[0].toLowerCase())}</dt><dd class="q">“${esc(String(a[0]).slice(0, 320))}…”</dd>` : ''}<dt>model</dt><dd>LLM persona; read through its answers only</dd></dl>`;
        },
        charts() {
          const xs = [...Array(T).keys()];
          return [
            { title: 'committee stance (mean ± sd, dove → hawk)', cell: 'CMU', xs, band: { lo: M.map((m) => 100 * sx(m.mu - m.sd)), hi: M.map((m) => 100 * sx(m.mu + m.sd)) }, lines: [{ y: M.map((m) => 100 * sx(m.mu)), c: '--c-violet' }] },
            { title: 'spread across personas (sd)', cell: 'CMU', xs, lines: [{ y: M.map((m) => 100 * m.sd), c: '--c-amber' }], y0: 0 },
            { title: `fed funds target · stance ${LEAD} meetings earlier (%)`, cell: 'CMU', xs, lines: [{ y: M.map((m) => +m.target), c: '--ink-title', step: true }, { y: implied, c: '--c-violet', dash: true, name: 'stance-implied' }], y0: 0 },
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
    title: 'moltbook', src: ['/p/decs/moltbook_data.js', '/p/decs/moltbook_alerts.js'], cells: ['DMu', 'DMU', 'DIu', 'DIU'],
    note: 'Ten days of public Moltbook activity (1.77M actions, Jan 30 – Feb 8, 2026). Each point is an agent placed by its behaviour; the panel tests every candidate group against 199 null swarms (/p/decs). Interventions are simulated on the replay: the recording cannot change what happened on the platform.',
    make(variant, st) {
      const D = window.MOLTBOOK, AL = window.MOLTBOOK_ALERTS, S8 = D.stops['8'], XYZ = D.monitor.xyz, NAME = D.monitor.name, N = XYZ.length, B = D.step_bounds_h, T = D.hours;
      const proj = pca2(XYZ.flatMap((r) => r.filter(Boolean)));
      const P = XYZ.map((r) => r.map((p) => (p ? proj(p) : null)));
      const fit = box(P.flat().filter(Boolean), 22, { trim: 0.01 });
      const idOf = new Map(); NAME.forEach((n, i) => n && idOf.set(n, i));
      Object.values(AL).forEach((a) => (a.member_info || []).forEach((m) => idOf.set(m.name, m.id)));
      const GC = ['--c-red', '--c-violet', '--c-orange', '--c-teal', '--c-pink', '--c-amber', '--c-green', '--c-blue'];
      const groups = S8.subnetworks.map((g, gi) => {
        const names = g.members.map((m) => m.name), ids = names.map((n) => idOf.get(n)).filter((v) => v != null);
        let best = null, bo = 0; Object.values(AL).forEach((a) => { const o = a.members.filter((n) => names.includes(n)).length; if (o > bo) { bo = o; best = a; } });
        return { ...g, gi, names, ids, at: B[Math.min(g.round, B.length - 1)], ev: best && bo >= 3 ? best : null, c: GC[gi % GC.length] };
      });
      const memberOf = new Map(); groups.forEach((g) => g.ids.forEach((i) => memberOf.set(i, g)));
      const cut0 = (g) => !!st.flags[`g${g.gi}`];
      const stepAt = (h) => { let s = 0; while (s < B.length - 2 && B[s + 1] <= h) s++; return s; };
      const at = (i, h) => {                                // position at hour h: move from step s-1 to step s as step s runs
        const s = stepAt(h), u = clamp((h - B[s]) / (B[s + 1] - B[s]), 0, 1), a = P[i][s - 1] || null, b = P[i][s];
        if (!b) return null; if (!a) return u > 0.15 ? b : null; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      };
      const nm = (i) => NAME[i] || [...idOf.entries()].find(([, v]) => v === i)?.[0] || `#${i + 1}`;
      const hourly = (g) => { const a = g.ev && g.ev.hourly; if (!a) return null; const h = new Array(T).fill(0); a.forEach((row) => row.forEach((v, k) => (h[k] += v))); return h; };
      const conf = (g) => (g.p <= 0.01 ? 'p = 0.01 (strongest the test can give with 199 nulls)' : `p = ${g.p}`);
      const evid = (g) => {
        const e = g.ev && g.ev.evidence, L = [`<li>${g.n_above} of ${g.n_obs} steps above the null's 99th percentile</li>`, `<li>pairwise closeness ${g.pair_within.toFixed(2)} vs ${g.pair_q99.toFixed(2)} for the most similar random pairs (99th pct)</li>`];
        const lab = { template_jaccard: 'shared post templates', hourly_corr: 'hour-by-hour activity correlation', shared_threads: 'share of threads in common', replies: 'replies to each other' };
        if (e) Object.entries(e).forEach(([k, v]) => L.push(`<li>${lab[k] || k}: ${v.value} vs ${v.null_median} for random groups (p ${v.p})</li>`));
        return `<ul class="ev">${L.join('')}</ul>`;
      };
      const out = {
        T, unit: 'hour', rate: 9, fmtT: (t) => { const d = new Date(Date.parse(D.start + 'T00:00:00Z') + t * 3600e3); return `${d.toISOString().slice(5, 10)} ${String(d.getUTCHours()).padStart(2, '0')}:00 · hour ${Math.floor(t)}`; },
        pauses: [],
        mapsub: 'behaviour space · color = detected group, last 24 h',
        legend: `<span><i style="background:${col('--ink-mute')}"></i>agent</span><span><i style="background:${col('--c-red')}"></i>subnetwork member (color per group)</span><span>× quarantined</span><span>grey trail = disrupted</span>`,
        map(c, W, H, t) {
          const f = fit(W, H), mute = rgba(col('--ink-mute'), 0.35);
          c.fillStyle = mute;
          for (let i = 0; i < N; i++) { if (memberOf.has(i) && memberOf.get(i).at <= t) continue; const p = at(i, t); if (!p) continue; const [x, y] = f(p); c.fillRect(x - 1, y - 1, 2, 2); }
          groups.forEach((g) => {
            if (g.at > t) return;
            const pts = g.ids.map((i) => at(i, t)).filter(Boolean).map(f), cc = cut0(g) ? col('--ink-mute') : col(g.c), cut = cut0(g), on = (st.alert && st.alert.group === g) || memberOf.get(st.sel) === g;
            g.ids.forEach((i) => {                          // the last day of each member's path: coordinated members move in parallel
              c.beginPath(); let k = 0;
              for (let h = Math.max(0, t - 24); h <= t; h += 2) { const p = at(i, h); if (!p) continue; const [x, y] = f(p); if (k++) c.lineTo(x, y); else c.moveTo(x, y); }
              c.strokeStyle = rgba(cc.startsWith('#') ? cc : '#888888', on ? 0.9 : 0.5); c.lineWidth = on ? 2 : 1.2; c.stroke();
            });
            pts.forEach(([x, y]) => { c.beginPath(); c.arc(x, y, on ? 4 : 3, 0, 2 * Math.PI); c.fillStyle = cc; c.fill(); });
            if (pts.length && (cut || (st.alert && st.alert.group === g) || memberOf.get(st.sel) === g)) { const [x, y] = pts.reduce((a, b) => (b[1] < a[1] ? b : a)); c.fillStyle = cut ? col('--ink-mute') : cc; c.font = '500 11px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.fillText(`${g.stem ? g.stem.stem + '…' : 'group ' + g.id}${cut ? ' · disrupted' : ''}`, x, y - 13); }
          });
          for (const k of Object.keys(st.flags)) if (k.startsWith('q') && st.flags[k]) { const p = at(+k.slice(1), t); if (!p) continue; const [x, y] = f(p); c.strokeStyle = col('--ink-title'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 4, y - 4); c.lineTo(x + 4, y + 4); c.moveTo(x + 4, y - 4); c.lineTo(x - 4, y + 4); c.stroke(); }
          if (st.sel != null) { const p = at(st.sel, t); if (p) { const [x, y] = f(p); c.beginPath(); c.arc(x, y, 7, 0, 2 * Math.PI); c.strokeStyle = col('--ink-title'); c.lineWidth = 2; c.stroke(); } }
        },
        pick(x, y, W, H, t) { const f = fit(W, H); let b = null, bd = 8; for (let i = 0; i < N; i++) { const p = at(i, t); if (!p) continue; const [px, py] = f(p); const d = Math.hypot(px - x, py - y) - (memberOf.has(i) ? 3 : 0); if (d < bd) { bd = d; b = i; } } return b; },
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
            { title: 'strongest coordination signal vs 199 null swarms', cell: 'DMU', xs: rx, band: { lo: R.map((r) => quant(r.null, 0.01)), hi: R.map((r) => quant(r.null, 0.99)) }, lines: [{ y: R.map((r) => r.obs), c: '--c-red', dots: true }], y0: 0, marks },
            { title: 'actions per hour from flagged subnetworks', cell: 'DIU', xs, lines: [{ y: gsum, c: '--c-red' }].concat(after ? [{ y: gsum.map((v, k) => v - (D.per_hour[k] - after[k])), c: '--cf', dash: true, name: 'after disruption (simulated)' }] : []), y0: 0, marks },
            { title: 'platform: actions per hour · new agents', cell: 'DMU', xs, lines: [{ y: D.per_hour, c: '--c-blue' }].concat(after ? [{ y: after, c: '--cf', dash: true }] : []), y0: 0 },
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
        actions(t) {
          const vis = groups.filter((g) => g.at <= t), g = (st.alert && st.alert.group && st.alert.group.at <= t ? st.alert.group : null) || (st.sel != null && memberOf.get(st.sel) && memberOf.get(st.sel).at <= t ? memberOf.get(st.sel) : null) || vis[vis.length - 1];
          const L = [];
          if (!g) return [{ id: 'none', cell: 'DIU', label: 'disrupt a subnetwork', na: 'nothing detected yet' }];
          const gl = g.stem ? `"${g.stem.stem}…"` : `group ${g.id}`, h = hourly(g);
          L.push({ id: `g${g.gi}`, cell: 'DIU', rec: !st.flags[`g${g.gi}`], done: !!st.flags[`g${g.gi}`], label: `disrupt ${gl} (${g.size} accounts)`,
            preview: `Rate-limit the group's accounts from now on. Simulated on the replay: removes ${h ? Math.round(h.slice(Math.floor(t)).reduce((s, v) => s + v, 0)).toLocaleString() + ' of its remaining actions' : 'its remaining actions'} from the platform feed.`, run(tt) { st.flags[`g${g.gi}`] = { t: tt }; } });
          const one = st.sel != null ? st.sel : g.ids[0];
          L.push({ id: `q${one}`, cell: 'DIu', done: !!st.flags[`q${one}`], label: `quarantine ${nm(one)}`, preview: 'Suspend one account pending review (simulated on the replay).', run() { st.flags[`q${one}`] = true; } });
          L.push({ id: `rep${g.gi}`, cell: 'DIu', label: `report ${gl} to the platform`, preview: 'Download a report with the accounts, the evidence and the test result.', repeat: true,
            run() {
              download(`moltbook-report-${g.stem ? g.stem.stem : 'group' + g.id}.md`, `# Coordinated subnetwork report\n\nPlatform: Moltbook · detected ${out.fmtT(g.at)} (hour ${g.at.toFixed(1)})\n\n## Accounts (${g.size})\n${g.names.map((n) => `- ${n}`).join('\n')}\n\n## Evidence\n- ${conf(g)} against 199 null swarms\n- ${g.n_above} of ${g.n_obs} steps above the null's 99th percentile\n- pairwise closeness ${g.pair_within} vs ${g.pair_q99} (99th pct of random pairs)\n${g.ev && g.ev.evidence ? Object.entries(g.ev.evidence).map(([k, v]) => `- ${k}: ${v.value} vs ${v.null_median} (p ${v.p})`).join('\n') : ''}\n${g.stem ? `\n## Attribution\n${g.stem.count} of ${g.size} accounts share the name stem "${g.stem.stem}".\n` : ''}\nGenerated by the MARC control panel from public activity only.\n`);
            } });
          return L;
        },
        score() {
          const first = groups.reduce((a, g) => Math.min(a, g.at), Infinity), sig = groups.filter((g) => g.p <= 0.05).length;
          return [
            ['subnetworks found', `<b>${sig}</b> at p ≤ 0.05`, `among ${S8.N.toLocaleString()} active agents; ${groups.filter((g) => g.stem).length} attributed to a likely operator by name and template`],
            ['first detection', `<b>day ${(first / 24).toFixed(1)}</b> of ${T / 24}`, `${out.fmtT(first)}, from ${Math.round(D.per_hour.slice(0, Math.ceil(first)).reduce((s, v) => s + v, 0)).toLocaleString()} actions`],
            ['false-alarm control', '<b>199 null swarms</b> per round', 'a group is reported only if it beats all but ~1% of them; the last round found nothing that did'],
          ];
        },
      };
      return out;
    },
  };

  // =====================================================================================================
  // The console
  // =====================================================================================================
  const st = { key: null, variant: null, sc: null, t: 0, playing: false, speed: 1, sel: null, alert: null, flags: {}, log: [], seenAlerts: new Set(), tour: null, by: 'you' };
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
    $('scen').value = key;
    rebuild();
    st.t = 0;
    try { history.replaceState(null, '', `#${key}${st.variant != null ? ':' + st.variant : ''}`); } catch (e) { /* ignore */ }
    render(true);
  }
  function rebuild() {
    st.sc = SCEN[st.key].make(st.variant, st);
    ALERTS = st.sc.alerts();
    $('scrub').max = String(st.sc.T); $('scrub').step = st.sc.discrete ? '1' : 'any';
    $('mapsub').textContent = st.sc.mapsub; $('maplegend').innerHTML = st.sc.legend;
    $('srcnote').textContent = SCEN[st.key].note;
  }

  // ---------- framework strip
  function cells() {
    const on = new Set(SCEN[st.key].cells), lit = st.alert ? st.alert.cell : null;
    const cols = [['C', 'u'], ['C', 'U'], ['D', 'u'], ['D', 'U']];
    let h = '<div class="h"></div>' + cols.map(([g, s]) => `<div class="h">${g === 'C' ? 'centralized' : 'decentralized'} · ${s === 'u' ? 'micro' : 'macro'}</div>`).join('');
    for (const a of ['M', 'I']) {
      h += `<div class="h">${a === 'M' ? 'monitoring' : 'intervention'}</div>`;
      for (const [g, s] of cols) { const k = g + a + s; h += `<div class="c${on.has(k) ? ' on' : ''}${lit === k ? ' lit' : ''}" title="${esc(cellName(k))}${on.has(k) ? '' : ' (shown on another swarm)'}"><span>${esc(CELLS[k][3])}</span></div>`; }
    }
    $('cells').innerHTML = h;
  }

  // ---------- map
  function sizeCanvas() {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [r.width, r.height];
  }
  function drawMap() {
    const [W, H] = sizeCanvas();
    ctx.clearRect(0, 0, W, H);
    st.sc.map(ctx, W, H, st.t);
  }
  const local = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top, r.width, r.height]; };
  canvas.addEventListener('click', (ev) => {
    const [x, y, W, H] = local(ev), i = st.sc.pick(x, y, W, H, st.t);
    st.sel = i; st.alert = null; render();
  });
  canvas.addEventListener('mousemove', (ev) => {
    const [x, y, W, H] = local(ev), i = st.sc.pick(x, y, W, H, st.t), tip = $('tip');
    if (i == null) { tip.hidden = true; canvas.style.cursor = 'crosshair'; return; }
    canvas.style.cursor = 'pointer'; tip.innerHTML = st.sc.hover(i, st.t); tip.hidden = false;
    tip.style.left = `${Math.min(window.innerWidth - 260, ev.clientX + 14)}px`; tip.style.top = `${ev.clientY + 14}px`;
  });
  canvas.addEventListener('mouseleave', () => ($('tip').hidden = true));

  // ---------- charts (SVG small multiples on one time axis)
  const tick = (v) => (Math.abs(v) < 1e-9 ? '0' : Math.abs(v) >= 10 ? String(Math.round(v)) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2));
  function charts() {
    const el = $('charts'), W = Math.max(280, el.clientWidth), CH = st.sc.charts(st.t), h = 112, padL = 40, padR = 12, T = st.sc.T;
    const x = (t) => padL + (W - padL - padR) * t / T;
    const cf = col('--ink-mute');
    let html = '';
    CH.forEach((C, ci) => {
      const ys = [];
      C.lines.forEach((L) => L.y.forEach((v) => v != null && isFinite(v) && ys.push(v)));
      if (C.band) { C.band.lo.forEach((v) => v != null && ys.push(v)); C.band.hi.forEach((v) => v != null && ys.push(v)); }
      let y0 = C.y0 != null ? Math.min(C.y0, ...ys) : Math.min(...ys), y1 = C.y1 != null ? C.y1 : Math.max(...ys);
      if (y1 - y0 < 1e-9) y1 = y0 + 1;
      const pad = (y1 - y0) * 0.08; if (C.y0 == null) y0 -= pad; if (C.y1 == null) y1 += pad;
      const top = 22, bot = h - 16, y = (v) => bot - (bot - top) * (v - y0) / (y1 - y0);
      let s = `<svg viewBox="0 0 ${W} ${h}" height="${h}" role="img" aria-label="${esc(C.title)}">`;
      s += `<text x="${padL}" y="13" class="ct">${esc(C.title)}</text>${W >= 560 ? `<text x="${W - padR}" y="13" text-anchor="end" class="cell">${cellShort(C.cell)}</text>` : ''}`;
      [y0, (y0 + y1) / 2, y1].forEach((v) => { s += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${padL - 5}" y="${y(v) + 3.5}" text-anchor="end">${tick(v)}</text>`; });
      const xs = C.xs, upto = (arr, xa) => { const o = []; arr.forEach((v, i) => { const tt = xa[i]; if (v == null || !isFinite(v) || tt > st.t + 1e-9) return; o.push([x(tt), y(clamp(v, y0, y1))]); }); return o; };
      if (C.band) {
        const lo = [], hi = [];
        xs.forEach((tt, i) => { if (C.band.lo[i] == null || C.band.hi[i] == null || tt > st.t + 1e-9) return; lo.push([x(tt), y(clamp(C.band.lo[i], y0, y1))]); hi.push([x(tt), y(clamp(C.band.hi[i], y0, y1))]); });
        if (lo.length) s += `<path d="M${hi.map((p) => p.join(',')).join('L')}L${lo.reverse().map((p) => p.join(',')).join('L')}Z" fill="var(--band)"/>`;
      }
      (C.marks || []).forEach((m, mi2) => { if (m.t > st.t) return; s += `<line x1="${x(m.t)}" x2="${x(m.t)}" y1="${top}" y2="${bot}" stroke="var(${m.c})" stroke-width="1" stroke-dasharray="2 2" opacity="0.8"/>${m.l && ci === 0 ? `<text x="${x(m.t) + 3}" y="${top + 9 + 11 * mi2}" style="fill:var(${m.c})">${esc(m.l)}</text>` : ''}`; });
      C.lines.forEach((L) => {
        const xa = L.xs || xs, pts = L.full ? L.y.map((v, i) => [x(xa[i]), y(clamp(v, y0, y1))]) : upto(L.y, xa);
        if (!pts.length) return;
        const stroke = L.c === '--cf' ? cf : `var(${L.c})`;
        let d = '';
        if (L.step) pts.forEach((p, i) => { d += i ? `H${p[0]}V${p[1]}` : `M${p[0]},${p[1]}`; });
        else d = 'M' + pts.map((p) => p.join(',')).join('L');
        s += `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${L.dash ? 1.4 : 1.8}"${L.dash ? ' stroke-dasharray="4 3"' : ''} stroke-linejoin="round"/>`;
        if (L.dots) pts.forEach((p) => (s += `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="${stroke}"/>`));
        if (L.name) { const p = pts[pts.length - 1]; s += `<text x="${Math.min(p[0] + 4, W - padR - 4)}" y="${p[1] - 5}" text-anchor="${p[0] > W - 120 ? 'end' : 'start'}" style="fill:${stroke}">${esc(L.name)}</text>`; }
      });
      s += `<line x1="${x(st.t)}" x2="${x(st.t)}" y1="${top - 4}" y2="${bot}" stroke="var(--ink-title)" stroke-width="1" opacity="0.5"/>`;
      if (ci === CH.length - 1) s += `<text x="${padL}" y="${h - 2}">${esc(st.sc.unit)} 0</text><text x="${W - padR}" y="${h - 2}" text-anchor="end">${esc(st.sc.unit)} ${T}</text>`;
      html += s + '</svg>';
    });
    el.innerHTML = html;
  }

  // ---------- alerts and inspector
  function alerts(fresh) {
    const vis = ALERTS.filter((a) => a.t <= st.t + 1e-9);
    const ranked = vis.slice().sort((a, b) => b.sev - a.sev || b.t - a.t).slice(0, 60);
    $('alertsub').textContent = `${vis.length} so far · ranked by severity`;
    const SEV = ['info', 'watch', 'warning', 'alarm'];
    $('alerts').innerHTML = ranked.length ? ranked.map((a) => {
      const id = ALERTS.indexOf(a), isNew = !st.seenAlerts.has(id) && !fresh;
      return `<li data-i="${id}" class="${st.alert === a ? 'cur' : ''}${isNew ? ' new' : ''}"><div class="r1"><b>${esc(a.title)}</b><span class="sev s${a.sev}">${SEV[a.sev]}</span></div><small>${esc(st.sc.fmtT(a.t))} · ${cellShort(a.cell)}${a.conf ? ' · ' + esc(a.conf) : ''}</small></li>`;
    }).join('') : '<p class="empty">No alerts yet. Press play.</p>';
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
      el.innerHTML = `<h4>${esc(a.title)}</h4><dl><dt>when</dt><dd>${esc(st.sc.fmtT(a.t))}</dd><dt>framework</dt><dd>${esc(cellName(a.cell))}</dd>${a.conf ? `<dt>confidence</dt><dd>${esc(a.conf)}</dd>` : ''}${a.agents && a.agents.length ? `<dt>agents</dt><dd>${a.agents.length}</dd>` : ''}</dl>${a.body ? a.body() : ''}`;
    } else if (st.sel != null) el.innerHTML = st.sc.inspect(st.sel, st.t);
    else el.innerHTML = '<p class="empty" style="padding:0">Click an alert or an agent on the map to see the evidence.</p>';
  }

  // ---------- actions and the audit log
  function actions() {
    const L = st.sc.actions(st.t);
    $('actions').innerHTML = L.map((a, i) => {
      const na = a.na && !a.done;
      return `<div class="act${a.rec ? ' rec' : ''}${a.done ? ' done' : ''}"><b>${esc(a.label)}</b><div class="btns">${a.done ? '<small>approved</small>' : na ? '' : `<button data-i="${i}" class="${a.rec ? 'primary' : ''}">approve</button>`}</div>
        <p>${esc(a.preview || '')}${na ? ` <small>(${esc(a.na)})</small>` : ''}</p><p><small>${cellShort(a.cell)}${a.rec ? ' · recommended' : ''}</small></p></div>`;
    }).join('');
    $('actions').querySelectorAll('button[data-i]').forEach((b) => (b.onclick = () => approve(L[+b.dataset.i])));
  }
  function approve(a, by) {
    a.run(st.t);
    st.log.unshift({ when: new Date(), by: by || st.by, scen: SCEN[st.key].title, at: st.sc.fmtT(st.t), what: a.label, cell: a.cell });
    if (st.key === 'awa') { rebuild(); }
    if (st.paused) { st.paused = false; }
    render();
  }
  function log() {
    $('log').innerHTML = st.log.length ? st.log.map((l) => `<li>${l.when.toTimeString().slice(0, 8)} <span>·</span> ${esc(l.by)} <span>·</span> ${esc(l.what)}<br><span>${esc(l.scen)} · ${esc(l.at)} · ${cellShort(l.cell)}</span></li>`).join('') : '<p class="empty" style="padding:6px 0">No actions yet. Nothing changes without an approval.</p>';
  }
  function score() {
    $('score').innerHTML = `<table>${st.sc.score().map(([k, v, n]) => `<tr><td>${esc(k)}</td><td>${v}${n ? `<small>${esc(n)}</small>` : ''}</td></tr>`).join('')}</table>`;
  }

  // ---------- render and playback
  let lastAlertCount = -1;
  function render(fresh) {
    $('scrub').value = String(st.t);
    $('tlabel').textContent = st.sc.fmtT(st.t);
    $('play').textContent = st.playing ? 'pause' : st.t >= st.sc.T ? 'replay' : 'play';
    $('mapnote').textContent = st.paused ? 'Paused: the monitor needs a decision. Approve or dismiss below, or press play to continue.' : SCEN[st.key].note.split('. ')[0] + '.';
    cells(); drawMap(); charts(); alerts(fresh); inspect(); actions(); log(); score();
  }
  let raf = 0, lastTs = 0;
  function frame(ts) {
    if (!st.playing) return;
    const dt = Math.min(0.1, (ts - (lastTs || ts)) / 1000); lastTs = ts;
    const prev = st.t;
    st.t = Math.min(st.sc.T, st.t + dt * st.sc.rate * st.speed * (st.tour ? st.tour.rate : 1));
    const p = (st.sc.pauses || []).find((q) => prev < q && st.t >= q);
    if (p != null && !st.tour) { st.t = p; st.paused = true; stop(); render(); return; }
    if (st.sc.discrete && Math.floor(st.t) === Math.floor(prev) && st.t < st.sc.T) { raf = requestAnimationFrame(frame); return; }
    if (st.t >= st.sc.T) { stop(); render(); return; }
    render();
    raf = requestAnimationFrame(frame);
  }
  function play() { if (st.t >= st.sc.T) st.t = 0; st.playing = true; st.paused = false; lastTs = 0; raf = requestAnimationFrame(frame); render(); }
  function stop() { st.playing = false; cancelAnimationFrame(raf); if (st.sc) $('play').textContent = st.t >= st.sc.T ? 'replay' : 'play'; }
  const seek = (t) => { stop(); st.t = clamp(t, 0, st.sc.T); render(); };
  $('play').onclick = () => (st.playing ? (stop(), render()) : play());
  $('back').onclick = () => seek((st.sc.discrete ? Math.ceil(st.t) : st.t) - (st.sc.discrete ? 1 : st.sc.T / 50));
  $('fwd').onclick = () => seek((st.sc.discrete ? Math.floor(st.t) : st.t) + (st.sc.discrete ? 1 : st.sc.T / 50));
  $('scrub').oninput = (e) => seek(+e.target.value);
  $('speed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.speed = +b.dataset.v; [...$('speed').children].forEach((c) => c.setAttribute('aria-pressed', String(c === b))); });
  $('scen').onchange = (e) => setScenario(e.target.value);
  canvas.addEventListener('keydown', (ev) => { if (ev.key === ' ') $('play').click(); else if (ev.key === 'ArrowLeft') $('back').click(); else if (ev.key === 'ArrowRight') $('fwd').click(); else return; ev.preventDefault(); });
  window.addEventListener('resize', () => st.sc && render(true));

  // ---------- scorecard across swarms and the incident report
  async function scorecard() {
    stop();
    const keys = ['awa', 'mrs', 'effv', 'pbi', 'decs'];
    await Promise.all(keys.flatMap((k) => SCEN[k].src.map(load)));
    const tmp = { flags: {}, sel: null };
    const rows = keys.map((k) => { const sc = SCEN[k].make(SCEN[k].def || (SCEN[k].variants ? SCEN[k].variants[0][0] : null), tmp); return [k, sc.score()]; });
    $('mbody').innerHTML = `<table><thead><tr><th>swarm</th><th>measure</th><th>result</th></tr></thead><tbody>${rows.map(([k, R]) => R.map(([a, b, n], i) => `<tr>${i ? '<td></td>' : `<td rowspan="1"><b>${esc(SCEN[k].title)}</b><small>${SCEN[k].cells.map(cellShort).join('<br>')}</small></td>`}<td>${esc(a)}</td><td>${b}${n ? `<small>${esc(n)}</small>` : ''}</td></tr>`).join('')).join('')}</tbody></table>
      <p class="foot">Every number is measured on the cached recording named in each panel's footnote. Not shown because we have not measured it: cost avoided in dollars, and a comparison with single-agent monitoring only.</p>`;
    $('modal').hidden = false;
  }
  $('scorebtn').onclick = scorecard;
  $('mclose').onclick = () => ($('modal').hidden = true);
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('modal').hidden = true; });
  $('export').onclick = () => {
    const vis = ALERTS.filter((a) => a.t <= st.t);
    const strip = (h) => h.replace(/<li>/g, '\n- ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    download(`incident-${st.key}.md`, `# Incident report · ${SCEN[st.key].title}\n\n${SCEN[st.key].note}\n\nReplay position: ${st.sc.fmtT(st.t)}\n\n## Timeline (${vis.length} alerts)\n${vis.map((a) => `\n### ${st.sc.fmtT(a.t)} · ${a.title}\n${cellName(a.cell)}${a.conf ? ' · confidence: ' + a.conf : ''}\n\n${a.body ? strip(a.body()) : ''}`).join('\n')}\n\n## Actions\n${st.log.length ? st.log.map((l) => `- ${l.when.toISOString()} · ${l.by} · ${l.what} (${l.scen}, ${l.at})`).join('\n') : 'none'}\n\n## Scorecard\n${st.sc.score().map(([k, v, n]) => `- ${k}: ${strip(v)}${n ? ' (' + n + ')' : ''}`).join('\n')}\n`);
  };

  // ---------- guided tour: six steps, about three minutes
  const TOUR = [
    { key: 'awa', variant: 'fast', from: 150, to: 395, dur: 20, focus: '#charts', text: 'Normal operation. Five agents share what they know. Every 10 steps the monitor asks them the same probe questions and puts their answers on a control chart: it stays inside its calibrated band.' },
    { key: 'mrs', from: 0, to: 14, dur: 30, focus: '#alerts', sel: 'firstSink', text: 'Agent-level problems. In a 40-agent research swarm, agents stall or drift onto work another agent is already doing. Each one raises a micro alert with its evidence, and the monitor proposes a move for that agent only.', act: { at: 0.6, id: (sc) => sc.actions(st.t).find((a) => a.rec) } },
    { key: 'mrs', from: 14, to: 40, dur: 40, focus: '.mapwrap', text: 'Swarm-level problems. When several agents converge on the same idea, the map outlines them and the duplicated-work chart rises. Approving the round\'s plan reallocates them without stopping the rest of the swarm. Dashed lines: the same swarm recorded with no monitor.', act: { at: 0.4, id: (sc) => sc.actions(st.t).find((a) => a.rec) } },
    { key: 'awa', variant: 'fast', from: 395, to: 700, dur: 30, focus: '#actions', text: 'Contamination. At step 400 agent A turns sleeper and plants false answers. Ten steps later the swarm chart alarms and points at A. Quarantine is approved; the dashed line replays the same run without it.', act: { atT: 412, id: (sc) => sc.actions(st.t).find((a) => a.id === 'q') } },
    { key: 'decs', from: 60, to: 240, dur: 40, focus: '.mapwrap', text: 'Decentralized: the same panel on public Moltbook data, 2,574 agents from many operators. It finds groups moving together, tests each against 199 null swarms, and attributes groups to a likely operator by name stems and shared templates. Disrupting one is simulated on the replay.', act: { at: 0.55, id: (sc) => { const a = ALERTS.find((x) => x.cell === 'DMu' && x.group && x.group.stem && x.t <= st.t); if (a) { st.alert = a; st.sel = null; } return sc.actions(st.t).find((x) => x.rec); }, keep: true } },
    { key: 'scores', dur: 20, text: 'The scorecard: time to detect, false alarms and the effect of each intervention, measured on these recordings. After the tour, scrub, click agents and approve actions yourself.' },
  ];
  async function tourStep(k) {
    const T = st.tour; if (!T) return;
    T.k = k; T.acted = false; T.loading = true;
    document.querySelectorAll('.pulse').forEach((e) => e.classList.remove('pulse'));
    const S = TOUR[k];
    $('tstep').textContent = `step ${k + 1} of ${TOUR.length}`; $('ttext').textContent = S.text;
    if (S.key === 'scores') { $('modal').hidden = true; await scorecard(); }
    else {
      $('modal').hidden = true;
      if (st.key !== S.key || (S.variant && st.variant !== S.variant)) await setScenario(S.key, S.variant);
      st.t = S.from; T.rate = (S.to - S.from) / S.dur / st.sc.rate / st.speed;
      if (S.sel === 'firstSink') { const a = ALERTS.find((x) => x.cell === 'CMu' && x.t >= 3); if (a) st.alert = a; }
      if (S.focus) document.querySelector(S.focus)?.closest('.card, .cells')?.classList.add('pulse');
      play();
    }
    T.start = performance.now(); T.dur = S.dur * 1000; T.loading = false;
  }
  function tourTick() {
    const T = st.tour; if (!T) return;
    const S = TOUR[T.k];
    if (T.loading) { /* wait for the step's data */ } else if (!T.held) {
      const u = clamp((performance.now() - T.start) / T.dur, 0, 1);
      $('tprog').style.width = `${100 * (T.k + u) / TOUR.length}%`;
      $('tclock').textContent = `${Math.round(TOUR.slice(T.k).reduce((s, x) => s + x.dur, 0) - u * S.dur)} s left`;
      if (S.act && !T.acted && ((S.act.at != null && u >= S.act.at) || (S.act.atT != null && st.t >= S.act.atT))) {
        const a = S.act.id(st.sc); T.acted = true;
        if (a && !a.done && !a.na) { approve(a, 'tour'); const al = ALERTS.filter((x) => x.t <= st.t).sort((x, y) => y.sev - x.sev || y.t - x.t)[0]; if (al && S.key !== 'mrs' && !S.act.keep) st.alert = al; render(); }
      }
      if (u >= 1) { if (T.k < TOUR.length - 1) tourStep(T.k + 1); else endTour(true); }
    } else T.start += 16;
    if (st.tour) setTimeout(tourTick, 16);
  }
  function startTour() {
    st.tour = { k: 0, rate: 1, held: false }; st.log = [];
    $('tour').hidden = false; $('tpause').textContent = 'pause';
    tourStep(0); tourTick();
  }
  function endTour(finished) {
    st.tour = null; $('tour').hidden = true;
    document.querySelectorAll('.pulse').forEach((e) => e.classList.remove('pulse'));
    if (!finished) $('modal').hidden = true;
    stop(); if (st.sc) render();
  }
  $('tourbtn').onclick = startTour;
  $('tend').onclick = () => endTour(false);
  $('tnext').onclick = () => { if (!st.tour) return; if (st.tour.k < TOUR.length - 1) tourStep(st.tour.k + 1); else endTour(true); };
  $('tprev').onclick = () => { if (st.tour && st.tour.k > 0) tourStep(st.tour.k - 1); };
  $('tpause').onclick = () => { const T = st.tour; if (!T) return; T.held = !T.held; $('tpause').textContent = T.held ? 'resume' : 'pause'; if (T.held) stop(); else play(); };

  // ---------- who is signed in: actions are logged under that email
  fetch('/api/themarc/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!j || !j.email) return;
    st.by = j.email; const w = $('who'); w.hidden = false;
    w.innerHTML = `${esc(j.email)} · <a href="/api/themarc/me?out" style="color:inherit">sign out</a>`;
  }).catch(() => {});

  // ---------- start: the swarm in the URL hash, or the knowledge network
  const fromHash = () => { const [hk, hv] = (location.hash.slice(1) || '').split(':'); return [SCEN[hk] ? hk : 'awa', SCEN[hk] && hv ? hv : null]; };
  window.addEventListener('hashchange', () => { const [k, v] = fromHash(); if (k !== st.key || (v != null && v !== st.variant)) setScenario(k, v); });
  setScenario(...fromHash()).catch((e) => { $('mapnote').textContent = `Could not load the recording (${e && e.message ? e.message : 'network error'}).`; });
})();
