// A MIRROR hospital's own server. It serves the hospital's site (static assets)
// and a private API on the same origin, backed by this hospital's own D1 database.
//
// Two kinds of visitor:
// - a coordinator, signed in with the hospital's passphrase, works on the "live" pool;
// - anyone else (judges, the conformance check) gets a private demo sandbox, seeded
//   with synthetic pairs and reset on request. No sign-in is ever needed to try it.

import { checkPair } from "../../../packages/mirror-hla/src/index.mjs";
import { makePool, labReports, rng } from "../../../packages/mirror-hla/src/synthetic.mjs";
import { isFederationPath, federationStep, publicKey, prescreen } from "./federation.mjs";
import { listProposals, vote, familyCodes, familyStatus } from "./commit.mjs";

const SANDBOX_COOKIE = "mirror_sandbox";
const COORD_COOKIE = "mirror_coord";
const SANDBOX_PAIRS = 5;
const LIVE_PAIRS = 8;
const DAY = 86400;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      const res = await route(request, env, ctx, url);
      res.headers.set("Cache-Control", "no-store");
      res.headers.set("X-Content-Type-Options", "nosniff");
      return res;
    } catch (error) {
      console.error(error);
      return json({ ok: false, reason: "The hospital server hit an error. Nothing was changed." }, 500);
    }
  },
};

