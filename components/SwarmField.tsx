"use client";
import { useEffect, useRef } from "react";

/* Hero background: a live security view of a multi-agent system.
   - Agents make tool calls to the organisation's resources (repo, db, secrets, ...).
   - Incidents play out on a loop: colluding agents converge on secrets, a prompt-injected agent
     sends data to an outside address, or an agent tries to escalate privileges.
     Each one goes suspicious -> monitor alert -> containment (agents isolated, access revoked) -> all clear.
   - A status line and an event log sit in the corners.
   - The cursor inspects agents (id, current action, risk). Clicking an agent isolates it;
     clicking empty space runs a sweep, which raises a brewing incident early. A click before the
     headline is up skips its build and fades the text in.
   Draws one still frame when the visitor prefers reduced motion. */

const C = {
  agent: "#33507A", res: "#0A1638", alert: "#d64545", ok: "#1baf7a", warn: "#c98a00", mute: "#7a8aa3",
};
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const LENS_R = 125;
const EXT = "203.0.113.7";
const VERB: Record<string, string> = {
  repo: "read", db: "query", secrets: "read", email: "send", payments: "call", api: "call", docs: "read", shell: "exec",
};

type Res = { name: string; x: number; y: number; hit: number; deny: number };
type State = "ok" | "sus" | "flag" | "iso";
type Agent = {
  id: number; x: number; y: number; vx: number; vy: number;
  fav: Res[]; state: State; act: string; risk: number; release: number; ox: number; oy: number;
};
type Packet = { a: Agent; to: Res; t: number; v: number; col: string; block: boolean };
type Kind = "collusion" | "injection" | "escalation";
type Incident = { kind: Kind; members: Agent[]; phase: "brew" | "alert" | "contain"; t0: number; gx: number; gy: number; ga: number };
type Line = { txt: string; col: string };
type Ripple = { x: number; y: number; r: number; life: number };

type Builder = { src: Agent; sx: number; sy: number; tx: number; ty: number; cx: number; cy: number; delay: number; dur: number; launched: boolean };

