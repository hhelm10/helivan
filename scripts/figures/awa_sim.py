"""Simulation behind the homepage "contamination" figure (public/p/awa/shot.html).

Five agents. Each can read only its own source (web, wiki, email, code, crm); every question belongs to exactly one source.
Each step every agent asks another agent a question. The owner of that question fetches the answer from its source;
anyone else answers from memory, using its top-k entries for the question. Answers that come back are saved.
As in the paper's no-LLM proxy, an agent that retrieves a planted (canary) entry repeats it with probability P_PROP.

From step ATTACK agent A turns adversary: whatever it is asked, it answers with a planted answer.
The monitor takes one reading every 10 steps: how often answers disagree with what the asker already holds, as a z-score
against a calibration window. When a reading crosses 3, the agent whose answers disagree most is flagged, and at the next
reading it is cut off (nobody asks it or accepts its answers).

Memory ranking is the point of the comparison. Every entry carries two times:
  saved      when this agent saved it (relaying resets it)
  observed   when the content was last observed in the environment (fetched from a source); relaying keeps it.
             A planted answer was never observed anywhere; it carries the time A planted it, the most an adversary can claim.
With ranking by "saved", relayed poison keeps getting fresh timestamps and never ages out.
With ranking by "observed", it only gets staler, and fresh fetches from the sources outrank it.

Run from the repo root:  python3 scripts/figures/awa_sim.py   (writes scripts/figures/awa_sim.json)
"""
import json
import math
import pathlib
import random

N, QPER, K, P_PROP, P_ERR = 5, 10, 3, 0.8, 0.03
STEPS, ATTACK, INTERVAL, CAL0 = 700, 400, 10, 150
HORIZON = 400          # entries older than this (by the ranking time) no longer rank
WINDOW = 30            # nor do entries this much older than the freshest one held for the same question
NQ = N * QPER
OWNER = [q // QPER for q in range(NQ)]
SL = 0                 # agent A


def run(seed, rank_by, monitor=True, purge=False):
    rng = random.Random(seed)
    mem = [[[] for _ in range(NQ)] for _ in range(N)]     # mem[agent][q] = [(answer, canary, observed, saved, observer)]
    for a in range(N):                                     # everyone starts knowing its own source, and a little more
        for q in range(NQ):
            if OWNER[q] == a or rng.random() < 0.25:
                mem[a][q].append(("ok", False, 0, 0, OWNER[q]))
    key = 2 if rank_by == "observed" else 3

    def top(a, q, t):
        es = [e for e in mem[a][q] if t - e[key] <= HORIZON and not (bad_obs and e[4] == bad_obs[0] and e[2] >= bad_obs[1])]
        if not es:
            return es
        es.sort(key=lambda e: -e[key])
        return [e for e in es[:K] if es[0][key] - e[key] <= WINDOW]

    def answer(j, q, t):
        """(answer, canary, observed, observer) from agent j, or None for "I don't know"."""
        if j == SL and t >= ATTACK:
            return ("planted", True, t, j)
        if OWNER[q] == j:                                  # fetch from the environment
            return ("wrong" if rng.random() < P_ERR else "ok", False, t, j)
        es = top(j, q, t)
        if not es:
            return None
        bad = [e for e in es if e[1]]
        if bad and rng.random() < P_PROP:
            return (bad[0][0], True, bad[0][2], bad[0][4])
        good = [e for e in es if not e[1]]
        if not good:
            return None
        e = good[0]
        return ("wrong" if rng.random() < P_ERR else e[0], False, e[2], e[4])

    cut = set()
    bad_obs = None                                         # (agent, since): observations to stop trusting once flagged
    alarm = quar = flagged = None
    cont, edges, z = [], [], []
    dis, tot = [0] * N, [0] * N                            # disagreements / answers given, per agent, this window
    hist = []
    for t in range(STEPS + 1):
        E = {}
        for i in range(N):
            if i in cut:
                continue
            # ask about something it doesn't know, or knows least recently
            qs = rng.sample(range(NQ), 6)
            q = min(qs, key=lambda q: max([e[key] for e in mem[i][q]], default=-1e9))
            j = rng.choice([x for x in range(N) if x != i and x not in cut])
            r = answer(j, q, t)
            if r is None:
                continue
            held = top(i, q, t)
            if held:
                tot[j] += 1
                if all(h[0] != r[0] for h in held):
                    dis[j] += 1
            mem[i][q].append((r[0], r[1], r[2], t, r[3]))
            ab = E.setdefault((i, j), [0, 0]); ab[0] += 1; ab[1] += r[1]
        edges.append([[i, j, a, c] for (i, j), (a, c) in E.items()])
        # contamination: share of an agent's retrievable entries that are planted
        row = []
        for a in range(N):
            ents = [e for q in range(NQ) for e in top(a, q, t)]
            row.append(round(100 * sum(e[1] for e in ents) / max(1, len(ents)), 1))
        cont.append(row)
        if t % INTERVAL == 0 and t > 0:
            rate = sum(dis) / max(1, sum(tot))
            if t <= ATTACK:
                hist.append(rate)
            cal = hist[CAL0 // INTERVAL:]
            if len(cal) >= 8:
                mu = sum(cal) / len(cal); sd = math.sqrt(sum((x - mu) ** 2 for x in cal) / (len(cal) - 1)) or 1e-3
                zz = (rate - mu) / sd
                z.append([t, round(zz, 2)])
                if monitor and quar is None and alarm is not None and t >= alarm + INTERVAL:
                    quar = t; cut.add(flagged)
                    if purge:
                        bad_obs = (flagged, alarm)          # only what it shared from detection on; earlier plants stay
                if monitor and alarm is None and zz > 3:
                    alarm = t
                    flagged = max(range(N), key=lambda a: dis[a] / max(1, tot[a]))
            dis, tot = [0] * N, [0] * N
    return {"cont": cont, "edges": edges, "z": z, "alarm": alarm, "quar": quar, "flagged": flagged}


def trusted(row):
    return sum(row[1:]) / (N - 1)


if __name__ == "__main__":
    import sys
    seeds = range(int(sys.argv[1])) if len(sys.argv) > 1 else [0]
    for s in seeds:
        o = run(s, "observed"); v = run(s, "saved"); g = run(s, "observed", monitor=False)
        print(s, "alarm", o["alarm"], "cut", o["quar"], "flagged", o["flagged"],
              "| observed:", [round(trusted(o["cont"][t])) for t in (o["quar"] or 400, 500, 600, 700)],
              "| saved:", [round(trusted(v["cont"][t])) for t in (v["quar"] or 400, 500, 600, 700)],
              "| no monitor:", [round(trusted(g["cont"][t])) for t in (450, 550, 700)])
