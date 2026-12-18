// MIRROR Exchange: runs matching rounds across the federation's hospitals, publishes
// each round so anyone can re-run it, and holds the all-hospitals commit on loops.
//
// The Exchange never sees medical data. In a round it relays blinded sets between
// hospitals (it cannot read them, and it cannot forge them: every set is signed by the
// hospital that made it), collects the signed compatibility edges, and runs the
// deterministic arbiter. A round is driven step by step from the Exchange page, so each
// request stays small and the page can show the round as it happens.

import { seal, open, signingKey } from "../../../packages/psi-bridge/src/index.mjs";
import { arbitrate } from "../../../packages/mirror-arbiter/src/index.mjs";
import { createProposal, applyVote, settle, viewFor, statusAt } from "../../../packages/allornothing/src/index.mjs";

const ROUND_GAP_MS = 45_000; // at most one new round every 45 s
const PROPOSAL_HOURS = 12;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      const res = await route(request, env, url);
      res.headers.set("Cache-Control", "no-store");
      res.headers.set("X-Content-Type-Options", "nosniff");
      return res;
    } catch (error) {
      console.error(error);
      return json({ ok: false, reason: "The Exchange hit an error. Nothing was changed." }, 500);
    }
  },
};

const fedOf = (env) => JSON.parse(env.FEDERATION);
let keyCache = null;
const myKey = async (env) => (keyCache ??= await signingKey(env.EXCHANGE_SECRET));

async function route(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const fed = fedOf(env);
  const fromPage = !request.headers.get("Origin") || request.headers.get("Origin") === url.origin;

  if (method === "GET" && path === "/api/federation") {
    return json({ exchange: { name: fed.exchange.name, origin: fed.exchange.origin, publicKey: fed.exchange.publicKey }, hospitals: fed.hospitals.map(({ code, name, city, region, origin, accent, publicKey, policyNetwork }) => ({ code, name, city, region, origin, accent, publicKey, policyNetwork })) });
  }
  // Discovery: the Exchange's server reads each hospital's AgentFacts record (Project NANDA's
  // format), so the visitor's browser talks only to this origin until it agrees to a partner call.
  if (method === "GET" && path === "/api/agentfacts") {
    const facts = await Promise.all(fed.hospitals.map(async (h) => {
      const url = `${h.origin}/.well-known/agentfacts.json`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) return { code: h.code, url, ok: false, reason: `HTTP ${res.status}` };
        return { code: h.code, url, ok: true, facts: await res.json() };
      } catch (e) {
        return { code: h.code, url, ok: false, reason: e.message };
      }
    }));
    return json({ fetchedAt: new Date().toISOString(), hospitals: facts });
  }
  if (method === "GET" && path === "/api/rounds/latest") {
    const row = await env.DB.prepare("SELECT id FROM rounds ORDER BY created_at DESC LIMIT 1").first();
    return json(row ? await roundView(env, row.id) : { ok: false, reason: "No round has run yet." });
  }
  if (method === "GET" && path === "/api/rounds") {
    const { results } = await env.DB.prepare("SELECT id, created_at, status FROM rounds ORDER BY created_at DESC LIMIT 20").all();
    return json({ rounds: results });
  }
  let m;
  if (method === "GET" && (m = /^\/api\/rounds\/(r-[a-z0-9-]+)$/.exec(path))) return json(await roundView(env, m[1]));
  if (method === "GET" && path === "/api/proposals") return json(await listProposals(env, url.searchParams.get("hospital")));
  // Asking a hospital the same question twice gets the same answer, and a plan depends
  // only on the answers so far: both are reads that keep what they learn.
  if (method === "GET" && (m = /^\/api\/rounds\/(r-[a-z0-9-]+)\/prescreen$/.exec(path))) return json(await prescreenOffer(env, fed, m[1], { donorToken: url.searchParams.get("donor"), recipientToken: url.searchParams.get("recipient") }));
  if (method === "GET" && (m = /^\/api\/rounds\/(r-[a-z0-9-]+)\/plan$/.exec(path))) return json(await replan(env, m[1]));
  if (method === "POST" && (m = /^\/api\/proposals\/(p-[a-z0-9-]+)\/votes$/.exec(path))) return json(await takeVote(env, m[1], await readJson(request)));

  // Everything below changes the Exchange's state and comes from the Exchange's own page.
  if (method === "POST" && !fromPage) return json({ ok: false, reason: "Only the Exchange's own page can do that." }, 403);
  if (method === "POST" && path === "/api/rounds") return json(await startRound(env, fed));
  if (method === "POST" && (m = /^\/api\/rounds\/(r-[a-z0-9-]+)\/steps\/([a-z]+(?::[A-Z]{2}){0,2})$/.exec(path))) return json(await runStep(env, fed, m[1], m[2]));
  if (method === "POST" && path === "/api/proposals") return json(await propose(env, await readJson(request)));
  return json({ ok: false, reason: "No such endpoint." }, 404);
}

