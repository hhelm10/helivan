"""Builds public/p/pbi/shot.html, the homepage figure for "fed rate prediction".

Top: every FOMC member's stance (their digital twin's answers, projected on the dove-hawk axis) at each meeting, one thin
line per member, coloured by its usual lean, dove (blue) to hawk (red), with the committee average in violet. A column on the right shows where
each member stands at the current meeting. Bottom: the fed funds target, with the committee's stance from LEAD meetings
earlier mapped onto the rate axis (dashed), which is the prediction. A playhead steps through the meetings.

Data: public/p/pbi/twins_data.js. Run from the repo root:
    python3 scripts/figures/pbi_shot.py
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "public/p/pbi/twins_data.js"
OUT = ROOT / "public/p/pbi/shot.html"
LEAD = 9

s = SRC.read_text()
D = json.loads(s[s.index("{"): s.rstrip().rstrip(";").rindex("}") + 1])
M = D["meetings"]

# map the committee mean onto the rate axis: least squares of rate(k + LEAD) on mean(k)
xs = [M[k]["mu"] for k in range(len(M) - LEAD)]
ys = [M[k + LEAD]["target"] for k in range(len(M) - LEAD)]
mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
a = my - b * mx


def title(i):
    for m in reversed(M):
        t = m["tt"].get(str(i))
        if t is not None:
            return D["titles"][t]
    return ""


data = {
    "lead": LEAD, "a": round(a, 4), "b": round(b, 4),
    "names": D["names"], "titles": [title(i) for i in range(len(D["names"]))],
    "m": [{"d": m["d"], "r": m["target"], "bp": m["bps"], "mu": m["mu"], "s": [None if v is None else round(v, 4) for v in m["s"]]} for m in M],
}

HTML = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fed rate prediction</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root { --ink: #E8EEF9; --mute: #8193B5; --dim: #4A5B7E; --ok: #3FD8A4; }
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
#st i { width: .55em; height: .55em; border-radius: 50%; background: #A98BFF; color: #A98BFF; animation: pulse 2s infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 currentColor; } 70% { box-shadow: 0 0 0 .7em transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
#rd { margin-top: .55em; font-size: 1.32em; font-weight: 500; }
#tr { right: 4.2%; top: 5.6%; text-align: right; }
#ct { font-size: 3.1em; line-height: 1; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
#tr .cap { margin-top: .5em; }
#tip { position: absolute; z-index: 4; pointer-events: none; padding: .45em .7em; border-radius: 6px; background: rgba(6,13,34,.92); border: 1px solid rgba(129,147,181,.3);
  font-size: clamp(10px, 1.9vw, 13px); display: none; line-height: 1.5; max-width: 60%; }
body.narrow .long { display: none; } body.narrow #ct { font-size: 2.3em; }
</style></head>
<body>
<canvas id="cv" aria-label="Each FOMC member's stance at every meeting from 2022 to 2026, one line per member from dove to hawk, with the committee average. Below, the fed funds rate and the committee's stance from eight meetings earlier, which tracks it."></canvas>
<div id="tl" class="hud mono"><div id="st" class="cap"><i></i><span>fomc personas<span class="long"> · asked before every meeting</span></span></div><div id="rd">jan 2022</div></div>
<div id="tr" class="hud"><div id="ct">0.25%</div><div class="cap mono">fed funds rate<span class="long"> · upper bound</span></div></div>
<div id="tip" class="mono"></div>
<script id="data" type="application/json">__DATA__</script>
<script>
(function () {
  var D = JSON.parse(document.getElementById('data').textContent), M = D.m, NM = M.length, NP = D.names.length, LEAD = D.lead;
  var VIO = '#A98BFF', AMB = '#ffb547', CYAN = '#7fe3f0', MUTE = '#8193B5', DIM = '#4A5B7E', INK = '#E8EEF9';
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var smin = Infinity, smax = -Infinity;
  M.forEach(function (m) { m.s.forEach(function (v) { if (v != null) { smin = Math.min(smin, v); smax = Math.max(smax, v); } }); });
  smin -= 0.02; smax += 0.02;
  // each member's usual lean, for a steady line colour
  var lean = D.names.map(function (_, p) { var s = 0, n = 0; M.forEach(function (m) { if (m.s[p] != null) { s += m.s[p] - m.mu; n++; } }); return n ? s / n : 0; });
  var cv = document.getElementById('cv'), cx = cv.getContext('2d'), W, H, dpr, KZ, L = {};
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); KZ = Math.max(0.6, Math.min(1.2, W / 680));
    var narrow = W < 520; document.body.classList.toggle('narrow', narrow);
    L = { narrow: narrow, x0: W * 0.08, x1: W * (narrow ? 0.80 : 0.76), sy0: H * 0.24, sy1: H * 0.60, ry0: H * 0.70, ry1: H * 0.90,
          colx: W * (narrow ? 0.88 : 0.84) };
  }
  window.addEventListener('resize', resize); resize();
  function X(k) { return L.x0 + k / (NM - 1) * (L.x1 - L.x0); }
  function SY(v) { return L.sy1 - (v - smin) / (smax - smin) * (L.sy1 - L.sy0); }
  var RMAX = 6; function RY(r) { return L.ry1 - Math.max(0, Math.min(RMAX, r)) / RMAX * (L.ry1 - L.ry0); }
  // dove (blue) -> hawk (red), by how far a stance sits from that meeting's committee average
  function hue(v, mu) { var u = Math.max(0, Math.min(1, 0.5 + (v - mu) / 0.16)); var c0 = [90, 176, 255], c1 = [255, 94, 108];
    return 'rgb(' + c0.map(function (c, i) { return Math.round(c + (c1[i] - c) * u); }).join(',') + ')'; }
  function txt(s, x, y, col, size, align, alpha) {
    cx.globalAlpha = alpha == null ? 1 : alpha; cx.fillStyle = col; cx.textAlign = align || 'left';
    cx.font = (size * KZ).toFixed(1) + "px 'IBM Plex Mono', Menlo, monospace"; cx.fillText(s, x, y); cx.globalAlpha = 1;
  }
  function when(k) { var d = M[k].d; return MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }
  function last(s) { var p = s.split(' '); return p[p.length - 1]; }

  var RUN = 17000, HOLD = 4500, LOOP = RUN + HOLD + 600;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FREEZE = (/[#&]t=(\d+)/.exec(location.hash) || [])[1]; FREEZE = FREEZE === undefined ? -1 : +FREEZE;
  if (reduce && FREEZE < 0) FREEZE = RUN + 1000;
  var t0 = performance.now(), paused = 0, hov = { p: -1, k: -1 }, cur = 0;
  document.addEventListener('visibilitychange', function () { if (document.hidden) paused = performance.now(); else if (paused) { t0 += performance.now() - paused; paused = 0; } });
  var rdEl = document.getElementById('rd'), ctEl = document.getElementById('ct'), tip = document.getElementById('tip');

  function frame(now) {
    if (t0 > now) t0 = now;
    var ms = FREEZE >= 0 ? FREEZE : (now - t0) % LOOP;
    var pos = Math.min(NM - 1, ms / RUN * (NM - 1)), k = Math.floor(pos);
    cur = k;
    var fade = ms > LOOP - 600 ? (LOOP - ms) / 600 : ms < 300 ? ms / 300 : 1;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    cx.save(); cx.globalAlpha = fade;

    // ---- stance panel
    txt(L.narrow ? 'each member\'s stance' : 'each member\'s stance, meeting by meeting', L.x0, L.sy0 - 14 * KZ, MUTE, 10);
    txt('hawk ↑', L.x0 - 6 * KZ, L.sy0 + 4 * KZ, DIM, 9.5, 'right'); txt('dove ↓', L.x0 - 6 * KZ, L.sy1, DIM, 9.5, 'right');
    cx.strokeStyle = 'rgba(129,147,181,.13)'; cx.lineWidth = 1;
    cx.beginPath(); cx.moveTo(L.x0, L.sy1 + .5); cx.lineTo(L.x1, L.sy1 + .5); cx.stroke();
    for (var p = 0; p < NP; p++) {
      var on = hov.p === p;
      cx.lineWidth = (on ? 2.2 : 1.1) * KZ; cx.beginPath(); var started = false, lastV = null;
      for (var j = 0; j <= k; j++) {
        var v = M[j].s[p]; if (v == null) { started = false; continue; }
        var x = X(j), y = SY(v); started ? cx.lineTo(x, y) : cx.moveTo(x, y); started = true; lastV = v;
      }
      if (lastV == null) continue;
      cx.strokeStyle = hue(lean[p] * 2.2, 0); cx.globalAlpha = (hov.p >= 0 && !on ? 0.12 : on ? 1 : 0.38) * fade; cx.stroke();
    }
    cx.globalAlpha = fade;
    // committee average
    cx.strokeStyle = VIO; cx.lineWidth = 2.6 * KZ; cx.beginPath();
    for (var j = 0; j <= k; j++) { var x = X(j), y = SY(M[j].mu); j ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke();
    // playhead
    cx.strokeStyle = 'rgba(232,238,249,.25)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(X(k) + .5, L.sy0 - 4 * KZ); cx.lineTo(X(k) + .5, L.ry1); cx.stroke();
    // members present now, as dots on the playhead
    for (var p = 0; p < NP; p++) { var v = M[k].s[p]; if (v == null) continue;
      cx.fillStyle = hue(v, M[k].mu); cx.globalAlpha = (hov.p >= 0 && hov.p !== p ? 0.3 : 1) * fade; cx.beginPath(); cx.arc(X(k), SY(v), 2.6 * KZ, 0, 6.283); cx.fill(); }
    cx.globalAlpha = fade;
    if (!L.narrow) txt('average', X(k) + 6 * KZ, SY(M[k].mu) + 4 * KZ, VIO, 10);

    // ---- this meeting: everyone's position, hawks on top
    var col = [], cxl = L.colx;
    for (var p = 0; p < NP; p++) if (M[k].s[p] != null) col.push({ p: p, v: M[k].s[p] });
    col.sort(function (a, b) { return b.v - a.v; });
    txt('this meeting', cxl, L.sy0 - 14 * KZ, MUTE, 10, 'center');
    cx.strokeStyle = 'rgba(129,147,181,.25)'; cx.beginPath(); cx.moveTo(cxl, L.sy0); cx.lineTo(cxl, L.sy1); cx.stroke();
    var lastY = -1e9;
    col.forEach(function (c, n) {
      var y = SY(c.v), on = hov.p === c.p;
      cx.fillStyle = hue(c.v, M[k].mu); cx.beginPath(); cx.arc(cxl, y, (on ? 4.5 : 3.4) * KZ, 0, 6.283); cx.fill();
      // names where there's room (the most hawkish and dovish always)
      var gap = 11 * KZ, show = (y - lastY > gap) || on;
      if (!L.narrow && show) { txt(last(D.names[c.p]).toLowerCase(), cxl + 9 * KZ, y + 3.5 * KZ, on ? INK : MUTE, 9.5, 'left', on ? 1 : 0.85); lastY = y; }
      // narrow: no room to the right, so name just the most hawkish and most dovish, to the left of the column
      if (L.narrow && (n === 0 || n === col.length - 1 || on)) {
        var nm = last(D.names[c.p]).toLowerCase(), fs = 10 * KZ;
        cx.font = fs.toFixed(1) + "px 'IBM Plex Mono', Menlo, monospace"; var tw = cx.measureText(nm).width;
        cx.fillStyle = 'rgba(6,13,34,.8)'; cx.fillRect(cxl - 9 * KZ - tw - 3, y - fs * 0.75, tw + 6, fs * 1.3);
        txt(nm, cxl - 9 * KZ, y + 3.5 * KZ, on ? INK : hue(c.v, M[k].mu), 10, 'right', fade);
      }
    });

    // ---- rate panel: the target, and the stance LEAD meetings earlier on the rate axis
    txt(L.narrow ? 'rate, and stance ' + LEAD + ' meetings earlier' : 'fed funds rate, and the average stance from ' + LEAD + ' meetings earlier', L.x0, L.ry0 - 12 * KZ, MUTE, 10);
    [0, 2, 4, 6].forEach(function (r) { var y = RY(r); cx.strokeStyle = 'rgba(129,147,181,.10)'; cx.beginPath(); cx.moveTo(L.x0, y + .5); cx.lineTo(L.x1, y + .5); cx.stroke();
      txt(r + '%', L.x0 - 6 * KZ, y + 3.5 * KZ, DIM, 9.5, 'right'); });
    // prediction: stance from LEAD meetings earlier (dashed violet)
    cx.strokeStyle = VIO; cx.globalAlpha = 0.85 * fade; cx.setLineDash([5 * KZ, 4 * KZ]); cx.lineWidth = 1.8 * KZ; cx.beginPath();
    var st = false;
    for (var j = LEAD; j <= k; j++) { var r = D.a + D.b * M[j - LEAD].mu, x = X(j), y = RY(r); st ? cx.lineTo(x, y) : cx.moveTo(x, y); st = true; }
    cx.stroke(); cx.setLineDash([]); cx.globalAlpha = fade;
    // the rate: step line, hikes and cuts
    cx.strokeStyle = INK; cx.lineWidth = 2 * KZ; cx.beginPath();
    for (var j = 0; j <= k; j++) { var x = X(j), y = RY(M[j].r); if (!j) cx.moveTo(x, y); else { cx.lineTo(x, RY(M[j - 1].r)); cx.lineTo(x, y); } }
    cx.stroke();
    for (var j = 0; j <= k; j++) { var bp = M[j].bp; if (!bp) continue; var x = X(j), y = RY(M[j].r), up = bp > 0, s = 3.6 * KZ;
      cx.fillStyle = up ? AMB : CYAN; cx.beginPath();
      if (up) { cx.moveTo(x, y - 6 * KZ - s); cx.lineTo(x - s, y - 6 * KZ + s * .6); cx.lineTo(x + s, y - 6 * KZ + s * .6); }
      else { cx.moveTo(x, y + 6 * KZ + s); cx.lineTo(x - s, y + 6 * KZ - s * .6); cx.lineTo(x + s, y + 6 * KZ - s * .6); }
      cx.fill(); }
    if (!L.narrow) {
      var ly = L.ry1 + 18 * KZ, lx = L.x0;
      cx.strokeStyle = INK; cx.lineWidth = 2 * KZ; cx.beginPath(); cx.moveTo(lx, ly - 4 * KZ); cx.lineTo(lx + 16 * KZ, ly - 4 * KZ); cx.stroke();
      txt('rate', lx + 22 * KZ, ly, MUTE, 9.5); lx += 70 * KZ;
      cx.strokeStyle = VIO; cx.setLineDash([5 * KZ, 4 * KZ]); cx.beginPath(); cx.moveTo(lx, ly - 4 * KZ); cx.lineTo(lx + 16 * KZ, ly - 4 * KZ); cx.stroke(); cx.setLineDash([]);
      txt('average stance, ' + LEAD + ' meetings earlier', lx + 22 * KZ, ly, MUTE, 9.5); lx += 270 * KZ;
      txt('▲ hike', lx, ly, AMB, 9.5); txt('▼ cut', lx + 62 * KZ, ly, CYAN, 9.5);
    }
    txt(when(0), L.x0, L.ry1 + (L.narrow ? 16 : 36) * KZ, DIM, 9.5, 'left'); txt(when(NM - 1), L.x1, L.ry1 + (L.narrow ? 16 : 36) * KZ, DIM, 9.5, 'right');
    cx.restore();

    rdEl.textContent = when(k) + (M[k].bp ? (M[k].bp > 0 ? ' · hike' : ' · cut') : ' · hold');
    ctEl.textContent = M[k].r.toFixed(2) + '%';
    if (FREEZE < 0) requestAnimationFrame(frame);
  }

  cv.addEventListener('mousemove', function (ev) {
    var r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, best = -1, bd = 10 * KZ, k = cur;
    // the column first, then the lines
    if (Math.abs(x - L.colx) < 60 * KZ) for (var p = 0; p < NP; p++) { var v = M[k].s[p]; if (v == null) continue; var d = Math.abs(SY(v) - y); if (d < bd) { bd = d; best = p; } }
    if (best < 0 && x >= L.x0 && x <= X(k) && y >= L.sy0 - 10 && y <= L.sy1 + 10) {
      var j = Math.max(0, Math.min(k, Math.round((x - L.x0) / (L.x1 - L.x0) * (NM - 1))));
      for (var p = 0; p < NP; p++) { var v = M[j].s[p]; if (v == null) continue; var d = Math.abs(SY(v) - y); if (d < bd) { bd = d; best = p; } }
    }
    hov.p = best;
    if (best < 0) { tip.style.display = 'none'; if (FREEZE >= 0) frame(performance.now()); return; }
    var v = M[k].s[best];
    tip.innerHTML = '<b>' + D.names[best] + '</b><br>' + D.titles[best].toLowerCase() + (v != null ? '<br>' + when(k) + ': ' + (v > M[k].mu ? 'more hawkish' : 'more dovish') + ' than average' : '');
    tip.style.display = 'block';
    tip.style.left = Math.min(x + 14, W - tip.offsetWidth - 8) + 'px'; tip.style.top = (y + 14) + 'px';
    if (FREEZE >= 0) frame(performance.now());
  });
  cv.addEventListener('mouseleave', function () { hov.p = -1; tip.style.display = 'none'; });
  requestAnimationFrame(frame);
})();
</script>
</body></html>
"""

OUT.write_text(HTML.replace("__DATA__", json.dumps(data, separators=(",", ":"))))
print("wrote", OUT, OUT.stat().st_size, "bytes", "fit: rate = %.2f + %.2f * mean" % (a, b))
