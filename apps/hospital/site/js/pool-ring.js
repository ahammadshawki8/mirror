// The pool ring: every waiting pair sits on one circle, recipient (hollow) beside
// donor (filled), joined by the link that cannot hold. Teal arcs run from a donor to
// any other pair's recipient that donor could give to; arcs that close a two- or
// three-way swap glow and flow. Computed here from blood groups and antibodies only.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent?.append(n);
  return n;
};

/** Can this donor give to that recipient: blood group fits and no antibody hits. */
export function canGive(donor, recipient, abo) {
  if (!abo[donor.bloodGroup]?.includes(recipient.bloodGroup)) return false;
  return !donor.antigens.some((a) => recipient.unacceptable.includes(a));
}

/** Directed edges j -> i (donor of j gives to recipient of i) and the 2- and 3-way swaps they close. */
export function poolGraph(pairs, abo) {
  const n = pairs.length;
  const give = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => i !== j && canGive(pairs[j].donor, pairs[i].recipient, abo)));
  const cycles = [];
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      if (give[a][b] && give[b][a]) cycles.push([a, b]);
      for (let c = b + 1; c < n; c++) {
        if (give[a][b] && give[b][c] && give[c][a]) cycles.push([a, b, c]);
        if (give[a][c] && give[c][b] && give[b][a]) cycles.push([a, c, b]);
      }
    }
  const inCycle = new Set();
  for (const cyc of cycles) cyc.forEach((v, k) => inCycle.add(`${v}>${cyc[(k + 1) % cyc.length]}`));
  const edges = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (give[j][i]) edges.push({ from: j, to: i, swap: inCycle.has(`${j}>${i}`) });
  return { edges, cycles };
}

/**
 * @param {Array} pairs active pairs
 * @param {object} abo donor group -> recipient groups it can give to
 * @param {(token:string)=>void} onSelect
 */
