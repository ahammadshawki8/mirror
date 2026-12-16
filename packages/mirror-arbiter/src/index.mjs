// mirror-arbiter: a deterministic kidney-exchange arbiter.
//
// Input is a compatibility graph with no medical data in it: opaque pair and
// altruistic-donor tokens, directed edges "the donor of X can give to the
// recipient of Y", and for each edge the probability that the transplant really
// happens (from each receiving hospital's own pre-screen). Output is the set of
// cycles and chains that maximises expected transplants.
//
// The same input always gives the same output, on any JavaScript engine: inputs
// are put in a canonical order, the search visits structures in a fixed order,
// and ties are broken by structure key. Anyone can re-run a round and compare
// the result and the SHA-256 input hash.

const EPS = 1e-12;

/** Default options. Cycles of 2 or 3 and chains of up to 3 transplants. */
export const DEFAULTS = Object.freeze({
  maxCycle: 3,
  maxChain: 3,
  objective: "expected", // "expected" (failure-aware) or "count"
});

/**
 * Puts an input in canonical form: sorted ids, sorted edges, numbers checked.
 * @param {{pairs: {id:string, weight?:number}[], altruists?: {id:string}[],
 *          edges: {from:string, to:string, p?:number}[], options?: object}} input
 */
export function canonicalize(input) {
  if (!input || !Array.isArray(input.pairs) || !Array.isArray(input.edges)) {
    throw new TypeError("input needs pairs and edges arrays");
  }
  const options = { ...DEFAULTS, ...(input.options || {}) };
  if (![2, 3].includes(options.maxCycle)) throw new RangeError("maxCycle must be 2 or 3");
  if (!Number.isInteger(options.maxChain) || options.maxChain < 0 || options.maxChain > 4) {
    throw new RangeError("maxChain must be an integer from 0 to 4");
  }
  if (!["expected", "count"].includes(options.objective)) {
    throw new RangeError('objective must be "expected" or "count"');
  }

  const ids = new Set();
  const pairs = input.pairs
    .map((p) => {
      const id = String(p.id);
      const weight = p.weight === undefined ? 1 : Number(p.weight);
      if (!(weight > 0) || !Number.isFinite(weight)) throw new RangeError(`bad weight for ${id}`);
      return { id, weight };
    })
    .sort(byId);
  const altruists = (input.altruists || []).map((a) => ({ id: String(a.id) })).sort(byId);
  for (const n of [...pairs, ...altruists]) {
    if (ids.has(n.id)) throw new RangeError(`duplicate id ${n.id}`);
    ids.add(n.id);
  }
  const pairIds = new Set(pairs.map((p) => p.id));

  const seen = new Set();
  const edges = input.edges
    .map((e) => {
      const from = String(e.from);
      const to = String(e.to);
      const p = e.p === undefined ? 1 : Number(e.p);
      if (!ids.has(from)) throw new RangeError(`edge from unknown ${from}`);
      if (!pairIds.has(to)) throw new RangeError(`edge to ${to}: edges must end at a pair`);
      if (from === to) throw new RangeError(`self edge on ${from}`);
      if (!(p >= 0 && p <= 1)) throw new RangeError(`edge ${from}->${to}: p must be in [0,1]`);
      const key = `${from}>${to}`;
      if (seen.has(key)) throw new RangeError(`duplicate edge ${key}`);
      seen.add(key);
      return { from, to, p };
    })
    .filter((e) => e.p > 0)
    .sort((a, b) => cmp(a.from, b.from) || cmp(a.to, b.to));

  return { pairs, altruists, edges, options };
}

/** SHA-256 of the canonical input, as lowercase hex. Works in browsers, Node and Workers. */
export async function hashInput(input) {
  const canon = canonicalize(input);
  const bytes = new TextEncoder().encode(stableStringify(canon));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Lists every feasible cycle and chain with its value.
 * A cycle is [v1, v2, ..., vk]: donor of v1 gives to v2, ..., donor of vk gives to v1.
 * A chain is [a, v1, ..., vk]: altruist a gives to v1, donor of v1 to v2, and so on.
 */
export function buildStructures(input) {
  const { pairs, altruists, edges, options } = canonicalize(input);
  const weight = new Map(pairs.map((p) => [p.id, p.weight]));
  const out = new Map(); // id -> [{to, p}] sorted by to
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e);
  }
  const prob = new Map(edges.map((e) => [`${e.from}>${e.to}`, e.p]));
  const structures = [];

  // Cycles: start at the smallest id, so each cycle is found once.
  for (const start of pairs) {
    const walk = (path) => {
      const last = path[path.length - 1];
      for (const e of out.get(last) || []) {
        if (e.to === start.id && path.length >= 2) {
          structures.push(makeCycle(path, prob, weight, options));
        } else if (e.to > start.id && !path.includes(e.to) && path.length < options.maxCycle) {
          walk([...path, e.to]);
        }
      }
    };
    walk([start.id]);
  }

  // Chains: from each altruistic donor, simple paths of 1..maxChain transplants.
  for (const a of altruists) {
    const walk = (path) => {
      const last = path[path.length - 1];
      for (const e of out.get(last) || []) {
        if (path.includes(e.to)) continue;
        const next = [...path, e.to];
        structures.push(makeChain(next, prob, weight, options));
        if (next.length - 1 < options.maxChain) walk(next);
      }
    };
    if (options.maxChain > 0) walk([a.id]);
  }

  structures.sort((s, t) => t.value - s.value || cmp(s.key, t.key));
  return structures;
}

