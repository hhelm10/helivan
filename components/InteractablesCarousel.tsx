"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { interactables } from "./interactables";
import { InteractableFrame } from "./InteractableFrame";

/* Homepage carousel of the live interactables: one slide per demo (text + live frame).
   Move with the tabs, the arrows, the arrow keys while the carousel is on screen, or by swiping
   over the text. Each demo loads when its slide is first shown and stays loaded. */

const pillarDot: Record<string, string> = {
  monitoring: "#2a78d6",
  "evaluation & detection": "#eda100",
  intervention: "#1baf7a",
};

export const InteractablesCarousel = () => {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const n = interactables.length;

  const go = useCallback((i: number) => {
    const t = track.current;
    if (!t) return;
    const k = (i + n) % n;
    t.scrollTo({ left: k * t.clientWidth, behavior: "smooth" });
  }, [n]);

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setActive(Math.round(t.scrollLeft / Math.max(1, t.clientWidth))));
    };
    t.addEventListener("scroll", onScroll, { passive: true });
    return () => { t.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const r = root.current?.getBoundingClientRect();
      if (!r || r.bottom < window.innerHeight * 0.3 || r.top > window.innerHeight * 0.7) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(active + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(active - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go]);

  const cur = interactables[active] ?? interactables[0];

  return (
    <div ref={root} className="relative">
      {/* soft glow in the active demo's colour */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[80%] h-[60%] rounded-full blur-[140px] opacity-20 transition-colors duration-700"
        style={{ background: cur.accent }}
      />

      {/* controls */}
      <div className="relative max-w-6xl mx-auto px-4 md:px-8 flex flex-wrap items-center gap-3 mb-8">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Interactables">
          {interactables.map((it, i) => (
            <button
              key={it.slug}
              role="tab"
              aria-selected={i === active}
              onClick={() => go(i)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${
                i === active ? "bg-midnight text-white" : "bg-white border border-hairline text-brand-muted hover:text-midnight"
              }`}
            >
              <i className="w-1.5 h-1.5 rounded-full" style={{ background: pillarDot[it.pillar] }} />
              {it.tab}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="font-mono text-[12px] text-brand-muted tabular-nums">
            {String(active + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
          </span>
          <button
            onClick={() => go(active - 1)}
            aria-label="Previous interactable"
            className="w-11 h-11 rounded-full border border-hairline bg-white text-midnight grid place-items-center hover:border-steel transition"
          >
            ←
          </button>
          <button
            onClick={() => go(active + 1)}
            aria-label="Next interactable"
            className="w-11 h-11 rounded-full border border-hairline bg-white text-midnight grid place-items-center hover:border-steel transition"
          >
            →
          </button>
        </div>
      </div>

      {/* slides */}
      <div
        ref={track}
        aria-roledescription="carousel"
        className="relative flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {interactables.map((it, i) => (
          <div
            key={it.slug}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${n}: ${it.title}`}
            aria-hidden={i !== active}
            className={`w-full shrink-0 snap-start px-4 md:px-8 transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}
          >
            <div className="max-w-6xl mx-auto">
              <div className="grid md:grid-cols-[1fr_1.15fr] gap-6 md:gap-14 mb-8 md:mb-10 items-end">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full bg-white border border-hairline px-3 py-1 mb-4 text-[11.5px] font-medium uppercase tracking-[0.12em] text-brand-muted">
                    <i className="w-1.5 h-1.5 rounded-full" style={{ background: pillarDot[it.pillar] }} />
                    {it.pillar}
                  </span>
                  <h3 className="font-grotesk text-3xl md:text-5xl font-semibold text-midnight leading-[1.05] tracking-tight">
                    {it.title}
                  </h3>
                  <p className="mt-4 text-brand-muted text-base md:text-lg leading-relaxed max-w-md">{it.why}</p>
                </div>
                <div>
                  <div className="text-[11.5px] uppercase tracking-[0.12em] text-brand-muted font-medium mb-2">what you&rsquo;re looking at</div>
                  <p className="text-midnight/90 text-base md:text-lg leading-relaxed">{it.looking}</p>
                  {it.try.length > 0 && (
                    <p className="mt-3 text-sm text-brand-muted">
                      <span className="font-medium text-steel">try: </span>
                      {it.try.join(" · ")}
                    </p>
                  )}
                </div>
              </div>
              <InteractableFrame src={it.embed} href={it.href} domain={it.domain} title={it.title} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default InteractablesCarousel;
