// The hospital desk's page object. The page's own buttons and the assistant's
// actions call the same methods, so both follow one set of rules.
// Private values (names) live only in this page and the hospital's own server.
import { checkPair } from "./js/mirror-hla/index.mjs";
import { redact } from "./js/mirror-hla/redact.mjs";

const $ = (s) => document.querySelector(s);
const list = (text) =>
  String(text || "")
    .split(/[\s,;|]+/)
    .map((x) => x.trim())
    .filter(Boolean);

class DeskPage {
  constructor() {
    this.state = { hospital: null, mode: "demo", version: 0, pairs: [], today: "" };
    this.lastSeen = "";
    this.freshToken = null;
  }

  // ---------- loading and rendering ----------

  async load() {
    const res = await fetch("/api/state", { credentials: "same-origin" });
    this.state = await res.json();
    this.render();
    return this.state;
  }

  render() {
    const { mode, pairs } = this.state;
    $("#mode-label").textContent = mode === "coordinator" ? "Live pool, coordinator" : "Demo sandbox";
    $("#mode-label").className = `status ${mode === "coordinator" ? "holds" : "waits"}`;
    $("#reset-demo").hidden = mode !== "demo";
    const active = pairs.filter((p) => p.status !== "withdrawn");
    $("#pool-count").textContent = `${active.length} waiting`;
    const body = $("#pool-table tbody");
    body.replaceChildren(
      ...pairs.map((p) => {
        const tr = document.createElement("tr");
        if (p.token === this.freshToken) tr.className = "fresh";
        const why = this.whyIncompatible(p);
        tr.append(
          cell(p.token, "token"),
          cell2(p.recipientName, `Group ${p.recipient.bloodGroup}, ${p.recipient.unacceptable.length} unacceptable antigen${p.recipient.unacceptable.length === 1 ? "" : "s"}`),
          cell2(p.donorName, `${capital(p.relation)}, group ${p.donor.bloodGroup}, age ${p.donor.age}`),
          cell(why),
          statusCell(p.status),
        );
        return tr;
      }),
    );
  }

  whyIncompatible(p) {
    const abo = { O: ["O", "A", "B", "AB"], A: ["A", "AB"], B: ["B", "AB"], AB: ["AB"] };
    if (!abo[p.donor.bloodGroup].includes(p.recipient.bloodGroup)) {
      return `Blood group ${p.donor.bloodGroup} cannot give to ${p.recipient.bloodGroup}`;
    }
    const hit = p.donor.antigens.filter((a) => p.recipient.unacceptable.includes(a));
    return hit.length ? `Antibodies against ${hit.join(", ")}` : "Checked by the lab";
  }

  // ---------- what the model may read ----------

  /** The pool as the assistant may see it: tokens and clinical summaries, never names. */
  modelState() {
    return {
      hospital: this.state.hospital?.name,
      mode: this.state.mode,
      today: this.state.today,
      poolVersion: this.state.version,
      pairs: this.state.pairs.map((p) => ({
        token: p.token,
        status: p.status,
        recipient: { bloodGroup: p.recipient.bloodGroup, unacceptableAntigens: p.recipient.unacceptable.length },
        donor: { bloodGroup: p.donor.bloodGroup, age: p.donor.age },
        whyNotDirect: this.whyIncompatible(p),
      })),
      intake: {
        namesEntered: Boolean($("#recipient-name").value.trim() && $("#donor-name").value.trim()),
        reportPasted: $("#report").value.trim().length > 0,
      },
    };
  }

  /** The pasted report with every typed name, and each part of it, replaced. */
  redactedReport() {
    return redact($("#report").value, $("#recipient-name").value, $("#donor-name").value);
  }

  readReport() {
    const report = $("#report").value.trim();
    if (!report) return { ok: false, reason: "No report is pasted yet. Ask the coordinator to paste it or press Load today's report." };
    if (!$("#recipient-name").value.trim() || !$("#donor-name").value.trim()) {
      return { ok: false, reason: "Enter the recipient's and donor's names in the page's boxes first, so they can be removed before you read the report." };
    }
    const text = this.redactedReport();
    this.lastSeen = text;
    $("#seen").textContent = text;
    return { ok: true, report: text, note: "Names were replaced with [RECIPIENT] and [DONOR] on this page." };
  }

