import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "interactables",
  description:
    "live demos of swarm interpretability: detecting coordinated subnetworks, monitoring a research swarm, query-efficient evaluation with Quench, and the Fed Stance Index.",
};

export default function InteractablesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
