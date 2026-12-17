// MIRROR's three numbers, from synthetic pools with fixed seeds (reproducible):
//
// 1. Federation gain: transplants when each hospital matches alone, against all four
//    hospitals in one pool (the same arbiter, the same rules).
// 2. Pre-screen gain: loops the arbiter picks that a receiving hospital would refuse at
//    commit (by its own donor criteria). Without a pre-screen such a loop breaks for
//    everyone; with MIRROR's pre-screen the offer is removed and the arbiter re-plans
//    before anyone is promised.
// 3. Commit safety: many proposals with votes arriving late, twice, or never, and
//    messages lost on the way; the all-or-nothing rules must hold every time.
//
// Usage: node tools/sim/simulate.mjs [--seeds 60] [--pairs 8]
import { readFileSync } from "node:fs";
import { makePool, rng } from "../../packages/mirror-hla/src/synthetic.mjs";
import { aboCompatible, virtualCrossmatch, alleleToAntigen } from "../../packages/mirror-hla/src/index.mjs";
import { solve } from "../../packages/mirror-arbiter/src/index.mjs";
import { createProposal, applyVote, settle } from "../../packages/allornothing/src/index.mjs";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : dflt;
};
const SEEDS = arg("seeds", 60);
const PAIRS = arg("pairs", 8);
const OPTIONS = { maxCycle: 3, maxChain: 0, objective: "count" };

const fed = JSON.parse(readFileSync("config/federation.json", "utf8"));
const hospitals = fed.hospitals.map((id) => JSON.parse(readFileSync(`config/hospitals/${id}.json`, "utf8")));
const antigens = (typing) => [...new Set(typing.map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen))];

function accepts(policy, donor) {
  for (const r of policy.rules || []) {
    const hit =
      (r.kind === "maxAge" && donor.age > r.value) ||
      (r.kind === "minEgfr" && donor.egfr != null && donor.egfr < r.value) ||
      (r.kind === "maxBmi" && donor.bmi != null && donor.bmi > r.value) ||
      (r.kind === "ageWithArteries" && donor.age > r.age && (donor.renalArteries || 1) >= r.arteries);
    if (hit) return false;
  }
  return true;
}

function world(seed) {
  const pairs = [];
  hospitals.forEach((h, hi) => {
    makePool(seed * 7 + hi * 1009 + 3, PAIRS, h.region).forEach((p, i) => {
      pairs.push({ id: `${h.code}-${String(i).padStart(2, "0")}`, h: h.code, policy: h.policy, recipient: p.recipient, donor: { ...p.donor, antigens: antigens(p.donor.typing) } });
    });
  });
  const edges = [];
  for (const d of pairs) for (const r of pairs) {
    if (d === r) continue;
    if (aboCompatible(d.donor.bloodGroup, r.recipient.bloodGroup) && virtualCrossmatch(d.donor.antigens, r.recipient.unacceptable).compatible) {
      edges.push({ from: d.id, to: r.id, ok: accepts(r.policy, d.donor) });
    }
  }
  return { pairs, edges };
}

const transplantsOf = (key) => {
  const ids = key.slice(2).split(",");
  return ids.map((id, i) => ({ from: id, to: ids[(i + 1) % ids.length] }));
};

// ---------- 1 and 2 ----------
let alone = 0, together = 0, naiveRealised = 0, naiveLoops = 0, naiveBroken = 0, screened = 0;
for (let s = 1; s <= SEEDS; s++) {
  const { pairs, edges } = world(s);
  const graph = (ps, es) => ({ pairs: ps.map((p) => ({ id: p.id })), edges: es.map((e) => ({ from: e.from, to: e.to })), options: OPTIONS });
  for (const h of hospitals) {
    const ps = pairs.filter((p) => p.h === h.code);
    alone += solve(graph(ps, edges.filter((e) => e.from.startsWith(h.code) && e.to.startsWith(h.code)))).transplants;
  }
  const all = solve(graph(pairs, edges));
  together += all.transplants;
  // Without a pre-screen: a loop with any offer its receiving hospital refuses breaks at commit.
  const okEdge = new Set(edges.filter((e) => e.ok).map((e) => `${e.from}>${e.to}`));
  for (const l of all.loops) {
    naiveLoops += 1;
    const t = transplantsOf(l.key);
    if (t.every((x) => okEdge.has(`${x.from}>${x.to}`))) naiveRealised += t.length;
    else naiveBroken += 1;
  }
  // With MIRROR's pre-screen: refused offers leave the graph before the plan is made.
  screened += solve(graph(pairs, edges.filter((e) => e.ok))).transplants;
}

