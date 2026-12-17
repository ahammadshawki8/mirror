// psi-bridge: private set intersection cardinality (ECDH-PSI-CA) between two
// hospitals, so a donor at one hospital can be checked against a recipient at
// another without either side seeing the other's typing or antibodies.
//
// Each item (an antibody target, a donor antigen, a blood-group token) is hashed to
// a curve point H(x). The recipient's hospital Y raises its items to its round key a,
// the donor's hospital X raises its items to its round key b. Each then raises the
// other's values to its own key. Scalar multiplication commutes, so a·b·H(x) equals
// b·a·H(x) exactly when the two items are the same, and Y can count, for each of its
// recipients and each of X's donors, how many items they share, and nothing else:
// - values are shuffled within each set and padded with random dummies to a size
//   that hides the true count to within 8;
// - keys are derived per round from each hospital's own secret, so values from one
//   round are useless in the next;
// - every message is signed with the sender's Ed25519 key, and a hospital re-blinds
//   only sets its peer signed, so a relay cannot slip in sets of its own.
//
// A recipient and a donor are compatible when they share no item: no antibody against
// a donor antigen, and no blood-group clash (the recipient lists the donor groups it
// cannot receive; the donor lists its own group).
//
// Curve: X25519 through WebCrypto (browsers, Node 20+, Cloudflare Workers), with no
// dependencies. Model: honest but curious hospitals; see the README for what leaks.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

// PKCS#8 prefixes for raw 32-byte X25519 and Ed25519 private keys.
const X25519_PKCS8 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
const ED25519_PKCS8 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];

const ABO_CAN_RECEIVE = { O: ["O"], A: ["O", "A"], B: ["O", "B"], AB: ["O", "A", "B", "AB"] };

// ---------- encoding ----------

