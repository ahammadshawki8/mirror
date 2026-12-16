import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStructures, solve, hashInput, verify, arbitrate, canonicalize } from "../src/index.mjs";

// Small seeded random generator, so every run tests the same pools.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomPool(seed, nPairs, nAlt, density) {
  const r = rng(seed);
  const pairs = Array.from({ length: nPairs }, (_, i) => ({ id: `p${String(i).padStart(2, "0")}`, weight: r() < 0.2 ? 2 : 1 }));
  const altruists = Array.from({ length: nAlt }, (_, i) => ({ id: `a${i}` }));
  const edges = [];
  for (const from of [...pairs, ...altruists]) {
    for (const to of pairs) {
      if (from.id !== to.id && r() < density) edges.push({ from: from.id, to: to.id, p: Math.round((0.3 + 0.7 * r()) * 100) / 100 });
    }
  }
  return { pairs, altruists, edges };
}

function bruteForce(input) {
  const s = buildStructures(input);
  let best = 0;
  const rec = (i, used, value) => {
    if (i === s.length) {
      best = Math.max(best, value);
      return;
    }
    rec(i + 1, used, value);
    if (s[i].nodes.every((n) => !used.has(n))) {
      const next = new Set(used);
      s[i].nodes.forEach((n) => next.add(n));
      rec(i + 1, next, value + s[i].value);
    }
  };
  rec(0, new Set(), 0);
  return best;
}

function shuffled(input, seed) {
  const r = rng(seed);
  const mix = (arr) => arr.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return { pairs: mix(input.pairs), altruists: mix(input.altruists), edges: mix(input.edges) };
}

test("a two-way swap is found", () => {
  const input = {
    pairs: [{ id: "leila" }, { id: "tomas" }],
    edges: [
      { from: "leila", to: "tomas" },
      { from: "tomas", to: "leila" },
    ],
  };
  const r = solve(input);
  assert.equal(r.loops.length, 1);
  assert.equal(r.loops[0].key, "C:leila,tomas");
  assert.equal(r.transplants, 2);
});

test("cycles longer than maxCycle are not used", () => {
  const input = {
    pairs: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
    edges: [
      { from: "a", to: "b" },
      { from: "b", to: "c" },
      { from: "c", to: "d" },
      { from: "d", to: "a" },
    ],
  };
  assert.equal(solve(input).loops.length, 0);
});

test("a three-way cycle beats a two-way when it saves more people", () => {
  const input = {
    pairs: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [
      { from: "a", to: "b" },
      { from: "b", to: "a" },
      { from: "b", to: "c" },
      { from: "c", to: "a" },
    ],
  };
  const r = solve(input);
  assert.equal(r.transplants, 3);
  assert.equal(r.loops[0].key, "C:a,b,c");
});

test("failure-aware values: a cycle needs every transplant, a chain stops at its first failure", () => {
  const input = {
    pairs: [{ id: "x" }, { id: "y" }],
    altruists: [{ id: "n" }],
    edges: [
      { from: "x", to: "y", p: 0.5 },
      { from: "y", to: "x", p: 0.5 },
      { from: "n", to: "x", p: 0.5 },
    ],
    options: { maxChain: 2 },
  };
  const s = buildStructures(input);
  const cycle = s.find((t) => t.key === "C:x,y");
  const chain = s.find((t) => t.key === "H:n,x,y");
  assert.equal(cycle.value, 0.25 * 2);
  assert.equal(chain.value, 0.5 + 0.25);
});

test("matches brute force on 60 random pools", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const input = randomPool(seed, 6 + (seed % 5), seed % 3, 0.3);
    const r = solve(input);
    const bf = bruteForce(input);
    assert.ok(Math.abs(r.value - bf) < 1e-9, `seed ${seed}: solver ${r.value} vs brute force ${bf}`);
  }
});

test("same answer and same hash however the input is ordered", async () => {
  for (let seed = 100; seed < 120; seed++) {
    const input = randomPool(seed, 14, 2, 0.2);
    const a = await arbitrate(input);
    const b = await arbitrate(shuffled(input, seed * 7));
    assert.equal(a.inputHash, b.inputHash);
    assert.deepEqual(
      a.loops.map((l) => l.key),
      b.loops.map((l) => l.key),
    );
  }
});

test("verify accepts a true round and rejects a changed one", async () => {
  const input = randomPool(7, 12, 1, 0.25);
  const published = await arbitrate(input);
  assert.equal((await verify(input, published)).ok, true);
  const tampered = { ...input, edges: input.edges.slice(1) };
  const v = await verify(tampered, published);
  assert.equal(v.sameHash, false);
  assert.equal(v.ok, false);
});

test("a 60-pair pool solves fast enough for a live round", () => {
  const input = randomPool(42, 60, 3, 0.08);
  const t0 = performance.now();
  const r = solve(input);
  const ms = performance.now() - t0;
  assert.ok(r.loops.length > 0);
  assert.ok(ms < 5000, `took ${ms.toFixed(0)} ms`);
});

test("bad input is refused with a clear reason", () => {
  assert.throws(() => canonicalize({ pairs: [{ id: "a" }], edges: [{ from: "a", to: "z" }] }), /must end at a pair/);
  assert.throws(() => canonicalize({ pairs: [{ id: "a" }, { id: "a" }], edges: [] }), /duplicate id/);
  assert.throws(() => canonicalize({ pairs: [{ id: "a" }, { id: "b" }], edges: [{ from: "a", to: "b", p: 2 }] }), /p must be/);
});

test("a 150-pair, 5-altruist pool solves exactly and quickly", () => {
  const input = randomPool(2027, 150, 5, 0.05);
  const t0 = performance.now();
  const r = solve(input);
  const ms = performance.now() - t0;
  assert.ok(r.transplants > 0);
  assert.ok(ms < 10000, `took ${ms.toFixed(0)} ms`);
});

test("matches brute force on 200 more random pools, including chains", () => {
  for (let seed = 500; seed < 700; seed++) {
    const input = randomPool(seed, 5 + (seed % 6), seed % 3, 0.35);
    input.options = { maxChain: 1 + (seed % 3), objective: seed % 2 ? "expected" : "count" };
    const r = solve(input);
    const bf = bruteForce(input);
    assert.ok(Math.abs(r.value - bf) < 1e-9, `seed ${seed}: solver ${r.value} vs brute force ${bf}`);
  }
});
