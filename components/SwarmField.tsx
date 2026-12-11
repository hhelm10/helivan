"use client";
import { useEffect, useRef } from "react";

/* Hero background: a drifting swarm of agents. Most wander on their own; a few small
   groups move together and are linked and ringed, like a monitor flagging them.
   Draws one still frame when the visitor prefers reduced motion. */
const GROUP_COLORS = ["#2a78d6", "#1baf7a", "#eda100"];

export const SwarmField = ({ className = "" }: { className?: string }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, t = 0;

    type A = { x: number; y: number; vx: number; vy: number; g: number; ox: number; oy: number };
    let agents: A[] = [];
    let centres: { x: number; y: number; a: number; s: number }[] = [];

    const seed = () => {
      const n = Math.round(Math.min(140, (w * h) / 9000));
      centres = GROUP_COLORS.map((_, i) => ({
        x: w * (0.2 + 0.3 * i) + (Math.random() - 0.5) * 80,
        y: h * (0.3 + 0.4 * Math.random()),
        a: Math.random() * Math.PI * 2,
        s: 0.25 + Math.random() * 0.15,
      }));
      agents = Array.from({ length: n }, (_, i) => {
        const g = i < GROUP_COLORS.length * 5 ? Math.floor(i / 5) : -1;
        return {
          x: Math.random() * w, y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
          g, ox: (Math.random() - 0.5) * 70, oy: (Math.random() - 0.5) * 70,
        };
      });
    };

    const resize = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };

    const step = () => {
      t += 1;
      for (const c of centres) {                       // groups wander as one
        c.a += (Math.random() - 0.5) * 0.08;
        c.x += Math.cos(c.a) * c.s; c.y += Math.sin(c.a) * c.s;
        if (c.x < 60 || c.x > w - 60) c.a = Math.PI - c.a;
        if (c.y < 60 || c.y > h - 60) c.a = -c.a;
      }
      for (const a of agents) {
        if (a.g >= 0) {
          const c = centres[a.g];
          a.vx += (c.x + a.ox - a.x) * 0.004; a.vy += (c.y + a.oy - a.y) * 0.004;
          a.vx *= 0.9; a.vy *= 0.9;
        } else {
          a.vx += (Math.random() - 0.5) * 0.05; a.vy += (Math.random() - 0.5) * 0.05;
          const sp = Math.hypot(a.vx, a.vy); if (sp > 0.5) { a.vx *= 0.5 / sp; a.vy *= 0.5 / sp; }
        }
        a.x += a.vx; a.y += a.vy;
        if (a.x < -10) a.x = w + 10; if (a.x > w + 10) a.x = -10;
        if (a.y < -10) a.y = h + 10; if (a.y > h + 10) a.y = -10;
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      // links inside each group
      GROUP_COLORS.forEach((col, g) => {
        const m = agents.filter((a) => a.g === g);
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
        for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) {
          ctx.beginPath(); ctx.moveTo(m[i].x, m[i].y); ctx.lineTo(m[j].x, m[j].y); ctx.stroke();
        }
        const c = centres[g], pulse = 1 + 0.06 * Math.sin(t / 30 + g);
        ctx.globalAlpha = 0.5; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(c.x, c.y, 62 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      });
      for (const a of agents) {
        ctx.globalAlpha = a.g >= 0 ? 0.9 : 0.35;
        ctx.fillStyle = a.g >= 0 ? GROUP_COLORS[a.g] : "#33507A";
        ctx.beginPath(); ctx.arc(a.x, a.y, a.g >= 0 ? 2.6 : 2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const loop = () => { step(); draw(); raf = requestAnimationFrame(loop); };

    resize();
    if (still) { for (let i = 0; i < 200; i++) step(); draw(); }
    else loop();

    const ro = new ResizeObserver(() => { resize(); if (still) draw(); });
    ro.observe(cv);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) loop();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
};

export default SwarmField;
