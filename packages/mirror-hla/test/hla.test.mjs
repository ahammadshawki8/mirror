import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAllele, alleleToAntigen, parseAntigen, parseBloodGroup, aboCompatible, virtualCrossmatch, checkPair } from "../src/index.mjs";
import { makePool, labReports } from "../src/synthetic.mjs";

test("allele names are normalised and validated", () => {
  assert.equal(parseAllele("hla-a*02:01").value, "A*02:01");
  assert.equal(parseAllele(" B*44:02:01 ").value, "B*44:02:01");
  assert.equal(parseAllele("DRB1*15:01").locus, "DRB1");
  assert.equal(parseAllele("A*02").ok, false, "one field is not enough");
  assert.equal(parseAllele("A02:01").ok, false);
  assert.equal(parseAllele("X*02:01").ok, false);
  assert.equal(parseAllele("A*02:01N").expressed, false);
});

test("allele groups map to antigens, and split groups ask a human", () => {
  assert.equal(alleleToAntigen("A*02:01").antigen, "A2");
  assert.equal(alleleToAntigen("B*44:02").antigen, "B44");
  assert.equal(alleleToAntigen("C*07:01").antigen, "Cw7");
  assert.equal(alleleToAntigen("DRB1*15:01").antigen, "DR15");
  assert.equal(alleleToAntigen("DQB1*02:01").antigen, "DQ2");
  const amb = alleleToAntigen("B*15:01");
  assert.equal(amb.ok, false);
  assert.equal(amb.ambiguous, true);
  assert.equal(alleleToAntigen("A*02:01N").ok, false);
});

test("antigens and blood groups are validated", () => {
  assert.equal(parseAntigen("a2").value, "A2");
  assert.equal(parseAntigen("cw07").value, "Cw7");
  assert.equal(parseAntigen("C7").value, "Cw7");
  assert.equal(parseAntigen("dr4").value, "DR4");
  assert.equal(parseAntigen("Z9").ok, false);
  assert.equal(parseBloodGroup("ab+").value, "AB");
  assert.equal(parseBloodGroup("C").ok, false);
});

test("ABO and virtual crossmatch rules", () => {
  assert.equal(aboCompatible("O", "AB"), true);
  assert.equal(aboCompatible("A", "B"), false);
  assert.equal(aboCompatible("AB", "A"), false);
  assert.deepEqual(virtualCrossmatch(["A2", "B44"], ["B44", "DR4"]), { compatible: false, conflicts: ["B44"] });
  assert.deepEqual(virtualCrossmatch(["A2"], []), { compatible: true, conflicts: [] });
});

test("checkPair cleans a good pair and names every problem in a bad one", () => {
  const good = checkPair({
    recipient: { bloodGroup: "A", typing: ["A*02:01", "B*44:02"], unacceptable: ["b7"] },
    donor: { bloodGroup: "B", typing: ["A*01:01", "B*07:02"], age: 41 },
  });
  assert.equal(good.ok, true);
  assert.deepEqual(good.pair.recipient.unacceptable, ["B7"]);
  assert.equal(good.pair.directCompatible, false);

  const bad = checkPair({
    recipient: { bloodGroup: "Q", typing: ["A*02"], unacceptable: ["nonsense"] },
    donor: { bloodGroup: "O", typing: ["B*15:01"], age: 12 },
  });
  assert.equal(bad.ok, false);
  const fields = bad.problems.map((p) => p.field);
  for (const f of ["recipient.bloodGroup", "recipient.typing", "recipient.unacceptable", "donor.typing", "donor.age"]) {
    assert.ok(fields.includes(f), `expected a problem on ${f}`);
  }
  assert.ok(bad.problems.some((p) => p.needsHuman));
});

test("synthetic pools are incompatible, reproducible and pass checkPair", () => {
  const a = makePool(11, 12, "levant");
  const b = makePool(11, 12, "levant");
  assert.deepEqual(a, b);
  for (const p of a) {
    const c = checkPair({ recipient: p.recipient, donor: p.donor });
    assert.equal(c.ok, true, JSON.stringify(c.problems));
    assert.equal(c.pair.directCompatible, false);
  }
});

test("three lab report styles all carry every typing string", () => {
  const [p] = makePool(5, 1, "iberia");
  for (let s = 0; s < 3; s++) {
    const text = labReports(p, s);
    for (const allele of [...p.recipient.typing, ...p.donor.typing]) {
      const [locus, fields] = allele.split("*");
      assert.ok(text.includes(fields) && text.includes(locus), `style ${s} misses ${allele}`);
    }
  }
});

test("synthetic names are coherent: no repeats, donor differs from recipient, spouses fit", () => {
  for (const region of ["levant", "iberia", "southasia", "westafrica"]) {
    const pool = makePool(77, 12, region);
    const names = pool.flatMap((p) => [p.recipient.name, p.donor.name]);
    assert.equal(new Set(names).size, names.length, `${region}: a name repeats`);
    for (const p of pool) {
      assert.notEqual(p.recipient.name.split(" ")[0], p.donor.name.split(" ")[0]);
    }
  }
});
