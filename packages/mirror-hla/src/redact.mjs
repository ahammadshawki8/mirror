// Removes typed names from a lab report before any model reads it.

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces every typed name in a report before any model reads it. Full names go
 * first, then each part of three letters or more, longest first. A part both
 * names share, such as a family name, becomes [FAMILY NAME].
 */
export function redact(text, recipientName, donorName) {
  const r = recipientName.trim();
  const d = donorName.trim();
  const parts = (n) => n.split(/\s+/).filter((w) => w.length >= 3).map((w) => w.toLowerCase());
  const rp = new Set(parts(r));
  const dp = new Set(parts(d));
  const swaps = [];
  if (r) swaps.push([r, "[RECIPIENT]"]);
  if (d) swaps.push([d, "[DONOR]"]);
  for (const p of new Set([...rp, ...dp])) {
    swaps.push([p, rp.has(p) && dp.has(p) ? "[FAMILY NAME]" : rp.has(p) ? "[RECIPIENT]" : "[DONOR]"]);
  }
  swaps.sort((a, b) => b[0].length - a[0].length);
  for (const [name, tag] of swaps) {
    text = text.replace(new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, "giu"), tag);
  }
  return text;
}