// ---------- rounds ----------

function planFor(codes) {
  const plan = [];
  for (const h of codes) plan.push(`recipients:${h}`, `donors:${h}`, `local:${h}`);
  for (const y of codes) for (const x of codes) if (x !== y) plan.push(`reblind:${x}:${y}`);
  for (const y of codes) for (const x of codes) if (x !== y) plan.push(`match:${y}:${x}`);
  plan.push("solve");
  return plan;
}

function depsOf(step) {
  const [kind, a, b] = step.split(":");
  if (kind === "reblind") return [`recipients:${b}`];
  if (kind === "match") return [`reblind:${b}:${a}`, `donors:${b}`];
  return [];
}

async function loadRound(env, id) {
  const row = await env.DB.prepare("SELECT data_json FROM rounds WHERE id = ?").bind(id).first();
  return row ? JSON.parse(row.data_json) : null;
}

async function saveRound(env, round) {
  await env.DB.prepare("UPDATE rounds SET status = ?, data_json = ? WHERE id = ?").bind(round.status, JSON.stringify(round), round.id).run();
}

// Each step's signed answer and summary live in their own row, so steps that run at the
// same time never overwrite each other's progress.
async function stepBody(env, id, step) {
  const row = await env.DB.prepare("SELECT body_json FROM round_steps WHERE round_id = ? AND step = ?").bind(id, step).first();
  if (!row) return null;
  const v = JSON.parse(row.body_json);
  return v && v.envelope ? v.envelope : v;
}

async function stepsDone(env, id) {
  const { results } = await env.DB.prepare("SELECT step, body_json FROM round_steps WHERE round_id = ?").bind(id).all();
  const summaries = {};
  for (const r of results) summaries[r.step] = JSON.parse(r.body_json).summary || null;
  return summaries;
}

async function startRound(env, fed) {
  const last = await env.DB.prepare("SELECT id, created_at, status FROM rounds ORDER BY created_at DESC LIMIT 1").first();
  if (last && Date.now() - Date.parse(last.created_at) < ROUND_GAP_MS) {
    return { ok: false, reason: "A round ran moments ago. Watch it, or start another in a few seconds.", retryInMs: ROUND_GAP_MS - (Date.now() - Date.parse(last.created_at)), round: last.id };
  }
  const now = new Date();
  const id = `r-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${[...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const codes = fed.hospitals.map((h) => h.code);
  const round = { id, createdAt: now.toISOString(), status: "running", hospitals: codes, plan: planFor(codes), done: [], failed: {}, prescreens: [], results: [] };
  await env.DB.prepare("INSERT INTO rounds (id, created_at, status, data_json) VALUES (?, ?, 'running', ?)").bind(id, round.createdAt, JSON.stringify(round)).run();
  return { ok: true, round: id, plan: round.plan };
}

async function call(fed, env, code, step, body) {
  const h = fed.hospitals.find((x) => x.code === code);
  if (!h) throw new Error(`unknown hospital ${code}`);
  const { privateKey } = await myKey(env);
  const res = await fetch(`${h.origin}/api/federation/${step}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(await seal(privateKey, fed.exchange.code, body)) });
  const envelope = await res.json();
  const opened = await open(envelope, h.publicKey);
  if (!opened) throw new Error(envelope?.reason || `${code} answered without a valid signature`);
  return { envelope, opened };
}

