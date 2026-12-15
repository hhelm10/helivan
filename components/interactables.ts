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
  looking: string; // "what you're looking at"; [text](url) links work here too
  try: string[]; // things to try
  accent: string; // card glow
}

export const interactables: Interactable[] = [
  {
    slug: "decs",
    title: "coordinated subnetworks",
    tab: "coordinated subnetworks",
    why:
      "agents that share an environment start to coordinate, and sometimes to collude, as in the [hugging face incident](https://cdn.openai.com/pdf/67869394-cb91-4c12-888c-5cbd85c7814c/OpenAI-Hugging-Face%20Incident-Technical-Report.pdf). we find those groups as they form to better protect your digital resources.",
    pillar: "monitoring",
    href: "/p/decs",
    embed: "/p/decs/shot.html",
    domain: "helivan.io/p/decs",
    summary:
      "Finding groups of agents that move together among 2,574 Moltbook agents.",
    looking:
      "each point is an agent on [moltbook](https://www.moltbook.com/). our detection system triggers when a group starts coordinating / moving together.",
    try: ["drag to rotate", "hover a lit agent"],
    accent: "#2a78d6",
  },
  {
    slug: "awa",
    title: "contamination",
    tab: "contamination",
    why:
      "one compromised agent can poison the memory of every agent it talks to, [spreading like an infection](https://arxiv.org/abs/2410.07283). our [control charts](https://arxiv.org/abs/2605.11135) catch it as it spreads.",
    pillar: "evaluation & detection",
    href: "/p/awa",
    embed: "/p/awa/shot.html",
    domain: "helivan.io/p/awa",
    summary: "An agent turns adversary and poisons a network of agents; a control chart catches it.",
    looking:
      "five agents, each with differentiated access to an environment (either web, wiki, email, code, crm), share information with the other agents. later, agent A turns adversarial and tries to spread misinformation. our monitor detects unusual agent and swarm behavior. when the behavior is sufficiently different than expected, the agent is cut off and what it shared since detection is removed from other agents' memory. dashed: without the monitor.",
    try: ["hover an agent"],
    accent: "#d64545",
  },
  {
    slug: "mrs",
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
    title: "fed rate prediction",
    tab: "fed rate prediction",
    why: "we build [personas of fomc members](https://arxiv.org/abs/2607.26545) from their public statements and ask them about policy before each meeting. from their answers we call hike, hold or cut. their stance turns before [the fed’s rate decisions](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) do, by about a year.",
    pillar: "monitoring",
    href: "/p/pbi",
    embed: "/p/pbi/shot.html",
    domain: "helivan.io/p/pbi",
    summary: "Digital twins of the FOMC, tracked meeting by meeting against the economy.",
    looking: "each line is one fomc member’s twin, from dove (blue) to hawk (red); the violet line is their average, and the column on the right is where each stands at this meeting. below: the fed funds rate, with the average stance from 8 meetings earlier dashed on top.",
    try: ["hover a member"],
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
