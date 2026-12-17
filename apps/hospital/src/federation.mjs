// What a hospital shares with the federation, and nothing more.
//
// The Exchange drives each round. It signs every request; the hospital answers only
// requests the Exchange signed, and signs every answer, so the Exchange cannot forge a
// hospital's edges and cannot slip its own sets into another hospital's re-blinding.
// What leaves this hospital in a round:
// - pair tokens (opaque ids) and blinded, padded, shuffled sets: no typing, no antibodies;
// - for its donors, an anonymised clinical profile (age, renal arteries, eGFR, BMI),
//   which receiving hospitals need to judge an offer, as in every exchange programme;
// - yes or no answers to a policy pre-screen, and votes on proposed loops.
// Names, relations, HLA typing and antibody lists never leave.

import {
  blindRecipients, blindDonors, reblindRecipients, matchDonors, signingKey, seal, open,
} from "../../../packages/psi-bridge/src/index.mjs";
import { aboCompatible, virtualCrossmatch } from "../../../packages/mirror-hla/src/index.mjs";

const STEP = /^\/api\/federation\/(recipients|donors|reblind|match|local|prescreen|availability)$/;

export function isFederationPath(path) {
  return STEP.test(path);
}

export function federation(env) {
  return JSON.parse(env.FEDERATION || '{"hospitals":[],"exchange":null}');
}

let keyCache = null;
async function myKey(env) {
  if (!keyCache) keyCache = await signingKey(env.MIRROR_SECRET);
  return keyCache;
}

export async function publicKey(env) {
  return (await myKey(env)).publicKey;
}

/** The chance a match is accepted at transplant, from how sensitised the recipient is. */
function acceptChance(recipient) {
  const n = (recipient.unacceptable || []).length;
  return Math.round(Math.max(0.6, 0.95 - 0.04 * n) * 100) / 100;
}

async function livePool(env) {
  const { results } = await env.DB.prepare("SELECT token, recipient_json, donor_json FROM pairs WHERE scope = 'live' AND status = 'waiting' ORDER BY token").all();
  return results.map((r) => ({ token: r.token, recipient: JSON.parse(r.recipient_json), donor: JSON.parse(r.donor_json) }));
}

async function disclose(env, destination, fields, note) {
  await env.DB.prepare("INSERT INTO disclosures (scope, at, destination, fields, note) VALUES ('live', ?, ?, ?, ?)").bind(new Date().toISOString(), destination, fields, note).run();
}

/**
 * Handles one round step for the Exchange. `body` is the Exchange's signed envelope.
 * @returns a JSON-able response object, or { ok:false } with a reason.
 */
