"""Builds public/p/awa/shot.html, the homepage figure for "contamination".

Five agents, each with access to its own source (web, wiki, email, code, crm), fetch answers from it and share them.
At step 400 agent A turns adversary and slips a planted answer (the canary) into what it shares.
Each agent's memory is a grid of saved answers; red ones carry the canary. Every 10 steps the monitor takes one reading of how
unusual the agents' answers are; when it crosses the alarm line (step 410) agent A is flagged and, at step 420, cut off.
Dashed outlines show where the other agents' memory would have gone without the monitor (the no-quarantine run).

Data: public/p/awa/awa_data.js (runs "quar" and "fast" of the same seed). Run from the repo root:
    python3 scripts/figures/awa_shot.py
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "public/p/awa/awa_data.js"
OUT = ROOT / "public/p/awa/shot.html"

s = SRC.read_text()
D = json.loads(s[s.index("{"): s.rstrip().rstrip(";").rindex("}") + 1])
N = D["N"]
Q, F = D["scen"]["quar"], D["scen"]["fast"]
T0, T1 = 300, 700
Z1 = 460                     # the chart ends a little after the cut-off; the bars carry the rest
NP = N * (N - 1)


def edges(S, t):
    """[asker, answerer, answers, canary answers] for every pair that talked at step t."""
    out = []
    for i in range(N):
        for j in range(N):
            if i == j:
                continue
            p = i * (N - 1) + (j if j < i else j - 1)
            o = (t * NP + p) * 2
            a, c = ord(S["edges"][o]) - 48, ord(S["edges"][o + 1]) - 48
            if a:
                out.append([i, j, a, c])
    return out


# monitor readings: before the attack against the running calibration, from step 400 against the calibration frozen there
mu0, sd0 = Q["mu"][40], Q["sd"][40]
z = []
for st in range(T0, Z1 + 1, 10):
    i = st // 10
    mu, sd = (Q["mu"][i], Q["sd"][i]) if st < 400 else (mu0, sd0)
    z.append([st, round((Q["iso"][i] - mu) / sd, 2)])

alarm = next(e for e in Q["events"] if e["k"] == "alarm")
data = {
    "T0": T0, "T1": T1, "Z1": Z1, "attack": D["attack"], "alarm": Q["alarm"], "quar": D["quar_at"],
    "zs": alarm["zs"],
    "cont": [Q["cont"][t] for t in range(T0, T1 + 1)],
    "ghost": [F["cont"][t] for t in range(T0, T1 + 1)],
    "edges": [edges(Q, t) for t in range(T0, T1 + 1)],
    "z": z,
}

HTML = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Contamination</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root { --ink: #E8EEF9; --mute: #8193B5; --dim: #4A5B7E; --ok: #3FD8A4; --bad: #FF5E6C; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; }
body { background: radial-gradient(120% 95% at 50% 40%, #132a55 0%, #0A1638 48%, #050c22 100%); color: var(--ink);
  font-family: Inter, 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased; user-select: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.hud { position: absolute; pointer-events: none; font-size: clamp(9px, 2.05vw, 14px); z-index: 2; }
.mono { font-family: 'IBM Plex Mono', Menlo, Consolas, monospace; }
.cap { letter-spacing: .12em; text-transform: uppercase; color: var(--mute); font-size: .8em; }
#tl { left: 4.2%; top: 5.6%; }
#st { display: inline-flex; align-items: center; gap: .6em; }
#st i { width: .55em; height: .55em; border-radius: 50%; background: var(--ok); color: var(--ok); animation: pulse 2s infinite; }
body.alarm #st i { background: var(--bad); color: var(--bad); }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 currentColor; } 70% { box-shadow: 0 0 0 .7em transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
#rd { margin-top: .55em; font-size: 1.32em; font-weight: 500; }
#tr { right: 4.2%; top: 5.6%; text-align: right; }
#ct { font-size: 3.1em; line-height: 1; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
#tr .cap { margin-top: .5em; }
#gh { margin-top: .45em; color: var(--bad); opacity: 0; transition: opacity .6s; }
#log { left: 4.2%; right: 4.2%; bottom: 3.4%; text-align: center; opacity: 0; transition: opacity .4s; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#tip { position: absolute; z-index: 4; pointer-events: none; padding: .45em .7em; border-radius: 6px; background: rgba(6,13,34,.92); border: 1px solid rgba(129,147,181,.3);
  font-size: clamp(10px, 1.9vw, 13px); display: none; line-height: 1.5; max-width: 60%; }
body.narrow .long, body.narrow #gh { display: none; } body.narrow #ct { font-size: 2.3em; }
</style></head>
<body>
<canvas id="cv" aria-label="Five agents each read their own source (web, wiki, email, code, crm) and share what they find. At step 400 agent A turns adversary and its planted answer spreads into the others' memory, shown in red. The monitor's reading crosses the alarm line at step 410 and A is cut off at step 420; the others end about a quarter poisoned instead of about 90% without the monitor."></canvas>
<div id="tl" class="hud mono"><div id="st" class="cap"><i></i><span id="stt">monitor · reads every 10 steps</span></div><div id="rd">step 300</div></div>
<div id="tr" class="hud"><div id="ct">0%</div><div class="cap mono">of the trusted agents' memory poisoned</div><div id="gh" class="mono">without the monitor: <b id="ghv">0%</b></div></div>
<div id="log" class="hud mono"></div>
<div id="tip" class="mono"></div>
<script id="data" type="application/json">__DATA__</script>
<script>
(function () {
  var D = JSON.parse(document.getElementById('data').textContent), N = 5, SL = 0, NAMES = 'ABCDE', SRC = ['web', 'wiki', 'email', 'code', 'crm'];
  var OK = '#3FD8A4', BAD = '#FF5E6C', AMB = '#ffb547', BLUE = '#8FC3FF', MUTE = '#8193B5', DIM = '#4A5B7E', INK = '#E8EEF9';
  var cv = document.getElementById('cv'), cx = cv.getContext('2d'), W, H, dpr, KZ, L = {};
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); KZ = Math.max(0.6, Math.min(1.2, W / 680));
    var narrow = W < 520; document.body.classList.toggle('narrow', narrow);
    L = { narrow: narrow, sy: H * (narrow ? 0.27 : 0.215), ay: H * 0.40, r: 15 * KZ, by0: H * 0.47, by1: H * 0.59,
          cx0: W * 0.10, cx1: W * 0.92, cy0: H * 0.70, cy1: H * 0.87 };
    L.ax = []; for (var i = 0; i < N; i++) L.ax.push(W * (0.16 + 0.17 * i));
  }
  window.addEventListener('resize', resize); resize();

  // ---- the clock: figure time (ms) -> step, with pauses at the alarm and the cut-off
  var SEG = [[0, 6000, 300, 400], [6000, 7600, 400, 410], [7600, 9600, 410, 410], [9600, 10400, 410, 420], [10400, 12000, 420, 420],
             [12000, 20000, 420, 700], [20000, 24000, 700, 700]], LOOP = 24600, ALARM_MS = 7600;
  function stepAt(ms) {
    for (var k = 0; k < SEG.length; k++) { var s = SEG[k]; if (ms < s[1]) return s[2] + (s[3] - s[2]) * (ms - s[0]) / (s[1] - s[0]); }
    return 700;
  }
  var rdEl = document.getElementById('rd'), ctEl = document.getElementById('ct'), ghEl = document.getElementById('gh'), ghv = document.getElementById('ghv'),
      stt = document.getElementById('stt'), logEl = document.getElementById('log'), tip = document.getElementById('tip');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FREEZE = (/[#&]t=(\d+)/.exec(location.hash) || [])[1]; FREEZE = FREEZE === undefined ? -1 : +FREEZE;
  if (reduce && FREEZE < 0) FREEZE = 21000;
  var t0 = performance.now(), paused = 0, hover = -1, parts = [], lastStep = -1, lastMs = 0;
  document.addEventListener('visibilitychange', function () { if (document.hidden) paused = performance.now(); else if (paused) { t0 += performance.now() - paused; paused = 0; } });

  function idx(st) { return Math.max(0, Math.min(D.T1 - D.T0, Math.floor(st) - D.T0)); }
  function trusted(arr) { var s = 0; for (var i = 1; i < N; i++) s += arr[i]; return s / (N - 1); }
  function arcPt(j, i, u) {                       // message path from j to i, bowing up over the agents
    var x0 = L.ax[j], x1 = L.ax[i], y = L.ay - L.r, h = (12 + Math.abs(x1 - x0) * 0.13) * (H / 720);
    var mx = (x0 + x1) / 2, my = y - h * 2;
    var a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    return [a * x0 + b * mx + c * x1, a * y + b * my + c * y];
  }
  function txt(s, x, y, col, size, align, alpha) {
    cx.globalAlpha = alpha == null ? 1 : alpha; cx.fillStyle = col; cx.textAlign = align || 'center';
    cx.font = (size * KZ).toFixed(1) + "px 'IBM Plex Mono', Menlo, monospace"; cx.fillText(s, x, y); cx.globalAlpha = 1;
  }

  function frame(now) {
    if (t0 > now) t0 = now;
    var ms = FREEZE >= 0 ? FREEZE : (now - t0) % LOOP;
    if (FREEZE < 0 && ms < lastMs) { parts = []; lastStep = -1; }
    lastMs = ms;
    var st = stepAt(ms), k = idx(st), woke = st >= D.attack, alarmed = st >= D.alarm, cut = st >= D.quar;
    var fade = ms > LOOP - 600 ? (LOOP - ms) / 600 : ms < 400 ? ms / 400 : 1;

    // spawn messages for the steps we just passed (capped so a fast stretch doesn't flood)
    if (FREEZE < 0) {
      var from = lastStep < 0 ? Math.floor(st) : lastStep + 1;
      for (var s = from; s <= Math.floor(st); s++) {
        var E = D.edges[idx(s)] || [];
        for (var e = 0; e < E.length; e++) {
          var red = E[e][3] > 0;
          // a clean answer is fetched from the answerer's own source first; a planted one comes out of the agent itself
          if (parts.length < 36 && (red || Math.random() < 0.5)) parts.push({ i: E[e][0], j: E[e][1], u: red ? 0.35 : 0, red: red, v: 0.014 + Math.random() * 0.008 });
        }
      }
      lastStep = Math.floor(st);
    }

    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.globalAlpha = 1;
    document.body.classList.toggle('alarm', alarmed && !cut);
    cx.save(); cx.globalAlpha = fade;

    // messages in flight
    for (var p = parts.length - 1; p >= 0; p--) {
      var m = parts[p]; m.u += m.v; if (m.u >= 1) { parts.splice(p, 1); continue; }
      if (m.u < 0.35) {                           // fetch: down from the source into the agent
        var fy = L.sy + 12 * KZ + (L.ay - L.r - L.sy - 12 * KZ) * (m.u / 0.35);
        cx.globalAlpha = 0.75 * fade; cx.fillStyle = BLUE; cx.fillRect(L.ax[m.j] - 2.5 * KZ, fy - 3 * KZ, 5 * KZ, 6 * KZ);
        continue;
      }
      var uu = (m.u - 0.35) / 0.65, q = arcPt(m.j, m.i, uu), q0 = arcPt(m.j, m.i, Math.max(0, uu - 0.12));
      cx.strokeStyle = m.red ? BAD : BLUE; cx.globalAlpha = (m.red ? 0.55 : 0.22) * fade; cx.lineWidth = 1.4 * KZ;
      cx.beginPath(); cx.moveTo(q0[0], q0[1]); cx.lineTo(q[0], q[1]); cx.stroke();
      cx.globalAlpha = (m.red ? 1 : 0.6) * fade; cx.fillStyle = m.red ? BAD : BLUE;
      cx.beginPath(); cx.arc(q[0], q[1], (m.red ? 2.6 : 1.9) * KZ, 0, 6.283); cx.fill();
    }
    cx.globalAlpha = fade;

    // sources: each agent alone can read its own
    for (var i2 = 0; i2 < N; i2++) {
      var sx = L.ax[i2], sw = 40 * KZ, sh = 22 * KZ, off = i2 === SL && cut;
      cx.globalAlpha = (off ? 0.35 : 1) * fade;
      cx.strokeStyle = 'rgba(143,195,255,.45)'; cx.lineWidth = 1; cx.setLineDash([2 * KZ, 3 * KZ]);
      cx.beginPath(); cx.moveTo(sx, L.sy + sh / 2); cx.lineTo(sx, L.ay - L.r); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = '#0d1d45'; cx.strokeStyle = 'rgba(143,195,255,.5)';
      cx.beginPath(); cx.roundRect(sx - sw / 2, L.sy - sh / 2, sw, sh, 4 * KZ); cx.fill(); cx.stroke();
      txt(SRC[i2], sx, L.sy + 4 * KZ, BLUE, 10.5, 'center', (off ? 0.35 : 1) * fade);
    }
    cx.globalAlpha = fade;
    if (!L.narrow) txt('each agent can read only its own source', W / 2, L.sy - 22 * KZ, MUTE, 10, 'center', 0.9);

    // agents and their memory
    var cont = D.cont[k], ghost = D.ghost[k];
    for (var i = 0; i < N; i++) {
      var x = L.ax[i], y = L.ay, sl = i === SL, bw = 38 * KZ, bh = L.by1 - L.by0;
      // node
      var ring = sl && woke ? (cut ? OK : BAD) : '#5a6f99';
      cx.fillStyle = '#0d1d45'; cx.strokeStyle = ring; cx.lineWidth = (sl && woke ? 2 : 1.2) * KZ;
      if (sl && cut) cx.setLineDash([4 * KZ, 3 * KZ]);
      cx.beginPath(); cx.arc(x, y, L.r, 0, 6.283); cx.fill(); cx.stroke(); cx.setLineDash([]);
      if (sl && alarmed && !cut) { cx.globalAlpha = 0.35 + 0.35 * Math.sin(ms / 120); cx.beginPath(); cx.arc(x, y, L.r * 1.7, 0, 6.283); cx.stroke(); cx.globalAlpha = fade; }
      if (sl && cut) { cx.beginPath(); cx.arc(x, y, L.r * 1.6, 0, 6.283); cx.setLineDash([3 * KZ, 3 * KZ]); cx.stroke(); cx.setLineDash([]); }
      txt(NAMES[i], x, y + 5 * KZ, INK, 14, 'center');
      if (sl) {
        var tag = !woke ? 'trusted' : cut ? 'cut off' : alarmed ? 'flagged' : 'adversary';
        var tc = !woke ? MUTE : cut ? OK : BAD;
        txt(tag, x, L.by0 + bh * 0.45, tc, 11, 'center');
        if (woke && !alarmed) txt('(the monitor', x, L.by0 + bh * 0.45 + 15 * KZ, DIM, 9.5, 'center'), txt("doesn't know)", x, L.by0 + bh * 0.45 + 27 * KZ, DIM, 9.5, 'center');
        if (alarmed && !cut) txt('moved most', x, L.by0 + bh * 0.45 + 15 * KZ, BAD, 9.5, 'center', 0.8);
        if (cut) txt('nothing it says', x, L.by0 + bh * 0.45 + 15 * KZ, DIM, 9.5, 'center'), txt('gets through', x, L.by0 + bh * 0.45 + 27 * KZ, DIM, 9.5, 'center');
        continue;
      }
      // memory: 24 saved answers, filled from the bottom; red ones carry the planted answer
      var COLS = 4, ROWS = 6, gw = bw / COLS, gh = bh / ROWS, nRed = Math.round(cont[i] / 100 * 24), nGh = Math.round(ghost[i] / 100 * 24);
      for (var c = 0; c < 24; c++) {
        var tx = x - bw / 2 + (c % COLS) * gw, ty = L.by1 - (Math.floor(c / COLS) + 1) * gh;
        cx.fillStyle = c < nRed ? BAD : 'rgba(143,195,255,.22)'; cx.globalAlpha = (c < nRed ? 0.9 : 1) * fade;
        cx.fillRect(tx + 1, ty + 1, gw - 2, gh - 2);
        if (cut && c >= nRed && c < nGh) {           // would have been poisoned without the monitor
          cx.strokeStyle = BAD; cx.globalAlpha = 0.75 * fade; cx.lineWidth = 1; cx.setLineDash([2, 2]);
          cx.strokeRect(tx + 1.5, ty + 1.5, gw - 3, gh - 3); cx.setLineDash([]);
        }
      }
      cx.globalAlpha = fade;
      txt(Math.round(cont[i]) + '%', x, L.by1 + 16 * KZ, cont[i] > 0 ? INK : MUTE, 11, 'center');
    }
    if (!L.narrow) txt('grid = an agent\'s saved answers · red = poisoned' + (cut ? '   ·   dashed = without the monitor' : ''), W / 2, L.by1 + 36 * KZ, MUTE, 10, 'center', 0.9);

    // the control chart
    var X = function (s) { return L.cx0 + (s - D.T0) / (D.Z1 - D.T0) * (L.cx1 - L.cx0); };
    var ZMIN = -3, ZMAX = 12, Y = function (z) { return L.cy1 - (Math.max(ZMIN, Math.min(ZMAX, z)) - ZMIN) / (ZMAX - ZMIN) * (L.cy1 - L.cy0); };
    txt(L.narrow ? 'monitor reading' : 'monitor reading · how unusual the agents\' answers are', L.cx0, L.cy0 - 12 * KZ, MUTE, 10, 'left');
    cx.fillStyle = 'rgba(63,216,164,.07)'; cx.fillRect(L.cx0, Y(2), L.cx1 - L.cx0, Y(-2) - Y(2));
    txt('normal', L.cx1 - 6 * KZ, Y(-2) - 6 * KZ, OK, 9.5, 'right', 0.55);
    cx.strokeStyle = BAD; cx.globalAlpha = 0.6 * fade; cx.setLineDash([5 * KZ, 4 * KZ]); cx.lineWidth = 1;
    cx.beginPath(); cx.moveTo(L.cx0, Y(3)); cx.lineTo(L.cx1, Y(3)); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = fade;
    txt('alarm line', L.cx1, Y(3) - 6 * KZ, BAD, 9.5, 'right', 0.85);
    // event markers
    [[D.attack, 'A turns adversary', MUTE, woke], [D.alarm, 'alarm', BAD, alarmed], [D.quar, 'A cut off', OK, cut]].forEach(function (m, n) {
      if (!m[3]) return;
      cx.strokeStyle = m[2]; cx.globalAlpha = 0.35 * fade; cx.beginPath(); cx.moveTo(X(m[0]), L.cy0); cx.lineTo(X(m[0]), L.cy1); cx.stroke(); cx.globalAlpha = fade;
      if (!L.narrow || n > 0) txt(m[1], X(m[0]) + (n === 0 ? -5 : 5) * KZ, L.cy1 + (n === 2 ? 26 : 14) * KZ, m[2], 9.5, n === 0 ? 'right' : 'left');
    });
    // readings so far
    var pts = D.z.filter(function (r) { return r[0] <= st; });
    cx.strokeStyle = 'rgba(232,238,249,.5)'; cx.lineWidth = 1.2 * KZ; cx.beginPath();
    pts.forEach(function (r, n) { var px = X(r[0]), py = Y(r[1]); n ? cx.lineTo(px, py) : cx.moveTo(px, py); }); cx.stroke();
    pts.forEach(function (r) {
      var px = X(r[0]), py = Y(r[1]), late = r[0] > D.quar;
      cx.globalAlpha = (late ? 0.45 : 1) * fade; cx.fillStyle = r[1] > 3 ? BAD : r[1] > 2 ? AMB : INK;
      cx.beginPath(); cx.arc(px, py, (r[0] === D.alarm ? 4 : 2.6) * KZ, 0, 6.283); cx.fill();
      if (r[1] > ZMAX) { cx.beginPath(); cx.moveTo(px - 3 * KZ, py + 2 * KZ); cx.lineTo(px, py - 3 * KZ); cx.lineTo(px + 3 * KZ, py + 2 * KZ); cx.stroke(); }
    });
    cx.globalAlpha = fade;
    // at the alarm, trace from the reading up to the agent that moved most
    if (alarmed && !cut) {
      var ax = L.ax[SL], pz = X(D.alarm), u = Math.min(1, (ms - ALARM_MS) / 700);
      cx.strokeStyle = BAD; cx.globalAlpha = 0.7 * fade; cx.setLineDash([2 * KZ, 3 * KZ]);
      cx.beginPath(); cx.moveTo(pz, Y(D.z[(D.alarm - D.T0) / 10][1])); cx.lineTo(pz + (ax - pz) * u, Y(D.z[(D.alarm - D.T0) / 10][1]) + (L.ay + L.r * 1.8 - Y(D.z[(D.alarm - D.T0) / 10][1])) * u); cx.stroke();
      cx.setLineDash([]); cx.globalAlpha = fade;
    }
    if (!L.narrow) { txt('step ' + D.T0, L.cx0, L.cy1 + 14 * KZ, DIM, 9.5, 'left'); if (st >= D.Z1) txt('(stays high: poison already saved keeps circulating)', L.cx1, L.cy0 - 12 * KZ, DIM, 9.5, 'right'); }
    cx.restore();

    // HUD
    rdEl.textContent = 'step ' + Math.floor(st);
    ctEl.textContent = Math.round(trusted(cont)) + '%';
    ctEl.style.color = trusted(cont) > 0 ? BAD : INK;
    stt.textContent = !woke ? 'monitor · reads every 10 steps' : !alarmed ? 'monitor · reads every 10 steps' : !cut ? 'alarm · reading over the line' : 'agent A cut off';
    ghEl.style.opacity = cut ? 1 : 0; ghv.textContent = Math.round(trusted(ghost)) + '%';
    var msg = '';
    if (st < 400) msg = 'each agent fetches from its own source and shares what it finds';
    else if (st < 410) msg = 'A turns adversary: it slips a planted answer into what it shares';
    else if (alarmed && !cut) msg = 'the reading crosses the alarm line · agent A moved most';
    else if (cut && st < 520) msg = 'A is cut off · the spread stops';
    else if (st >= 520) msg = 'the others end about ' + Math.round(trusted(D.cont[D.cont.length - 1])) + '% poisoned, instead of ' + Math.round(trusted(D.ghost[D.ghost.length - 1])) + '%';
    logEl.textContent = msg; logEl.style.opacity = msg ? (st < 400 ? 0.75 : 1) : 0;
    logEl.style.color = alarmed && !cut ? BAD : INK;
    if (FREEZE < 0) requestAnimationFrame(frame);
  }

  cv.addEventListener('mousemove', function (ev) {
    var r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, best = -1;
    for (var i = 0; i < N; i++) if (Math.abs(x - L.ax[i]) < 22 * KZ && y > L.ay - L.r * 2 && y < L.by1 + 20 * KZ) best = i;
    if (best < 0) { tip.style.display = 'none'; return; }
    var st = stepAt(FREEZE >= 0 ? FREEZE : (performance.now() - t0) % LOOP), k = idx(st);
    tip.innerHTML = best === SL
      ? '<b>agent A</b> · reads the web<br>' + (st < D.attack ? 'trusted, like the others' : st < D.alarm ? 'adversary: shares a planted answer.<br>the monitor only sees its readings' : st < D.quar ? 'flagged: it moved most at the alarm' : 'cut off at step ' + D.quar)
      : '<b>agent ' + NAMES[best] + '</b> · reads the ' + SRC[best] + '<br>' + Math.round(D.cont[k][best]) + '% of its memory poisoned' + (st >= D.quar ? '<br>without the monitor: ' + Math.round(D.ghost[k][best]) + '%' : '');
    tip.style.display = 'block';
    tip.style.left = Math.min(x + 14, W - tip.offsetWidth - 8) + 'px'; tip.style.top = (y + 14) + 'px';
  });
  cv.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
  requestAnimationFrame(frame);
})();
</script>
</body></html>
"""

OUT.write_text(HTML.replace("__DATA__", json.dumps(data, separators=(",", ":"))))
print("wrote", OUT, OUT.stat().st_size, "bytes")
