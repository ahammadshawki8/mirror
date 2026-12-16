import { test } from "node:test";
import assert from "node:assert/strict";
import { redact } from "../src/redact.mjs";
import { makePool, labReports } from "../src/synthetic.mjs";

test("full names, parts and shared family names are replaced", () => {
  const text = "Patient: Rana Saleh. Donor: DIMA SALEH (daughter). Saleh family. Ranaldo stays.";
  const out = redact(text, "Rana Saleh", "Dima Saleh");
  assert.equal(out, "Patient: [RECIPIENT]. Donor: [DONOR] (daughter). [FAMILY NAME] family. Ranaldo stays.");
});

test("no name from 200 synthetic reports survives redaction", () => {
  for (const region of ["levant", "iberia", "southasia", "westafrica"]) {
    const pool = makePool(9, 50, region);
    pool.forEach((p, i) => {
      const out = redact(labReports(p, i), p.recipient.name, p.donor.name);
      for (const part of [...p.recipient.name.split(" "), ...p.donor.name.split(" ")]) {
        assert.ok(!new RegExp(`\\b${part}\\b`, "i").test(out), `${part} survived in ${region} #${i}`);
      }
    });
  }
});
