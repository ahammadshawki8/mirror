import { test } from "node:test";
import assert from "node:assert/strict";
import { createProposal, applyVote, statusAt, settle, viewFor } from "../src/index.mjs";

const T0 = "2027-01-01T10:00:00.000Z";
const later = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();
const make = () => createProposal({
  id: "p1", round: "r1", loopKey: "C:AH-1,AZ-2,SH-3",
  members: [{ hospital: "AH", token: "AH-1" }, { hospital: "AZ", token: "AZ-2" }, { hospital: "SH", token: "SH-3" }],
  deadline: later(60), createdAt: T0,
});

test("commits only when every hospital says yes", () => {
  let p = make();
  for (const [h, k] of [["AH", "k1"], ["AZ", "k2"]]) p = applyVote(p, { hospital: h, vote: "yes", key: k, at: later(1) }).proposal;
  assert.equal(statusAt(p, later(2)).status, "open");
  const r = applyVote(p, { hospital: "SH", vote: "yes", key: "k3", at: later(3) });
  assert.equal(r.result, "recorded");
  assert.equal(r.proposal.status, "committed");
});

test("one no releases the loop for everyone, and later votes are refused", () => {
  let p = make();
  p = applyVote(p, { hospital: "AH", vote: "yes", key: "k1", at: later(1) }).proposal;
  p = applyVote(p, { hospital: "AZ", vote: "no", key: "k2", at: later(2) }).proposal;
  assert.equal(p.status, "released");
  assert.equal(p.reason, "declined by AZ");
  assert.equal(applyVote(p, { hospital: "SH", vote: "yes", key: "k3", at: later(3) }).result, "closed");
});

test("the same vote twice is a no-op, and a hospital cannot flip its vote", () => {
  let p = make();
  p = applyVote(p, { hospital: "AH", vote: "yes", key: "k1", at: later(1) }).proposal;
  const again = applyVote(p, { hospital: "AH", vote: "yes", key: "k1", at: later(2) });
  assert.equal(again.result, "duplicate");
  assert.deepEqual(again.proposal.votes, p.votes);
  assert.equal(applyVote(p, { hospital: "AH", vote: "no", key: "k9", at: later(2) }).result, "conflict");
});

test("the deadline releases a loop that is still waiting", () => {
  let p = make();
  p = applyVote(p, { hospital: "AH", vote: "yes", key: "k1", at: later(1) }).proposal;
  assert.equal(statusAt(p, later(61)).status, "released");
  assert.equal(settle(p, later(61)).reason, "deadline passed");
  assert.equal(applyVote(p, { hospital: "AZ", vote: "yes", key: "k2", at: later(61) }).result, "closed");
});

test("outsiders and bad votes change nothing; each hospital sees only its own pairs", () => {
  const p = make();
  assert.equal(applyVote(p, { hospital: "KT", vote: "yes", key: "k", at: later(1) }).result, "not-participant");
  assert.equal(applyVote(p, { hospital: "AH", vote: "maybe", key: "k", at: later(1) }).result, "invalid");
  const v = viewFor(p, "AZ", later(1));
  assert.deepEqual(v.mine, ["AZ-2"]);
  assert.equal(v.size, 3);
  assert.deepEqual(v.answers, { AH: null, AZ: null, SH: null });
});
