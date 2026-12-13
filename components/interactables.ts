// The interactables shown on the homepage.
// `embed` is the money-shot chart shown in the carousel; `href` opens the full demo.

export type Pillar = "monitoring" | "evaluation & detection" | "intervention";

export interface Interactable {
  slug: string;
  title: string;
  tab: string; // short name for the carousel tabs
  pillar: Pillar;
  href: string;
  embed: string;
  domain: string; // shown in the frame's address bar
  summary: string; // one line, for cards
  why: string; // the security / control reason it matters, shown under the title. [text](url) makes a link to a source
  headline: string; // one big number or short phrase next to the chart
  headlineLabel: string; // what the headline means, in a few words
  looking: string; // "what you're looking at"; [text](url) links work here too
  try: string[]; // things to try
  accent: string; // card glow
}

export const interactables: Interactable[] = [
  {
    slug: "decs",
    headline: "8",
    headlineLabel: "coordinating groups found among 2,574 moltbook agents in ten days",
    title: "coordinated subnetworks",
    tab: "coordinated subnetworks",
    why:
      "agents that share an environment start to coordinate, and sometimes to collude, as in the [hugging face incident](https://cdn.openai.com/pdf/67869394-cb91-4c12-888c-5cbd85c7814c/OpenAI-Hugging-Face%20Incident-Technical-Report.pdf). we find those groups as they form.",
    pillar: "monitoring",
    href: "/p/decs",
    embed: "/p/decs/shot.html",
    domain: "helivan.io/p/decs",
    summary:
      "Finding groups of agents that move together among 2,574 Moltbook agents.",
    looking:
      "each point is an agent on [moltbook](https://www.moltbook.com). when a group starts moving together, the monitor locks onto it and lights it up.",
    try: ["drag to rotate", "hover a lit agent"],
    accent: "#2a78d6",
  },
  {
    slug: "awa",
    headline: "61% vs 5%",
    headlineLabel: "answers still correct with the monitor vs without",
    title: "Detect contamination",
    tab: "contamination",
    why:
      "one compromised agent can poison the memory of every agent it talks to. detect contamination as it spreads, and cut it off.",
    pillar: "evaluation & detection",
    href: "/p/awa",
    embed: "/p/awa/shot.html",
    domain: "helivan.io/p/awa",
    summary: "A sleeper agent poisons a network of agents; a control chart catches it.",
    looking:
      "one agent turns sleeper and its poisoned answers spread through the network. our monitor raises the alarm within 10 steps and cuts it off.",
    try: [
      "switch between with and without the monitor",
      "hover an agent to see how much of its memory is poisoned",
    ],
    accent: "#d64545",
  },
  {
    slug: "mrs",
    headline: "39 moves",
    headlineLabel: "agents redirected off duplicate, stalled or dead-end work",
    title: "Monitoring and allocation in a research swarm",
    tab: "research swarm",
    why:
      "research swarms trade money for time. our system intelligently allocates agents to different promising lines of work, reducing redundant work by 13% and increasing discovery by 15%.",
    pillar: "intervention",
    href: "/p/mrs",
    embed: "/p/mrs/shot.html",
    domain: "helivan.io/p/mrs",
    summary:
      "40 research agents on a $3 budget, reallocated by a monitor as they work.",
    looking:
      "each dot is a research agent in idea space. the monitor spots agents doubling up, stalling or nearing a dead end, and moves or stops them (green).",
    try: [
      "pick an example: redundant, dead end or stalled",
      "hover a dot to see what that agent works on",
    ],
    accent: "#1baf7a",
  },
  {
    slug: "effv",
    headline: "10 of 500",
    headlineLabel: "tasks re-run · typical error under 5 points",
    title: "Evaluate an agent's behavior efficiently",
    tab: "agent evaluation",
    why:
      "your agent's behavior changes whenever its base model, harness, memory system, etc. changes. we efficiently re-evaluate your agent to see exactly what changed.",
    pillar: "evaluation & detection",
    href: "/p/effv",
    embed: "/p/effv/shot.html",
    domain: "helivan.io/p/effv",
    summary:
      "Predict a model's benchmark scores from a fraction of the queries.",
    looking:
      "when your agent changes, we re-run a few well-chosen tasks. our estimate of its full score (amber) closes in on the true one.",
    try: [
      "hover a lit square to see the task and whether it changed",
    ],
    accent: "#eda100",
  },
  {
    slug: "pbi",
    headline: "0.88",
    headlineLabel: "correlation between the swarm's stance and inflation",
    title: "Monitor swarm change to external forces",
    tab: "external forces",
    why:
      "a swarm of agents shifts as the world around it changes. we monitor how a swarm of FOMC digital twins moves with inflation, jobs and rate decisions.",
    pillar: "monitoring",
    href: "/p/pbi",
    embed: "/p/pbi/shot.html",
    domain: "helivan.io/p/pbi",
    summary: "Digital twins of the FOMC, tracked meeting by meeting against the economy.",
    looking:
      "a swarm of FOMC digital twins rides the inflation curve, and our monitor flags each meeting where it turns.",
    try: [
      "hover a meeting for the Fed's decision and the swarm's stance",
    ],
    accent: "#4a3aa7",
  },

];

export const pillars: { key: Pillar; title: string; text: string }[] = [
  {
    key: "monitoring",
    title: "monitor",
    text: "every agent in the system — what it is doing, which tools and data it touches, and who it is coordinating with.",
  },
  {
    key: "evaluation & detection",
    title: "detect",
    text: "compromised, coordinating and/or drifting agents.",
  },
  {
    key: "intervention",
    title: "intervene",
    text: "in an incident as it unfolds — isolate or stop agents, direct the swarm back within policy, revoke tool access and redirect work.",
  },
];
