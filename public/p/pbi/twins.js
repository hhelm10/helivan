/* Monitor for a swarm of FOMC digital twins (data: window.TWINS from twins_data.js).
   Top: the external forces (CPI, core PCE, unemployment; the Fed's hikes and cuts on a lane below).
   Bottom: each twin's stance (thin lines), the committee mean (thick) and its ±1σ band, on the same time axis;
   on the right, this meeting's twins as a column on the same stance scale. Alerts are precomputed in the data file. */
(() => {
  'use strict';
  const T = window.TWINS, MT = T.meetings, N = MT.length, NM = T.names;
  const $ = (id) => document.getElementById(id);
  const svg = $('plot'), tip = $('tip');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = (i) => NM[i].split(' ').slice(-1)[0];
  const ms = MT.map((m) => Date.parse(m.d + 'T00:00:00Z'));
  const fmtD = (k, o) => new Date(ms[k]).toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }, o || {}));
  const sgn = (v, k) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(k == null ? 2 : k);
  const lean = (v) => (v >= 0 ? 'hawkish' : 'dovish');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const f1 = (v) => v.toFixed(1);
  const FN = { cpi: 'CPI', pce: 'core PCE', un: 'unemployment' };
  const FK = ['cpi', 'pce', 'un'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- scales
  let lo = Infinity, hi = -Infinity, flo = Infinity, fhi = -Infinity;
  MT.forEach((m) => {
    m.s.forEach((v) => { if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
    FK.forEach((k) => { flo = Math.min(flo, m[k]); fhi = Math.max(fhi, m[k]); });
  });
  const Y0 = Math.floor((lo - 0.05) * 10) / 10, Y1 = Math.ceil((hi + 0.05) * 10) / 10;
  const F0 = Math.floor(flo / 2) * 2, F1 = Math.ceil(fhi);

  // ---------- state
  let t = 0, playing = false, timer = null, speed = 1, sel = null, hover = null, qi = 0, qLocked = false, G = {}, drag = null;

  // ---------- geometry
  function geom() {
    const r = svg.getBoundingClientRect();
    const w = Math.max(300, r.width), h = Math.max(340, r.height);
    const narrow = w < 640;
    const bw = narrow ? 92 : 172, l = narrow ? 36 : 44, pw = w - l - bw - 18;
    const avail = h - 100, fh = Math.round(avail * 0.3), fy = 26;
    const ly = fy + fh + 14, sy = fy + fh + 52, sh = h - sy - 22;
    const span = ms[N - 1] - ms[0];
    G = { w, h, narrow, bw, l, pw, fy, fh, ly, sy, sh, bx: l + pw + 18,
      x: (k) => l + (ms[k] - ms[0]) / span * pw,
      xd: (d) => l + (d - ms[0]) / span * pw,
      fv: (v) => fy + (F1 - v) / (F1 - F0) * fh,
      sv: (v) => sy + (Y1 - v) / (Y1 - Y0) * sh };
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  const nearestT = (px) => { let b = 0, bd = Infinity; for (let k = 0; k < N; k++) { const d = Math.abs(G.x(k) - px); if (d < bd) { bd = d; b = k; } } return b; };
  const line = (x1, y1, x2, y2, a) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" ${a}/>`;
  const poly = (pts, a) => (pts.length > 1 ? `<polyline points="${pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${a}/>` : '');
  const text = (x, y, s, a) => `<text x="${f1(x)}" y="${f1(y)}" ${a || ''}>${s}</text>`;

  // the colour of a twin's dot: its distance from the committee mean, dove blue to hawk red through grey (±2σ = full colour)
  function devColor(v, m) {
    const d = m.sd > 0 ? Math.max(-1, Math.min(1, (v - m.mu) / (2 * m.sd))) : 0;
    return `color-mix(in srgb, var(${d >= 0 ? '--hawk' : '--dove'}) ${Math.round(Math.abs(d) * 100)}%, var(--mid))`;
  }

  // this meeting's twins in a column: stacked sideways where they would overlap
  function column(m) {
    const R = G.narrow ? 4 : 5, pts = [];
    m.s.forEach((v, i) => { if (v !== null) pts.push({ i, v, y: G.sv(v) }); });
    pts.sort((a, b) => a.v - b.v);
    const placed = [];
    for (const p of pts) {
      for (let k = 0; ; k++) {
        const x = G.bx + 10 + k * (R + 1);
        if (k > 40 || !placed.some((q) => Math.hypot(q.x - x, q.y - p.y) < 2 * R + 1)) { p.x = x; break; }
      }
      placed.push(p);
    }
    return { pts, R };
  }

  // ---------- drawing
  function draw() {
    geom();
    const { w, l, pw, fy, fh, ly, sy, sh, bx, bw, x, fv, sv } = G;
    const m = MT[t], out = [];
    const grid = 'stroke="var(--grid)" stroke-width="1"';
    const focus = hover !== null ? hover : sel;

    // year grid across both panels
    for (let Y = 2022; Y <= 2027; Y++) {
      const xx = G.xd(Date.UTC(Y, 0, 1));
      if (xx > l + 2 && xx < l + pw - 2) out.push(line(xx, fy, xx, sy + sh, grid));
      const lx = Math.max(l, xx) + 3;
      if (lx < l + pw - 24) out.push(text(lx, sy + sh + 15, Y));
    }

    // forces panel
    out.push(text(l, 15, 'External forces', 'class="ttl"'));
    out.push(text(l + (G.narrow ? 112 : 124), 15, G.narrow ? '% (yoy)' : 'inflation % year over year · unemployment %'));
    for (let v = F0; v <= F1; v += 2) {
      out.push(line(l, fv(v), l + pw, fv(v), grid));
      out.push(text(l - 6, fv(v) + 4, `${v}%`, 'text-anchor="end"'));
    }
    for (const k of FK) {
      const pts = MT.map((q, j) => [x(j), fv(q[k])]);
      out.push(poly(pts.slice(t), `stroke="var(--${k})" stroke-width="1.5" opacity="0.28"`));
      out.push(poly(pts.slice(0, t + 1), `stroke="var(--${k})" stroke-width="2"`));
      out.push(`<circle cx="${f1(x(t))}" cy="${f1(fv(m[k]))}" r="4" fill="var(--${k})" stroke="var(--surface)" stroke-width="1.5"/>`);
    }
    // decision lane
    out.push(text(l - 6, ly + 4, 'Fed', 'text-anchor="end"'));
    out.push(line(l, ly, l + pw, ly, 'stroke="var(--grid)" stroke-width="1" stroke-dasharray="2 3"'));
    MT.forEach((q, j) => {
      if (!q.bps) return;
      const z = 3.2 + Math.min(3, Math.abs(q.bps) / 25), cx = x(j), up = q.bps > 0;
      const d = up ? `M${f1(cx)} ${f1(ly - z)} L${f1(cx + z)} ${f1(ly + z * 0.8)} L${f1(cx - z)} ${f1(ly + z * 0.8)} Z`
        : `M${f1(cx)} ${f1(ly + z)} L${f1(cx + z)} ${f1(ly - z * 0.8)} L${f1(cx - z)} ${f1(ly - z * 0.8)} Z`;
      out.push(`<path d="${d}" fill="var(${up ? '--hawk' : '--dove'})" opacity="${j <= t ? 1 : 0.28}"/>`);
    });

    // swarm panel
    out.push(text(l, sy - 10, `Swarm stance · ${m.n} twins`, 'class="ttl"'));
    for (let k = Math.round(Y0 * 10); k <= Math.round(Y1 * 10); k++) {
      const v = k / 10;
      out.push(line(l, sv(v), l + pw, sv(v), k === 0 ? 'stroke="var(--edge)" stroke-width="1.2"' : grid));
      if (k % 2 === 0) out.push(text(l - 6, sv(v) + 4, k === 0 ? '0' : sgn(v, 1), 'text-anchor="end"'));
    }
    out.push(text(l + 4, sy + 12, 'hawk ↑'));
    out.push(text(l + 4, sy + sh - 6, 'dove ↓'));
    // ±1σ band of the committee
    const up = [], dn = [];
    for (let j = 0; j <= t; j++) { up.push([x(j), sv(MT[j].mu + MT[j].sd)]); dn.push([x(j), sv(MT[j].mu - MT[j].sd)]); }
    if (t > 0) out.push(`<polygon points="${up.concat(dn.reverse()).map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="var(--ink-mute)" opacity="0.12"/>`);
    // twins' lines, up to this meeting (runs of consecutive meetings each twin attended)
    const runs = (i) => {
      const rs = []; let cur = [];
      for (let j = 0; j <= t; j++) {
        const v = MT[j].s[i];
        if (v === null) { if (cur.length) rs.push(cur); cur = []; } else cur.push([x(j), sv(v)]);
      }
      if (cur.length) rs.push(cur);
      return rs;
    };
    const emph = focus !== null;
    for (let i = 0; i < NM.length; i++) {
      if (i === focus) continue;
      runs(i).forEach((pts) => out.push(poly(pts, `stroke="var(--trail)" stroke-width="1.2" opacity="${emph ? 0.35 : 0.75}"`)));
    }
    // this meeting's big movers: their last step in dove/hawk colour
    m.al.filter((a) => a.k === 'move').forEach((a) => {
      out.push(line(x(t - 1), sv(a.from), x(t), sv(a.to), `stroke="var(${a.v >= 0 ? '--hawk' : '--dove'})" stroke-width="2.4" stroke-linecap="round"`));
    });
    // committee mean
    const mu = MT.map((q, j) => [x(j), sv(q.mu)]);
    out.push(poly(mu.slice(t), 'stroke="var(--ink-title)" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.3"'));
    out.push(poly(mu.slice(0, t + 1), 'stroke="var(--surface)" stroke-width="6" opacity="0.8"'));
    out.push(poly(mu.slice(0, t + 1), 'stroke="var(--ink-title)" stroke-width="3"'));
    if (focus !== null) runs(focus).forEach((pts) => {
      out.push(poly(pts, 'stroke="var(--focus)" stroke-width="2.4"'));
      pts.forEach((p) => out.push(`<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="2.4" fill="var(--focus)"/>`));
    });
    // cursor
    out.push(line(x(t), fy - 4, x(t), sy + sh, 'stroke="var(--ink-mute)" stroke-width="1" stroke-dasharray="3 3"'));

    // this meeting's column
    out.push(text(bx, sy - 10, G.narrow ? 'Now' : 'This meeting', 'class="ttl"'));
    out.push(`<rect x="${f1(bx)}" y="${f1(sy)}" width="${f1(bw - 4)}" height="${f1(sh)}" rx="4" fill="var(--wash)"/>`);
    const xr = bx + bw - 8;
    [-2, 2].forEach((s) => {
      const yy = sv(m.mu + s * m.sd);
      if (yy > sy && yy < sy + sh) {
        out.push(line(bx + 4, yy, xr, yy, 'stroke="var(--ink-mute)" stroke-width="1" stroke-dasharray="3 3"'));
        out.push(text(xr, yy + (s > 0 ? -4 : 12), `${s > 0 ? '+' : '−'}2σ`, 'text-anchor="end"'));
      }
    });
    out.push(line(bx + 4, sv(m.mu), xr, sv(m.mu), 'stroke="var(--ink-title)" stroke-width="2"'));
    out.push(text(xr, sv(m.mu) - 4, 'mean', 'text-anchor="end" class="nm"'));
    const C = column(m);
    G.col = C;
    const outl = new Set(m.out), movers = new Set(m.al.filter((a) => a.k === 'move').map((a) => a.i));
    for (const p of C.pts) {
      const on = p.i === focus;
      if (outl.has(p.i)) out.push(`<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${C.R + 3.5}" fill="none" stroke="var(--ink-title)" stroke-width="1" stroke-dasharray="2 2"/>`);
      out.push(`<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${on ? C.R + 1.5 : C.R}" style="fill:${devColor(p.v, m)}" stroke="${on ? 'var(--focus)' : 'var(--surface)'}" stroke-width="${on ? 2.5 : 1.5}"/>`);
    }
    // names for the twin in focus, outliers and movers; pushed apart so they don't collide
    const lab = C.pts.filter((p) => p.i === focus || p.i === sel || outl.has(p.i) || movers.has(p.i)).map((p) => {
      const right = Math.max(...C.pts.filter((q) => Math.abs(q.y - p.y) < 11).map((q) => q.x));
      return { i: p.i, y: p.y + 4, x: right + C.R + 4 };
    }).sort((a, b) => a.y - b.y);
    for (let k = 1; k < lab.length; k++) if (lab[k].y - lab[k - 1].y < 12) lab[k].y = lab[k - 1].y + 12;
    lab.forEach((a) => { if (a.x < bx + bw - 10) out.push(text(a.x, a.y, esc(short(a.i)), `class="nm"${a.i === focus ? ' style="fill:var(--focus)"' : ''}`)); });

    svg.innerHTML = out.join('');
  }

  // ---------- hover, scrub and select
  function local(ev) {
    const r = svg.getBoundingClientRect();
    return [(ev.clientX - r.left) * G.w / r.width, (ev.clientY - r.top) * G.h / r.height];
  }
  function region(mx, my) {
    if (mx >= G.bx - 4) return my >= G.sy - 4 ? 'col' : 'none';
    if (my < G.sy - 24) return 'force';
    if (my <= G.sy + G.sh) return 'swarm';
    return 'force';                                               // the year axis below scrubs too
  }
  function pick(mx, my) {                                          // the twin under the pointer, if any
    const rg = region(mx, my);
    if (rg === 'col') {
      let b = null, bd = G.col.R + 4;
      for (const p of G.col.pts) { const d = Math.hypot(p.x - mx, p.y - my); if (d < bd) { bd = d; b = p; } }
      return b ? { i: b.i, k: t } : null;
    }
    if (rg !== 'swarm' || mx > G.x(t) + 6) return null;
    let k = 0; while (k < t && G.x(k + 1) < mx) k++;              // segment k -> k+1 under the pointer
    const k2 = Math.min(t, k + 1), x1 = G.x(k), x2 = G.x(k2), f = x2 > x1 ? Math.max(0, Math.min(1, (mx - x1) / (x2 - x1))) : 0;
    let b = null, bd = 7;
    for (let i = 0; i < NM.length; i++) {
      const a = MT[k].s[i], c = MT[k2].s[i];
      let y;
      if (a !== null && c !== null) y = G.sv(a + (c - a) * f);
      else if (a !== null && f < 0.5) y = G.sv(a);
      else if (c !== null && f >= 0.5) y = G.sv(c);
      else continue;
      const d = Math.abs(y - my);
      if (d < bd) { bd = d; b = i; }
    }
    return b === null ? null : { i: b, k: f < 0.5 ? k : k2 };
  }
  function showTip(ev, html) {
    const box = svg.parentElement.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    let lx = ev.clientX - box.left + 14;
    if (lx + 280 > box.width) lx = ev.clientX - box.left - 290;
    let ly = ev.clientY - box.top + 14;
    if (ly + 110 > box.height) ly = ev.clientY - box.top - 110;
    tip.style.left = `${Math.max(0, lx)}px`; tip.style.top = `${Math.max(0, ly)}px`;
  }
  function twinTip(i, k) {
    const q = MT[k], v = q.s[i], z = q.sd > 0 ? (v - q.mu) / q.sd : 0;
    return `<b>${esc(NM[i])}</b><br>${esc(titleOf(i, k))}<br>${fmtD(k)} · stance ${sgn(v)}<br>${Math.abs(z).toFixed(1)}σ ${z >= 0 ? 'above' : 'below'} the committee mean`;
  }
  function decText(q) {
    return q.bps > 0 ? `hiked ${q.bps} bp to ${q.target.toFixed(2)}%` : q.bps < 0 ? `cut ${-q.bps} bp to ${q.target.toFixed(2)}%` : `held at ${q.target.toFixed(2)}%`;
  }
  svg.addEventListener('pointermove', (ev) => {
    const [mx, my] = local(ev);
    if (drag) {
      if (drag.rg !== 'col' && (drag.moved || Math.abs(ev.clientX - drag.x0) > 4)) { drag.moved = true; tip.hidden = true; seek(nearestT(Math.max(G.l, Math.min(G.l + G.pw, mx)))); }
      return;
    }
    const p = pick(mx, my), id = p ? p.i : null;
    if (id !== hover) { hover = id; draw(); }
    if (p) { svg.style.cursor = 'pointer'; showTip(ev, twinTip(p.i, p.k)); return; }
    const rg = region(mx, my);
    svg.style.cursor = rg === 'force' || rg === 'swarm' ? 'ew-resize' : '';
    if (rg === 'force' && mx >= G.l - 4 && mx <= G.l + G.pw + 4) {
      const k = nearestT(mx), q = MT[k];
      showTip(ev, `<b>${fmtD(k)}</b><br>CPI ${q.cpi.toFixed(2)}% · core PCE ${q.pce.toFixed(2)}%<br>unemployment ${q.un.toFixed(1)}%<br>Fed ${decText(q)}`);
    } else tip.hidden = true;
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; if (hover !== null) { hover = null; draw(); } });
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const [mx, my] = local(ev);
    drag = { x0: ev.clientX, rg: region(mx, my), moved: false };
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  });
  const endDrag = (ev) => {
    if (!drag) return;
    const d = drag; drag = null;
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (d.moved || ev.type === 'pointercancel') return;
    const [mx, my] = local(ev), p = pick(mx, my);
    if (p) { select(p.i); return; }
    if (d.rg === 'force' || d.rg === 'swarm') seek(nearestT(Math.max(G.l, Math.min(G.l + G.pw, mx))));
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', (ev) => {
    const k = ev.key;
    if (k === 'ArrowRight') seek(t + 1); else if (k === 'ArrowLeft') seek(t - 1);
    else if (k === 'Home') seek(0); else if (k === 'End') seek(N - 1);
    else if (k === ' ') { if (playing) stop(); else play(); }
    else return;
    ev.preventDefault();
  });

  // ---------- playback
  function seek(k) { stop(); k = Math.max(0, Math.min(N - 1, k)); if (k !== t) { t = k; render(); } }
  function advance() { if (t >= N - 1) { stop(); return; } t++; render(); if (t >= N - 1) stop(); }
  function play() {
    if (t >= N - 1) { t = 0; render(); }
    playing = true; clearInterval(timer); timer = setInterval(advance, 1200 / speed); controls();
  }
  function stop() { playing = false; clearInterval(timer); timer = null; controls(); }
  function controls() {
    $('play').innerHTML = playing ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>Pause'
      : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8v14.4L19 12z"/></svg>${t >= N - 1 ? 'Replay' : t > 0 ? 'Resume' : 'Play'}`;
    $('prev').disabled = t <= 0; $('next').disabled = t >= N - 1; $('reset').disabled = t <= 0 && !playing;
  }
  $('play').onclick = () => {
    if (playing) { stop(); return; }
    if (t === 0 && !document.documentElement.classList.contains('embed')) document.querySelector('.bar').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    play();
  };
  $('reset').onclick = () => seek(0);
  $('prev').onclick = () => seek(t - 1);
  $('next').onclick = () => seek(t + 1);
  [1, 2, 4].forEach((v) => ($(`sp${v}`).onclick = () => {
    speed = v; [1, 2, 4].forEach((u) => $(`sp${u}`).setAttribute('aria-pressed', String(u === v)));
    if (playing) { clearInterval(timer); timer = setInterval(advance, 1200 / speed); }
  }));

  // ---------- bar and legend
  function bar() {
    const m = MT[t];
    $('c-lab').textContent = `Meeting ${t + 1} of ${N}`;
    $('c-date').textContent = fmtD(t);
    $('s-n').textContent = m.n;
    $('s-mu').textContent = sgn(m.mu);
    $('s-sd').textContent = m.sd.toFixed(3);
    $('s-fed').textContent = m.bps > 0 ? `hike +${m.bps}` : m.bps < 0 ? `cut ${m.bps}` : 'hold';
  }
  function legend() {
    const m = MT[t], ln = (k) => `<svg class="sw" viewBox="0 0 18 10"><line x1="1" y1="5" x2="17" y2="5" stroke="var(--${k})" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    $('legend').innerHTML =
      `<span>${ln('cpi')}CPI <b>${m.cpi.toFixed(2)}%</b></span>` +
      `<span>${ln('pce')}core PCE <b>${m.pce.toFixed(2)}%</b></span>` +
      `<span>${ln('un')}unemployment <b>${m.un.toFixed(1)}%</b></span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><path d="M5 1 L9 8 L1 8 Z" fill="var(--hawk)"/><path d="M13 9 L17 2 L9 2 Z" fill="var(--dove)"/></svg>hike / cut</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><line x1="1" y1="5" x2="17" y2="5" stroke="var(--trail)" stroke-width="1.4"/></svg>twin</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><rect x="0" y="1" width="18" height="8" fill="var(--ink-mute)" opacity="0.18"/><line x1="1" y1="5" x2="17" y2="5" stroke="var(--ink-title)" stroke-width="3"/></svg>committee mean ±1σ</span>` +
      `<span><svg class="sw" viewBox="0 0 18 10"><circle cx="5" cy="5" r="4" fill="var(--dove)"/><circle cx="13" cy="5" r="4" fill="var(--hawk)"/></svg>dovish / hawkish vs mean</span>`;
  }

  // ---------- alerts
  const KIND = {
    fed: (a) => ['Fed', a.bps > 0 ? 'var(--hawk)' : 'var(--dove)'],
    shift: (a) => [a.big ? 'Swarm shift' : 'Force', a.big ? 'var(--focus)' : 'var(--ink-mute)'],
    move: () => ['Mover', 'var(--amber)'],
    outlier: () => ['Outlier', 'var(--pce)'],
    spread: () => ['Spread', 'var(--teal)'],
    roster: () => ['Roster', 'var(--mid)'],
  };
  const chip = (a) => { const [lb, c] = KIND[a.k](a); return `<span class="chip" style="--k:${c}">${lb}</span>`; };
  function forceText(f) {
    if (f.k === 'rate') return `the Fed ${f.bps > 0 ? 'hiked' : 'cut'} ${Math.abs(f.bps)} bp at the last meeting`;
    const dp = f.k === 'un' ? 1 : 2;
    return `${FN[f.k]} ${sgn(f.d)} pt (${f.from.toFixed(dp)} → ${f.to.toFixed(dp)})`;
  }
  const names = (ids) => ids.map((i) => esc(short(i))).join(', ');
  function alertText(a) {
    switch (a.k) {
      case 'fed': return `Fed ${a.bps > 0 ? 'hikes' : 'cuts'} ${Math.abs(a.bps)} bp to ${a.to.toFixed(2)}%<small>decided after the twins answered</small>`;
      case 'shift': {
        const mv = Math.abs(a.v) < 0.0005 ? 'swarm held still' : `swarm moved ${Math.abs(a.v).toFixed(3)} ${lean(a.v)}`;
        const fs = a.f.map(forceText);
        return (fs.length ? `${cap(fs.join('; '))} → ${mv}` : `${cap(mv)}; no large move in CPI, core PCE or unemployment`) +
          `<small>mean change of the ${a.n} twins present at both meetings</small>`;
      }
      case 'move': return `${esc(short(a.i))} moved ${Math.abs(a.v).toFixed(2)} ${lean(a.v)}<small>stance ${sgn(a.from)} → ${sgn(a.to)}</small>`;
      case 'outlier': return `${esc(short(a.i))} is ${Math.abs(a.z).toFixed(1)}σ from the committee, on the ${a.z >= 0 ? 'hawk' : 'dove'} side`;
      case 'spread': return `Consensus ${a.to > a.from ? 'widening' : 'narrowing'}: spread ${a.from.toFixed(3)} → ${a.to.toFixed(3)}<small>standard deviation of the twins' stances</small>`;
      case 'roster': return `${a.join.length ? `Joined the swarm: ${names(a.join)}` : ''}${a.join.length && a.leave.length ? '. ' : ''}${a.leave.length ? `Left: ${names(a.leave)}` : ''}<small>the committee mean also moves with who is in it</small>`;
      default: return '';
    }
  }
  function alertsPane() {
    const p = $('pane-alerts'), m = MT[t];
    let h = `<div class="meet"><div class="mh"><b>${fmtD(t)}</b><span>Fed ${decText(m)}</span></div><p>${esc(m.brief)}</p></div>`;
    let any = false;
    h += '<ul class="alist">';
    for (let k = t; k >= 0; k--) {
      const al = MT[k].al;
      if (!al.length) continue;
      any = true;
      h += `<li class="grp${k === t ? ' cur' : ''}" data-t="${k}">${fmtD(k)}${k === t ? ' · this meeting' : ''}</li>`;
      al.forEach((a) => { h += `<li class="al${k === t ? ' cur' : ''}" data-t="${k}"${a.i != null ? ` data-i="${a.i}"` : ''}>${chip(a)}<span class="what">${alertText(a)}</span></li>`; });
    }
    h += '</ul>';
    if (!any) h += '<p class="empty">No alerts yet. Press play: the monitor compares each meeting with the one before.</p>';
    p.innerHTML = h;
    const n = m.al.length;
    $('tab-alerts').textContent = n ? `Alerts (${n} now)` : 'Alerts';
  }
  $('pane-alerts').addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-t]');
    if (!li) return;
    const k = +li.dataset.t;
    stop();
    if (li.dataset.i !== undefined) { t = k; select(+li.dataset.i); return; }
    seek(k);
  });
  $('pane-alerts').addEventListener('mouseover', (ev) => {
    const li = ev.target.closest('li[data-i]'), id = li && +li.dataset.t === t ? +li.dataset.i : null;
    if (id !== hover) { hover = id; draw(); }
  });
  $('pane-alerts').addEventListener('mouseleave', () => { if (hover !== null) { hover = null; draw(); } });

  // ---------- the selected twin
  function titleOf(i, k) {
    if (MT[k].tt[i] != null) return T.titles[MT[k].tt[i]];
    for (let j = N - 1; j >= 0; j--) if (MT[j].tt[i] != null) return T.titles[MT[j].tt[i]];
    return '';
  }
  const words = (s) => new Set((s.toLowerCase().match(/[a-z0-9%]+(?:\.[0-9]+)?/g) || []));
  function changeScore(a, b) {
    const A = words(a), B = words(b);
    let n = 0; A.forEach((x) => { if (B.has(x)) n++; });
    return 1 - n / ((A.size + B.size - n) || 1);
  }
  function mostChanged(i, k) {
    if (k < 1 || !MT[k].a[i] || !MT[k - 1].a[i]) return -1;
    const a = MT[k].a[i], b = MT[k - 1].a[i];
    let best = -1, bs = -1;
    for (let j = 0; j < a.length; j++) { const s = changeScore(a[j], b[j]); if (s > bs) { bs = s; best = j; } }
    return best;
  }
  function marked(now, prev) {                                     // words in this answer that the previous one didn't use
    const P = words(prev);
    return now.split(/(\s+)/).map((tok) => {
      if (/^\s+$/.test(tok)) return tok;
      const core = (tok.toLowerCase().match(/[a-z0-9%]+(?:\.[0-9]+)?/g) || []);
      return core.length && core.some((c) => !P.has(c)) ? `<mark>${esc(tok)}</mark>` : esc(tok);
    }).join('');
  }
  function select(i) {
    if (i !== sel) qLocked = false;
    sel = i; tab('twin'); render();
  }
  function twinPane() {
    const p = $('pane-twin');
    if (sel === null) { p.innerHTML = '<p class="empty">Click a twin\'s line or dot, or an alert that names one, to read its answers at this meeting next to the previous one.</p>'; return; }
    const m = MT[t], v = m.s[sel], q = t > 0 ? MT[t - 1] : null, pv = q ? q.s[sel] : null;
    const mc = mostChanged(sel, t);
    if (!qLocked && mc >= 0) qi = mc;
    const z = v !== null && m.sd > 0 ? (v - m.mu) / m.sd : null;
    const rows = [`<dt>Stance</dt><dd>${v === null ? 'not in the swarm' : sgn(v)}<small>${fmtD(t)}</small></dd>`];
    if (v !== null && pv !== null) rows.push(`<dt>Change</dt><dd>${Math.abs(v - pv) < 0.005 ? 'little change' : `${Math.abs(v - pv).toFixed(2)} ${lean(v - pv)}`}<small>since ${fmtD(t - 1)}</small></dd>`);
    if (z !== null) rows.push(`<dt>vs committee</dt><dd>${Math.abs(z).toFixed(1)}σ ${z >= 0 ? 'hawkish' : 'dovish'}<small>mean ${sgn(m.mu)}</small></dd>`);
    const opts = T.qshort.map((s, j) => `<option value="${j}"${j === qi ? ' selected' : ''}>${esc(s)}${j === mc ? ' · most changed' : ''}</option>`).join('');
    const now = v !== null ? m.a[sel][qi] : null, before = pv !== null ? q.a[sel][qi] : null;
    const block = (cls, lab, body) => `<div class="ans ${cls}" style="--k:${cls === 'now' ? 'var(--focus)' : 'var(--edge)'}"><span class="lab">${lab}</span><p>${body}</p></div>`;
    p.innerHTML = `<div class="th"><h3>${esc(NM[sel])}</h3><button type="button" id="unsel">Clear</button></div>
      <p class="note">${esc(titleOf(sel, t))}</p>
      <dl class="kv">${rows.join('')}</dl>
      <div class="qpick"><label class="label" for="qsel">Question</label><select id="qsel">${opts}</select>
        <p class="qfull">${esc(T.q[qi])}<small>question ${T.qnum[qi]} of ${T.nq}${qi === mc && !qLocked ? ' · picked because its wording changed most since the last meeting' : ''}</small></p></div>` +
      block('prev', q ? `Previous meeting · ${fmtD(t - 1)}${pv !== null ? ` · stance ${sgn(pv)}` : ''}` : 'Previous meeting',
        before !== null ? esc(before) : `<span class="empty">${q ? 'Not in the swarm at the previous meeting.' : 'This is the first meeting shown.'}</span>`) +
      block('now', `This meeting · ${fmtD(t)}${v !== null ? ` · stance ${sgn(v)}` : ''}`,
        now !== null ? (before !== null ? marked(now, before) : esc(now)) : '<span class="empty">Not in the swarm at this meeting.</span>') +
      `<p class="caption">${before !== null && now !== null ? 'Highlighted: words not in the previous answer. ' : ''}Model-generated, not a statement by the official.</p>`;
  }
  $('pane-twin').addEventListener('change', (ev) => { if (ev.target.id === 'qsel') { qi = +ev.target.value; qLocked = true; twinPane(); } });
  $('pane-twin').addEventListener('click', (ev) => { if (ev.target.id === 'unsel') { sel = null; qLocked = false; tab('alerts'); render(); } });

  function tab(k) {
    ['alerts', 'twin'].forEach((x) => { $(`tab-${x}`).setAttribute('aria-selected', String(x === k)); $(`pane-${x}`).hidden = x !== k; });
  }
  $('tab-alerts').onclick = () => tab('alerts');
  $('tab-twin').onclick = () => tab('twin');

  function render() { draw(); bar(); legend(); alertsPane(); twinPane(); controls(); }

  // ---------- post-hoc analysis
  function pearson(a, b) {
    const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return num / Math.sqrt(da * db);
  }
  function scatter() {
    const s = $('a-scatter'), r = s.getBoundingClientRect();
    const w = Math.max(260, r.width), h = Math.max(180, r.height), mg = { l: 44, r: 12, t: 10, b: 30 };
    const xs = MT.map((m) => m.pce), ys = MT.map((m) => m.mu);
    const x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs));
    const y0 = Math.floor(Math.min(...ys) * 20) / 20, y1 = Math.ceil(Math.max(...ys) * 20) / 20;
    const X = (v) => mg.l + (v - x0) / (x1 - x0) * (w - mg.l - mg.r), Y = (v) => mg.t + (y1 - v) / (y1 - y0) * (h - mg.t - mg.b);
    const out = [];
    for (let v = x0; v <= x1; v++) { out.push(line(X(v), mg.t, X(v), h - mg.b, 'stroke="var(--grid)"')); out.push(text(X(v), h - mg.b + 14, `${v}%`, 'text-anchor="middle"')); }
    for (let k = Math.round(y0 * 20); k <= Math.round(y1 * 20); k++) { const v = k / 20; out.push(line(mg.l, Y(v), w - mg.r, Y(v), 'stroke="var(--grid)"')); out.push(text(mg.l - 6, Y(v) + 4, sgn(v), 'text-anchor="end"')); }
    out.push(text(w - mg.r, h - 2, 'core PCE inflation →', 'text-anchor="end"'));
    out.push(poly(MT.map((m) => [X(m.pce), Y(m.mu)]), 'stroke="var(--trail)" stroke-width="1" opacity="0.6"'));
    MT.forEach((m, k) => out.push(`<circle cx="${f1(X(m.pce))}" cy="${f1(Y(m.mu))}" r="4" fill="var(--focus)" stroke="var(--surface)" stroke-width="1.5" opacity="${(0.3 + 0.7 * k / (N - 1)).toFixed(2)}"><title>${fmtD(k)}: core PCE ${m.pce.toFixed(2)}%, committee ${sgn(m.mu)}</title></circle>`));
    [0, N - 1].forEach((k) => out.push(text(X(MT[k].pce) + 7, Y(MT[k].mu) + (k ? 14 : -6), fmtD(k, { day: undefined }))));
    out.push(text(mg.l + 4, mg.t + 10, 'committee stance ↑'));
    s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.innerHTML = out.join('');
  }
  function analysis() {
    const S = T.stats, P = T.pbi, c = S.corr, d = S.dcorr, lc = S.lcorr;
    const r2 = (v) => (v >= 0 ? '' : '−') + Math.abs(v).toFixed(2);
    $('a-scap').textContent = `One dot per meeting, darker = later. Correlation of the committee mean with core PCE: r = ${r2(c.pce)} (${N} meetings, ${fmtD(0, { day: undefined })} to ${fmtD(N - 1, { day: undefined })}).`;
    const nb = MT.filter((m) => m.al.some((a) => a.k === 'shift' && a.big)).length;
    const maxL = Math.max(...Object.values(lc).map(Math.abs));
    const ll = P.leadlag, reu = S.reuters;
    const items = [
      `<b>Levels.</b> The committee's mean stance moves with inflation and against unemployment: r = ${r2(c.pce)} with core PCE, ${r2(c.cpi)} with CPI and ${r2(c.un)} with the unemployment rate.`,
      `<b>Meeting to meeting, the link is weak.</b> The swarm's like-for-like change correlates with the same meeting's change in CPI at r = ${r2(d.cpi)}, core PCE ${r2(d.pce)} and unemployment ${r2(d.un)}; with the change one meeting earlier, |r| ≤ ${maxL.toFixed(2)}. The ${nb} large swarm shifts include the hawkish moves of April and June 2026, when CPI rose 0.86 and 0.88 pt, but also moves with no large change in the forces.`,
      `<b>The swarm leads the rate.</b> Kendall τ between the committee index and the funds-rate target is ${ll.tau_now.toFixed(2)} at the same meeting and ${ll.tau_best.toFixed(2)} against the target ${ll.lead_meetings} meetings later, the peak across leads of 0 to 12 meetings. <small>All 64 meetings from January 2018 to December 2025, against the target’s upper bound.</small>`,
    ];
    if (reu && reu.length) items.push(`<b>Against Reuters' hawk–dove labels</b> for the real officials, the twins' ordering agrees weakly to moderately: Spearman ρ = ${reu.map((x) => `${x.rho.toFixed(2)} (${new Date(Date.parse(x.date + 'T00:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' })})`).join(', ')}. <small>${reu[0].n}–${Math.max(...reu.map((x) => x.n))} officials, twins' stances at the last meeting before each snapshot.</small>`);
    $('a-sum').innerHTML = items.map((x) => `<li>${x}</li>`).join('');

    const A = P.accuracy, NAMES = { 'persist.': 'Repeat last decision', votes: 'Members’ votes only', stance: 'Stance only', macro: 'Macro data model', PBI: 'Rate action index',
      chance: 'Always hold', Taylor: 'Taylor rule', static: 'Fixed questions only', 'retr.': 'Retrieved text only' };
    const keys = Object.keys(A).filter((k) => NAMES[k]).sort((a, b) => A[b] - A[a] || (b === 'PBI') - (a === 'PBI'));
    $('a-acc').innerHTML = keys.map((k) => `<div class="r${k === 'PBI' ? ' me' : ''}"><span>${NAMES[k]}</span><span class="trk"><i style="width:${(100 * A[k]).toFixed(1)}%"></i></span><span class="v">${A[k].toFixed(2)}</span></div>`).join('');
    const ch = P.accuracy_changes;
    $('a-acap').innerHTML = `Walk-forward accuracy at calling hike, hold or cut, 55 scheduled meetings from January 2020 to October 2026; each call uses only earlier meetings. The index is right at ${Math.round(A.PBI * 55)} of 55 (${Math.round(100 * Math.round(A.PBI * 55) / 55)}%), against ${Math.round(100 * A['persist.'])}% for repeating the last decision. Accuracy barely separates the top methods; the index’s edge is in its probabilities (log-loss .454, against .517 or worse for every method that doesn’t use the personas). At the ${ch.n} meetings where the decision changed, it was right ${Math.round(ch.PBI * ch.n)} times.`;

    const th = T.th, cnt = S.alerts;
    $('a-rules').innerHTML = [
      `<b>Swarm shift / Force</b>: the mean stance change of twins present at both meetings, shown when it is ≥ ${th.shift} or when a force moved: the Fed changed rates at the last meeting, CPI moved ≥ ${th.force.cpi} pt, core PCE ≥ ${th.force.pce} pt or unemployment ≥ ${th.force.un} pt. <small>${cnt.shift || 0} alerts</small>`,
      `<b>Mover</b>: a twin whose stance changed by ≥ ${th.move} (at most two per meeting). <small>${cnt.move || 0} alerts</small>`,
      `<b>Outlier</b>: a twin more than 2σ from the committee mean, when it first gets there. <small>${cnt.outlier || 0} alerts</small>`,
      `<b>Spread</b>: the standard deviation of stances grew or shrank by ≥ ${Math.round((th.spread - 1) * 100)}%. <small>${cnt.spread || 0} alerts</small>`,
      `<b>Roster</b> and <b>Fed</b>: a twin joined, or the Fed moved rates at this meeting (after the twins answered).`,
    ].map((x) => `<li>${x}</li>`).join('');
  }

  // ---------- sizing: the toolbar and the console fill one screen
  function fit() {
    const b = document.querySelector('.bar').getBoundingClientRect().height;
    document.documentElement.style.setProperty('--bar', `${Math.round(b)}px`);
  }
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { fit(); draw(); scatter(); }); };
  if (window.ResizeObserver) { new ResizeObserver(redraw).observe(svg); new ResizeObserver(redraw).observe($('a-scatter')); }
  window.addEventListener('resize', redraw);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);

  fit(); analysis(); render(); scatter();
})();
