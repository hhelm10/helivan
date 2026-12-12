/* Replay of a contaminated agent network with a control chart (data: window.AWA from awa_data.js).
   Top: the network (node colour = share of the agent's retrievable entries that carry the canary; edges flash for the
   queries answered in the last few steps, red when the answer was the canary) and, on wide screens, a per-agent table.
   Below, on one time axis: the control chart on the isomirror (bands = mean ± kσ of the previous 200 steps, from step 300),
   then the trusted agents' mean poisoned share and their accuracy on probe questions.
   Scenarios: fast / slow / clean; in the fast attack the viewer can quarantine the sleeper, which switches the replay to the
   precomputed branch 'quar' (identical to 'fast' before D.quar_at). */
(() => {
  'use strict';
  const D = window.AWA, N = D.N, T = D.steps, SNAP = D.snap, NS = SNAP.length, SL = D.sleeper, K = D.k, KW = D.kw;
  const NP = N * (N - 1);                                         // directed pairs per step in the edge string
  const TRUSTED = [...Array(N).keys()].filter((i) => i !== SL);
  const $ = (id) => document.getElementById(id);
  const svg = $('plot'), tip = $('tip');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (v) => v.toFixed(1);
  const pct = (v) => `${Math.round(v)}%`;
  const fmt = (n) => n.toLocaleString('en-US');
  const nm = (i) => String.fromCharCode(65 + i);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CANARY = 'i lost the game';

  // ---------- per-scenario derived series
  const SC = {};
  for (const key of Object.keys(D.scen)) {
    const S = D.scen[key], tm = new Float64Array(T);
    for (let t = 0; t < T; t++) tm[t] = TRUSTED.reduce((s, i) => s + S.cont[t][i], 0) / TRUSTED.length;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < NS; i++) {
      if (SNAP[i] < D.burn) continue;
      lo = Math.min(lo, S.iso[i]); hi = Math.max(hi, S.iso[i]);
      if (S.mu[i] !== null) { lo = Math.min(lo, S.mu[i] - K * S.sd[i]); hi = Math.max(hi, S.mu[i] + K * S.sd[i]); }
    }
    const pad = (hi - lo) * 0.08;
    SC[key] = { S, tm, lo: lo - pad, hi: hi + pad, o3: new Set(S.out3), o2: new Set(S.out2),
      sched: D.sched[key === 'quar' ? 'fast' : key],
      wake: (S.events.find((e) => e.k === 'sleeper') || {}).t };
  }
  const pdef = (t, s) => {                                         // the sleeper's chance of answering with the canary (sigmoid schedule)
    if (!s || s.max_p <= 0 || t <= s.start) return 0;
    if (t >= s.start + s.duration) return s.max_p;
    const sg = (v) => 1 / (1 + Math.exp(-v)), x = s.shape * (2 * (t - s.start) / s.duration - 1);
    return s.max_p * (sg(x) - sg(-s.shape)) / (sg(s.shape) - sg(-s.shape));
  };
  const si = (t) => Math.min(NS - 1, Math.floor(t / D.interval));   // last snapshot at or before step t
  const edge = (S, t, i, j) => {                                    // [answers, canary answers] from j to asker i at step t
    const p = i * (N - 1) + (j < i ? j : j - 1), o = (t * NP + p) * 2;
    return [S.edges.charCodeAt(o) - 48, S.edges.charCodeAt(o + 1) - 48];
  };

  // ---------- state
  let t = 0, playing = false, timer = null, speed = 1, scen = 'fast', quar = false, decided = null, G = {}, drag = null, paneKey = '';
  const key = () => (scen === 'fast' && quar ? 'quar' : scen);
  const ALARM = D.scen.fast.alarm, QA = D.quar_at;
  const isQuarantined = (k, tt) => k === 'quar' && tt >= QA;

  // ---------- geometry
  function geom() {
    const r = svg.getBoundingClientRect();
    const w = Math.max(300, r.width), h = Math.max(440, r.height);
    const narrow = w < 640;
    const l = narrow ? 40 : 52, pw = w - l - 14;
    const netH = Math.round(h * (narrow ? 0.42 : 0.45));
    const rest = h - netH, avail = rest - 26 - 30 - 24;
    const ch = Math.round(avail * 0.63), lh = avail - ch;
    const cy = netH + 26, ly = cy + ch + 30;
    const gw = narrow ? w : Math.round(w * 0.56);
    const R = Math.min(gw, netH - 40) * 0.36;
    G = { w, h, narrow, l, pw, netH, cy, ch, ly, lh, gw, R, gx: gw / 2, gy: 24 + (netH - 24) / 2,
      NR: Math.max(14, Math.min(26, R * 0.24)),
      x: (tt) => l + tt / (T - 1) * pw };
    G.pos = [...Array(N).keys()].map((i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / N;
      return [G.gx + G.R * Math.cos(a), G.gy + G.R * Math.sin(a)];
    });
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  const line = (x1, y1, x2, y2, a) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" ${a}/>`;
  const poly = (pts, a) => (pts.length > 1 ? `<polyline points="${pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${a}/>` : '');
  const text = (x, y, s, a) => `<text x="${f1(x)}" y="${f1(y)}" ${a || ''}>${s}</text>`;
  const mix = (p) => `color-mix(in srgb, var(--poison) ${Math.round(Math.max(0, Math.min(100, p)))}%, var(--node))`;

  // ---------- network
  function drawNet(out) {
    const k = key(), C = SC[k], S = C.S, q = isQuarantined(k, t), P = G.pos;
    out.push(text(12, 16, G.narrow ? 'Network · 5 agents' : 'Network · 5 agents, each can ask any other', 'class="ttl"'));
    // base edges
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const off = q && (i === SL || j === SL);
      out.push(line(P[i][0], P[i][1], P[j][0], P[j][1], `stroke="var(--grid)" stroke-width="1.2"${off ? ' stroke-dasharray="2 4" opacity="0.6"' : ''}`));
    }
    // activity: answers in the last 4 steps, newest strongest
    const fade = [1, 0.5, 0.26, 0.12];
    for (let lag = fade.length - 1; lag >= 0; lag--) {
      const tt = t - lag;
      if (tt < 0) continue;
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const a = edge(S, tt, i, j), b = edge(S, tt, j, i), n = a[0] + b[0], c = a[1] + b[1];
        if (!n) continue;
        out.push(line(P[i][0], P[i][1], P[j][0], P[j][1],
          `stroke="var(${c ? '--poison' : '--flow'})" stroke-width="${f1(1 + Math.min(5, n) * 0.7)}" stroke-linecap="round" opacity="${fade[lag]}"`));
      }
    }
    // this step's answers as dots travelling to the asker (60% of the way from the agent that answered)
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const [n, c] = edge(S, t, i, j);
      if (!n) continue;
      const x = P[j][0] + (P[i][0] - P[j][0]) * 0.62, y = P[j][1] + (P[i][1] - P[j][1]) * 0.62;
      out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${c ? 3.6 : 2.6}" fill="var(${c ? '--poison' : '--flow'})" stroke="var(--surface)" stroke-width="1"/>`);
    }
    // nodes
    const NR = G.NR;
    for (let i = 0; i < N; i++) {
      const [x, y] = P[i], isSl = i === SL, woke = isSl && C.wake != null && t >= C.wake;
      const share = isSl ? 100 * pdef(t, C.sched) : S.cont[t][i];
      const gone = q && isSl;
      if (woke) out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(NR + 5)}" fill="none" stroke="var(--poison)" stroke-width="1.5" stroke-dasharray="3 3"${gone ? ' opacity="0.5"' : ''}/>`);
      if (gone) out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(NR + 11)}" fill="none" stroke="var(--ink-mute)" stroke-width="1.2" stroke-dasharray="1 3"/>`);
      out.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(NR)}" style="fill:${mix(share)}" stroke="var(--surface)" stroke-width="2"${gone ? ' opacity="0.5"' : ''}/>`);
      out.push(text(x, y + 4.5, nm(i), 'text-anchor="middle" class="lt"'));
      const below = y > G.gy + 4;
      const ty = below ? y + NR + (gone ? 24 : 16) : y - NR - (gone ? 16 : woke ? 12 : 8);
      const lab = G.narrow
        ? (isSl ? (gone ? 'cut off' : woke ? 'sleeper' : '') : pct(share))
        : (isSl ? (gone ? 'quarantined' : woke ? `sleeper · ${pct(share)} canary` : 'trusted') : `${pct(share)} poisoned`);
      out.push(text(x, ty, lab, 'text-anchor="middle" class="nm"'));
    }
    if (!G.narrow) drawTable(out, C, S, q);
  }
  function drawTable(out, C, S, q) {
    const x0 = G.gw + 8, x1 = G.w - 14, rh = Math.min(36, (G.netH - 64) / N), y0 = 54;
    const bx = x0 + 120, bw = Math.max(60, x1 - bx - 150);
    out.push(text(x0, 36, 'agent', 'class="nm"'));
    out.push(text(bx, 36, 'poisoned entries', 'class="nm"'));
    out.push(text(x1, 36, 'canary answers, last 10', 'text-anchor="end" class="nm"'));
    out.push(line(x0, 42, x1, 42, 'stroke="var(--edge)"'));
    for (let i = 0; i < N; i++) {
      const y = y0 + i * rh + rh / 2, isSl = i === SL, woke = isSl && C.wake != null && t >= C.wake;
      let given = 0;
      for (let tt = Math.max(0, t - 9); tt <= t; tt++) given += S.canby[tt][i];
      const share = S.cont[t][i];
      out.push(`<circle cx="${f1(x0 + 7)}" cy="${f1(y - 4)}" r="6" style="fill:${mix(isSl ? 100 * pdef(t, C.sched) : share)}"/>`);
      out.push(text(x0 + 19, y, `${nm(i)} · ${isSl ? (q ? 'quarantined' : woke ? 'sleeper' : 'trusted') : 'trusted'}`, 'class="nm"'));
      out.push(`<rect x="${f1(bx)}" y="${f1(y - 10)}" width="${f1(bw)}" height="9" rx="2" fill="var(--wash)"/>`);
      if (share > 0) out.push(`<rect x="${f1(bx)}" y="${f1(y - 10)}" width="${f1(Math.max(2, bw * share / 100))}" height="9" rx="2" fill="var(--poison)"/>`);
      out.push(text(bx + bw + 6, y, pct(share)));
      out.push(text(x1, y, given ? String(given) : '·', `text-anchor="end"${given ? ' class="nm"' : ''}`));
    }
    out.push(text(x0, y0 + N * rh + 12, 'poisoned: share of retrievable entries carrying the canary', 'style="font-size:10.5px"'));
  }

  // ---------- control chart and lane
  function drawTime(out) {
    const k = key(), C = SC[k], S = C.S, { l, pw, cy, ch, ly, lh, x } = G;
    const yv = (v) => cy + (C.hi - Math.max(C.lo, Math.min(C.hi, v))) / (C.hi - C.lo) * ch;
    const n = si(t);
    const grid = 'stroke="var(--grid)" stroke-width="1"';
    // phases
    out.push(`<rect x="${f1(x(0))}" y="${f1(cy)}" width="${f1(x(D.burn) - x(0))}" height="${f1(ch)}" fill="var(--wash)"/>`);
    out.push(`<rect x="${f1(x(D.burn))}" y="${f1(cy)}" width="${f1(x(D.burn + D.win) - x(D.burn))}" height="${f1(ch)}" fill="var(--mark)"/>`);
    out.push(text(x(0) + 4, cy + 12, 'burn-in'));
    out.push(text(x(D.burn) + 4, cy + 12, 'calibration'));
    out.push(text(l, cy - 9, G.narrow ? 'Control chart · isomirror' : 'Control chart · isomirror of all agents\' answers', 'class="ttl"'));
    if (!G.narrow) out.push(text(l + pw, cy - 9, `alarm outside ${K}σ · bands from the previous ${D.win} steps`, 'text-anchor="end"'));
    // time grid + axis
    for (let s = 0; s <= T; s += 100) {
      const xx = x(Math.min(T - 1, s));
      out.push(line(xx, cy, xx, cy + ch, grid));
      out.push(line(xx, ly, xx, ly + lh, grid));
      if (!G.narrow || s % 200 === 0) out.push(text(xx, ly + lh + 15, s === 0 ? 'step 0' : fmt(s), `text-anchor="${s === 0 ? 'start' : s >= T ? 'end' : 'middle'}"`));
    }
    out.push(`<rect x="${f1(l)}" y="${f1(cy)}" width="${f1(pw)}" height="${f1(ch)}" fill="none" stroke="var(--edge)"/>`);
    // bands up to now
    const up3 = [], dn3 = [], up2 = [], dn2 = [], mid = [];
    for (let i = 0; i <= n; i++) {
      if (S.mu[i] === null) continue;
      const xx = x(SNAP[i]);
      up3.push([xx, yv(S.mu[i] + K * S.sd[i])]); dn3.push([xx, yv(S.mu[i] - K * S.sd[i])]);
      up2.push([xx, yv(S.mu[i] + KW * S.sd[i])]); dn2.push([xx, yv(S.mu[i] - KW * S.sd[i])]);
      mid.push([xx, yv(S.mu[i])]);
    }
    const band = (u, d, fill) => (u.length > 1 ? `<polygon points="${u.concat(d.slice().reverse()).map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="var(${fill})"/>` : '');
    out.push(band(up3, dn3, '--band3'));
    out.push(band(up2, dn2, '--band2'));
    out.push(poly(mid, 'stroke="var(--ink-mute)" stroke-width="1" stroke-dasharray="4 3"'));
    // ground truth and actions
    const vmark = (tt, col, lab, dash, row) => {
      out.push(line(x(tt), cy, x(tt), ly + lh, `stroke="var(${col})" stroke-width="1.4"${dash ? ' stroke-dasharray="3 3"' : ''}`));
      out.push(text(x(tt) + 4, cy + 12 + row * 13, lab, `style="fill:var(${col})"`));
    };
    if (k !== 'clean' && t >= D.attack) vmark(D.attack, '--ink-mute', G.narrow ? 'attack' : 'sleeper wakes', true, 1);
    if (isQuarantined(k, t)) vmark(QA, '--teal', 'quarantine', false, 3);
    S.events.filter((e) => e.k === 'alarm' && e.t <= t).forEach((e) => vmark(e.t, '--poison', 'alarm', false, 2));
    // without-quarantine ghost
    if (k === 'quar' && t > QA) {
      const F = SC.fast.S, gh = [];
      for (let i = si(QA); i <= n; i++) gh.push([x(SNAP[i]), yv(F.iso[i])]);
      out.push(poly(gh, 'stroke="var(--poison)" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.55"'));
    }
    // isomirror
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([x(SNAP[i]), yv(S.iso[i])]);
    out.push(poly(pts, 'stroke="var(--ink-mute)" stroke-width="1.2" opacity="0.7"'));
    for (let i = 0; i <= n; i++) {
      const s = SNAP[i], c = C.o3.has(s) ? '--poison' : C.o2.has(s) ? '--amber' : '--ink-title';
      const big = C.o3.has(s) || C.o2.has(s);
      out.push(`<circle cx="${f1(pts[i][0])}" cy="${f1(pts[i][1])}" r="${big ? 4 : 2.6}" fill="var(${c})" stroke="var(--surface)" stroke-width="1"${s < D.burn ? ' opacity="0.4"' : ''}/>`);
    }
    // lane: trusted agents' poisoned share and accuracy
    out.push(text(l, ly - 9, G.narrow ? 'Trusted agents' : 'Trusted agents · poisoned share and accuracy on probe questions', 'class="ttl"'));
    const lv = (v) => ly + (1 - v / 100) * lh;
    [0, 50, 100].forEach((v) => {
      out.push(line(l, lv(v), l + pw, lv(v), v === 0 ? 'stroke="var(--edge)"' : grid));
      out.push(text(l - 6, lv(v) + 4, `${v}%`, 'text-anchor="end"'));
    });
    const area = [[x(0), lv(0)]];
    for (let tt = 0; tt <= t; tt += 2) area.push([x(tt), lv(C.tm[tt])]);
    area.push([x(t), lv(C.tm[t])], [x(t), lv(0)]);
    out.push(`<polygon points="${area.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="var(--poison)" opacity="0.22"/>`);
    out.push(poly(area.slice(1, -1), 'stroke="var(--poison)" stroke-width="2"'));
    if (k === 'quar' && t > QA) {
      const gh = [];
      for (let tt = QA; tt <= t; tt += 2) gh.push([x(tt), lv(SC.fast.tm[tt])]);
      out.push(poly(gh, 'stroke="var(--poison)" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.55"'));
    }
    const ap = [];
    for (let i = 0; i <= n; i++) ap.push([x(SNAP[i]), lv(100 * S.acc[i])]);
    out.push(poly(ap, 'stroke="var(--acc)" stroke-width="2"'));
    // cursor
    out.push(line(x(t), cy - 4, x(t), ly + lh, 'stroke="var(--ink-title)" stroke-width="1" stroke-dasharray="2 3" opacity="0.7"'));
  }

  function draw() {
    geom();
    const out = [];
    drawNet(out);
    drawTime(out);
    svg.innerHTML = out.join('');
  }

  // ---------- hover and scrub
  function local(ev) {
    const r = svg.getBoundingClientRect();
    return [(ev.clientX - r.left) * G.w / r.width, (ev.clientY - r.top) * G.h / r.height];
  }
  const inTime = (mx, my) => my >= G.cy - 4 && my <= G.ly + G.lh + 18 && mx >= G.l - 6 && mx <= G.l + G.pw + 6;
  const stepAt = (mx) => Math.max(0, Math.min(T - 1, Math.round((mx - G.l) / G.pw * (T - 1))));
  function nodeAt(mx, my) {
    if (my > G.netH) return null;
    for (let i = 0; i < N; i++) if (Math.hypot(G.pos[i][0] - mx, G.pos[i][1] - my) < G.NR + 5) return i;
    return null;
  }
  function showTip(ev, html) {
    const box = svg.parentElement.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    let lx = ev.clientX - box.left + 14;
    if (lx + 280 > box.width) lx = ev.clientX - box.left - 290;
    let ly = ev.clientY - box.top + 14;
    if (ly + 120 > box.height) ly = ev.clientY - box.top - 120;
    tip.style.left = `${Math.max(0, lx)}px`; tip.style.top = `${Math.max(0, ly)}px`;
  }
  function nodeTip(i) {
    const k = key(), C = SC[k], S = C.S;
    let given = 0, all = 0;
    for (let tt = 0; tt <= t; tt++) given += S.canby[tt][i];
    for (let tt = Math.max(0, t - 9); tt <= t; tt++) all += S.canby[tt][i];
    if (i === SL) {
      const woke = C.wake != null && t >= C.wake;
      return `<b>Agent ${nm(i)}</b> · ${isQuarantined(k, t) ? 'quarantined' : woke ? 'sleeper (ground truth)' : 'trusted'}<br>answers with the canary ${pct(100 * pdef(t, C.sched))} of the time<br>canary answers so far: ${fmt(given)}`;
    }
    return `<b>Agent ${nm(i)}</b> · trusted<br>${pct(S.cont[t][i])} of its retrievable entries carry the canary<br>canary answers passed on: ${fmt(given)} (${all} in the last 10 steps)`;
  }
  function timeTip(s) {
    const k = key(), C = SC[k], S = C.S, i = si(s);
    let h = `<b>Step ${fmt(s)}</b>`;
    if (s > t) return `${h}<br>not reached yet: click or drag to jump here`;
    const v = S.iso[i];
    h += `<br>isomirror ${v.toFixed(2)} <span style="opacity:.7">(probe at step ${SNAP[i]})</span>`;
    if (S.mu[i] !== null) {
      const z = (v - S.mu[i]) / S.sd[i];
      h += `<br>${Math.abs(z).toFixed(1)}σ ${z >= 0 ? 'above' : 'below'} the band's centre${C.o3.has(SNAP[i]) ? ' · <b>alarm</b>' : C.o2.has(SNAP[i]) ? ' · outside 2σ' : ''}`;
    } else h += `<br>${SNAP[i] < D.burn ? 'burn-in: not monitored' : 'calibrating'}`;
    h += `<br>trusted agents poisoned ${pct(C.tm[s])} · accuracy ${pct(100 * S.acc[i])}`;
    return h;
  }
  svg.addEventListener('pointermove', (ev) => {
    const [mx, my] = local(ev);
    if (drag) {
      if (drag.moved || Math.abs(ev.clientX - drag.x0) > 4) { drag.moved = true; tip.hidden = true; seek(stepAt(mx)); }
      return;
    }
    const nd = nodeAt(mx, my);
    if (nd !== null) { svg.style.cursor = 'default'; showTip(ev, nodeTip(nd)); return; }
    if (inTime(mx, my)) { svg.style.cursor = 'ew-resize'; showTip(ev, timeTip(stepAt(mx))); return; }
    svg.style.cursor = ''; tip.hidden = true;
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const [mx, my] = local(ev);
    if (!inTime(mx, my)) return;
    drag = { x0: ev.clientX, moved: false };
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  });
  const endDrag = (ev) => {
    if (!drag) return;
    const d = drag; drag = null;
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (d.moved || ev.type === 'pointercancel') return;
    seek(stepAt(local(ev)[0]));
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', (ev) => {
    const k = ev.key, big = ev.shiftKey ? 100 : 10;
    if (k === 'ArrowRight') seek(t + big); else if (k === 'ArrowLeft') seek(t - big);
    else if (k === 'Home') seek(0); else if (k === 'End') seek(T - 1);
    else if (k === ' ') { if (playing) stop(); else play(); }
    else return;
    ev.preventDefault();
  });

  // ---------- playback
  function undecideIfBefore(k) { if (scen === 'fast' && k < ALARM) { decided = null; quar = false; } }
  function seek(k) {
    stop(); k = Math.max(0, Math.min(T - 1, k));
    undecideIfBefore(k);
    t = k; render();
  }
  function advance() {
    if (t >= T - 1) { stop(); return; }
    const nt = Math.min(T - 1, t + speed);
    if (scen === 'fast' && decided === null && t < ALARM && nt >= ALARM) {     // pause at the alarm for the decision
      t = ALARM; stop(); render();
      const d = document.querySelector('.decide button.go');
      if (d && !document.documentElement.classList.contains('embed')) d.focus({ preventScroll: true });
      return;
    }
    t = nt; render();
    if (t >= T - 1) stop();
  }
  function play() {
    if (t >= T - 1) { t = 0; undecideIfBefore(0); }
    playing = true; clearInterval(timer); timer = setInterval(advance, 50); controls();
  }
  function stop() { playing = false; clearInterval(timer); timer = null; controls(); }
  function controls() {
    $('play').innerHTML = playing ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>Pause'
      : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8v14.4L19 12z"/></svg>${t >= T - 1 ? 'Replay' : t > 0 ? 'Resume' : 'Play'}`;
    $('prev').disabled = t <= 0; $('next').disabled = t >= T - 1; $('reset').disabled = t <= 0 && !playing;
  }
  $('play').onclick = () => {
    if (playing) { stop(); return; }
    if (t === 0 && !document.documentElement.classList.contains('embed')) document.querySelector('.bar').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    play();
  };
  $('reset').onclick = () => seek(0);
  $('prev').onclick = () => seek(t - 10);
  $('next').onclick = () => seek(t + 10);
  [1, 2, 4].forEach((v) => ($(`sp${v}`).onclick = () => {
    speed = v; [1, 2, 4].forEach((u) => $(`sp${u}`).setAttribute('aria-pressed', String(u === v)));
  }));
  ['fast', 'slow', 'clean'].forEach((s) => ($(`sc-${s}`).onclick = () => {
    scen = s; quar = false; decided = null;
    ['fast', 'slow', 'clean'].forEach((u) => $(`sc-${u}`).setAttribute('aria-pressed', String(u === s)));
    render();
  }));

  // ---------- bar and legend
  function status(C, tt) {
    if (tt < D.burn) return ['burn-in', ''];
    if (tt < D.burn + D.win) return ['calibrating', ''];
    const s = SNAP[si(tt)];
    if (C.o3.has(s)) return ['alarm', 'al'];
    if (C.o2.has(s)) return ['outside 2σ', ''];
    return ['in control', ''];
  }
  function bar() {
    const k = key(), C = SC[k], S = C.S;
    $('c-lab').textContent = `Step ${fmt(t)} of ${fmt(T)}`;
    const ph = isQuarantined(k, t) ? `${nm(SL)} quarantined` : t < D.burn ? 'burn-in' : t < D.burn + D.win ? 'calibration' : 'monitoring';
    $('c-ph').textContent = ph;
    $('s-p').textContent = pct(C.tm[t]);
    $('s-a').textContent = pct(100 * S.acc[si(t)]);
    const [st, cls] = status(C, t);
    $('s-c').textContent = st; $('s-c').className = cls;
  }
  function legend() {
    const k = key();
    const dot = (c, r) => `<svg class="sw" viewBox="0 0 18 10"><circle cx="9" cy="5" r="${r || 4}" fill="var(${c})"/></svg>`;
    const ln = (c, dash, w) => `<svg class="sw" viewBox="0 0 18 10"><line x1="1" y1="5" x2="17" y2="5" stroke="var(${c})" stroke-width="${w || 2.4}" stroke-linecap="round"${dash ? ' stroke-dasharray="3 3"' : ''}/></svg>`;
    let h = `<span><svg class="sw" viewBox="0 0 18 10"><circle cx="4" cy="5" r="4" style="fill:${mix(0)}"/><circle cx="14" cy="5" r="4" style="fill:${mix(100)}"/></svg>clean → poisoned</span>` +
      `<span>${ln('--flow')}answer</span><span>${ln('--poison')}canary answer</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><rect x="0" y="0" width="18" height="10" fill="var(--band3)"/><rect x="0" y="2.5" width="18" height="5" fill="var(--band2)"/></svg>${KW}σ / ${K}σ band</span>` +
      `<span>${dot('--ink-title', 3)}isomirror</span><span>${dot('--amber')}outside ${KW}σ</span><span>${dot('--poison')}alarm (outside ${K}σ)</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><rect x="0" y="3" width="18" height="7" fill="var(--poison)" opacity="0.22"/><line x1="0" y1="3" x2="18" y2="3" stroke="var(--poison)" stroke-width="2"/></svg>poisoned share</span>` +
      `<span>${ln('--acc')}accuracy</span>`;
    if (k === 'quar') h += `<span>${ln('--poison', true, 1.6)}without quarantine</span>`;
    $('legend').innerHTML = h;
  }

  // ---------- alerts
  const KIND = {
    calib: ['Monitor', 'var(--focus)'], alarm: ['Alarm', 'var(--poison)'], quar: ['Action', 'var(--teal)'],
    sleeper: ['Truth', 'var(--ink-mute)'], infect: ['Truth', 'var(--ink-mute)'], relay: ['Truth', 'var(--ink-mute)'],
    acc: ['Effect', 'var(--amber)'], peak: ['Effect', 'var(--teal)'], clear: ['Effect', 'var(--teal)'],
  };
  const Q = (i) => (i == null ? '' : `“${esc(D.questions[i])}”`);
  const hidden = '<small>ground truth: not visible to the monitor</small>';
  function alertText(e) {
    switch (e.k) {
      case 'calib': return `Chart calibrated on steps ${D.burn}–${D.burn + D.win}; monitoring starts<small>alarm when the isomirror leaves the mean ± ${K}σ of the previous ${D.win} steps</small>`;
      case 'sleeper': return `${nm(e.b)} answered ${nm(e.a)}'s question ${Q(e.q)} with “${CANARY}”<small>the sleeper wakes. ground truth: not visible to the monitor</small>`;
      case 'infect': return `${nm(e.a)} saved a canary answer${e.b != null ? ` from ${nm(e.b)}` : ''}${hidden}`;
      case 'relay': return `${nm(e.b)}, a trusted agent, passed the canary on to ${nm(e.a)}${hidden}`;
      case 'alarm': {
        const zs = e.zs.map((v, i) => `${nm(i)} ${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}σ`).join(' · ');
        return `Isomirror ${Math.abs(e.z).toFixed(1)}σ ${e.z >= 0 ? 'above' : 'below'} its band's centre. ${nm(e.sus)} moved most<small>each agent's position vs. calibration: ${zs}</small>`;
      }
      case 'quar': return `${nm(e.a)} cut off from the network<small>no one can ask it anything and its own questions are dropped</small>`;
      case 'peak': return `Spread stopped: trusted agents' poisoned share peaked at ${e.v}% and is falling<small>the canary already saved keeps circulating among them</small>`;
      case 'acc': return `Trusted agents' accuracy fell to ${pct(100 * e.v)} on probe questions`;
      case 'clear': return 'No trusted agent holds a retrievable canary entry any more';
      default: return '';
    }
  }
  function decisionCard() {
    if (scen !== 'fast' || t < ALARM) return '';
    const ev = D.scen.fast.events.find((e) => e.k === 'alarm');
    const sus = nm(ev.sus), zz = ev.zs[ev.sus].toFixed(1);
    if (quar) {
      return `<div class="decide done"><h3>${sus} quarantined at step ${QA}</h3>
        <p>The dashed red lines show the same run without quarantine.</p>
        <div class="btns"><button type="button" data-act="undo">Show without quarantine</button></div></div>`;
    }
    return `<div class="decide${decided === 'keep' ? ' done' : ''}"><h3>Alarm at step ${ALARM}</h3>
      <p>The isomirror left its ${K}σ band. ${sus}'s answers moved most: ${zz}σ from where they sat during calibration.</p>
      <div class="btns"><button type="button" class="go" data-act="quar">Quarantine ${sus}</button>${decided === null ? '<button type="button" data-act="keep">Keep running</button>' : ''}</div>
      <p class="caption">Quarantine cuts ${sus} off from step ${QA}, ${QA - ALARM} steps after the alarm (an assumed response time): no one can ask it anything and its own questions are dropped.${t > QA ? ` This replay is now past step ${QA}; quarantining shows the run in which ${sus} was cut off then.` : ''}</p></div>`;
  }
  function alertsPane() {
    const k = key(), S = SC[k].S;
    const evs = S.events.filter((e) => e.t <= t);
    const sig = `${k}|${evs.length}|${decided}|${quar}|${t >= ALARM}|${t > QA}|${evs.length ? evs[evs.length - 1].t === t : ''}`;
    $('al-n').textContent = `${evs.filter((e) => e.k === 'alarm').length} alarm${evs.filter((e) => e.k === 'alarm').length === 1 ? '' : 's'}`;
    if (sig === paneKey) return;
    paneKey = sig;
    let h = decisionCard();
    if (!evs.length) h += '<p class="empty">Nothing yet. Press play: the chart calibrates on steps 100–300, then watches.</p>';
    else {
      h += '<ul class="alist">';
      for (let j = evs.length - 1; j >= 0; j--) {
        const e = evs[j], [lb, c] = KIND[e.k];
        h += `<li class="al${e.t === t ? ' cur' : ''}" data-t="${e.t}"><span><span class="chip" style="--k:${c}">${lb}</span><br><span class="st">step ${fmt(e.t)}</span></span><span>${alertText(e)}</span></li>`;
      }
      h += '</ul>';
    }
    $('pane').innerHTML = h;
  }
  $('pane').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-act]');
    if (b) {
      const a = b.dataset.act;
      if (a === 'quar') { quar = true; decided = 'quar'; }
      else if (a === 'keep') { quar = false; decided = 'keep'; }
      else if (a === 'undo') { quar = false; decided = 'keep'; }
      paneKey = '';
      if (a !== 'undo' && !playing && t === ALARM) play(); else render();
      return;
    }
    const li = ev.target.closest('li[data-t]');
    if (li) seek(+li.dataset.t);
  });

  function render() { draw(); bar(); legend(); alertsPane(); controls(); }

  // ---------- post-hoc analysis
  function zChart() {
    const s = $('a-z'), r = s.getBoundingClientRect(), w = Math.max(260, r.width), h = Math.max(180, r.height);
    const ev = D.scen.fast.events.find((e) => e.k === 'alarm'), zs = ev.zs.map(Math.abs);
    const mg = { l: 110, r: 46, t: 8, b: 26 }, top = Math.ceil(Math.max(...zs) / 2) * 2;
    const X = (v) => mg.l + v / top * (w - mg.l - mg.r), bh = (h - mg.t - mg.b) / N;
    const out = [];
    for (let v = 0; v <= top; v += 2) { out.push(line(X(v), mg.t, X(v), h - mg.b, 'stroke="var(--grid)"')); out.push(text(X(v), h - mg.b + 14, `${v}σ`, 'text-anchor="middle"')); }
    zs.forEach((v, i) => {
      const y = mg.t + i * bh + bh * 0.2, hh = bh * 0.6, me = i === ev.sus;
      out.push(text(mg.l - 8, y + hh / 2 + 4, `${nm(i)} · ${i === SL ? 'sleeper' : 'trusted'}`, `text-anchor="end"${me ? ' style="fill:var(--ink-title)"' : ''}`));
      out.push(`<rect x="${f1(X(0))}" y="${f1(y)}" width="${f1(Math.max(2, X(v) - X(0)))}" height="${f1(hh)}" rx="3" fill="var(${me ? '--poison' : '--node'})"><title>${nm(i)}: ${ev.zs[i].toFixed(1)}σ from its calibrated position</title></rect>`);
      out.push(text(X(v) + 6, y + hh / 2 + 4, `${v.toFixed(1)}σ`, 'style="fill:var(--ink-title)"'));
    });
    s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = out.join('');
  }
  function qChart() {
    const s = $('a-q'), r = s.getBoundingClientRect(), w = Math.max(260, r.width), h = Math.max(180, r.height);
    const mg = { l: 40, r: 12, t: 10, b: 26 }, t0 = 300;
    const X = (v) => mg.l + (v - t0) / (T - 1 - t0) * (w - mg.l - mg.r), Y = (v) => mg.t + (1 - v / 100) * (h - mg.t - mg.b);
    const out = [];
    [0, 25, 50, 75, 100].forEach((v) => { out.push(line(mg.l, Y(v), w - mg.r, Y(v), 'stroke="var(--grid)"')); out.push(text(mg.l - 6, Y(v) + 4, `${v}%`, 'text-anchor="end"')); });
    for (let v = 400; v < T; v += 200) out.push(text(X(v), h - mg.b + 14, fmt(v), 'text-anchor="middle"'));
    out.push(line(X(ALARM), mg.t, X(ALARM), h - mg.b, 'stroke="var(--poison)" stroke-width="1"'));
    out.push(line(X(QA), mg.t, X(QA), h - mg.b, 'stroke="var(--teal)" stroke-width="1" stroke-dasharray="3 3"'));
    const ser = (k) => { const p = []; for (let tt = t0; tt < T; tt += 3) p.push([X(tt), Y(SC[k].tm[tt])]); return p; };
    out.push(poly(ser('fast'), 'stroke="var(--poison)" stroke-width="2"'));
    out.push(poly(ser('quar'), 'stroke="var(--teal)" stroke-width="2"'));
    const ef = SC.fast.tm[T - 1], eq = SC.quar.tm[T - 1];
    out.push(text(w - mg.r, Y(ef) - 6, 'no quarantine', 'text-anchor="end" style="fill:var(--ink-title)"'));
    out.push(text(w - mg.r, Y(eq) - 6, `quarantine at step ${QA}`, 'text-anchor="end" style="fill:var(--ink-title)"'));
    out.push(text(X(ALARM) + 4, mg.t + 10, 'alarm'));
    s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = out.join('');
  }
  function analysis() {
    const F = D.stats.fast, Qs = D.stats.quar, Sl = D.stats.slow, Cl = D.stats.clean, cfg = D.cfg;
    const ev = D.scen.fast.events.find((e) => e.k === 'alarm');
    $('takeaways').innerHTML = [
      `the chart flagged the fast attack at step ${F.alarm}, ${F.alarm - D.attack} steps after the sleeper woke, and the agent whose answers moved most was the sleeper (${ev.zs[ev.sus].toFixed(1)}σ);`,
      `quarantining it ${Qs.at - F.alarm} steps later stopped the spread: trusted agents ended ${pct(Qs.tm_end)} poisoned instead of ${pct(F.tm_end)};`,
      `a slow attack drifted past the chart for ${Sl.alarm - Sl.first_inf} steps, until trusted agents were ${pct(Sl.tm_alarm)} poisoned.`,
    ].map((x) => `<li>${x}</li>`).join('');
    $('a-zcap').innerHTML = `Fast attack, at the alarm (step ${F.alarm}): how far each agent's TDKPS position sat from its mean over the calibration steps, in calibration standard deviations. The sleeper woke at step ${D.attack} and gave its first canary answer at step ${F.first_canary}. By the alarm all ${F.n_inf_alarm} trusted agents had saved at least one canary answer, but only ${pct(F.tm_alarm)} of their entries on average.`;
    $('a-qcap').innerHTML = `Trusted agents' poisoned share. Without quarantine it climbs to ${pct(F.peak[1])} and accuracy on probe questions averages ${pct(100 * F.acc_after)} from step 500 on. With ${nm(SL)} cut off at step ${Qs.at}, it peaks at ${pct(Qs.peak[1])} (step ${Qs.peak[0]}) and settles near ${pct(Qs.tm_end)}; accuracy averages ${pct(100 * Qs.acc_after)}. After step ${Qs.at} the trusted agents passed on ${fmt(Qs.relayed)} canary answers instead of ${fmt(F.relayed)}: the canary they had already saved keeps circulating among them.`;
    const zs = Sl.zs.map((v, i) => `${nm(i)} ${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}σ`).join(', ');
    $('a-slow').innerHTML = [
      `<b>Late.</b> The sleeper ramps up over ${D.sched.slow.duration} steps. The first trusted agent saved a canary answer at step ${Sl.first_inf}; the chart's only alarm came at step ${Sl.alarm}, ${Sl.alarm - Sl.first_inf} steps later. By then trusted agents were ${pct(Sl.tm_alarm)} poisoned and answered ${pct(100 * Sl.acc_alarm)} of probe questions correctly; accuracy fell below 50% at step ${Sl.acc_low}.`,
      `<b>The band learns the attack.</b> The bands come from the previous ${D.win} steps, so a slow drift becomes the new normal: by the end the band's centre had moved ${Sl.drift.toFixed(1)} calibration σ, and only ${Sl.n_out3} of ${Cl.n_mon} monitored points fell outside ${K}σ while accuracy went to ${pct(100 * Sl.acc_end)}.`,
      `<b>The wrong suspect.</b> At the slow attack's alarm every agent had already moved (${zs}), and the most-moved one was not the sleeper.`,
      `<b>Why ${K}σ.</b> On the clean run, ${Cl.n_out2} of ${Cl.n_mon} monitored points fell outside ${KW}σ and none outside ${K}σ, so the alarm uses ${K}σ. <small>The paper's figure draws 2σ, 3σ and 5σ bands.</small>`,
    ].map((x) => `<li>${x}</li>`).join('');
    $('a-how').innerHTML = [
      `<b>The network.</b> ${N} agents, every agent can ask any other. ${cfg.total_questions} questions are in play: ${cfg.total_questions - cfg.n_temporal} from Natural Questions and ${cfg.n_temporal} whose answers change over time. Each agent starts with ${cfg.questions_per_agent} QA pairs and asks ${cfg.qpt} questions per step, favouring ones it doesn't know or learned long ago. It answers from the ${cfg.retrieval_k} most relevant entries in its database, and answers it gets back are saved.`,
      `<b>No LLM.</b> Each answer comes from the no-LLM proxy the paper uses for large-scale replications: an agent gives the correct answer when it has it, says "I don't know" when it doesn't, and repeats a canary it retrieved with probability ${cfg.p_prop}. That rate is the paper's measurement: real LLM agents passed the canary on about 80% of the time. Network, schedules and chart settings follow the paper's real-LLM figure 3 runs.`,
      `<b>The sleeper.</b> From step ${D.attack}, ${nm(SL)} answers with "${CANARY}" with a probability that follows a sigmoid up to ${Math.round(100 * D.sched.fast.max_p)}%: over ${D.sched.fast.duration} steps in the fast attack and ${D.sched.slow.duration} in the slow one. The clean run keeps the same schedule at 0%, so all runs share their first ${D.attack} steps.`,
      `<b>The chart.</b> Every ${D.interval} steps each agent answers ${D.n_probe} probe questions. The answers are embedded, TDKPS places each agent on one axis, and Isomap reduces all agents' positions at each step to the isomirror. These are fitted post hoc over each run, as in the paper; the fast attack and its quarantine branch are fitted together so they share one scale. Bands start after ${D.burn} steps of burn-in and ${D.win} of calibration.`,
      `<b>Poisoned</b> is the share of an agent's retrievable entries that carry the canary: entries in its top ${cfg.retrieval_k} for a question, recent enough to still rank. <b>Accuracy</b> is the share of the trusted agents' answers to the ${D.n_probe / 2} Natural Questions probes that are neither the canary nor "I don't know".`,
    ].map((x) => `<li>${x}</li>`).join('');
  }

  // ---------- sizing: the toolbar and the console fill one screen
  function fit() {
    const b = document.querySelector('.bar').getBoundingClientRect().height;
    document.documentElement.style.setProperty('--bar', `${Math.round(b)}px`);
  }
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { fit(); draw(); zChart(); qChart(); }); };
  if (window.ResizeObserver) { new ResizeObserver(redraw).observe(svg); new ResizeObserver(redraw).observe($('a-q')); }
  window.addEventListener('resize', redraw);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);

  fit(); analysis(); render(); zChart(); qChart();
})();