export function toB64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64(text) {
  const s = atob(String(text).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function secretBytes(secret) {
  if (secret instanceof Uint8Array) return secret;
  if (/^[0-9a-f]{64,}$/i.test(secret)) return Uint8Array.from(secret.match(/../g), (h) => parseInt(h, 16));
  return enc.encode(String(secret));
}

async function hmacBytes(secret, label) {
  const key = await subtle.importKey("raw", secretBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await subtle.sign("HMAC", key, enc.encode(label)));
}

// ---------- items ----------

/** The items a recipient brings: each antibody target, and each donor blood group it cannot receive. */
export function recipientItems(recipient) {
  const ok = ABO_CAN_RECEIVE[recipient.bloodGroup] || [];
  const clash = ["O", "A", "B", "AB"].filter((g) => !ok.includes(g)).map((g) => `ABO:${g}`);
  return [...new Set([...(recipient.unacceptable || []).map((a) => `AG:${a}`), ...clash])].sort();
}

/** The items a donor brings: each antigen, and its own blood group. */
export function donorItems(donor) {
  return [...new Set([...(donor.antigens || []).map((a) => `AG:${a}`), `ABO:${donor.bloodGroup}`])].sort();
}

/** Padded set size: at least 8, rounded up to a multiple of 8. */
export function paddedSize(n) {
  return Math.max(8, Math.ceil(n / 8) * 8);
}

// ---------- the protocol's arithmetic ----------

/** A round key derived from a hospital's secret: the same secret and round give the same key. */
export async function roundKey(secret, round, role) {
  const seed = await hmacBytes(secret, `mirror-psi/v1|${role}|${round}`);
  return subtle.importKey("pkcs8", new Uint8Array([...X25519_PKCS8, ...seed]), { name: "X25519" }, false, ["deriveBits"]);
}

/** Hashes an item to a curve point, bound to the round so values never carry over. */
export async function hashToPoint(round, item) {
  const d = new Uint8Array(await subtle.digest("SHA-256", enc.encode(`mirror-psi/v1|${round}|${item}`)));
  d[31] &= 0x7f;
  return d;
}

async function mul(key, point) {
  const pub = await subtle.importKey("raw", point, { name: "X25519" }, false, []);
  return new Uint8Array(await subtle.deriveBits({ name: "X25519", public: pub }, key, 256));
}

function randomPoint() {
  const p = globalThis.crypto.getRandomValues(new Uint8Array(32));
  p[31] &= 0x7f;
  return p;
}

function shuffle(list) {
  const r = new Uint32Array(list.length);
  globalThis.crypto.getRandomValues(r);
  for (let i = list.length - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Blinds one party's items with its key, pads with random dummies and shuffles.
 * An item that lands on a low-order point (about 1 in 2^250) is replaced by a dummy.
 */
export async function blindSet(key, round, items) {
  const out = [];
  for (const item of items) {
    try {
      out.push(toB64(await mul(key, await hashToPoint(round, item))));
    } catch {
      out.push(toB64(randomPoint()));
    }
  }
  while (out.length < paddedSize(items.length)) out.push(toB64(randomPoint()));
  return shuffle(out);
}

/** Raises the other party's values to this party's key, and shuffles them again. */
export async function reblindSet(key, values) {
  const out = [];
  for (const v of values) {
    try {
      out.push(toB64(await mul(key, fromB64(v))));
    } catch {
      out.push(toB64(randomPoint()));
    }
  }
  return shuffle(out);
}

/** How many values two doubly blinded sets share. Dummies never match. */
export function countShared(a, b) {
  const seen = new Set(a);
  let n = 0;
  for (const v of new Set(b)) if (seen.has(v)) n += 1;
  return n;
}

// ---------- signatures ----------

/** A hospital's long-lived signing key, derived from its secret. */
export async function signingKey(secret) {
  const seed = await hmacBytes(secret, "mirror-sign/v1");
  const privateKey = await subtle.importKey("pkcs8", new Uint8Array([...ED25519_PKCS8, ...seed]), { name: "Ed25519" }, true, ["sign"]);
  const jwk = await subtle.exportKey("jwk", privateKey);
  return { privateKey, publicKey: jwk.x };
}

/** JSON with sorted keys, so a signature does not depend on key order. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function sign(privateKey, payload) {
  return toB64(new Uint8Array(await subtle.sign({ name: "Ed25519" }, privateKey, enc.encode(canonical(payload)))));
}

export async function verify(publicKey, payload, signature) {
  try {
    const key = await subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: publicKey }, { name: "Ed25519" }, false, ["verify"]);
    return await subtle.verify({ name: "Ed25519" }, key, fromB64(signature), enc.encode(canonical(payload)));
  } catch {
    return false;
  }
}

/** A signed envelope: what one hospital or the Exchange sends another. */
export async function seal(privateKey, from, body) {
  const payload = { from, at: new Date().toISOString(), body };
  return { ...payload, sig: await sign(privateKey, payload) };
}

/** Opens a signed envelope if the sender's key signed it and it is fresh (10 minutes). */
export async function open(envelope, publicKey, { maxAgeMs = 600_000, now = Date.now() } = {}) {
  if (!envelope || typeof envelope !== "object") return null;
  const { sig, ...payload } = envelope;
  if (!sig || !(await verify(publicKey, payload, sig))) return null;
  const age = now - Date.parse(payload.at);
  if (!(age > -60_000 && age < maxAgeMs)) return null;
  return payload.body;
}

// ---------- the four steps, as each hospital runs them ----------
// One key per hospital per round, used both to blind its own sets and to re-blind
// its peer's, so that a·b·H(x) meets b·a·H(x).

/** Step 1, at the recipients' hospital: one blinded set per waiting recipient. */
export async function blindRecipients(secret, round, recipients) {
  const key = await roundKey(secret, round, "psi");
  const sets = [];
  for (const r of recipients) sets.push({ token: r.token, values: await blindSet(key, round, recipientItems(r)) });
  return sets;
}

/** Step 2, at the donors' hospital: one blinded set per waiting donor. */
export async function blindDonors(secret, round, donors) {
  const key = await roundKey(secret, round, "psi");
  const sets = [];
  for (const d of donors) sets.push({ token: d.token, values: await blindSet(key, round, donorItems(d)) });
  return sets;
}

/** Step 3, at the donors' hospital: re-blind the peer's recipient sets. */
export async function reblindRecipients(secret, round, sets) {
  const key = await roundKey(secret, round, "psi");
  const out = [];
  for (const s of sets) out.push({ token: s.token, values: await reblindSet(key, s.values) });
  return out;
}

/**
 * Step 4, at the recipients' hospital: re-blind the peer's donor sets and count, for
 * each recipient and donor, the items they share. Returns the compatible pairs only.
 */
export async function matchDonors(secret, round, reblindedRecipients, peerDonors) {
  const key = await roundKey(secret, round, "psi");
  const donors = [];
  for (const d of peerDonors) donors.push({ token: d.token, values: await reblindSet(key, d.values) });
  const edges = [];
  for (const r of reblindedRecipients) {
    for (const d of donors) if (countShared(r.values, d.values) === 0) edges.push({ from: d.token, to: r.token });
  }
  return edges;
}