function makeCycle(path, prob, weight, options) {
  let p = 1;
  let w = 0;
  for (let i = 0; i < path.length; i++) {
    const from = path[i];
    const to = path[(i + 1) % path.length];
    p *= prob.get(`${from}>${to}`);
    w += weight.get(to);
  }
  // A cycle happens only if every transplant in it happens.
  const value = options.objective === "count" ? w : p * w;
  return { type: "cycle", nodes: path, key: `C:${path.join(",")}`, value, transplants: path.length };
}

function makeChain(path, prob, weight, options) {
  // A chain proceeds until its first failure: transplant k happens only if 1..k do.
  let p = 1;
  let value = 0;
  for (let i = 1; i < path.length; i++) {
    p *= prob.get(`${path[i - 1]}>${path[i]}`);
    const w = weight.get(path[i]);
    value += options.objective === "count" ? w : p * w;
  }
  return { type: "chain", nodes: path, key: `H:${path.join(",")}`, value, transplants: path.length - 1 };
}

/**
 * Solves the exchange exactly: the set of disjoint structures with the highest
 * total value. Branch and bound over vertices, deterministic order.
 * @returns {{loops: object[], value: number, transplants: number, explored: number}}
 */
export function solve(input, { nodeLimit = 20_000_000 } = {}) {
  const all = buildStructures(input).filter((s) => s.value > EPS);
  let explored = 0;
  const chosen = [];
  // Structures that share no vertex never interact, so each connected
  // component is solved on its own. Components are visited in a fixed order.
  for (const component of components(all)) {
    const r = solveComponent(component, nodeLimit - explored);
    explored += r.explored;
    chosen.push(...r.chosen);
  }
  const loops = chosen
    .map((s) => ({ type: s.type, nodes: [...s.nodes], key: s.key, value: s.value, transplants: s.transplants }))
    .sort((a, b) => cmp(a.key, b.key));
  return {
    loops,
    value: loops.reduce((n, s) => n + s.value, 0),
    transplants: loops.reduce((n, s) => n + s.transplants, 0),
    explored,
  };
}

function components(structures) {
  const parent = new Map();
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  for (const s of structures) {
    for (const v of s.nodes) if (!parent.has(v)) parent.set(v, v);
    const r0 = find(s.nodes[0]);
    for (const v of s.nodes.slice(1)) {
      const r = find(v);
      if (r !== r0) parent.set(r < r0 ? r0 : r, r < r0 ? r : r0);
    }
  }
  const groups = new Map();
  for (const s of structures) {
    const root = find(s.nodes[0]);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(s);
  }
  return [...groups.entries()].sort((a, b) => cmp(a[0], b[0])).map((g) => g[1]);
}

/**
 * Linear-programming relaxation of set packing: maximise sum c_j x_j subject to
 * sum over structures through each vertex <= 1, x >= 0. Dense tableau simplex
 * with Bland's rule, so it never cycles and always takes the same path.
 * @param {number[]} c  column values
 * @param {number[][]} cols  vertex rows of each column
 * @param {number} m  number of rows
 * @returns {{value:number, x:Float64Array}}
 */
