// The interactables shown on the homepage.
// `embed` is what loads inside the site's frames; `href` opens the full page.

export type Pillar = "monitoring" | "evaluation & detection" | "intervention";

export interface Interactable {
  slug: string;
  title: string;
  pillar: Pillar;
  href: string;
  embed: string;
  domain: string; // shown in the frame's address bar
  summary: string; // one line, for cards
  why: string; // the security / control reason it matters, shown under the title
  looking: string; // "what you're looking at"
  try: string[]; // things to try
  accent: string; // card glow
}

export const interactables: Interactable[] = [
  {
    slug: "decs",
    title: "Detect coordinated subnetworks",
    why:
      "agents in shared environments will naturally start to coordinate and collude. detect these subnetworks in real time.",
    pillar: "monitoring",
    href: "/p/decs",
    embed: "/p/decs?embed=1",
    domain: "helivan.io/p/decs",
    summary:
      "Finding groups of agents that move together among 2,574 Moltbook agents.",
    looking:
      "Each dot is an agent on Moltbook, placed in perspective space by what it posts. As the days advance, the monitor tests whether any group of agents keeps moving together and raises an alert when it finds a coordinated subnetwork.",
    try: [
      "Press play and watch alerts appear step by step",
      "Open an alert to see the agents and their posts",
      "Remove or keep the flagged agents",
    ],
    accent: "#2a78d6",
  },
  {
    slug: "mrs",
    title: "Monitor and redirect a research swarm",
    why:
      "left alone, agents duplicate each other, stall and chase dead ends while the budget burns. see it after every round and redirect them before the spend is wasted.",
    pillar: "intervention",
    href: "/p/mrs",
    embed: "/p/mrs?embed=1",
    domain: "helivan.io/p/mrs",
    summary:
      "40 research agents on a $3 budget, reallocated by a monitor as they work.",
    looking:
      "A recorded run of 40 language-model agents working on quantum complexity theory. After every round the monitor flags agents that duplicate each other, stall or head for a known dead end, and an operator moves or stops them.",
    try: [
      "Launch the swarm and follow the paths down the rounds",
      "Click a path to see that agent's lines of work",
      "Let the run finish for the post-hoc analysis",
    ],
    accent: "#1baf7a",
  },
  {
    slug: "quench",
    title: "Audit a model in a fraction of the queries",
    why:
      "the models behind your agents change without notice. check what a new or updated model can do from a small, well-chosen set of questions before it enters your system.",
    pillar: "evaluation & detection",
    href: "/p/quench",
    embed: "/p/quench",
    domain: "helivan.io/p/quench",
    summary:
      "Predict a model's benchmark scores from a fraction of the queries.",
    looking:
      "Quench evaluates a new model by asking only a small, well-chosen set of benchmark questions and comparing its answers with cached responses from models that were already evaluated.",
    try: [],
    accent: "#eda100",
  },
  {
    slug: "fsi",
    title: "Monitor a swarm of digital twins",
    why:
      "persona agents are only useful while they stay faithful to the people they stand in for. poll a twin of every FOMC member each meeting and watch each one's stance for drift.",
    pillar: "monitoring",
    href: "https://www.federalreserve.ai/",
    embed: "https://www.federalreserve.ai/",
    domain: "federalreserve.ai",
    summary:
      "Digital twins of the FOMC, polled every meeting and averaged into one index.",
    looking:
      "Digital twins of each FOMC member, built from their own public record, answer the same 15 policy questions every meeting. Their answers are scored from dove to hawk and averaged into the Fed Stance Index. With Wavelength Capital.",
    try: [
      "Ask one member, or poll the whole committee",
      "See how the index has moved against the Fed Funds rate",
    ],
    accent: "#4a3aa7",
  },
];

export const pillars: { key: Pillar; title: string; text: string }[] = [
  {
    key: "monitoring",
    title: "monitoring",
    text: "a live view of every agent in the system: what it is doing, which tools and data it touches, and who it is coordinating with.",
  },
  {
    key: "evaluation & detection",
    title: "evaluation & detection",
    text: "catch compromised, coordinating and/or drifting agents.",
  },
  {
    key: "intervention",
    title: "intervention",
    text: "contain an incident while it unfolds: isolate or stop agents, revoke tool access, redirect work and budget, and direct the swarm back within policy.",
  },
];
