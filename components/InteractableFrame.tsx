"use client";
import { useEffect, useRef, useState } from "react";

/* One interactable's "money shot": a single, lightly interactive chart (/p/<slug>/shot.html, drawn on a
   1200x720 canvas that scales to the frame's width) inside a browser-style frame. The full demo opens from
   the address bar. The chart only loads once the frame is near the viewport. */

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
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);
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
          open full demo
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7" /><path d="M8 7h9v9" /></svg>
        </a>
      </div>
      <div className="relative bg-white aspect-[5/3]">
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="font-mono text-[12px] text-brand-muted animate-pulse">loading…</span>
          </div>
        )}
        {near && (
          <iframe
            src={src}
            title={title}
            loading="lazy"
            scrolling="no"
            onLoad={() => setLoaded(true)}
            className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        )}
      </div>
    </div>
  );
};

export default InteractableFrame;