export function lpRelaxation(c, cols, m) {
  const n = c.length;
  const width = n + m + 1; // structure columns, slack columns, right-hand side
  const T = new Float64Array((m + 1) * width);
  const at = (r, k) => r * width + k;
  for (let j = 0; j < n; j++) for (const r of cols[j]) T[at(r, j)] = 1;
  for (let r = 0; r < m; r++) {
    T[at(r, n + r)] = 1;
    T[at(r, width - 1)] = 1;
  }
  const z = m; // objective row holds reduced costs as -c
  for (let j = 0; j < n; j++) T[at(z, j)] = -c[j];
  const basis = Int32Array.from({ length: m }, (_, r) => n + r);
  const TOL = 1e-9;

  for (let iter = 0; iter < 100000; iter++) {
    let enter = -1;
    for (let k = 0; k < n + m; k++) {
      if (T[at(z, k)] < -TOL) {
        enter = k;
        break;
      }
    }
    if (enter === -1) break;
    let leave = -1;
    let bestRatio = Infinity;
    for (let r = 0; r < m; r++) {
      const a = T[at(r, enter)];
      if (a > TOL) {
        const ratio = T[at(r, width - 1)] / a;
        if (ratio < bestRatio - TOL || (Math.abs(ratio - bestRatio) <= TOL && basis[r] < basis[leave])) {
          bestRatio = ratio;
          leave = r;
        }
      }
    }
    if (leave === -1) throw new Error("unbounded LP (cannot happen for set packing)");
    const p = T[at(leave, enter)];
    for (let k = 0; k < width; k++) T[at(leave, k)] /= p;
    for (let r = 0; r <= m; r++) {
      if (r === leave) continue;
      const f = T[at(r, enter)];
      if (f === 0) continue;
      for (let k = 0; k < width; k++) T[at(r, k)] -= f * T[at(leave, k)];
    }
    basis[leave] = enter;
  }
  const x = new Float64Array(n);
  for (let r = 0; r < m; r++) if (basis[r] < n) x[basis[r]] = T[at(r, width - 1)];
  return { value: T[at(z, width - 1)], x };
}

function solveComponent(structures, nodeLimit) {
  const vertexIds = [...new Set(structures.flatMap((s) => s.nodes))].sort(cmp);
  const vIndex = new Map(vertexIds.map((v, i) => [v, i]));
  const all = structures.map((s) => ({ s, rows: s.nodes.map((v) => vIndex.get(v)) }));
  const m = vertexIds.length;
  let best = { value: 0, chosen: [] };
  let explored = 0;

  // Depth-first branch and bound on the LP relaxation. A node is the set of
  // structures still allowed plus those already fixed into the solution.
  const search = (allowed, fixed, fixedValue, usedRows) => {
    if (++explored > nodeLimit) throw new Error("node limit reached: pool too large for exact search");
    const cols = allowed.filter((t) => t.rows.every((r) => !usedRows[r]));
    if (cols.length === 0) {
      if (fixedValue > best.value + EPS) best = { value: fixedValue, chosen: fixed.map((t) => t.s) };
      return;
    }
    const lp = lpRelaxation(
      cols.map((t) => t.s.value),
      cols.map((t) => t.rows),
      m,
    );
    if (fixedValue + lp.value <= best.value + 1e-9) return;

    // Integral LP solution: done at this node.
    let frac = -1;
    let fracDist = 1;
    for (let j = 0; j < cols.length; j++) {
      const d = Math.abs(lp.x[j] - 0.5);
      if (lp.x[j] > 1e-9 && lp.x[j] < 1 - 1e-9 && d < fracDist - 1e-12) {
        frac = j;
        fracDist = d;
      }
    }
    if (frac === -1) {
      const take = cols.filter((_, j) => lp.x[j] > 0.5);
      const value = fixedValue + take.reduce((n, t) => n + t.s.value, 0);
      if (value > best.value + EPS) best = { value, chosen: [...fixed, ...take].map((t) => t.s) };
      return;
    }

    // Branch: take the fractional structure, then forbid it.
    const t = cols[frac];
    const next = usedRows.slice();
    for (const r of t.rows) next[r] = 1;
    search(cols, [...fixed, t], fixedValue + t.s.value, next);
    search(
      cols.filter((u) => u !== t),
      fixed,
      fixedValue,
      usedRows,
    );
  };
  search(all, [], 0, new Uint8Array(m));
  return { chosen: best.chosen, explored };
}

/** Solves and hashes in one call: what a round publishes and what a verifier compares. */
export async function arbitrate(input, opts) {
  const result = solve(input, opts);
  return {
    inputHash: await hashInput(input),
    loops: result.loops,
    value: result.value,
    transplants: result.transplants,
    solver: "mirror-arbiter/1",
  };
}

/** Re-runs a published round and reports whether it matches exactly. */
export async function verify(input, published) {
  const mine = await arbitrate(input);
  const sameHash = mine.inputHash === published.inputHash;
  const sameLoops =
    JSON.stringify(mine.loops.map((l) => l.key)) === JSON.stringify(published.loops.map((l) => l.key));
  return { ok: sameHash && sameLoops, sameHash, sameLoops, mine };
}

function byId(a, b) {
  return cmp(a.id, b.id);
}

function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** JSON with object keys sorted, so the hash does not depend on key order. */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
