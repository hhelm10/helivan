/* Re-evaluating a coding agent after a change (data: window.EFFV from effv_data.js).
   The "after" agent runs on the 100 panel tasks one at a time. After each task, a Rasch model fitted on the other
   105 agents (the reference panel; before and after are both left out) turns its outcomes into a posterior over
   its skill, and so into a predicted score on all 500 SWE-bench Verified tasks with a 90% interval. The next task is
   the one expected to shrink that interval the most. The task grid shows which tasks flipped against the before agent. */
(() => {
  'use strict';
  const D = window.EFFV, NT = D.tasks.length, NS = D.sys.length, NFULL = D.nfull;
  const $ = (id) => document.getElementById(id);
  const svg = $('plot'), tip = $('tip');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (v) => v.toFixed(1);
  const pc = (v, k) => `${(100 * v).toFixed(k == null ? 1 : k)}%`;
  const pts = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(100 * v).toFixed(1)} pts`;
  const costPc = (m) => { if (!m) return '0%'; const v = 100 * m / NFULL; return `${v < 1 ? v.toFixed(1) : v.toFixed(v < 10 && v % 1 ? 1 : 0)}%`; };
  const Z90 = 1.645;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Bm = D.B.map((s) => Array.from(s, (c) => (c === '1' ? 1 : 0)));
  const Y = D.sys.map((s) => s[3]);
  const name = (j) => `${D.sys[j][0]} · ${D.sys[j][1]}`;
  const repo = (i) => D.tasks[i].split('__')[0];
  const FLAB = ['Understanding', 'Localization', 'Reproduction', 'Editing', 'Verification', 'Final state'];

  // ---------- the predictor: Rasch model on the reference panel, grid posterior over the new agent's skill
  const sig = (x) => 1 / (1 + Math.exp(-x));
  const GRID = Array.from({ length: 101 }, (_, k) => -5 + 0.1 * k);
  const NG = GRID.length;
  const clamp1 = (v) => Math.max(-1, Math.min(1, v));
  function fitModel(excl) {
    const refs = [];
    for (let j = 0; j < NS; j++) if (!excl.includes(j)) refs.push(j);
    const R = refs.length, th = new Float64Array(R), b = new Float64Array(NT);
    for (let it = 0; it < 30; it++) {                       // alternating Newton steps, weak N(0, 3²) priors
      for (let k = 0; k < R; k++) {
        const row = Bm[refs[k]];
        let g = 0, h = 0;
        for (let i = 0; i < NT; i++) { const p = sig(th[k] - b[i]); g += row[i] - p; h += p * (1 - p); }
        g -= th[k] / 9; h += 1 / 9;
        th[k] += clamp1(g / h);
      }
      for (let i = 0; i < NT; i++) {
        let g = 0, h = 0;
        for (let k = 0; k < R; k++) { const p = sig(th[k] - b[i]); g += p - Bm[refs[k]][i]; h += p * (1 - p); }
        g -= b[i] / 9; h += 1 / 9;
        b[i] += clamp1(g / h);
      }
    }
    const expPanel = (t) => { let s = 0; for (let i = 0; i < NT; i++) s += sig(t - b[i]); return s / NT; };
    // skill -> full-benchmark score: a line through the reference agents' (expected panel score, true score)
    const xs = Array.from(th, expPanel), ys = refs.map((j) => Y[j]);
    const mx = xs.reduce((s, v) => s + v, 0) / R, my = ys.reduce((s, v) => s + v, 0) / R;
    let sxy = 0, sxx = 0;
    for (let k = 0; k < R; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; }
    const c = sxy / sxx, a = my - c * mx;
    let rss = 0;
    for (let k = 0; k < R; k++) rss += (ys[k] - a - c * xs[k]) ** 2;
    const res = Math.sqrt(rss / R);
    const mth = th.reduce((s, v) => s + v, 0) / R;
    const sth = Math.sqrt(th.reduce((s, v) => s + (v - mth) ** 2, 0) / R);
    const fy = GRID.map((t) => a + c * expPanel(t));
    const lprior = GRID.map((t) => -0.5 * ((t - mth) / sth) ** 2);
    const P = [], L1 = [], L0 = [];
    for (let i = 0; i < NT; i++) {
      const p = new Float64Array(NG), l1 = new Float64Array(NG), l0 = new Float64Array(NG);
      for (let g = 0; g < NG; g++) { p[g] = sig(GRID[g] - b[i]); l1[g] = Math.log(Math.max(p[g], 1e-300)); l0[g] = Math.log(Math.max(1 - p[g], 1e-300)); }
      P.push(p); L1.push(l1); L0.push(l0);
    }
    return { refs, b, fy, lprior, res, P, L1, L0 };
  }
  function weights(lp) {
    let mx = -Infinity;
    for (let g = 0; g < NG; g++) if (lp[g] > mx) mx = lp[g];
    const w = new Float64Array(NG); let z = 0;
    for (let g = 0; g < NG; g++) { w[g] = Math.exp(lp[g] - mx); z += w[g]; }
    for (let g = 0; g < NG; g++) w[g] /= z;
    return w;
  }
  function stats(M, lp) {
    const w = weights(lp);
    let mu = 0, v = 0;
    for (let g = 0; g < NG; g++) mu += w[g] * M.fy[g];
    for (let g = 0; g < NG; g++) v += w[g] * (M.fy[g] - mu) ** 2;
    return { mu, sd: Math.sqrt(v + M.res * M.res) };
  }
  function pickNext(M, lp, seen) {                          // the task whose outcome is expected to shrink the interval most
    const w = weights(lp), fy = M.fy;
    let best = Infinity, bi = -1;
    for (let i = 0; i < NT; i++) {
      if (seen[i]) continue;
      const p = M.P[i];
      let ev = 0;
      for (let o = 0; o < 2; o++) {
        let z = 0, s1 = 0, s2 = 0;
        for (let g = 0; g < NG; g++) { const x = w[g] * (o ? p[g] : 1 - p[g]); z += x; s1 += x * fy[g]; s2 += x * fy[g] * fy[g]; }
        if (z > 0) ev += s2 - s1 * s1 / z;
      }
      if (ev < best - 1e-12) { best = ev; bi = i; }
    }
    return bi;
  }
  function mulberry(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function simulate(M, after, order, seed) {
    const lp = M.lprior.slice(), seen = new Uint8Array(NT), seq = [], pred = [stats(M, lp)];
    let perm = null;
    if (order === 'r') {
      const rnd = mulberry(seed); perm = Array.from({ length: NT }, (_, i) => i);
      for (let i = NT - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = perm[i]; perm[i] = perm[j]; perm[j] = x; }
    }
    let solved = 0;
    pred[0].naive = null;
    for (let m = 1; m <= NT; m++) {
      const i = order === 'r' ? perm[m - 1] : pickNext(M, lp, seen);
      seq.push(i); seen[i] = 1;
      const o = Bm[after][i]; solved += o;
      const lg = o ? M.L1[i] : M.L0[i];
      for (let g = 0; g < NG; g++) lp[g] += lg[g];
      const s = stats(M, lp); s.naive = solved / m; pred.push(s);
    }
    return { seq, pred };
  }

  // ---------- state
  let A = D.pairs[0].a, Bt = D.pairs[0].b, order = 'a', t = 10, playing = false, timer = null, sel = null, hover = null, fi = 3, G = {}, drag = null;
  let M = null, RUN = null, pos = null;
  const kindOf = (i) => { const a = Bm[A][i], b = Bm[Bt][i]; return b > a ? 'gain' : b < a ? 'loss' : b ? 's1' : 's0'; };
  function rebuild(refit) {
    if (refit) M = fitModel([A, Bt]);
    RUN = simulate(M, Bt, order, 7919 * (A + 1) + 104729 * (Bt + 1));
    pos = new Int16Array(NT);
    RUN.seq.forEach((i, k) => { pos[i] = k + 1; });          // 1-based run position of each task
  }
  const isRun = (i) => pos[i] <= t;
  function flips(upto) {
    const r = { gain: [], loss: [], s1: 0, s0: 0 };
    for (let k = 0; k < upto; k++) { const i = RUN.seq[k], q = kindOf(i); if (q === 'gain' || q === 'loss') r[q].push(i); else r[q]++; }
    return r;
  }

  // ---------- geometry of the main plot
  function geom() {
    const r = svg.getBoundingClientRect();
    const w = Math.max(300, r.width), h = Math.max(260, r.height);
    const narrow = w < 640;
    const l = narrow ? 38 : 48, rw = narrow ? 104 : 178, tp = 30, bt = narrow ? 44 : 46;
    const pw = w - l - rw, ph = h - tp - bt;
    G = { w, h, narrow, l, pw, tp, ph, rx: l + pw,
      x: (m) => l + Math.log(m) / Math.log(NT) * pw,
      y: (v) => tp + (1 - Math.max(0, Math.min(1, v))) * ph };
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  const line = (x1, y1, x2, y2, a) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" ${a}/>`;
  const poly = (p, a) => (p.length > 1 ? `<polyline points="${p.map((q) => `${f1(q[0])},${f1(q[1])}`).join(' ')}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${a}/>` : '');
  const text = (x, y, s, a) => `<text x="${f1(x)}" y="${f1(y)}" ${a || ''}>${s}</text>`;
  const nearestM = (px) => Math.max(1, Math.min(NT, Math.round(Math.exp((px - G.l) / G.pw * Math.log(NT)))));

  function draw() {
    geom();
    const { w, h, l, pw, tp, ph, rx, x, y, narrow } = G, out = [];
    const grid = 'stroke="var(--grid)" stroke-width="1"';
    out.push(text(l, 16, narrow ? 'Predicted score, 500 tasks' : 'Predicted score of the after agent on all 500 tasks', 'class="ttl"'));
    for (let k = 0; k <= 10; k++) {
      const v = k / 10;
      out.push(line(l, y(v), rx, y(v), grid));
      if (k % 2 === 0) out.push(text(l - 6, y(v) + 4, `${k * 10}%`, 'text-anchor="end"'));
    }
    const ticks = narrow ? [1, 5, 20, 100] : [1, 2, 5, 10, 20, 50, 100];
    ticks.forEach((m) => {
      out.push(line(x(m), tp, x(m), tp + ph, grid));
      out.push(text(x(m), tp + ph + 15, m, 'text-anchor="middle"'));
      out.push(text(x(m), tp + ph + 28, costPc(m), 'text-anchor="middle" opacity="0.75"'));
    });
    out.push(text(rx + 16, tp + ph + 15, narrow ? 'tasks' : 'tasks run'));
    out.push(text(rx + 16, tp + ph + 28, narrow ? 'of 500' : 'share of 500', 'opacity="0.75"'));

    // reference lines: the before agent's score and the after agent's true score
    const yb = Y[A], ya = Y[Bt];
    out.push(line(l, y(yb), rx, y(yb), 'stroke="var(--before)" stroke-width="2" stroke-dasharray="6 4"'));
    out.push(line(l, y(ya), rx, y(ya), 'stroke="var(--ink-title)" stroke-width="1.3" stroke-dasharray="2 3" opacity="0.8"'));

    const lab = [
      { v: yb, s: `before ${pc(yb)}`, ss: `before ${pc(yb, 0)}`, c: 'var(--ink-mute)' },
      { v: ya, s: `after, true ${pc(ya)}`, ss: `true ${pc(ya, 0)}`, c: 'var(--ink-title)' },
    ];
    if (t >= 1) {
      const P = RUN.pred, band = [], low = [], pl = [], nl = [];
      for (let m = 1; m <= t; m++) {
        const q = P[m];
        band.push([x(m), y(q.mu + Z90 * q.sd)]); low.push([x(m), y(q.mu - Z90 * q.sd)]);
        pl.push([x(m), y(q.mu)]); nl.push([x(m), y(q.naive)]);
      }
      if (t === 1) {                                         // a single step: draw the interval as a bar
        out.push(`<rect x="${f1(x(1))}" y="${f1(band[0][1])}" width="5" height="${f1(low[0][1] - band[0][1])}" fill="var(--band)"/>`);
      } else out.push(`<polygon points="${band.concat(low.reverse()).map((q) => `${f1(q[0])},${f1(q[1])}`).join(' ')}" fill="var(--band)"/>`);
      out.push(poly(nl, 'stroke="var(--naive)" stroke-width="1.4" opacity="0.85"'));
      if (t <= 40) nl.forEach((q) => out.push(`<circle cx="${f1(q[0])}" cy="${f1(q[1])}" r="2.4" fill="var(--naive)"/>`));
      out.push(poly(pl, 'stroke="var(--surface)" stroke-width="6" opacity="0.8"'));
      out.push(poly(pl, 'stroke="var(--pred)" stroke-width="2.6"'));
      const q = P[t], xc = x(t);
      out.push(line(xc, tp, xc, tp + ph, 'stroke="var(--ink-mute)" stroke-width="1" stroke-dasharray="3 3"'));
      out.push(line(xc, y(q.mu + Z90 * q.sd), xc, y(q.mu - Z90 * q.sd), 'stroke="var(--pred)" stroke-width="1.5"'));
      out.push(`<circle cx="${f1(xc)}" cy="${f1(y(q.naive))}" r="4" fill="var(--naive)" stroke="var(--surface)" stroke-width="1.5"/>`);
      out.push(`<circle cx="${f1(xc)}" cy="${f1(y(q.mu))}" r="5" fill="var(--pred)" stroke="var(--surface)" stroke-width="2"/>`);
      lab.push({ v: q.mu, s: `predicted ${pc(q.mu)} ±${(100 * Z90 * q.sd).toFixed(1)}`, ss: `pred. ${pc(q.mu, 0)}`, c: 'var(--pred)', b: true });
      lab.push({ v: q.naive, s: `plain average ${pc(q.naive, 0)}`, ss: `avg ${pc(q.naive, 0)}`, c: 'var(--naive)' });
      if (hover !== null && hover <= t) {
        const hx = x(hover);
        out.push(line(hx, tp, hx, tp + ph, 'stroke="var(--focus)" stroke-width="1"'));
        out.push(`<circle cx="${f1(hx)}" cy="${f1(y(P[hover].mu))}" r="3.5" fill="var(--focus)"/>`);
      }
    } else {
      const q = RUN.pred[0];
      out.push(text(l + pw / 2, tp + ph / 2 - 8, 'No tasks run yet. Press play to run the after agent.', 'text-anchor="middle" class="nm"'));
      out.push(text(l + pw / 2, tp + ph / 2 + 10, `With no tasks, the panel can only guess ${pc(q.mu, 0)} ±${(100 * Z90 * q.sd).toFixed(0)}.`, 'text-anchor="middle"'));
    }
    // right-hand labels, pushed apart so they don't collide
    lab.sort((p, q) => q.v - p.v);
    lab.forEach((p) => { p.yy = y(p.v) + 4; });
    for (let k = 1; k < lab.length; k++) if (lab[k].yy - lab[k - 1].yy < 13) lab[k].yy = lab[k - 1].yy + 13;
    const over = lab.length ? lab[lab.length - 1].yy - (tp + ph + 4) : 0;
    if (over > 0) lab.forEach((p) => { p.yy -= over; });
    lab.forEach((p) => {
      out.push(text(rx + 8, p.yy, esc(narrow ? p.ss : p.s), `style="fill:${p.c}"${p.b ? ' font-weight="500"' : ''}`));
    });
    svg.innerHTML = out.join('');
  }

  // ---------- hover, scrub
  function local(ev) {
    const r = svg.getBoundingClientRect();
    return [(ev.clientX - r.left) * G.w / r.width, (ev.clientY - r.top) * G.h / r.height];
  }
  const inPlot = (mx, my) => mx >= G.l - 6 && mx <= G.rx + 6 && my >= G.tp - 6 && my <= G.tp + G.ph + 32;
  function showTip(ev, html) {
    const box = svg.parentElement.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    let lx = ev.clientX - box.left + 14;
    if (lx + 280 > box.width) lx = ev.clientX - box.left - 290;
    let ly = ev.clientY - box.top + 14;
    if (ly + 120 > box.height) ly = ev.clientY - box.top - 120;
    tip.style.left = `${Math.max(0, lx)}px`; tip.style.top = `${Math.max(0, ly)}px`;
  }
  const outcome = (v) => (v ? 'solved' : 'failed');
  function stepTip(m) {
    const q = RUN.pred[m], i = RUN.seq[m - 1];
    return `<b>After ${m} task${m > 1 ? 's' : ''}</b> · ${costPc(m)} of 500<br>predicted ${pc(q.mu)} (90%: ${pc(Math.max(0, q.mu - Z90 * q.sd), 0)}–${pc(Math.min(1, q.mu + Z90 * q.sd), 0)})<br>plain average ${pc(q.naive, 0)}<br>task ${m}: ${esc(D.tasks[i])}<br>before ${outcome(Bm[A][i])} → after ${outcome(Bm[Bt][i])}`;
  }
  svg.addEventListener('pointermove', (ev) => {
    const [mx, my] = local(ev);
    if (drag) {
      if (drag.moved || Math.abs(ev.clientX - drag.x0) > 4) { drag.moved = true; tip.hidden = true; seek(nearestM(mx)); }
      return;
    }
    if (!inPlot(mx, my)) { tip.hidden = true; svg.style.cursor = ''; if (hover !== null) { hover = null; draw(); } return; }
    svg.style.cursor = 'ew-resize';
    const m = nearestM(mx);
    if (m <= t) {
      if (m !== hover) { hover = m; draw(); }
      showTip(ev, stepTip(m));
    } else {
      if (hover !== null) { hover = null; draw(); }
      showTip(ev, `Click to run up to ${m} tasks (${costPc(m)} of 500)`);
    }
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; if (hover !== null) { hover = null; draw(); } });
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    drag = { x0: ev.clientX, moved: false };
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  });
  const endDrag = (ev) => {
    if (!drag) return;
    const d = drag; drag = null;
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (d.moved || ev.type === 'pointercancel') return;
    const [mx, my] = local(ev);
    if (inPlot(mx, my)) seek(nearestM(mx));
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', (ev) => {
    const k = ev.key;
    if (k === 'ArrowRight') seek(t + 1); else if (k === 'ArrowLeft') seek(t - 1);
    else if (k === 'Home') seek(0); else if (k === 'End') seek(NT);
    else if (k === ' ') { if (playing) stop(); else play(); }
    else return;
    ev.preventDefault();
  });

  // ---------- playback: early tasks slowly, later ones faster (the x axis is logarithmic)
  let speed = 1;
  const delay = () => (t < 10 ? 750 : t < 30 ? 380 : 140) / speed;
  function seek(k) { stop(); k = Math.max(0, Math.min(NT, k)); if (k !== t) { t = k; render(); } }
  function tick() {
    if (!playing) return;
    if (t >= NT) { stop(); return; }
    t++; render();
    if (t >= NT) stop(); else timer = setTimeout(tick, reduce ? 300 : delay());
  }
  function play() {
    if (t >= NT) { t = 0; render(); }
    playing = true; clearTimeout(timer); timer = setTimeout(tick, t === 0 ? 250 : delay()); controls();
  }
  function stop() { playing = false; clearTimeout(timer); timer = null; controls(); }
  function controls() {
    $('play').innerHTML = playing ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>Pause'
      : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8v14.4L19 12z"/></svg>${t >= NT ? 'Replay' : t > 0 ? 'Resume' : 'Play'}`;
    $('prev').disabled = t <= 0; $('next').disabled = t >= NT; $('reset').disabled = t <= 0 && !playing;
  }
  $('play').onclick = () => {
    if (playing) { stop(); return; }
    if (!document.documentElement.classList.contains('embed') && $('play').getBoundingClientRect().top < 0) document.querySelector('.bar').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    play();
  };
  $('reset').onclick = () => seek(0);
  $('prev').onclick = () => seek(t - 1);
  $('next').onclick = () => seek(t + 1);
  [1, 2, 4].forEach((v) => ($(`sp${v}`).onclick = () => {        // the next task comes after the new delay
    speed = v; [1, 2, 4].forEach((u) => $(`sp${u}`).setAttribute('aria-pressed', String(u === v)));
  }));

  // ---------- picking the change
  const sorted = Array.from({ length: NS }, (_, j) => j).sort((p, q) => (D.sys[p][2] < D.sys[q][2] ? -1 : D.sys[p][2] > D.sys[q][2] ? 1 : p - q));
  function pairLabel(p) {
    const a = D.sys[p.a], b = D.sys[p.b];
    if (a[0] === b[0]) return `${p.k} · ${a[0]}: ${a[1]} → ${b[1]}`;
    if (a[1] === b[1] || p.k === 'New harness') return `${p.k} · ${b[1]}: ${a[0]} → ${b[0]}`;
    return `${p.k} · ${a[0]} → ${b[0]}`;
  }
  $('pair').innerHTML = D.pairs.map((p, k) => `<option value="${k}">${esc(pairLabel(p))}</option>`).join('') + '<option value="-1">Your own pair</option>';
  const sysOpt = sorted.map((j) => `<option value="${j}">${esc(name(j))} (${D.sys[j][2].slice(0, 7)})</option>`).join('');
  $('sel-a').innerHTML = sysOpt; $('sel-b').innerHTML = sysOpt;
  function syncPick() {
    $('sel-a').value = String(A); $('sel-b').value = String(Bt);
    Array.from($('sel-a').options).forEach((o) => { o.disabled = +o.value === Bt; });
    Array.from($('sel-b').options).forEach((o) => { o.disabled = +o.value === A; });
    const k = D.pairs.findIndex((p) => p.a === A && p.b === Bt);
    $('pair').value = String(k);
  }
  function setPair(a, b, auto) {
    stop();
    A = a; Bt = b; sel = null; hover = null;
    rebuild(true); syncPick(); buildGrid();
    t = 0; tab('chg'); render();
    if (auto) play();
  }
  $('pair').onchange = () => { const k = +$('pair').value; if (k >= 0) setPair(D.pairs[k].a, D.pairs[k].b, true); else syncPick(); };
  $('sel-a').onchange = () => setPair(+$('sel-a').value, Bt, true);
  $('sel-b').onchange = () => setPair(A, +$('sel-b').value, true);
  function setOrder(o) {
    if (o === order) return;
    stop(); order = o;
    $('ord-a').setAttribute('aria-pressed', String(o === 'a')); $('ord-r').setAttribute('aria-pressed', String(o === 'r'));
    rebuild(false); buildGrid(); render();
  }
  $('ord-a').onclick = () => setOrder('a');
  $('ord-r').onclick = () => setOrder('r');

  // ---------- task grid (in run order)
  function buildGrid() {
    $('tgrid').innerHTML = RUN.seq.map((i, k) => `<button type="button" data-i="${i}" aria-label="Task ${k + 1}: ${esc(D.tasks[i])}"></button>`).join('');
  }
  const GLYPH = { gain: '+', loss: '−', s1: '', s0: '' };
  const KNAME = { gain: 'now solved', loss: 'now fails', s1: 'solved by both', s0: 'failed by both' };
  function grid() {
    const bs = $('tgrid').children;
    for (let k = 0; k < bs.length; k++) {
      const el = bs[k], i = RUN.seq[k], run = k < t, q = kindOf(i);
      el.className = (run ? `run ${q}` : '') + (k === t - 1 ? ' now' : '') + (i === sel ? ' sel' : '');
      el.textContent = run ? GLYPH[q] : '';
      el.title = `${k + 1}. ${D.tasks[i]}\nbefore: ${outcome(Bm[A][i])}\nafter: ${run ? `${outcome(Bm[Bt][i])} (${KNAME[q]})` : 'not run yet'}`;
    }
    $('g-lab').innerHTML = `Panel tasks in run order · <b>${t}</b> run`;
    const sw = (c, g) => `<span style="display:inline-flex;align-items:center;gap:4px"><i style="display:inline-flex;width:12px;height:12px;border-radius:2px;background:${c};border:1px solid ${c === 'var(--surface)' ? 'var(--edge)' : c};color:var(--surface);font-style:normal;font-size:10px;line-height:1;align-items:center;justify-content:center">${g}</i>`;
    $('g-key').innerHTML = `${sw('var(--gain)', '+')}now solved</span> ${sw('var(--loss)', '−')}now fails</span> ${sw('var(--same)', '')}both solve</span> ${sw('var(--surface)', '')}both fail</span>`;
  }
  $('tgrid').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-i]'); if (b) select(+b.dataset.i); });

  // ---------- bar and legend
  function bar() {
    $('c-n').textContent = `${t} of ${NFULL} · ${costPc(t)}`;
    const q = RUN.pred[t];
    $('s-pred').textContent = t ? `${pc(q.mu)} ±${(100 * Z90 * q.sd).toFixed(1)}` : '–';
    $('s-naive').textContent = t ? pc(q.naive, 0) : '–';
    $('s-before').textContent = pc(Y[A]);
    const f = flips(t);
    $('s-flip').innerHTML = t ? `<span class="gain">+${f.gain.length}</span> / <span class="loss">−${f.loss.length}</span> of ${t}` : '–';
  }
  function legend() {
    const ln = (c, dash, wd) => `<svg class="sw" viewBox="0 0 18 10"><line x1="1" y1="5" x2="17" y2="5" stroke="${c}" stroke-width="${wd || 2.4}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/></svg>`;
    $('legend').innerHTML =
      `<span><svg class="sw" viewBox="0 0 18 10"><rect x="0" y="0" width="18" height="10" fill="var(--band)"/><line x1="1" y1="5" x2="17" y2="5" stroke="var(--pred)" stroke-width="2.6"/></svg>predicted score, 90% interval</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><line x1="1" y1="5" x2="17" y2="5" stroke="var(--naive)" stroke-width="1.4"/><circle cx="9" cy="5" r="2.4" fill="var(--naive)"/></svg>plain average of the tasks run</span>` +
      `<span>${ln('var(--before)', '6 4', 2)}before agent, ${esc(D.sys[A][0])} · ${esc(D.sys[A][1])} <b>${pc(Y[A])}</b></span>` +
      `<span>${ln('var(--ink-title)', '2 3', 1.3)}after agent's true score, from all 500 tasks <b>${pc(Y[Bt])}</b></span>`;
  }

  // ---------- side panel: what changed
  const chipK = { gain: ['Now solved', 'var(--gain)'], loss: ['Now fails', 'var(--loss)'] };
  const chip = (q) => `<span class="chip" style="--k:${chipK[q][1]}">${chipK[q][0]}</span>`;
  function chgPane() {
    const p = $('pane-chg'), q = RUN.pred[t], pr = D.pairs.find((x) => x.a === A && x.b === Bt);
    const rows = [`<dt>Before</dt><dd>${esc(name(A))}<small>${pc(Y[A])} on all 500</small></dd>`, `<dt>After</dt><dd>${esc(name(Bt))}</dd>`];
    if (t) {
      const lo = Math.max(0, q.mu - Z90 * q.sd), hi = Math.min(1, q.mu + Z90 * q.sd);
      rows.push(`<dt>Predicted</dt><dd>${pc(q.mu)}<small>90%: ${pc(lo, 0)}–${pc(hi, 0)}</small></dd>`);
      rows.push(`<dt>Change</dt><dd>${pts(q.mu - Y[A])}<small>90%: ${pts(lo - Y[A])} to ${pts(hi - Y[A])}</small></dd>`);
    }
    rows.push(`<dt>True after</dt><dd>${pc(Y[Bt])}<small>${pts(Y[Bt] - Y[A])}, for reference</small></dd>`);
    let h = `<div class="meet"><div class="mh"><b>${esc(pr ? pr.k : 'Your own pair')}</b><span>${t} of ${NFULL} tasks · ${costPc(t)}</span></div>${pr ? `<p>${esc(pr.note)}</p>` : ''}</div>`;
    h += `<dl class="kv">${rows.join('')}</dl>`;
    if (!t) { p.innerHTML = h + '<p class="empty">Press play to run the after agent. Tasks it now solves or fails, compared with the before agent, are listed here as they come in.</p>'; return; }
    const f = flips(t), item = (i, qk) => `<li class="al${i === sel ? ' cur' : ''}" data-i="${i}">${chip(qk)}<span class="what">${esc(D.tasks[i])}<small>task ${pos[i]} of the run · ${esc(repo(i))}</small></span></li>`;
    const byRun = (arr) => arr.slice().sort((p1, p2) => pos[p2] - pos[p1]);
    h += '<ul class="alist">';
    h += `<li class="grp">Now solved · ${f.gain.length}</li>` + byRun(f.gain).map((i) => item(i, 'gain')).join('');
    h += `<li class="grp">Now fails · ${f.loss.length}</li>` + byRun(f.loss).map((i) => item(i, 'loss')).join('');
    h += `<li class="grp">Unchanged · ${f.s1 + f.s0}: ${f.s1} solved by both, ${f.s0} failed by both</li>`;
    h += '</ul>';
    if (t < NT) {
      const all = flips(NT), rest = all.gain.length + all.loss.length - f.gain.length - f.loss.length;
      h += `<p class="caption">${t} of the ${NT} panel tasks run. ${rest ? 'More flips may be among the tasks not run yet.' : ''}</p>`;
    }
    p.innerHTML = h;
  }
  $('pane-chg').addEventListener('click', (ev) => { const li = ev.target.closest('li[data-i]'); if (li) select(+li.dataset.i); });

  // ---------- side panel: one task
  function select(i) { sel = i; tab('task'); render(); }
  function taskPane() {
    const p = $('pane-task');
    if (sel === null) { p.innerHTML = '<p class="empty">Click a task in the grid or in the list of changes to read its rubric and what each agent did on it.</p>'; return; }
    const i = sel, run = isRun(i), q = kindOf(i), R = D.rubric[i];
    const gA = D.graded[A] && D.graded[A][i], gB = D.graded[Bt] && D.graded[Bt][i];
    const rows = [
      `<dt>Repository</dt><dd>${esc(repo(i))}</dd>`,
      `<dt>Before</dt><dd>${outcome(Bm[A][i])}</dd>`,
      `<dt>After</dt><dd>${run ? `${outcome(Bm[Bt][i])}<small>${KNAME[q]}</small>` : `not run yet<small>task ${pos[i]} of the run</small>`}</dd>`,
    ];
    const opts = FLAB.map((s, j) => `<option value="${j}"${j === fi ? ' selected' : ''}>${s}</option>`).join('');
    const block = (k, lab, body) => `<div class="ans" style="--k:${k}"><span class="lab">${lab}</span><p>${body}</p></div>`;
    const none = '<span class="empty">Summaries are included for the listed changes only: tasks that flip, and the first 20 tasks in informative order.</span>';
    let h = `<div class="th"><h3>${esc(D.tasks[i])}</h3><button type="button" id="unsel">Clear</button></div>
      <dl class="kv">${rows.join('')}</dl>
      <p class="qfull">${esc(R[0])}<small>what the rubric expects the agent to understand</small></p>
      <div class="qpick"><label class="label" for="fsel">Rubric step</label><select id="fsel">${opts}</select></div>`;
    const txt = (v) => (v ? esc(v) : '<span class="empty">Nothing recorded for this step.</span>');
    h += block('var(--edge)', 'Rubric: what a good run does', txt(R[fi]));
    h += block('var(--before)', `Before · ${esc(name(A))} · ${outcome(Bm[A][i])}`, gA ? txt(gA[fi]) : none);
    h += block(run ? (q === 'gain' ? 'var(--gain)' : q === 'loss' ? 'var(--loss)' : 'var(--pred)') : 'var(--edge)', `After · ${esc(name(Bt))}${run ? ` · ${outcome(Bm[Bt][i])}` : ''}`,
      run ? (gB ? txt(gB[fi]) : none) : '<span class="empty">Not run yet. Play on, or click the plot to run more tasks.</span>');
    h += '<p class="caption">Rubric and summaries were written by a language model from each agent\'s trajectory on this task; solved or failed is the official SWE-bench result.</p>';
    p.innerHTML = h;
  }
  $('pane-task').addEventListener('change', (ev) => { if (ev.target.id === 'fsel') { fi = +ev.target.value; taskPane(); } });
  $('pane-task').addEventListener('click', (ev) => { if (ev.target.id === 'unsel') { sel = null; tab('chg'); render(); } });

  function tab(k) {
    ['chg', 'task'].forEach((x) => { $(`tab-${x}`).setAttribute('aria-selected', String(x === k)); $(`pane-${x}`).hidden = x !== k; });
  }
  $('tab-chg').onclick = () => tab('chg');
  $('tab-task').onclick = () => tab('task');

  function render() { draw(); grid(); bar(); legend(); chgPane(); taskPane(); controls(); }

  // ---------- post-hoc analysis (leave-one-out curves computed offline with the same predictor)
  const L = D.loo;
  const firstM = (arr, e) => { for (let m = 1; m <= arr.length; m++) if (arr[m - 1] <= e) return m; return null; };
  function errChart() {
    const s = $('a-err'), r = s.getBoundingClientRect();
    const w = Math.max(260, r.width), h = Math.max(200, r.height), mg = { l: 40, r: w < 480 ? 12 : 150, t: 12, b: 34 };
    const YM = 0.16, pw = w - mg.l - mg.r, ph = h - mg.t - mg.b;
    const X = (m) => mg.l + Math.log(m) / Math.log(NT) * pw, Yv = (v) => mg.t + (1 - Math.min(v, YM) / YM) * ph;
    const out = [`<defs><clipPath id="a-clip"><rect x="${mg.l}" y="${mg.t - 2}" width="${pw + 2}" height="${ph + 4}"/></clipPath></defs>`];
    for (let k = 0; k <= 8; k++) {
      const v = k * 0.02;
      out.push(line(mg.l, Yv(v), mg.l + pw, Yv(v), 'stroke="var(--grid)"'));
      if (k % 2 === 0) out.push(text(mg.l - 6, Yv(v) + 4, `${Math.round(v * 100)}`, 'text-anchor="end"'));
    }
    [1, 2, 5, 10, 20, 50, 100].forEach((m) => { out.push(line(X(m), mg.t, X(m), mg.t + ph, 'stroke="var(--grid)"')); out.push(text(X(m), mg.t + ph + 14, m, 'text-anchor="middle"')); });
    out.push(text(mg.l + pw, h - 4, 'tasks run →', 'text-anchor="end"'));
    out.push(text(mg.l + 4, mg.t + 10, 'average error, pts ↑'));
    const curve = (arr) => arr.map((v, k) => [X(k + 1), Yv(v)]);
    out.push(`<g clip-path="url(#a-clip)">`);
    out.push(line(mg.l, Yv(D.constMae), mg.l + pw, Yv(D.constMae), 'stroke="var(--before)" stroke-width="1.3" stroke-dasharray="2 3"'));
    out.push(poly(curve(L.naiveRand), 'stroke="var(--naive)" stroke-width="2"'));
    out.push(poly(curve(L.rand), 'stroke="var(--pred)" stroke-width="1.6" stroke-dasharray="5 3"'));
    out.push(poly(curve(L.adapt), 'stroke="var(--pred)" stroke-width="2.6"'));
    out.push(poly(D.pub.m.map((m, k) => [X(m), Yv(D.pub.mae[k])]), 'stroke="var(--ink-title)" stroke-width="1.2" stroke-dasharray="1 3" opacity="0.8"'));
    D.pub.m.forEach((m, k) => out.push(`<circle cx="${f1(X(m))}" cy="${f1(Yv(D.pub.mae[k]))}" r="2.8" fill="var(--surface)" stroke="var(--ink-title)" stroke-width="1.3"/>`));
    out.push('</g>');
    if (mg.r > 40) {
      const lab = [
        { v: L.adapt[NT - 1], s: 'panel, informative order', c: 'var(--pred)' },
        { v: L.rand[NT - 1], s: 'panel, random order', c: 'var(--pred)' },
        { v: L.naiveRand[NT - 1], s: 'plain average, random', c: 'var(--naive)' },
        { v: D.constMae, s: 'no tasks: panel mean', c: 'var(--ink-mute)' },
      ].sort((p, q) => q.v - p.v);
      lab.forEach((p) => { p.yy = Yv(p.v) + 4; });
      for (let k = 1; k < lab.length; k++) if (lab[k].yy - lab[k - 1].yy < 13) lab[k].yy = lab[k - 1].yy + 13;
      const over = lab[lab.length - 1].yy - (mg.t + ph + 4);
      if (over > 0) lab.forEach((p) => { p.yy -= over; });
      lab.forEach((p) => out.push(text(mg.l + pw + 8, p.yy, p.s, `style="fill:${p.c}"`)));
      out.push(text(X(20) + 6, Yv(D.pub.mae[4]) - 8, 'Quench, with traces', 'style="fill:var(--ink-title)"'));
    }
    s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.innerHTML = out.join('');
  }
  function analysis() {
    const e = (arr, m) => (100 * arr[m - 1]).toFixed(1);
    const c20 = L.cov.slice(0, 20), cmin = Math.min(...c20), cmax = Math.max(...c20);
    $('a-ecap').innerHTML = `Mean absolute error of the predicted full-benchmark score, in percentage points, when each of the ${NS} agents is held out and predicted from the other ${NS - 1}. Random order averages 10 shuffles per agent. Dotted: the published Quench predictor, which also reads the agents' trajectories (leave-one-model-out, adaptive tasks). The plain average starts at ${e(L.naiveRand, 1)} pts after 1 task.`;
    const S = (k) => { const p = D.pairs[k], f = { g: 0, l: 0 }; for (let i = 0; i < NT; i++) { if (Bm[p.b][i] > Bm[p.a][i]) f.g++; else if (Bm[p.b][i] < Bm[p.a][i]) f.l++; } return { p, f, d: Y[p.b] - Y[p.a] }; };
    const s2 = S(2), s3 = S(3);
    $('a-sum').innerHTML = [
      `<b>A few tasks are enough for a usable estimate.</b> Running the most informative tasks first, the prediction is off by ${e(L.adapt, 1)} pts on average after 1 task, ${e(L.adapt, 5)} after 5, ${e(L.adapt, 10)} after 10 and ${e(L.adapt, 20)} after 20. A plain average of 20 random tasks is off by ${e(L.naiveRand, 20)}.`,
      `<b>Task order matters early.</b> In random order the same predictor is off by ${e(L.rand, 1)}, ${e(L.rand, 5)}, ${e(L.rand, 10)} and ${e(L.rand, 20)} pts after 1, 5, 10 and 20 tasks.`,
      `<b>The interval is honest.</b> The 90% interval contained the true score for ${Math.round(100 * cmin)}–${Math.round(100 * cmax)}% of held-out agents after 1 to 20 tasks.`,
      `<b>A score hides what changed.</b> ${esc(D.sys[s2.p.a][0])}: ${esc(D.sys[s2.p.a][1])} → ${esc(D.sys[s2.p.b][1])} moves the score ${pts(s2.d)}, yet ${s2.f.g + s2.f.l} of the ${NT} panel tasks flip (${s2.f.g} now solved, ${s2.f.l} now fail). ${esc(D.sys[s3.p.a][1])} → ${esc(D.sys[s3.p.b][1])} in the ${esc(D.sys[s3.p.a][0])} harness: ${pts(s3.d)}, with ${s3.f.g} gained and ${s3.f.l} lost.`,
    ].map((x) => `<li>${x}</li>`).join('');

    const targets = [0.10, 0.07, 0.05, 0.035];
    const rowsOf = [['Panel, informative order', L.adapt, true], ['Panel, random order', L.rand, false], ['Plain average, random tasks', L.naiveRand, false]];
    let h = '';
    targets.forEach((tg) => {
      h += `<div class="hd">Average error within ${(100 * tg).toFixed(tg * 100 % 1 ? 1 : 0)} pts</div>`;
      rowsOf.forEach(([lb, arr, me]) => {
        const m = firstM(arr, tg);
        h += `<div class="r${me ? ' me' : ''}"><span>${lb}</span><span class="trk"><i style="width:${m ? (100 * m / NT).toFixed(1) : 100}%"></i></span><span class="v">${m ? `${m} · ${costPc(m)}` : `>${NT}`}</span></div>`;
      });
    });
    $('a-cost').innerHTML = h;
    const mA = firstM(L.adapt, 0.05), mN = firstM(L.naiveRand, 0.05);
    $('a-ccap').innerHTML = `Fewest tasks at which the leave-one-out error drops to each level, and that many runs as a share of the full 500-task benchmark. ${mA && mN ? `To be within 5 pts on average, the panel needs ${mA} informative tasks (${costPc(mA)} of a full run); a plain average needs ${mN} random tasks (${costPc(mN)}).` : ''} A plain average over the 100 panel tasks is itself ${e(L.naiveRand, NT)} pts from the 500-task score.`;

    $('a-how').innerHTML = [
      `<b>Reference panel.</b> A one-parameter item-response (Rasch) model is fitted to the ${NS - 2} other agents' results on the ${NT} panel tasks: a difficulty per task and a skill per agent.`,
      `<b>Update.</b> After each task, the new agent's outcomes so far give a posterior over its skill, starting from the spread of the reference agents' skills.`,
      `<b>Predict.</b> Skill maps to a full-benchmark score through a line fitted on the reference agents. The 90% interval combines the posterior with that line's error.`,
      `<b>Choose the next task</b> as the one whose outcome is expected to shrink the interval most. All of this runs in your browser.`,
      `<b>Validation.</b> Each of the ${NS} agents was held out in turn and predicted from the rest. In a check with random and fixed task orders, also holding out every agent built on the same base model changed the error by less than 1 pt. The demo holds out both the before and the after agent.`,
    ].map((x) => `<li>${x}</li>`).join('');
  }

  // ---------- sizing: the toolbar and the console fill one screen
  function fit() {
    const b = document.querySelector('.bar').getBoundingClientRect().height;
    document.documentElement.style.setProperty('--bar', `${Math.round(b)}px`);
  }
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { fit(); draw(); errChart(); }); };
  if (window.ResizeObserver) { new ResizeObserver(redraw).observe(svg); new ResizeObserver(redraw).observe($('a-err')); }
  window.addEventListener('resize', redraw);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);

  rebuild(true); syncPick(); buildGrid();
  fit(); analysis(); render(); errChart();
})();