async function route(request, env, ctx, url) {
  const hospital = JSON.parse(env.HOSPITAL);
  const path0 = url.pathname;

  // Federation steps come from the Exchange's server, signed; they never use a session.
  if (request.method === "POST" && isFederationPath(path0)) {
    await ensureSeeded(env, hospital, "live");
    return json(await federationStep(env, hospital, path0, await readJson(request, 512 * 1024)));
  }
  if (request.method === "GET" && path0 === "/api/federation/key") {
    return json({ code: hospital.code, name: hospital.name, publicKey: env.MIRROR_SECRET ? await publicKey(env) : null });
  }
  if (request.method === "GET" && /^\/api\/family\/[a-f0-9]{20}$/.test(path0)) {
    return json(await familyStatus(env, hospital, path0.split("/")[3]));
  }

  const session = await resolveSession(request, env);
  const scope = session.scope;
  const method = request.method;
  const path = url.pathname;

  if (method === "POST" && !sameOrigin(request, url)) {
    return json({ ok: false, reason: "Requests that change data must come from this hospital's own page." }, 403);
  }

  if (Math.random() < 0.02) ctx.waitUntil(sweepSandboxes(env));
  await ensureSeeded(env, hospital, scope);

  let res;
  if (method === "GET" && path === "/api/state") {
    res = json(await readState(env, hospital, session));
  } else if (method === "GET" && path === "/api/intake/sample") {
    res = json(await sampleIntake(env, hospital, scope));
  } else if (method === "POST" && path === "/api/pairs/check") {
    const body = await readJson(request);
    res = json(checkPair(body?.draft));
  } else if (method === "POST" && path === "/api/pairs") {
    res = json(await registerPair(env, scope, await readJson(request)));
  } else if (method === "POST" && /^\/api\/pairs\/[A-Z0-9-]+\/withdraw$/.test(path)) {
    const token = path.split("/")[3];
    res = json(await withdrawPair(env, scope, token, await readJson(request)));
  } else if (method === "POST" && path === "/api/prescreen") {
    // Called by this hospital's own bridge frame when a partner's agent asks.
    const body = await readJson(request);
    res = json({ ok: true, ...prescreen(env, body?.offer) });
  } else if (method === "GET" && path === "/api/proposals") {
    res = json(await listProposals(env, hospital, session));
  } else if (method === "POST" && /^\/api\/proposals\/p-[a-z0-9-]+\/vote$/.test(path)) {
    res = json(await vote(env, hospital, session, path.split("/")[3], await readJson(request)));
  } else if (method === "GET" && path === "/api/disclosures") {
    res = json(await listDisclosures(env, scope));
  } else if (method === "POST" && path === "/api/sandbox/reset") {
    if (session.mode !== "demo") return json({ ok: false, reason: "Only a demo sandbox can be reset." }, 400);
    await resetScope(env, scope);
    await ensureSeeded(env, hospital, scope);
    res = json({ ok: true });
  } else if (method === "POST" && path === "/api/session/coordinator") {
    return signIn(request, env);
  } else if (method === "POST" && path === "/api/session/end") {
    res = json({ ok: true });
    res.headers.append("Set-Cookie", `${COORD_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  } else {
    return json({ ok: false, reason: "No such endpoint." }, 404);
  }
  for (const c of session.setCookies) res.headers.append("Set-Cookie", c);
  return res;
}

// ---------- sessions ----------

async function resolveSession(request, env) {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const setCookies = [];
  if (cookies[COORD_COOKIE] && env.COORD_SECRET && (await verifyCoord(cookies[COORD_COOKIE], env.COORD_SECRET))) {
    return { mode: "coordinator", scope: "live", setCookies };
  }
  let id = cookies[SANDBOX_COOKIE];
  if (!id || !/^[a-f0-9]{32}$/.test(id)) {
    id = hex(crypto.getRandomValues(new Uint8Array(16)));
    setCookies.push(`${SANDBOX_COOKIE}=${id}; Path=/; Max-Age=${2 * DAY}; HttpOnly; Secure; SameSite=Lax`);
  }
  return { mode: "demo", scope: `sb:${id}`, setCookies };
}

async function signIn(request, env) {
  const body = await readJson(request);
  if (!env.COORD_PASSPHRASE || !env.COORD_SECRET) {
    return json({ ok: false, reason: "Coordinator sign-in is not set up on this hospital." }, 400);
  }
  const given = new TextEncoder().encode(String(body?.passphrase || ""));
  const expected = new TextEncoder().encode(env.COORD_PASSPHRASE);
  if (!timingSafeEqual(given, expected)) {
    return json({ ok: false, reason: "That passphrase is not this hospital's.", field: "passphrase" }, 401);
  }
  const expires = Math.floor(Date.now() / 1000) + 12 * 3600;
  const value = `${expires}.${await hmac(env.COORD_SECRET, String(expires))}`;
  const res = json({ ok: true, mode: "coordinator" });
  res.headers.append("Set-Cookie", `${COORD_COOKIE}=${value}; Path=/; Max-Age=${12 * 3600}; HttpOnly; Secure; SameSite=Lax`);
  return res;
}

async function verifyCoord(value, secret) {
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const want = await hmac(secret, exp);
  return timingSafeEqual(new TextEncoder().encode(sig), new TextEncoder().encode(want));
}

// ---------- pool ----------

async function ensureSeeded(env, hospital, scope) {
  const now = new Date().toISOString();
  const row = await env.DB.prepare("SELECT seeded_at FROM scopes WHERE scope = ?").bind(scope).first();
  if (row?.seeded_at) {
    await env.DB.prepare("UPDATE scopes SET last_seen = ? WHERE scope = ?").bind(now, scope).run();
    return;
  }
  const n = scope === "live" ? LIVE_PAIRS : SANDBOX_PAIRS;
  const pool = makePool(hospital.seed, n, hospital.region);
  const stmts = [
    env.DB.prepare("INSERT OR IGNORE INTO scopes (scope, version, seeded_at, last_seen) VALUES (?, 0, ?, ?)").bind(scope, now, now),
    env.DB.prepare("UPDATE scopes SET seeded_at = ?, last_seen = ? WHERE scope = ?").bind(now, now, scope),
  ];
  pool.forEach((p, i) => {
    const checked = checkPair({ recipient: p.recipient, donor: p.donor });
    if (!checked.ok) return;
    const created = new Date(Date.now() - (n - i) * 3 * DAY * 1000).toISOString();
    stmts.push(insertPair(env, scope, tokenFor(hospital, scope, i), created, p.recipient.name, p.donor.name, p.donor.relation, checked.pair, p.donor));
  });
  await env.DB.batch(stmts);
}

function insertPair(env, scope, token, created, recipientName, donorName, relation, pair, extra = {}) {
  const donor = { ...pair.donor, renalArteries: extra.renalArteries ?? pair.donor.renalArteries ?? 1, egfr: extra.egfr ?? pair.donor.egfr ?? null, bmi: extra.bmi ?? pair.donor.bmi ?? null };
  return env.DB.prepare(
    "INSERT INTO pairs (scope, token, created_at, status, recipient_name, donor_name, relation, recipient_json, donor_json) VALUES (?, ?, ?, 'waiting', ?, ?, ?, ?, ?)",
  ).bind(scope, token, created, recipientName, donorName, relation, JSON.stringify(pair.recipient), JSON.stringify(donor));
}

function tokenFor(hospital, scope, i) {
  // Seeded pairs get stable, readable tokens; new pairs get random ones.
  const r = rng(hospital.seed * 1000 + i + (scope === "live" ? 0 : 500));
  return `${hospital.code}-${randomCode(r)}`;
}

function randomCode(r = Math.random) {
  const alphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
  return Array.from({ length: 5 }, () => alphabet[Math.floor(r() * alphabet.length)]).join("");
}

async function readState(env, hospital, session) {
  const scopeRow = await env.DB.prepare("SELECT version FROM scopes WHERE scope = ?").bind(session.scope).first();
  const { results } = await env.DB.prepare("SELECT * FROM pairs WHERE scope = ? ORDER BY created_at DESC").bind(session.scope).all();
  const codes = await familyCodes(env, session.scope, results.map((p) => p.token));
  return {
    hospital: { id: hospital.id, code: hospital.code, name: hospital.name, city: hospital.city, region: hospital.region },
    mode: session.mode,
    version: scopeRow?.version ?? 0,
    today: new Date().toISOString().slice(0, 10),
    pairs: results.map((p) => ({
      token: p.token,
      status: p.status,
      createdAt: p.created_at,
      recipientName: p.recipient_name,
      donorName: p.donor_name,
      relation: p.relation,
      recipient: JSON.parse(p.recipient_json),
      donor: JSON.parse(p.donor_json),
      familyCode: codes[p.token],
    })),
  };
}

async function sampleIntake(env, hospital, scope) {
  // The next synthetic arrival for this scope: a fresh pair and its lab report,
  // in one of three lab styles, as it would reach the coordinator's inbox.
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM pairs WHERE scope = ?").bind(scope).first();
  const n = count?.n ?? 0;
  const r = rng(hospital.seed * 7919 + n * 31 + (scope === "live" ? 1 : 2));
  const pool = makePool(Math.floor(r() * 1e9), 1, hospital.region);
  const p = pool[0];
  const style = n % 3;
  return {
    recipientName: p.recipient.name,
    donorName: p.donor.name,
    relation: p.donor.relation,
    report: labReports(p, style),
    style,
  };
}

async function registerPair(env, scope, body) {
  const checked = checkPair(body?.draft);
  if (!checked.ok) return { ok: false, reason: checked.problems[0].reason, field: checked.problems[0].field, problems: checked.problems };
  const names = ["recipientName", "donorName", "relation"];
  for (const f of names) {
    const v = String(body?.[f] ?? "").trim();
    if (v.length < 1 || v.length > 80) return { ok: false, reason: "Enter the recipient's and donor's names and their relation in the form.", field: f };
  }
  const v = await env.DB.prepare("SELECT version FROM scopes WHERE scope = ?").bind(scope).first();
  if (Number(body?.expectedVersion) !== (v?.version ?? 0)) {
    return { ok: false, reason: "The pool changed since you looked. Review it again before registering.", field: "expectedVersion" };
  }
  if (checked.pair.directCompatible) {
    return { ok: false, reason: "This donor can give to their own recipient directly, so the pair does not need the exchange.", field: "donor" };
  }
  const hospital = JSON.parse(env.HOSPITAL);
  const token = `${hospital.code}-${randomCode()}`;
  const now = new Date().toISOString();
  await env.DB.batch([
    insertPair(env, scope, token, now, body.recipientName.trim(), body.donorName.trim(), body.relation.trim(), checked.pair, body.draft?.donor || {}),
    env.DB.prepare("UPDATE scopes SET version = version + 1 WHERE scope = ?").bind(scope),
  ]);
  const after = await env.DB.prepare("SELECT version FROM scopes WHERE scope = ?").bind(scope).first();
  return { ok: true, token, version: after.version };
}

async function withdrawPair(env, scope, token, body) {
  const v = await env.DB.prepare("SELECT version FROM scopes WHERE scope = ?").bind(scope).first();
  if (Number(body?.expectedVersion) !== (v?.version ?? 0)) {
    return { ok: false, reason: "The pool changed since you looked. Review it again first.", field: "expectedVersion" };
  }
  const row = await env.DB.prepare("SELECT status FROM pairs WHERE scope = ? AND token = ?").bind(scope, token).first();
  if (!row) return { ok: false, reason: `No pair ${token} in this pool.`, field: "token" };
  if (row.status === "withdrawn") return { ok: false, reason: `${token} is already withdrawn.`, field: "token" };
  await env.DB.batch([
    env.DB.prepare("UPDATE pairs SET status = 'withdrawn' WHERE scope = ? AND token = ?").bind(scope, token),
    env.DB.prepare("UPDATE scopes SET version = version + 1 WHERE scope = ?").bind(scope),
  ]);
  return { ok: true, token, status: "withdrawn", version: v.version + 1 };
}

async function listDisclosures(env, scope) {
  // This visitor's own disclosures, and the hospital's federation log (which carries no
  // private data: only where something went and which kinds of fields).
  const { results } = await env.DB.prepare("SELECT at, destination, fields, note FROM disclosures WHERE scope = ? OR scope = 'live' ORDER BY at DESC LIMIT 40").bind(scope).all();
  return { disclosures: results };
}

async function resetScope(env, scope) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM pairs WHERE scope = ?").bind(scope),
    env.DB.prepare("DELETE FROM disclosures WHERE scope = ?").bind(scope),
    env.DB.prepare("DELETE FROM family_links WHERE scope = ?").bind(scope),
    env.DB.prepare("DELETE FROM scopes WHERE scope = ?").bind(scope),
  ]);
}

async function sweepSandboxes(env) {
  const cutoff = new Date(Date.now() - 2 * DAY * 1000).toISOString();
  const { results } = await env.DB.prepare("SELECT scope FROM scopes WHERE scope LIKE 'sb:%' AND last_seen < ? LIMIT 50").bind(cutoff).all();
  for (const r of results) await resetScope(env, r.scope);
}

// ---------- helpers ----------

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

async function readJson(request, limit = 64 * 1024) {
  const text = await request.text();
  if (text.length > limit) throw new Error("body too large");
  try {
    return JSON.parse(text || "{}");
  } catch {
    return {};
  }
}

function sameOrigin(request, url) {
  const origin = request.headers.get("Origin");
  return !origin || origin === url.origin;
}

function parseCookies(header) {
  const out = {};
  for (const part of (header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