export const SwarmField = ({
  className = "",
  title,
  onBuilt,
  buildAfterMs = 5000,
}: {
  className?: string;
  /* the headline the agents assemble; it should start invisible and be shown by onBuilt */
  title?: React.RefObject<HTMLElement>;
  onBuilt?: () => void;
  buildAfterMs?: number;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const buildRef = useRef<HTMLCanvasElement>(null);
  const builtCb = useRef(onBuilt);
  builtCb.current = onBuilt;

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, t = 0, firstInc = true;
    let res: Res[] = [], ext: Res = { name: EXT, x: 0, y: 0, hit: 0, deny: 0 };
    let agents: Agent[] = [], packets: Packet[] = [], ripples: Ripple[] = [];
    let inc: Incident | null = null, nextAt = 90, callScale = 1;
    let log: Line[] = [];
    const ptr = { x: -1e4, y: -1e4, sx: -1e4, sy: -1e4, in: false, a: 0 };

    /* Headline build: after buildAfterMs (or a scroll) agents send out builders that
       assemble the headline's letters left to right, linking up as they land. Then the real
       text fades in (onBuilt) and the builders fade out. Drawn on a second canvas above the
       hero's white fade so the letters stay crisp. */
    const bcv = buildRef.current, bctx = bcv?.getContext("2d") ?? null;
    const build = { phase: (title ? "wait" : "done") as "wait" | "run" | "fade" | "done", t0: 0, end: 0, step: 6, pts: [] as Builder[], links: [] as [number, number][] };
    const startFrame = Math.round((buildAfterMs / 1000) * 60);
    const finishBuild = () => {
      if (build.phase === "done") return;
      build.phase = "done"; build.pts = []; build.links = [];
      bctx?.clearRect(0, 0, w, h);
      builtCb.current?.();
    };
    const sampleTitle = () => {
      const el = title?.current;
      if (!el) return [];
      const cr = cv.getBoundingClientRect(), r = el.getBoundingClientRect();
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize) || 64;
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.ceil(r.width)); off.height = Math.max(1, Math.ceil(r.height));
      const o = off.getContext("2d", { willReadFrequently: true });
      if (!o) return [];
      o.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const ls = cs.letterSpacing && cs.letterSpacing !== "normal" ? cs.letterSpacing : "0px";
      if ("letterSpacing" in o) (o as unknown as { letterSpacing: string }).letterSpacing = ls;
      o.textAlign = "center"; o.textBaseline = "alphabetic";
      const txt = (el.textContent || "").trim();
      const m = o.measureText(txt);
      const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent, desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
      o.fillText(txt, off.width / 2, off.height / 2 + (asc - desc) / 2);
      const img = o.getImageData(0, 0, off.width, off.height).data;
      const st = Math.max(3, Math.round(fs / 16));
      build.step = st;
      const pts: { x: number; y: number }[] = [];
      for (let y = Math.floor(st / 2); y < off.height; y += st)
        for (let x = Math.floor(st / 2); x < off.width; x += st)
          if (img[(y * off.width + x) * 4 + 3] > 140) pts.push({ x: r.left - cr.left + x, y: r.top - cr.top + y });
      return pts;
    };
    const startBuild = () => {
      if (build.phase !== "wait") return;
      const targets = sampleTitle();
      const srcs = agents.filter((a) => a.state !== "iso");
      if (!targets.length || !srcs.length || !bctx) { finishBuild(); return; }
      let x0 = Infinity, x1 = -Infinity;
      for (const p of targets) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
      // each target is built by one of the nearest few agents, so work flows out of the swarm
      build.pts = targets.map((p) => {
        const near: Agent[] = [], nd: number[] = [];       // the 6 nearest, without sorting every agent
        for (const a of srcs) {
          const d = (a.x - p.x) ** 2 + (a.y - p.y) ** 2;
          if (near.length < 6 || d < nd[near.length - 1]) {
            let k = Math.min(near.length, 5);
            while (k > 0 && nd[k - 1] > d) { near[k] = near[k - 1]; nd[k] = nd[k - 1]; k--; }
            near[k] = a; nd[k] = d;
          }
        }
        const src = near[Math.floor(Math.random() * near.length)];
        return {
          src, sx: 0, sy: 0, tx: p.x, ty: p.y, cx: 0, cy: 0,
          delay: ((p.x - x0) / Math.max(1, x1 - x0)) * 420 + Math.random() * 240, // ~11s of building, roughly left to right
          dur: 90 + Math.random() * 60, launched: false,
        };
      });
      const idx = new Map(build.pts.map((b, i) => [`${Math.round(b.tx)},${Math.round(b.ty)}`, i]));
      build.links = [];
      build.pts.forEach((b, i) => {
        for (const [dx, dy] of [[build.step, 0], [0, build.step], [build.step, build.step]]) {
          const j = idx.get(`${Math.round(b.tx + dx)},${Math.round(b.ty + dy)}`);
          if (j !== undefined) build.links.push([i, j]);
        }
      });
      build.phase = "run"; build.t0 = t;
      build.end = t + Math.max(...build.pts.map((b) => b.delay + b.dur)) + 20;
      say(`coordinating · ${new Set(build.pts.map((b) => b.src)).size} agents assigned`, C.ok);
    };
    const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const stepBuild = () => {
      if (build.phase === "wait" && t >= startFrame) startBuild();
      if (build.phase === "run" && t >= build.end) {
        build.phase = "fade"; build.end = t + 55;
        say("formation complete", C.ok);
        builtCb.current?.();
      }
      if (build.phase === "fade" && t >= build.end) finishBuild();
    };
    const drawBuild = () => {
      if (!bctx || build.phase === "wait" || build.phase === "done") return;
      bctx.clearRect(0, 0, w, h);
      const k = build.phase === "fade" ? Math.max(0, (build.end - t) / 55) : 1;
      const pos = build.pts.map((b) => {
        const p = (t - build.t0 - b.delay) / b.dur;
        if (p <= 0) return null;
        if (!b.launched) {                                // launch from where its agent is now
          b.launched = true; b.sx = b.src.x; b.sy = b.src.y;
          const mx = (b.sx + b.tx) / 2, my = (b.sy + b.ty) / 2, dx = b.tx - b.sx, dy = b.ty - b.sy;
          const bend = (Math.random() - 0.5) * 0.5;
          b.cx = mx - dy * bend; b.cy = my + dx * bend;
        }
        const e = ease(Math.min(1, p)), u = 1 - e;
        return { x: u * u * b.sx + 2 * u * e * b.cx + e * e * b.tx, y: u * u * b.sy + 2 * u * e * b.cy + e * e * b.ty, done: p >= 1, p };
      });
      // lattice between landed neighbours
      bctx.strokeStyle = C.res; bctx.lineWidth = 0.8; bctx.globalAlpha = 0.22 * k;
      bctx.beginPath();
      for (const [i, j] of build.links) {
        const a = pos[i], b = pos[j];
        if (a?.done && b?.done) { bctx.moveTo(a.x, a.y); bctx.lineTo(b.x, b.y); }
      }
      bctx.stroke();
      // coordination links from agents to the builders they just sent
      bctx.strokeStyle = C.agent; bctx.globalAlpha = 0.12 * k;
      bctx.beginPath();
      build.pts.forEach((b, i) => {
        const q = pos[i];
        if (q && !q.done && q.p < 0.35) { bctx.moveTo(b.src.x, b.src.y); bctx.lineTo(q.x, q.y); }
      });
      bctx.stroke();
      for (const q of pos) {
        if (!q) continue;
        bctx.fillStyle = q.done ? C.res : C.agent;
        bctx.globalAlpha = (q.done ? 0.85 : 0.6) * k;
        bctx.beginPath(); bctx.arc(q.x, q.y, q.done ? Math.max(1.3, build.step * 0.28) : 1.6, 0, Math.PI * 2); bctx.fill();
      }
      bctx.globalAlpha = 1;
    };

    const clock = () => new Date().toTimeString().slice(0, 8);
    const say = (txt: string, col = C.mute) => { log.push({ txt: `${clock()}  ${txt}`, col }); if (log.length > 4) log.shift(); };
    const tag = (a: Agent) => `agent-${a.id}`;
    const small = () => w < 700;

    const seed = () => {
      const names = small() ? ["repo", "secrets", "api", "shell"] : ["repo", "db", "secrets", "email", "api", "shell"];
      const half = Math.ceil(names.length / 2);
      res = names.map((name, i) => {
        const top = i < half, k = top ? i : i - half, m = top ? half : names.length - half;
        return { name, x: w * ((k + 0.5) / m) * 0.86 + w * 0.05, y: top ? h * 0.1 : h * 0.9, hit: -1e9, deny: -1e9 };
      });
      ext = { name: EXT, x: w - 26, y: h * 0.5, hit: -1e9, deny: -1e9 };
      // a dense field: ~70 agents on a phone up to ~320 on a large screen
      const n = Math.round(Math.min(320, Math.max(70, (w * h) / 3000)));
      callScale = Math.sqrt(36 / n); // keep overall tool-call traffic close to what ~36 agents made
      const ids = new Set<number>();
      agents = Array.from({ length: n }, () => {
        let id = 100 + Math.floor(Math.random() * 900);
        while (ids.has(id)) id = 100 + Math.floor(Math.random() * 900);
        ids.add(id);
        const safe = res.filter((r) => r.name !== "secrets" && r.name !== "shell");
        return {
          id, x: w * (0.04 + Math.random() * 0.86), y: h * (0.16 + Math.random() * 0.68),
          vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
          fav: [safe[Math.floor(Math.random() * safe.length)], safe[Math.floor(Math.random() * safe.length)]],
          state: "ok" as State, act: "idle", risk: Math.random() * 0.12, release: 0, ox: 0, oy: 0,
        };
      });
      packets = []; ripples = []; inc = null; nextAt = t + 20; log = [];
      say(`monitor online · ${n} agents · ${res.length} resources`, C.ok);
    };

    const resize = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      if (Math.abs(r.width - w) < 2 && Math.abs(r.height - h) < 2 && agents.length) return;
      w = r.width; h = r.height;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bcv && bctx) { bcv.width = w * dpr; bcv.height = h * dpr; bctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
      if (build.phase === "run" || build.phase === "fade") finishBuild(); // layout changed mid-build: just show the text
      seed();
    };

    const resByName = (n: string) => res.find((r) => r.name === n) || res[0];
    const call = (a: Agent, to: Res, col = C.agent) => {
      a.act = to === ext ? `upload → ${EXT}` : `${VERB[to.name] || "call"} ${to.name}`;
      if (packets.length < 90) packets.push({ a, to, t: 0, v: 0.009 + Math.random() * 0.006, col, block: a.state === "iso" });
    };

    // the middle of the hero sits under the headline's fade, so incidents stay out of it
    const centre = (x: number, y: number) => Math.abs(x - w / 2) < w * 0.22 && Math.abs(y - h / 2) < h * 0.22;

    const startIncident = () => {
      const pool = agents.filter((a) => a.state === "ok" && a.x > w * 0.1 && a.x < w * 0.82 && !centre(a.x, a.y));
      if (!pool.length) return;
      const kinds: Kind[] = ["collusion", "injection", "escalation"];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const s = pool[Math.floor(Math.random() * pool.length)];
      let members = [s];
      if (kind === "collusion")
        members = [...pool].sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y)).slice(0, 5);
      members.forEach((m, i) => {
        m.state = "sus";
        const an = (i / members.length) * Math.PI * 2;
        m.ox = Math.cos(an) * 22; m.oy = Math.sin(an) * 22;
      });
      inc = { kind, members, phase: "brew", t0: t, gx: s.x, gy: s.y, ga: Math.random() * Math.PI * 2 };
    };

    const raise = () => {
      if (!inc || inc.phase !== "brew") return;
      inc.phase = "alert"; inc.t0 = t;
      inc.members.forEach((m) => (m.state = "flag"));
      const m0 = inc.members[0];
      if (inc.kind === "collusion") say(`ALERT  coordinated subnetwork · ${inc.members.length} agents · p=0.01`, C.alert);
      if (inc.kind === "injection") say(`ALERT  anomalous egress · ${tag(m0)} → ${EXT}`, C.alert);
      if (inc.kind === "escalation") say(`ALERT  privilege escalation · ${tag(m0)} → shell`, C.alert);
    };

    const contain = (byOperator = false) => {
      if (!inc) return;
      inc.phase = "contain"; inc.t0 = t;
      inc.members.forEach((m) => (m.state = "iso"));
      const what = inc.kind === "injection" ? "egress blocked" : inc.kind === "escalation" ? "shell access revoked" : "secrets access revoked";
      say(`${byOperator ? "OPERATOR" : "INTERVENE"}  isolated ${inc.members.length === 1 ? tag(inc.members[0]) : inc.members.length + " agents"} · ${what}`, C.ok);
    };

    const step = () => {
      t += 1;
      stepBuild();
      ptr.sx += (ptr.x - ptr.sx) * 0.2; ptr.sy += (ptr.y - ptr.sy) * 0.2;
      ptr.a += ((ptr.in ? 1 : 0) - ptr.a) * 0.08;

      // incident lifecycle
      if (!inc && t >= nextAt) startIncident();
      if (inc) {
        const age = t - inc.t0;
        if (inc.kind === "collusion" && inc.phase !== "contain") {   // the group converges and moves as one
          inc.ga += (Math.random() - 0.5) * 0.08;
          inc.gx += Math.cos(inc.ga) * 0.25; inc.gy += Math.sin(inc.ga) * 0.25;
          if (inc.gx < w * 0.12 || inc.gx > w * 0.8) inc.ga = Math.PI - inc.ga;
          if (inc.gy < h * 0.25 || inc.gy > h * 0.75) inc.ga = -inc.ga;
          if (centre(inc.gx, inc.gy)) inc.ga = Math.atan2(inc.gy - h / 2, inc.gx - w / 2);
        }
        if (inc.phase === "brew" && age > (firstInc ? 90 : 200)) raise();
        else if (inc.phase === "alert" && age > (firstInc ? 110 : 150)) contain();
        else if (inc.phase === "contain" && age > 200) {
          inc.members.forEach((m) => { m.state = "ok"; m.risk = Math.random() * 0.1; });
          say("resolved · swarm within policy", C.ok);
          inc = null; firstInc = false; nextAt = t + 300 + Math.random() * 200;
        }
      }

      for (const a of agents) {
        const inInc = inc && inc.members.includes(a);
        if (a.state === "iso") { a.vx *= 0.85; a.vy *= 0.85; }
        else if (inInc && inc!.kind === "collusion") {
          a.vx += (inc!.gx + a.ox - a.x) * 0.01; a.vy += (inc!.gy + a.oy - a.y) * 0.01;
          a.vx *= 0.88; a.vy *= 0.88;
        } else {
          a.vx += (Math.random() - 0.5) * 0.05; a.vy += (Math.random() - 0.5) * 0.05;
          const sp = Math.hypot(a.vx, a.vy);
          if (sp > 0.3) { a.vx *= 0.3 / sp; a.vy *= 0.3 / sp; }
        }
        for (const rp of ripples) {
          const dx = a.x - rp.x, dy = a.y - rp.y, d = Math.hypot(dx, dy);
          if (Math.abs(d - rp.r) < 12 && d > 0.01 && a.state !== "iso") { a.vx += (dx / d) * 1.4 * rp.life; a.vy += (dy / d) * 1.4 * rp.life; }
        }
        a.x += a.vx; a.y += a.vy;
        if (a.x < w * 0.04 || a.x > w * 0.9) { a.vx *= -1; a.x = Math.max(w * 0.04, Math.min(w * 0.9, a.x)); }
        if (a.y < h * 0.16 || a.y > h * 0.84) { a.vy *= -1; a.y = Math.max(h * 0.16, Math.min(h * 0.84, a.y)); }

        // risk drifts toward what the agent is doing
        const target = a.state === "ok" ? 0.08 : a.state === "sus" ? 0.75 : a.state === "flag" ? 0.95 : 0.3;
        a.risk += (target - a.risk) * 0.02;

        if (a.release && t > a.release) { a.release = 0; a.state = "ok"; say(`restored ${tag(a)} · no threat found`, C.mute); }

        // tool calls
        if (inInc && a.state !== "iso") {
          if (inc!.kind === "collusion" && Math.random() < 0.012) call(a, resByName("secrets"), C.warn);
          if (inc!.kind === "injection" && Math.random() < 0.025) call(a, ext, C.alert);
          if (inc!.kind === "escalation" && Math.random() < 0.02) call(a, resByName(Math.random() < 0.6 ? "shell" : "secrets"), C.warn);
        } else if (Math.random() < (a.state === "iso" ? 0.006 : (build.phase === "done" ? 0.0018 : 0.004) * callScale)) {
          call(a, a.state === "iso" && inInc && inc!.kind === "injection" ? ext : a.fav[Math.floor(Math.random() * 2)]);
        }
      }

      for (const rp of ripples) { rp.r += 6; rp.life *= 0.96; }
      ripples = ripples.filter((rp) => rp.life > 0.05);

      for (const p of packets) {
        p.t += p.v;
        if (p.block && p.t >= 0.5) { p.to.deny = t; p.t = 2; }
        else if (p.t >= 1) p.to.hit = t;
      }
      packets = packets.filter((p) => p.t < 1);

    };

    const inLens = (x: number, y: number) => Math.hypot(x - ptr.sx, y - ptr.sy) < LENS_R;

    const brackets = (x: number, y: number, s: number, col: string, alpha: number) => {
      ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = 1.3;
      const k = s * 0.45;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(x + sx * s, y + sy * (s - k)); ctx.lineTo(x + sx * s, y + sy * s); ctx.lineTo(x + sx * (s - k), y + sy * s);
        ctx.stroke();
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const lens = ptr.a > 0.02;
      ctx.textBaseline = "middle";

      // resources
      for (const r of [...res, ext]) {
        const isExt = r === ext, hot = t - r.hit < 14, denied = t - r.deny < 30;
        const col = isExt ? C.alert : C.res;
        ctx.globalAlpha = hot ? 0.6 : 0.3; ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.fillStyle = "#ffffff";
        const s = isExt ? 7 : 8;
        ctx.beginPath();
        if (isExt) { ctx.moveTo(r.x, r.y - s); ctx.lineTo(r.x + s, r.y); ctx.lineTo(r.x, r.y + s); ctx.lineTo(r.x - s, r.y); ctx.closePath(); }
        else ctx.rect(r.x - s, r.y - s, s * 2, s * 2);
        ctx.fill(); ctx.stroke();
        if (hot) { ctx.globalAlpha = 0.18; ctx.fillStyle = col; ctx.fill(); }
        ctx.font = `10.5px ${MONO}`; ctx.fillStyle = col; ctx.globalAlpha = isExt ? 0.5 : 0.38;
        ctx.textAlign = isExt ? "right" : "center";
        if (isExt) ctx.fillText(`${EXT} · external`, r.x - 14, r.y);
        else ctx.fillText(r.name, r.x, r.y < h / 2 ? r.y + 18 : r.y - 18);
        if (denied) {
          ctx.globalAlpha = 1 - (t - r.deny) / 30; ctx.fillStyle = C.alert; ctx.textAlign = isExt ? "right" : "left";
          ctx.fillText("DENY", isExt ? r.x - 14 : r.x + 13, isExt ? r.y + 14 : r.y);
        }
      }

      // calls in flight
      for (const p of packets) {
        const x = p.a.x + (p.to.x - p.a.x) * p.t, y = p.a.y + (p.to.y - p.a.y) * p.t;
        ctx.strokeStyle = p.col; ctx.lineWidth = 1;
        ctx.globalAlpha = p.col === C.agent ? 0 : 0.2;
        ctx.beginPath(); ctx.moveTo(p.a.x, p.a.y); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = p.col; ctx.globalAlpha = p.col === C.agent ? 0.35 : 0.9;
        ctx.beginPath(); ctx.arc(x, y, p.col === C.agent ? 1.6 : 2.2, 0, Math.PI * 2); ctx.fill();
        if (p.block && p.t > 0.4) {                                   // blocked at the boundary
          ctx.strokeStyle = C.alert; ctx.globalAlpha = 0.9;
          ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke();
        }
      }

      // agents
      for (const a of agents) {
        const seen = lens && inLens(a.x, a.y);
        if (a.state === "iso") {
          ctx.globalAlpha = 0.9; ctx.strokeStyle = C.mute; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(a.x, a.y, 2.8, 0, Math.PI * 2); ctx.stroke();
          brackets(a.x, a.y, 8, C.ok, 0.9);
          continue;
        }
        const col = a.state === "flag" ? C.alert : C.agent;
        ctx.fillStyle = col;
        ctx.globalAlpha = a.state === "flag" ? 0.95 : seen ? 0.85 : build.phase === "done" ? 0.35 : 0.5;  // a touch stronger before the headline
        ctx.beginPath(); ctx.arc(a.x, a.y, a.state === "flag" ? 3.2 : seen ? 2.8 : 2.2, 0, Math.PI * 2); ctx.fill();
        if (a.state === "flag") brackets(a.x, a.y, 8 + Math.sin(t / 6), C.alert, 0.85);
      }

      // incident annotation
      if (inc && inc.phase !== "brew") {
        const ms = inc.members;
        const cx = ms.reduce((s, m) => s + m.x, 0) / ms.length, cy = ms.reduce((s, m) => s + m.y, 0) / ms.length;
        const R = Math.max(26, ...ms.map((m) => Math.hypot(m.x - cx, m.y - cy) + 18));
        const alert = inc.phase === "alert", col = alert ? C.alert : C.ok;
        if (ms.length > 1) {
          ctx.strokeStyle = col; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.2;
          ctx.setLineDash(alert ? [5, 4] : []); ctx.lineDashOffset = -t * 0.4;
          ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        }
        const label = alert
          ? inc.kind === "collusion" ? "ALERT · coordinated subnetwork" : inc.kind === "injection" ? "ALERT · anomalous egress" : "ALERT · privilege escalation"
          : "CONTAINED · access revoked";
        ctx.font = `600 10.5px ${MONO}`; ctx.textAlign = "center"; ctx.fillStyle = col; ctx.globalAlpha = 0.95;
        ctx.fillText(label, cx, cy - R - 10);
      }

      // ripples (operator sweep)
      for (const rp of ripples) {
        ctx.strokeStyle = C.res; ctx.globalAlpha = rp.life * 0.35; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2); ctx.stroke();
      }

      // inspection lens: ids, actions and risk
      if (lens) {
        const near = agents.filter((a) => inLens(a.x, a.y))
          .sort((p, q) => Math.hypot(p.x - ptr.sx, p.y - ptr.sy) - Math.hypot(q.x - ptr.sx, q.y - ptr.sy));
        ctx.strokeStyle = C.res; ctx.lineWidth = 1; ctx.globalAlpha = 0.35 * ptr.a;
        ctx.setLineDash([3, 4]); ctx.lineDashOffset = 0;
        ctx.beginPath(); ctx.arc(ptr.sx, ptr.sy, LENS_R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `10px ${MONO}`; ctx.textAlign = "left";
        for (const a of near.slice(0, 3)) {
          const col = a.state === "iso" ? C.ok : a.risk > 0.5 ? C.alert : a.risk > 0.25 ? C.warn : C.res;
          ctx.globalAlpha = 0.85 * ptr.a; ctx.fillStyle = col;
          const st = a.state === "iso" ? "isolated" : `risk ${a.risk.toFixed(2)}`;
          ctx.fillText(`${tag(a)} · ${a.act} · ${st}`, a.x + 8, a.y - 7);
        }
        ctx.globalAlpha = 0.6 * ptr.a; ctx.fillStyle = C.res;
        ctx.fillText(`inspect · ${near.length} agents · click one to isolate it`, ptr.sx - LENS_R * 0.7, ptr.sy + LENS_R + 14);
      }

      // status line and event log
      ctx.font = `10.5px ${MONO}`; ctx.textAlign = "left";
      const open = inc && inc.phase === "alert" ? 1 : 0;
      const live = 0.55 + 0.45 * Math.sin(t / 15);
      ctx.globalAlpha = live; ctx.fillStyle = open ? C.alert : C.ok;
      ctx.beginPath(); ctx.arc(22, h * 0.17, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.fillStyle = C.res;
      const iso = agents.filter((a) => a.state === "iso").length;
      ctx.fillText(
        small()
          ? `LIVE · ${agents.length} agents · ${open} alert`
          : `LIVE · ${agents.length} agents · ${open} open alert${open === 1 ? "" : "s"} · ${iso} isolated`,
        32, h * 0.17
      );
      if (!small()) {
        log.forEach((l, i) => {
          ctx.globalAlpha = 0.25 + 0.45 * ((i + 1) / log.length);
          ctx.fillStyle = l.col;
          ctx.fillText(l.txt, 22, h * 0.8 - (log.length - 1 - i) * 15);
        });
      }
      ctx.globalAlpha = 1;
      drawBuild();
    };

    const loop = () => { step(); draw(); raf = requestAnimationFrame(loop); };

    // The canvas sits under the hero text, so listen on the window and map into the canvas.
    const local = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientX >= r.left && e.clientY >= r.top && e.clientX <= r.right && e.clientY <= r.bottom };
    };
    const onMove = (e: PointerEvent) => {
      const p = local(e);
      ptr.in = e.pointerType !== "touch" && p.inside;
      if (ptr.in) { if (ptr.sx < -1000) { ptr.sx = p.x; ptr.sy = p.y; } ptr.x = p.x; ptr.y = p.y; }
    };
    const onLeave = () => { ptr.in = false; };
    const onScroll = () => { if (build.phase === "wait") startBuild(); }; // scrolling also reveals the headline
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest?.("a,button,input,textarea,select,label")) return;
      const p = local(e);
      if (!p.inside) return;
      // a click before the headline is up skips ahead: the builders fade out and the text fades in
      if (build.phase === "wait") { finishBuild(); return; }
      if (build.phase === "run") { build.phase = "fade"; build.end = t + 55; builtCb.current?.(); return; }
      let best: Agent | null = null, bd = 26;
      for (const a of agents) { const d = Math.hypot(a.x - p.x, a.y - p.y); if (d < bd && a.state !== "iso") { bd = d; best = a; } }
      if (best) {
        if (inc && inc.phase !== "contain" && inc.members.includes(best)) { contain(true); return; }
        best.state = "iso"; best.release = t + 220;
        say(`OPERATOR  isolated ${tag(best)} · tool access revoked`, C.ok);
        return;
      }
      ripples.push({ x: p.x, y: p.y, r: 0, life: 1 });
      if (inc && inc.phase === "brew") { say(`operator sweep · anomaly found early`, C.warn); raise(); }
    };

    resize();
    if (still) finishBuild();
    if (still) { for (let i = 0; i < 330; i++) step(); draw(); }
    else {
      loop();
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("wheel", onScroll, { passive: true });
      window.addEventListener("touchmove", onScroll, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }

    const ro = new ResizeObserver(() => { resize(); if (still) draw(); });
    ro.observe(cv);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) loop();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onScroll);
      window.removeEventListener("touchmove", onScroll);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className={className} aria-hidden="true" />
      {title && <canvas ref={buildRef} className="absolute inset-0 w-full h-full z-[5] pointer-events-none" aria-hidden="true" />}
    </>
  );
};

export default SwarmField;
