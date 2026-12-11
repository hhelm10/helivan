"use client";
import Header from "@/components/header";
import { Footer } from "@/components/footer";
import { FadeIn } from "@/components/NewLanding";
import { InteractablesCarousel } from "@/components/InteractablesCarousel";

export default function Interactables() {
  return (
    <div className="flex w-full min-h-screen bg-mist flex-col [overflow-x:clip]">
      <Header />

      <section className="relative px-4 md:px-8 pt-16 md:pt-24 pb-6">
        <div className="max-w-6xl mx-auto">
          <FadeIn>
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-hairline rounded-full text-sm text-brand-muted mb-6">
              <span className="w-2 h-2 bg-drift-amber rounded-full" />
              swarm interpretability, live
            </div>
          </FadeIn>
          <FadeIn delay={100}>
            <h1 className="font-grotesk text-midnight text-4xl md:text-6xl font-semibold leading-[1.05] tracking-tight">
              interactables<span className="text-drift-amber">.</span>
            </h1>
          </FadeIn>
          <FadeIn delay={200}>
            <p className="text-brand-muted text-lg md:text-xl mt-5 max-w-2xl leading-relaxed">
              working demos of our research: monitor a swarm, evaluate models with fewer queries, and intervene when agents go astray.
            </p>
          </FadeIn>
        </div>
      </section>

      <section className="relative pb-24">
        <FadeIn delay={250}>
          <InteractablesCarousel />
        </FadeIn>
      </section>

      <Footer />
    </div>
  );
}