// ---------- 3 ----------
const TRIALS = 20000;
const r = rng(20270111);
let committed = 0, releasedNo = 0, releasedDeadline = 0, violations = 0, resends = 0, lost = 0;
for (let t = 0; t < TRIALS; t++) {
  const size = 2 + Math.floor(r() * 2);
  const codes = hospitals.map((h) => h.code).sort(() => r() - 0.5).slice(0, size);
  const created = Date.parse("2027-01-01T00:00:00Z");
  let p = createProposal({ id: `p-sim-${t}`, round: "r-sim", loopKey: `C:${codes.map((c) => `${c}-X`).join(",")}`, members: codes.map((c) => ({ hospital: c, token: `${c}-X` })), createdAt: new Date(created).toISOString(), deadline: new Date(created + 12 * 3600e3).toISOString() });
  const events = [];
  for (const c of codes) {
    const silent = r() < 0.06;
    if (silent) continue;
    const vote = r() < 0.07 ? "no" : "yes";
    const key = `${c}-${t}`;
    let at = created - Math.log(1 - r()) * 3 * 3600e3; // most answer within hours; a few after the 12 h deadline
    events.push({ c, vote, key, at });
    while (r() < 0.25) { // lost on the way: the hospital sends the same vote again
      lost += 1;
      at += r() * 3600e3;
      events.push({ c, vote, key, at, resend: true });
    }
    if (r() < 0.1) events.push({ c, vote, key, at: at + r() * 600e3, resend: true }); // delivered twice
  }
  events.sort((a, b) => a.at - b.at);
  const sent = {};
  for (const e of events) {
    const before = p.status;
    const out = applyVote(p, { hospital: e.c, vote: e.vote, key: e.key, at: new Date(e.at).toISOString() });
    if (e.resend) resends += 1;
    if (out.result === "conflict") violations += 1; // a hospital's own vote never flips
    if (before !== "open" && out.proposal.status !== before) violations += 1; // a closed proposal stays closed
    p = out.proposal;
    sent[e.c] = e.vote;
  }
  p = settle(p, new Date(created + 13 * 3600e3).toISOString());
  const yesAll = p.participants.every((h) => p.votes[h]?.vote === "yes");
  const anyNo = p.participants.some((h) => p.votes[h]?.vote === "no");
  if (p.status === "committed" && !yesAll) violations += 1;
  if (p.status === "committed" && Object.values(p.votes).some((v) => Date.parse(v.at) > Date.parse(p.deadline))) violations += 1;
  if (anyNo && p.status !== "released") violations += 1;
  if (p.status === "open") violations += 1; // every proposal settles once the deadline passes
  if (p.status === "committed") committed += 1;
  else if (p.reason?.startsWith("declined")) releasedNo += 1;
  else releasedDeadline += 1;
}

const pct = (a, b) => `${((a / b) * 100).toFixed(1)}%`;
const per = (x) => (x / SEEDS).toFixed(2);
console.log(`MIRROR simulator: ${SEEDS} seeds, ${hospitals.length} hospitals x ${PAIRS} pairs, cycles up to 3, no chains.\n`);
console.log("| Number | Result |");
console.log("|---|---|");
console.log(`| 1. Federation gain | ${per(alone)} transplants per round when each hospital matches alone, ${per(together)} together: ${(together / Math.max(alone, 1)).toFixed(1)}x |`);
console.log(`| 2. Pre-screen gain | Without a pre-screen, ${pct(naiveBroken, naiveLoops)} of proposed loops break at commit and ${per(naiveRealised)} transplants go ahead per round; with MIRROR's pre-screen, ${per(screened)} (${pct(screened - naiveRealised, Math.max(naiveRealised, 1))} more) |`);
console.log(`| 3. Commit safety | ${TRIALS} proposals, ${lost} lost messages resent, ${resends} duplicate deliveries: ${violations} violations. ${pct(committed, TRIALS)} committed, ${pct(releasedNo, TRIALS)} released by a decline, ${pct(releasedDeadline, TRIALS)} by the deadline |`);
process.exitCode = violations ? 1 : 0;