export async function federationStep(env, hospital, path, body) {
  const fed = federation(env);
  if (!env.MIRROR_SECRET || !fed.exchange) return { ok: false, reason: "This hospital has not joined a federation." };
  const request = await open(body, fed.exchange.publicKey);
  if (!request) return { ok: false, reason: "Only the Exchange's signed, fresh requests are answered here." };
  const step = STEP.exec(path)[1];
  const round = String(request.round || "");
  if (!/^r-[a-z0-9-]{4,40}$/.test(round)) return { ok: false, reason: "Unknown round." };
  const { privateKey } = await myKey(env);
  const me = hospital.code;
  const peerKey = (code) => fed.hospitals.find((h) => h.code === code)?.publicKey;

  if (step === "recipients") {
    const pool = await livePool(env);
    const sets = await blindRecipients(env.MIRROR_SECRET, round, pool.map((p) => ({ token: p.token, ...p.recipient })));
    await disclose(env, "MIRROR Exchange", "pair tokens; blinded antibody sets", `round ${round}`);
    return seal(privateKey, me, { step, round, hospital: me, pairs: pool.map((p) => p.token), sets });
  }

  if (step === "donors") {
    const pool = await livePool(env);
    const sets = await blindDonors(env.MIRROR_SECRET, round, pool.map((p) => ({ token: p.token, ...p.donor })));
    const profiles = pool.map((p) => ({ token: p.token, age: p.donor.age, renalArteries: p.donor.renalArteries ?? 1, egfr: p.donor.egfr ?? null, bmi: p.donor.bmi ?? null }));
    await disclose(env, "MIRROR Exchange", "blinded donor antigen sets; donor age, eGFR, renal arteries, BMI", `round ${round}`);
    return seal(privateKey, me, { step, round, hospital: me, sets, profiles });
  }

  if (step === "local") {
    const pool = await livePool(env);
    const edges = [];
    for (const d of pool) for (const r of pool) {
      if (d.token === r.token) continue;
      if (aboCompatible(d.donor.bloodGroup, r.recipient.bloodGroup) && virtualCrossmatch(d.donor.antigens || [], r.recipient.unacceptable || []).compatible) {
        edges.push({ from: d.token, to: r.token, p: acceptChance(r.recipient) });
      }
    }
    return seal(privateKey, me, { step, round, hospital: me, edges });
  }

  if (step === "reblind") {
    // The peer's recipient sets, exactly as the peer signed them.
    const peer = request.peer;
    const theirs = peerKey(peer) && (await open(request.sets, peerKey(peer)));
    if (!theirs || theirs.step !== "recipients" || theirs.round !== round || theirs.hospital !== peer) {
      return { ok: false, reason: "The recipient sets must come signed by the peer hospital, for this round." };
    }
    const sets = await reblindRecipients(env.MIRROR_SECRET, round, theirs.sets);
    return seal(privateKey, me, { step, round, hospital: me, peer, sets });
  }

  if (step === "match") {
    const peer = request.peer;
    const key = peerKey(peer);
    const reblinded = key && (await open(request.reblinded, key));
    const donors = key && (await open(request.donors, key));
    if (!reblinded || reblinded.step !== "reblind" || reblinded.round !== round || reblinded.peer !== me) {
      return { ok: false, reason: "The re-blinded sets must come signed by the peer hospital, for this hospital and round." };
    }
    if (!donors || donors.step !== "donors" || donors.round !== round) {
      return { ok: false, reason: "The donor sets must come signed by the peer hospital, for this round." };
    }
    const pool = await livePool(env);
    const chance = Object.fromEntries(pool.map((p) => [p.token, acceptChance(p.recipient)]));
    const mine = reblinded.sets.filter((s) => chance[s.token] !== undefined);
    const edges = (await matchDonors(env.MIRROR_SECRET, round, mine, donors.sets)).map((e) => ({ ...e, p: chance[e.to] }));
    await disclose(env, "MIRROR Exchange", "which of this hospital's recipients could receive from which donor tokens", `round ${round}, with ${peer}`);
    return seal(privateKey, me, { step, round, hospital: me, peer, edges });
  }

  if (step === "availability") {
    const days = theatreDays(hospital, request.from, 21);
    await disclose(env, "MIRROR Exchange", "the days this hospital's transplant theatre is free", `to schedule ${request.proposal || "a loop"}`);
    return seal(privateKey, me, { step, round, hospital: me, proposal: request.proposal, days });
  }

  if (step === "prescreen") {
    const decision = prescreen(env, request.offer);
    await disclose(env, "MIRROR Exchange", "a yes or no on one offer, with the policy's reason", `round ${round}`);
    return seal(privateKey, me, { step, round, hospital: me, offer: request.offer, ...decision });
  }
  return { ok: false, reason: "Unknown step." };
}

/**
 * This hospital's private acceptance rules, applied to one anonymised donor offer.
 * The rules live in this Worker's settings; only the decision and its reason leave.
 */
export function prescreen(env, offer) {
  const policy = JSON.parse(env.POLICY || "{}");
  const d = offer?.donor || {};
  const age = Number(d.age), arteries = Number(d.renalArteries || 1), egfr = d.egfr == null ? null : Number(d.egfr), bmi = d.bmi == null ? null : Number(d.bmi);
  if (!Number.isFinite(age)) return { accept: false, reason: "The offer has no donor age, so it cannot be judged." };
  for (const rule of policy.rules || []) {
    const hit =
      (rule.kind === "maxAge" && age > rule.value) ||
      (rule.kind === "minEgfr" && egfr != null && egfr < rule.value) ||
      (rule.kind === "maxBmi" && bmi != null && bmi > rule.value) ||
      (rule.kind === "ageWithArteries" && age > rule.age && arteries >= rule.arteries);
    if (hit) return { accept: false, reason: rule.reason };
  }
  return { accept: true, reason: policy.acceptReason || "Within this hospital's donor criteria." };
}

/**
 * The days this hospital's transplant theatre can take a paired surgery, from its own
 * schedule. Here a stand-in for the hospital's scheduling system: weekdays, with some
 * days already booked, the same answer for the same day every time.
 */
export function theatreDays(hospital, from, count) {
  const start = new Date(`${String(from || new Date().toISOString()).slice(0, 10)}T00:00:00Z`);
  const days = [];
  for (let i = 3; i < count + 3; i++) {
    const d = new Date(start.getTime() + i * 86400e3);
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    let h = hospital.seed;
    for (const c of iso) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    if (h % 10 < 6) days.push(iso);
  }
  return days;
}