export function buildRing(pairs, abo, onSelect) {
  const S = 560, C = S / 2, R = 190;
  const svg = el("svg", { viewBox: `0 0 ${S} ${S}`, class: "ring", role: "img", "aria-label": "Pairs in this hospital's pool and the swaps between them" });
  const defs = el("defs", {}, svg);
  const glow = el("filter", { id: "ring-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
  el("feGaussianBlur", { stdDeviation: 3 }, glow);

  // ambient orbit guides
  el("circle", { cx: C, cy: C, r: R + 52, class: "orbit spin" }, svg);
  el("circle", { cx: C, cy: C, r: R, class: "orbit main" }, svg);
  el("circle", { cx: C, cy: C, r: R - 70, class: "orbit inner" }, svg);

  const n = pairs.length;
  const { edges, cycles } = poolGraph(pairs, abo);
  const spread = Math.min(5.2, 150 / Math.max(n, 1)) * (Math.PI / 180);
  const at = (i, side, r = R) => {
    const a = -Math.PI / 2 + (i / Math.max(n, 1)) * Math.PI * 2 + side * spread;
    return [C + r * Math.cos(a), C + r * Math.sin(a), a];
  };

  const edgeLayer = el("g", { class: "edges" }, svg);
  const nodeLayer = el("g", { class: "nodes" }, svg);

  edges.forEach((e, k) => {
    const [x1, y1] = at(e.from, 1, R - 9);
    const [x2, y2] = at(e.to, -1, R - 9);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const cx = C + (mx - C) * 0.12, cy = C + (my - C) * 0.12;
    const d = `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const g = el("g", { class: `edge${e.swap ? " swap" : ""}`, "data-from": e.from, "data-to": e.to }, edgeLayer);
    if (e.swap) el("path", { d, class: "edge-glow", filter: "url(#ring-glow)" }, g);
    el("path", { d, class: "edge-line", pathLength: 1, style: `animation-delay:${700 + k * 30}ms` }, g);
    if (e.swap) el("path", { d, class: "edge-flow" }, g);
  });

  pairs.forEach((p, i) => {
    const abob = !abo[p.donor.bloodGroup]?.includes(p.recipient.bloodGroup);
    const [rx, ry] = at(i, -1);
    const [dx, dy] = at(i, 1);
    const [lx, ly, ang] = at(i, 0, R + 30);
    const g = el("g", {
      class: `pair ${abob ? "abo" : "hla"}`, tabindex: 0, role: "button", "data-i": i,
      "data-tip": `${p.token}: ${p.recipientName} and ${p.donorName}. ${abob ? `Blood group ${p.donor.bloodGroup} cannot give to ${p.recipient.bloodGroup}` : "Blocked by antibodies"}`,
      "aria-label": `${p.donor.bloodGroup} to ${p.recipient.bloodGroup}, ${p.token}, ${abob ? "blocked by blood group" : "blocked by antibodies"}. Open the pair.`,
      style: `animation-delay:${120 + i * 55}ms`,
    }, nodeLayer);
    const big = R + 0;
    // the link that cannot hold: an arc on the ring with a break in its middle
    const a0 = Math.atan2(ry - C, rx - C), a1 = Math.atan2(dy - C, dx - C);
    const mid = (a0 + a1) / 2, gap = 0.012;
    const pt = (a) => `${(C + big * Math.cos(a)).toFixed(1)} ${(C + big * Math.sin(a)).toFixed(1)}`;
    el("path", { d: `M${pt(a0)} A${big} ${big} 0 0 1 ${pt(mid - gap)}`, class: "link" }, g);
    el("path", { d: `M${pt(mid + gap)} A${big} ${big} 0 0 1 ${pt(a1)}`, class: "link" }, g);
    el("circle", { cx: C + R * Math.cos(-Math.PI / 2 + (i / n) * Math.PI * 2), cy: C + R * Math.sin(-Math.PI / 2 + (i / n) * Math.PI * 2), r: 22, class: "hit" }, g);
    el("circle", { cx: rx, cy: ry, r: 6.5, class: "recipient" }, g);
    el("circle", { cx: dx, cy: dy, r: 6.5, class: "donor" }, g);
    const anchor = Math.cos(ang) > 0.3 ? "start" : Math.cos(ang) < -0.3 ? "end" : "middle";
    const t = el("text", { x: lx, y: ly + 4, "text-anchor": anchor, class: "label" }, g);
    t.textContent = `${p.donor.bloodGroup} to ${p.recipient.bloodGroup}`;
    const open = () => onSelect(p.token);
    g.addEventListener("click", open);
    g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(); } });
    const lit = (on) => {
      svg.classList.toggle("focus", on);
      g.classList.toggle("lit", on);
      for (const e of edgeLayer.children) if (+e.dataset.from === i || +e.dataset.to === i) e.classList.toggle("lit", on);
    };
    g.addEventListener("pointerenter", () => lit(true));
    g.addEventListener("pointerleave", () => lit(false));
    g.addEventListener("focus", () => lit(true));
    g.addEventListener("blur", () => lit(false));
  });

  // the centre: how many swaps close inside these walls
  const centre = el("g", { class: "centre" }, svg);
  el("circle", { cx: C, cy: C, r: 98, class: "c-back" }, centre);
  if (cycles.length) {
    const num = el("text", { x: C, y: C + 10, "text-anchor": "middle", class: "c-num" }, centre);
    num.textContent = String(cycles.length);
    const cap = el("text", { x: C, y: C + 36, "text-anchor": "middle", class: "c-cap" }, centre);
    cap.textContent = cycles.length === 1 ? "swap closes here" : "swaps close here";
  } else {
    const word = el("text", { x: C, y: C + 2, "text-anchor": "middle", class: "c-word" }, centre);
    word.textContent = "No swap";
    const cap = el("text", { x: C, y: C + 26, "text-anchor": "middle", class: "c-cap" }, centre);
    cap.textContent = "closes inside this hospital";
  }
  return { svg, edges, cycles };
}
