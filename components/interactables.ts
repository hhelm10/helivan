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
  why: string; // the security / control reason it matters, shown under the title
  looking: string; // "what you're looking at"
  try: string[]; // things to try
  accent: string; // card glow
}

export const interactables: Interactable[] = [
  {
    slug: "decs",
    title: "Detect coordinated subnetworks",
    tab: "coordinated subnetworks",
    why:
      "agents in shared environments will naturally start to coordinate and collude. detect these subnetworks in real time.",
    pillar: "monitoring",
    href: "/p/decs",
    embed: "/p/decs/shot.html",
    domain: "helivan.io/p/decs",
    summary:
      "Finding groups of agents that move together among 2,574 Moltbook agents.",
    looking:
      "each dot is an agent on Moltbook. our monitor alerts you whenever a group of agents begins coordinating.",
    try: [
      "switch between feb 2, 4 and 5 to watch the group form",
      "hover a dot to see the agent",
    ],
    accent: "#2a78d6",
  },
  {
    slug: "awa",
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
      "five agents share what they learn. at step 400 one turns sleeper; the control chart alarms ten steps later, and cutting it off keeps the rest at 61% accuracy instead of 5%.",
    try: [
      "switch between the fast, slow and clean runs",
      "hover to read any step",
    ],
    accent: "#d64545",
  },
  {
    slug: "mrs",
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
      "each line is one research agent's line of work over the run. when agents duplicate each other, stall or head for a dead end, the monitor moves them (green). stars are real 2025–26 papers the swarm anticipated.",
    try: [
      "scrub the rounds with the slider",
      "hover a path to see what that agent worked on",
    ],
    accent: "#1baf7a",
  },
  {
    slug: "effv",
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
      "we re-ran the new claude 3.5 sonnet agent on 10 well-chosen tasks out of 500. the band is our 90% interval for its full score; the grey line is the plain average of the tasks run.",
    try: [
      "switch between most informative and random task order",
      "hover to see each task and whether it flipped",
    ],
    accent: "#eda100",
  },
  {
    slug: "pbi",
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
      "each grey line is a digital twin of an FOMC member. the swarm's mean stance (purple) tracks inflation, and our monitor flags when it splits or shifts.",
    try: [
      "switch between core PCE and CPI",
      "hover a meeting or a twin's line",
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
