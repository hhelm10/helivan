"use client";
import { useEffect, useRef } from "react";

/* Hero background: a live multi-agent system.
   - Teams: an orchestrator (square) with workers in formation; tasks go out and results come back along its links.
   - Independent agents wander, leave short trails and message whoever is nearby.
   - One team is flagged by the monitor (dashed ring).
   - The cursor is a monitoring lens: agents near it move aside, and inside it their links and counts show.
     A click sends a ripple through the swarm, like an intervention.
   Draws one still frame when the visitor prefers reduced motion. */

const TEAM_COLORS = ["#2a78d6", "#1baf7a", "#4a3aa7", "#eda100"];
const FLAGGED = 3; // index of the team the monitor flags
const FREE = "#33507A";
const LENS_R = 150;
const MONO = "10.5px ui-monospace, SFMono-Regular, Menlo, monospace";

type Agent = {
  x: number; y: number; vx: number; vy: number;
  team: number; // -1 = independent
  hub: boolean;
  ang: number; rad: number; // formation slot around the team's hub
  trail: number[];
};
type Team = { x: number; y: number; a: number; s: number; rot: number; hub: Agent | null };
type Packet = { from: Agent; to: Agent; t: number; v: number; col: string };
type Ripple = { x: number; y: number; r: number; life: number };

