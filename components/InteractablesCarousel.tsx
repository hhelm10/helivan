"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { interactables, type Interactable } from "./interactables";

const VIRTUAL_W = 1440; // previews render the page at this width, then scale down (same as the homepage frames)

/* A non-interactive, scaled-down live render of a page that fills its box. */
const Preview = ({ src, title, load }: { src: string; title: string; load: boolean }) => {
  const box = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ s: 0.5, h: 900 });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      const s = width / VIRTUAL_W;
      setDim({ s, h: Math.ceil(height / s) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden bg-mist" aria-hidden="true">
      {load && (
        <iframe
          src={src}
          title={title}
          tabIndex={-1}
          scrolling="no"
          onLoad={() => setLoaded(true)}
          className={`origin-top-left border-0 pointer-events-none transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
          style={{ width: VIRTUAL_W, height: dim.h, transform: `scale(${dim.s})` }}
        />
      )}
    </div>
  );
};

const PillarChip = ({ it }: { it: Interactable }) => (
  <span className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur px-3 py-1 text-[11.5px] font-medium uppercase tracking-[0.12em] text-white">
    <i className="w-1.5 h-1.5 rounded-full" style={{ background: it.accent }} />
    {it.pillar}
  </span>
);

export const InteractablesCarousel = () => {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0, 1]));
  const n = interactables.length;

  const go = useCallback((i: number) => {
    const t = track.current;
    const slide = t?.children[Math.max(0, Math.min(n - 1, i))] as HTMLElement | undefined;
    if (!t || !slide) return;
    t.scrollTo({ left: slide.offsetLeft - (t.clientWidth - slide.clientWidth) / 2, behavior: "smooth" });
  }, [n]);

  // The slide nearest the centre of the track is the active one.
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const mid = t.scrollLeft + t.clientWidth / 2;
        let best = 0, bd = Infinity;
        Array.from(t.children).forEach((c, i) => {
          const el = c as HTMLElement, d = Math.abs(el.offsetLeft + el.clientWidth / 2 - mid);
          if (d < bd) { bd = d; best = i; }
        });
        setActive(best);
      });
    };
    t.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { t.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    setSeen((s) => new Set([...s, active - 1, active, active + 1].filter((i) => i >= 0 && i < n)));
  }, [active, n]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") go(active + 1);
      if (e.key === "ArrowLeft") go(active - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go]);

  const cur = interactables[active];

  return (
    <div className="relative">
      {/* soft glow in the active slide's colour */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 w-[70vw] h-[50vh] rounded-full blur-[120px] opacity-30 transition-colors duration-700"
        style={{ background: cur.accent }}
      />

      <div
        ref={track}
        role="region"
        aria-roledescription="carousel"
        aria-label="Interactables"
        className="relative flex gap-6 md:gap-10 overflow-x-auto snap-x snap-mandatory py-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ paddingInline: "calc(50vw - min(520px, 43vw))" }}
      >
        {interactables.map((it, i) => {
          const on = i === active;
          const external = it.href.startsWith("http");
          return (
            <div
              key={it.slug}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}: ${it.title}`}
              className="snap-center shrink-0 w-[86vw] max-w-[1040px]"
            >
              <div
                onClick={() => !on && go(i)}
                className={`group relative overflow-hidden rounded-[28px] bg-midnight aspect-[4/5] sm:aspect-[16/10] transition-all duration-500 ease-out ${
                  on
                    ? "scale-100 opacity-100 shadow-[0_40px_120px_-40px_rgba(10,22,56,0.6)]"
                    : "scale-[0.9] opacity-40 cursor-pointer hover:opacity-60"
                }`}
              >
                <Preview src={it.embed} title={it.title} load={seen.has(i)} />
                <div className="absolute inset-0 bg-gradient-to-t from-midnight via-midnight/55 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 flex flex-col gap-3 sm:gap-4">
                  <PillarChip it={it} />
                  <h3 className="font-grotesk text-white text-2xl sm:text-4xl lg:text-5xl font-semibold leading-[1.05] tracking-tight max-w-3xl">
                    {it.title}
                  </h3>
                  <p className="text-white/80 text-sm sm:text-lg max-w-2xl leading-relaxed">{it.summary}</p>
                  <div>
                    <a
                      href={it.href}
                      target={external ? "_blank" : undefined}
                      rel={external ? "noopener noreferrer" : undefined}
                      tabIndex={on ? 0 : -1}
                      className="mt-1 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-midnight hover:bg-mist transition-colors"
                    >
                      open {external ? it.domain : "interactable"}
                      <span aria-hidden="true">{external ? "↗" : "→"}</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* controls */}
      <div className="relative max-w-[1040px] mx-auto px-4 mt-4 flex flex-wrap items-center gap-4">
        <div className="flex gap-2">
          <button
            onClick={() => go(active - 1)}
            disabled={active === 0}
            aria-label="Previous"
            className="w-11 h-11 rounded-full border border-hairline bg-white text-midnight grid place-items-center hover:border-steel disabled:opacity-35 transition"
          >
            ←
          </button>
          <button
            onClick={() => go(active + 1)}
            disabled={active === n - 1}
            aria-label="Next"
            className="w-11 h-11 rounded-full border border-hairline bg-white text-midnight grid place-items-center hover:border-steel disabled:opacity-35 transition"
          >
            →
          </button>
        </div>
        <div className="flex flex-wrap gap-2" role="tablist">
          {interactables.map((it, i) => (
            <button
              key={it.slug}
              role="tab"
              aria-selected={i === active}
              onClick={() => go(i)}
              className={`relative overflow-hidden rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${
                i === active ? "bg-midnight text-white" : "bg-white border border-hairline text-brand-muted hover:text-midnight"
              }`}
            >
              {it.title}
            </button>
          ))}
        </div>
        <span className="ml-auto font-mono text-[12px] text-brand-muted tabular-nums">
          {String(active + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
        </span>
      </div>

      {/* what you're looking at */}
      <div className="relative max-w-[1040px] mx-auto px-4 mt-10 grid md:grid-cols-[1.4fr_1fr] gap-8">
        <div key={cur.slug + "-l"} className="animate-in fade-in slide-in-from-bottom-2 duration-500">
          <div className="text-[11.5px] uppercase tracking-[0.12em] text-brand-muted font-medium mb-2">what you&rsquo;re looking at</div>
          <p className="text-midnight text-lg leading-relaxed">{cur.looking}</p>
        </div>
        {cur.try.length > 0 && (
          <div key={cur.slug + "-r"} className="animate-in fade-in slide-in-from-bottom-2 duration-500">
            <div className="text-[11.5px] uppercase tracking-[0.12em] text-brand-muted font-medium mb-2">try</div>
            <ul className="space-y-2">
              {cur.try.map((t) => (
                <li key={t} className="flex gap-3 text-brand-muted">
                  <span className="mt-2 w-1.5 h-1.5 rounded-full shrink-0" style={{ background: cur.accent }} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};

export default InteractablesCarousel;
