import { useEffect, useRef, useState } from "react";
import { Footer } from "./footer";
import Header from "./header";
import Link from "next/link";
import { pillars } from "./interactables";
import { InteractablesCarousel } from "./InteractablesCarousel";
import { SwarmField } from "./SwarmField";

// FadeIn component to wrap around elements we want to animate
export const FadeIn = ({
  children,
  delay = 0,
  threshold = 0.1,
}: {
  children: React.ReactNode;
  delay?: number;
  threshold?: number;
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const domRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold }
    );

    const currentElement = domRef.current;
    if (currentElement) {
      observer.observe(currentElement);
    }

    return () => {
      if (currentElement) {
        observer.unobserve(currentElement);
      }
    };
  }, [threshold]);

  return (
    <div
      ref={domRef}
      className={`transition-all duration-1000 ease-out ${
        isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
      }`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
};

// Floating orb component for background decoration
const FloatingOrb = ({
  className,
  size = "400px",
  color = "rgba(51, 80, 122, 0.08)",
  delay = 0,
}: {
  className?: string;
  size?: string;
  color?: string;
  delay?: number;
}) => (
  <div
    className={`absolute rounded-full blur-3xl pointer-events-none animate-pulse ${className}`}
    style={{
      width: size,
      height: size,
      background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
      animationDelay: `${delay}ms`,
      animationDuration: "4s",
    }}
  />
);

// Grid pattern background
const GridPattern = () => (
  <div
    className="absolute inset-0 pointer-events-none opacity-[0.03]"
    style={{
      backgroundImage: `
        linear-gradient(to right, #33507A 1px, transparent 1px),
        linear-gradient(to bottom, #33507A 1px, transparent 1px)
      `,
      backgroundSize: "60px 60px",
    }}
  />
);

const pillarDot: Record<string, string> = {
  monitoring: "#2a78d6",
  "evaluation & detection": "#eda100",
  intervention: "#1baf7a",
};

export const NewLanding = () => {
  // The headline appears once the swarm has assembled it (see SwarmField); a fallback timer
  // makes sure it always shows, e.g. if the tab was in the background.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [built, setBuilt] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setBuilt(true), 11000);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="flex w-full min-h-screen bg-mist flex-col [overflow-x:clip]">
      <Header />

      {/* Hero */}
      <section className="relative flex flex-col w-full min-h-[82vh] justify-center items-center px-4 py-20 md:py-28 overflow-hidden">
        <GridPattern />
        <SwarmField className="absolute inset-0 w-full h-full opacity-80" title={titleRef} onBuilt={() => setBuilt(true)} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(244,247,252,0.88)_0%,rgba(244,247,252,0.5)_40%,rgba(244,247,252,0)_75%)] pointer-events-none" />

        <div className="relative z-10 max-w-5xl mx-auto text-center">
          <h1
            ref={titleRef}
            className={`font-grotesk text-midnight text-[clamp(2.75rem,12vw,6rem)] whitespace-nowrap text-center font-semibold mx-auto leading-[1.05] tracking-tight transition-opacity duration-1000 ${
              built ? "opacity-100" : "opacity-0"
            }`}
          >
            swarm control
          </h1>

          <p
            className={`text-brand-muted text-lg md:text-xl lg:text-2xl text-center mt-8 max-w-2xl mx-auto leading-relaxed transition-all duration-1000 delay-500 ${
              built ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
            }`}
          >
            tools for monitoring, detection, and intervention of multi-agent systems.
          </p>

          <FadeIn delay={300}>
            <div className="flex flex-col sm:flex-row gap-4 justify-center mt-10">
              <a
                href="#interactables"
                className="group inline-flex items-center justify-center gap-2 px-[18px] py-[11px] bg-midnight text-white text-sm font-semibold rounded-[10px] hover:bg-steel-deep transition-colors duration-200"
              >
                explore interactables
                <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </a>
              <Link
                href="/research"
                className="group inline-flex items-center justify-center gap-2 px-[18px] py-[11px] bg-white/80 border border-steel-tint text-steel text-sm font-semibold rounded-[10px] hover:border-steel transition-colors duration-200"
              >
                read the research
                <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
            <p className="hidden md:block mt-8 font-mono text-[11.5px] text-brand-muted">
              live simulation · hover to inspect agents · click an agent to isolate it · click empty space to sweep
            </p>
          </FadeIn>
        </div>
      </section>

      {/* Pillars */}
      <section className="relative px-4 md:px-8 py-14 bg-white border-y border-hairline">
        <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-8 md:gap-12">
          {pillars.map((p, i) => (
            <FadeIn key={p.key} delay={100 * i}>
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[12px] text-brand-muted">0{i + 1}</span>
                  <span className="h-px flex-1 bg-hairline" />
                  <span className="w-2 h-2 rounded-full" style={{ background: pillarDot[p.key] }} />
                </div>
                <h2 className="font-grotesk text-2xl font-semibold text-midnight">{p.title}</h2>
                <p className="text-brand-muted leading-relaxed">{p.text}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </section>

      {/* Interactables, live */}
      <section id="interactables" className="relative py-16 md:py-24 scroll-mt-16">
        <div className="max-w-6xl mx-auto px-4 md:px-8 mb-6">
          <h2 className="font-grotesk text-3xl md:text-4xl font-semibold text-midnight tracking-tight">interactables</h2>
        </div>
        <InteractablesCarousel />
      </section>

      {/* Closing */}
      <section className="relative px-4 md:px-8 py-20 bg-white border-t border-hairline">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center gap-8 justify-between">
          <div>
            <h2 className="font-grotesk text-3xl md:text-4xl font-semibold text-midnight tracking-tight">the science behind it</h2>
            <p className="text-brand-muted text-lg mt-3 max-w-xl leading-relaxed">
              the interactables come out of our research on perspective spaces and on monitoring, evaluating and detecting behavior in models, agents and multi-agent systems.
            </p>
          </div>
          <div className="flex gap-3">
            <Link href="/research" className="inline-flex items-center gap-2 px-[18px] py-[11px] bg-midnight text-white text-sm font-semibold rounded-[10px] hover:bg-steel-deep transition-colors">
              read the research →
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default NewLanding;