  // ---------- the check form ----------

  draftFromForm() {
    const num = (sel) => ($(sel).value === "" ? undefined : Number($(sel).value));
    return {
      recipient: { bloodGroup: $("#r-blood").value, typing: list($("#r-typing").value), unacceptable: list($("#r-unacceptable").value) },
      donor: { bloodGroup: $("#d-blood").value, typing: list($("#d-typing").value), age: num("#d-age"), renalArteries: num("#d-arteries"), egfr: num("#d-egfr") },
    };
  }

  /** Fills the check form with values the assistant read, then checks them. A write. */
  fillDraft(d) {
    const set = (sel, v) => {
      if (v !== undefined && v !== null) $(sel).value = Array.isArray(v) ? v.join(", ") : String(v);
    };
    set("#r-blood", d.recipient?.bloodGroup);
    set("#r-typing", d.recipient?.typing);
    set("#r-unacceptable", d.recipient?.unacceptable ?? []);
    set("#d-blood", d.donor?.bloodGroup);
    set("#d-typing", d.donor?.typing);
    set("#d-age", d.donor?.age);
    set("#d-arteries", d.donor?.renalArteries);
    set("#d-egfr", d.donor?.egfr);
    $("#review").scrollIntoView({ block: "nearest", behavior: "smooth" });
    return this.checkDraft();
  }

  /** Runs the plain-code check on the form and shows each problem by its field. */
  checkDraft() {
    const draft = this.draftFromForm();
    const result = checkPair(draft);
    for (const field of document.querySelectorAll("#review [data-for]")) {
      field.removeAttribute("data-problem");
      field.querySelector(".problem").textContent = "";
    }
    const verdict = $("#verdict");
    const status = $("#review-status");
    if (!result.ok) {
      for (const p of result.problems) {
        const field = document.querySelector(`#review [data-for="${p.field}"]`);
        if (field) {
          field.setAttribute("data-problem", "");
          const slot = field.querySelector(".problem");
          slot.textContent = slot.textContent ? `${slot.textContent} ${p.reason}` : p.reason;
        }
      }
      verdict.textContent = `${result.problems.length} value${result.problems.length === 1 ? "" : "s"} to fix before this pair can be registered.`;
      verdict.className = "verdict breaks";
      status.textContent = "Needs fixing";
      status.className = "status breaks";
      $("#register-pair").disabled = true;
      return { ok: false, problems: result.problems, poolVersion: this.state.version };
    }
    if (result.pair.directCompatible) {
      verdict.textContent = "This donor can give to their own recipient directly. The pair does not need the exchange.";
      verdict.className = "verdict breaks";
      status.textContent = "Not for the exchange";
      status.className = "status breaks";
      $("#register-pair").disabled = true;
      return { ok: false, problems: [{ field: "donor", reason: "Directly compatible: no exchange needed." }], poolVersion: this.state.version };
    }
    verdict.textContent = "Every value checks out. The donor cannot give to their own recipient, so this pair can join the exchange.";
    verdict.className = "verdict holds";
    status.textContent = "Ready to register";
    status.className = "status holds";
    $("#register-pair").disabled = false;
    return {
      ok: true,
      poolVersion: this.state.version,
      summary: {
        recipient: { bloodGroup: result.pair.recipient.bloodGroup, antigens: result.pair.recipient.antigens, unacceptable: result.pair.recipient.unacceptable },
        donor: { bloodGroup: result.pair.donor.bloodGroup, antigens: result.pair.donor.antigens, age: result.pair.donor.age },
      },
    };
  }