export const SwarmField = ({ className = "" }: { className?: string }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, t = 0;
    let agents: Agent[] = [], teams: Team[] = [], packets: Packet[] = [], ripples: Ripple[] = [];
    // pointer, smoothed; lens fades in while the cursor is over the hero
    const ptr = { x: -1e4, y: -1e4, sx: -1e4, sy: -1e4, in: false, a: 0 };

    const seed = () => {
      const small = w < 700;
      const nTeams = small ? 3 : 4;
      teams = Array.from({ length: nTeams }, (_, i) => ({
        x: w * ((i + 0.5) / nTeams) + (Math.random() - 0.5) * 60,
        y: h * (0.25 + 0.5 * Math.random()),
        a: Math.random() * Math.PI * 2,
        s: 0.22 + Math.random() * 0.12,
        rot: (Math.random() < 0.5 ? -1 : 1) * (0.002 + Math.random() * 0.002),
        hub: null,
      }));
      agents = [];
      teams.forEach((tm, k) => {
        const n = 5 + Math.floor(Math.random() * 3);
        const hub: Agent = { x: tm.x, y: tm.y, vx: 0, vy: 0, team: k, hub: true, ang: 0, rad: 0, trail: [] };
        tm.hub = hub;
        agents.push(hub);
        for (let j = 0; j < n; j++)
          agents.push({
            x: tm.x + (Math.random() - 0.5) * 40, y: tm.y + (Math.random() - 0.5) * 40, vx: 0, vy: 0,
            team: k, hub: false, ang: (j / n) * Math.PI * 2, rad: 38 + Math.random() * 26, trail: [],
          });
      });
      const nFree = Math.round(Math.min(110, (w * h) / 11000));
      for (let i = 0; i < nFree; i++)
        agents.push({
          x: Math.random() * w, y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
          team: -1, hub: false, ang: 0, rad: 0, trail: [],
        });
      packets = []; ripples = [];
    };

    const resize = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      if (Math.abs(r.width - w) < 2 && Math.abs(r.height - h) < 2 && agents.length) return;
      w = r.width; h = r.height;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };

    const send = (from: Agent, to: Agent, col: string) => {
      if (packets.length < 60) packets.push({ from, to, t: 0, v: 0.012 + Math.random() * 0.01, col });
    };

    const step = () => {
      t += 1;
      ptr.sx += (ptr.x - ptr.sx) * 0.18; ptr.sy += (ptr.y - ptr.sy) * 0.18;
      ptr.a += ((ptr.in ? 1 : 0) - ptr.a) * 0.08;

      for (const tm of teams) {                          // each team wanders as one
        tm.a += (Math.random() - 0.5) * 0.06;
        tm.x += Math.cos(tm.a) * tm.s; tm.y += Math.sin(tm.a) * tm.s;
        if (tm.x < 80 || tm.x > w - 80) { tm.a = Math.PI - tm.a; tm.x = Math.max(80, Math.min(w - 80, tm.x)); }
        if (tm.y < 70 || tm.y > h - 70) { tm.a = -tm.a; tm.y = Math.max(70, Math.min(h - 70, tm.y)); }
      }

      for (const a of agents) {
        if (a.team >= 0) {                               // spring to its slot in the formation
          const tm = teams[a.team];
          a.ang += tm.rot;
          const tx = a.hub ? tm.x : tm.x + Math.cos(a.ang) * a.rad;
          const ty = a.hub ? tm.y : tm.y + Math.sin(a.ang) * a.rad;
          a.vx += (tx - a.x) * 0.01; a.vy += (ty - a.y) * 0.01;
          a.vx *= 0.86; a.vy *= 0.86;
        } else {
          a.vx += (Math.random() - 0.5) * 0.05; a.vy += (Math.random() - 0.5) * 0.05;
          const sp = Math.hypot(a.vx, a.vy);
          if (sp > 0.55) { a.vx *= 0.55 / sp; a.vy *= 0.55 / sp; }
        }
        // agents move aside for the monitor
        if (ptr.a > 0.05) {
          const dx = a.x - ptr.sx, dy = a.y - ptr.sy, d = Math.hypot(dx, dy);
          if (d < LENS_R * 0.75 && d > 0.01) {
            const f = (1 - d / (LENS_R * 0.75)) * 0.9 * ptr.a;
            a.vx += (dx / d) * f; a.vy += (dy / d) * f;
          }
        }
        for (const rp of ripples) {                      // a click's ripple pushes agents outward
          const dx = a.x - rp.x, dy = a.y - rp.y, d = Math.hypot(dx, dy);
          if (Math.abs(d - rp.r) < 14 && d > 0.01) {
            const f = 2.2 * rp.life;
            a.vx += (dx / d) * f; a.vy += (dy / d) * f;
          }
        }
        a.x += a.vx; a.y += a.vy;
        if (a.team < 0) {
          if (a.x < -10) a.x = w + 10; if (a.x > w + 10) a.x = -10;
          if (a.y < -10) a.y = h + 10; if (a.y > h + 10) a.y = -10;
          if (t % 4 === 0) {
            a.trail.push(a.x, a.y);
            if (a.trail.length > 20) a.trail.splice(0, 2);
            // wrapped around the edge: drop the trail so it doesn't streak across
            const n = a.trail.length;
            if (n >= 4 && Math.abs(a.trail[n - 1] - a.trail[n - 3]) + Math.abs(a.trail[n - 2] - a.trail[n - 4]) > 60) a.trail = [a.x, a.y];
          }
        }
      }

      for (const rp of ripples) { rp.r += 5; rp.life *= 0.965; }
      ripples = ripples.filter((rp) => rp.life > 0.05);

      // traffic: tasks out to workers and results back to the orchestrator
      if (Math.random() < 0.18) {
        const k = Math.floor(Math.random() * teams.length), hub = teams[k].hub!;
        const ws = agents.filter((a) => a.team === k && !a.hub);
        const wk = ws[Math.floor(Math.random() * ws.length)];
        if (wk) {
          if (Math.random() < 0.5) send(hub, wk, TEAM_COLORS[k]);
          else send(wk, hub, TEAM_COLORS[k]);
        }
      }
      // peer messages between nearby independent agents
      if (Math.random() < 0.12) {
        const a = agents[Math.floor(Math.random() * agents.length)];
        if (a.team < 0) {
          let best: Agent | null = null, bd = 120;
          for (const b of agents) {
            if (b === a || b.team >= 0) continue;
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < bd) { bd = d; best = b; }
          }
          if (best) send(a, best, FREE);
        }
      }
      for (const p of packets) p.t += p.v;
      packets = packets.filter((p) => p.t < 1);
    };

    const inLens = (a: { x: number; y: number }) => Math.hypot(a.x - ptr.sx, a.y - ptr.sy) < LENS_R;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const lens = ptr.a > 0.02;

      // trails of independent agents
      ctx.lineWidth = 1;
      for (const a of agents) {
        if (a.team >= 0 || a.trail.length < 4) continue;
        ctx.strokeStyle = FREE;
        ctx.globalAlpha = lens && inLens(a) ? 0.35 : 0.12;
        ctx.beginPath(); ctx.moveTo(a.trail[0], a.trail[1]);
        for (let i = 2; i < a.trail.length; i += 2) ctx.lineTo(a.trail[i], a.trail[i + 1]);
        ctx.lineTo(a.x, a.y); ctx.stroke();
      }

      // independent agents within reach of each other: faint links
      ctx.strokeStyle = FREE;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i]; if (a.team >= 0) continue;
        for (let j = i + 1; j < agents.length; j++) {
          const b = agents[j]; if (b.team >= 0) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > 90) continue;
          const seen = lens && inLens(a) && inLens(b);
          ctx.globalAlpha = (1 - d / 90) * (seen ? 0.55 * ptr.a + 0.08 : 0.08);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }

      // teams: orchestrator spokes, ring, label
      teams.forEach((tm, k) => {
        const col = TEAM_COLORS[k], hub = tm.hub!;
        const ws = agents.filter((a) => a.team === k && !a.hub);
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.3;
        for (const a of ws) { ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(a.x, a.y); ctx.stroke(); }
        ctx.globalAlpha = 0.14;
        for (let i = 0; i < ws.length; i++) {          // neighbours in the formation talk too
          const a = ws[i], b = ws[(i + 1) % ws.length];
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        const flagged = k === FLAGGED;
        const R = 78 + (flagged ? 4 * Math.sin(t / 25) : 0);
        ctx.globalAlpha = flagged ? 0.7 : 0.22;
        ctx.setLineDash(flagged ? [5, 5] : [2, 6]);
        ctx.lineDashOffset = -t * 0.3;
        ctx.beginPath(); ctx.arc(tm.x, tm.y, R, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = MONO; ctx.fillStyle = col; ctx.globalAlpha = flagged ? 0.85 : 0.45;
        ctx.textAlign = "center";
        ctx.fillText(flagged ? `flagged · coordinated · ${ws.length + 1}` : `team · ${ws.length + 1} agents`, tm.x, tm.y + R + 14);
      });

      // messages in flight
      for (const p of packets) {
        const x = p.from.x + (p.to.x - p.from.x) * p.t, y = p.from.y + (p.to.y - p.from.y) * p.t;
        ctx.fillStyle = p.col; ctx.globalAlpha = 0.9 * Math.sin(Math.PI * p.t) + 0.1;
        ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
      }

      // agents
      for (const a of agents) {
        const seen = lens && inLens(a);
        const col = a.team >= 0 ? TEAM_COLORS[a.team] : FREE;
        ctx.fillStyle = col;
        if (a.hub) {
          ctx.globalAlpha = 0.95;
          const s = seen ? 5.5 : 4.5;
          ctx.fillRect(a.x - s, a.y - s, s * 2, s * 2);
        } else {
          ctx.globalAlpha = a.team >= 0 ? 0.9 : seen ? 0.85 : 0.4;
          ctx.beginPath(); ctx.arc(a.x, a.y, (a.team >= 0 ? 2.8 : 2.1) + (seen ? 0.8 : 0), 0, Math.PI * 2); ctx.fill();
        }
      }

      // ripples
      for (const rp of ripples) {
        ctx.strokeStyle = "#33507A"; ctx.globalAlpha = rp.life * 0.4; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2); ctx.stroke();
      }

      // monitoring lens
      if (lens) {
        const n = agents.filter(inLens).length;
        const m = packets.filter((p) => inLens({ x: p.from.x + (p.to.x - p.from.x) * p.t, y: p.from.y + (p.to.y - p.from.y) * p.t })).length;
        ctx.strokeStyle = "#0A1638"; ctx.lineWidth = 1; ctx.globalAlpha = 0.35 * ptr.a;
        ctx.setLineDash([3, 4]); ctx.lineDashOffset = 0;
        ctx.beginPath(); ctx.arc(ptr.sx, ptr.sy, LENS_R, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        for (let q = 0; q < 4; q++) {                    // tick marks
          const an = (q * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(ptr.sx + Math.cos(an) * (LENS_R - 6), ptr.sy + Math.sin(an) * (LENS_R - 6));
          ctx.lineTo(ptr.sx + Math.cos(an) * (LENS_R + 6), ptr.sy + Math.sin(an) * (LENS_R + 6));
          ctx.stroke();
        }
        ctx.font = MONO; ctx.textAlign = "left"; ctx.fillStyle = "#0A1638"; ctx.globalAlpha = 0.6 * ptr.a;
        const lx = ptr.sx + LENS_R * 0.72, ly = ptr.sy + LENS_R * 0.72;
        ctx.fillText(`monitor · ${n} agents`, lx, ly);
        ctx.fillText(`${m} messages in flight`, lx, ly + 13);
      }
      ctx.globalAlpha = 1; ctx.textAlign = "left";
    };

    const loop = () => { step(); draw(); raf = requestAnimationFrame(loop); };

    // The canvas sits under the hero text, so listen on the window and map into the canvas.
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      ptr.in = e.pointerType !== "touch" && x >= 0 && y >= 0 && x <= r.width && y <= r.height;
      if (ptr.in) {
        if (ptr.sx < -1000) { ptr.sx = x; ptr.sy = y; }
        ptr.x = x; ptr.y = y;
      }
    };
    const onLeave = () => { ptr.in = false; };
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest?.("a,button,input,textarea,select,label")) return;
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return;
      ripples.push({ x, y, r: 0, life: 1 });
    };

    resize();
    if (still) { for (let i = 0; i < 240; i++) step(); draw(); }
    else {
      loop();
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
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
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
};

export default SwarmField;
