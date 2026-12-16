// The hospital desk's page object. The page's own buttons and the assistant's
// actions call the same methods, so both follow one set of rules.
// Private values (names) live only in this page and the hospital's own server.
import { checkPair, parseAllele, alleleToAntigen } from "./js/mirror-hla/index.mjs";
import { redact } from "./js/mirror-hla/redact.mjs";
import { buildMirror, describe, dotField } from "./js/mirror-viz.js";

const $ = (s) => document.querySelector(s);
const list = (text) =>
  String(text || "")
    .split(/[\s,;|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const VIEWS = { intake: "New pair", pool: "Pairs waiting", privacy: "What the assistant saw" };
const ABO = { O: ["O", "A", "B", "AB"], A: ["A", "AB"], B: ["B", "AB"], AB: ["AB"] };

class DeskPage {
  constructor() {
    this.state = { hospital: null, mode: "demo", version: 0, pairs: [], today: "" };
    this.lastSeen = "";
    this.freshToken = null;
    this.selected = null;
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
    const live = mode === "coordinator";
    $("#mode-label").textContent = live ? "Live pool" : "Demo sandbox";
    $("#mode-label").classList.toggle("live", live);
    $("#mode-hint").textContent = live
      ? "Signed in as this hospital's coordinator. Changes are real for this pool."
      : "Synthetic patients, private to your browser for two days.";
    $("#reset-demo").hidden = live;
    const active = pairs.filter((p) => p.status !== "withdrawn");
    $("#pool-count").textContent = String(active.length);
    this.renderVitals(active);
    this.renderList();
    this.renderDetail();
  }

  renderVitals(active) {
    const abo = active.filter((p) => !ABO[p.donor.bloodGroup].includes(p.recipient.bloodGroup)).length;
    const days = active.map((p) => Math.max(0, Math.round((Date.now() - Date.parse(p.createdAt)) / 86400000)));
    const vitals = [
      [active.length, "", "pairs waiting for a match"],
      [abo, "", "blocked by blood group"],
      [active.length - abo, "", "blocked by antibodies"],
      [days.length ? Math.max(...days) : 0, "days", "longest wait in this pool"],
    ];
    $("#vitals").replaceChildren(
      ...vitals.map(([n, unit, label]) => {
        const d = document.createElement("div");
        d.className = "vital";
        const num = document.createElement("div");
        num.className = "numeral";
        num.textContent = String(n);
        if (unit) {
          const s = document.createElement("small");
          s.textContent = unit;
          num.append(s);
        }
        const p = document.createElement("p");
        p.textContent = label;
        d.append(num, p);
        return d;
      }),
    );
  }

  renderList() {
    const rows = this.state.pairs.map((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `row${p.token === this.freshToken ? " fresh" : ""}`;
      b.setAttribute("role", "listitem");
      b.setAttribute("aria-selected", String(p.token === this.selected));
      const block = !ABO[p.donor.bloodGroup].includes(p.recipient.bloodGroup);
      const days = Math.max(0, Math.round((Date.now() - Date.parse(p.createdAt)) / 86400000));
      b.innerHTML = `
        ${statusGlyph(p.status)}
        <span class="tok"></span>
        <span class="glyph${block ? " block" : ""}" title="Recipient group, donor group"><b></b><i></i><b></b></span>
        <span class="who"><strong></strong><span></span></span>
        <span class="age"></span>`;
      b.querySelector(".tok").textContent = p.token;
      const [g1, g2] = b.querySelectorAll(".glyph b");
      g1.textContent = p.recipient.bloodGroup;
      g2.textContent = p.donor.bloodGroup;
      const w = b.querySelector(".who");
      w.querySelector("strong").textContent = p.recipientName;
      w.querySelector("span").textContent = `${p.donorName}, ${p.relation}`;
      b.title = `${p.recipientName} and ${p.donorName}: ${this.whyIncompatible(p)}`;
      b.querySelector(".age").textContent = days === 0 ? "Today" : `${days}d`;
      b.addEventListener("click", () => {
        this.selected = p.token;
        this.renderList();
        this.renderDetail();
      });
      return b;
    });
    $("#pool-list").replaceChildren(...rows);
  }

  renderDetail() {
    const box = $("#pool-detail");
    const p = this.state.pairs.find((x) => x.token === this.selected) || this.state.pairs[0];
    if (!p) {
      box.innerHTML = `<p class="d-empty">No pairs yet. Register one from New pair.</p>`;
      return;
    }
    if (!this.selected) this.selected = p.token;
    const { svg, conflicts, aboOk } = buildMirror(p, { compact: true });
    box.innerHTML = `
      <div class="d-head"><p class="mono"></p><h2></h2></div>
      <div class="d-mirror"></div>
      <p class="d-say"></p>
      <dl class="d-props">
        <dt>Recipient</dt><dd class="r"></dd>
        <dt>Antibodies against</dt><dd class="u"></dd>
        <dt>Donor antigens</dt><dd class="d"></dd>
        <dt>Status</dt><dd class="s"></dd>
      </dl>`;
    box.querySelector(".d-head p").textContent = p.token;
    box.querySelector(".d-head h2").textContent = `${p.recipientName} and ${p.donorName}`;
    box.querySelector(".d-mirror").append(svg);
    box.querySelector(".d-say").textContent = `${describe(p, conflicts, aboOk)} In the exchange, another pair's donor can reach ${p.recipientName.split(" ")[0]}.`;
    box.querySelector(".r").textContent = `Group ${p.recipient.bloodGroup}, ${p.recipient.antigens.length} antigens typed`;
    box.querySelector(".u").replaceChildren(...(p.recipient.unacceptable.length ? p.recipient.unacceptable.map((a) => chip(a, conflicts.includes(a) ? "breaks" : "plain")) : [text("None")]));
    box.querySelector(".d").replaceChildren(...p.donor.antigens.map((a) => chip(a, conflicts.includes(a) ? "breaks" : "plain")));
    box.querySelector(".s").innerHTML = statusMark(p.status);
  }

  whyIncompatible(p) {
    if (!ABO[p.donor.bloodGroup].includes(p.recipient.bloodGroup)) {
      return `Group ${p.donor.bloodGroup} cannot give to ${p.recipient.bloodGroup}`;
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
    renderSeen(text);
    $("#review-status").innerHTML = `${glyph("s-half")}<span>Assistant is reading</span>`;
    $("#review-status").className = "mark waits";
    return { ok: true, report: text, note: "Names were replaced with [RECIPIENT], [DONOR] or [FAMILY NAME] on this page." };
  }

  // ---------- the reading pane ----------

  draftFromForm() {
    const num = (sel) => ($(sel).value === "" ? undefined : Number($(sel).value));
    return {
      recipient: { bloodGroup: $("#r-blood").value, typing: list($("#r-typing").value), unacceptable: list($("#r-unacceptable").value) },
      donor: { bloodGroup: $("#d-blood").value, typing: list($("#d-typing").value), age: num("#d-age"), renalArteries: num("#d-arteries"), egfr: num("#d-egfr") },
    };
  }

  /** Fills the reading with values the assistant read, then checks them. A write. */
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
    go("intake");
    return this.checkDraft();
  }

  /** Runs the plain-code check and shows each problem by its field. */
  checkDraft() {
    const draft = this.draftFromForm();
    const result = checkPair(draft);
    renderChips();
    for (const field of document.querySelectorAll("#review [data-for]")) {
      field.removeAttribute("data-problem");
      const slot = field.querySelector(".problem");
      if (slot) slot.textContent = "";
    }
    const verdict = $("#verdict");
    const status = $("#review-status");
    if (!result.ok) {
      for (const p of result.problems) {
        const field = document.querySelector(`#review [data-for="${p.field}"]`);
        const slot = field?.querySelector(".problem");
        if (field && slot) {
          field.setAttribute("data-problem", "");
          slot.textContent = slot.textContent ? `${slot.textContent} ${p.reason}` : p.reason;
        }
      }
      const human = result.problems.some((p) => p.needsHuman);
      verdict.textContent = human
        ? `${result.problems.length} value${result.problems.length === 1 ? "" : "s"} need${result.problems.length === 1 ? "s" : ""} you. The lab's serology settles it.`
        : `${result.problems.length} value${result.problems.length === 1 ? "" : "s"} to fix before this pair can be registered.`;
      verdict.className = "verdict breaks";
      status.innerHTML = `${glyph(human ? "s-warn" : "s-off")}<span>${human ? "Needs a person" : "Needs fixing"}</span>`;
      status.className = `mark ${human ? "human" : "breaks"}`;
      $("#register-pair").disabled = true;
      this.drawMirror(partialPair(draft));
      return { ok: false, problems: result.problems, poolVersion: this.state.version };
    }
    this.drawMirror(result.pair);
    if (result.pair.directCompatible) {
      verdict.textContent = "This donor can give to their own recipient directly. The pair does not need the exchange.";
      verdict.className = "verdict breaks";
      status.innerHTML = `${glyph("s-off")}<span>Not for the exchange</span>`;
      status.className = "mark breaks";
      $("#register-pair").disabled = true;
      return { ok: false, problems: [{ field: "donor", reason: "Directly compatible: no exchange needed." }], poolVersion: this.state.version };
    }
    verdict.textContent = "Every value checks out. This donor cannot give to their own person, so the pair can join the exchange.";
    verdict.className = "verdict holds";
    status.innerHTML = `${glyph("s-done")}<span>Ready to register</span>`;
    status.className = "mark holds";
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

  drawMirror(pair) {
    const stage = $("#mirror");
    if (!pair || (!pair.donor.antigens.length && !pair.recipient.unacceptable.length && !pair.recipient.bloodGroup)) {
      emptyMirror();
      return;
    }
    stage.replaceChildren(buildMirror(pair).svg);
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
    this.selected = out.token;
    await this.load();
    clearIntake();
    go("pool");
    return { ok: true, token: out.token, poolVersion: this.state.version, note: "Registered on this hospital's server. Only the token will ever leave it." };
  }

  async resetDemo() {
    await fetch("/api/sandbox/reset", { method: "POST", credentials: "same-origin" });
    clearIntake();
    this.selected = null;
    return this.load();
  }

  async loadSample() {
    const s = await (await fetch("/api/intake/sample", { credentials: "same-origin" })).json();
    $("#recipient-name").value = s.recipientName;
    $("#donor-name").value = s.donorName;
    $("#relation").value = s.relation;
    $("#report").value = s.report;
    $("#report-meta").textContent = ["Tabular lab report", "Narrative lab report", "Compact lab printout"][s.style] || "Lab report";
    go("intake");
    return { ok: true };
  }
}

// ---------- helpers ----------

function partialPair(draft) {
  const ag = (t) => [...new Set(t.map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen))];
  const un = draft.recipient.unacceptable.map((x) => x.trim()).filter(Boolean);
  return {
    recipient: { bloodGroup: draft.recipient.bloodGroup, unacceptable: un },
    donor: { bloodGroup: draft.donor.bloodGroup, antigens: ag(draft.donor.typing) },
  };
}

function renderChips() {
  renderAntibodyChips();
  for (const box of document.querySelectorAll("[data-chips]")) {
    const items = list(document.getElementById(box.dataset.chips).value);
    box.replaceChildren(
      ...items.map((a) => {
        const parsed = parseAllele(a);
        const ag = parsed.ok ? alleleToAntigen(parsed.value) : parsed;
        const cls = !parsed.ok ? "breaks" : ag.ok ? "holds" : ag.ambiguous ? "human" : "breaks";
        const c = chip(parsed.ok ? (ag.ok ? ag.antigen : parsed.value) : a, cls);
        c.title = parsed.ok ? `${parsed.value}: ${ag.ok ? `antigen ${ag.antigen}` : ag.reason}` : parsed.reason;
        return c;
      }),
    );
  }
}

function renderAntibodyChips() {
  const box = document.querySelector("[data-antibodies]");
  if (!box) return;
  const donor = new Set(list($("#d-typing").value).map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen));
  box.replaceChildren(
    ...list($("#r-unacceptable").value).map((x) => {
      const c = chip(x, donor.has(x) ? "breaks" : "plain");
      c.title = donor.has(x) ? `The donor carries ${x}: this antibody blocks the donor` : "Antibody target";
      return c;
    }),
  );
}

function renderSeen(textValue) {
  const pre = $("#seen");
  pre.replaceChildren();
  for (const part of textValue.split(/(\[RECIPIENT\]|\[DONOR\]|\[FAMILY NAME\])/)) {
    if (/^\[(RECIPIENT|DONOR|FAMILY NAME)\]$/.test(part)) {
      const s = document.createElement("span");
      s.className = "tag";
      s.textContent = part;
      pre.append(s);
    } else pre.append(document.createTextNode(part));
  }
}

function emptyMirror() {
  const wrap = document.createElement("div");
  wrap.className = "empty";
  const p = document.createElement("p");
  p.textContent = "The Mirror appears once the values are read";
  const s = document.createElement("span");
  s.textContent = "Recipient on the left, donor on the right. A thread crosses the mirror wherever an antibody meets a donor antigen.";
  wrap.append(dotField(), p, s);
  $("#mirror").replaceChildren(wrap);
}

function clearIntake() {
  for (const sel of ["#recipient-name", "#donor-name", "#relation", "#report", "#r-blood", "#r-typing", "#r-unacceptable", "#d-blood", "#d-typing", "#d-age", "#d-arteries", "#d-egfr"]) {
    $(sel).value = "";
  }
  for (const f of document.querySelectorAll("#review [data-problem]")) f.removeAttribute("data-problem");
  for (const s of document.querySelectorAll("#review .problem")) s.textContent = "";
  renderChips();
  $("#verdict").textContent = "The assistant can read the report and fill these values. Plain code checks each one.";
  $("#verdict").className = "verdict";
  $("#review-status").textContent = "Nothing read yet";
  $("#review-status").className = "mark";
  $("#report-meta").textContent = "Paste it as it arrived, in any lab's format";
  $("#register-pair").disabled = true;
  emptyMirror();
}

function go(view) {
  if (!VIEWS[view]) view = "intake";
  if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
  for (const v of document.querySelectorAll(".view")) v.hidden = v.dataset.view !== view;
  for (const a of document.querySelectorAll(".nav-item")) {
    if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("#crumb").textContent = VIEWS[view];
}

const glyph = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
function statusGlyph(status) {
  const map = { waiting: ["s-dash", "waits"], proposed: ["s-half", "waits"], confirmed: ["s-done", "holds"], withdrawn: ["s-off", ""] };
  const [id, cls] = map[status] || map.waiting;
  return `<svg class="st mark ${cls}" style="color:var(--${cls || "ink-3"})" aria-label="${status}"><use href="#${id}"/></svg>`;
}
function statusMark(status) {
  const words = { waiting: ["s-dash", "waits", "Waiting for a match"], proposed: ["s-half", "waits", "In a proposed loop"], confirmed: ["s-done", "holds", "Loop confirmed"], withdrawn: ["s-off", "", "Withdrawn"] };
  const [id, cls, label] = words[status] || words.waiting;
  return `<span class="mark ${cls}">${glyph(id)}${label}</span>`;
}
function chip(textValue, cls = "") {
  const c = document.createElement("span");
  c.className = `chip ${cls}`;
  c.textContent = textValue;
  return c;
}
const text = (t) => document.createTextNode(t);
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined") {
  const page = App.page;
  go(location.hash.slice(1));
  emptyMirror();
  window.addEventListener("hashchange", () => go(location.hash.slice(1)));
  await page.load();
  $("#load-sample").addEventListener("click", () => page.loadSample());
  $("#check-pair").addEventListener("click", () => page.checkDraft());
  for (const id of ["r-typing", "d-typing", "r-unacceptable"]) $(`#${id}`).addEventListener("input", renderChips);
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