  /** The read-only check that registering runs first. The dialog shows its details. */
  checkRegister(expectedVersion) {
    const names = { recipientName: $("#recipient-name").value.trim(), donorName: $("#donor-name").value.trim(), relation: $("#relation").value.trim() };
    if (!names.recipientName || !names.donorName || !names.relation) {
      return { ok: false, reason: "Enter the recipient's and donor's names and their relation in the page's boxes.", field: "names" };
    }
    if (expectedVersion !== this.state.version) {
      return { ok: false, reason: "The pool changed since it was read. Read it again before registering.", field: "expectedVersion" };
    }
    const check = this.checkDraft();
    if (!check.ok) return { ok: false, reason: check.problems[0].reason, field: check.problems[0].field };
    return { ok: true, ...names, draft: this.draftFromForm(), summary: check.summary };
  }

  /** Registers the pair on this hospital's own server. Irreversible. */
  async register(expectedVersion) {
    const c = this.checkRegister(expectedVersion);
    if (!c.ok) return c;
    const res = await fetch("/api/pairs", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft: c.draft, recipientName: c.recipientName, donorName: c.donorName, relation: c.relation, expectedVersion }),
    });
    const out = await res.json();
    if (!out.ok) return out;
    this.freshToken = out.token;
    await this.load();
    clearIntake();
    return { ok: true, token: out.token, poolVersion: this.state.version, note: "Registered on this hospital's server. Only the token will ever leave it." };
  }

  async resetDemo() {
    await fetch("/api/sandbox/reset", { method: "POST", credentials: "same-origin" });
    clearIntake();
    return this.load();
  }

  async loadSample() {
    const s = await (await fetch("/api/intake/sample", { credentials: "same-origin" })).json();
    $("#recipient-name").value = s.recipientName;
    $("#donor-name").value = s.donorName;
    $("#relation").value = s.relation;
    $("#report").value = s.report;
    return { ok: true };
  }
}

function clearIntake() {
  for (const sel of ["#recipient-name", "#donor-name", "#relation", "#report", "#r-blood", "#r-typing", "#r-unacceptable", "#d-blood", "#d-typing", "#d-age", "#d-arteries", "#d-egfr"]) {
    $(sel).value = "";
  }
  $("#verdict").textContent = "";
  $("#review-status").textContent = "Nothing to check yet";
  $("#review-status").className = "status";
  $("#register-pair").disabled = true;
}

function cell(text, cls) {
  const td = document.createElement("td");
  td.textContent = text;
  if (cls) td.className = cls;
  return td;
}
function cell2(main, sub) {
  const td = document.createElement("td");
  const a = document.createElement("span");
  a.className = "who";
  a.textContent = main;
  const b = document.createElement("span");
  b.className = "sub";
  b.textContent = sub;
  td.append(a, b);
  return td;
}
function statusCell(status) {
  const td = document.createElement("td");
  const s = document.createElement("span");
  const words = { waiting: ["waits", "Waiting for a match"], proposed: ["waits", "In a proposed loop"], confirmed: ["holds", "Loop confirmed"], withdrawn: ["", "Withdrawn"] };
  const [cls, label] = words[status] || ["", status];
  s.className = `status ${cls}`;
  s.textContent = label;
  td.append(s);
  return td;
}
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined") {
  const page = App.page;
  await page.load();
  $("#load-sample").addEventListener("click", () => page.loadSample());
  $("#check-pair").addEventListener("click", () => page.checkDraft());
  $("#register-pair").addEventListener("click", async () => {
    const { confirmRegister } = await import("./site.js");
    if (await confirmRegister(page.state.version)) {
      const out = await page.register(page.state.version);
      if (!out.ok) {
        $("#verdict").textContent = out.reason;
        $("#verdict").className = "verdict breaks";
      }
    }
  });
  $("#reset-demo").addEventListener("click", () => page.resetDemo());
  $("#coordinator-toggle").addEventListener("click", (e) => {
    const form = $("#coordinator-form");
    form.hidden = !form.hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) $("#passphrase").focus();
  });
  $("#coordinator-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/session/coordinator", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passphrase: $("#passphrase").value }),
    });
    const out = await res.json();
    $("#passphrase").value = "";
    $("#passphrase-problem").textContent = out.ok ? "" : out.reason;
    if (out.ok) {
      $("#coordinator-form").hidden = true;
      await page.load();
    }
  });
}
