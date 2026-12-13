"use client";
import { useEffect, useRef, useState } from "react";

/* One interactable's "money shot": a single, lightly interactive chart (/p/<slug>/shot.html, drawn on a
   960x720 canvas that scales to the panel's width) on a soft tinted panel. The chart page's background is
   the panel colour (mist), so the two read as one surface. It only loads once the panel is near the viewport. */

export const InteractableFrame = ({ src, title }: { src: string; title: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);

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
      className="relative aspect-[4/3] rounded-2xl bg-mist ring-1 ring-hairline overflow-hidden shadow-[0_24px_60px_-32px_rgba(10,22,56,0.30)]"
    >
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
          className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
};

export default InteractableFrame;
