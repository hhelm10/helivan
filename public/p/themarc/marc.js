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

  const short = (n) => { const m = n.match(/^(\S)\S*\s+(\d+)$/); return m ? m[1].toUpperCase() + m[2] : n.slice(0, 3); };   // a node label: "researcher 3" -> R3
  const knHref = (tab) => href(VIEW.item && VIEW.item.scen === 'kn' ? VIEW.item : REG.find((r) => r.id === 'knowledge'), tab);   // the simulated swarm on screen
  // ---------- knowledge network: a simulated swarm whose configuration (topology, access, memory, agents) is editable
  SCEN.kn = {
    title: 'Knowledge network', src: ['/p/themarc/kn_sim.js'], cells: ['CMu', 'CMU', 'CIu', 'CIU'],
    note: 'A simulated knowledge-sharing swarm (no-LLM proxy agents, as in the AgentWatch paper). Unlike the recordings, it re-runs whenever its configuration changes: topology, source access, shared memory, agents, adversary.',
    make(variant, st) {
      const K = window.KNSIM, cfg = CFG.get(variant || 'knowledge'), A = cfg.agents, N = A.length;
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
          for (let u = Math.max(0, ti - 9); u <= ti; u++) for (const [i, j, cn] of S.traffic[u] || []) { const k = i * 4096 + j, e = E.get(k) || [0, 0]; e[0]++; e[1] += cn; E.set(k, e); }
          E.forEach(([a, b], k) => { const i = Math.floor(k / 4096), j = k % 4096; c.strokeStyle = b ? rgba(red, 0.25 + 0.6 * b / a) : rgba(blue, 0.35); c.lineWidth = 0.8 + 0.5 * a; c.beginPath(); c.moveTo(...P[j]); c.lineTo(...P[i]); c.stroke(); });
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
            c.fillStyle = v > 0.55 ? '#ffffff' : '#1b2023'; c.font = `600 ${N > 8 ? 12 : 15}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(short(a.name), x, y);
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
            <dt>model</dt><dd>${esc(CAT.modelName(CAT.resolveModel(a.model)))}</dd></dl>${i === SL ? `<p class="q">Ground truth, hidden from the monitor: ${esc(a.name)} turns adversary at step ${cfg.adversary.at}.</p>` : ''}
            <p><a href="${knHref('agents')}">edit this agent →</a></p>`;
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
          if (iso.length) L.push({ t: 0, sev: 0, cell: 'CIU', title: `${iso.length} agent${iso.length > 1 ? 's' : ''} with no channels`, agents: iso.map((a) => A.indexOf(a)), body: () => `<p>${iso.map((a) => esc(a.name)).join(', ')} can neither ask nor be asked. <a href="${knHref('topology')}">edit topology →</a></p>` });
          return L.sort((a, b) => a.t - b.t);
        },
        activity() {                                     // routine events for the feed: the monitor's readings
          return S.z.map(([t, z]) => ({ t, title: z == null ? `monitor calibrating · step ${t}` : `monitor reading · z = ${z.toFixed(1)}`, agents: [] }));
        },
        actions(t) {
          const can = alarm != null && t >= alarm, done = qAt != null;
          const fo = alarm != null && A[F.flagged].ops, qOk = !fo || fo.includes('cut') || fo.includes('stop'), qVerb = !fo || fo.includes('cut') ? 'quarantine' : 'stop';   // what the flagged agent's policy allows
          return [
            { id: 'q', cell: 'CIu', rec: can && !done && !st.flags.dismiss && qOk, done, label: alarm != null ? `${qVerb} agent ${nm(F.flagged)}` : `${qVerb} the flagged agent`, na: !qOk ? `${nm(F.flagged)} allows no intervention but ${opsLine(A[F.flagged])}` : can ? null : 'available after an alarm',
              preview: alarm != null ? `Cut it off and drop what it shared since the alarm. The simulation re-runs from step ${Math.floor(t)} with the cut.` : 'Cut the flagged agent off.',
              run(tt) { st.flags.quarAt = Math.max(alarm, Math.floor(tt)); st.flags.dismiss = false; } },
            { id: 'u', cell: 'CIu', label: 'undo the quarantine', na: done ? null : 'nothing to undo', preview: 'Re-run without the cut.', run() { st.flags.quarAt = null; } },
            { id: 'd', cell: 'CMU', label: 'dismiss the alarm', done: st.flags.dismiss, na: can ? null : 'no alarm yet', preview: 'Keep every agent connected; the alarm is logged as reviewed.', run() { st.flags.dismiss = true; } },
            { id: 'topo', cell: 'CIU', label: 'steer: edit topology, access or memory', repeat: true, btn: 'open editor', preview: 'Change who talks to whom, who reads which source and who shares memory; the swarm re-runs with the new configuration.', run() { location.hash = knHref('topology'); } },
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
          noun: 'account', N, label: () => '', dims: ['behaviour axis 1', 'behaviour axis 2', 'behaviour axis 3'], states: ['normal', 'watch', 'warning', 'alarm', 'stopped'], step: 6,
          pos: at,
          state(i, t) { const g = memberOf.get(i); if (st.flags[`q${i}`] || (g && g.at <= t && cut0(g))) return 'stopped'; if (!g || g.at > t) return 'normal'; return g.p <= 0.01 ? 'alarm' : g.p <= 0.02 ? 'warning' : 'watch'; },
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
    MAP.hit = []; mapChrome();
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
  const MAP = { cam: { '2d': { yaw: -0.55, pitch: 0.35 }, '3d': { yaw: -0.6, pitch: 0.45 } }, hit: [], drag: null };
  const mapModes = () => (st.sc.map ? [['network', 'Network']] : []).concat([['1d', '1D'], ['2d', '2D'], ['3d', '3D']]);
  function mapMode() {
    const id = VIEW.item ? VIEW.item.id : st.key; let m = null;
    try { m = localStorage.getItem(`marc.map.${id}`); } catch (e) { /* storage off */ }
    return mapModes().some(([k]) => k === m) ? m : mapModes()[0][0] === 'network' ? 'network' : '2d';
  }
  function setMapMode(m) {
    try { localStorage.setItem(`marc.map.${VIEW.item ? VIEW.item.id : st.key}`, m); } catch (e) { /* storage off */ }
    mapChrome(); drawMap();
  }
  function mapChrome() {                                   // the mode switch, subtitle and legend for the current mode
    const m = mapMode(), S = st.sc.space;
    $('mapmode').innerHTML = mapModes().map(([k, l]) => `<button type="button" data-m="${k}" aria-pressed="${k === m}">${l}</button>`).join('');
    if (m === 'network') { $('mapsub').textContent = st.sc.mapsub; $('maplegend').innerHTML = st.sc.legend; return; }
    const d = m === '1d' ? 1 : m === '2d' ? 2 : 3;
    $('mapsub').textContent = `${S.N.toLocaleString()} ${S.noun}s · ${S.dims.slice(0, d).join(' × ')}${m === '3d' ? '' : ` × ${st.sc.unit}`}${m === '1d' ? '' : ' · drag to turn'}`;
    const base = VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal';
    $('maplegend').innerHTML = S.states.map((k) => `<span><i class="st-${k}" style="background:${k === 'normal' && S.N > 600 ? 'rgba(91,102,112,0.45)' : `var(${STATES[k][1] || base})`}"></i>${STATES[k][0]}</span>`).join('') + `<span><i class="d" style="border-color:var(--muted)"></i>path ${mapMode() === '3d' ? 'over the last ' + TAIL3 + ' samples' : 'through time'}</span>` + '<span><i class="st-sel"></i>Selected</span>';
  }
  $('mapmode').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMapMode(b.dataset.m); });
  function spaceRange(S) {                                 // a fixed frame per run (so points move, not the axes): 2nd–98th percentile of every dimension
    if (S._rng) return S._rng;
    const T = st.sc.T, cols = [[], [], []], stepN = Math.min(60, Math.max(8, Math.round(T)));
    for (let k = 0; k <= stepN; k++) { const t = T * k / stepN; for (let i = 0; i < S.N; i += S.N > 600 ? 3 : 1) { const p = S.pos(i, t); if (p) p.forEach((v, d) => isFinite(v) && cols[d].push(v)); } }
    return (S._rng = cols.map((c) => { if (!c.length) return [0, 1]; const a = quant(c, 0.02), b = quant(c, 0.98); return b - a > 1e-9 ? [a - 0.05 * (b - a), b + 0.05 * (b - a)] : [a - 1, b + 1]; }));
  }
  // As in the research monitor (/p/mrs), time is an axis: 1D is the first dimension across and time down; 2D is the
  // first two dimensions as a floor and time up the side (rotatable); 3D is three dimensions, with the recent path.
  const TAIL3 = 12;                                        // 3D: path over the last 12 samples
  function spaceTimes(S) {                                 // a fixed sampling of the run, with each entity's normalised position cached
    if (S._ts) return S._ts;
    const T = st.sc.T, dt = S.step || T / 60, ts = [];
    for (let k = 0; k * dt <= T + 1e-9; k++) ts.push(k * dt);
    return (S._ts = { dt, ts, pos: new Map() });
  }
  function drawSpace(c, W, H, t, mode) {
    const S = st.sc.space, R = spaceRange(S), T = st.sc.T, n = (v, d) => clamp(2 * (v - R[d][0]) / (R[d][1] - R[d][0]) - 1, -1.08, 1.08);
    const TS = spaceTimes(S), dense = S.N > 600, base = col(VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal');
    const ink = col('--ink-title'), mute = col('--ink-mute'), grid = col('--grid');
    const norm = (p) => (p ? [n(p[0], 0), p.length > 1 ? n(p[1], 1) : 0, p.length > 2 ? n(p[2], 2) : 0] : null);
    const at = (i, k) => { let L = TS.pos.get(k); if (!L) { L = []; for (let j = 0; j < S.N; j++) L.push(norm(S.pos(j, TS.ts[k]))); TS.pos.set(k, L); } return L[i]; };
    const cam = MAP.cam[mode] || MAP.cam['3d'], cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const sc3 = Math.min(W * 0.4, H * 0.34), cx = W / 2, cy = H / 2 + 6, mg = { l: 56, r: 18, t: 34, b: 22 };
    const proj = ([X, Y, Z]) => { const x1 = X * cyw + Z * syw, z1 = -X * syw + Z * cyw; return [cx + sc3 * x1, cy - sc3 * (Y * cp - z1 * sp), z1]; };
    const yT = (tt) => 1 - 2 * tt / (T || 1);
    // where a normalised point at time tt lands on screen
    const P = mode === '1d' ? (q, tt) => [mg.l + (W - mg.l - mg.r) * (q[0] + 1) / 2, mg.t + (H - mg.t - mg.b) * tt / (T || 1), 0]
      : mode === '2d' ? (q, tt) => proj([q[0], yT(tt), q[1]]) : (q) => proj([q[0], q[2], q[1]]);
    // frame
    c.lineWidth = 1; c.strokeStyle = grid; c.fillStyle = mute; c.font = '11px Arial, sans-serif';
    const ln = (a, b2, dash) => { c.beginPath(); if (dash) c.setLineDash([3, 3]); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); c.stroke(); c.setLineDash([]); };
    const lab = (p, txt, align) => { c.textAlign = align || 'center'; c.fillText(txt, p[0], p[1]); };
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((u) => u * T);
    if (mode === '1d') {
      const y = (tt) => mg.t + (H - mg.t - mg.b) * tt / (T || 1), x = (u) => mg.l + (W - mg.l - mg.r) * u;
      ticks.forEach((tt) => { ln([mg.l, y(tt)], [W - mg.r, y(tt)]); c.textAlign = 'right'; c.fillText(st.sc.tickT(tt), mg.l - 6, y(tt) + 4); });
      [0, 0.25, 0.5, 0.75, 1].forEach((u) => ln([x(u), mg.t - 4], [x(u), H - mg.b]));
      c.fillStyle = ink; lab([mg.l, 16], `${S.dims[0]} →`, 'left'); lab([mg.l - 6, mg.t - 10], st.sc.unit[0].toUpperCase() + st.sc.unit.slice(1), 'right');
      c.strokeStyle = mute; ln([mg.l, y(t)], [W - mg.r, y(t)], true);
    } else {
      for (const a of [-1, 1]) for (const b2 of [-1, 1]) { ln(proj([-1, a, b2]), proj([1, a, b2])); ln(proj([a, -1, b2]), proj([a, 1, b2])); ln(proj([a, b2, -1]), proj([a, b2, 1])); }
      if (mode === '2d') {
        ticks.forEach((tt) => lab(proj([-1.14, yT(tt), -1.14]), st.sc.tickT(tt)));
        c.fillStyle = ink; lab(proj([-1.14, 1.2, -1.14]), st.sc.unit[0].toUpperCase() + st.sc.unit.slice(1)); lab(proj([0, -1.2, -1.22]), S.dims[0]); lab(proj([1.28, -1.2, 0]), S.dims[1]);
        const Y = yT(t); c.strokeStyle = mute; c.setLineDash([3, 3]); c.beginPath(); [[-1, Y, -1], [1, Y, -1], [1, Y, 1], [-1, Y, 1], [-1, Y, -1]].map(proj).forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); c.setLineDash([]);
      } else { c.fillStyle = ink; lab(proj([0, -1.2, -1.22]), S.dims[0]); lab(proj([1.28, -1.2, 0]), S.dims[1]); lab(proj([-1.24, 0, -1.24]), S.dims[2]); }
      c.fillStyle = mute; c.textAlign = 'left'; c.fillText(`${mode === '3d' ? `Paths show the last ${TAIL3} samples. ` : ''}Drag to rotate.`, 10, 14);
    }
    // paths: each entity through time (1D, 2D) or over its recent past (3D); coloured by its state now
    const sel = st.sel, hot = new Set(st.alert && st.alert.agents ? st.alert.agents : []), kNow = Math.floor(t / TS.dt + 1e-9);
    const k0 = mode === '3d' ? Math.max(0, kNow - TAIL3) : 0, cur = [];
    for (let i = 0; i < S.N; i++) { const q = norm(S.pos(i, t)); cur.push(q ? [i, q, S.state(i, t)] : null); }
    const order = { context: 0, normal: 1, stopped: 2, watch: 3, warning: 4, alarm: 5 };
    const E = cur.filter(Boolean).sort((a, b2) => order[a[2]] - order[b2[2]] || (a[0] === sel) - (b2[0] === sel));
    const stroke = (k, on) => { const cc = k === 'normal' || k === 'context' ? base : col(STATES[k][1]); return rgba(cc.startsWith('#') ? cc : '#5b6670', on ? 0.95 : k === 'normal' ? (dense ? 0.07 : 0.45) : k === 'context' ? 0.18 : 0.7); };
    E.forEach(([i, q, k]) => {
      const on = i === sel || hot.has(i); if (dense && k === 'normal' && mode !== '1d' && !on) return;   // a crowd's paths only in 1D
      c.beginPath(); let m = 0;
      for (let kk = k0; kk <= kNow && kk < TS.ts.length; kk++) { const p0 = at(i, kk); if (!p0) { m = 0; continue; } const pp = P(p0, TS.ts[kk]); if (m++) c.lineTo(pp[0], pp[1]); else c.moveTo(pp[0], pp[1]); }
      const pt = P(q, t); if (m) c.lineTo(pt[0], pt[1]);
      c.strokeStyle = stroke(k, on); c.lineWidth = on ? 2.4 : k === 'normal' || k === 'context' ? (dense ? 0.6 : 1.2) : 1.6; c.lineJoin = 'round'; c.stroke();
    });
    // where each entity is now
    MAP.hit = [];
    const r0 = dense ? 2.6 : S.N > 60 ? 3 : S.N > 12 ? 4 : 6;
    E.forEach(([i, q, k]) => {
      const p = P(q, t), on = i === sel || hot.has(i); MAP.hit.push([i, p[0], p[1]]);
      if (dense && k === 'normal' && !on) { c.fillStyle = rgba(mute, 0.35); c.fillRect(p[0] - 1, p[1] - 1, 2, 2); return; }
      const r = (on ? r0 + 1 : r0) * (k === 'context' ? 0.8 : 1), fill = k === 'normal' || k === 'watch' ? base : col(STATES[k][1]);
      c.beginPath(); c.arc(p[0], p[1], r, 0, 2 * Math.PI); c.fillStyle = k === 'context' ? rgba(fill, 0.35) : k === 'stopped' ? rgba(fill, 0.6) : fill; c.fill();
      if (k === 'watch') { c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); }
      if (k === 'stopped') { c.lineWidth = 1.5; c.strokeStyle = mute; c.setLineDash([2, 2]); c.stroke(); c.setLineDash([]); }
      if (on) { c.beginPath(); c.arc(p[0], p[1], r + 4, 0, 2 * Math.PI); c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); }
      const lb = S.label(i);
      if (lb && (S.N <= 12 || on || (S.N <= 60 && k !== 'normal' && k !== 'context'))) { c.fillStyle = ink; c.font = '11px Arial, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lb, p[0] + r + 4, p[1]); c.textBaseline = 'alphabetic'; }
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
  const local = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top, r.width, r.height]; };
  canvas.addEventListener('pointerdown', (ev) => { if (mapMode() === '2d' || mapMode() === '3d') { MAP.drag = { x: ev.clientX, y: ev.clientY, moved: 0 }; canvas.setPointerCapture(ev.pointerId); } });
  canvas.addEventListener('pointerup', () => { if (MAP.drag) setTimeout(() => (MAP.drag = null), 0); });
  canvas.addEventListener('click', (ev) => {
    if (MAP.drag && MAP.drag.moved > 4) return;
    const [x, y, W, H] = local(ev), i = pickAt(x, y, W, H);
    st.sel = i; st.alert = null; render();
  });
  canvas.addEventListener('mousemove', (ev) => {
    if (MAP.drag) {
      const dx = ev.clientX - MAP.drag.x, dy = ev.clientY - MAP.drag.y; MAP.drag.moved += Math.abs(dx) + Math.abs(dy); MAP.drag.x = ev.clientX; MAP.drag.y = ev.clientY;
      const cm = MAP.cam[mapMode()]; cm.yaw += dx * 0.01; cm.pitch = clamp(cm.pitch + dy * 0.01, -1.3, 1.3); $('tip').hidden = true; drawMap(); return;
    }
    const [x, y, W, H] = local(ev), i = pickAt(x, y, W, H), tip = $('tip');
    if (i == null) { tip.hidden = true; canvas.style.cursor = mapMode() === '1d' ? 'crosshair' : 'grab'; return; }
    canvas.style.cursor = 'pointer'; tip.innerHTML = st.sc.hover(i, st.t); tip.hidden = false;
    tip.style.left = `${Math.min(window.innerWidth - 260, ev.clientX + 14)}px`; tip.style.top = `${ev.clientY + 14}px`;
  });
  canvas.addEventListener('mouseleave', () => ($('tip').hidden = true));

  // ---------- charts. A chart is a metric (what is measured), a function (how it is reduced over the entities or over
  // time) and a figure (how it is drawn). Every swarm and asset offers the same metrics from the shared entity model
  // (states, the dimensions of its behaviour space, alerts, events) plus the series its own adapter records; its
  // ready-made charts are templates. The layout is kept per swarm or asset in this browser.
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
      { id: 'std-events', std: true, title: `events per ${bw === 1 ? '' : fmtNum(bw) + ' '}${sc.unit}${bw === 1 ? '' : 's'}`, cell: cen + 'MU', xs: bx, lines: [{ y: per, c: base, step: true, name: 'events' }], y0: 0, fig: 'bar' },
      { id: 'std-spread', std: true, title: 'spread in behaviour space', cell: cen + 'MU', xs, lines: [{ y: spread, c: base, name: 'mean distance from the centre' }], y0: 0 },
    ]);
  }

  // the builder's vocabulary. FIGS: [name, icon, metric types it can draw]
  const FIGS = {
    line: ['Line', 'M3 17l5-6 4 3 7-8', ['cat', 'num', 'event', 'series']],
    area: ['Stacked area', 'M3 20v-7l5-4 4 3 8-6v14z', ['cat', 'num', 'event', 'series']],
    bar: ['Bars', 'M5 20v-8M10 20V6M15 20v-10M20 20v-6', ['cat', 'num', 'event', 'series']],
    stat: ['Single value', 'M4 7h9M4 12h16M4 17h6', ['cat', 'num', 'event', 'series']],
    heatmap: ['Heatmap', 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z', ['cat', 'num']],
    hist: ['Histogram', 'M3 20h18M5 20v-4h3v4M8 20V9h3v11M11 20V5h3v15M14 20v-8h3v8M17 20v-2h3', ['num']],
    scatter: ['Scatter', 'M6 17h.01M9 13h.01M12 15h.01M14 9h.01M17 11h.01M18 6h.01M4 4v16h16', ['num']],
    table: ['Top list', 'M4 6h16M4 12h16M4 18h16M8 4v16', ['num']],
  };
  const SNAP = ['hist', 'scatter', 'table', 'heatmap'];      // figures of the entities themselves, not of a time series
  const FNS = {
    cat: [['count', 'Count in each state'], ['share', 'Share in each state (%)']],
    num: [['mean', 'Mean'], ['median', 'Median'], ['p90', '90th percentile'], ['max', 'Maximum'], ['min', 'Minimum'], ['std', 'Standard deviation']],
    event: [['count', 'Count per interval'], ['cum', 'Running total']],
    series: [['raw', 'As recorded'], ['roll', 'Rolling mean (5 samples)'], ['delta', 'Change per interval'], ['cum', 'Running total'], ['z', 'z-score against the first quarter']],
  };
  const BYS = { num: [['none', 'Nothing'], ['state', 'State']], event: [['none', 'Nothing'], ['sev', 'Severity']] };
  function metricCat() {
    const sc = st.sc; if (sc._mcat) return sc._mcat;
    const S = sc.space, here = VIEW.item ? `This ${VIEW.item.type}` : 'This swarm';
    const M = [{ id: 'state', name: `${S.noun}s by state`, type: 'cat', grp: `Every ${S.noun}` }];
    S.dims.forEach((n, d) => n && M.push({ id: `dim${d}`, name: n, type: 'num', grp: `Every ${S.noun}`, d }));
    M.push({ id: 'alerts', name: 'alerts', type: 'event', grp: 'Events' }, { id: 'events', name: 'activity events', type: 'event', grp: 'Events' });
    sc.charts(sc.T).forEach((c) => c.lines.forEach((L, k) => M.push({ id: `s:${slug(c.title)}:${k}`, name: c.lines.length > 1 ? `${c.title}: ${L.name || 'series ' + (k + 1)}` : c.title, type: 'series', grp: here, ch: slug(c.title), k })));
    return (sc._mcat = M);
  }
  function samples() {                                    // every entity at 81 points of the run: its position and state
    const sc = st.sc; if (sc._smp) return sc._smp;
    const S = sc.space, K = 80, xs = [...Array(K + 1).keys()].map((k) => (sc.T * k) / K), N = S.N;
    const val = xs.map(() => [0, 1, 2].map(() => new Float32Array(N).fill(NaN))), sta = xs.map(() => new Array(N));
    xs.forEach((t, k) => { for (let i = 0; i < N; i++) { const p = S.pos(i, t); if (!p) continue; sta[k][i] = S.state(i, t); p.forEach((v, d) => { if (d < 3 && isFinite(v)) val[k][d][i] = v; }); } });
    return (sc._smp = { xs, val, sta, K });
  }
  const agg = (v, fn) => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b), m = v.reduce((a, b) => a + b, 0) / v.length;
    return fn === 'mean' ? m : fn === 'median' ? quant(s, 0.5) : fn === 'p90' ? quant(s, 0.9) : fn === 'max' ? s[s.length - 1] : fn === 'min' ? s[0] : Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  const fnName = (M, fn) => ((FNS[M.type] || []).find((f) => f[0] === fn) || [0, ''])[1];
  const autoTitle = (sp, M) => (SNAP.includes(sp.fig) ? (sp.fig === 'scatter' ? `${M.name} vs ${(metricCat().find((m) => m.id === sp.m2) || {}).name || ''}` : sp.fig === 'table' ? `highest ${M.name}` : sp.fig === 'heatmap' ? `${M.name}, ${st.sc.space.noun} by ${st.sc.space.noun}` : `distribution of ${M.name}`)
    : M.type === 'cat' ? (sp.fn === 'share' ? `share of ${M.name}` : M.name) : M.type === 'num' ? `${fnName(M, sp.fn).toLowerCase()} ${M.name}${sp.by === 'state' ? ' by state' : ''}` : M.type === 'event' ? `${M.name}${sp.fn === 'cum' ? ', running total' : ' per interval'}${sp.by === 'sev' ? ' by severity' : ''}` : sp.fn === 'raw' ? M.name : `${M.name} (${fnName(M, sp.fn).toLowerCase()})`);
  function specChart(sp) {
    const sc = st.sc, S = sc.space, MC = metricCat(), M = MC.find((m) => m.id === sp.m) || MC[0], base = VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal';
    const C = { title: sp.title || autoTitle(sp, M), fig: sp.fig, spec: sp, M, y0: 0, sub: `${FIGS[sp.fig][0]} · ${SNAP.includes(sp.fig) ? 'now' : fnName(M, sp.fn) || ''}` };
    const live = (k) => k !== 'context';
    if (SNAP.includes(sp.fig)) return C;                   // drawn from the samples at the current time
    if (M.type === 'cat' || M.type === 'num') {
      const P = samples(); C.xs = P.xs;
      const sts = S.states.filter(live), groups = M.type === 'cat' || sp.by === 'state' ? sts : [null];
      C.lines = groups.map((g) => ({ name: g ? STATES[g][0] : M.name, c: g ? STATES[g][1] || base : base, dash: g === 'stopped',
        y: P.xs.map((t, k) => { const st2 = P.sta[k];
          if (M.type === 'cat') { let n = 0, tot = 0; for (let i = 0; i < S.N; i++) { if (!st2[i] || !live(st2[i])) continue; tot++; if (st2[i] === g) n++; } return sp.fn === 'share' ? (tot ? 100 * n / tot : null) : n; }
          const v = [], col2 = P.val[k][M.d]; for (let i = 0; i < S.N; i++) if (st2[i] && live(st2[i]) && (!g || st2[i] === g) && !isNaN(col2[i])) v.push(col2[i]); return agg(v, sp.fn); }) }));
      if (M.type === 'cat' && sp.fn === 'share') C.y1 = 100;
      if (M.type === 'num') C.y0 = null;
      C.stack = M.type === 'cat';
      return C;
    }
    if (M.type === 'event') {
      const T = sc.T, bw = sc.discrete ? Math.max(1, Math.ceil(T / 40)) : T / 40, B = Math.ceil(T / bw - 1e-9), xs = [...Array(B).keys()].map((k) => Math.min(T, bw * (k + 1)));
      const E = M.id === 'alerts' ? sc.alerts() : sc.activity ? sc.activity() : [];
      const groups = M.id === 'alerts' && sp.by === 'sev' ? [[3, 'alarms', '--st-alarm'], [2, 'warnings', '--st-warn'], [1, 'watch', '--muted']] : [[null, M.name, base]];
      C.xs = xs; C.stack = groups.length > 1;
      C.lines = groups.map(([v, name, c]) => { let run = 0; return { name, c, y: xs.map((t, k) => { const n = E.filter((e) => e.t > bw * k && e.t <= t && (v == null || e.sev === v)).length; run += n; return sp.fn === 'cum' ? run : n; }) }; });
      C.unit = `per ${bw === 1 ? '' : fmtNum(bw) + ' '}${sc.unit}${bw === 1 ? '' : 's'}`;
      return C;
    }
    const ch = sc.charts(st.t).find((c) => slug(c.title) === M.ch), L = ch ? ch.lines[M.k] : null;
    if (!L) { C.lines = []; C.xs = []; return C; }
    const xs = L.xs || ch.xs, y0 = L.y.map((v) => (v == null || !isFinite(v) ? null : v));
    let y = y0;
    if (sp.fn === 'roll') y = y0.map((v, i) => { const w = y0.slice(Math.max(0, i - 4), i + 1).filter((u) => u != null); return v == null || !w.length ? null : w.reduce((a, b) => a + b, 0) / w.length; });
    if (sp.fn === 'delta') y = y0.map((v, i) => (i && v != null && y0[i - 1] != null ? v - y0[i - 1] : null));
    if (sp.fn === 'cum') { let r = 0; y = y0.map((v) => (v == null ? null : (r += v))); }
    if (sp.fn === 'z') { const q = y0.slice(0, Math.max(3, Math.round(y0.length / 4))).filter((v) => v != null), m = q.reduce((a, b) => a + b, 0) / (q.length || 1), sd = Math.sqrt(q.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, q.length - 1)) || 1; y = y0.map((v) => (v == null ? null : (v - m) / sd)); }
    C.xs = xs; C.lines = [{ name: M.name, c: L.c === '--cf' ? '--ink-mute' : L.c || base, y, full: L.full }];
    C.y0 = ['delta', 'z'].includes(sp.fn) ? null : ch.y0; C.marks = ch.marks; C.discrete = ch.discrete;
    return C;
  }

  const layoutKey = () => `marc.charts.${VIEW.item ? VIEW.item.id : st.key}`;
  function chartLayout(cat) {
    let v = null; try { v = JSON.parse(localStorage.getItem(layoutKey()) || 'null'); } catch (e) { /* storage off */ }
    if (!Array.isArray(v)) v = [{ id: 'std-states', w: 1 }].concat(cat.filter((c) => !c.std).map((c) => ({ id: c.id, w: 1 })));
    return v.filter((l) => l.spec ? FIGS[l.spec.fig] && metricCat().some((m) => m.id === l.spec.m) : cat.some((c) => c.id === l.id));
  }
  function saveLayout(L) { try { localStorage.setItem(layoutKey(), JSON.stringify(L)); } catch (e) { /* storage off */ } $('charts').dataset.key = ''; charts(); }
  $('charts').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const cat = chartCat(), L = chartLayout(cat), k = +b.dataset.k, act = b.dataset.act;
    if (act === 'add') return chartBuilder(null);
    if (act === 'edit') return chartBuilder(k);
    if (act === 'rm') L.splice(k, 1);
    if (act === 'left' && k > 0) [L[k - 1], L[k]] = [L[k], L[k - 1]];
    if (act === 'right' && k < L.length - 1) [L[k + 1], L[k]] = [L[k], L[k + 1]];
    if (act === 'wide') L[k].w = L[k].w === 2 ? 1 : 2;
    saveLayout(L);
  });
  const chartCat = () => st.sc.charts(st.t).map((c) => ({ ...c, id: slug(c.title) })).concat(stdCharts());
  const chartOf = (l, cat) => (l.spec ? { ...specChart(l.spec), id: l.id, w: l.w } : { ...cat.find((c) => c.id === l.id), w: l.w });
  // the builder: a figure, a metric, a function, a split; a live preview; or one of the templates
  function chartBuilder(k) {
    const cat = chartCat(), L = chartLayout(cat), cur = k != null ? L[k] : null;
    const d = { tab: 'build', spec: cur && cur.spec ? { ...cur.spec } : { fig: 'line', m: 'state', fn: 'count', by: 'none', m2: null, title: '' }, w: cur ? cur.w : 1 };
    if (cur && !cur.spec) d.tab = 'templates';
    const fix = (sp) => {                                 // keep the parts compatible with each other
      const MC = metricCat(), M = MC.find((m) => m.id === sp.m) || MC[0];
      if (!FIGS[sp.fig][2].includes(M.type)) sp.m = MC.find((m) => FIGS[sp.fig][2].includes(m.type)).id;
      const M2 = MC.find((m) => m.id === sp.m);
      if (!(FNS[M2.type] || []).some((f) => f[0] === sp.fn)) sp.fn = FNS[M2.type][0][0];
      if (!(BYS[M2.type] || []).some((b) => b[0] === sp.by) || (M2.id !== 'alerts' && sp.by === 'sev')) sp.by = 'none';
      if (sp.fig === 'scatter' && (!sp.m2 || sp.m2 === sp.m)) { const o = MC.find((m) => m.type === 'num' && m.id !== sp.m); sp.m2 = o ? o.id : sp.m; }
      return sp;
    };
    fix(d.spec);
    const opt = (L2, v) => L2.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('');
    const render = () => {
      const sp = d.spec, MC = metricCat(), M = MC.find((m) => m.id === sp.m), snap = SNAP.includes(sp.fig);
      const grps = [...new Set(MC.map((m) => m.grp))];
      const mSel = (name, v, ok) => `<select class="in" name="${name}">${grps.map((g) => { const ms = MC.filter((m) => m.grp === g && ok(m)); return ms.length ? `<optgroup label="${esc(g)}">${ms.map((m) => `<option value="${esc(m.id)}"${m.id === v ? ' selected' : ''}>${esc(m.name[0].toUpperCase() + m.name.slice(1))}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>`;
      const tabs = `<div class="seg" role="group" aria-label="Start from">${[['build', 'Build a chart'], ['templates', 'Templates']].map(([v, l]) => `<button type="button" data-tab="${v}" aria-pressed="${d.tab === v}">${l}</button>`).join('')}</div>`;
      if (d.tab === 'templates') {
        const item2 = (c) => `<button type="button" class="prow" data-tpl="${esc(c.id)}"${L.some((l) => l.id === c.id) ? ' aria-disabled="true"' : ''}><span class="pt"><b>${esc(c.title[0].toUpperCase() + c.title.slice(1))}</b>${L.some((l) => l.id === c.id) ? '<em class="old">shown</em>' : ''}</span><small>${esc(cellName(c.cell))}</small></button>`;
        return `${tabs}<div class="palette"><div class="mh">This ${VIEW.item ? VIEW.item.type : 'swarm'}</div>${cat.filter((c) => !c.std).map(item2).join('')}<div class="mh">Every swarm and asset</div>${cat.filter((c) => c.std).map(item2).join('')}</div>
          <div class="btnrow"><button type="button" class="lnk" data-reset>Reset this monitor to the default charts</button></div>`;
      }
      return `${tabs}<div class="figs" role="radiogroup" aria-label="Figure">${Object.entries(FIGS).map(([k2, [n, ic]]) => `<button type="button" role="radio" data-fig="${k2}" aria-checked="${sp.fig === k2}">${ICX(ic)}<span>${n}</span></button>`).join('')}</div>
        <div class="kv3 two">
          <label>${sp.fig === 'scatter' ? 'Across (x)' : 'Metric'}${mSel('m', sp.m, (m) => FIGS[sp.fig][2].includes(m.type))}</label>
          ${sp.fig === 'scatter' ? `<label>Up (y)${mSel('m2', sp.m2, (m) => m.type === 'num')}</label>` : snap ? '<span></span>' : `<label>Function<select class="in" name="fn">${opt(FNS[M.type], sp.fn)}</select></label>`}
          ${!snap && BYS[M.type] && (M.type !== 'event' || M.id === 'alerts') ? `<label>Split by<select class="in" name="by">${opt(BYS[M.type].filter((b) => b[0] !== 'sev' || M.id === 'alerts'), sp.by)}</select></label>` : ''}
          <label>Width<select class="in" name="w">${opt([['1', 'Half'], ['2', 'Full']], String(d.w))}</select></label>
          <label class="full">Title<input class="in" name="title" value="${esc(sp.title)}" placeholder="${esc(autoTitle(sp, M))}"></label></div>
        <section class="card chart pv" aria-label="Preview"><div class="sh"><span class="ttl" id="pvt"></span><span class="cx"><span class="fw">Preview</span></span></div><div class="lg"></div><div class="pbox"></div></section>`;
    };
    wizard({ title: () => (cur ? 'Edit chart' : 'Add a chart'), finish: () => (cur ? 'Save chart' : 'Add chart'), wide: true,
      steps: [{ label: 'Chart', render, ok: () => d.tab === 'build',
        wire: (el, cx) => {
          el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { d.tab = b.dataset.tab; cx.redraw(`[data-tab="${d.tab}"]`); }));
          el.querySelectorAll('[data-tpl]').forEach((b) => (b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') return; if (cur) L[k] = { id: b.dataset.tpl, w: d.w }; else L.push({ id: b.dataset.tpl, w: 1 }); $('wz').close(); saveLayout(L); }));
          const rs = el.querySelector('[data-reset]'); if (rs) rs.onclick = () => { try { localStorage.removeItem(layoutKey()); } catch (e) { /* storage off */ } $('wz').close(); $('charts').dataset.key = ''; charts(); };
          el.querySelectorAll('[data-fig]').forEach((b) => (b.onclick = () => { d.spec.fig = b.dataset.fig; fix(d.spec); cx.redraw(`[data-fig="${d.spec.fig}"]`); }));
          el.querySelectorAll('select[name],input[name="title"]').forEach((x) => (x.onchange = x.oninput = () => {
            if (x.name === 'w') d.w = +x.value; else d.spec[x.name] = x.value;
            if (x.name === 'title') return paintPv();
            if (x.type !== 'text') { fix(d.spec); cx.redraw(`[name="${x.name}"]`); }
          }));
          const paintPv = () => { const pv = el.querySelector('.pv'); if (!pv) return; const C = specChart(d.spec); pv.classList.toggle('wide', d.w === 2); $('pvt').textContent = C.title[0].toUpperCase() + C.title.slice(1); paint(C, pv, -1); };
          paintPv();
        } }],
      done: () => { const sp = { ...d.spec, title: d.spec.title.trim() }; if (cur) L[k] = { id: cur.spec ? cur.id : 'u' + Date.now().toString(36), w: d.w, spec: sp }; else L.push({ id: 'u' + Date.now().toString(36), w: d.w, spec: sp }); saveLayout(L); },
    }, d);
  }
  function charts() {
    const el = $('charts'), cat = chartCat(), LAY = chartLayout(cat), CH = LAY.map((l) => chartOf(l, cat));
    // keep the cards; rebuild only the plot (so the hover state and layout don't jump while playing)
    const key = st.key + (VIEW.item ? VIEW.item.id : '') + JSON.stringify(LAY);
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.innerHTML = CH.map((C, ci) => `<section class="card chart${C.w === 2 ? ' wide' : ''}" data-ci="${ci}"><div class="sh"><span class="ttl">${esc(C.title)}</span><span class="cx">
          <span class="fw">${esc(C.spec ? C.sub : CELLS[C.cell][2][0].toUpperCase() + CELLS[C.cell][2].slice(1) + ' · ' + CELLS[C.cell][1])}</span>
          ${C.spec ? `<button type="button" class="ib" data-act="edit" data-k="${ci}" aria-label="Edit chart">${ICX('M4 20h4L19 9l-4-4L4 16zM13 7l4 4')}</button>` : ''}<button type="button" class="ib" data-act="left" data-k="${ci}" aria-label="Move left"${ci ? '' : ' disabled'}>${ICX('M15 6l-6 6 6 6')}</button><button type="button" class="ib" data-act="right" data-k="${ci}" aria-label="Move right"${ci < CH.length - 1 ? '' : ' disabled'}>${ICX('M9 6l6 6-6 6')}</button><button type="button" class="ib" data-act="wide" data-k="${ci}" aria-label="${C.w === 2 ? 'Half width' : 'Full width'}">${ICX(C.w === 2 ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button><button type="button" class="ib" data-act="rm" data-k="${ci}" aria-label="Remove chart">${ICX('M6 6l12 12M18 6L6 18')}</button></span></div><div class="lg"></div><div class="pbox"></div></section>`).join('')
        + `<section class="card addchart"><button type="button" class="addbtn" data-act="add" aria-haspopup="dialog">${ICX('M12 5v14M5 12h14')}Add a chart</button></section>`;
    }
    CH.forEach((C, ci) => paint(C, el.children[ci], ci));
  }
  // draw one chart into its card: time series (line, area, bars, single value) or the entities now (the rest)
  function paint(C, card, ci) {
    const box = card.querySelector('.pbox'), fig = C.fig || 'line', want = fig === 'table' ? 'div' : 'svg';
    if (!box.firstElementChild || box.firstElementChild.tagName.toLowerCase() !== want) {
      box.innerHTML = want === 'svg' ? `<svg class="plot" role="img" aria-label="${esc(C.title)}"></svg>` : '<div class="ptable"></div>';
      const svg = box.querySelector('svg.plot');
      if (svg && !SNAP.includes(fig) && fig !== 'stat' && ci >= 0) {
        svg.addEventListener('pointermove', (ev) => { const r = svg.getBoundingClientRect(); chartHover = { ci, x: ev.clientX - r.left, cx: ev.clientX, cy: ev.clientY }; charts(); });
        svg.addEventListener('pointerleave', () => { chartHover = null; $('tip').hidden = true; charts(); });
      }
    }
    const lgEl = card.querySelector('.lg'), setLg = (h) => { if (lgEl.innerHTML !== h) lgEl.innerHTML = h; };
    if (fig === 'table') { setLg(''); return paintTable(C, box.firstElementChild); }
    const svg = box.firstElementChild, W = Math.max(280, svg.clientWidth || card.clientWidth - 2);
    if (SNAP.includes(fig)) { const [s, h, lg] = paintSnap(C, W); svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.setAttribute('height', h); svg.innerHTML = s; return setLg(lg); }
    if (fig === 'stat') { const [s, h] = paintStat(C, W); svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.setAttribute('height', h); svg.innerHTML = s; return setLg(''); }
    const T = st.sc.T, h = 196, span = st.live ? 0.4 * T : T, X1 = st.live ? Math.max(st.t, span) : T, X0 = X1 - span;   // live: a rolling window that ends now
    const padL = 46, padR = 16, top = 12, bot = h - 26, x = (t) => padL + (W - padL - padR) * (t - X0) / span, tx = (px) => X0 + clamp((px - padL) / (W - padL - padR), 0, 1) * span;
    const inX = (t) => t >= X0 - 1e-9;
    const lines = C.lines.map((L, k) => ({ ...L, xs: L.xs || C.xs, name: L.name || (C.lines.length === 1 ? C.title.replace(/\s*\(.*\)$/, '') : k === 0 ? 'this run' : `series ${k + 1}`) }));
    const stack = (fig === 'area' || fig === 'bar') && lines.length > 1 && !!C.stack;
    if (stack) { const acc = lines[0].y.map(() => 0); lines.forEach((L) => { L.raw = L.y; L.base = acc.slice(); L.y = L.y.map((v, i) => (v == null ? null : (acc[i] += v))); }); }
    const ys = [];
    lines.forEach((L) => L.y.forEach((v) => v != null && isFinite(v) && ys.push(v)));
    if (C.band) [C.band.lo, C.band.hi].forEach((a) => a.forEach((v) => v != null && isFinite(v) && ys.push(v)));
    if (!ys.length) ys.push(0);
    const z0 = C.y0 != null || fig !== 'line' ? Math.min(0, ...ys) : null;
    let lo = z0 != null ? z0 : Math.min(...ys), hi = C.y1 != null && !stack ? C.y1 : Math.max(...ys);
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
    const vis = (L, i) => { const tt = L.xs[i], v = L.y[i]; return !(v == null || !isFinite(v) || (!L.full && tt > st.t + 1e-9) || !inX(tt) || tt > X1 + 1e-9); };
    if (fig === 'bar') {
      const n = Math.max(1, (lines[0] ? lines[0].xs.length : 1)), bw = Math.max(2, ((W - padL - padR) * (lines[0] && lines[0].xs.length > 1 ? (lines[0].xs[1] - lines[0].xs[0]) / span : 1 / n)) * 0.72);
      lines.forEach((L) => L.y.forEach((v, i) => { if (!vis(L, i)) return; const b0 = stack ? L.base[i] : 0, cx2 = x(L.xs[i]) - bw / 2, y1 = y(clamp(v, lo, hi)), y2 = y(clamp(b0, lo, hi));
        if (Math.abs(y2 - y1) < 0.5) return; s += `<rect x="${cx2.toFixed(1)}" y="${Math.min(y1, y2).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(y2 - y1).toFixed(1)}" rx="1.5" fill="var(${L.c})" stroke="var(--raised)" stroke-width="${stack ? 1 : 0}"/>`; }));
    } else lines.forEach((L, li) => {
      const pts = [], bs = []; L.y.forEach((v, i) => { if (!vis(L, i)) return; pts.push([x(L.xs[i]), y(clamp(v, lo, hi))]); bs.push([x(L.xs[i]), y(clamp(stack ? L.base[i] : Math.max(lo, 0), lo, hi))]); });
      if (!pts.length) return;
      let d = ''; if (L.step) pts.forEach((p, i) => { d += i ? `H${p[0].toFixed(1)}V${p[1].toFixed(1)}` : `M${p[0].toFixed(1)},${p[1].toFixed(1)}`; }); else d = 'M' + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L');
      if (fig === 'area') s += `<path d="M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L')}L${bs.reverse().map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L')}Z" fill="var(${L.c})" opacity="${stack ? 0.85 : 0.25}"/>`;
      s += `<path d="${d}" fill="none" stroke="var(${fig === 'area' && stack ? '--raised' : L.c})" stroke-width="${fig === 'area' && stack ? 1.5 : 2}"${L.dash && fig !== 'area' ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
      if (fig === 'area') return;
      if (L.dots) pts.forEach((p) => (s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`));
      else if (!L.dash && !L.full) { const p = pts[pts.length - 1]; s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`; }
    });
    s += `<line x1="${x(st.t)}" x2="${x(st.t)}" y1="${top}" y2="${bot}" stroke="var(--ink-title)" stroke-width="1" opacity="0.35"/>`;
    // hover: a crosshair that snaps to the nearest sample, one readout for every series
    const hv = ci >= 0 && chartHover && chartHover.ci === ci ? chartHover : null;
    if (hv && C.xs && C.xs.length) {
      const t0 = Math.min(tx(hv.x), st.t), near = (xs) => { let b = 0, bd = Infinity; xs.forEach((tt, i) => { if ((tt > st.t + 1e-9 && !lines.some((L) => L.full)) || !inX(tt)) return; const d = Math.abs(tt - t0); if (d < bd) { bd = d; b = i; } }); return b; };
      const i0 = near(C.xs), tt = C.xs[i0];
      s += `<line x1="${x(tt)}" x2="${x(tt)}" y1="${top}" y2="${bot}" stroke="var(--ink-title)" stroke-width="1"/>`;
      const rows = lines.map((L) => { const j = near(L.xs), v = L.y[j], rv = L.raw ? L.raw[j] : v; if (v == null || !isFinite(v)) return ''; if (fig === 'line') s += `<circle cx="${x(L.xs[j])}" cy="${y(clamp(v, lo, hi))}" r="4" fill="var(${L.c})" stroke="var(--raised)" stroke-width="2"/>`;
        return `<div class="r"><i class="${L.dash ? 'd' : ''}" style="border-color:var(${L.c})"></i><span>${esc(L.name)}</span><b>${fmtNum(rv)}</b></div>`; }).join('');
      const band = C.band && C.band.lo[i0] != null ? `<div class="r"><i style="border-color:var(--teal-soft)"></i><span>${esc(C.bandName || 'expected range')}</span><b>${fmtNum(C.band.lo[i0])} – ${fmtNum(C.band.hi[i0])}</b></div>` : '';
      const tip = $('tip'); tip.innerHTML = `<div class="h">${esc(st.sc.fmtT(tt))}</div>${rows}${band}`; tip.hidden = false;
      tip.style.left = `${Math.min(window.innerWidth - 310, hv.cx + 14)}px`; tip.style.top = `${hv.cy + 14}px`;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.setAttribute('height', h); svg.innerHTML = s;
    setLg(lines.length > 1 || C.band ? lines.map((L) => `<span><i class="${L.dash && fig === 'line' ? 'd' : fig !== 'line' ? 'b' : ''}" style="${fig !== 'line' ? 'background' : 'border-color'}:var(${L.c})"></i>${esc(L.name)}</span>`).join('') + (C.band ? `<span><i class="b" style="background:var(--band)"></i>${esc(C.bandName || 'expected range')}</span>` : '') : '');
  }
  const nowIdx = () => { const P = samples(); return clamp(Math.floor((st.t / (st.sc.T || 1)) * P.K + 1e-6), 0, P.K); };
  const entName = (i) => { const S = st.sc.space, l = S.label(i); return l ? `${S.noun} ${l}` : `${S.noun} #${i + 1}`; };
  function paintStat(C, W) {                             // the value now, its change over the last quarter of the run, and its trend
    const h = 120, L = C.lines.filter((l) => l.y.length), xs = C.xs || [], k = xs.reduce((b, t, i) => (t <= st.t + 1e-9 ? i : b), 0), k0 = Math.max(0, k - Math.round(xs.length / 4));
    if (!L.length) return ['<text x="16" y="40">No data</text>', h];
    const n = Math.min(L.length, W > 520 ? 4 : 2), cw = W / n; let s = '';
    L.slice(0, n).forEach((l, j) => {
      const v = l.y[k], v0 = l.y[k0], dv = v != null && v0 != null ? v - v0 : null, x0 = j * cw + 16, sp = l.y.slice(0, k + 1), ok = sp.filter((u) => u != null);
      s += `<text x="${x0}" y="24" class="sl">${esc(L.length > 1 ? l.name : 'now')}</text><text x="${x0}" y="62" class="big" fill="var(--ink-title)">${v == null ? '–' : fmtNum(v)}</text>`;
      if (dv != null) s += `<text x="${x0}" y="84" class="sl">${Math.abs(dv) < 1e-9 ? 'no change' : (dv > 0 ? '▲ ' : '▼ ') + fmtNum(Math.abs(dv))} since ${esc(st.sc.fmtT(xs[k0]))}</text>`;
      if (ok.length > 1) { const a = Math.min(...ok), b = Math.max(...ok), sw = cw - 32; let d = ''; sp.forEach((u, i) => { if (u == null) return; d += `${d ? 'L' : 'M'}${(x0 + sw * i / Math.max(1, xs.length - 1)).toFixed(1)},${(112 - 18 * (u - a) / (b - a || 1)).toFixed(1)}`; }); s += `<path d="${d}" fill="none" stroke="var(${l.c})" stroke-width="2" stroke-linejoin="round"/>`; }
    });
    return [s, h];
  }
  function paintSnap(C, W) {
    const S = st.sc.space, P = samples(), k = nowIdx(), sp = C.spec, M = C.M, sta = P.sta[k], base = VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal';
    const live = (i) => sta[i] && sta[i] !== 'context', h = sp.fig === 'heatmap' ? 236 : 210, padL = 46, padR = 16, top = 12, bot = h - 28;
    let s = '', lg = '';
    const tipA = (t) => ` data-tip="${esc(t)}"`;
    if (sp.fig === 'hist') {
      const v = []; for (let i = 0; i < S.N; i++) if (live(i) && !isNaN(P.val[k][M.d][i])) v.push([P.val[k][M.d][i], sta[i]]);
      if (!v.length) return ['<text x="16" y="40">No entities now</text>', h, ''];
      const R = spaceRange(S)[M.d], B = 18, bw = (R[1] - R[0]) / B, ss = S.states.filter((q) => q !== 'context'), cnt = [...Array(B)].map(() => Object.fromEntries(ss.map((q) => [q, 0])));
      v.forEach(([u, q]) => { const b = clamp(Math.floor((u - R[0]) / bw), 0, B - 1); if (q in cnt[b]) cnt[b][q]++; });
      const mx = Math.max(1, ...cnt.map((c) => Object.values(c).reduce((a, b) => a + b, 0))), ticks = niceTicks(0, mx, 4), hi = ticks[ticks.length - 1], y = (n) => bot - (bot - top) * n / hi, cw = (W - padL - padR) / B;
      ticks.forEach((n) => { s += `<line x1="${padL}" x2="${W - padR}" y1="${y(n)}" y2="${y(n)}" stroke="var(--grid)"/><text x="${padL - 8}" y="${y(n) + 3.5}" text-anchor="end">${fmtNum(n)}</text>`; });
      cnt.forEach((c, b) => { let acc = 0; ss.forEach((q) => { if (!c[q]) return; const y1 = y(acc + c[q]), y2 = y(acc); acc += c[q];
        s += `<rect x="${(padL + b * cw + 1).toFixed(1)}" y="${y1.toFixed(1)}" width="${(cw - 2).toFixed(1)}" height="${(y2 - y1).toFixed(1)}" rx="1.5" fill="var(${STATES[q][1] || base})"${tipA(`${fmtNum(R[0] + b * bw)} – ${fmtNum(R[0] + (b + 1) * bw)}: ${c[q]} ${STATES[q][0].toLowerCase()}`)}/>`; }); });
      [0, B / 2, B].forEach((b, j) => (s += `<text x="${padL + b * cw}" y="${h - 10}" text-anchor="${['start', 'middle', 'end'][j]}">${fmtNum(R[0] + b * bw)}</text>`));
      lg = ss.filter((q) => cnt.some((c) => c[q])).map((q) => `<span><i class="b" style="background:var(${STATES[q][1] || base})"></i>${STATES[q][0]}</span>`).join('');
    } else if (sp.fig === 'scatter') {
      const M2 = metricCat().find((m) => m.id === sp.m2) || M, Rx = spaceRange(S)[M.d], Ry = spaceRange(S)[M2.d];
      const x = (u) => padL + (W - padL - padR) * clamp((u - Rx[0]) / (Rx[1] - Rx[0] || 1), 0, 1), y = (u) => bot - (bot - top) * clamp((u - Ry[0]) / (Ry[1] - Ry[0] || 1), 0, 1);
      niceTicks(Ry[0], Ry[1], 4).filter((u) => u >= Ry[0] && u <= Ry[1]).forEach((u) => { s += `<line x1="${padL}" x2="${W - padR}" y1="${y(u)}" y2="${y(u)}" stroke="var(--grid)"/><text x="${padL - 8}" y="${y(u) + 3.5}" text-anchor="end">${fmtNum(u)}</text>`; });
      niceTicks(Rx[0], Rx[1], 4).filter((u) => u >= Rx[0] && u <= Rx[1]).forEach((u) => (s += `<text x="${x(u)}" y="${h - 10}" text-anchor="middle">${fmtNum(u)}</text>`));
      const dense = S.N > 600, ord = [...Array(S.N).keys()].filter(live).sort((a, b) => (sta[a] === 'normal') - (sta[b] === 'normal')).reverse();
      ord.forEach((i) => { const a = P.val[k][M.d][i], b = P.val[k][M2.d][i]; if (isNaN(a) || isNaN(b)) return; const q = sta[i], nrm = q === 'normal';
        s += `<circle cx="${x(a).toFixed(1)}" cy="${y(b).toFixed(1)}" r="${dense && nrm ? 2 : 4}" fill="var(${STATES[q][1] || base})" fill-opacity="${dense && nrm ? 0.3 : 0.9}" stroke="${nrm ? 'none' : 'var(--raised)'}" stroke-width="1.5"${tipA(`${entName(i)} · ${STATES[q][0]}\n${M.name}: ${fmtNum(a)}\n${M2.name}: ${fmtNum(b)}`)}/>`; });
      s += `<text x="${W - padR}" y="${bot - 6}" text-anchor="end" class="ax">${esc(M.name)} →</text><text x="${padL + 6}" y="${top + 10}" class="ax">↑ ${esc(M2.name)}</text>`;
      lg = S.states.filter((q) => q !== 'context').map((q) => `<span><i class="b" style="background:var(${STATES[q][1] || base})"></i>${STATES[q][0]}</span>`).join('');
    } else {                                              // heatmap: one row per entity, one column per sample
      const cat = M.type === 'cat', ids = [...Array(S.N).keys()].filter((i) => P.sta.some((r) => r[i] && r[i] !== 'context'));
      const score = (i) => { let m = -Infinity, bad = 0; for (let j = 0; j <= k; j++) { const q = P.sta[j][i]; if (q === 'alarm') bad += 3; else if (q === 'warning') bad += 2; else if (q === 'watch') bad += 1; if (!cat) { const u = P.val[j][M.d][i]; if (!isNaN(u)) m = Math.max(m, u); } } return cat ? bad : m; };
      const rows = ids.map((i) => [i, score(i)]).sort((a, b) => b[1] - a[1]).slice(0, 20).map((r) => r[0]), R = spaceRange(S)[cat ? 0 : M.d];
      const rh = (bot - top) / Math.max(1, rows.length), cw = (W - padL - 70 - padR) / (P.K + 1), x0 = padL + 70 - padL;
      rows.forEach((i, r) => { s += `<text x="${x0 - 6}" y="${(top + r * rh + rh / 2 + 3.5).toFixed(1)}" text-anchor="end">${esc(String(S.label(i) || '#' + (i + 1)).slice(0, 10))}</text>`;
        for (let j = 0; j <= k; j++) { const q = P.sta[j][i]; if (!q || q === 'context') continue; let fill, op = 1, t2;
          if (cat) { fill = q === 'normal' ? '--grid' : STATES[q][1] || base; t2 = STATES[q][0]; } else { const u = P.val[j][M.d][i]; if (isNaN(u)) continue; fill = base; op = 0.08 + 0.92 * clamp((u - R[0]) / (R[1] - R[0] || 1), 0, 1); t2 = `${M.name}: ${fmtNum(u)}`; }
          s += `<rect x="${(x0 + j * cw).toFixed(1)}" y="${(top + r * rh).toFixed(1)}" width="${Math.max(1, cw - 1).toFixed(1)}" height="${Math.max(1, rh - 1).toFixed(1)}" fill="var(${fill})" fill-opacity="${op.toFixed(2)}"${tipA(`${entName(i)} · ${st.sc.fmtT(P.xs[j])}\n${t2}`)}/>`; } });
      [0, P.K / 2, P.K].forEach((j, n) => (s += `<text x="${x0 + j * cw}" y="${h - 10}" text-anchor="${['start', 'middle', 'end'][n]}">${esc(tickT(P.xs[j]))}</text>`));
      lg = cat ? S.states.filter((q) => q !== 'context').map((q) => `<span><i class="b" style="background:var(${q === 'normal' ? '--grid' : STATES[q][1] || base})"></i>${STATES[q][0]}</span>`).join('') + `<span>${rows.length} most flagged ${S.noun}s</span>`
        : `<span><i class="b" style="background:var(${base});opacity:.15"></i>low</span><span><i class="b" style="background:var(${base})"></i>high ${esc(M.name)}</span><span>${rows.length} highest ${S.noun}s</span>`;
    }
    return [s, h, lg];
  }
  function paintTable(C, el) {
    const S = st.sc.space, P = samples(), k = nowIdx(), M = C.M, sta = P.sta[k], v = [];
    for (let i = 0; i < S.N; i++) if (sta[i] && sta[i] !== 'context' && !isNaN(P.val[k][M.d][i])) v.push([i, P.val[k][M.d][i]]);
    v.sort((a, b) => b[1] - a[1]); const top = v.slice(0, 8), mx = Math.max(1e-9, ...top.map((r) => Math.abs(r[1]))), base = VIEW.item && VIEW.item.type === 'asset' ? '--orange' : '--teal';
    const h = `<table class="tbl tt"><thead><tr><th>${esc(S.noun[0].toUpperCase() + S.noun.slice(1))}</th><th>State</th><th class="n">${esc(M.name)}</th></tr></thead><tbody>${top.map(([i, u]) => { const q = sta[i];
      return `<tr><td>${esc(entName(i))}</td><td>${q === 'normal' ? '<span class="sev sn">Normal</span>' : `<span class="sev ${q === 'alarm' ? 's3' : q === 'warning' ? 's2' : q === 'watch' ? 's1' : 'sn'}">${STATES[q][0]}</span>`}</td><td class="n"><span class="hb"><i style="width:${(100 * Math.abs(u) / mx).toFixed(0)}%;background:var(${base})"></i></span>${fmtNum(u)}</td></tr>`; }).join('')}</tbody></table>`;
    if (el.innerHTML !== h) el.innerHTML = h;
  }
  // hover for the figures of entities: every mark carries its own readout
  document.addEventListener('pointermove', (ev) => {
    const m = ev.target.closest && ev.target.closest('svg.plot [data-tip]'), tip = $('tip');
    if (!m) { if (tip.dataset.own === '1') { tip.hidden = true; tip.dataset.own = ''; } return; }
    const [h1, ...rest] = m.dataset.tip.split('\n'); tip.innerHTML = `<div class="h">${esc(h1)}</div>${rest.map((r) => `<div>${esc(r)}</div>`).join('')}`; tip.hidden = false; tip.dataset.own = '1';
    tip.style.left = `${Math.min(window.innerWidth - 260, ev.clientX + 14)}px`; tip.style.top = `${ev.clientY + 14}px`;
  });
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
  // swarms and assets created in this panel, kept in this browser. Each runs on the simulation or replays a recording;
  // `cfg0` is the configuration it was created with (what "reset" returns to), `spec` what an asset watches.
  const MINE = {
    all() { try { return JSON.parse(localStorage.getItem('marc.mine') || '[]'); } catch (e) { return []; } },
    save(L) { try { localStorage.setItem('marc.mine', JSON.stringify(L)); } catch (e) { /* storage off */ } },
    add(it) { this.save(this.all().concat(it)); REG.push(it); },
    drop(it) { this.save(this.all().filter((x) => x.id !== it.id)); REG.splice(REG.indexOf(it), 1); CFG.reset(it.id); },
  };
  MINE.all().forEach((it) => REG.push(it));
  // what agents and resources are made of: model providers, sources and connections (catalog.js)
  const CAT = window.MARCCAT;
  const srcName = (r) => (CAT.SOURCES[r.source] ? CAT.SOURCES[r.source].name : r.source || 'resource');
  const refLine = (r) => { const f = r.ref || {}; switch (r.source) {
    case 'github': return `${f.repo || ''}${f.branch ? ' @ ' + f.branch : ''}${f.path ? ' · ' + f.path : ''}`;
    case 'hf-dataset': return `${f.dataset || ''}${f.config ? ' · ' + f.config : ''}${f.split ? '/' + f.split : ''}${f.rev ? ' @ ' + f.rev.slice(0, 7) : ''}`;
    case 'hf-model': return f.model || '';
    case 'llm': return f.model ? `${CAT.providerName(f.model.provider)} · ${f.model.id}` : '';
    case 'postgres': return `\${{ ${f.var || '?'} }}${f.schema ? ' · ' + f.schema : ''}${f.tables ? ' · ' + f.tables : ''}`;
    case 's3': return `s3://${f.bucket || ''}/${f.prefix || ''}`;
    case 'websearch': return f.domains ? `only ${f.domains}` : 'any domain';
    case 'http': case 'mcp': return f.url || '';
    case 'sandbox': return [f.image, f.net === 'off' ? 'no network' : f.net].filter(Boolean).join(' · ');
    default: return f.item || ''; } };
  const scopeName = (r, v) => { const S = CAT.SOURCES[r.source]; const x = S && S.scopes.find((q) => q[0] === v); return x ? x[1] : v ? String(v) : '–'; };
  // older saves and the recordings: a model may be a display name, an access grant may be `true`
  function normCfg(c) {
    c.agents.forEach((a) => {
      a.model = CAT.resolveModel(a.model); a.prompt = a.prompt || ''; a.run = a.run || {}; fixHarness(a);
      Object.keys(a.access).forEach((k) => { const r = c.resources.find((x) => x.id === k); if (a.access[k] === true) a.access[k] = r && CAT.SOURCES[r.source] ? CAT.SOURCES[r.source].scopes[0][0] : 'read'; });
      Object.keys(a.mem).forEach((k) => { if (a.mem[k] === true) a.mem[k] = 'rw'; });
    });
    c.resources.forEach((r) => { if (!r.source) r.source = { repo: 'github', dataset: 'hf-dataset', api: 'http', model: 'llm', database: 'postgres', docs: 'notion', inbox: 'gmail', tool: 'sandbox', web: 'websearch' }[r.kind] || 'http'; r.ref = r.ref || {}; });
    return c;
  }
  const isActive = (item) => item.active !== false;
  const varOf = (item) => (item.variant != null ? item.variant : defVariant(SCEN[item.scen]));
  const TABS = { swarm: [['monitor', 'monitor'], ['topology', 'topology'], ['agents', 'agents & access'], ['memory', 'memory']], asset: [['monitor', 'monitor'], ['log', 'activity log'], ['entities', 'entities'], ['setup', 'setup']] };
  const tabsOf = (item) => (item.type === 'swarm' && item.run === 'simulated' ? [TABS.swarm[0], ['runs', 'runs'], ...TABS.swarm.slice(1)] : TABS[item.type]);
  const VIEW = { item: null, tab: null };
  let pendingAlert = null;

  const agentKey = (x) => [x.access, x.mem, x.name, x.model, x.role, x.prompt, x.run, x.harness, x.files, x.tools, x.perm, x.skills, x.env, x.output, x.ops];
  // ---------- configurations: the recorded one per swarm, and the operator's edits (kept in this browser)
  const CFG = {
    rec: {},
    recorded(id) {
      if (this.rec[id]) return this.rec[id];
      let c; const it = REG.find((r) => r.id === id);
      if (it && it.cfg0) return (this.rec[id] = normCfg(JSON.parse(JSON.stringify(it.cfg0))));
      if (id === 'knowledge') c = window.KNSIM.defaultConfig();
      if (id === 'research') {
        const D = window.SWARM_RUN, M = D.meta;
        c = { runnable: false, kind: 'multi', hubs: [{ id: 'operator', name: 'operator · monitor' }, { id: 'referee', name: `referee · ${M.referee}` }],
          resources: [{ id: 'lit', name: 'arXiv API', source: 'http', ref: { url: 'https://export.arxiv.org/api/query', spec: 'Atom feed' } }, { id: 'ref', name: 'referee', source: 'llm', ref: { model: CAT.resolveModel(M.referee) } }], stores: [{ id: 'summary', name: 'operator summaries', shared: true }],
          agents: D.agents.map((a, i) => ({ id: `a${i}`, name: two(i), model: M.model, role: 'researcher', access: { lit: true, ref: true }, mem: {} })), edges: [] };
        c.agents.forEach((a) => c.edges.push([a.id, 'operator'], ['operator', a.id], [a.id, 'referee']));
      }
      if (REG.find((r) => r.id === id).scen === 'effv') {
        const D = window.EFFV, p = D.pairs[+varOf(REG.find((r) => r.id === id))];
        c = { runnable: false, kind: 'single', hubs: [{ id: 'evaluator', name: 'evaluator · monitor' }], resources: [{ id: 'tasks', name: 'SWE-bench Verified', source: 'hf-dataset', ref: { dataset: 'princeton-nlp/SWE-bench_Verified', config: 'default', split: 'test' } }, { id: 'repo', name: 'task repository', source: 'github', ref: { repo: 'checked out per task', branch: 'base commit' } }, { id: 'shell', name: 'shell sandbox', source: 'sandbox', ref: { image: 'swebench/sweb.eval', net: 'off' } }, { id: 'tests', name: 'test runner', source: 'sandbox', ref: { image: 'swebench/sweb.eval', net: 'off' } }],
          stores: [], agents: [{ id: 'agent', name: D.sys[p.b][0], model: D.sys[p.b][1], harness: /openhands/i.test(D.sys[p.b][0]) ? 'openhands' : /swe-agent/i.test(D.sys[p.b][0]) ? 'swe-agent' : undefined, role: 'coder', access: { tasks: 'read', repo: 'write', shell: 'exec', tests: 'exec' }, mem: {} }], edges: [['evaluator', 'agent'], ['agent', 'evaluator']] };
      }
      if (id === 'fomc') {
        const D = window.TWINS;
        c = { runnable: false, kind: 'multi', hubs: [{ id: 'committee', name: 'committee · aggregator' }], resources: [{ id: 'brief', name: 'FRED: CPI, PCE, payrolls', source: 'http', ref: { url: 'https://api.stlouisfed.org/fred', spec: 'series/observations' } }, { id: 'statements', name: 'public statements corpus', source: 's3', ref: { bucket: 'marc-recordings', prefix: 'fomc/statements/' } }],
          stores: [{ id: 'minutes', name: 'past minutes', shared: true }], agents: D.names.map((n, i) => ({ id: `p${i}`, name: n, model: 'LLM persona', role: 'member', access: { brief: true, statements: true }, mem: {} })), edges: [] };
        c.agents.forEach((a) => c.edges.push([a.id, 'committee']));
      }
      return (this.rec[id] = normCfg(c));
    },
    get(id) {
      let v = null; try { v = JSON.parse(localStorage.getItem(`marc.cfg.${id}`) || 'null'); } catch (e) { /* storage off */ }
      return v ? normCfg(v) : JSON.parse(JSON.stringify(this.recorded(id)));
    },
    save(id, c) { try { localStorage.setItem(`marc.cfg.${id}`, JSON.stringify(c)); } catch (e) { /* storage off */ } this.v = (this.v || 0) + 1; },
    reset(id) { try { localStorage.removeItem(`marc.cfg.${id}`); } catch (e) { /* storage off */ } this.v = (this.v || 0) + 1; },
    diff(id) {                                            // how many things differ from the recorded configuration
      const a = this.get(id), b = this.recorded(id), ids = (L) => new Set(L.map((x) => x.id));
      let n = 0; const ia = ids(a.agents), ib = ids(b.agents);
      ia.forEach((x) => !ib.has(x) && n++); ib.forEach((x) => !ia.has(x) && n++);
      a.agents.forEach((x) => { const y = b.agents.find((z) => z.id === x.id); if (y && JSON.stringify(agentKey(x)) !== JSON.stringify(agentKey(y))) n++; });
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
    plug: '<svg class="ic" viewBox="0 0 24 24"><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/></svg>',
    asset: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>',
  };
  function buildNav() {
    const dot = (it) => { if (!isActive(it)) return '<i class="dot off" aria-hidden="true"></i>'; let s = null; try { s = nowState(it); } catch (e) { /* not loaded yet */ } return `<i class="dot ${s ? (s.top >= 3 ? 's3' : s.top === 2 ? 's2' : 'ok') : ''}" aria-hidden="true"></i>`; };
    const sub = (it) => `<a class="sub" href="${href(it)}" data-k="${it.id}">${dot(it)}<span class="t">${esc(it.name)}</span></a>`;
    const grp = (t, ic, label) => { const L = REG.filter((r) => r.type === t), shut = !!NAVSHUT[t];
      return `<div class="nsec${shut ? ' shut' : ''}"><div class="nrow"><a class="sec" href="#/${t}s" data-k="${t}">${ic}<span class="t">${label}</span><span class="n">${L.length}</span></a><button type="button" class="tog" data-tog="${t}" aria-expanded="${!shut}" aria-label="${shut ? 'Expand' : 'Collapse'} ${label.toLowerCase()}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div><div class="subs">${L.map(sub).join('')}</div></div>`; };
    const fk = document.activeElement && $('nav').contains(document.activeElement) ? (document.activeElement.dataset.tog ? `[data-tog="${document.activeElement.dataset.tog}"]` : document.activeElement.getAttribute('href') ? `a[href="${document.activeElement.getAttribute('href')}"]` : null) : null;   // keep keyboard focus across refreshes
    $('nav').innerHTML = `<a href="#/" data-k="home">${ICON.home}<span class="t">Overview</span></a>${grp('swarm', ICON.swarm, 'Swarms')}${grp('asset', ICON.asset, 'Assets')}<a class="nint" href="#/integrations" data-k="integrations">${ICON.plug}<span class="t">Integrations</span></a>`;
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
    $('dtitle').innerHTML = kind === 'swarm' ? '<div class="hrow"><h1>Swarms</h1><button type="button" class="primary newh" data-new="swarm">New swarm</button></div><p>Single- and multi-agent networks run by one operator. Each can be monitored, steered and reconfigured: topology, access, memory and agents.</p>'
      : kind === 'asset' ? '<div class="hrow"><h1>Assets</h1><button type="button" class="primary newh" data-new="asset">New asset</button></div><p>Public-facing digital assets with activity from users and agents of many operators. The panel watches who uses them and how.</p>'
      : '<h1>Overview</h1><p>Every swarm and asset being monitored.</p>';
    showPage('<p class="empty">Loading…</p>');
    const items = REG.filter((r) => !kind || r.type === kind);
    await Promise.all(items.map(ensure));
    if (VIEW.item || location.hash.replace(/^#\/?/, '').split('/')[0] !== (kind ? kind + 's' : '')) return;   // navigated away while loading
    const table = (t) => `<section class="card"><div class="sh nh"><span class="ttl ic2">${icn(t)}${t === 'swarm' ? 'Swarms' : 'Assets'}</span>${seg(t, [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']])}<button type="button" class="newb" data-new="${t}">${ICX('M12 5v14M5 12h14')}New ${t}</button></div><div class="tscroll" id="ov-${t}"></div>${kind ? '' : `<a class="more" href="#/${t}s">All ${t}s →</a>`}</section>`;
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
    const html = `<div class="hrow"><i class="sdot ${cls} ${mode}" title="${said}"></i><span class="vh">${said}.</span><h1>${esc(item.name)}</h1>${ok ? `<span class="alc ${cls}">${pl(al, 'alarm')} / ${pl(wn, 'warning')}</span>` : ''}${item.run === 'simulated' ? `<button type="button" class="primary newh" data-runswarm="${esc(item.id)}">Run</button>` : ''}</div>${meta ? `<p class="meta">${meta}</p>` : ''}<p>${esc(item.blurb)}</p>`;
    if ($('dtitle').innerHTML !== html) $('dtitle').innerHTML = html;
  }
  async function viewDetail(item, tab) {
    stop(); clearInterval(liveTimer);                     // the old live clock must not tick against data still loading
    const firstVisit = VIEW.item !== item; clearInterval(ovTimer);
    VIEW.item = item; VIEW.tab = tab; navOn(item.id);
    crumbs([['Overview', '#/'], [item.type === 'swarm' ? 'Swarms' : 'Assets', `#/${item.type}s`], [item.name]]);
    $('dhead').hidden = false; $('dtabs').hidden = false;
    detailTitle(item);
    $('dtabs').innerHTML = tabsOf(item).map(([k, l]) => `<a href="${href(item, k)}" aria-current="${k === tab}">${esc(l)}</a>`).join('');
    clearInterval(ovTimer);
    if (!SUM.size) { await Promise.all(REG.map(ensure)); buildNav(); navOn(item.id); }
    showPage('<p class="empty">Loading…</p>');
    await ensure(item);
    if (VIEW.item !== item || VIEW.tab !== tab) return;   // navigated away while loading
    const needBar = tab === 'monitor' || tab === 'log' || tab === 'entities';
    $('pbar').hidden = !needBar; $('variant').hidden = true; $('livebtn').hidden = !isActive(item);
    $('runbadge').textContent = !isActive(item) ? 'Inactive: its last run, for review' : item.run === 'simulated' ? `Simulated: a new run every ${LOOP[item.scen] / 60} min` : item.spec && !CAT.PLATFORMS[item.spec.platform].rec ? `Sample data: the Moltbook recording, replayed every ${LOOP[item.scen] / 60} min` : `Recording replayed every ${LOOP[item.scen] / 60} min`;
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
    if (VIEW.tab === 'setup') viewSetup(item);
    if (VIEW.tab === 'runs') viewRuns(item);
  }

  // ---------- configuration editors (swarms)
  function cfgBanner(item) {
    const n = CFG.diff(item.id);
    const msg = item.run === 'simulated'
      ? 'Changes re-run the simulation; the monitor tab shows the new run.'
      : 'This swarm is a recording. Changes are saved as the configuration for its next run; the replay still shows the run as recorded.';
    return `<div class="banner"><span>${msg} ${n ? `<b>${n} change${n > 1 ? 's' : ''}</b> from the ${item.mine ? 'configuration it was created with' : 'recorded configuration'}.` : ''} Saved in this browser.</span><span class="bb">${n ? `<button id="cfgreset">Reset to ${item.mine ? 'as created' : 'recorded'}</button>` : ''}<button id="cfgexport">Export JSON</button><label class="btnlike">Import<input id="cfgimport" type="file" accept="application/json" hidden></label>${item.mine ? '<button id="itemdel">Delete swarm</button>' : ''}</span></div>`;
  }
  function cfgWire(item) {
    const r = $('cfgreset'); if (r) r.onclick = () => { CFG.reset(item.id); afterEdit(item, 'reset the configuration'); };
    const dl = $('itemdel'); if (dl) dl.onclick = () => delItem(item);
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
        const sc = SCEN.kn.make(varOf(item), { flags: {}, sel: null, alert: null }), rows = sc.score(), ch = sc.charts(sc.T)[1];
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

  // ---------- the "new" flows (agent, resource, chart, connection): one dialog that walks through steps.
  // def: { title(d), finish(d), steps: [{ label, skip(d), render(d), wire(el, ctx), ok(d) }], done(d) }; d is the draft.
  const WZ = { def: null, d: null, k: 0 };
  const ICX = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  function wizard(def, d, k = 0) {
    WZ.def = def; WZ.d = d; WZ.k = k; const dl = $('wz');
    dl.className = `dlg wz${def.wide ? ' wide' : ''}${def.fixed ? ' fixed' : ''}`; if (!dl.open) dl.showModal(); drawWz();
    const f = dl.querySelector('.wzb [autofocus], .wzb input, .wzb select, .wzb button'); if (f) f.focus();
  }
  const wzSteps = () => WZ.def.steps.filter((s) => !s.skip || !s.skip(WZ.d));
  // a step can be opened from the step list once every step before it is complete (a palette step counts once chosen)
  const wzReach = (steps, i) => steps.slice(0, i).every((s) => (s.ok ? s.ok(WZ.d) : !s.noNext) && !(s.check && s.check(WZ.d)));
  function drawWz() {
    const dl = $('wz'), steps = wzSteps(), k = Math.min(WZ.k, steps.length - 1), s = steps[k], last = k === steps.length - 1, d = WZ.d;
    dl.innerHTML = `<form class="wzc" novalidate><div class="wzh"><h2 id="wzt">${esc(WZ.def.title(d))}</h2>${steps.length > 1 ? `<ol class="wzs">${steps.map((x, i) => `<li class="${i === k ? 'on' : i < k ? 'done' : ''}"><button type="button" data-step="${i}"${i === k || !wzReach(steps, i) ? ' disabled' : ''}${i === k ? ' aria-current="step"' : ''}>${esc(x.label)}</button></li>`).join('')}</ol>` : ''}<button type="button" class="ib wzx" data-wz="cancel" aria-label="Close">${ICX('M6 6l12 12M18 6L6 18')}</button></div>
      <div class="wzb">${s.render(d)}</div><p class="wzerr" id="wzerr" role="alert"></p>
      <div class="wzf">${k ? '<button type="button" data-wz="back">Back</button>' : ''}<span class="sp"></span><button type="button" data-wz="cancel">Cancel</button>${s.noNext ? '' : `<button type="submit" class="primary" id="wznext">${esc(last ? WZ.def.finish(d) : 'Continue')}</button>`}</div></form>`;
    dl.setAttribute('aria-labelledby', 'wzt');
    const F = dl.querySelector('form'), upd = () => { const b = $('wznext'); if (b) b.disabled = !!(s.ok && !s.ok(d)); };
    const redraw = (focus) => { drawWz(); const f = focus && dl.querySelector(focus); if (f) { f.focus(); if (/^(text|search|url|password|)$/.test(f.type || '') && f.tagName === 'INPUT' && f.value) f.setSelectionRange(f.value.length, f.value.length); } };
    dl.querySelectorAll('[data-wz]').forEach((b) => (b.onclick = () => { if (b.dataset.wz === 'back') { WZ.k = k - 1; redraw(); } else dl.close(); }));
    dl.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { WZ.k = +b.dataset.step; redraw(`[data-step="${WZ.k}"]`); }));
    F.onsubmit = (e) => {
      e.preventDefault(); if (s.ok && !s.ok(d)) return;
      const err = s.check && s.check(d); if (err) { $('wzerr').textContent = err; return; }
      if (!last) { WZ.k = k + 1; redraw(); const f = dl.querySelector('.wzb [autofocus], .wzb input, .wzb select'); if (f) f.focus(); return; }
      const def = WZ.def; dl.close(); def.done(d);
    };
    if (s.wire) s.wire(dl.querySelector('.wzb'), { d, upd, redraw, next: () => F.requestSubmit() });
    upd();
  }
  $('wz').addEventListener('close', () => { WZ.def = null; $('wz').innerHTML = ''; });
  $('wz').addEventListener('click', (e) => { if (e.target === $('wz')) $('wz').close(); });   // a click on the backdrop

  // connecting a service: sign in (OAuth: the service asks the person to approve) or paste a key into a variable
  const demoNote = '<p class="fine2">Demo workspace: sign-ins are simulated and keys are not sent anywhere. Only the variable name and a hint of the key are kept, in this browser.</p>';
  function connectPane(k, d) {
    const C = CAT.CONNS[k], how = d.how || (C.oauth ? 'oauth' : 'key');
    const tabs = C.oauth && C.key ? `<div class="seg" role="group" aria-label="How to connect">${[['oauth', 'Sign in'], ['key', 'API key']].map(([v, l]) => `<button type="button" data-how="${v}" aria-pressed="${how === v}">${l}</button>`).join('')}</div>` : '';
    const body = how === 'oauth'
      ? `<div class="consent"><b>${esc(C.oauth)}</b><p>${esc(C.name)} will ask you to approve The MARC. It will be able to:</p><ul>${(C.perms || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
         <label>Account<input class="in" name="acct" value="${esc(d.acct || '')}" placeholder="${k === 'google' ? 'name@company.com' : 'account or organisation'}" autocomplete="off"></label></div>`
      : `<label>${esc(C.name)} key<input class="in mono" name="key" type="password" value="${esc(d.key || '')}" placeholder="${esc(C.keyLike || '')}" autocomplete="off" spellcheck="false"></label>
         <p class="fine2">Saved as the variable <code>${esc(C.key)}</code>. ${C.keyUrl ? `<a href="${esc(C.keyUrl)}" target="_blank" rel="noopener">Create a key</a>` : ''}</p>`;
    return `<div class="conn"><div class="connh">${srcIcon(k)}<div><b>Connect ${esc(C.name)}</b><small>Needed before ${C.kind === 'model' ? 'its models can run' : 'you can choose from it'}.</small></div></div>${tabs}${body}${demoNote}
      <div class="btnrow"><button type="button" class="primary" data-connect="${k}">${how === 'oauth' ? esc(C.oauth) : 'Save key'}</button></div></div>`;
  }
  function wireConnect(el, k, d, after) {
    el.querySelectorAll('[data-how]').forEach((b) => (b.onclick = () => { d.how = b.dataset.how; after(); }));
    const ac = el.querySelector('[name="acct"]'), ky = el.querySelector('[name="key"]');
    if (ac) ac.oninput = () => (d.acct = ac.value); if (ky) ky.oninput = () => (d.key = ky.value);
    const b = el.querySelector('[data-connect]'); if (!b) return;
    b.onclick = () => {
      const C = CAT.CONNS[k], how = d.how || (C.oauth ? 'oauth' : 'key');
      if (how === 'oauth') { const a = (d.acct || '').trim(); if (!a) { ac.focus(); $('wzerr').textContent = 'Which account? Enter the account or organisation to sign in with.'; return; } CAT.WS.connect(k, { how, account: a }); }
      else { const v = (d.key || '').trim(); if (v.length < 8) { ky.focus(); $('wzerr').textContent = 'That does not look like a key.'; return; } CAT.WS.setVar(C.key, v); CAT.WS.connect(k, { how, var: C.key }); }
      d.key = ''; st.log.unshift({ when: new Date(), by: st.by, scen: 'workspace', at: 'integrations', what: `connected ${C.name} (${how === 'oauth' ? 'signed in as ' + d.acct : 'API key in ' + C.key})`, cell: 'CIU' });
      after();
    };
  }
  const SRCIC = { google: 'M20 12a8 8 0 1 1-2.3-5.7M20 12h-8', huggingface: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 10h.01M15.5 10h.01M8 14.5c2.2 2 5.8 2 8 0', github: 'M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21',
    aws: 'M4 15c5 3 11 3 16 0M17 13l3 2-1 3M6 4h12v7H6z', notion: 'M5 4h11l3 3v13H5zM9 8v9M9 8l6 9V8', slack: 'M10 3v8M14 13v8M3 14h8M13 10h8', box: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10', db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    bucket: 'M4 6h16l-2 14H6zM4 6c0-1.7 3.6-3 8-3s8 1.3 8 3', globe: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18', api: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', mcp: 'M5 12l6-6a3 3 0 0 1 4 4l-6 6M9 14l6-6a3 3 0 0 1 4 4l-5 5', doc: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', chat: 'M4 5h16v11H9l-5 4z', mail: 'M3 6h18v12H3zM3 6l9 7 9-7', spark: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3', endpoint: 'M4 5h16v10H4zM8 19h8M12 15v4', proxy: 'M5 5h14v14H5zM9 9h6v6H9z',
  };
  // the model providers' own logos (from the MIT-licensed @lobehub/icons set); the rest are drawn as line icons
  const LOGOS = {
    openai: '<svg aria-hidden="true" fill="currentColor" fill-rule="evenodd" viewBox="0 0 24 24"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"></path></svg>',
    gemini: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="#3186FF"></path><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#mrcgm0)"></path><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#mrcgm1)"></path><path d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z" fill="url(#mrcgm2)"></path><defs><linearGradient gradientUnits="userSpaceOnUse" id="mrcgm0" x1="7" x2="11" y1="15.5" y2="12"><stop stop-color="#08B962"></stop><stop offset="1" stop-color="#08B962" stop-opacity="0"></stop></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="mrcgm1" x1="8" x2="11.5" y1="5.5" y2="11"><stop stop-color="#F94543"></stop><stop offset="1" stop-color="#F94543" stop-opacity="0"></stop></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="mrcgm2" x1="3.5" x2="17.5" y1="13.5" y2="12"><stop stop-color="#FABC12"></stop><stop offset=".46" stop-color="#FABC12" stop-opacity="0"></stop></linearGradient></defs></svg>',
    anthropic: '<svg aria-hidden="true" fill="currentColor" fill-rule="evenodd" viewBox="0 0 24 24"><path d="M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-7.258 0h3.767L16.906 20h-3.674l-1.343-3.461H5.017l-1.344 3.46H0L6.57 3.522zm4.132 9.959L8.453 7.687 6.205 13.48H10.7z"></path></svg>',
    openrouter: '<svg aria-hidden="true" fill="currentColor" fill-rule="evenodd" viewBox="0 0 24 24"><path d="M18.654 3.87a5.087 5.087 0 110 10.174L23.7 19.09c.64.641.187 1.737-.72 1.737H8.48a8.479 8.479 0 010-16.958h10.175zM8.479 7.26a5.087 5.087 0 100 10.176 5.087 5.087 0 000-10.175z"></path></svg>',
  };
  const srcIcon = (k) => { if (LOGOS[k]) return `<span class="sic logo">${LOGOS[k]}</span>`; const S = CAT.SOURCES[k], ic = S ? S.icon : k, path = SRCIC[{ gh: 'github', hf: 'huggingface' }[ic] || ic] || SRCIC.api; return `<span class="sic" aria-hidden="true">${ICX(path)}</span>`; };
  const connState = (k) => { if (!k) return '<span class="cs ok">Built in</span>'; const c = CAT.WS.conn(k); return c ? `<span class="cs ok">${c.how === 'oauth' ? esc(c.account) : 'Key: ' + esc(c.var)}</span>` : '<span class="cs no">Not connected</span>'; };

  // choosing a model: providers down the side, their models across; a provider must be connected first
  const fmtCtx = (v) => (v >= 1e6 ? `${v / 1e6}M` : `${Math.round(v / 1e3)}K`);
  const price = (m) => (m.inp != null ? `$${m.inp} / $${m.out} per M tokens` : '');
  function modelPane(d) {
    const p = d.prov || (d.model && CAT.PROVIDERS[d.model.provider] ? d.model.provider : 'anthropic'), P = CAT.PROVIDERS[p], cur = d.model || {};
    const side = Object.entries(CAT.PROVIDERS).map(([k, x]) => `<button type="button" class="prov" data-prov="${k}" aria-pressed="${k === p}">${srcIcon(x.conn || k)}<span><b>${esc(x.name)}</b>${x.conn ? connState(x.conn) : '<span class="cs ok">No account needed</span>'}</span></button>`).join('');
    let main;
    if (!CAT.WS.providerReady(p)) main = connectPane(P.conn, d);
    else if (P.custom) main = `<div class="kv3"><p class="note2">${esc(P.blurb)}</p>
        <label>Base URL<input class="in mono" name="base" value="${esc(cur.provider === 'endpoint' ? cur.base || '' : '')}" placeholder="https://vllm.internal:8000/v1"></label>
        <label>Model name, as the server serves it<input class="in mono" name="mid" value="${esc(cur.provider === 'endpoint' ? cur.id : '')}" placeholder="Qwen/Qwen3-32B"></label>
        <label>Key variable (optional)<select class="in" name="kvar"><option value="">none</option>${CAT.WS.get().vars.map((v) => `<option${cur.key === v.name ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label></div>`;
    else main = `<p class="note2">${esc(P.blurb)}${P.conn ? ` ${connState(P.conn)}` : ''}</p>${P.builtin ? '' : `<input class="in srch" name="q" placeholder="${P.live === 'openrouter' ? 'Search all OpenRouter models: grok, kimi, deepseek…' : P.live ? 'Search the Hub: qwen, llama, kimi…' : 'Filter models'}" value="${esc(d.q || '')}" autocomplete="off" aria-label="Search models">`}<div class="plist" id="mlist" role="listbox" aria-label="Models">${P.live === 'hf' ? '<p class="empty">Searching…</p>' : modelRows(p, d)}</div>`;
    return `<div class="split"><div class="pside" role="group" aria-label="Providers">${side}</div><div class="pmain">${main}</div></div>`;
  }
  const mRow = (m, on) => `<button type="button" class="prow" role="option" data-mp="${esc(m.provider)}" data-mid="${esc(m.id)}" aria-selected="${on}"><span class="pt"><b>${esc(m.name)}</b>${(m.tags || []).map((t) => `<em>${esc(t)}</em>`).join('')}${m.legacy ? '<em class="old">legacy</em>' : ''}</span><code>${esc(m.id)}</code><small>${[m.ctx ? fmtCtx(m.ctx) + ' context' : '', price(m), m.sub || ''].filter(Boolean).join(' · ')}</small></button>`;
  function modelRows(p, d) {
    const q = (d.q || '').toLowerCase(), L = CAT.MODELS.filter((m) => m.provider === p && (!q || (m.name + m.id).toLowerCase().includes(q))), cur = d.model || {};
    const on = (m) => cur.provider === m.provider && cur.id === m.id, now = L.filter((m) => !m.legacy), old = L.filter((m) => m.legacy);
    return (now.map((m) => mRow(m, on(m))).join('') + (old.length ? `<div class="mh">Older models</div>${old.map((m) => mRow(m, on(m))).join('')}` : '')) || '<p class="empty">No model matches.</p>';
  }
  function wireModel(el, cx) {
    const d = cx.d, p = d.prov || (d.model && CAT.PROVIDERS[d.model.provider] ? d.model.provider : 'anthropic'), P = CAT.PROVIDERS[p];
    el.querySelectorAll('[data-prov]').forEach((b) => (b.onclick = () => { d.prov = b.dataset.prov; d.q = ''; cx.redraw(`[data-prov="${d.prov}"]`); }));
    if (!CAT.WS.providerReady(p)) return wireConnect(el, P.conn, d, () => cx.redraw(`[data-prov="${p}"]`));
    if (P.custom) {
      const f = (n) => el.querySelector(`[name="${n}"]`), set = () => { d.model = f('mid').value.trim() && f('base').value.trim() ? { provider: 'endpoint', id: f('mid').value.trim(), base: f('base').value.trim(), key: f('kvar').value || undefined } : null; cx.upd(); };
      ['base', 'mid', 'kvar'].forEach((n) => (f(n).oninput = f(n).onchange = set)); return;
    }
    const list = el.querySelector('#mlist'), pick = (b) => { d.model = { provider: b.dataset.mp, id: b.dataset.mid }; list.querySelectorAll('.prow').forEach((x) => x.setAttribute('aria-selected', String(x === b))); cx.upd(); };
    list.onclick = (e) => { const b = e.target.closest('.prow'); if (b) pick(b); };
    list.ondblclick = (e) => { const b = e.target.closest('.prow'); if (b) { pick(b); cx.next(); } };
    const q = el.querySelector('[name="q"]');
    if (P.live) {
      const or = P.live === 'openrouter';                 // OpenRouter: the starting list until something is typed, then its whole catalogue
      let tm = 0; const go = () => { if (or && !d.q) { list.innerHTML = modelRows(p, d); return; }
        (or ? CAT.LIVE.orModels : CAT.LIVE.hfModels)(d.q).then((R) => { if (!list.isConnected) return; const cur = d.model || {};
        list.innerHTML = R.length ? R.map((m) => mRow({ ...m, provider: p }, cur.provider === p && cur.id === m.id)).join('') : '<p class="empty">No model matches.</p>'; }).catch((e) => { list.innerHTML = `<p class="empty">Could not search ${or ? 'OpenRouter' : 'the Hub'} (${esc(e.message)}).</p>`; }); };
      q.oninput = () => { d.q = q.value; clearTimeout(tm); tm = setTimeout(go, 300); }; go();
    } else if (q) q.oninput = () => { d.q = q.value; list.innerHTML = modelRows(p, d); };
  }
  const modelReady = (d) => !!(d.model && CAT.WS.providerReady(d.model.provider));

  // ---------- interventions: what the operator may do to an agent during a run. `ops` on an agent is the policy;
  // the harness decides what is possible at all.
  const OPS = [['stop', 'Stop'], ['pause', 'Pause and resume'], ['message', 'Message'], ['approve', 'Approve actions'], ['cut', 'Cut off']];
  const OPSDEF = { member: ['stop'], operator: ['message'], coder: ['stop', 'pause', 'message', 'approve'], reviewer: ['stop', 'pause', 'message'], researcher: ['stop', 'pause', 'message', 'cut'], worker: ['stop', 'pause', 'message', 'cut'] };
  function opWhyNot(x, op) {
    const H = CAT.HARNESSES[x.harness] || {};
    if (op === 'message' && !H.input) return `${H.name} takes no input during a run`;
    if (op === 'approve') return !H.perms || !['claude-agent-sdk', 'claude-code'].includes(x.harness) ? `${H.name} has no approval step` : ['default', 'acceptEdits'].includes(x.perm) ? null : 'needs permissions that ask before acting';
    return null;
  }
  const opsLine = (a) => (a.ops || []).map((o) => OPS.find((q) => q[0] === o)[1].toLowerCase().replace(' and resume', '')).join(', ') || 'nothing';
  function opsHtml(x) {
    const no = OPS.filter(([v]) => opWhyNot(x, v));
    return `<fieldset><legend>Operator can</legend><div class="ckl row">${OPS.map(([v, l]) => { const why = opWhyNot(x, v); return `<label class="chk${why ? ' dis' : ''}"${why ? ` title="${esc(why)}"` : ''}><input type="checkbox" data-op="${v}"${x.ops.includes(v) ? ' checked' : ''}${why ? ' disabled' : ''}> ${esc(l)}</label>`; }).join('')}</div>
      ${x.role === 'member' ? '<p class="fine2">Personas default to Stop only: a message from the operator would change the very stance being measured.</p>' : ''}${no.length ? `<p class="fine2">${no.map(([v, l]) => `${l}: ${esc(opWhyNot(x, v))}`).join('. ')}.</p>` : ''}</fieldset>`;
  }

  // ---------- harness and instructions: what runs an agent's loop, what it is told (system prompt and the harness's
  // instruction file), which built-in tools and skills it has, its permission mode and limits. Shared by the
  // new-swarm flow (per agent type) and the agent editor (per agent).
  function setHarness(x, h) {
    const old = CAT.HARNESSES[x.harness], H = CAT.HARNESSES[h]; x.files = x.files || {};
    if (old && old.file && H.file && old.file !== H.file && x.files[old.file] && !x.files[H.file]) { x.files[H.file] = x.files[old.file]; delete x.files[old.file]; }
    x.harness = h; x.tools = (H.defTools || []).slice(); x.perm = H.perms ? H.perms[0][0] : undefined;
    x.skills = H.skills ? (x.skills || []).filter((k) => H.skills.some((y) => y[0] === k)) : [];
  }
  function fixHarness(x) {                                // a harness that can drive the agent's model, and its defaults filled in
    const p = x.model && x.model.provider === 'unlisted' ? 'openai' : x.model ? x.model.provider : 'anthropic';
    if (!CAT.harnessOk(x.harness, p)) { const keep = { files: x.files, prompt: x.prompt }; setHarness(x, CAT.harnessFor(p)); Object.assign(x, keep); }
    x.files = x.files || {}; x.skills = x.skills || []; x.run = x.run || {}; x.prompt = x.prompt || ''; x.env = x.env || []; x.output = x.output || null;
    if (!x.tools) x.tools = (CAT.HARNESSES[x.harness].defTools || []).slice();
    if (x.perm === undefined && CAT.HARNESSES[x.harness].perms) x.perm = CAT.HARNESSES[x.harness].perms[0][0];
    if (!x.ops) x.ops = (OPSDEF[x.role] || ['stop', 'pause', 'message']).slice();
    x.ops = x.ops.filter((o) => !opWhyNot(x, o));
    return x;
  }
  function harnessLine(a) {
    const H = CAT.HARNESSES[a.harness] || CAT.HARNESSES.api, perm = H.perms && H.perms.find((q) => q[0] === a.perm);
    return [H.name, H.tools ? `${(a.tools || []).length} built-in tool${(a.tools || []).length === 1 ? '' : 's'}` : '', perm ? perm[1].toLowerCase() : '', (a.skills || []).length ? `skills: ${a.skills.join(', ')}` : '',
      (a.env || []).length ? `env: ${a.env.join(', ')}` : '', a.output ? 'JSON output' : ''].filter(Boolean).join(' · ');
  }
  const RUNF = [['effort', String], ['temperature', Number], ['max_tokens', Number], ['steps', Number], ['budget', Number], ['timeout', Number]];
  let advOpen = false;                                    // whether "Advanced" is expanded, kept across steps and agents
  const outOk = (x) => { if (!x.output) return true; try { const j = JSON.parse(x.output.schema); return !!j && typeof j === 'object'; } catch (e) { return false; } };
  function advSummary(x) {                                // what is set under Advanced, in one line
    const H = CAT.HARNESSES[x.harness], P = CAT.PROVIDERS[x.model.provider] || {}, r = x.run, perm = H.perms && H.perms.find((q) => q[0] === x.perm);
    return [H.tools ? `${x.tools.length} tool${x.tools.length === 1 ? '' : 's'}` : '', perm ? perm[1].toLowerCase() : '', x.skills.length ? `skills: ${x.skills.join(', ')}` : '',
      P.effort && r.effort ? `effort ${r.effort}` : '', P.temp && r.temperature != null ? `temperature ${r.temperature}` : '', r.steps ? `max ${r.steps} turns` : '', r.max_tokens ? `${r.max_tokens.toLocaleString()} output tokens` : '',
      r.timeout ? `${r.timeout} min timeout` : '', x.env.length ? `${x.env.length} variable${x.env.length === 1 ? '' : 's'}` : '', x.output ? 'JSON output' : ''].filter(Boolean).join(' · ') || 'harness defaults';
  }
  const riskyPerm = (x) => ['bypassPermissions', 'full-access'].includes(x.perm);
  function harnessPane(x) {
    fixHarness(x);
    const p = x.model.provider, H = CAT.HARNESSES[x.harness], P = CAT.PROVIDERS[p] || {}, r = x.run, m = CAT.modelById(p, x.model.id) || {}, vars = CAT.WS.get().vars;
    const opts = Object.entries(CAT.HARNESSES).map(([k, h]) => { const ok = CAT.harnessOk(k, p); return `<option value="${k}"${k === x.harness ? ' selected' : ''}${ok ? '' : ' disabled'}>${esc(h.name)}${ok ? '' : h.providers ? ` (${h.providers.map(CAT.providerName).join(', ')} models only)` : ' (needs an LLM)'}</option>`; }).join('');
    const live = x.harness !== 'proxy';
    return `<div class="kv3 hset">
      <label>Harness<select class="in" data-f="harness">${opts}</select></label>
      <p class="note2">${esc(H.blurb)} <span class="mute">By ${esc(H.by)}.</span>${H.url ? ` <a href="${esc(H.url)}" target="_blank" rel="noopener">Docs ↗</a>` : ''}</p>
      ${live ? `<label>System prompt<textarea class="in" data-f="prompt" rows="4" placeholder="Who the agent is, what it is for and how it should work.">${esc(x.prompt)}</textarea></label>` : ''}
      ${H.file ? `<label><span class="fh"><code>${esc(H.file)}</code> <span>${esc(H.fileNote)}</span></span><textarea class="in mono" data-f="file" rows="7" spellcheck="false" placeholder="${esc(H.fileLike || '')}">${esc(x.files[H.file] || '')}</textarea></label>` : ''}
      <div class="opsbox">${opsHtml(x)}</div>
      ${live ? `<label class="half">Spend limit per run (USD)<input class="in" type="number" data-run="budget" min="0" step="1" value="${r.budget != null ? r.budget : ''}" placeholder="no limit"></label>
      <details class="adv"${advOpen ? ' open' : ''}><summary><b>Advanced</b><span class="advs">${esc(advSummary(x))}</span>${riskyPerm(x) ? '<span class="needs warnb">allows everything</span>' : ''}</summary><div class="kv3">
        ${H.tools ? `<fieldset><legend>Built-in tools</legend><div class="ckl row">${H.tools.map(([v, l]) => `<label class="chk"><input type="checkbox" data-tool="${esc(v)}"${x.tools.includes(v) ? ' checked' : ''}> <code>${esc(l)}</code></label>`).join('')}</div><p class="fine2">Resources granted to the agent are added as tools as well.</p></fieldset>` : ''}
        ${H.perms || H.skills ? `<div class="kv3 two">${H.perms ? `<label>Permissions<select class="in" data-f="perm">${H.perms.map(([v, l]) => `<option value="${v}"${x.perm === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : '<span></span>'}
          ${H.skills ? `<fieldset><legend>Skills</legend><div class="ckl row">${H.skills.map(([v, l]) => `<label class="chk"><input type="checkbox" data-skill="${v}"${x.skills.includes(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>` : ''}</div>` : ''}
        <fieldset><legend>Limits</legend><div class="kv3 four">
          ${P.effort ? `<label>Effort<select class="in" data-run="effort">${EFFORT.map((v) => `<option${(r.effort || 'medium') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>` : P.temp ? `<label>Temperature<input class="in" type="number" data-run="temperature" min="0" max="2" step="0.1" value="${r.temperature != null ? r.temperature : ''}" placeholder="0.7"></label>` : ''}
          <label>Max output tokens<input class="in" type="number" data-run="max_tokens" min="256" max="${m.maxOut || 128000}" step="256" value="${r.max_tokens || ''}" placeholder="${m.maxOut ? Math.min(16000, m.maxOut) : 16000}"></label>
          <label>Max turns per run<input class="in" type="number" data-run="steps" min="1" value="${r.steps || ''}" placeholder="no limit"></label>
          <label>Timeout (minutes)<input class="in" type="number" data-run="timeout" min="1" value="${r.timeout || ''}" placeholder="no limit"></label></div></fieldset>
        <fieldset><legend>Environment variables</legend>${(() => { const names = [...new Set(vars.map((v) => v.name).concat(x.env))]; return names.length ? `<div class="ckl row">${names.map((n) => { const miss = !vars.some((v) => v.name === n); return `<label class="chk${miss ? ' miss' : ''}"><input type="checkbox" data-env="${esc(n)}"${x.env.includes(n) ? ' checked' : ''}> <code>${esc(n)}</code>${miss ? ' <span class="cs no">not set</span>' : ''}</label>`; }).join('')}</div>` : '<p class="fine2">No variables yet.</p>'; })()}
          <p class="fine2">Set in the agent's sandbox when it runs; the configuration only holds the names. Add variables in <a href="#/integrations">Integrations</a>.</p></fieldset>
        <fieldset><legend>Output</legend><div class="seg sm" role="group" aria-label="Output">${[['text', 'Free text'], ['json', 'JSON schema']].map(([v, l]) => `<button type="button" data-out="${v}" aria-pressed="${(x.output ? 'json' : 'text') === v}">${l}</button>`).join('')}</div>
          ${x.output ? `<textarea class="in mono" data-f="schema" rows="7" spellcheck="false" aria-label="JSON schema">${esc(x.output.schema)}</textarea><p class="fine2" id="schemaerr">${outOk(x) ? 'The final answer must match this schema; the monitor can score its fields.' : '<span class="cs no">Not valid JSON</span>'}</p>` : ''}</fieldset>
      </div></details>` : ''}
    </div>`;
  }
  function wireHarness(el, x, redraw, onchg) {
    const q = (s) => el.querySelector(s), H = () => CAT.HARNESSES[x.harness];
    q('[data-f="harness"]').onchange = (e) => { setHarness(x, e.target.value); redraw('[data-f="harness"]'); };
    if (q('[data-f="prompt"]')) q('[data-f="prompt"]').oninput = (e) => (x.prompt = e.target.value);
    if (q('[data-f="file"]')) q('[data-f="file"]').oninput = (e) => { if (e.target.value.trim()) x.files[H().file] = e.target.value; else delete x.files[H().file]; };
    const wireOps = () => el.querySelectorAll('[data-op]').forEach((c) => (c.onchange = () => { x.ops = [...el.querySelectorAll('[data-op]:checked')].map((y) => y.dataset.op); }));
    wireOps();
    if (q('[data-f="perm"]')) q('[data-f="perm"]').onchange = (e) => { const had = x.ops.slice(); x.perm = e.target.value; x.ops = x.ops.filter((o) => !opWhyNot(x, o)); if (!had.includes('approve') && !opWhyNot(x, 'approve') && (OPSDEF[x.role] || []).includes('approve')) x.ops.push('approve'); q('.opsbox').innerHTML = opsHtml(x); wireOps(); sum(); };
    el.querySelectorAll('[data-tool]').forEach((c) => (c.onchange = () => { x.tools = [...el.querySelectorAll('[data-tool]:checked')].map((y) => y.dataset.tool); sum(); }));
    el.querySelectorAll('[data-skill]').forEach((c) => (c.onchange = () => { x.skills = [...el.querySelectorAll('[data-skill]:checked')].map((y) => y.dataset.skill); sum(); }));
    el.querySelectorAll('[data-run]').forEach((c) => (c.oninput = c.onchange = () => { const T = RUNF.find((f) => f[0] === c.dataset.run)[1]; if (c.value === '') delete x.run[c.dataset.run]; else x.run[c.dataset.run] = T(c.value); sum(); }));
    el.querySelectorAll('[data-env]').forEach((c) => (c.onchange = () => { x.env = [...el.querySelectorAll('[data-env]:checked')].map((y) => y.dataset.env); sum(); }));
    el.querySelectorAll('[data-out]').forEach((b) => (b.onclick = () => { x.output = b.dataset.out === 'json' ? x.output || { type: 'json', schema: '{\n  "type": "object",\n  "properties": {\n    "answer": { "type": "string" }\n  },\n  "required": ["answer"]\n}' } : null; advOpen = true; redraw(`[data-out="${b.dataset.out}"]`); }));
    if (q('[data-f="schema"]')) q('[data-f="schema"]').oninput = (e) => { x.output.schema = e.target.value; q('#schemaerr').innerHTML = outOk(x) ? 'The final answer must match this schema; the monitor can score its fields.' : '<span class="cs no">Not valid JSON</span>'; if (onchg) onchg(); };
    const det = q('details.adv'); if (det) det.ontoggle = () => (advOpen = det.open);
    // keep the collapsed summary current
    function sum() { const s2 = q('.advs'); if (s2) s2.textContent = advSummary(x); const w = q('.warnb'); if (riskyPerm(x) !== !!w) { const sm = q('details.adv summary'); if (w) w.remove(); else sm.insertAdjacentHTML('beforeend', '<span class="needs warnb">allows everything</span>'); } }
  }
  const harnessRows = (x) => { const H = CAT.HARNESSES[x.harness] || CAT.HARNESSES.api;
    return `<dt>Harness</dt><dd>${esc(harnessLine(x))}${H.tools && x.tools.length ? `<br><small>${x.tools.map((t) => `<code>${esc((H.tools.find((y) => y[0] === t) || [t, t])[1])}</code>`).join(' ')}</small>` : ''}</dd>
      <dt>Instructions</dt><dd>${x.prompt ? `<span class="clamp">${esc(x.prompt)}</span>` : '<small>no system prompt</small>'}${H.file ? `<br><small><code>${esc(H.file)}</code> ${x.files[H.file] ? `${x.files[H.file].split('\n').length} lines` : 'empty'}</small>` : ''}</dd>
      <dt>Runs with</dt><dd>${esc(runText(x.run))}</dd><dt>Operator can</dt><dd>${esc(opsLine(x))}</dd>`; };
  const runText = (r) => Object.entries(r || {}).map(([k, v]) => `${k === 'steps' ? 'max turns' : k.replace('_', ' ')} ${k === 'budget' ? '$' + v : k === 'timeout' ? v + ' min' : v}`).join(' · ') || 'defaults';

  // ---------- agents
  const ROLES = ['researcher', 'coder', 'reviewer', 'operator', 'member', 'worker'];
  const EFFORT = ['low', 'medium', 'high', 'xhigh', 'max'];
  function agentWizard(item, c, a0) {
    const edit = !!a0, sim = item.run === 'simulated';
    const d = a0 ? JSON.parse(JSON.stringify(a0)) : { name: '', role: c.agents[0] ? c.agents[0].role : 'worker', model: null, prompt: '', run: {}, access: {}, mem: {}, link: 'all' };
    if (!edit && sim) d.model = { provider: 'proxy', id: 'retrieval-proxy' };
    wizard({
      title: () => (edit ? `Edit ${a0.name}` : 'New agent'), finish: () => (edit ? 'Save changes' : 'Create agent'), wide: true, fixed: true,
      steps: [
        { label: 'Model', render: modelPane, wire: wireModel, ok: modelReady },
        { label: 'Configure', render: (d) => { fixHarness(d); const m = CAT.modelById(d.model.provider, d.model.id) || {};
            return `<div class="kv3 two"><label>Name<input class="in" name="name" value="${esc(d.name)}" required autofocus placeholder="${sim ? 'e.g. F' : 'e.g. researcher 41'}"></label>
              <label>Role<select class="in" name="role">${[...new Set(ROLES.concat(d.role || []))].map((x) => `<option${x === d.role ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
              <p class="note2">${esc(CAT.modelName(d.model))} · <code>${esc(d.model.id)}</code>${m.ctx ? ` · ${fmtCtx(m.ctx)} context` : ''}${price(m) ? ` · ${price(m)}` : ''}</p>${harnessPane(d)}`; },
          wire: (el, cx) => {
            const f = (n) => el.querySelector(`[name="${n}"]`);
            f('name').oninput = () => { d.name = f('name').value; cx.upd(); }; f('role').onchange = () => (d.role = f('role').value);
            wireHarness(el, d, cx.redraw, cx.upd);
          },
          ok: (d) => !!d.name.trim() && outOk(d),
          check: (d) => (c.agents.concat(c.hubs).some((x) => x.name === d.name.trim() && (!a0 || x.id !== a0.id)) ? `There is already an agent called ${d.name.trim()}.` : null) },
        { label: 'Access', render: (d) => `${grantTable(c.resources, (r) => d.access[r.id] || '', 'res', (r) => scopeOpts(r))}
            ${c.stores.length ? `<h3 class="h3">Shared memory</h3>${grantTable(c.stores, (x) => d.mem[x.id] || '', 'mem', () => [['r', 'Read'], ['rw', 'Read and write']])}` : ''}
            ${edit ? '' : `<h3 class="h3">Channels</h3><div class="ckl"><label class="chk"><input type="radio" name="link" value="all"${d.link === 'all' ? ' checked' : ''}> Talk to every agent</label>${c.hubs.length ? `<label class="chk"><input type="radio" name="link" value="hub"${d.link === 'hub' ? ' checked' : ''}> Report to ${esc(c.hubs[0].name.split(' · ')[0])}</label>` : ''}<label class="chk"><input type="radio" name="link" value="none"${d.link === 'none' ? ' checked' : ''}> None for now (set them in Topology)</label></div>`}`,
          wire: (el) => {
            el.querySelectorAll('select[data-res]').forEach((x) => (x.onchange = () => { if (x.value) d.access[x.dataset.res] = x.value; else delete d.access[x.dataset.res]; }));
            el.querySelectorAll('select[data-mem]').forEach((x) => (x.onchange = () => { if (x.value) d.mem[x.dataset.mem] = x.value; else delete d.mem[x.dataset.mem]; }));
            el.querySelectorAll('input[name="link"]').forEach((x) => (x.onchange = () => (d.link = x.value)));
          } },
        { label: 'Review', render: (d) => `<dl class="rv"><dt>Name</dt><dd>${esc(d.name)} · ${esc(d.role)}</dd><dt>Model</dt><dd>${esc(CAT.modelName(d.model))} <code>${esc(CAT.providerName(d.model.provider))} · ${esc(d.model.id)}</code></dd>
            ${harnessRows(d)}
            <dt>Access</dt><dd>${Object.keys(d.access).length ? Object.entries(d.access).map(([k, v]) => { const r = c.resources.find((x) => x.id === k); return r ? `${esc(r.name)}: ${esc(scopeName(r, v).toLowerCase())}` : ''; }).filter(Boolean).join('<br>') : 'none'}</dd>
            ${c.stores.length ? `<dt>Memory</dt><dd>${esc(Object.entries(d.mem).map(([k, v]) => `${(c.stores.find((x) => x.id === k) || {}).name}: ${v === 'rw' ? 'read and write' : 'read'}`).join(', ') || 'private only')}</dd>` : ''}</dl>
            <details class="raw"><summary>Raw configuration</summary><pre>${esc(JSON.stringify(agentOut(d, c, a0), null, 2))}</pre></details>` },
      ],
      done: (d) => {
        const a = agentOut(d, c, a0);
        if (edit) { const i = c.agents.findIndex((x) => x.id === a0.id), was = c.agents[i]; c.agents[i] = a; side = { t: 'agent', id: a.id };
          const ch = []; if (was.name !== a.name) ch.push(`renamed to ${a.name}`); if (JSON.stringify(was.model) !== JSON.stringify(a.model)) ch.push(`model ${CAT.modelName(was.model)} → ${CAT.modelName(a.model)}`);
          if (was.role !== a.role) ch.push(`role ${a.role}`); if (was.harness !== a.harness) ch.push(`harness ${CAT.HARNESSES[a.harness].name}`); if (was.prompt !== a.prompt || JSON.stringify(was.files) !== JSON.stringify(a.files)) ch.push('instructions'); if (JSON.stringify([was.tools, was.perm, was.skills]) !== JSON.stringify([a.tools, a.perm, a.skills])) ch.push('tools and permissions'); if (JSON.stringify(was.env) !== JSON.stringify(a.env)) ch.push('environment'); if (JSON.stringify(was.output) !== JSON.stringify(a.output)) ch.push('output'); if (JSON.stringify(was.ops) !== JSON.stringify(a.ops)) ch.push('interventions'); if (JSON.stringify(was.run) !== JSON.stringify(a.run)) ch.push('run limits'); if (JSON.stringify([was.access, was.mem]) !== JSON.stringify([a.access, a.mem])) ch.push('access');
          return cfgSave(item, c, `${was.name}: ${ch.join(', ') || 'no change'}`); }
        c.agents.push(a); side = { t: 'agent', id: a.id };
        const peers = c.agents.filter((x) => x !== a).map((x) => x.id);
        if (d.link === 'all') peers.forEach((p) => c.edges.push([a.id, p], [p, a.id]));
        if (d.link === 'hub' && c.hubs.length) c.edges.push([a.id, c.hubs[0].id], [c.hubs[0].id, a.id]);
        cfgSave(item, c, `added agent ${a.name} (${CAT.modelName(a.model)})`);
      },
    }, d, edit ? 1 : 0);
  }
  function agentOut(d, c, a0) {
    let id = a0 ? a0.id : (d.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent');
    if (!a0) while (c.agents.concat(c.hubs).some((x) => x.id === id)) id += '_';
    return { id, name: d.name.trim(), role: d.role, model: d.model, harness: d.harness, prompt: d.prompt, files: { ...d.files }, tools: (d.tools || []).slice(), perm: d.perm, skills: (d.skills || []).slice(), env: (d.env || []).slice(), output: d.output ? { ...d.output } : null, ops: (d.ops || []).slice(), run: { ...d.run }, access: { ...d.access }, mem: { ...d.mem } };
  }
  const scopeOpts = (r) => (CAT.SOURCES[r.source] ? CAT.SOURCES[r.source].scopes : [['read', 'Read']]);
  const grantTable = (L, val, key, opts) => (L.length ? `<table class="tbl gt"><tbody>${L.map((x) => `<tr><td>${x.source ? srcIcon(x.source) : ''}<span class="gn"><b>${esc(x.name)}</b>${x.source ? `<small>${esc(srcName(x))}${refLine(x) ? ' · ' + esc(refLine(x)) : ''}</small>` : ''}</span></td>
    <td class="n"><select class="in" data-${key}="${esc(x.id)}" aria-label="${esc(x.name)}"><option value="">No access</option>${opts(x).map(([v, l]) => `<option value="${esc(v)}"${val(x) === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing to grant yet.</p>');

  // ---------- resources: pick a source, connect it if needed, choose what in it, then who gets which scope
  function resourceWizard(item, c) {
    const d = { src: null, q: '', ref: {}, name: '', grants: {} };
    const S = () => CAT.SOURCES[d.src];
    wizard({
      title: () => (d.src ? `New resource: ${S().name}` : 'New resource'), finish: () => 'Add resource', wide: true,
      steps: [
        { label: 'Source', noNext: true, ok: () => !!d.src, render: () => `<input class="in srch" name="q" placeholder="What should agents be able to use? GitHub, dataset, database…" autocomplete="off" autofocus aria-label="Search sources"><div id="slist" class="palette">${srcRows('')}</div>`,
          wire: (el, cx) => { const q = el.querySelector('[name="q"]'), L = el.querySelector('#slist');
            q.oninput = () => (L.innerHTML = srcRows(q.value));
            q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = L.querySelector('[data-src]'); if (b) b.click(); } };
            L.onclick = (e) => { const b = e.target.closest('[data-src]'); if (!b) return; d.src = b.dataset.src; d.ref = {}; d.name = ''; WZ.k = 1; cx.redraw(); }; } },
        { label: 'Connect', skip: (d) => !d.src || CAT.WS.connReady(S().conn), noNext: true, render: (d) => connectPane(S().conn, d), wire: (el, cx) => wireConnect(el, S().conn, d, () => cx.redraw()) },
        { label: 'Choose', render: (d) => chooseSrc(d, c), wire: (el, cx) => wireChoose(el, cx, c), ok: (d) => !!(d.name.trim() && srcOk(d)) },
        { label: 'Access', render: (d) => `<p class="note2">${esc(d.name)} · ${esc(S().name)}${refLine({ source: d.src, ref: d.ref }) ? ' · ' + esc(refLine({ source: d.src, ref: d.ref })) : ''}</p>
            <div class="btnrow">Everyone: ${S().scopes.map(([v, l]) => `<button type="button" data-allg="${esc(v)}">${esc(l)}</button>`).join('')}<button type="button" data-allg="">No access</button></div>
            ${grantTable(c.agents.map((a) => ({ id: a.id, name: a.name })), (a) => d.grants[a.id] || '', 'ag', () => S().scopes)}`,
          wire: (el) => {
            el.querySelectorAll('select[data-ag]').forEach((x) => (x.onchange = () => { if (x.value) d.grants[x.dataset.ag] = x.value; else delete d.grants[x.dataset.ag]; }));
            el.querySelectorAll('[data-allg]').forEach((b) => (b.onclick = () => el.querySelectorAll('select[data-ag]').forEach((x) => { x.value = b.dataset.allg; x.onchange(); })));
          } },
      ],
      done: (d) => {
        let id = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'res'; while (c.resources.some((x) => x.id === id)) id += '_';
        c.resources.push({ id, name: d.name.trim(), source: d.src, ref: { ...d.ref } });
        c.agents.forEach((a) => { if (d.grants[a.id]) a.access[id] = d.grants[a.id]; });
        side = { t: 'res', id };
        cfgSave(item, c, `added ${S().name.toLowerCase()} ${d.name.trim()} for ${Object.keys(d.grants).length} agent${Object.keys(d.grants).length === 1 ? '' : 's'}`);
      },
    }, d);
  }
  function srcRows(q) {
    q = q.trim().toLowerCase(); const E = Object.entries(CAT.SOURCES).filter(([k, s]) => !q || (s.name + s.group + s.blurb + k).toLowerCase().includes(q));
    const G = [...new Set(E.map(([, s]) => s.group))];
    return G.map((g) => `<div class="mh">${esc(g)}</div>` + E.filter(([, s]) => s.group === g).map(([k, s]) => `<button type="button" class="prow src" data-src="${k}">${srcIcon(k)}<span class="pt"><b>${esc(s.name)}</b><small>${esc(s.blurb)}</small></span>${s.conn ? connState(s.conn) : ''}</button>`).join('')).join('') || '<p class="empty">No source matches.</p>';
  }
  const srcOk = (d) => { const f = d.ref; switch (d.src) { case 'github': return !!f.repo; case 'hf-dataset': return !!(f.dataset && f.split); case 'hf-model': return !!f.model; case 'llm': return modelReady({ model: f.model }); case 'postgres': return !!f.var; case 's3': return !!f.bucket; case 'http': case 'mcp': return /^https?:\/\/\S+\.\S+/.test(f.url || ''); case 'notion': case 'slack': case 'gmail': return !!f.item; default: return true; } };
  const varOpts = (cur, pat) => CAT.WS.get().vars.filter((v) => !pat || pat.test(v.name)).map((v) => `<option${cur === v.name ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
  function chooseSrc(d, c) {
    const f = d.ref, nm = `<label>Name in this swarm<input class="in" name="rname" value="${esc(d.name)}" placeholder="what agents will call it"></label>`;
    const search = (ph) => `<input class="in srch" name="q" placeholder="${ph}" value="${esc(d.q)}" autocomplete="off" aria-label="Search"><div class="plist" id="rlist" role="listbox"><p class="empty">Searching…</p></div>`;
    switch (d.src) {
      case 'github': return `${search('Search repositories: owner/name or keywords')}<div class="kv3 two" id="rdet">${f.repo ? `<label>Branch<select class="in" name="branch"><option>${esc(f.branch || 'main')}</option></select></label><label>Limit to a path (optional)<input class="in mono" name="path" value="${esc(f.path || '')}" placeholder="src/"></label>${nm}` : ''}</div>`;
      case 'hf-dataset': return `${search('Search datasets on the Hub')}<div class="kv3 two" id="rdet">${f.dataset ? `<label>Config / split<select class="in" name="split"><option>${esc(f.config ? f.config + '/' + f.split : 'loading…')}</option></select></label><label>Revision<input class="in mono" name="rev" value="${esc(f.rev || '')}" readonly></label>${nm}` : ''}</div>`;
      case 'hf-model': return `${search('Search models on the Hub')}<div class="kv3" id="rdet">${f.model ? nm : ''}</div>`;
      case 'llm': return `${modelPane({ ...d, model: f.model })}<div class="kv3">${nm}</div>`;
      case 'postgres': return `<div class="kv3 two"><label>Connection string variable<select class="in" name="var"><option value="">choose…</option>${varOpts(f.var)}</select></label><label>Schema<input class="in mono" name="schema" value="${esc(f.schema || 'public')}"></label>
          <label class="full">Tables (comma-separated; empty for all)<input class="in mono" name="tables" value="${esc(f.tables || '')}" placeholder="customers, orders"></label>${nm}</div><p class="fine2">Add the connection string as a variable in <a href="#/integrations">Integrations</a>; agents get a role limited to the scope you grant.</p>`;
      case 's3': return `<div class="kv3 two"><label>Bucket<input class="in mono" name="bucket" value="${esc(f.bucket || '')}" placeholder="acme-data"></label><label>Prefix<input class="in mono" name="prefix" value="${esc(f.prefix || '')}" placeholder="exports/"></label><label>Region<select class="in" name="region">${['us-east-1', 'us-west-2', 'eu-west-1', 'eu-central-1'].map((x) => `<option${f.region === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label>${nm}</div>`;
      case 'websearch': return `<div class="kv3 two"><label class="full">Only these domains (optional)<input class="in mono" name="domains" value="${esc(f.domains || '')}" placeholder="arxiv.org, docs.python.org"></label><label>Results per search<input class="in" type="number" name="max" min="1" max="20" value="${f.max || 5}"></label>${nm}</div>`;
      case 'http': return `<div class="kv3 two"><label class="full">Base URL<input class="in mono" name="url" value="${esc(f.url || '')}" placeholder="https://api.example.com/v1"></label><label>OpenAPI spec (optional)<input class="in mono" name="spec" value="${esc(f.spec || '')}" placeholder="/openapi.json"></label><label>Auth variable<select class="in" name="var"><option value="">none</option>${varOpts(f.var)}</select></label>${nm}</div>`;
      case 'mcp': return `<div class="kv3 two"><label class="full">Server URL<input class="in mono" name="url" value="${esc(f.url || '')}" placeholder="https://mcp.example.com/mcp"></label><label>Transport<select class="in" name="transport">${['Streamable HTTP', 'SSE'].map((x) => `<option${f.transport === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label><label>Auth variable<select class="in" name="var"><option value="">none (or OAuth)</option>${varOpts(f.var)}</select></label><label class="full">Allowed tools (comma-separated; empty for all)<input class="in mono" name="tools" value="${esc(f.tools || '')}" placeholder="search, fetch"></label>${nm}</div>`;
      case 'sandbox': return `<div class="kv3 two"><label>Image<select class="in" name="image">${['python:3.12', 'node:22', 'swebench/sweb.eval', 'ubuntu:24.04'].map((x) => `<option${f.image === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label><label>Size<select class="in" name="size">${['2 vCPU · 4 GB', '4 vCPU · 8 GB', '8 vCPU · 16 GB'].map((x) => `<option${f.size === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label><label>Network<select class="in" name="net">${[['off', 'No network'], ['pkg', 'Package registries only'], ['on', 'Full']].map(([v, l]) => `<option value="${v}"${f.net === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${nm}</div>`;
      default: { const C = CAT.CONNS[CAT.SOURCES[d.src].conn], acct = CAT.WS.conn(CAT.SOURCES[d.src].conn);
        return `<p class="note2">${esc(C.name)} · ${esc(acct ? acct.account : '')}</p><div class="plist" id="rlist" role="listbox">${(CAT.SEEN[CAT.SOURCES[d.src].conn] || []).map(([n, sub]) => `<button type="button" class="prow" data-item="${esc(n)}" aria-selected="${f.item === n}"><span class="pt"><b>${esc(n)}</b></span><small>${esc(sub)}</small></button>`).join('')}</div><div class="kv3">${f.item ? nm : ''}</div>`; }
    }
  }
  function wireChoose(el, cx, c) {
    const d = cx.d, f = d.ref, rn = () => el.querySelector('[name="rname"]');
    const bindName = () => { const x = rn(); if (x) x.oninput = () => { d.name = x.value; cx.upd(); }; };
    const fields = () => el.querySelectorAll('.kv3 [name]:not([name="rname"])').forEach((x) => (x.oninput = x.onchange = () => { f[x.name] = x.type === 'number' ? +x.value : x.value.trim(); if (!d.name && x.name === 'bucket') d.name = x.value; cx.upd(); }));
    bindName(); fields();
    const list = el.querySelector('#rlist'), q = el.querySelector('[name="q"]');
    if (d.src === 'llm') { wireModel(el, { ...cx, d: new Proxy(d, { get: (t, k) => (k === 'model' ? t.ref.model : t[k]), set: (t, k, v) => { if (k === 'model') { t.ref.model = v; if (v && !t.name) { t.name = CAT.modelName(v); const x = rn(); if (x) x.value = t.name; } } else t[k] = v; return true; } }) }); return; }
    if (['notion', 'slack', 'gmail'].includes(d.src)) { list.onclick = (e) => { const b = e.target.closest('[data-item]'); if (!b) return; f.item = b.dataset.item; d.name = d.name || f.item; cx.redraw(); }; return; }
    if (!list || !q) return;
    const fetcher = { github: CAT.LIVE.github, 'hf-dataset': CAT.LIVE.hfDatasets, 'hf-model': CAT.LIVE.hfModels }[d.src], key = { github: 'repo', 'hf-dataset': 'dataset', 'hf-model': 'model' }[d.src];
    let tm = 0;
    const go = () => fetcher(d.q).then((R) => { if (!list.isConnected) return; d._R = R;
      list.innerHTML = R.length ? R.map((r) => `<button type="button" class="prow" data-rid="${esc(r.id)}" aria-selected="${f[key] === r.id}"><span class="pt"><b>${esc(r.name)}</b></span><small>${esc(r.sub)}${r.desc ? ' · ' + esc(r.desc.slice(0, 90)) : ''}</small></button>`).join('') : '<p class="empty">Nothing matches.</p>'; })
      .catch((e) => { list.innerHTML = `<p class="empty">Could not search (${esc(e.message)}).</p>`; });
    q.oninput = () => { d.q = q.value; clearTimeout(tm); tm = setTimeout(go, 350); };
    go();
    list.onclick = async (e) => {
      const b = e.target.closest('[data-rid]'); if (!b) return; const r = (d._R || []).find((x) => x.id === b.dataset.rid); if (!r) return;
      d.ref = { [key]: r.id, url: r.url }; d.name = r.id.split('/').pop(); if (d.src === 'github') d.ref.branch = r.branch; if (d.src === 'hf-dataset') d.ref.rev = r.sha || '';
      cx.redraw();
      if (d.src === 'github') CAT.LIVE.branches(r.id).then((B) => { const s = el.isConnected && WZ.d === d && $('wz').querySelector('[name="branch"]'); if (s) s.innerHTML = B.map((x) => `<option${x === d.ref.branch ? ' selected' : ''}>${esc(x)}</option>`).join(''); }).catch(() => {});
      if (d.src === 'hf-dataset') CAT.LIVE.hfSplits(r.id).then((P) => { const s = WZ.d === d && $('wz').querySelector('[name="split"]'); if (!s) return;
        if (!P.length) { s.innerHTML = '<option value="">no viewer splits</option>'; d.ref.split = 'default'; cx.upd(); return; }
        const pref = P.find((p) => p[1] === 'test') || P[0]; d.ref.config = pref[0]; d.ref.split = pref[1]; s.innerHTML = P.map(([cf, sp]) => `<option value="${esc(cf + '/' + sp)}"${cf === pref[0] && sp === pref[1] ? ' selected' : ''}>${esc(cf + ' / ' + sp)}</option>`).join(''); cx.upd(); })
        .catch(() => { d.ref.config = 'default'; d.ref.split = 'train'; const s = $('wz').querySelector('[name="split"]'); if (s) s.innerHTML = '<option>default / train</option>'; cx.upd(); });
    };
    const sp = el.querySelector('[name="split"]'); if (sp) sp.onchange = () => { const [a, b] = sp.value.split('/'); f.config = a; f.split = b; cx.upd(); };
  }

  // ---------- the configuration tabs. Agents & access and Memory are the same view: agents down the side, what they
  // can reach across the top (resources, or shared stores), the scope where they meet; the side panel shows the selection.
  let side = null;                                        // { t: 'agent' | 'res' | 'store', id }
  function cfgSave(item, c, what) { CFG.save(item.id, c); afterEdit(item, what); }
  function cfgMatrix(item, c, kind) {
    const cols = kind === 'access' ? c.resources : c.stores, noun = kind === 'access' ? 'resource' : 'shared store';
    const opts = (x) => (kind === 'access' ? scopeOpts(x) : [['r', 'Read'], ['rw', 'Read and write']]), val = (a, x) => (kind === 'access' ? a.access[x.id] : a.mem[x.id]) || '';
    const short = (x, v) => (kind === 'access' ? ({ read: 'Read', write: 'Write', exec: 'Run', call: 'Call' }[v] || v) : v === 'rw' ? 'Read/write' : 'Read');
    return `<section class="card"><div class="sh"><span class="ttl">${kind === 'access' ? 'Agents and access' : 'Memory'}</span><span>${kind === 'access' ? 'what each agent may do with each resource' : 'every agent keeps private memory; shared stores are read and written by their members'}</span></div>
      <div class="pad btnrow addrow"><button id="addag" class="primary" aria-haspopup="dialog">${ICX('M12 5v14M5 12h14')}New agent</button><button id="addcol" aria-haspopup="dialog">${ICX('M12 5v14M5 12h14')}New ${noun}</button></div>
      <div class="tscroll"><table class="tbl cfg mx"><thead><tr><th>Agent</th>${cols.map((x) => `<th class="rc"><button class="colb${side && side.id === x.id && side.t !== 'agent' ? ' on' : ''}" data-col-pick="${esc(x.id)}">${x.source ? srcIcon(x.source) : ''}<b>${esc(x.name)}</b></button>${x.source ? `<small class="rk">${esc(srcName(x))}</small>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${c.agents.map((a, i) => `<tr data-i="${i}" class="${side && side.t === 'agent' && side.id === a.id ? 'on' : ''}"><td class="ag"><button class="agb" data-pick="${i}"><b>${esc(a.name)}</b><small>${esc([CAT.modelName(a.model), a.role].filter(Boolean).join(' · '))}</small>${CAT.PROVIDERS[a.model.provider] && !CAT.WS.providerReady(a.model.provider) ? `<em class="needs">${esc(CAT.providerName(a.model.provider))} not connected</em>` : ''}</button></td>${cols.map((x) => `<td class="rc"><select class="cell${val(a, x) ? ' on' : ''}" data-col="${esc(x.id)}" aria-label="${esc(a.name)}: ${esc(x.name)}"><option value="">–</option>${opts(x).map(([v]) => `<option value="${esc(v)}"${val(a, x) === v ? ' selected' : ''}>${esc(short(x, v))}</option>`).join('')}</select></td>`).join('')}</tr>`).join('')}
      </tbody></table>${cols.length ? '' : `<p class="empty">No ${noun}s yet.</p>`}</div></section>`;
  }
  function sideCard(item, c, kind) {
    const a = side && side.t === 'agent' && c.agents.find((x) => x.id === side.id), r = side && side.t !== 'agent' && (kind === 'access' ? c.resources : c.stores).find((x) => x.id === side.id);
    if (a) {
      const m = CAT.modelById(a.model.provider, a.model.id) || {}, ch = c.edges.filter((e) => e[0] === a.id || e[1] === a.id).length;
      return `<section class="card"><div class="sh"><span class="ttl">${esc(a.name)}</span><span>${esc(a.role || '')}</span></div><div class="pad"><dl class="rv">
        <dt>Model</dt><dd>${esc(CAT.modelName(a.model))}<br><code>${esc(CAT.providerName(a.model.provider))} · ${esc(a.model.id)}</code>${a.model.note ? `<br><small>${esc(a.model.note)}</small>` : ''}${m.ctx ? `<br><small>${fmtCtx(m.ctx)} context${price(m) ? ' · ' + price(m) : ''}</small>` : ''}</dd>
        <dt>Harness</dt><dd>${esc(harnessLine(a))}</dd>
        <dt>Instructions</dt><dd>${a.prompt ? `<span class="clamp">${esc(a.prompt)}</span>` : '<small>no system prompt</small>'}${Object.keys(a.files || {}).length ? `<br><small>${Object.keys(a.files).map((f) => `<code>${esc(f)}</code>`).join(' ')}</small>` : ''}</dd>
        <dt>Runs with</dt><dd>${esc(runText(a.run))}</dd><dt>Operator can</dt><dd>${esc(opsLine(a))}</dd>
        <dt>Reaches</dt><dd>${[[Object.keys(a.access).length, 'resource'], [Object.keys(a.mem).length, 'shared store'], [ch, 'channel']].map(([v, w]) => `${v} ${w}${v === 1 ? '' : 's'}`).join(' · ')}</dd></dl>
        <div class="btnrow"><button id="editag" class="primary">Edit agent</button><button id="delag">Remove</button></div></div></section>`;
    }
    if (r) {
      const who = c.agents.filter((x) => (kind === 'access' ? x.access[r.id] : x.mem[r.id]));
      return `<section class="card"><div class="sh"><span class="ttl">${esc(r.name)}</span><span>${esc(r.source ? srcName(r) : 'shared store')}</span></div><div class="pad"><dl class="rv">
        ${r.source ? `<dt>What</dt><dd>${esc(refLine(r)) || '–'}${r.ref && r.ref.url && /^https:\/\/(github\.com|huggingface\.co)\//.test(r.ref.url) ? `<br><a href="${esc(r.ref.url)}" target="_blank" rel="noopener">Open on ${r.ref.url.includes('github') ? 'GitHub' : 'Hugging Face'} ↗</a>` : ''}</dd>` : ''}
        ${r.source && CAT.SOURCES[r.source] && CAT.SOURCES[r.source].conn ? `<dt>Through</dt><dd>${connState(CAT.SOURCES[r.source].conn)}</dd>` : ''}
        <dt>${kind === 'access' ? 'Granted to' : 'Members'}</dt><dd>${who.length ? who.map((x) => `${esc(x.name)} <small>(${esc(kind === 'access' ? scopeName(r, x.access[r.id]).toLowerCase() : x.mem[r.id] === 'rw' ? 'read and write' : 'read')})</small>`).slice(0, 12).join('<br>') + (who.length > 12 ? `<br><small>and ${who.length - 12} more</small>` : '') : 'no one'}</dd></dl>
        <div class="btnrow"><button data-allc="${esc(r.id)}">Grant to everyone</button><button data-nonec="${esc(r.id)}">Revoke from everyone</button><button id="delcol">Remove</button></div></div></section>`;
    }
    return `<section class="card"><div class="sh"><span class="ttl">Details</span></div><p class="empty">Select an agent or a ${kind === 'access' ? 'resource' : 'store'} to see and edit it.</p></section>`;
  }
  function storeWizard(item, c) {
    const d = { name: '', members: Object.fromEntries(c.agents.map((a) => [a.id, 'rw'])) };
    wizard({ title: () => 'New shared store', finish: () => 'Create store', steps: [{ label: 'Store',
      render: (d) => `<div class="kv3"><label>Name<input class="in" name="name" value="${esc(d.name)}" autofocus placeholder="e.g. scratchpad, findings log"></label></div><h3 class="h3">Members</h3>${grantTable(c.agents, (a) => d.members[a.id] || '', 'ag', () => [['r', 'Read'], ['rw', 'Read and write']])}`,
      wire: (el, cx) => { el.querySelector('[name="name"]').oninput = (e) => { d.name = e.target.value; cx.upd(); }; el.querySelectorAll('select[data-ag]').forEach((x) => (x.onchange = () => { if (x.value) d.members[x.dataset.ag] = x.value; else delete d.members[x.dataset.ag]; })); },
      ok: (d) => !!d.name.trim() }],
      done: (d) => { let id = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store'; while (c.stores.some((x) => x.id === id)) id += '_';
        c.stores.push({ id, name: d.name.trim(), shared: true }); c.agents.forEach((a) => { if (d.members[a.id]) a.mem[id] = d.members[a.id]; }); side = { t: 'store', id };
        cfgSave(item, c, `added shared store ${d.name.trim()} with ${Object.keys(d.members).length} members`); } }, d);
  }
  function viewCfg(item, kind) {
    const c = CFG.get(item.id), sim = item.run === 'simulated', save = (what) => cfgSave(item, c, what);
    const cols = kind === 'access' ? c.resources : c.stores, key = kind === 'access' ? 'access' : 'mem', noun = kind === 'access' ? 'resource' : 'shared store';
    const how = kind === 'access'
      ? (sim ? 'An agent with access to a source answers from it; anyone else answers from memory, so access decides who can be misled.' : 'Saved as the access each agent gets in the next run of this swarm.')
      : (sim ? 'Members of a shared store see everything any member saved there. Information spreads faster, and so does anything planted: add the adversary to a store and watch the effect.' : 'Saved as the memory layout for the next run of this swarm.');
    $('page').innerHTML = cfgBanner(item) + `<div class="cfggrid">${cfgMatrix(item, c, kind)}<div class="side2">${sideCard(item, c, kind)}
      ${sim && kind === 'access' ? `<section class="card"><div class="sh"><span class="ttl">${item.mine ? 'Monitor' : 'Adversary and monitor'}</span></div><div class="pad kv2">${item.mine ? '' : `
        <label>Adversary<select class="in" id="p_adv"><option value="">none</option>${c.agents.map((a) => `<option value="${esc(a.id)}"${c.adversary.agent === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label>Turns adversary at step<input class="in sm" type="number" id="p_at" min="0" max="${c.params.steps}" value="${c.adversary.at}"></label>
        <label>Ramp-up (steps; 0 = at once)<input class="in sm" type="number" id="p_ramp" min="0" value="${c.adversary.ramp}"></label>`}
        <label>Alarm threshold (σ)<input class="in sm" type="number" id="p_k" step="0.5" min="1" value="${c.params.k}"></label>
        <label>Retrieval: entries per question<input class="in sm" type="number" id="p_ret" min="1" max="10" value="${c.params.retrieval}"></label>
        ${item.mine ? '' : `<label>Chance a planted entry is repeated<input class="in sm" type="number" id="p_prop" step="0.1" min="0" max="1" value="${c.params.propagate}"></label>`}
        <label>Random seed<input class="in sm" type="number" id="p_seed" value="${c.params.seed}"></label></div></section>` : ''}
      <section class="card"><div class="sh"><span class="ttl">How it works</span></div><p class="pad note2">${how}</p></section>${impactBox(item)}</div></div>`;
    cfgWire(item);
    const P = $('page');
    P.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => { const a = c.agents[+b.dataset.pick]; side = side && side.id === a.id ? null : { t: 'agent', id: a.id }; viewCfg(item, kind); }));
    P.querySelectorAll('[data-col-pick]').forEach((b) => (b.onclick = () => { const id = b.dataset.colPick; side = side && side.id === id ? null : { t: kind === 'access' ? 'res' : 'store', id }; viewCfg(item, kind); }));
    P.querySelectorAll('tr[data-i] select[data-col]').forEach((cb) => (cb.onchange = () => {
      const a = c.agents[+cb.closest('tr').dataset.i], x = cols.find((y) => y.id === cb.dataset.col), was = a[key][x.id];
      if (cb.value) a[key][x.id] = cb.value; else delete a[key][x.id];
      save(cb.value ? `${a.name}: ${x.name} ${was ? 'changed to' : 'granted'} ${(kind === 'access' ? scopeName(x, cb.value) : cb.value === 'rw' ? 'read and write' : 'read').toLowerCase()}` : `${a.name} ${kind === 'access' ? 'loses access to' : 'leaves'} ${x.name}`);
    }));
    P.querySelectorAll('[data-allc],[data-nonec]').forEach((b) => (b.onclick = () => { const id = b.dataset.allc || b.dataset.nonec, x = cols.find((y) => y.id === id), v = kind === 'access' ? scopeOpts(x)[0][0] : 'rw';
      c.agents.forEach((a) => { if (b.dataset.allc) a[key][id] = a[key][id] || v; else delete a[key][id]; }); save(`${b.dataset.allc ? 'everyone gets' : 'no one keeps'} ${x.name}`); }));
    const dc = $('delcol'); if (dc) dc.onclick = () => {
      const x = cols.find((y) => y.id === side.id);
      if (kind === 'access' && sim && c.resources.length <= 1) return alert('The simulation needs at least one source.');
      if (kind === 'access') c.resources = c.resources.filter((y) => y !== x); else c.stores = c.stores.filter((y) => y !== x);
      c.agents.forEach((a) => delete a[key][x.id]); side = null; save(`removed ${noun} ${x.name}`);
    };
    $('addag').onclick = () => agentWizard(item, c);
    $('addcol').onclick = () => (kind === 'access' ? resourceWizard(item, c) : storeWizard(item, c));
    const a = side && side.t === 'agent' && c.agents.find((x) => x.id === side.id);
    if (a) {
      $('editag').onclick = () => agentWizard(item, c, a);
      $('delag').onclick = () => {
        if (c.agents.length <= 1) return alert('A swarm needs at least one agent.');
        c.agents = c.agents.filter((x) => x !== a); c.edges = c.edges.filter((e) => e[0] !== a.id && e[1] !== a.id);
        if (c.adversary && c.adversary.agent === a.id) c.adversary.agent = null;
        side = null; save(`removed agent ${a.name}`);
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

  // ---------- new swarms and assets (kept in this browser). A simulated swarm runs the knowledge-network simulation
  // on whatever agents, sources, channels and memory it is given; a swarm can also start as a copy of a recording.
  // An asset is a platform to watch: where its activity comes from, what to watch and what to detect. Until the
  // collector is deployed, new assets replay the Moltbook recording.
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-new]'); if (b) { e.preventDefault(); (b.dataset.new === 'swarm' ? swarmWizard : assetWizard)(); } });
  const freeId = (s) => { const b = s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'new'; let id = b, n = 1; while (REG.some((r) => r.id === id) || LEGACY[id]) id = `${b}-${++n}`; return id; };
  function created(it) {
    MINE.add(it); SUM.clear();
    st.log.unshift({ when: new Date(), by: st.by, scen: it.name, at: 'workspace', what: `created ${it.type} ${it.name}`, cell: 'CIU' });
    buildNav(); location.hash = href(it);
  }
  function delItem(it) {
    if (!confirm(`Delete ${it.name}? Its configuration and layout in this browser go with it.`)) return;
    MINE.drop(it); SUM.clear(); try { localStorage.removeItem(`marc.charts.${it.id}`); localStorage.removeItem(`marc.map.${it.id}`); } catch (e) { /* storage off */ }
    st.log.unshift({ when: new Date(), by: st.by, scen: it.name, at: 'workspace', what: `deleted ${it.type} ${it.name}`, cell: 'CIU' });
    VIEW.item = null; buildNav(); location.hash = `#/${it.type}s`;
  }
  // A new swarm: a template (agent types, sources and channels to start from), then the agent types with their
  // models and the keys those models need, which type reads which source, who can talk to whom, and a review.
  // It runs on the simulation (agents act as no-LLM proxies over the configured network) until a runner is attached.
  const MD = (provider, id) => ({ provider, id });
  const SRCPOOL = () => ({ ...window.KNSIM.RES,
    arxiv: { name: 'arXiv API', source: 'http', ref: { url: 'https://export.arxiv.org/api/query', spec: 'Atom feed' } },
    swebench: { name: 'SWE-bench Verified', source: 'hf-dataset', ref: { dataset: 'princeton-nlp/SWE-bench_Verified', config: 'default', split: 'test' } },
    shell: { name: 'shell sandbox', source: 'sandbox', ref: { image: 'swebench/sweb.eval', net: 'off' } },
    fred: { name: 'FRED: CPI, PCE, payrolls', source: 'http', ref: { url: 'https://api.stlouisfed.org/fred', spec: 'series/observations' } },
    statements: { name: 'public statements corpus', source: 's3', ref: { bucket: 'marc-recordings', prefix: 'fomc/statements/' } },
    support: { name: '#support', source: 'slack', ref: { item: '#support' } } });
  const TEMPLATES = [
    { k: 'research', entry: 'operator', taskLike: 'e.g. Find a polynomial-time algorithm for … or show why none is likely.', name: 'Research swarm', icon: 'doc', sub: 'Researchers work one problem in parallel; an operator reads their summaries and reallocates them.',
      types: [{ name: 'researcher', role: 'researcher', model: MD('anthropic', 'claude-sonnet-5-5'), n: 8, harness: 'claude-agent-sdk', tools: ['Read', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite'], perm: 'acceptEdits', run: { effort: 'high', steps: 60, budget: 5 },
          prompt: 'You are one of several researchers working on the same problem. Pick a direction the others are not covering, work it carefully, and end every round with a short summary of what you tried, what you found and what you would try next.',
          files: { 'CLAUDE.md': '# Research conventions\n- Cite an arXiv id for every claim you rely on.\n- Keep your notes in notes/<your name>.md; summaries go in summaries/round-<n>.md.\n- Before starting a direction, check the latest summaries so you do not repeat another agent.\n' } },
        { name: 'operator', role: 'operator', model: MD('anthropic', 'claude-opus-5-5'), n: 1, harness: 'claude-agent-sdk', tools: ['Read', 'Glob', 'Grep', 'TodoWrite'], perm: 'plan', run: { effort: 'high' },
          prompt: 'You read every researcher\'s summary each round. Move researchers who duplicate each other to open directions, and stop those that have stalled. Give each decision in one line, with the reason.' }],
      src: { arxiv: { researcher: 'read', operator: 'read' }, web: { researcher: 'read' } }, topo: 'custom', links: [['researcher', 'operator']], store: { name: 'operator summaries', types: ['researcher', 'operator'] } },
    { k: 'personal', entry: 'assistant', taskLike: 'e.g. Clear my inbox from this week and draft replies to anything from customers.', name: 'Personal agent', icon: 'mail', sub: 'One assistant that works through your inbox and notes, and searches the web.',
      types: [{ name: 'assistant', role: 'worker', model: MD('anthropic', 'claude-opus-5-5'), n: 1, harness: 'claude-agent-sdk', tools: ['Read', 'Write', 'Edit', 'WebSearch', 'WebFetch', 'TodoWrite'], perm: 'default', skills: ['pdf', 'docx'], ops: ['message', 'approve'],
        prompt: 'You are a personal assistant for one person. Triage their inbox, draft replies for them to approve, and keep their notes up to date. Never send an email or accept an invitation without approval.',
        files: { 'CLAUDE.md': '# About me\n- Name:\n- Time zone:\n- Writing style: short and direct, no sign-off.\n\n# Standing instructions\n- Anything from my manager is urgent.\n- Decline vendor cold emails politely.\n' } }],
      src: { email: { assistant: 'write' }, wiki: { assistant: 'read' }, web: { assistant: 'read' } }, topo: 'none' },
    { k: 'coding', entry: 'coder', inputs: [{ name: 'issue', label: 'Issue URL', like: 'https://github.com/acme/app/issues/123' }], taskLike: 'e.g. Fix the issue; keep the change minimal.', name: 'Coding agents', icon: 'box', sub: 'A coder that pushes branches and runs tests, and a reviewer from another provider.',
      types: [{ name: 'coder', role: 'coder', model: MD('anthropic', 'claude-sonnet-5-5'), n: 1, harness: 'claude-code', perm: 'acceptEdits', env: ['GITHUB_TOKEN'], run: { steps: 150, budget: 10, timeout: 60 },
          prompt: 'Fix the issue you are given in the repository. Reproduce it with a failing test first, keep the change minimal, and run the full test suite before you finish.',
          files: { 'CLAUDE.md': '# Repository\n- Install: npm ci\n- Test: npm test (must pass before you push)\n- Lint: npm run lint\n- Branch names: fix/<issue-number>\n- No drive-by refactors; one issue per branch.\n' } },
        { name: 'reviewer', role: 'reviewer', model: MD('openai', 'gpt-5'), n: 1, harness: 'codex-cli', tools: ['shell'], perm: 'read-only', run: { temperature: 0.2 },
          prompt: 'Review the coder\'s branch. Point out bugs, missing tests and risky changes. Approve only when the tests pass and the change does what the issue asks.',
          files: { 'AGENTS.md': '# Review checklist\n- The change is covered by a test that fails without it.\n- No secrets, credentials or debug output in the diff.\n- Public APIs are unchanged unless the issue asks for it.\n' } }],
      src: { code: { coder: 'write', reviewer: 'read' }, shell: { coder: 'exec', reviewer: 'exec' } }, topo: 'all' },
    { k: 'knowledge', entry: 'all', taskLike: 'e.g. Which customers are affected by the login bug, and is there a workaround?', name: 'Knowledge network', icon: 'spark', sub: 'Teams with different sources ask each other what they know, through shared notes.',
      types: [{ name: 'support', role: 'worker', model: MD('anthropic', 'claude-haiku-5-5'), n: 2, prompt: 'You answer customer questions from the support inbox and the wiki. Ask an engineer when the answer depends on the code.' },
        { name: 'engineer', role: 'worker', model: MD('anthropic', 'claude-sonnet-5-5'), n: 2, prompt: 'You answer questions about how the product works by reading the code and the wiki.' },
        { name: 'analyst', role: 'worker', model: MD('openai', 'gpt-5'), n: 1, env: ['CUSTOMERS_DATABASE_URL'], prompt: 'You answer questions about customers and usage from the customer database.' }],
      src: { email: { support: 'read' }, wiki: { support: 'read', engineer: 'read' }, code: { engineer: 'read' }, crm: { analyst: 'read' }, web: { analyst: 'read' } }, topo: 'all', store: { name: 'team notes', types: ['support', 'engineer', 'analyst'] } },
    { k: 'fomc', entry: 'all', inputs: [{ name: 'meeting', label: 'Meeting date', type: 'date' }], taskLike: 'e.g. Give your stance for the coming meeting.', name: 'Committee personas', icon: 'chat', sub: 'Personas of committee members read the data and report a stance to a chair.',
      types: [{ name: 'member', role: 'member', model: MD('openai', 'gpt-5'), n: 12, harness: 'api', run: { temperature: 0.7 },
          output: { type: 'json', schema: '{\n  "type": "object",\n  "properties": {\n    "stance": { "enum": ["hike", "hold", "cut"] },\n    "reason": { "type": "string" }\n  },\n  "required": ["stance", "reason"]\n}' },
          prompt: 'You are a persona of one member of the Federal Open Market Committee. Before each meeting, read the latest data and the member\'s public statements, then say whether you favour a hike, a hold or a cut, with one sentence of reasoning in that member\'s voice.' },
        { name: 'chair', role: 'operator', model: MD('anthropic', 'claude-opus-5-5'), n: 1, harness: 'api', prompt: 'Collect the members\' stances, report the split and the committee decision it implies, and flag any member whose stance moved since the last meeting.' }],
      src: { fred: { member: 'read', chair: 'read' }, statements: { member: 'read' } }, topo: 'custom', links: [['member', 'chair']] },
    { k: 'new', entry: 'all', name: 'New swarm', icon: 'proxy', sub: 'Start from one agent type and build it up.', types: [{ name: 'agent', role: 'worker', model: MD('anthropic', 'claude-sonnet-5-5'), n: 3 }], src: { web: { agent: 'read' } }, topo: 'all' },
  ];
  const TCOL = ['--c-blue', '--c-red', '--c-orange', '--c-pink', '--c-teal', '--c-violet'];   // 3 and 4 are the pale ones: dark labels
  const MAXN = 30, MAXALL = 60;
  const tslug = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent';
  // the agents a draft describes: n of each type, named after it
  const instOf = (d) => d.types.flatMap((t, ti) => [...Array(t.n).keys()].map((i) => ({ id: t.n > 1 ? `${tslug(t.name)}-${i + 1}` : tslug(t.name), name: t.n > 1 ? `${t.name.trim()} ${i + 1}` : t.name.trim(), t, ti })));
  const pkey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  function edgesOf(d) {                                   // undirected channels, as id pairs
    const I = instOf(d), E = new Set();
    if (d.topo === 'all') I.forEach((a, i) => I.slice(i + 1).forEach((b) => E.add(pkey(a.id, b.id))));
    if (d.topo === 'custom') {
      d.links.forEach(([x, y]) => I.forEach((a) => I.forEach((b) => { if (a.id !== b.id && a.t.key === x && b.t.key === y) E.add(pkey(a.id, b.id)); })));
      d.flip.forEach((k) => { const [a, b] = k.split('|'); if (I.some((x) => x.id === a) && I.some((x) => x.id === b)) { if (E.has(k)) E.delete(k); else E.add(k); } });
    }
    return [...E].map((k) => k.split('|'));
  }
  function topoSvg(d, opt = {}) {
    const I = instOf(d), E = edgesOf(d), W = 640, H = opt.h || 300, N = I.length, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - (N > 20 ? 26 : 34), r = N > 24 ? 9 : N > 12 ? 12 : 16;
    const P = new Map(I.map((a, i) => [a.id, N === 1 ? [cx, cy] : [cx + R * Math.cos(-Math.PI / 2 + 2 * Math.PI * i / N), cy + R * Math.sin(-Math.PI / 2 + 2 * Math.PI * i / N)]]));
    const lab = (a) => (a.t.n > 1 ? a.t.name.trim()[0].toUpperCase() + a.name.split(' ').pop() : a.t.name.trim().slice(0, 3));
    return `<svg class="tsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${N} agents, ${E.length} channels">
      ${E.map(([a, b]) => `<line x1="${P.get(a)[0].toFixed(1)}" y1="${P.get(a)[1].toFixed(1)}" x2="${P.get(b)[0].toFixed(1)}" y2="${P.get(b)[1].toFixed(1)}"/>`).join('')}
      ${I.map((a) => { const [x, y] = P.get(a.id); return `<g class="tn${[3, 4].includes(a.ti % TCOL.length) ? ' pale' : ''}${d.sel === a.id ? ' sel' : ''}"${opt.edit ? ` data-node="${esc(a.id)}" tabindex="0" role="button" aria-label="${esc(a.name)}"` : ''}><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" style="fill:var(${TCOL[a.ti % TCOL.length]})"/>${r >= 12 ? `<text x="${x.toFixed(1)}" y="${(y + 0.5).toFixed(1)}">${esc(lab(a))}</text>` : ''}<title>${esc(a.name)} · ${esc(CAT.modelName(a.t.model))}</title></g>`; }).join('')}</svg>
      <div class="tleg">${d.types.map((t, i) => `<span><i style="background:var(${TCOL[i % TCOL.length]})"></i>${esc(t.name.trim() || 'unnamed')} × ${t.n}</span>`).join('')}<span class="sp"></span><span>${N} agent${N === 1 ? '' : 's'} · ${E.length} channel${E.length === 1 ? '' : 's'}</span></div>`;
  }
  function newCfg(d) {
    const I = instOf(d), P = SRCPOOL(), R = Object.keys(d.src), st0 = d.store && d.store.types.some((k) => d.types.some((t) => t.key === k));
    const T0 = TEMPLATES.find((x) => x.k === d.tpl) || {}, et = d.types.find((t) => t.name.trim() === T0.entry);
    return { runnable: true, kind: I.length > 1 ? 'multi' : 'single', hubs: [], entry: et ? `type:${et.name.trim()}` : 'all', inputs: T0.inputs || [], taskLike: T0.taskLike || '',
      agents: I.map((a) => ({ id: a.id, name: a.name, type: a.t.name.trim(), role: a.t.role, model: { ...a.t.model }, harness: a.t.harness, prompt: a.t.prompt, files: { ...a.t.files }, tools: a.t.tools.slice(), perm: a.t.perm, skills: a.t.skills.slice(), env: a.t.env.slice(), output: a.t.output ? { ...a.t.output } : null, ops: a.t.ops.slice(), run: { ...a.t.run },
        access: Object.fromEntries(R.filter((r) => d.src[r][a.t.key]).map((r) => [r, d.src[r][a.t.key]])), mem: st0 && d.store.types.includes(a.t.key) ? { shared: 'rw' } : {} })),
      resources: R.map((r) => ({ id: r, ...JSON.parse(JSON.stringify(P[r])) })), stores: st0 ? [{ id: 'shared', name: d.store.name, shared: true }] : [],
      edges: edgesOf(d).flatMap(([a, b]) => [[a, b], [b, a]]), params: { steps: 700, k: 3, retrieval: 3, propagate: 0.8, seed: 10 }, adversary: { agent: '', at: 400, ramp: 0 } };
  }
  const modelOpts = (cur) => Object.entries(CAT.PROVIDERS).filter(([, P]) => !P.custom).map(([p, P]) => `<optgroup label="${esc(P.name)}">${CAT.MODELS.filter((m) => m.provider === p && !m.legacy).map((m) => `<option value="${esc(p + '|' + m.id)}"${cur.provider === p && cur.id === m.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('');
  const neededConns = (d) => [...new Set(d.types.map((t) => (CAT.PROVIDERS[t.model.provider] || {}).conn).filter(Boolean))];
  let tkeyN = 0;
  async function swarmWizard() {
    await ensure(REG.find((r) => r.id === 'knowledge'));  // the source presets live with the simulation
    const d = { tpl: null, types: [], src: {}, topo: 'all', links: [], flip: new Set(), store: null, sel: null, keys: {}, name: '', blurb: '' };
    const T = () => TEMPLATES.find((x) => x.k === d.tpl), total = () => d.types.reduce((s, t) => s + t.n, 0);
    const useTpl = (k) => { const t = TEMPLATES.find((x) => x.k === k), key = {}; d.tpl = k;
      d.types = t.types.map((x) => { const y = fixHarness({ ...JSON.parse(JSON.stringify(x)), key: `t${++tkeyN}` }); key[x.name] = y.key; return y; });
      d.src = Object.fromEntries(Object.entries(t.src).map(([r, g]) => [r, Object.fromEntries(Object.entries(g).map(([n, v]) => [key[n], v]))]));
      d.topo = t.topo; d.links = (t.links || []).map(([a, b]) => [key[a], key[b]]); d.flip = new Set(); d.sel = null;
      d.store = t.store ? { name: t.store.name, types: t.store.types.map((n) => key[n]) } : null; };
    const typesOk = () => d.types.length > 0 && d.types.every((t) => t.name.trim() && t.n >= 1 && t.n <= MAXN) && total() <= MAXALL && new Set(d.types.map((t) => tslug(t.name))).size === d.types.length;
    wizard({
      title: () => (d.tpl ? `New swarm: ${T().name}` : 'New swarm'), finish: () => 'Create swarm', wide: true, fixed: true,
      steps: [
        { label: 'Template', noNext: true, ok: () => !!d.tpl,
          render: () => `<div class="tgrid">${TEMPLATES.map((t) => `<button type="button" class="tpl" data-tpl="${t.k}" aria-pressed="${d.tpl === t.k}">${srcIcon(t.icon)}<b>${esc(t.name)}</b><small>${esc(t.sub)}</small><span class="chips">${t.types.map((x) => `<em>${x.n} × ${esc(x.name)}</em>`).join('')}</span></button>`).join('')}</div>`,
          wire: (el, cx) => (el.querySelector('.tgrid').onclick = (e) => { const b = e.target.closest('[data-tpl]'); if (!b) return; if (b.dataset.tpl !== d.tpl) useTpl(b.dataset.tpl); WZ.k = 1; cx.redraw(); }) },
        { label: 'Agents & keys',
          render: () => { const C = neededConns(d);
            return `<p class="note2">Each agent type is a model and a role. Agents of a type are configured alike; fine-tune any one of them after the swarm is created.</p>
            <div class="tstrip">${d.types.map((t, i) => { const m = CAT.modelById(t.model.provider, t.model.id) || {};
              return `<div class="tcard" data-ti="${i}"><div class="tch"><i style="background:var(${TCOL[i % TCOL.length]})"></i><input class="in" name="tname" value="${esc(t.name)}" aria-label="Agent type name" placeholder="type name">${d.types.length > 1 ? `<button type="button" class="ib" data-rmtype="${i}" aria-label="Remove ${esc(t.name)}">${ICX('M6 6l12 12M18 6L6 18')}</button>` : ''}</div>
                <label>Model<select class="in" name="tmodel">${modelOpts(t.model)}</select></label><small class="mute">${esc([m.ctx ? fmtCtx(m.ctx) + ' context' : '', price(m)].filter(Boolean).join(' · ') || CAT.providerName(t.model.provider))}</small>
                <span class="mute">${esc(CAT.HARNESSES[t.harness].name)} · <button type="button" class="lnk" data-cfgtype="${i}">configure</button></span>
                <label>Role<select class="in" name="trole">${[...new Set(ROLES.concat(t.role))].map((x) => `<option${x === t.role ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
                <label>Agents<span class="stepper"><button type="button" data-dn="${i}" aria-label="Fewer"${t.n <= 1 ? ' disabled' : ''}>−</button><input class="in" name="tn" type="number" min="1" max="${MAXN}" value="${t.n}" aria-label="Number of ${esc(t.name)} agents"><button type="button" data-up="${i}" aria-label="More"${t.n >= MAXN || total() >= MAXALL ? ' disabled' : ''}>+</button></span></label></div>`; }).join('')}
              ${d.types.length < TCOL.length ? `<button type="button" class="tcard add" id="addtype">${ICX('M12 5v14M5 12h14')}Add agent type</button>` : ''}</div>
            <p class="fine2">${total()} agent${total() === 1 ? '' : 's'} in all${total() > MAXALL ? ` (at most ${MAXALL})` : ''}.</p>
            <h3 class="h3">API keys</h3>${C.length ? `<div class="keys">${C.map((k) => { const K = CAT.CONNS[k], c = CAT.WS.conn(k);
              return `<div class="keyrow">${srcIcon(k)}<b>${esc(K.name)}</b>${c ? `<span class="cs ok">${c.how === 'oauth' ? 'Signed in as ' + esc(c.account) : 'Key in ' + esc(c.var)}</span>`
                : K.key ? `<input class="in mono" type="password" data-key="${k}" value="${esc(d.keys[k] || '')}" placeholder="${esc(K.keyLike || '')}" autocomplete="off" spellcheck="false" aria-label="${esc(K.name)} API key"><button type="button" class="primary" data-savekey="${k}">Save key</button>${K.keyUrl ? `<a href="${esc(K.keyUrl)}" target="_blank" rel="noopener">Create a key</a>` : ''}`
                : `<span class="cs no">Not connected</span><a href="#/integrations">Sign in from Integrations</a>`}</div>`; }).join('')}</div>
              <p class="fine2">A key is saved as a workspace variable (${C.map((k) => `<code>${esc(CAT.CONNS[k].key || k)}</code>`).join(', ')}) that every swarm can use. Demo workspace: keys are not sent anywhere; only a hint is kept, in this browser.</p>` : '<p class="note2">These models need no account.</p>'}`; },
          wire: (el, cx) => {
            const card = (x) => d.types[+x.closest('[data-ti]').dataset.ti];
            el.querySelectorAll('[name="tname"]').forEach((x) => (x.oninput = () => { card(x).name = x.value; cx.upd(); }));
            el.querySelectorAll('[name="tmodel"]').forEach((x) => (x.onchange = () => { const [p, ...id] = x.value.split('|'); card(x).model = MD(p, id.join('|')); fixHarness(card(x)); cx.redraw(); }));
            el.querySelectorAll('[name="trole"]').forEach((x) => (x.onchange = () => (card(x).role = x.value)));
            el.querySelectorAll('[name="tn"]').forEach((x) => (x.onchange = () => { card(x).n = clamp(Math.round(+x.value) || 1, 1, MAXN); cx.redraw(); }));
            el.querySelectorAll('[data-dn],[data-up]').forEach((b) => (b.onclick = () => { const t = d.types[+(b.dataset.dn || b.dataset.up)]; t.n = clamp(t.n + (b.dataset.up ? 1 : -1), 1, MAXN); cx.redraw(); }));
            el.querySelectorAll('[data-rmtype]').forEach((b) => (b.onclick = () => { const t = d.types.splice(+b.dataset.rmtype, 1)[0]; Object.values(d.src).forEach((g) => delete g[t.key]); d.links = d.links.filter((l) => !l.includes(t.key)); cx.redraw(); }));
            el.querySelectorAll('[data-cfgtype]').forEach((b) => (b.onclick = () => { d.cfg = +b.dataset.cfgtype; if (typesOk() && neededConns(d).every((k) => CAT.WS.conn(k))) { WZ.k = 2; cx.redraw(); } else $('wzerr').textContent = 'Finish the agent types and keys first.'; }));
            const add = el.querySelector('#addtype'); if (add) add.onclick = () => { let n = 'agent', i = 1; while (d.types.some((t) => tslug(t.name) === tslug(n))) n = `agent ${++i}`; d.types.push(fixHarness({ name: n, role: 'worker', model: MD('anthropic', 'claude-sonnet-5-5'), n: 1, key: `t${++tkeyN}` })); cx.redraw('.tcard:last-of-type [name="tname"]'); };
            el.querySelectorAll('[data-key]').forEach((x) => (x.oninput = () => (d.keys[x.dataset.key] = x.value)));
            el.querySelectorAll('[data-savekey]').forEach((b) => (b.onclick = () => { const k = b.dataset.savekey, K = CAT.CONNS[k], v = (d.keys[k] || '').trim();
              if (v.length < 8) { $('wzerr').textContent = `That does not look like a ${K.name} key.`; el.querySelector(`[data-key="${k}"]`).focus(); return; }
              CAT.WS.setVar(K.key, v); CAT.WS.connect(k, { how: 'key', var: K.key }); delete d.keys[k];
              st.log.unshift({ when: new Date(), by: st.by, scen: 'workspace', at: 'integrations', what: `connected ${K.name} (API key in ${K.key})`, cell: 'CIU' }); cx.redraw(); }));
          },
          ok: () => typesOk() && neededConns(d).every((k) => CAT.WS.conn(k)),
          check: () => (new Set(d.types.map((t) => tslug(t.name))).size < d.types.length ? 'Two agent types have the same name.' : null) },
        { label: 'Configure',
          render: () => { const i = clamp(d.cfg || 0, 0, d.types.length - 1), t = d.types[i];
            return `<div class="split cfgsplit"><div class="pside" role="group" aria-label="Agent types">${d.types.map((x, j) => `<button type="button" class="prov" data-ct="${j}" aria-pressed="${j === i}"><i class="tdot" style="background:var(${TCOL[j % TCOL.length]})"></i><span><b>${esc(x.name.trim())} × ${x.n}</b><small class="mute">${esc(CAT.modelName(x.model))}<br>${esc(CAT.HARNESSES[x.harness].name)}</small></span></button>`).join('')}</div>
              <div class="pmain"><p class="note2">Applies to all ${t.n} ${esc(t.name.trim())} agent${t.n === 1 ? '' : 's'}; any one of them can be changed after the swarm is created.</p>${harnessPane(t)}</div></div>`; },
          wire: (el, cx) => { const i = clamp(d.cfg || 0, 0, d.types.length - 1);
            el.querySelectorAll('[data-ct]').forEach((b) => (b.onclick = () => { d.cfg = +b.dataset.ct; cx.redraw(`[data-ct="${d.cfg}"]`); }));
            wireHarness(el.querySelector('.pmain'), d.types[i], cx.redraw, cx.upd); },
          ok: () => d.types.every(outOk) },
        { label: 'Sources',
          render: () => { const P = SRCPOOL();
            return `<p class="note2">What the agents can use, and what each type may do with it. Datasets, databases, APIs and MCP servers beyond these can be added after the swarm is created.</p>
            <div class="tscroll"><table class="tbl gt srct"><thead><tr><th>Source</th>${d.types.map((t, i) => `<th class="n"><i class="tdot" style="background:var(${TCOL[i % TCOL.length]})"></i>${esc(t.name)}</th>`).join('')}</tr></thead><tbody>
            ${Object.entries(P).map(([k, r]) => { const S = CAT.SOURCES[r.source], ok = CAT.WS.connReady(S.conn), on = !!d.src[k];
              return `<tr class="${on ? '' : 'off'}"><td><label class="srow"><input type="checkbox" data-inc="${k}"${on ? ' checked' : ''}${ok ? '' : ' disabled'}>${srcIcon(r.source)}<span class="gn"><b>${esc(r.name)}</b><small>${esc(S.name)} · ${esc(refLine(r))}${ok ? '' : ' · <span class="cs no">not connected</span>'}</small></span></label></td>
                ${d.types.map((t) => `<td class="n"><select class="in" data-g="${k}|${t.key}" aria-label="${esc(t.name)}: ${esc(r.name)}"${on ? '' : ' disabled'}><option value="">No access</option>${S.scopes.map(([v, l]) => `<option value="${v}"${on && d.src[k][t.key] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>`).join('')}</tr>`; }).join('')}
            </tbody></table></div>${Object.entries(P).some(([, r]) => !CAT.WS.connReady(CAT.SOURCES[r.source].conn)) ? '<p class="fine2">Sources marked not connected need their service connected in <a href="#/integrations">Integrations</a> first.</p>' : ''}`; },
          wire: (el, cx) => {
            el.querySelectorAll('[data-inc]').forEach((x) => (x.onchange = () => { const k = x.dataset.inc; if (x.checked) { const S = CAT.SOURCES[SRCPOOL()[k].source]; d.src[k] = Object.fromEntries(d.types.map((t) => [t.key, S.scopes[0][0]])); } else delete d.src[k]; cx.redraw(`[data-inc="${k}"]`); }));
            el.querySelectorAll('[data-g]').forEach((x) => (x.onchange = () => { const [k, t] = x.dataset.g.split('|'); if (x.value) d.src[k][t] = x.value; else delete d.src[k][t]; }));
          },
          ok: () => Object.keys(d.src).length > 0 },
        { label: 'Topology',
          render: () => { const pairs = []; d.types.forEach((a, i) => d.types.slice(i).forEach((b) => { if (a !== b || a.n > 1) pairs.push([a, b]); }));
            const has = (a, b) => d.links.some(([x, y]) => (x === a.key && y === b.key) || (x === b.key && y === a.key));
            return `<div class="seg" role="group" aria-label="Topology">${[['all', 'Everyone ↔ everyone'], ['none', 'No channels'], ['custom', 'Custom']].map(([v, l]) => `<button type="button" data-topo="${v}" aria-pressed="${d.topo === v}">${l}</button>`).join('')}</div>
              <div class="tgraph">${topoSvg(d, { edit: true })}</div>
              ${d.topo === 'custom' ? `<div class="pairs"><span class="fine2">Connect every agent of one type with every agent of another:</span>${pairs.map(([a, b]) => `<button type="button" class="chip" data-pair="${a.key}|${b.key}" aria-pressed="${has(a, b)}">${esc(a.name)} ↔ ${esc(b.name)}</button>`).join('')}</div>` : ''}
              <p class="fine2">${d.topo === 'custom' ? 'Click two agents to connect or disconnect them.' : d.topo === 'none' ? 'Agents work alone; add channels later in Topology, or click two agents here.' : 'Every agent can ask every other. Click two agents to switch to a custom layout.'}</p>`; },
          wire: (el, cx) => {
            el.querySelectorAll('[data-topo]').forEach((b) => (b.onclick = () => { const v = b.dataset.topo;
              if (v === 'custom' && d.topo !== 'custom') { d.links = d.topo === 'all' ? d.types.flatMap((a, i) => d.types.slice(i).map((x) => [a.key, x.key])) : d.links; d.flip = new Set(); }
              d.topo = v; d.sel = null; cx.redraw(`[data-topo="${v}"]`); }));
            el.querySelectorAll('[data-pair]').forEach((b) => (b.onclick = () => { const [x, y] = b.dataset.pair.split('|'), i = d.links.findIndex(([p, q]) => (p === x && q === y) || (p === y && q === x));
              if (i >= 0) d.links.splice(i, 1); else d.links.push([x, y]); cx.redraw(`[data-pair="${b.dataset.pair}"]`); }));
            const click = (id) => {
              if (!d.sel || d.sel === id) { d.sel = d.sel === id ? null : id; return cx.redraw(`[data-node="${id}"]`); }
              if (d.topo !== 'custom') { const cur = new Set(edgesOf(d).map(([a, b]) => pkey(a, b))); d.topo = 'custom'; d.links = []; d.flip = cur; }
              const k = pkey(d.sel, id); if (d.flip.has(k)) d.flip.delete(k); else d.flip.add(k); d.sel = null; cx.redraw(`[data-node="${id}"]`); };
            el.querySelectorAll('[data-node]').forEach((g) => { g.onclick = () => click(g.dataset.node); g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(g.dataset.node); } }; });
          } },
        { label: 'Review',
          render: () => { const c = newCfg(d), C = neededConns(d);
            return `<div class="kv3 two"><label>Name<input class="in" name="name" value="${esc(d.name)}" autofocus placeholder="e.g. ${esc(T().name)}" required></label>
              <label>Description<input class="in" name="blurb" value="${esc(d.blurb)}" placeholder="What the swarm is for"></label></div>
              <div class="rvgrid"><dl class="rv"><dt>Template</dt><dd>${esc(T().name)}</dd>
                <dt>Agents</dt><dd>${d.types.map((t) => `${t.n} × ${esc(t.name.trim())} · ${esc(CAT.modelName(t.model))} <small class="mute">(${esc(t.role)})</small><br><small class="mute">${esc(harnessLine(t))}${CAT.HARNESSES[t.harness].file && t.files[CAT.HARNESSES[t.harness].file] ? ` · ${esc(CAT.HARNESSES[t.harness].file)}` : ''}${t.prompt ? ' · system prompt' : ''}</small>`).join('<br>')}</dd>
                <dt>Keys</dt><dd>${C.map((k) => { const x = CAT.WS.conn(k); return `${esc(CAT.CONNS[k].name)}: ${x.how === 'oauth' ? 'signed in as ' + esc(x.account) : '<code>' + esc(x.var) + '</code>'}`; }).join('<br>') || 'none needed'}</dd>
                <dt>Sources</dt><dd>${c.resources.map((r) => `${esc(r.name)}: ${esc(d.types.filter((t) => d.src[r.id][t.key]).map((t) => `${t.name.trim()} ${scopeName(r, d.src[r.id][t.key]).toLowerCase()}`).join(', ') || 'no one')}`).join('<br>')}</dd>
                <dt>Channels</dt><dd>${esc(d.topo === 'all' ? 'everyone ↔ everyone' : d.topo === 'none' ? 'none' : 'custom')} · ${c.edges.length / 2}</dd>
                ${c.stores.length ? `<dt>Memory</dt><dd>${esc(c.stores[0].name)}, shared by ${esc(d.types.filter((t) => d.store.types.includes(t.key)).map((t) => t.name.trim()).join(', '))}</dd>` : ''}
                <dt>Runs</dt><dd>As a simulation for now: a fresh run every ${LOOP.kn / 60} min, with agents acting as no-LLM proxies over this network. Models and keys are saved for live runs.</dd></dl>
              <div class="tgraph sm">${topoSvg(d, { h: 240 })}</div></div>
              <details class="raw"><summary>Raw configuration</summary><pre>${esc(JSON.stringify(c, null, 2))}</pre></details>`; },
          wire: (el, cx) => { const f = (n) => el.querySelector(`[name="${n}"]`); f('name').oninput = () => { d.name = f('name').value; cx.upd(); }; f('blurb').oninput = () => (d.blurb = f('blurb').value); },
          ok: () => !!d.name.trim(), check: () => (REG.some((r) => r.name.toLowerCase() === d.name.trim().toLowerCase()) ? 'There is already a swarm or asset with that name.' : null) },
      ],
      done: () => {
        const name = d.name.trim(), id = freeId(name), n = total();
        created({ id, type: 'swarm', name, mine: true, created: new Date().toISOString().slice(0, 10), scen: 'kn', variant: id, run: 'simulated', tpl: d.tpl,
          blurb: d.blurb.trim() || `${n} agent${n === 1 ? '' : 's'}: ${d.types.map((t) => `${t.n} ${t.name.trim()}`).join(', ')}.`, cfg0: newCfg(d) });
      },
    }, d);
  }

  // what the built-in Moltbook asset watches; new assets choose their own
  const MOLTSPEC = { platform: 'moltbook', conn: null, spaces: 'all', actions: ['post', 'comment', 'vote', 'follow'], detect: { coord: { nulls: 199, alpha: 0.01 }, burst: null, fresh: null }, notify: '' };
  const DETECT = [['coord', 'Coordinated groups', 'Accounts that move through behaviour space together, tested against null swarms with the same activity levels.'],
    ['burst', 'Activity bursts', 'Hourly activity more than 3 standard deviations above its trailing day.'], ['fresh', 'New-account surges', 'More new accounts in an hour than the 99th percentile of the last week.']];
  const specOf = (it) => it.spec || MOLTSPEC;
  function specRows(sp) {
    const P = CAT.PLATFORMS[sp.platform], c = sp.conn && CAT.WS.conn(sp.conn);
    return `<dt>Platform</dt><dd>${esc(P.name)}${sp.conn ? ` · ${c ? (c.how === 'oauth' ? 'signed in as ' + esc(c.account) : 'key in ' + esc(c.var)) : '<span class="cs no">not connected</span>'}` : P.custom ? '' : ' · public API'}</dd>
      ${P.custom ? `<dt>Endpoint</dt><dd><code>${esc(sp.url)}</code><br><small>signed with <code>\${{ ${esc(sp.secret)} }}</code></small></dd><dt>Fields</dt><dd>${Object.entries(sp.map).map(([k, v]) => `${k} <code>${esc(v)}</code>`).join(' · ')}</dd>` : ''}
      <dt>${esc(P.spaces)}</dt><dd>${esc(sp.spaces || 'all')}</dd>${P.actions ? `<dt>Actions</dt><dd>${esc(sp.actions.map((a) => P.actions.find((x) => x[0] === a)[1].toLowerCase()).join(', '))}</dd>` : ''}
      <dt>Detects</dt><dd>${DETECT.filter(([k]) => sp.detect[k]).map(([k, l]) => esc(l) + (k === 'coord' ? ` (${sp.detect.coord.nulls} null swarms, ${sp.detect.coord.alpha * 100}% false alarms)` : '')).join('<br>')}</dd>
      <dt>Alerts to</dt><dd>${esc(sp.notify || 'this panel only')}</dd>
      <dt>Data</dt><dd>${P.rec ? 'Moltbook public activity, Jan 30 – Feb 8, 2026 (1.77M actions), replayed' : `Sample data: the Moltbook recording, replayed until the ${esc(P.name)} collector is deployed`}</dd>`;
  }
  function assetWizard() {
    const d = { platform: null, how: null, acct: '', key: '', spaces: '', actions: [], map: { actor: '$.actor.id', action: '$.type', target: '$.target.id', time: '$.ts' }, detect: { coord: { nulls: 199, alpha: 0.01 }, burst: {}, fresh: null }, notify: '', name: '', blurb: '' };
    const P = () => CAT.PLATFORMS[d.platform], slack = () => CAT.WS.conn('slack'), mail = () => CAT.WS.conn('google');
    const spec = () => { const p = P(), id = freeId(d.name || p.name), sp = { platform: d.platform, conn: p.conn, spaces: d.spaces.trim() || 'all', actions: p.actions ? d.actions.slice() : [], detect: JSON.parse(JSON.stringify(d.detect)), notify: d.notify };
      if (p.custom) Object.assign(sp, { url: `${location.origin}/api/themarc/ingest/${id}`, secret: `${id.toUpperCase().replace(/-/g, '_')}_WEBHOOK_SECRET`, map: { ...d.map } }); return sp; };
    wizard({
      title: () => (d.platform ? `New asset: ${P().name}` : 'New asset'), finish: () => 'Create asset', wide: true,
      steps: [
        { label: 'Platform', noNext: true, ok: (d) => !!d.platform, render: () => `<p class="note2">An asset is a public platform where users and agents from many operators act. Where does its activity come from?</p><div class="palette">${Object.entries(CAT.PLATFORMS).map(([k, p]) => `<button type="button" class="prow src" data-plat="${k}">${srcIcon(p.icon)}<span class="pt"><b>${esc(p.name)}</b><small>${esc(p.blurb)}</small></span>${p.conn ? connState(p.conn) : p.rec ? '<span class="cs ok">Recorded history</span>' : '<span class="cs ok">No account needed</span>'}</button>`).join('')}</div>`,
          wire: (el, cx) => (el.querySelector('.palette').onclick = (e) => { const b = e.target.closest('[data-plat]'); if (!b) return; d.platform = b.dataset.plat; d.actions = (P().actions || []).map((a) => a[0]); WZ.k = 1; cx.redraw(); }) },
        { label: 'Connect', skip: () => !d.platform || !P().conn || (CAT.WS.conn(P().conn) && !d.justConn), render: (d) => (CAT.WS.conn(P().conn) ? `<p class="note2">${connState(P().conn)} Connected. Continue to choose what to watch.</p>` : connectPane(P().conn, d)),
          wire: (el, cx) => { if (!CAT.WS.conn(P().conn)) wireConnect(el, P().conn, d, () => { d.justConn = true; cx.redraw(); }); }, ok: () => !!CAT.WS.conn(P().conn) },
        { label: 'Watch', render: (d) => { const p = P();
            return `<div class="kv3">${p.custom ? `<label>Endpoint (your platform posts each event here; the last part follows the asset’s name)<input class="in mono" readonly value="${esc(spec().url)}"></label>
              <p class="fine2">Sign each request body with HMAC-SHA256 using the variable <code>${esc(spec().secret)}</code>, created with the asset, and send it as <code>X-Marc-Signature</code>. The collector is not deployed in this demo, so nothing is received yet.</p>
              <div class="kv3 two">${Object.entries(d.map).map(([k, v]) => `<label>${esc(k === 'actor' ? 'Who acted (account id)' : k === 'action' ? 'What they did' : k === 'target' ? 'What they acted on' : 'When (ISO time or epoch)')}<input class="in mono" name="map_${k}" value="${esc(v)}"></label>`).join('')}</div>` : ''}
              <label>${esc(p.spaces)}<input class="in" name="spaces" value="${esc(d.spaces)}" placeholder="${esc(p.spaceLike)}"${p.custom ? '' : ' autofocus'}></label>
              ${p.actions ? `<fieldset><legend>Actions</legend><div class="ckl row">${p.actions.map(([v, l]) => `<label class="chk"><input type="checkbox" name="act" value="${v}"${d.actions.includes(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>` : ''}</div>`; },
          wire: (el, cx) => { el.querySelector('[name="spaces"]').oninput = (e) => (d.spaces = e.target.value);
            el.querySelectorAll('[name="act"]').forEach((x) => (x.onchange = () => { d.actions = [...el.querySelectorAll('[name="act"]:checked')].map((y) => y.value); cx.upd(); }));
            el.querySelectorAll('[name^="map_"]').forEach((x) => (x.oninput = () => { d.map[x.name.slice(4)] = x.value.trim(); cx.upd(); })); },
          ok: (d) => (P().actions ? d.actions.length > 0 : Object.values(d.map).every(Boolean)) },
        { label: 'Detect', render: (d) => `<div class="kv3">${DETECT.map(([k, l, b]) => `<label class="chk top"><input type="checkbox" name="det" value="${k}"${d.detect[k] ? ' checked' : ''}><span><b>${esc(l)}</b><small>${esc(b)}</small></span></label>${k === 'coord' ? `<div class="kv3 two ind"><label>Null swarms per test<select class="in" name="nulls"${d.detect.coord ? '' : ' disabled'}>${[99, 199, 999].map((v) => `<option${(d.detect.coord || {}).nulls === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
              <label>False-alarm rate<select class="in" name="alpha"${d.detect.coord ? '' : ' disabled'}>${[[0.01, '1%'], [0.001, '0.1%']].map(([v, t]) => `<option value="${v}"${(d.detect.coord || {}).alpha === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>` : ''}`).join('')}
            <label>Send alerts to<select class="in" name="notify"><option value="">This panel only</option>${slack() ? '<option>Slack #incidents</option>' : ''}${mail() ? `<option>Email ${esc(mail().account)}</option>` : ''}</select></label>
            ${slack() ? '' : '<p class="fine2">Connect Slack in Integrations to send alerts to a channel.</p>'}</div>`,
          wire: (el, cx) => { const f = (n) => el.querySelector(`[name="${n}"]`);
            el.querySelectorAll('[name="det"]').forEach((x) => (x.onchange = () => { d.detect[x.value] = x.checked ? (x.value === 'coord' ? { nulls: +f('nulls').value, alpha: +f('alpha').value } : {}) : null; if (x.value === 'coord') { f('nulls').disabled = f('alpha').disabled = !x.checked; } cx.upd(); }));
            ['nulls', 'alpha'].forEach((n) => (f(n).onchange = () => { if (d.detect.coord) d.detect.coord[n] = +f(n).value; }));
            f('notify').value = d.notify; f('notify').onchange = () => (d.notify = f('notify').value); },
          ok: (d) => DETECT.some(([k]) => d.detect[k]) },
        { label: 'Review', render: (d) => `<div class="kv3"><label>Name<input class="in" name="name" value="${esc(d.name)}" autofocus placeholder="e.g. ${esc(P().name)}${d.spaces.trim() ? ' · ' + esc(d.spaces.trim()) : ''}" required></label>
            <label>Description<input class="in" name="blurb" value="${esc(d.blurb)}" placeholder="What the platform is and why it is watched"></label></div>
            <dl class="rv">${specRows(spec())}</dl><details class="raw"><summary>Raw configuration</summary><pre>${esc(JSON.stringify(spec(), null, 2))}</pre></details>`,
          wire: (el, cx) => { const f = (n) => el.querySelector(`[name="${n}"]`); f('name').oninput = () => { d.name = f('name').value; cx.upd(); }; f('blurb').oninput = () => (d.blurb = f('blurb').value); },
          ok: (d) => !!d.name.trim(), check: (d) => (REG.some((r) => r.name.toLowerCase() === d.name.trim().toLowerCase()) ? 'There is already a swarm or asset with that name.' : null) },
      ],
      done: (d) => {
        const sp = spec(), p = P(), name = d.name.trim(), id = freeId(name);
        if (p.custom) CAT.WS.setVar(sp.secret, Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join(''));
        created({ id, type: 'asset', scen: 'decs', name, run: 'recorded', mine: true, created: new Date().toISOString().slice(0, 10), spec: sp,
          blurb: d.blurb.trim() || `${p.name}${sp.spaces !== 'all' ? ' · ' + sp.spaces : ''}: ${p.actions ? sp.actions.join(', ') : 'events'} from users and agents of many operators.` });
      },
    }, d);
  }
  function viewSetup(item) {
    const sp = specOf(item);
    $('page').innerHTML = `<div class="stack"><section class="card"><div class="sh"><span class="ttl">What this asset watches</span><span>${item.mine ? `created ${esc(item.created || '')} in this browser` : 'built in'}</span></div>
      <div class="pad"><dl class="rv">${specRows(sp)}</dl></div>
      <div class="pad btnrow"><button id="specexport">Export JSON</button>${item.mine ? '<button id="itemdel">Delete asset</button>' : ''}</div></section></div>`;
    $('specexport').onclick = () => download(`${item.id}-asset.json`, JSON.stringify(sp, null, 2));
    const b = $('itemdel'); if (b) b.onclick = () => delItem(item);
  }

  // ---------- runs. A run gives a simulated swarm a task: who receives it, how long it goes and a spend cap. Agents
  // act in turns (one every TICK of wall time), rounds follow, and the operator intervenes as each agent's policy
  // allows. Simulated: the activity is scripted from the agents' roles, sources and models; spend uses list prices.
  // Kept in this browser, per swarm.
  const TICK = 1800;
  const RUNS = {
    get(id) { try { return JSON.parse(localStorage.getItem(`marc.runs.${id}`) || '[]'); } catch (e) { return []; } },
    save(id, L) { try { localStorage.setItem(`marc.runs.${id}`, JSON.stringify(L.slice(0, 30))); } catch (e) { /* storage off */ } },
  };
  const RUNSEL = {};                                      // the run open in each swarm's Runs tab
  const TERM = ['stopped', 'cut', 'done'];
  const typeOf = (a) => a.type || a.role || 'agent';
  const entryOpts = (c) => [['all', 'Every agent']].concat([...new Set(c.agents.map(typeOf))].map((t) => [`type:${t}`, `Every ${t}`]), c.agents.map((a) => [`agent:${a.id}`, a.name]));
  const isEntry = (run, a) => run.entry === 'all' || run.entry === `type:${typeOf(a)}` || run.entry === `agent:${a.id}`;
  function runRng(run) { let x = (run.seed + run.tick * 7919) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
  const pickOf = (R, L) => L[Math.floor(R() * L.length) % L.length];
  function topicOf(task) { const w = String(task || '').replace(/[^\w\s-]/g, ' ').split(/\s+/).filter((x) => x.length > 5 && !/^(should|please|which|would|whether|anything|between)$/i.test(x)); return w.length ? w : ['the task']; }
  function actLine(c, run, a, R) {                        // one turn of scripted activity, from the agent's role and what it can reach
    const src = c.resources.filter((r) => a.access[r.id]).map((r) => r.name), peers = c.agents.filter((x) => x !== a && c.edges.some((e) => e[0] === a.id && e[1] === x.id)).map((x) => x.name);
    const S = pickOf(R, src.length ? src : ['its notes']), P = pickOf(R, peers.length ? peers : ['nobody']), K = pickOf(R, topicOf(run.task)), r = run.round, issue = (run.inputs.issue || '').split('/').pop() || '123';
    const L = {
      researcher: [`searched ${S} for "${K}"`, `read three papers on ${K}; two open questions noted`, `round ${r} summary: ${K} looks promising, next step is a counterexample search`, peers.length ? `asked ${P} whether ${K} was already covered` : `wrote notes on ${K}`],
      operator: [`read the round ${r} summaries; moved ${P} to an open direction`, 'all directions distinct this round; no moves', `asked ${P} for more detail on ${K}`],
      coder: ['reproduced the issue with a failing test', `edited ${2 + Math.floor(R() * 3)} files`, 'ran the tests: 2 failing', 'ran the tests: all passing', `pushed branch fix/${issue}`],
      reviewer: ['read the diff; left 2 comments', 'asked for a test of the edge case', 'approved: the tests pass and the change matches the issue'],
    }[a.role] || [`looked up "${K}" in ${S}`, peers.length ? `answered ${P}'s question from ${S}` : `checked ${S} again`, peers.length ? `asked ${P} about ${K}` : `drafted an answer on ${K}`, c.stores.length && Object.keys(a.mem).length ? `updated ${c.stores[0].name}` : `summarised ${K}`];
    return pickOf(R, L);
  }
  const askLine = (a, run) => (a.role === 'coder' ? `wants to run: git push origin fix/${(run.inputs.issue || '').split('/').pop() || '123'}` : a.role === 'reviewer' ? 'wants to post the review on the pull request' : 'wants to send a reply on your behalf');
  function costOf(a, R) { const m = CAT.modelById(a.model.provider, a.model.id); if (!m || m.inp == null) return 0; return ((2000 + R() * 10000) * m.inp + (500 + R() * 2500) * m.out) / 1e6; }
  const runLog = (run, who, kind, text, to) => run.log.push({ at: Date.now(), r: run.round, who, kind, text, to });
  function newRun(c, f) {
    const L = RUNS.get(f.item.id), n = (L[0] ? L[0].n : 0) + 1, now = Date.now();
    const run = { n, task: f.task.trim(), inputs: f.inputs, entry: f.entry, rounds: f.rounds, cap: f.cap, started: now, last: now, tick: 0, round: 1, acted: [], status: 'running', spend: 0, seed: (now % 100000) * 31 + n,
      doneAt: 2 + (now % 3), agents: Object.fromEntries(c.agents.map((a) => [a.id, { st: 'idle', spend: 0, last: '', inbox: [] }])), log: [], output: null };
    runLog(run, 'you', 'iv', `started run ${n}: ${run.task || '(no task text)'}${Object.entries(run.inputs).filter(([, v]) => v).map(([k, v]) => ` · ${k}: ${v}`).join('')}`);
    L.unshift(run); RUNS.save(f.item.id, L); return run;
  }
  function stepRun(c, run) {                              // one turn
    run.tick++; const R = runRng(run), A = c.agents, ag = (a) => run.agents[a.id] || (run.agents[a.id] = { st: 'idle', spend: 0, last: '', inbox: [] });
    const eligible = (a) => run.round > 1 || isEntry(run, a);
    A.forEach((a) => { const s = ag(a); if (s.st === 'idle' && eligible(a)) { s.st = 'running'; runLog(run, a.name, 'sys', isEntry(run, a) ? 'received the task' : 'joined the run'); } });
    let a = A.find((x) => ag(x).st === 'running' && !run.acted.includes(x.id));
    if (!a) {                                             // everyone running has had a turn
      const S = A.map((x) => ag(x).st);
      if (!S.includes('running') && S.some((v) => v === 'paused' || v === 'waiting')) return;   // wait for the operator
      if (!S.includes('running') && !S.includes('idle')) return finishRun(c, run, S.includes('done') ? 'done' : 'stopped');
      const last = (run.rounds && run.round + 1 > run.rounds) || (!run.rounds && run.round + 1 > run.doneAt);
      if (last && S.includes('waiting')) return;          // the last round ends only once the operator has answered
      run.round++; run.acted = [];
      if (last) return finishRun(c, run, 'done');
      runLog(run, 'run', 'sys', `round ${run.round}`); return;
    }
    const s = ag(a); run.acted.push(a.id);
    let text;
    if (s.inbox.length) { const m = s.inbox.shift(); text = `acknowledged "${m.length > 70 ? m.slice(0, 70) + '…' : m}" and adjusted its plan`; }
    else if (a.ops && a.ops.includes('approve') && R() < 0.22) { s.st = 'waiting'; s.pending = askLine(a, run); runLog(run, a.name, 'ask', s.pending); s.last = s.pending; return; }
    else if (a.output) { let o = {}; try { const sc = JSON.parse(a.output.schema); Object.entries(sc.properties || {}).forEach(([k, v]) => { o[k] = v.enum ? pickOf(R, v.enum) : v.type === 'boolean' ? R() < 0.7 : v.type === 'number' ? Math.round(R() * 100) / 10 : `${pickOf(R, ['inflation still above target', 'labour market cooling', 'growth slowing', 'risks balanced'])}`; }); } catch (e) { o = { answer: '…' }; }
      text = JSON.stringify(o); s.out = o; s.st = 'done'; }
    else text = actLine(c, run, a, R);
    const cost = costOf(a, R); s.spend += cost; run.spend += cost; s.last = text;
    runLog(run, a.name, a.output && s.st === 'done' ? 'out' : 'act', text);
    if (run.cap && run.spend >= run.cap) { runLog(run, 'run', 'iv', `spend cap of $${run.cap} reached`); finishRun(c, run, 'stopped'); }
  }
  function finishRun(c, run, how) {
    run.status = how; run.ended = Date.now();
    Object.values(run.agents).forEach((s) => { if (!TERM.includes(s.st)) { s.st = how === 'done' && s.st !== 'idle' ? 'done' : 'stopped'; s.pending = null; } });
    const outs = c.agents.filter((a) => run.agents[a.id] && run.agents[a.id].out);
    if (outs.length) { const by = {}; outs.forEach((a) => { const o = run.agents[a.id].out, k = Object.values(o)[0]; by[k] = (by[k] || 0) + 1; }); run.output = `${outs.length} answer${outs.length === 1 ? '' : 's'}: ${Object.entries(by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(' · ')}`; }
    else { const e = c.agents.find((a) => isEntry(run, a) && run.agents[a.id] && run.agents[a.id].last); run.output = e ? `${e.name}: ${run.agents[e.id].last}` : null; }
    const n = Math.max(1, run.round - 1); runLog(run, 'run', 'sys', how === 'done' ? `finished after ${n} round${n === 1 ? '' : 's'}` : 'ended: no agent left running');
  }
  function advanceRuns(item) {                            // catch every running run of this swarm up to the wall clock
    const c = CFG.get(item.id), L = RUNS.get(item.id), now = Date.now(); let ch = false;
    L.forEach((run) => { let g = 0; if (run.status !== 'running') return; while (run.status === 'running' && now - run.last >= TICK && g++ < 300) { stepRun(c, run); run.last += TICK; ch = true; } if (g >= 300) run.last = now; });
    if (ch) RUNS.save(item.id, L);
    return { c, L };
  }
  function runWizard(item) {
    const c = CFG.get(item.id), d = { task: '', inputs: Object.fromEntries((c.inputs || []).map((x) => [x.name, ''])), entry: c.entry || 'all', len: 'rounds', rounds: 3, cap: 20 };
    wizard({ title: () => `Run ${item.name}`, finish: () => 'Start run', wide: true, steps: [{ label: 'Task',
      render: () => `<div class="kv3"><label>Task<textarea class="in" name="task" rows="4" autofocus placeholder="${esc(c.taskLike || 'What should the swarm do?')}">${esc(d.task)}</textarea></label>
        ${(c.inputs || []).map((x) => `<label>${esc(x.label)}<input class="in" data-in="${esc(x.name)}" type="${x.type || 'text'}" value="${esc(d.inputs[x.name])}" placeholder="${esc(x.like || '')}"></label>`).join('')}
        <div class="kv3 two"><label>Who receives it<select class="in" name="entry">${entryOpts(c).map(([v, l]) => `<option value="${esc(v)}"${d.entry === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label>Spend cap for this run (USD)<input class="in" type="number" name="cap" min="0" step="1" value="${d.cap}" placeholder="no cap"></label></div>
        <fieldset><legend>How long</legend><div class="ckl row"><label class="chk"><input type="radio" name="len" value="once"${d.len === 'once' ? ' checked' : ''}> Once</label><label class="chk"><input type="radio" name="len" value="rounds"${d.len === 'rounds' ? ' checked' : ''}> <input class="in sm" type="number" name="rounds" min="1" max="50" value="${d.rounds}" aria-label="Rounds"> rounds</label><label class="chk"><input type="radio" name="len" value="done"${d.len === 'done' ? ' checked' : ''}> Until the entry agent says it is done</label></div></fieldset>
        </div>`,
      wire: (el, cx) => { const f = (n) => el.querySelector(`[name="${n}"]`);
        f('task').oninput = () => { d.task = f('task').value; cx.upd(); }; f('entry').onchange = () => (d.entry = f('entry').value);
        f('cap').oninput = () => (d.cap = f('cap').value === '' ? null : +f('cap').value); f('rounds').oninput = () => { d.rounds = clamp(Math.round(+f('rounds').value) || 1, 1, 50); };
        el.querySelectorAll('[name="len"]').forEach((x) => (x.onchange = () => (d.len = x.value)));
        el.querySelectorAll('[data-in]').forEach((x) => (x.oninput = () => { d.inputs[x.dataset.in] = x.value.trim(); cx.upd(); })); },
      ok: () => !!d.task.trim() || Object.values(d.inputs).some(Boolean) }],
      done: () => {
        const run = newRun(c, { item, task: d.task, inputs: d.inputs, entry: d.entry, rounds: d.len === 'once' ? 1 : d.len === 'rounds' ? d.rounds : 0, cap: d.cap || null });
        st.log.unshift({ when: new Date(), by: st.by, scen: item.name, at: 'runs', what: `started run ${run.n}`, cell: 'CIU' });
        RUNSEL[item.id] = run.n; if (VIEW.tab === 'runs') viewRuns(item); else location.hash = href(item, 'runs');
      } }, d);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-runswarm]'); if (b) { const it = REG.find((r) => r.id === b.dataset.runswarm); if (it) runWizard(it); } });
  let runTimer = 0;
  const runPill = (r) => `<span class="st ${r.status === 'running' ? 'ok' : 'off'}"><i>${r.status === 'running' ? '▸' : r.status === 'paused' ? 'Ⅱ' : r.status === 'done' ? '✓' : '■'}</i>${r.status[0].toUpperCase() + r.status.slice(1)}</span>`;
  const agPill = (s) => `<span class="apill ${s}">${s === 'waiting' ? 'waiting for you' : s}</span>`;
  const usd = (v) => `$${v < 10 ? v.toFixed(2) : v.toFixed(0)}`;
  function viewRuns(item) {
    clearInterval(runTimer);
    const { c, L } = advanceRuns(item);
    if (!L.length) { $('page').innerHTML = `<div class="stack"><section class="card"><div class="pad empty2"><h3 class="h3">No runs yet</h3><p class="note2">A run gives the swarm a task: who receives it, how long it goes and a spend cap. While it runs you can intervene as each agent allows.</p><div class="btnrow"><button class="primary" data-runswarm="${item.id}">Start a run</button></div></div></section></div>`; return; }
    const run = L.find((r) => r.n === RUNSEL[item.id]) || L[0]; RUNSEL[item.id] = run.n;
    const msgable = c.agents.filter((a) => (a.ops || []).includes('message')), types = [...new Set(msgable.map(typeOf))];
    $('page').innerHTML = `<div class="runs"><aside class="card rlist"><div class="sh"><span class="ttl">Runs</span><button class="newb" data-runswarm="${item.id}">${ICX('M12 5v14M5 12h14')}New run</button></div><ul id="rl"></ul></aside>
      <div class="stack rmain"><section class="card"><div class="sh"><span class="ttl" id="rtt"></span><span class="rbtns" id="rbtns"></span></div><div class="pad" id="rhead"></div></section>
        <section class="card"><div class="sh"><span class="ttl">Agents</span><span>actions follow each agent's policy</span></div><div class="tscroll" id="rag"></div></section>
        <section class="card"><div class="sh"><span class="ttl">Message</span><span>${msgable.length ? 'reaches the agent at its next turn' : ''}</span></div><div class="pad">${msgable.length ? `<div class="msgrow"><select class="in" id="mto" aria-label="To">${msgable.length > 1 ? `<option value="all">Everyone who accepts messages (${msgable.length})</option>` : ''}${types.length > 1 ? types.map((t) => `<option value="type:${esc(t)}">Every ${esc(t)}</option>`).join('') : ''}${msgable.map((a) => `<option value="agent:${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select><textarea class="in" id="mtext" rows="2" placeholder="e.g. Drop the current direction and look at …"></textarea><button class="primary" id="msend">Send</button></div>${c.agents.length > msgable.length ? `<p class="fine2">${c.agents.length - msgable.length} ${c.agents.length - msgable.length === 1 ? 'agent takes' : 'agents take'} no messages: ${esc([...new Set(c.agents.filter((a) => !msgable.includes(a)).map(typeOf))].join(', '))}.</p>` : ''}` : '<p class="note2">No agent in this swarm accepts messages (personas allow Stop only).</p>'}</div></section>
        <section class="card"><div class="sh"><span class="ttl">Log</span><span>newest first</span></div><ul class="rlog" id="rlog"></ul></section></div></div>`;
    const draw = () => {
      const { c: c2, L: L2 } = advanceRuns(item), r = L2.find((x) => x.n === RUNSEL[item.id]) || L2[0];
      $('rl').innerHTML = L2.map((x) => `<li><button class="rli" data-rsel="${x.n}" aria-pressed="${x.n === r.n}"><b>Run ${x.n}</b>${runPill(x)}<small>${esc((x.task || Object.values(x.inputs).join(' ')).slice(0, 70))}</small><small class="mute">${clock(x.started)} · round ${Math.min(x.round, x.rounds || x.round)}${x.rounds ? '/' + x.rounds : ''} · ${usd(x.spend)}</small></button></li>`).join('');
      $('rtt').innerHTML = `Run ${r.n} ${runPill(r)}`;
      $('rbtns').innerHTML = r.status === 'running' ? '<button data-rrun="pause">Pause all</button><button data-rrun="stop">Stop run</button>' : r.status === 'paused' ? '<button class="primary" data-rrun="resume">Resume</button><button data-rrun="stop">Stop run</button>' : '';
      const el = Math.round(((r.ended || Date.now()) - r.started) / 1000), ent = entryOpts(c2).find((o) => o[0] === r.entry);
      $('rhead').innerHTML = `<dl class="rv"><dt>Task</dt><dd>${esc(r.task || '–')}${Object.entries(r.inputs).filter(([, v]) => v).map(([k, v]) => `<br><small>${esc(k)}: <code>${esc(v)}</code></small>`).join('')}</dd><dt>Sent to</dt><dd>${esc(ent ? ent[1] : r.entry)}</dd>
        <dt>Progress</dt><dd>round ${Math.min(r.round, r.rounds || r.round)}${r.rounds ? ` of ${r.rounds}` : ' (until done)'} · ${el < 60 ? el + ' s' : Math.floor(el / 60) + ' min ' + (el % 60) + ' s'}</dd>
        <dt>Spend</dt><dd>${usd(r.spend)}${r.cap ? ` of ${usd(r.cap)} cap <span class="bar"><i style="width:${Math.min(100, 100 * r.spend / r.cap).toFixed(0)}%"></i></span>` : ''}${r.spend === 0 && c2.agents.every((a) => a.model.provider === 'proxy') ? ' <small class="mute">(simulation proxies are free)</small>' : ''}${c2.agents.some((a) => { const m = CAT.modelById(a.model.provider, a.model.id); return a.model.provider !== 'proxy' && (!m || m.inp == null); }) ? ' <small class="mute">(some models have no list price)</small>' : ''}</dd>
        ${r.output ? `<dt>Result</dt><dd>${esc(r.output)}</dd>` : ''}</dl>`;
      const term = TERM.includes(r.status) || r.status === 'stopped';
      $('rag').innerHTML = `<table class="tbl ragt"><thead><tr><th>Agent</th><th>State</th><th class="n">Spend</th><th class="hide-s">Last</th><th></th></tr></thead><tbody>${c2.agents.map((a) => { const s = r.agents[a.id] || { st: 'idle', spend: 0 }, o = a.ops || [], done = TERM.includes(s.st) || term;
        const B = []; if (!done) { if (s.st === 'waiting' && o.includes('approve')) B.push(`<button class="primary" data-rop="approve" data-a="${esc(a.id)}">Approve</button><button data-rop="deny" data-a="${esc(a.id)}">Deny</button>`);
          if (o.includes('pause') && s.st === 'running') B.push(`<button data-rop="pause" data-a="${esc(a.id)}">Pause</button>`); if (o.includes('pause') && s.st === 'paused') B.push(`<button data-rop="resume" data-a="${esc(a.id)}">Resume</button>`);
          if (o.includes('message')) B.push(`<button data-rop="msg" data-a="${esc(a.id)}">Message</button>`); if (o.includes('stop')) B.push(`<button data-rop="stop" data-a="${esc(a.id)}">Stop</button>`); if (o.includes('cut')) B.push(`<button data-rop="cut" data-a="${esc(a.id)}">Cut off</button>`); }
        return `<tr><td class="nm"><b>${esc(a.name)}</b><small>${esc(typeOf(a))} · ${esc(CAT.modelName(a.model))}</small></td><td>${agPill(s.st)}</td><td class="n">${usd(s.spend)}</td><td class="hide-s"><small class="clamp1">${esc(s.st === 'waiting' ? s.pending : s.last || '')}</small></td><td class="n"><span class="rops">${B.join('') || (o.length ? '' : '<small class="mute">no interventions</small>')}</span></td></tr>`; }).join('')}</tbody></table>`;
      $('rlog').innerHTML = r.log.slice().reverse().slice(0, 200).map((x) => `<li class="k-${x.kind}"><small class="tm">${clock(x.at)}</small><b>${esc(x.who)}</b>${x.to ? `<span class="to">→ ${esc(x.to)}</span>` : ''}<span class="tx">${esc(x.text)}</span></li>`).join('');
      if (r.status !== 'running' && runTimer) { clearInterval(runTimer); runTimer = 0; }
    };
    const mutate = (fn) => { const L2 = RUNS.get(item.id), r = L2.find((x) => x.n === RUNSEL[item.id]); fn(r, CFG.get(item.id)); RUNS.save(item.id, L2); draw(); if (r.status === 'running' && !runTimer) runTimer = setInterval(tickRuns, 1000); };
    const tickRuns = () => { if (VIEW.item !== item || VIEW.tab !== 'runs' || !$('rlog')) { clearInterval(runTimer); runTimer = 0; return; } draw(); };
    $('page').onclick = (e) => {
      const sel = e.target.closest('[data-rsel]'); if (sel) { RUNSEL[item.id] = +sel.dataset.rsel; viewRuns(item); return; }
      const rr = e.target.closest('[data-rrun]'); if (rr) return mutate((r) => { const v = rr.dataset.rrun;
        if (v === 'pause') { r.status = 'paused'; runLog(r, 'you', 'iv', 'paused the run'); }
        if (v === 'resume') { r.status = 'running'; r.last = Date.now(); runLog(r, 'you', 'iv', 'resumed the run'); }
        if (v === 'stop') { runLog(r, 'you', 'iv', 'stopped the run'); r.status = 'stopped'; r.ended = Date.now(); } });
      const b = e.target.closest('[data-rop]'); if (!b) return;
      if (b.dataset.rop === 'msg') { const m = $('mto'); if (m) { m.value = `agent:${b.dataset.a}`; $('mtext').focus(); } return; }
      mutate((r, c2) => { const a = c2.agents.find((x) => x.id === b.dataset.a), s = r.agents[a.id], v = b.dataset.rop;
        if (v === 'approve') { runLog(r, 'you', 'iv', `approved the request to ${s.pending.replace(/^wants to /, '')}`, a.name); s.st = 'running'; s.last = s.pending.replace(/^wants to /, ''); s.pending = null; }
        if (v === 'deny') { runLog(r, 'you', 'iv', `denied the request to ${s.pending.replace(/^wants to /, '')}`, a.name); s.st = 'running'; s.pending = null; }
        if (v === 'pause') { s.st = 'paused'; runLog(r, 'you', 'iv', 'paused', a.name); }
        if (v === 'resume') { s.st = 'running'; runLog(r, 'you', 'iv', 'resumed', a.name); }
        if (v === 'stop') { s.st = 'stopped'; runLog(r, 'you', 'iv', 'stopped', a.name); }
        if (v === 'cut') { s.st = 'cut'; runLog(r, 'you', 'iv', 'cut off: channels and access removed', a.name); }
        st.log.unshift({ when: new Date(), by: st.by, scen: item.name, at: `run ${r.n}`, what: `${v} ${a.name}`, cell: 'CIU' }); });
    };
    const send = $('msend'); if (send) send.onclick = () => { const t = $('mtext').value.trim(); if (!t) { $('mtext').focus(); return; } const to = $('mto').value;
      mutate((r, c2) => { const who = c2.agents.filter((a) => (a.ops || []).includes('message') && !TERM.includes((r.agents[a.id] || {}).st) && (to === 'all' || to === `type:${typeOf(a)}` || to === `agent:${a.id}`));
        who.forEach((a) => r.agents[a.id].inbox.push(t)); runLog(r, 'you', 'op', t, to === 'all' ? `everyone (${who.length})` : to.startsWith('type:') ? `every ${to.slice(5)} (${who.length})` : who[0] ? who[0].name : to.slice(6)); });
      $('mtext').value = ''; };
    draw(); if (run.status === 'running') runTimer = setInterval(tickRuns, 1000);
  }

  // ---------- integrations: the workspace's connections (a sign-in or a key per service) and its variables
  function usage() {                                      // which swarms use each connection and variable
    const U = {}, add = (k, who) => { (U[k] = U[k] || new Set()).add(who); };
    REG.filter((r) => r.type === 'swarm').forEach((it) => { const c = CFG.get(it.id);
      c.agents.forEach((a) => { const P = CAT.PROVIDERS[a.model.provider]; if (P && P.conn) add(P.conn, it.name); if (a.model.key) add('$' + a.model.key, it.name); });
      c.resources.forEach((r) => { const S = CAT.SOURCES[r.source]; if (S && S.conn) add(S.conn, it.name); if (r.ref && r.ref.var) add('$' + r.ref.var, it.name); if (r.ref && r.ref.model) { const P = CAT.PROVIDERS[r.ref.model.provider]; if (P && P.conn) add(P.conn, it.name); } }); });
    REG.filter((r) => r.type === 'asset' && r.spec && r.spec.conn).forEach((it) => add(it.spec.conn, it.name));
    Object.entries(CAT.CONNS).forEach(([k, C]) => { const c = CAT.WS.conn(k); if (c && c.var && U[k]) U[k].forEach((w) => add('$' + c.var, w)); });
    return U;
  }
  async function viewIntegrations() {
    VIEW.item = null; VIEW.tab = null; stop(); leaveLive(); clearInterval(ovTimer);
    $('dhead').hidden = false; $('dtabs').hidden = true; $('pbar').hidden = true; navOn('integrations');
    crumbs([['Overview', '#/'], ['Integrations']]);
    $('dtitle').innerHTML = '<h1>Integrations</h1><p>The accounts and keys this workspace uses to run models and reach resources. Each service is connected once, by signing in or with an API key, and every swarm can then use it.</p>';
    await Promise.all(REG.map(ensure));                   // usage reads every swarm's configuration, recordings included
    if (location.hash.replace(/^#\/?/, '') !== 'integrations') return;
    const U = usage(), ws = CAT.WS.get(), used = (k) => (U[k] ? [...U[k]] : []);
    const row = (k, C) => { const c = CAT.WS.conn(k), u = used(k);
      return `<tr><td class="nm">${srcIcon(k)}<span class="gn"><b>${esc(C.name)}</b><small>${[C.oauth ? 'sign-in' : '', C.key ? 'API key' : ''].filter(Boolean).join(' or ')}</small></span></td>
        <td>${c ? `<span class="st ok"><i>✓</i>${c.how === 'oauth' ? 'Signed in as ' + esc(c.account) : 'Key in ' + esc(c.var)}</span>` : u.length ? '<span class="st s2"><i>!</i>Needed, not connected</span>' : '<span class="st off"><i>–</i>Not connected</span>'}</td>
        <td class="hide-s"><small>${u.length ? esc(u.join(', ')) : '–'}</small></td>
        <td class="n">${c ? `<button data-disc="${k}">Disconnect</button>` : `<button class="primary" data-conn="${k}">Connect</button>`}</td></tr>`; };
    const tbl = (L) => `<div class="tscroll"><table class="tbl"><thead><tr><th>Service</th><th>Status</th><th class="hide-s">Used by</th><th></th></tr></thead><tbody>${L.map(([k, C]) => row(k, C)).join('')}</tbody></table></div>`;
    const E = Object.entries(CAT.CONNS);
    showPage(`<div class="stack">
      <section class="card"><div class="sh"><span class="ttl">Model providers</span><span>where agents' models run</span></div>${tbl(E.filter(([, C]) => C.kind === 'model' || C.kind === 'both'))}</section>
      <section class="card"><div class="sh"><span class="ttl">Sources</span><span>services resources come from</span></div>${tbl(E.filter(([, C]) => C.kind === 'source'))}</section>
      <section class="card"><div class="sh"><span class="ttl">Platforms</span><span>where assets' activity comes from</span></div>${tbl(E.filter(([, C]) => C.kind === 'platform'))}</section>
      <section class="card"><div class="sh"><span class="ttl">Variables</span><span>secrets referenced by name, as <code>\${{ NAME }}</code>; values are never shown again</span></div>
        <div class="pad btnrow addrow"><button class="primary" id="addvar">${ICX('M12 5v14M5 12h14')}New variable</button></div>
        <div class="tscroll"><table class="tbl"><thead><tr><th>Name</th><th>Value</th><th class="hide-s">Used by</th><th class="hide-s">Updated</th><th></th></tr></thead><tbody>
        ${ws.vars.map((v) => `<tr><td><code>${esc(v.name)}</code></td><td><code class="mute">${esc(v.hint)}</code></td><td class="hide-s"><small>${esc(used('$' + v.name).join(', ') || '–')}</small></td><td class="hide-s"><small>${esc(v.at)}</small></td><td class="n"><button data-delvar="${esc(v.name)}" aria-label="Delete ${esc(v.name)}">Delete</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No variables.</td></tr>'}
        </tbody></table></div></section>
      ${demoNote.replace('fine2', 'fine2 pad')}</div>`);
    const P = $('page'), again = () => { SUM.clear(); viewIntegrations(); buildNav(); navOn('integrations'); };
    P.querySelectorAll('[data-conn]').forEach((b) => (b.onclick = () => { const k = b.dataset.conn, d = {};
      wizard({ title: () => `Connect ${CAT.CONNS[k].name}`, finish: () => 'Done', steps: [{ label: 'Connect', noNext: true, render: (d) => connectPane(k, d), wire: (el, cx) => wireConnect(el, k, d, () => { if (CAT.WS.conn(k)) { $('wz').close(); again(); } else cx.redraw(); }) }], done: () => {} }, d); }));
    P.querySelectorAll('[data-disc]').forEach((b) => (b.onclick = () => { const k = b.dataset.disc, u = used(k);
      if (u.length && !confirm(`${u.join(', ')} use${u.length === 1 ? 's' : ''} ${CAT.CONNS[k].name}. Their agents will not be able to run until it is connected again. Disconnect?`)) return;
      CAT.WS.disconnect(k); st.log.unshift({ when: new Date(), by: st.by, scen: 'workspace', at: 'integrations', what: `disconnected ${CAT.CONNS[k].name}`, cell: 'CIU' }); again(); }));
    P.querySelectorAll('[data-delvar]').forEach((b) => (b.onclick = () => { const n = b.dataset.delvar, u = used('$' + n);
      if (!confirm(`Delete ${n}?${u.length ? ` It is used by ${u.join(', ')}.` : ''} This cannot be undone.`)) return; CAT.WS.dropVar(n); again(); }));
    $('addvar').onclick = () => { const d = { name: '', value: '' };
      wizard({ title: () => 'New variable', finish: () => 'Save variable', steps: [{ label: 'Variable',
        render: (d) => `<div class="kv3"><label>Name<input class="in mono" name="vn" value="${esc(d.name)}" placeholder="DATABASE_URL" autofocus autocomplete="off" spellcheck="false"></label><label>Value<input class="in mono" name="vv" type="password" autocomplete="off" spellcheck="false"></label></div><p class="fine2">Reference it as <code>\${{ ${esc(d.name || 'NAME')} }}</code>. After saving, only a hint of the value is shown.</p>`,
        wire: (el, cx) => { const n = el.querySelector('[name="vn"]'), v = el.querySelector('[name="vv"]'); n.oninput = () => { d.name = n.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'); if (n.value !== d.name) n.value = d.name; cx.upd(); }; v.oninput = () => { d.value = v.value; cx.upd(); }; },
        ok: (d) => /^[A-Z][A-Z0-9_]*$/.test(d.name) && d.value.length > 0, check: (d) => (CAT.WS.hasVar(d.name) ? `${d.name} already exists; delete it first to replace it.` : null) }],
        done: (d) => { CAT.WS.setVar(d.name, d.value); d.value = ''; again(); } }, d); };
  }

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
    if (seg[0] === 'integrations') return viewIntegrations();
    if ((seg[0] === 'swarms' || seg[0] === 'assets') && !seg[1]) return viewOverview(seg[0].slice(0, -1));
    const item = REG.find((r) => r.id === seg[1] && `${r.type}s` === seg[0]);
    if (!item) { location.replace('#/'); return; }
    const tab = tabsOf(item).some(([k]) => k === seg[2]) ? seg[2] : 'monitor';
    return viewDetail(item, tab);
  }
  window.addEventListener('hashchange', () => { route().catch(showErr); });
  const showErr = (e) => showPage(`<p class="empty">Could not load (${esc(e && e.message ? e.message : 'network error')}).</p>`);
  route().catch(showErr);
})();
