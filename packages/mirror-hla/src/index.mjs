// mirror-hla: the plain-code checks MIRROR runs on every value an agent reads
// from a lab report. A model may read a messy report; this code decides whether
// what it read is valid.
//
// Scope, stated honestly: this is a research prototype. It validates HLA allele
// *names* (WHO nomenclature syntax), maps an allele group to its antigen where
// the mapping is one-to-one at the antigen level, and flags groups whose antigen
// depends on more than the first field. It does not ship or alter the
// IPD-IMGT/HLA allele files (their licence forbids derivatives).

/** Loci MIRROR uses for kidney matching and their antigen prefixes. */
export const LOCI = Object.freeze({
  A: { antigen: "A" },
  B: { antigen: "B" },
  C: { antigen: "Cw" },
  DRB1: { antigen: "DR" },
  DQB1: { antigen: "DQ" },
});

export const BLOOD_GROUPS = Object.freeze(["O", "A", "B", "AB"]);

// Allele groups whose first field does not name one antigen. The antigen then
// needs more of the allele (or the lab's serology) and MIRROR asks a human.
const AMBIGUOUS_GROUPS = new Set(["B*15", "B*40", "B*14", "C*03", "DRB1*14", "DQB1*03", "DQB1*05", "DQB1*06"]);

// First-field groups that map to a differently numbered antigen.
const GROUP_ANTIGEN = new Map([
  ["DQB1*02", "DQ2"],
  ["DQB1*04", "DQ4"],
  ["C*01", "Cw1"],
  ["C*02", "Cw2"],
  ["C*04", "Cw4"],
  ["C*05", "Cw5"],
  ["C*06", "Cw6"],
  ["C*07", "Cw7"],
  ["C*08", "Cw8"],
]);

const ALLELE_RE = /^(A|B|C|DRB1|DQB1)\*(\d{2,3})(?::(\d{2,3})){0,3}([NLSCAQ])?$/;
const ANTIGEN_RE = /^(A|B|Cw|DR|DQ)(\d{1,3})$/;

/**
 * Normalises and validates one HLA allele name, such as "A*02:01" or "hla-b*44:02".
 * @returns {{ok:true, value:string, locus:string, group:string, fields:string[]} | {ok:false, reason:string}}
 */
export function parseAllele(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "An allele must be text, such as A*02:01." };
  const s = raw.trim().toUpperCase().replace(/^HLA-/, "").replace(/\s+/g, "");
  const m = ALLELE_RE.exec(s);
  if (!m) {
    return { ok: false, reason: `"${raw}" is not an HLA allele name. Expected a locus (A, B, C, DRB1 or DQB1), "*", then fields such as 02:01.` };
  }
  const locus = m[1];
  const fields = s.slice(locus.length + 1).replace(/[NLSCAQ]$/, "").split(":");
  if (fields.length < 2) {
    return { ok: false, reason: `"${raw}" has only one field. Ask the lab for at least two fields, such as ${locus}*${fields[0]}:01.` };
  }
  if (/[NQ]$/.test(s)) {
    return { ok: true, value: s, locus, group: `${locus}*${fields[0]}`, fields, expressed: false };
  }
  return { ok: true, value: s, locus, group: `${locus}*${fields[0]}`, fields, expressed: true };
}

/**
 * Maps an allele to the antigen used for a virtual crossmatch.
 * @returns {{ok:true, antigen:string} | {ok:false, ambiguous?:true, reason:string}}
 */
export function alleleToAntigen(raw) {
  const a = parseAllele(raw);
  if (!a.ok) return a;
  if (!a.expressed) return { ok: false, reason: `${a.value} is a null or questionable allele and has no antigen.` };
  if (AMBIGUOUS_GROUPS.has(a.group)) {
    return { ok: false, ambiguous: true, reason: `${a.group} covers several antigens. Confirm the antigen from the lab's serology.` };
  }
  if (GROUP_ANTIGEN.has(a.group)) return { ok: true, antigen: GROUP_ANTIGEN.get(a.group) };
  const n = String(Number(a.fields[0]));
  return { ok: true, antigen: `${LOCI[a.locus].antigen}${n}` };
}

