"use client";
import { useEffect, useRef, useState } from "react";

/* A live interactable inside a browser-style frame, shown as a highlight (?embed: main view and playback only).
   The page renders in a desktop-sized window (VW x VH) and is scaled down so the whole
   dashboard fits the frame; the demos size their dashboards to the window they get.
   On narrow screens the window is narrower and taller, so the demo uses its mobile layout.
   The iframe only loads once the frame is near the viewport. */
const VW = 1200, VH = 720;

export const InteractableFrame = ({
  src,
  href,
  domain,
  title,
}: {
  src: string;
  href: string;
  domain: string;
  title: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [fit, setFit] = useState({ vw: VW, vh: VH, s: 0.75, boxH: VH * 0.75 });
  const external = href.startsWith("http");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && (setNear(true), io.disconnect())),
      { rootMargin: "600px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const W = el.clientWidth;
      if (!W) return;
      const narrow = W < 720;
      const vw = narrow ? Math.round(W / 0.5) : VW;
      const vh = narrow ? Math.round(vw * 1.25) : VH;
      // fit the width, but never taller than most of the screen
      const maxH = Math.max(320, window.innerHeight * 0.82);
      const s = Math.min(W / vw, maxH / vh);
      setFit({ vw, vh, s, boxH: Math.round(vh * s) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, []);

  return (
    <div
      ref={ref}
      className="rounded-2xl border border-hairline bg-white shadow-[0_30px_80px_-30px_rgba(10,22,56,0.35)] overflow-hidden"
    >
      <div className="flex items-center gap-3 px-4 h-11 border-b border-hairline bg-mist/70">
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="w-2.5 h-2.5 rounded-full bg-hairline" />
          <i className="w-2.5 h-2.5 rounded-full bg-hairline" />
          <i className="w-2.5 h-2.5 rounded-full bg-hairline" />
        </span>
        <span className="flex-1 min-w-0 mx-auto max-w-md truncate text-center font-mono text-[12px] text-brand-muted bg-white border border-hairline rounded-md px-3 py-1">
          {domain}
        </span>
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
          className="shrink-0 inline-flex items-center gap-1 text-[12.5px] font-medium text-steel hover:text-midnight transition-colors"
        >
          open full page
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7" /><path d="M8 7h9v9" /></svg>
        </a>
      </div>
      <div ref={box} className="relative bg-mist overflow-hidden" style={{ height: fit.boxH }}>
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="font-mono text-[12px] text-brand-muted animate-pulse">loading {domain}…</span>
          </div>
        )}
        {near && (
          <iframe
            src={src}
            title={title}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            className={`absolute top-0 border-0 origin-top-left transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`}
            style={{
              width: fit.vw,
              height: fit.vh,
              left: `calc(50% - ${(fit.vw * fit.s) / 2}px)`,
              transform: `scale(${fit.s})`,
            }}
          />
        )}
      </div>
    </div>
  );
};

export default InteractableFrame;
