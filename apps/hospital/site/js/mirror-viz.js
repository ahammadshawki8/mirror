// The Mirror: a pair drawn as recipient and donor facing each other across a
// hairline axis. Left of the mirror, the recipient's antibody targets (rings);
// right of it, the donor's antigens (dots). Where an antibody meets a donor
// antigen, a crimson thread crosses the mirror: that is why this donor cannot
// give to their own person. Blood groups sit on top as light numerals.

const NS = "http://www.w3.org/2000/svg";
const LOCI = [
  ["A", "A"],
  ["B", "B"],
  ["Cw", "C"],
  ["DR", "DR"],
  ["DQ", "DQ"],
];
const ABO = { O: ["O", "A", "B", "AB"], A: ["A", "AB"], B: ["B", "AB"], AB: ["AB"] };

function el(name, attrs = {}, text) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const locusOf = (antigen) => LOCI.find(([p]) => antigen.startsWith(p) && /\d/.test(antigen.slice(p.length, p.length + 1)))?.[0];

/**
 * Builds the Mirror for a pair.
 * @param {{recipient:{bloodGroup:string, unacceptable:string[]}, donor:{bloodGroup:string, antigens:string[]}}} pair
 * @param {{animate?:boolean, compact?:boolean}} opts
 * @returns {{svg: SVGSVGElement, conflicts: string[], aboOk: boolean}}
 */
export function buildMirror(pair, { animate = true, compact = false, width } = {}) {
  const W = width || (compact ? 460 : 760);
  const cx = W / 2;
  const donorAg = [...new Set(pair.donor.antigens || [])];
  const unacc = [...new Set(pair.recipient.unacceptable || [])];
  const conflicts = donorAg.filter((a) => unacc.includes(a));
  const aboOk = ABO[pair.donor.bloodGroup]?.includes(pair.recipient.bloodGroup) ?? false;

  const rows = LOCI.map(([p, label]) => ({
    p,
    label,
    donor: donorAg.filter((a) => locusOf(a) === p),
    rec: unacc.filter((a) => locusOf(a) === p),
  })).filter((r) => r.donor.length || r.rec.length);

  const top = compact ? 92 : 112;
  const step = compact ? 30 : 36;
  const gap = compact ? 60 : 64;
  const off = compact ? 84 : 118;
  const H = top + rows.length * step + 18;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: `mirror${animate ? " animate" : ""}`, role: "img" });
  svg.append(el("title", {}, describe(pair, conflicts, aboOk)));

  // the mirror itself
  svg.append(el("line", { x1: cx, y1: 6, x2: cx, y2: H - 4, class: "m-axis" }));

  // blood groups as light numerals, recipient left, donor right
  const ny = compact ? 46 : 58;
  svg.append(el("text", { x: cx - off, y: ny, class: "m-num", "text-anchor": "end" }, pair.recipient.bloodGroup || "?"));
  svg.append(el("text", { x: cx + off, y: ny, class: "m-num", "text-anchor": "start" }, pair.donor.bloodGroup || "?"));
  svg.append(el("text", { x: cx - off, y: ny + 22, class: "m-cap", "text-anchor": "end" }, "Recipient, blood group"));
  svg.append(el("text", { x: cx + off, y: ny + 22, class: "m-cap", "text-anchor": "start" }, "Donor, blood group"));

  // donor's blood flowing toward the recipient, crossing the mirror
  const ay = ny - 14;
  const fx = off - 26;
  svg.append(el("path", { d: `M ${cx + fx} ${ay} L ${cx - fx} ${ay}`, class: `m-flow ${aboOk ? "ok" : "no"}` }));
  svg.append(el("path", { d: `M ${cx - fx + 8} ${ay - 5} L ${cx - fx} ${ay} L ${cx - fx + 8} ${ay + 5}`, class: `m-flow ${aboOk ? "ok" : "no"}` }));
  if (!aboOk) {
    svg.append(el("path", { d: `M ${cx - 6} ${ay - 6} L ${cx + 6} ${ay + 6} M ${cx + 6} ${ay - 6} L ${cx - 6} ${ay + 6}`, class: "m-cross" }));
  }
  svg.append(el("text", { x: cx, y: ay + 18, class: "m-cap center", "text-anchor": "middle" }, aboOk ? "Blood group fits" : "Blood group blocks"));

  // antigen rows
  rows.forEach((r, i) => {
    const y = top + i * step + 10;
    const recX = (j) => cx - 44 - j * Math.min(gap, (cx - 84) / Math.max(1, r.rec.length - 1 || 1));
    const donX = (j) => cx + 44 + j * gap;

    // a faint guide for the row, out to its last node on each side
    const left = r.rec.length ? recX(r.rec.length - 1) - 34 : cx - 30;
    const right = r.donor.length ? donX(r.donor.length - 1) + 34 : cx + 30;
    svg.append(el("line", { x1: left, y1: y, x2: right, y2: y, class: "m-guide" }));

    r.donor.forEach((a, j) => {
      const hit = conflicts.includes(a);
      const g = el("g", { class: `m-node donor${hit ? " hit" : ""}`, style: `animation-delay:${80 + j * 40 + i * 30}ms` });
      g.append(el("circle", { cx: donX(j), cy: y, r: hit ? 5 : 4 }));
      g.append(el("text", { x: donX(j) + 9, y: y + 4, "text-anchor": "start" }, a));
      svg.append(g);
    });
    r.rec.forEach((a, j) => {
      const hit = conflicts.includes(a);
      const g = el("g", { class: `m-node ring${hit ? " hit" : ""}`, style: `animation-delay:${80 + j * 40 + i * 30}ms` });
      g.append(el("circle", { cx: recX(j), cy: y, r: hit ? 5 : 4 }));
      g.append(el("text", { x: recX(j) - 9, y: y + 4, "text-anchor": "end" }, a));
      svg.append(g);
    });

    // threads: an antibody that meets a donor antigen
    r.donor.forEach((a, j) => {
      const k = r.rec.indexOf(a);
      if (k < 0) return;
      const x1 = donX(j);
      const x2 = recX(k);
      const lift = Math.min(step - 10, 12 + Math.abs(x1 - x2) * 0.08);
      const d = `M ${x1} ${y} C ${x1 - 10} ${y - lift} ${x2 + 10} ${y - lift} ${x2} ${y}`;
      svg.append(el("path", { d, class: "m-thread-glow" }));
      svg.append(el("path", { d, class: "m-thread", pathLength: 1 }));
    });

    // the locus sits on the mirror
    svg.append(el("rect", { x: cx - 14, y: y - 8, width: 28, height: 16, rx: 4, class: "m-locus-bg" }));
    svg.append(el("text", { x: cx, y: y + 4, class: "m-locus", "text-anchor": "middle" }, r.label));
  });

  if (!rows.length) {
    svg.append(el("text", { x: cx, y: top + 14, class: "m-cap center", "text-anchor": "middle" }, "No typing yet"));
  }
  return { svg, conflicts, aboOk };
}

