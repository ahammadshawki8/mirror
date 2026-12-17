// allornothing: an all-hospitals commit for one exchange loop.
//
// A loop only happens if every hospital in it says yes. Each hospital votes from its
// own site, at its own pace, so the commit is asynchronous:
// - a proposal names the loop, the hospitals that must vote, and a deadline;
// - a vote is final: the same vote sent again (same idempotency key) changes nothing,
//   and a hospital cannot flip its vote;
// - one "no" releases the loop at once, for every hospital;
// - when the deadline passes without every "yes", the loop is released;
// - only when every hospital has said yes is the loop committed.
// The state is a plain object, so any server can store it and any reader can check it.

/** Starts a proposal. `members` are the loop's pairs, each { hospital, token }. */
export function createProposal({ id, round, loopKey, members, deadline, createdAt = new Date().toISOString() }) {
  if (!id || !loopKey || !Array.isArray(members) || !members.length) throw new TypeError("proposal needs id, loopKey and members");
  if (!(Date.parse(deadline) > Date.parse(createdAt))) throw new RangeError("deadline must be after createdAt");
  const participants = [...new Set(members.map((m) => m.hospital))].sort();
  return { id, round, loopKey, members, participants, createdAt, deadline, votes: {}, status: "open", reason: null, settledAt: null };
}

/** The proposal's state at `now`, without changing it. */
export function statusAt(p, now = new Date().toISOString()) {
  if (p.status !== "open") return { status: p.status, reason: p.reason };
  const no = p.participants.find((h) => p.votes[h]?.vote === "no");
  if (no) return { status: "released", reason: `declined by ${no}` };
  if (p.participants.every((h) => p.votes[h]?.vote === "yes")) return { status: "committed", reason: "every hospital confirmed" };
  if (Date.parse(now) > Date.parse(p.deadline)) return { status: "released", reason: "deadline passed" };
  return { status: "open", reason: `${p.participants.filter((h) => p.votes[h]).length} of ${p.participants.length} hospitals answered` };
}

/** Writes the state at `now` into the proposal, so a closed proposal stays closed. */
export function settle(p, now = new Date().toISOString()) {
  const s = statusAt(p, now);
  if (s.status === p.status) return p;
  return { ...p, status: s.status, reason: s.reason, settledAt: now };
}

/**
 * Applies one hospital's vote.
 * @returns {{ proposal, result: "recorded"|"duplicate"|"conflict"|"closed"|"not-participant"|"invalid" }}
 */
export function applyVote(p, { hospital, vote, key, at = new Date().toISOString() }) {
  if (!["yes", "no"].includes(vote) || !key) return { proposal: p, result: "invalid" };
  if (!p.participants.includes(hospital)) return { proposal: p, result: "not-participant" };
  const prior = p.votes[hospital];
  if (prior) return { proposal: settle(p, at), result: prior.key === key && prior.vote === vote ? "duplicate" : "conflict" };
  const current = settle(p, at);
  if (current.status !== "open") return { proposal: current, result: "closed" };
  const next = settle({ ...current, votes: { ...current.votes, [hospital]: { vote, key, at } } }, at);
  return { proposal: next, result: "recorded" };
}

/** What one hospital should show: its own pairs in the loop and everyone's answers, never another hospital's data. */
export function viewFor(p, hospital, now = new Date().toISOString()) {
  const s = statusAt(p, now);
  return {
    id: p.id,
    round: p.round,
    loopKey: p.loopKey,
    size: p.members.length,
    hospitals: p.participants,
    mine: p.members.filter((m) => m.hospital === hospital).map((m) => m.token),
    answers: Object.fromEntries(p.participants.map((h) => [h, p.votes[h]?.vote || null])),
    myVote: p.votes[hospital]?.vote || null,
    deadline: p.deadline,
    status: s.status,
    reason: s.reason,
  };
}
