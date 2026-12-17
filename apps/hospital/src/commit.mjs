// Loops proposed by the Exchange, this hospital's votes on them, and family links.
//
// The Exchange holds each proposal. This hospital reads the proposals that involve its
// pairs, and its coordinator answers yes or no on this site. The vote leaves signed
// with this hospital's key and an idempotency key, so sending it again is harmless.
// If the Exchange does not answer, the vote is kept here as "outcome unknown" and the
// page offers to send the same vote again; it never guesses.

import { seal, signingKey } from "../../../packages/psi-bridge/src/index.mjs";
import { federation } from "./federation.mjs";

let keyCache = null;
const myKey = async (env) => (keyCache ??= await signingKey(env.MIRROR_SECRET));

async function exchangeFetch(env, path, init) {
  const fed = federation(env);
  if (!fed.exchange) throw new Error("no exchange");
  const res = await fetch(`${fed.exchange.origin}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  return res.json();
}

async function liveByToken(env) {
  const { results } = await env.DB.prepare("SELECT token, status, recipient_name, donor_name, relation, recipient_json, donor_json FROM pairs WHERE scope = 'live'").all();
  return Object.fromEntries(results.map((r) => [r.token, r]));
}

/** Proposals that involve this hospital, with this hospital's own view of its pairs. */
export async function listProposals(env, hospital, session) {
  let out;
  try {
    out = await exchangeFetch(env, `/api/proposals?hospital=${hospital.code}`);
  } catch {
    return { ok: false, reason: "The Exchange did not answer. Proposals will show when it is back.", proposals: [] };
  }
  const pairs = await liveByToken(env);
  const { results: votes } = await env.DB.prepare("SELECT proposal, vote, state, at FROM votes").all();
  const local = Object.fromEntries(votes.map((v) => [v.proposal, v]));
  const coordinator = session.mode === "coordinator";
  const proposals = (out.proposals || []).map((p) => ({
    ...p,
    local: local[p.id] || null,
    mineDetail: p.mine.map((t) => {
      const row = pairs[t];
      const r = row ? JSON.parse(row.recipient_json) : null;
      const d = row ? JSON.parse(row.donor_json) : null;
      return {
        token: t,
        recipientGroup: r?.bloodGroup ?? null,
        donorGroup: d?.bloodGroup ?? null,
        names: coordinator && row ? `${row.recipient_name} and ${row.donor_name}` : null,
      };
    }),
  }));
  return { ok: true, proposals, canVote: coordinator || env.DEMO_VOTES === "on", mode: session.mode };
}

/** Sends this hospital's answer on one proposal. Final: a second, different answer is refused. */
export async function vote(env, hospital, session, id, body) {
  if (!(session.mode === "coordinator" || env.DEMO_VOTES === "on")) {
    return { ok: false, reason: "Only this hospital's coordinator can answer for it. Sign in with the hospital passphrase.", field: "session" };
  }
  const answer = body?.vote;
  if (!["yes", "no"].includes(answer)) return { ok: false, reason: "Answer yes or no.", field: "vote" };
  if (!/^p-[a-z0-9-]{4,60}$/.test(id)) return { ok: false, reason: "Unknown proposal.", field: "proposal" };
  let row = await env.DB.prepare("SELECT * FROM votes WHERE proposal = ?").bind(id).first();
  if (row && row.vote !== answer) return { ok: false, reason: `This hospital already answered ${row.vote}. Answers are final.`, field: "vote" };
  if (!row) {
    const key = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO votes (proposal, vote, key, state, at) VALUES (?, ?, ?, 'sending', ?)").bind(id, answer, key, new Date().toISOString()).run();
    row = { proposal: id, vote: answer, key };
  }
  const { privateKey } = await myKey(env);
  const envelope = await seal(privateKey, hospital.code, { proposal: id, hospital: hospital.code, vote: answer, key: row.key });
  let res;
  try {
    res = await exchangeFetch(env, `/api/proposals/${id}/votes`, { method: "POST", body: JSON.stringify(envelope) });
  } catch {
    await env.DB.prepare("UPDATE votes SET state = 'unknown', at = ? WHERE proposal = ?").bind(new Date().toISOString(), id).run();
    return { ok: false, unknown: true, reason: "The Exchange did not answer, so the outcome is unknown. Send the same answer again; it cannot count twice.", field: "network" };
  }
  if (!res?.ok) {
    await env.DB.prepare("UPDATE votes SET state = 'refused', at = ? WHERE proposal = ?").bind(new Date().toISOString(), id).run();
    return { ok: false, reason: res?.reason || "The Exchange refused the answer.", field: "proposal" };
  }
  await env.DB.prepare("UPDATE votes SET state = 'recorded', at = ? WHERE proposal = ?").bind(new Date().toISOString(), id).run();
  await env.DB.prepare("INSERT INTO disclosures (scope, at, destination, fields, note) VALUES ('live', ?, 'MIRROR Exchange', 'this hospital''s signed answer on one loop', ?)").bind(new Date().toISOString(), `${answer} on ${id}`).run();
  return { ok: true, proposal: id, vote: answer, status: res.status, reason: res.reason, result: res.result };
}

// ---------- family links ----------

async function codeFor(env, scope, token) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.MIRROR_SECRET || "dev"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`family|${scope}|${token}`)));
  return [...mac.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Makes sure every pair in a scope has a family link, and returns token -> code. */
export async function familyCodes(env, scope, tokens) {
  const out = {};
  const stmts = [];
  for (const t of tokens) {
    out[t] = await codeFor(env, scope, t);
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO family_links (code, scope, token) VALUES (?, ?, ?)").bind(out[t], scope, t));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return out;
}

/** What a family sees: their own pair's progress, never another family's. */
export async function familyStatus(env, hospital, code) {
  if (!/^[a-f0-9]{20}$/.test(code)) return { ok: false, reason: "This link is not valid." };
  const link = await env.DB.prepare("SELECT scope, token FROM family_links WHERE code = ?").bind(code).first();
  if (!link) return { ok: false, reason: "This link is not valid." };
  const pair = await env.DB.prepare("SELECT status, recipient_name, relation, created_at FROM pairs WHERE scope = ? AND token = ?").bind(link.scope, link.token).first();
  if (!pair) return { ok: false, reason: "This pair is no longer registered." };
  let loop = null;
  if (link.scope === "live") {
    try {
      const out = await exchangeFetch(env, `/api/proposals?hospital=${hospital.code}`);
      const p = (out.proposals || []).filter((x) => x.mine.includes(link.token)).sort((a, b) => (a.status === "committed" ? -1 : b.status === "committed" ? 1 : 0))[0];
      if (p) loop = { status: p.status, size: p.size, hospitals: p.hospitals.length, confirmed: Object.values(p.answers).filter((v) => v === "yes").length, surgeryDate: p.schedule?.ok ? p.schedule.date : null };
    } catch {
      loop = null;
    }
  }
  return {
    ok: true,
    hospital: { name: hospital.name, city: hospital.city, region: hospital.region },
    firstName: pair.recipient_name.split(/\s+/)[0],
    relation: pair.relation,
    since: pair.created_at,
    status: pair.status === "withdrawn" ? "withdrawn" : loop?.status === "committed" ? "confirmed" : loop?.status === "open" ? "proposed" : "waiting",
    loop,
  };
}