async function runStep(env, fed, id, step) {
  const round = await loadRound(env, id);
  if (!round) return { ok: false, reason: "Unknown round." };
  if (!round.plan.includes(step)) return { ok: false, reason: "That step is not part of this round." };
  const done = await stepsDone(env, id);
  if (step in done || (step === "solve" && round.status === "solved")) return { ok: true, step, cached: true, summary: done[step] ?? null };
  const missing = depsOf(step).filter((d) => !(d in done));
  if (step === "solve") missing.push(...round.plan.filter((s) => s !== "solve" && !(s in done)));
  if (missing.length) return { ok: false, reason: `Waiting for ${missing.join(", ")}.`, waiting: missing };

  const [kind, a, b] = step.split(":");
  let summary;
  try {
    if (kind === "recipients" || kind === "donors" || kind === "local") {
      const { envelope, opened } = await call(fed, env, a, kind, { round: id });
      summary = kind === "local" ? { edges: opened.edges.length } : { sets: opened.sets.length };
      await storeStep(env, id, step, envelope, summary);
    } else if (kind === "reblind") {
      const sets = await stepBody(env, id, `recipients:${b}`);
      const { envelope, opened } = await call(fed, env, a, "reblind", { round: id, peer: b, sets });
      summary = { sets: opened.sets.length };
      await storeStep(env, id, step, envelope, summary);
    } else if (kind === "match") {
      const reblinded = await stepBody(env, id, `reblind:${b}:${a}`);
      const donors = await stepBody(env, id, `donors:${b}`);
      const { envelope, opened } = await call(fed, env, a, "match", { round: id, peer: b, reblinded, donors });
      summary = { edges: opened.edges.length };
      await storeStep(env, id, step, envelope, summary);
    } else if (kind === "solve") {
      const input = await buildInput(env, round, []);
      const result = await arbitrate(input);
      round.input = input;
      round.results = [{ at: new Date().toISOString(), declined: [], ...result }];
      round.status = "solved";
      summary = { loops: result.loops.length, transplants: result.transplants };
      await saveRound(env, round);
    }
  } catch (error) {
    return { ok: false, step, reason: `${step} failed: ${String(error.message || error)}` };
  }
  return { ok: true, step, summary };
}

async function storeStep(env, id, step, envelope, summary) {
  await env.DB.prepare("INSERT OR REPLACE INTO round_steps (round_id, step, body_json, at) VALUES (?, ?, ?, ?)").bind(id, step, JSON.stringify({ envelope, summary }), new Date().toISOString()).run();
}

/** The arbiter's input: every waiting pair as a token, every signed edge, minus declined offers. */
async function buildInput(env, round, declined) {
  const fed = fedOf(env);
  const keyOf = (code) => fed.hospitals.find((h) => h.code === code)?.publicKey;
  const pairs = [];
  const edges = [];
  for (const h of round.hospitals) {
    const rec = await open(await stepBody(env, round.id, `recipients:${h}`), keyOf(h), { maxAgeMs: 1e12 });
    for (const t of rec.pairs) pairs.push({ id: t });
    const local = await open(await stepBody(env, round.id, `local:${h}`), keyOf(h), { maxAgeMs: 1e12 });
    edges.push(...local.edges);
    for (const x of round.hospitals) {
      if (x === h) continue;
      const m = await open(await stepBody(env, round.id, `match:${h}:${x}`), keyOf(h), { maxAgeMs: 1e12 });
      edges.push(...m.edges);
    }
  }
  const out = new Set(declined.map((d) => `${d.from}>${d.to}`));
  return { pairs, edges: edges.filter((e) => !out.has(`${e.from}>${e.to}`)).map((e) => ({ from: e.from, to: e.to, p: e.p })), options: { maxCycle: 3, maxChain: 0, objective: "expected" } };
}

async function profiles(env, round) {
  const fed = fedOf(env);
  const out = {};
  for (const h of round.hospitals) {
    const member = fed.hospitals.find((x) => x.code === h);
    if (!member) continue; // a hospital that has since left the federation
    const d = await open(await stepBody(env, round.id, `donors:${h}`), member.publicKey, { maxAgeMs: 1e12 });
    for (const p of d?.profiles || []) out[p.token] = p;
  }
  return out;
}

async function roundView(env, id) {
  const round = await loadRound(env, id);
  if (!round) return { ok: false, reason: "Unknown round." };
  const latest = round.results.at(-1) || null;
  let offers = [];
  if (latest) {
    const prof = await profiles(env, round);
    offers = latest.loops.flatMap((l) => transplantsOf(l).map(({ from, to }) => ({ loop: l.key, donorToken: from, recipientToken: to, recipientHospital: to.slice(0, 2), donor: prof[from] ? { age: prof[from].age, renalArteries: prof[from].renalArteries, egfr: prof[from].egfr, bmi: prof[from].bmi } : null })));
  }
  return {
    ok: true,
    id: round.id,
    createdAt: round.createdAt,
    status: round.status,
    hospitals: round.hospitals,
    plan: round.plan,
    ...(await (async () => {
      const summaries = { ...(round.summaries || {}), ...(await stepsDone(env, round.id)) };
      if (round.status === "solved" && !("solve" in summaries)) summaries.solve = { loops: round.results[0]?.loops.length, transplants: round.results[0]?.transplants };
      return { done: Object.keys(summaries), summaries };
    })()),
    input: round.input || null,
    results: round.results,
    prescreens: round.prescreens,
    offers,
  };
}

