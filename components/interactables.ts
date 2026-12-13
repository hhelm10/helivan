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
    headline: "7 steps",
    headlineLabel: "from the first poisoned answer to the alarm",
    title: "contamination",
    tab: "contamination",
    why:
      "one compromised agent can poison the memory of every agent it talks to, [spreading like an infection](https://arxiv.org/abs/2410.07283). our [control charts](https://arxiv.org/abs/2605.11135) catch it as it spreads.",
    pillar: "evaluation & detection",
    href: "/p/awa",
    embed: "/p/awa/shot.html",
    domain: "helivan.io/p/awa",
    summary: "A sleeper agent poisons a network of agents; a control chart catches it.",
    looking:
      "five agents query their environment and share answers. every 10 steps our monitor probes all five and plots one number on a control chart. when agent A turns sleeper, the number leaves its normal range, the alarm fires and A is cut off.",
    try: ["hover an agent or a probe"],
    accent: "#d64545",
  },
  {
    slug: "mrs",
    headline: "73 of 570",
    headlineLabel: "real 2025–26 papers the swarm anticipated without seeing them, on a $3 budget",
    title: "research swarm",
    tab: "research swarm",
    why: "research swarms trade money for time: [multi-agent systems use about 15× the tokens of a chat](https://www.anthropic.com/engineering/multi-agent-research-system). our monitor tracks where each agent is working in idea space and moves agents off redundant, stalled or dead-end work.",
    pillar: "intervention",
    href: "/p/mrs",
    embed: "/p/mrs/shot.html",
    domain: "helivan.io/p/mrs",
    summary:
      "40 research agents on a $3 budget, reallocated by a monitor as they work.",
    looking: "each trail is one of 40 research agents moving through idea space, round by round. green rings start a new line of work, dashed lines are the monitor moving an agent, and colored ends show why a line was stopped. white sparks mark ideas that match papers published later.",
    try: ["hover a trail"],
    accent: "#1baf7a",
  },
  {
    slug: "effv",
    headline: "4.9 pts",
    headlineLabel: "average error predicting a full [swe-bench verified](https://openai.com/index/introducing-swe-bench-verified/) score from 10 re-run tasks, across 107 held-out agents",
    title: "agent evaluation",
    tab: "agent evaluation",
    why:
      "an agent's behavior shifts whenever its model, harness or memory changes, [often without notice](https://arxiv.org/abs/2307.09009). we re-run a few well-chosen tasks and [predict the rest](https://arxiv.org/abs/2611.06803).",
    pillar: "evaluation & detection",
    href: "/p/effv",
    embed: "/p/effv/shot.html",
    domain: "helivan.io/p/effv",
    summary:
      "Predict a model's benchmark scores from a fraction of the queries.",
    looking: "an agent changes. we re-run 10 well-chosen tasks, predict its full score with a 90% interval, then reveal the true score. below: how far off the prediction was for each of 107 held-out agents.",
    try: ["step through 8 real changes", "hover a bar"],
    accent: "#eda100",
  },
  {
    slug: "pbi",
    headline: "85%",
    headlineLabel: "of fed rate decisions called correctly at 55 meetings since 2020, vs 78% for repeating the last decision",
    title: "fed rate prediction",
    tab: "fed rate prediction",
    why: "we build [personas of fomc members](https://arxiv.org/abs/2607.26545) from their public statements and ask them about policy before each meeting. from their answers we call hike, hold or cut. their stance turns before [the fed’s rate decisions](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) do, by about a year.",
    pillar: "monitoring",
    href: "/p/pbi",
    embed: "/p/pbi/shot.html",
    domain: "helivan.io/p/pbi",
    summary: "Digital twins of the FOMC, tracked meeting by meeting against the economy.",
    looking: "each faint dot is one twin’s stance before a meeting, and the line is their average. it turns before the fed does: shift it 8 meetings later and it lines up with the rate.",
    try: ["drag the slider", "hover a meeting"],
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
