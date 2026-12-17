import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blindRecipients, blindDonors, reblindRecipients, matchDonors, paddedSize, recipientItems, donorItems,
  signingKey, seal, open, canonical,
} from "../src/index.mjs";
import { aboCompatible, virtualCrossmatch, alleleToAntigen } from "../../mirror-hla/src/index.mjs";
import { makePool } from "../../mirror-hla/src/synthetic.mjs";

const antigensOf = (typing) => [...new Set(typing.map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen))];

function side(seed, prefix) {
  return makePool(seed, 8).map((p, i) => ({
    token: `${prefix}-${i}`,
    recipient: { token: `${prefix}-${i}`, bloodGroup: p.recipient.bloodGroup, unacceptable: p.recipient.unacceptable },
    donor: { token: `${prefix}-${i}`, bloodGroup: p.donor.bloodGroup, antigens: antigensOf(p.donor.typing) },
  }));
}

test("PSI finds exactly the compatible donor-recipient pairs across two hospitals", async () => {
  const Y = side(7, "Y"), X = side(11, "X");
  const round = "r-test-1";
  const sets = await blindRecipients("y-secret", round, Y.map((p) => p.recipient));
  const donors = await blindDonors("x-secret", round, X.map((p) => p.donor));
  const re = await reblindRecipients("x-secret", round, sets);
  const edges = await matchDonors("y-secret", round, re, donors);
  const expected = [];
  for (const r of Y) for (const d of X) {
    if (aboCompatible(d.donor.bloodGroup, r.recipient.bloodGroup) && virtualCrossmatch(d.donor.antigens, r.recipient.unacceptable).compatible) {
      expected.push(`${d.token}>${r.token}`);
    }
  }
  assert.deepEqual(edges.map((e) => `${e.from}>${e.to}`).sort(), expected.sort());
  assert.ok(expected.length > 0, "the test pools should have some compatible pairs");
});

test("sets are padded to a multiple of 8 and reveal no plain items", async () => {
  const sets = await blindRecipients("s", "r", [{ token: "t", bloodGroup: "O", unacceptable: ["B7", "DR4"] }]);
  assert.equal(sets[0].values.length, paddedSize(recipientItems({ bloodGroup: "O", unacceptable: ["B7", "DR4"] }).length));
  assert.equal(sets[0].values.length % 8, 0);
  assert.ok(sets[0].values.every((v) => /^[A-Za-z0-9_-]{43}$/.test(v)));
});

test("a different round gives unrelated values", async () => {
  const a = await blindDonors("s", "r1", [{ token: "t", bloodGroup: "A", antigens: ["A2"] }]);
  const b = await blindDonors("s", "r2", [{ token: "t", bloodGroup: "A", antigens: ["A2"] }]);
  assert.equal(a[0].values.filter((v) => b[0].values.includes(v)).length, 0);
});

test("blood group items encode the ABO rule", () => {
  assert.deepEqual(recipientItems({ bloodGroup: "O", unacceptable: [] }), ["ABO:A", "ABO:AB", "ABO:B"]);
  assert.deepEqual(recipientItems({ bloodGroup: "AB", unacceptable: [] }), []);
  assert.deepEqual(donorItems({ bloodGroup: "B", antigens: ["A1"] }), ["ABO:B", "AG:A1"]);
});

test("sealed envelopes verify, and tampering or a wrong key fails", async () => {
  const k = await signingKey("hospital-secret");
  const other = await signingKey("someone-else");
  const env = await seal(k.privateKey, "AH", { edges: [{ from: "a", to: "b" }] });
  assert.deepEqual(await open(env, k.publicKey), { edges: [{ from: "a", to: "b" }] });
  assert.equal(await open(env, other.publicKey), null);
  assert.equal(await open({ ...env, body: { edges: [] } }, k.publicKey), null);
  assert.equal(await open(env, k.publicKey, { now: Date.now() + 3_600_000 }), null);
  assert.equal(canonical({ b: 1, a: [2, { d: 1, c: 2 }] }), '{"a":[2,{"c":2,"d":1}],"b":1}');
});