/** Validates an antigen name such as "A2", "Cw7", "DR15", "DQ7". */
export function parseAntigen(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "An antigen must be text, such as A2 or DR4." };
  let s = raw.trim().replace(/^HLA-/i, "").replace(/\s+/g, "");
  s = s.replace(/^cw/i, "Cw").replace(/^dr/i, "DR").replace(/^dq/i, "DQ").replace(/^([ab])/i, (x) => x.toUpperCase());
  if (/^C(\d)/.test(s)) s = s.replace(/^C/, "Cw");
  const m = ANTIGEN_RE.exec(s);
  if (!m) return { ok: false, reason: `"${raw}" is not an antigen name such as A2, B44, Cw7, DR4 or DQ7.` };
  return { ok: true, value: `${m[1]}${Number(m[2])}` };
}

/** Validates a blood group. */
export function parseBloodGroup(raw) {
  const s = String(raw || "").trim().toUpperCase().replace(/\s+/g, "").replace(/[+-]$/, "");
  return BLOOD_GROUPS.includes(s) ? { ok: true, value: s } : { ok: false, reason: `"${raw}" is not a blood group (O, A, B or AB).` };
}

/** ABO rule for kidney donation: O gives to all, A to A and AB, B to B and AB, AB to AB. */
export function aboCompatible(donor, recipient) {
  if (donor === "O") return true;
  if (donor === "A") return recipient === "A" || recipient === "AB";
  if (donor === "B") return recipient === "B" || recipient === "AB";
  return recipient === "AB";
}

/**
 * The plain virtual crossmatch, used inside one hospital. Across hospitals the
 * same test runs as private set intersection, so neither side sees the other's sets.
 * @returns {{compatible:boolean, conflicts:string[]}}
 */
export function virtualCrossmatch(donorAntigens, unacceptable) {
  const bad = new Set(unacceptable);
  const conflicts = [...new Set(donorAntigens)].filter((x) => bad.has(x)).sort();
  return { compatible: conflicts.length === 0, conflicts };
}

/**
 * Checks a whole donor-recipient pair as an agent proposes it from lab reports.
 * Returns the cleaned pair or a list of problems, each tied to a field.
 */
export function checkPair(input) {
  const problems = [];
  const out = { recipient: {}, donor: {} };

  for (const role of ["recipient", "donor"]) {
    const part = input?.[role] || {};
    const bg = parseBloodGroup(part.bloodGroup);
    if (bg.ok) out[role].bloodGroup = bg.value;
    else problems.push({ field: `${role}.bloodGroup`, reason: bg.reason });

    const typing = Array.isArray(part.typing) ? part.typing : [];
    if (typing.length === 0) problems.push({ field: `${role}.typing`, reason: `The ${role}'s HLA typing is missing.` });
    out[role].typing = [];
    out[role].antigens = [];
    for (const allele of typing) {
      const a = parseAllele(allele);
      if (!a.ok) {
        problems.push({ field: `${role}.typing`, reason: a.reason });
        continue;
      }
      out[role].typing.push(a.value);
      const ag = alleleToAntigen(a.value);
      if (ag.ok) out[role].antigens.push(ag.antigen);
      else problems.push({ field: `${role}.typing`, reason: ag.reason, needsHuman: Boolean(ag.ambiguous) });
    }
    out[role].antigens = [...new Set(out[role].antigens)].sort();
  }

  out.recipient.unacceptable = [];
  for (const x of input?.recipient?.unacceptable || []) {
    const ag = parseAntigen(x);
    if (ag.ok) out.recipient.unacceptable.push(ag.value);
    else problems.push({ field: "recipient.unacceptable", reason: ag.reason });
  }
  out.recipient.unacceptable = [...new Set(out.recipient.unacceptable)].sort();

  const age = Number(input?.donor?.age);
  if (Number.isInteger(age) && age >= 18 && age <= 80) out.donor.age = age;
  else problems.push({ field: "donor.age", reason: "Donor age must be a whole number from 18 to 80." });

  if (problems.length === 0) {
    out.directCompatible =
      aboCompatible(out.donor.bloodGroup, out.recipient.bloodGroup) &&
      virtualCrossmatch(out.donor.antigens, out.recipient.unacceptable).compatible;
  }
  return problems.length ? { ok: false, problems } : { ok: true, pair: out };
}
