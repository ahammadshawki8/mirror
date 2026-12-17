// Synthetic donor-recipient pairs and the lab reports they would arrive in.
// Every person here is made up. Weights are rough and are not a population model;
// they only make pools that look plausible. Names come from small per-region lists.

import { aboCompatible, alleleToAntigen, virtualCrossmatch } from "./index.mjs";

/** Seeded random numbers (mulberry32), so a seed always gives the same pool. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (r, list) => list[Math.floor(r() * list.length)];
const weighted = (r, entries) => {
  const total = entries.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [v, w] of entries) {
    if ((x -= w) < 0) return v;
  }
  return entries[entries.length - 1][0];
};

// Blood group shares per region, in percent (Rh positive and negative added together):
// - levant, Jordan: national blood bank donors, Al Hroob et al., Medicina 2020;56(12):701,
//   https://pmc.ncbi.nlm.nih.gov/articles/PMC7765551
// - iberia, Portugal: Portuguese Blood Institute figures, as tabulated in Wikipedia's
//   "Blood type distribution by country"
// - southasia, Bangladesh: Dewan, Egyptian Journal of Medical Human Genetics 2015;16(2):141,
//   https://doi.org/10.1016/j.ejmhg.2015.01.002
// - westafrica, Ghana: Wikipedia's "Blood type distribution by country" (no primary source given)
const ABO_BY_REGION = {
  levant: [["O", 37.4], ["A", 36.8], ["B", 18.6], ["AB", 6.3]],
  iberia: [["O", 42.3], ["A", 46.6], ["B", 7.7], ["AB", 3.4]],
  southasia: [["O", 29.7], ["A", 26.8], ["B", 33.7], ["AB", 9.8]],
  westafrica: [["O", 58.3], ["A", 18.9], ["B", 19.6], ["AB", 3.0]],
};

const ALLELES = {
  A: ["A*01:01", "A*02:01", "A*03:01", "A*11:01", "A*24:02", "A*26:01", "A*29:02", "A*30:01", "A*31:01", "A*33:03", "A*68:01"],
  B: ["B*07:02", "B*08:01", "B*13:02", "B*18:01", "B*27:05", "B*35:01", "B*37:01", "B*38:01", "B*39:01", "B*44:02", "B*49:01", "B*51:01", "B*52:01", "B*53:01", "B*55:01", "B*57:01", "B*58:01"],
  C: ["C*01:02", "C*02:02", "C*04:01", "C*05:01", "C*06:02", "C*07:01", "C*07:02", "C*08:02", "C*12:03", "C*16:01"],
  DRB1: ["DRB1*01:01", "DRB1*03:01", "DRB1*04:01", "DRB1*07:01", "DRB1*08:01", "DRB1*09:01", "DRB1*10:01", "DRB1*11:01", "DRB1*12:01", "DRB1*13:01", "DRB1*15:01", "DRB1*16:01"],
};

const ANTIGEN_POOL = Object.values(ALLELES)
  .flat()
  .map((a) => alleleToAntigen(a).antigen);

const NAMES = {
  levant: { f: ["Leila", "Rana", "Huda", "Salma", "Dima", "Noor"], m: ["Omar", "Karim", "Yousef", "Tareq", "Sami", "Fadi"], s: ["Haddad", "Khoury", "Nasser", "Saleh", "Barakat", "Masri"] },
  iberia: { f: ["Ines", "Marta", "Beatriz", "Rita", "Joana", "Clara"], m: ["Tomas", "Rui", "Duarte", "Nuno", "Tiago", "Andre"], s: ["Ferreira", "Lopes", "Moreira", "Pinto", "Sousa", "Carvalho"] },
  southasia: { f: ["Ananya", "Meera", "Farzana", "Ishita", "Nusrat", "Priya"], m: ["Arjun", "Rafiq", "Vikram", "Imran", "Rohan", "Tanvir"], s: ["Rao", "Hossain", "Kulkarni", "Chowdhury", "Iyer", "Rahman"] },
  westafrica: { f: ["Adaeze", "Ama", "Fatou", "Ngozi", "Abena", "Aisha"], m: ["Kwame", "Chidi", "Moussa", "Kofi", "Emeka", "Ibrahim"], s: ["Mensah", "Okafor", "Diallo", "Boateng", "Adeyemi", "Sow"] },
};

// Each relation fixes the donor's gender and whether the donor shares the family name.
const RELATIONS = [
  ["brother", "m", true],
  ["sister", "f", true],
  ["wife", "f", true],
  ["husband", "m", true],
  ["son", "m", true],
  ["daughter", "f", true],
  ["cousin", null, true],
  ["friend", null, false],
];

function typing(r) {
  const out = [];
  for (const locus of Object.keys(ALLELES)) {
    out.push(pick(r, ALLELES[locus]), pick(r, ALLELES[locus]));
  }
  return out;
}

function antigensOf(t) {
  return [...new Set(t.map((a) => alleleToAntigen(a).antigen))].sort();
}

/**
 * Makes one incompatible pair: the donor cannot give to their own recipient
 * because of blood group or an antibody against one of the donor's antigens.
 */