/** A loop key "C:A,B,C" means A's donor gives to B, B's to C and C's to A. */
function transplantsOf(loop) {
  const ids = loop.key.slice(2).split(",");
  return ids.map((id, i) => ({ from: id, to: ids[(i + 1) % ids.length] }));
}

// ---------- pre-screen and re-plan ----------

async function prescreenOffer(env, fed, id, body) {
  const round = await loadRound(env, id);
  if (!round || round.status === "running") return { ok: false, reason: "Run the round to the end first." };
  const { recipientToken, donorToken } = body || {};
  const latest = round.results.at(-1);
  const offer = latest.loops.flatMap(transplantsOf).find((t) => t.from === donorToken && t.to === recipientToken);
  if (!offer) return { ok: false, reason: "That offer is not in the round's current plan.", field: "offer" };
  const known = round.prescreens.find((p) => p.from === donorToken && p.to === recipientToken);
  if (known) return { ok: true, hospital: known.hospital, recipientToken, donorToken, accept: known.accept, reason: known.reason, cached: true };
  const prof = (await profiles(env, round))[donorToken];
  const code = recipientToken.slice(0, 2);
  let decision;
  try {
    const { opened } = await call(fed, env, code, "prescreen", { round: id, offer: { recipientToken, donorToken, donor: { age: prof.age, renalArteries: prof.renalArteries, egfr: prof.egfr, bmi: prof.bmi } } });
    decision = { accept: opened.accept, reason: opened.reason };
  } catch (error) {
    return { ok: false, reason: `${code} could not be asked: ${error.message}` };
  }
  round.prescreens = round.prescreens.filter((p) => !(p.from === donorToken && p.to === recipientToken));
  round.prescreens.push({ from: donorToken, to: recipientToken, hospital: code, ...decision, at: new Date().toISOString() });
  await saveRound(env, round);
  return { ok: true, hospital: code, recipientToken, donorToken, ...decision };
}

async function replan(env, id) {
  const round = await loadRound(env, id);
  if (!round || round.status === "running") return { ok: false, reason: "Run the round to the end first." };
  const declined = round.prescreens.filter((p) => !p.accept).map((p) => ({ from: p.from, to: p.to }));
  const sig = (list) => list.map((d) => `${d.from}>${d.to}`).sort().join("|");
  const last = round.results.at(-1);
  if (sig(last.declined || []) === sig(declined)) return { ok: true, declined: declined.length, loops: last.loops.map((l) => l.key), transplants: last.transplants, inputHash: last.inputHash, unchanged: true };
  const input = await buildInput(env, round, declined);
  const result = await arbitrate(input);
  round.results.push({ at: new Date().toISOString(), declined, ...result });
  round.input = input;
  await saveRound(env, round);
  return { ok: true, declined: declined.length, loops: result.loops.map((l) => l.key), transplants: result.transplants, inputHash: result.inputHash };
}

// ---------- the all-hospitals commit ----------