export function describe(pair, conflicts, aboOk) {
  const parts = [];
  parts.push(aboOk ? `Blood group ${pair.donor.bloodGroup} can give to ${pair.recipient.bloodGroup}.` : `Blood group ${pair.donor.bloodGroup} cannot give to ${pair.recipient.bloodGroup}.`);
  if (conflicts.length) parts.push(`The recipient has antibodies against the donor's ${conflicts.join(", ")}.`);
  else parts.push("No antibody meets a donor antigen.");
  return parts.join(" ");
}

/** A quiet field of dots for empty states, in the spirit of a body scan. */
export function dotField({ width = 560, height = 150, seed = 7 } = {}) {
  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, class: "dotfield", "aria-hidden": "true" });
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 46; col++) {
      const x = 14 + col * 11.8 + (row % 2) * 5.9;
      const arch = Math.sin((col / 45) * Math.PI);
      const y = 20 + row * 13 + (1 - arch) * 22;
      const fade = arch * (1 - row / 11);
      if (r() > fade + 0.05) continue;
      svg.append(el("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 1.25, class: "dot", style: `opacity:${(0.25 + fade * 0.6).toFixed(2)}` }));
    }
  }
  for (const [x, y, cls] of [
    [150, 52, "waits"],
    [392, 40, "human"],
    [286, 86, "waits"],
  ]) {
    svg.append(el("rect", { x: x - 8, y: y - 8, width: 16, height: 16, rx: 5, class: `marker ${cls}` }));
    svg.append(el("circle", { cx: x, cy: y, r: 2, class: `marker-dot ${cls}` }));
  }
  return svg;
}