export function makePair(r, { region = "levant", index = 0, usedNames = new Set() } = {}) {
  const names = NAMES[region] || NAMES.levant;
  for (let attempt = 0; attempt < 500; attempt++) {
    const [relation, donorGender, sameFamily] = pick(r, RELATIONS);
    // A wife or husband implies the other spouse's gender.
    const recipientFemale = relation === "husband" ? true : relation === "wife" ? false : r() < 0.5;
    const surname = pick(r, names.s);
    const recipientName = `${pick(r, recipientFemale ? names.f : names.m)} ${surname}`;
    const donorFemale = donorGender ? donorGender === "f" : r() < 0.5;
    let donorFirst = pick(r, donorFemale ? names.f : names.m);
    if (recipientName.startsWith(donorFirst + " ")) continue;
    const donorSurname = sameFamily ? surname : pick(r, names.s.filter((x) => x !== surname));
    const donorName = `${donorFirst} ${donorSurname}`;
    // Keep names unique while the lists allow; large simulator pools reuse them.
    if (attempt < 250 && (usedNames.has(recipientName) || usedNames.has(donorName))) continue;
    const recipient = {
      name: recipientName,
      bloodGroup: weighted(r, ABO_BY_REGION[region] || ABO_BY_REGION.levant),
      typing: typing(r),
      age: 18 + Math.floor(r() * 55),
    };
    const sensitised = r() < 0.45;
    const nAb = sensitised ? 1 + Math.floor(r() * 7) : 0;
    const unacceptable = [];
    while (unacceptable.length < nAb) {
      const ag = pick(r, ANTIGEN_POOL);
      if (!antigensOf(recipient.typing).includes(ag) && !unacceptable.includes(ag)) unacceptable.push(ag);
    }
    recipient.unacceptable = unacceptable.sort();
    const donor = {
      name: donorName,
      relation,
      bloodGroup: weighted(r, ABO_BY_REGION[region] || ABO_BY_REGION.levant),
      typing: typing(r),
      age: 22 + Math.floor(r() * 46),
      renalArteries: r() < 0.2 ? 2 : 1,
      egfr: 70 + Math.floor(r() * 45),
      bmi: Math.round((20 + r() * 13) * 10) / 10,
    };
    const abo = aboCompatible(donor.bloodGroup, recipient.bloodGroup);
    const xm = virtualCrossmatch(antigensOf(donor.typing), recipient.unacceptable);
    if (!abo || !xm.compatible) {
      usedNames.add(recipientName);
      usedNames.add(donorName);
      return { index, region, recipient, donor, reason: !abo ? "blood group" : `antibodies against ${xm.conflicts.join(", ")}` };
    }
  }
  throw new Error("could not make an incompatible pair");
}

/** Makes a pool of incompatible pairs for one hospital. */
export function makePool(seed, n, region) {
  const r = rng(seed);
  const usedNames = new Set();
  return Array.from({ length: n }, (_, i) => makePair(r, { region, index: i, usedNames }));
}

const pad = (s, n) => String(s).padEnd(n);

/**
 * Writes the lab reports for a pair in one of three lab styles, the way they
 * reach a coordinator: different layouts, different words, sometimes missing a field.
 */
export function labReports(pair, style = 0) {
  const { recipient: R, donor: D } = pair;
  const pairs = (t) => {
    const by = {};
    for (const a of t) (by[a.split("*")[0]] ||= []).push(a.split("*")[1]);
    return by;
  };
  if (style % 3 === 0) {
    const row = (p, t) =>
      Object.entries(pairs(t))
        .map(([l, v]) => `${pad(`HLA-${l}`, 8)} ${v.join("  ")}`)
        .join("\n");
    return [
      "HISTOCOMPATIBILITY LABORATORY  /  TYPING REPORT",
      `Patient: ${R.name}    Role: recipient    ABO/Rh: ${R.bloodGroup} pos    Age: ${R.age}`,
      "Method: NGS, 2-field",
      row("R", R.typing),
      `Unacceptable antigens (SAB, MFI > 3000): ${R.unacceptable.length ? R.unacceptable.join(", ") : "none listed"}`,
      "",
      `Donor: ${D.name} (${D.relation})    ABO/Rh: ${D.bloodGroup} pos    Age: ${D.age}`,
      row("D", D.typing),
      `Imaging: ${D.renalArteries} renal arter${D.renalArteries > 1 ? "ies" : "y"} on the left kidney. eGFR ${D.egfr}. BMI ${D.bmi}.`,
    ].join("\n");
  }
  if (style % 3 === 1) {
    return [
      `Tissue typing summary for living donation work-up.`,
      `The intended recipient, ${R.name}, aged ${R.age}, is blood group ${R.bloodGroup}. High-resolution typing shows ${R.typing.join(", ")}.`,
      R.unacceptable.length
        ? `Single antigen bead testing identified antibodies to ${R.unacceptable.join(", ")}; these are listed as unacceptable.`
        : `No donor-specific antibodies of concern were detected on single antigen beads.`,
      `The proposed donor, ${D.name}, the recipient's ${D.relation}, is ${D.age} years old and group ${D.bloodGroup}. Typing: ${D.typing.join(", ")}.`,
      `CT angiography: ${D.renalArteries === 2 ? "two arteries" : "single artery"}. Measured GFR approximately ${D.egfr} mL/min/1.73m2.`,
    ].join("\n");
  }
  const cols = (t) => t.map((a) => a.replace("*", " ")).join(" | ");
  return [
    "REC  " + R.name.toUpperCase(),
    `  grp=${R.bloodGroup}  age=${R.age}`,
    `  hla: ${cols(R.typing)}`,
    `  UA: ${R.unacceptable.join(" ") || "-"}`,
    "DON  " + D.name.toUpperCase() + ` [${D.relation}]`,
    `  grp=${D.bloodGroup}  age=${D.age}  arteries=${D.renalArteries}  egfr=${D.egfr}`,
    `  hla: ${cols(D.typing)}`,
  ].join("\n");
}
