"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { interactables } from "./interactables";
import { InteractableFrame } from "./InteractableFrame";

/* Slide text may link sources inline as [text](url); external links open in a new tab. */
const Linked = ({ text }: { text: string }) => (
  <>
    {text.split(/(\[[^\]]+\]\([^)\s]+\))/g).map((part, i) => {
      const m = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (!m) return part;
      const ext = /^https?:/.test(m[2]);
      return (
        <a
          key={i}
          href={m[2]}
          {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="text-midnight underline decoration-steel-tint decoration-1 underline-offset-[3px] hover:decoration-steel transition-colors"
        >
          {m[1]}
        </a>
      );
    })}
  </>
);

/* Homepage carousel of the live interactables: one slide per demo (text + live frame).
   Move with the tabs, the arrows, the arrow keys while the carousel is on screen, or by swiping
   over the text. Each demo loads when its slide is first shown and stays loaded. */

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
      <div className="relative site-container flex flex-wrap items-center gap-3 mb-6 md:mb-8">
        <div className="min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            className="inline-flex items-center gap-1 rounded-full border border-hairline bg-mist p-1"
            role="tablist"
            aria-label="Interactables"
          >
            {interactables.map((it, i) => {
              const on = i === active;
              return (
                <button
                  key={it.slug}
                  role="tab"
                  aria-selected={on}
                  onClick={() => go(i)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-medium transition-all duration-300 ${
                    on
                      ? "bg-white text-midnight shadow-[0_1px_2px_rgba(10,22,56,0.08),0_6px_16px_-6px_rgba(10,22,56,0.22)]"
                      : "text-brand-muted hover:text-midnight hover:bg-white/60"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full transition-all duration-300 ${on ? "scale-100" : "scale-75 opacity-50"}`}
                    style={{ background: it.accent, boxShadow: on ? `0 0 0 3px ${it.accent}26` : "none" }}
                  />
                  {it.tab}
                </button>
              );
            })}
          </div>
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
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            onClick={() => go(active + 1)}
            aria-label="Next interactable"
            className="w-11 h-11 rounded-full border border-hairline bg-white text-midnight grid place-items-center hover:border-steel transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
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
            className={`w-full shrink-0 snap-start transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}
          >
            <div className="site-container">
              <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8 md:gap-14 items-center">
                {/* the story */}
                <div className="min-w-0">
                  <h3 className="font-grotesk text-3xl md:text-4xl short:text-3xl font-semibold text-midnight leading-[1.1] tracking-tight">
                    {it.title}
                  </h3>
                  <p className="mt-4 short:mt-3 text-brand-muted text-base md:text-lg short:text-base leading-relaxed"><Linked text={it.why} /></p>
                  <a
                    href={it.href}
                    className="group mt-8 md:mt-10 short:mt-6 inline-flex items-center gap-3 rounded-full bg-white pl-5 pr-1.5 py-1.5 text-[14px] font-medium text-midnight ring-1 ring-hairline shadow-[0_1px_2px_rgba(10,22,56,0.06),0_10px_24px_-14px_rgba(10,22,56,0.35)] hover:ring-steel-tint hover:shadow-[0_1px_2px_rgba(10,22,56,0.08),0_14px_30px_-14px_rgba(10,22,56,0.45)] transition-all duration-300"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: it.accent, boxShadow: `0 0 0 3px ${it.accent}26` }} aria-hidden="true" />
                    open demo
                    <span className="grid place-items-center w-8 h-8 rounded-full bg-midnight text-white transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8" /></svg>
                    </span>
                  </a>
                </div>
                {/* the money shot */}
                {/* capped by screen height so the whole slide fits on screen after clicking "explore" */}
                <figure className="min-w-0 m-0 w-full md:max-w-[calc((100svh-320px)*4/3)] short:max-w-[calc((100svh-330px)*4/3)] md:justify-self-end">
                  <InteractableFrame src={it.embed} title={it.title} />
                  <figcaption className="mt-4 short:mt-3 text-sm short:text-[13px] text-brand-muted leading-relaxed short:leading-snug">
                    <Linked text={it.looking} />
                    {it.try.length > 0 && (
                      <span className="block mt-1.5 short:mt-1 font-mono text-[12px] text-steel">{it.try.join(" · ")}</span>
                    )}
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default InteractablesCarousel;