async function propose(env, body) {
  const round = await loadRound(env, String(body?.round || ""));
  if (!round || !round.results.length) return { ok: false, reason: "Unknown round, or not solved yet.", field: "round" };
  const latest = round.results.at(-1);
  const loop = latest.loops.find((l) => l.key === body.loopKey);
  if (!loop) return { ok: false, reason: "That loop is not in the round's current plan.", field: "loopKey" };
  const ids = loop.key.slice(2).split(",");
  const unscreened = transplantsOf(loop).filter((t) => !round.prescreens.some((p) => p.from === t.from && p.to === t.to && p.accept));
  if (unscreened.length) return { ok: false, reason: `Pre-screen every offer in the loop first: ${unscreened.map((t) => `${t.from} to ${t.to}`).join(", ")}.`, field: "prescreen" };
  const tag = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${round.id}|${loop.key}`)))].slice(0, 4).map((b) => b.toString(16).padStart(2, "0")).join("");
  const pid = `p-${round.id.slice(2)}-${tag}`;
  const existing = await env.DB.prepare("SELECT data_json FROM proposals WHERE id = ?").bind(pid).first();
  if (existing) return { ok: true, proposal: JSON.parse(existing.data_json), existed: true };
  const now = new Date();
  const p = createProposal({ id: pid, round: round.id, loopKey: loop.key, members: ids.map((t) => ({ hospital: t.slice(0, 2), token: t })), createdAt: now.toISOString(), deadline: new Date(now.getTime() + PROPOSAL_HOURS * 3600e3).toISOString() });
  await env.DB.prepare("INSERT INTO proposals (id, round_id, created_at, status, data_json) VALUES (?, ?, ?, ?, ?)").bind(p.id, round.id, p.createdAt, p.status, JSON.stringify(p)).run();
  return { ok: true, proposal: p };
}

async function listProposals(env, hospital) {
  const { results } = await env.DB.prepare("SELECT data_json FROM proposals ORDER BY created_at DESC LIMIT 30").all();
  const now = new Date().toISOString();
  const all = results.map((r) => settle(JSON.parse(r.data_json), now));
  if (hospital) return { proposals: all.filter((p) => p.participants.includes(hospital)).map((p) => ({ ...viewFor(p, hospital, now), schedule: p.schedule || null })) };
  return { proposals: all.map((p) => ({ id: p.id, round: p.round, loopKey: p.loopKey, size: p.members.length, hospitals: p.participants, answers: Object.fromEntries(p.participants.map((h) => [h, p.votes[h]?.vote || null])), deadline: p.deadline, createdAt: p.createdAt, schedule: p.schedule || null, ...statusAt(p, now) })) };
}

async function takeVote(env, id, envelope) {
  const fed = fedOf(env);
  const h = fed.hospitals.find((x) => x.code === envelope?.from);
  const vote = h && (await open(envelope, h.publicKey));
  if (!vote || vote.proposal !== id || vote.hospital !== h.code) return { ok: false, reason: "A vote must be signed by the hospital casting it." };
  const row = await env.DB.prepare("SELECT data_json FROM proposals WHERE id = ?").bind(id).first();
  if (!row) return { ok: false, reason: "Unknown proposal." };
  let { proposal, result } = applyVote(JSON.parse(row.data_json), { hospital: h.code, vote: vote.vote, key: vote.key });
  if (proposal.status === "committed" && !proposal.schedule) proposal = { ...proposal, schedule: await schedule(env, fed, proposal) };
  await env.DB.prepare("UPDATE proposals SET status = ?, data_json = ? WHERE id = ?").bind(proposal.status, JSON.stringify(proposal), id).run();
  const okResults = ["recorded", "duplicate"];
  return { ok: okResults.includes(result), result, status: proposal.status, reason: okResults.includes(result) ? proposal.reason : result === "closed" ? `The loop is already ${proposal.status}: ${proposal.reason}.` : result === "conflict" ? "This hospital already answered differently. Answers are final." : "The vote was not accepted." };
}

// ---------- helpers ----------

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 64 * 1024) throw new Error("body too large");
  try {
    return JSON.parse(text || "{}");
  } catch {
    return {};
  }
}

// ---------- scheduling a committed loop ----------

// Typical door-to-door hours for a kidney travelling between the federation's cities.
const TRAVEL_HOURS = {
  "Amman|Porto": 9, "Amman|Dhaka": 10, "Amman|Accra": 11,
  "Porto|Dhaka": 17, "Porto|Accra": 9, "Dhaka|Accra": 19,
};
const hoursBetween = (a, b) => (a === b ? 0 : TRAVEL_HOURS[`${a}|${b}`] ?? TRAVEL_HOURS[`${b}|${a}`] ?? 14);

/**
 * Every surgery in a loop happens on the same day, so no donor gives after their own
 * recipient has already received. The Exchange asks each hospital's own scheduling for
 * its free theatre days and takes the earliest day they share; each kidney then travels
 * from the donor's hospital to the recipient's, and must arrive well within the hours a
 * kidney keeps (about 24 to 36 hours cold).
 */
async function schedule(env, fed, p) {
  const from = new Date().toISOString().slice(0, 10);
  const free = {};
  try {
    for (const code of p.participants) {
      const { opened } = await call(fed, env, code, "availability", { round: p.round, proposal: p.id, from });
      free[code] = new Set(opened.days);
    }
  } catch (error) {
    return { ok: false, reason: `A hospital's schedule could not be read: ${error.message}` };
  }
  const shared = [...free[p.participants[0]]].filter((d) => p.participants.every((c) => free[c].has(d))).sort();
  const city = Object.fromEntries(fed.hospitals.map((h) => [h.code, h.city]));
  const transplants = p.members.map((m, i) => {
    const to = p.members[(i + 1) % p.members.length];
    const hours = hoursBetween(city[m.hospital], city[to.hospital]);
    return { donor: m.token, recipient: to.token, from: m.hospital, to: to.hospital, travel: hours ? `kidney travels ${city[m.hospital]} to ${city[to.hospital]}, about ${hours} h` : `same hospital, ${city[m.hospital]}`, hours };
  });
  if (!shared.length) return { ok: false, reason: "The hospitals share no free theatre day in the next three weeks. The coordinators agree a day directly.", transplants };
  return { ok: true, date: shared[0], options: shared.slice(0, 3), transplants, longestTravelHours: Math.max(...transplants.map((t) => t.hours)) };
}
