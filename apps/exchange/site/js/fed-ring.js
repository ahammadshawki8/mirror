// The federation ring: every waiting pair of every hospital on one circle, grouped by
// hospital in its colour. Faint chords are compatible donor-to-recipient links the
// hospitals found by private matching; the round's loops are drawn bold and flowing.
// Built from the round's public input only: tokens and edges, no medical data.

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent?.append(n);
  return n;
};

export function buildFedRing({ pairs, edges, loops, hospitals, declined = [] }) {
  const S = 600, C = S / 2, R = 214;
  const svg = el("svg", { viewBox: `0 0 ${S} ${S}`, class: "ring fed", role: "img", "aria-label": "Every waiting pair across the federation, and the loops this round found" });
  const defs = el("defs", {}, svg);
  const f = el("filter", { id: "fed-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
  el("feGaussianBlur", { stdDeviation: 3 }, f);
  el("circle", { cx: C, cy: C, r: R + 46, class: "orbit spin" }, svg);
  el("circle", { cx: C, cy: C, r: R, class: "orbit main" }, svg);

  const codes = hospitals.map((h) => h.code);
  const color = Object.fromEntries(hospitals.map((h) => [h.code, h.accent]));
  const byHosp = codes.map((c) => pairs.filter((p) => p.id.startsWith(`${c}-`)).map((p) => p.id).sort());
  const gap = 0.16; // radians between hospitals
  const total = pairs.length || 1;
  const span = Math.PI * 2 - gap * codes.length;
  const pos = {};
  let a = -Math.PI / 2 + gap / 2;
  byHosp.forEach((ids, hi) => {
    const start = a;
    ids.forEach((id, i) => {
      const t = a + (span / total) * (i + 0.5);
      pos[id] = { x: C + R * Math.cos(t), y: C + R * Math.sin(t), t, h: codes[hi] };
    });
    a += (span / total) * ids.length;
    const end = a;
    if (ids.length) {
      // the hospital's arc and its code outside it
      const arcR = R + 22;
      const p0 = { x: C + arcR * Math.cos(start), y: C + arcR * Math.sin(start) };
      const p1 = { x: C + arcR * Math.cos(end), y: C + arcR * Math.sin(end) };
      el("path", { d: `M${p0.x} ${p0.y} A${arcR} ${arcR} 0 ${end - start > Math.PI ? 1 : 0} 1 ${p1.x} ${p1.y}`, class: "h-arc", pathLength: 1, stroke: color[codes[hi]], style: `animation-delay:${hi * 120}ms` }, svg);
      const mid = (start + end) / 2;
      const lx = C + (R + 46) * Math.cos(mid), ly = C + (R + 46) * Math.sin(mid);
      const label = el("text", { x: lx, y: ly + 5, "text-anchor": Math.cos(mid) > 0.3 ? "start" : Math.cos(mid) < -0.3 ? "end" : "middle", class: "h-label", fill: color[codes[hi]] }, svg);
      label.textContent = codes[hi];
    }
    a += gap;
  });

  const inLoop = new Set();
  for (const l of loops) {
    const ids = l.key.slice(2).split(",");
    ids.forEach((id, i) => inLoop.add(`${id}>${ids[(i + 1) % ids.length]}`));
  }
  const out = new Set(declined.map((d) => `${d.from}>${d.to}`));
  const chord = (p, q, bend = 0.18) => {
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    return `M${p.x.toFixed(1)} ${p.y.toFixed(1)} Q${(C + (mx - C) * bend).toFixed(1)} ${(C + (my - C) * bend).toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  };
  const edgeLayer = el("g", { class: "edges" }, svg);
  edges.forEach((e, k) => {
    const p = pos[e.from], q = pos[e.to];
    if (!p || !q || inLoop.has(`${e.from}>${e.to}`)) return;
    el("path", { d: chord(p, q), class: `edge-line faint${p.h !== q.h ? " cross" : ""}`, pathLength: 1, style: `animation-delay:${300 + (k % 40) * 12}ms` }, edgeLayer);
  });
  for (const d of declined) {
    const p = pos[d.from], q = pos[d.to];
    if (p && q) el("path", { d: chord(p, q), class: "edge-declined" }, edgeLayer);
  }
  const loopLayer = el("g", { class: "loops" }, svg);
  loops.forEach((l, li) => {
    const ids = l.key.slice(2).split(",");
    const g = el("g", { class: "loop", "data-key": l.key }, loopLayer);
    ids.forEach((id, i) => {
      const p = pos[id], q = pos[ids[(i + 1) % ids.length]];
      if (!p || !q) return;
      const d = chord(p, q, 0.42);
      el("path", { d, class: "edge-glow", filter: "url(#fed-glow)", style: `animation-delay:${900 + li * 220}ms` }, g);
      el("path", { d, class: "edge-line loop-line", pathLength: 1, style: `animation-delay:${700 + li * 220 + i * 90}ms` }, g);
      el("path", { d, class: "edge-flow" }, g);
      if (out.has(`${id}>${ids[(i + 1) % ids.length]}`)) g.classList.add("has-declined");
    });
  });
  const nodes = el("g", { class: "nodes" }, svg);
  Object.entries(pos).forEach(([id, p], i) => {
    const g = el("g", { class: `fnode${[...inLoop].some((k) => k.startsWith(`${id}>`)) ? " in-loop" : ""}`, "data-tip": id, style: `animation-delay:${100 + i * 25}ms` }, nodes);
    el("circle", { cx: p.x, cy: p.y, r: 7, fill: color[p.h], class: "dot" }, g);
    el("circle", { cx: p.x, cy: p.y, r: 13, class: "halo", stroke: color[p.h] }, g);
  });
  const centre = el("g", { class: "centre" }, svg);
  el("circle", { cx: C, cy: C, r: 62, class: "c-back" }, centre);
  const transplants = loops.reduce((n, l) => n + l.key.slice(2).split(",").length, 0);
  const n1 = el("text", { x: C, y: C + 6, "text-anchor": "middle", class: "c-num" }, centre);
  n1.textContent = transplants ? String(transplants) : "None";
  const n2 = el("text", { x: C, y: C + 36, "text-anchor": "middle", class: "c-cap" }, centre);
  n2.textContent = transplants === 1 ? "transplant this round" : "transplants this round";
  return svg;
}
