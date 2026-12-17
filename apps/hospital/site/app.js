// The hospital desk's page object. The page's own buttons and the assistant's
// actions call the same methods, so both follow one set of rules.
// Private values (names) live only in this page and the hospital's own server.
import { checkPair, parseAllele, alleleToAntigen } from "./js/mirror-hla/index.mjs";
import { redact } from "./js/mirror-hla/redact.mjs";
import { buildMirror, describe, dotField } from "./js/mirror-viz.js";
import { buildRing } from "./js/pool-ring.js";
import { startTour, offerTour } from "./js/tour.js";
import { kipSay } from "./js/kip.js";
import { readReportFile, makePdf, toCsv, download } from "./js/files.js";
import { toast, countUp, initTooltips, initPalette } from "./js/ui.js";

const $ = (s) => document.querySelector(s);
const list = (text) =>
  String(text || "")
    .split(/[\s,;|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const VIEWS = { overview: "Overview", intake: "New pair", pool: "Pairs", loops: "Loops", privacy: "Privacy" };
const ABO = { O: ["O", "A", "B", "AB"], A: ["A", "AB"], B: ["B", "AB"], AB: ["AB"] };
const daysAgo = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 86400000));
const ago = (iso) => { const d = daysAgo(iso); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const escapeHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const aboBlocked = (p) => !ABO[p.donor.bloodGroup].includes(p.recipient.bloodGroup);

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** The surgery plan for a committed loop: one day for every operation, and how each kidney travels. */
function planBlock(schedule, onlyCode) {
  const box = document.createElement("div");
  box.className = "loop-plan";
  if (!schedule.ok) {
    box.innerHTML = `<p class="plan-day"></p>`;
    box.querySelector("p").textContent = schedule.reason;
    return box;
  }
  box.innerHTML = `<p class="plan-day"><svg class="icon"><use href="#i-check"/></svg><span></span></p><ul class="plan-trips"></ul>`;
  box.querySelector(".plan-day span").textContent = `Surgery day ${dayFmt.format(new Date(`${schedule.date}T00:00:00Z`))}: every operation in the loop on the same day`;
  box.querySelector(".plan-trips").replaceChildren(...schedule.transplants.filter((t) => !onlyCode || t.from === onlyCode || t.to === onlyCode).map((t) => {
    const li = document.createElement("li");
    li.innerHTML = `<b></b><span></span>`;
    li.querySelector("b").textContent = `${t.donor} to ${t.recipient}`;
    li.querySelector("span").textContent = t.travel;
    return li;
  }));
  return box;
}

class DeskPage {
  constructor() {
    this.state = { hospital: null, mode: "demo", version: 0, pairs: [], today: "" };
    this.lastSeen = "";
    this.freshToken = null;
    this.selected = null;
    this.filter = "all";
    this.query = "";
    this.docView = "original";
    this.fileName = "";
  }

  // ---------- loading and rendering ----------

  async load() {
    const res = await fetch("/api/state", { credentials: "same-origin" });
    this.state = await res.json();
    this.render();
    return this.state;
  }

  render() {
    const live = this.state.mode === "coordinator";
    $("#mode-label").textContent = live ? "Live pool" : "Demo sandbox";
    $("#mode-label").classList.toggle("live", live);
    $("#mode-hint").textContent = live ? "Signed in as coordinator" : "Demo sandbox";
    $("#reset-demo").hidden = live;
    this.renderOverview();
    this.renderList();
    this.renderDetail();
  }

  active() {
    return this.state.pairs.filter((p) => p.status !== "withdrawn");
  }

  renderOverview() {
    const active = this.active();
    const abo = active.filter(aboBlocked).length;
    const hla = active.length - abo;
    const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
    const count = words[active.length] ?? String(active.length);
    $("#overview-title").textContent = `${count} ${active.length === 1 ? "pair is" : "pairs are"} waiting for a kidney`;

    // the ring
    const open = (token) => { this.selected = token; go("pool"); this.renderList(); this.renderDetail(); };
    const { cycles } = active.length ? (() => { const r = buildRing(active, ABO, open); $("#ring").replaceChildren(r.svg); return r; })() : ($("#ring").replaceChildren(), { cycles: [] });
    const outside = active.length - new Set(cycles.flat()).size;
    $("#ring-foot").textContent = !active.length
      ? "Register a pair to see it here."
      : cycles.length
        ? `${outside} ${outside === 1 ? "pair needs" : "pairs need"} another hospital's pool.`
        : "Every pair here needs another hospital's pool.";

    // why: one bar, two causes
    const why = $("#why");
    const share = (n) => (active.length ? (n / active.length) * 100 : 0);
    why.innerHTML = `
      <div class="why-bar" role="img"><span class="seg-abo"></span><span class="seg-hla"></span></div>
      <div class="why-keys">
        <div class="why-key abo"><span class="why-n numeral"></span><span class="why-l">Blood group</span></div>
        <div class="why-key hla"><span class="why-n numeral"></span><span class="why-l">Antibodies</span></div>
      </div>`;
    why.querySelector(".why-bar").setAttribute("aria-label", `${abo} blocked by blood group, ${hla} by antibodies`);
    requestAnimationFrame(() => {
      why.querySelector(".seg-abo").style.flexBasis = `${share(abo)}%`;
      why.querySelector(".seg-hla").style.flexBasis = `${share(hla)}%`;
    });
    countUp(why.querySelector(".abo .why-n"), abo);
    countUp(why.querySelector(".hla .why-n"), hla);

    // waiting longest, with each wait drawn against the longest
    const waiting = [...active].sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt));
    const most = Math.max(1, ...waiting.map((p) => daysAgo(p.createdAt)));
    $("#activity").replaceChildren(
      ...waiting.map((p, i) => {
        const li = document.createElement("li");
        li.style.animationDelay = `${i * 50}ms`;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "wait-row";
        const d = daysAgo(p.createdAt);
        b.innerHTML = `<span class="w-who"><strong></strong><small></small></span><span class="w-days"><b></b> d</span><span class="w-bar"><i></i></span>`;
        b.querySelector("strong").textContent = `${p.recipientName} and ${p.donorName}`;
        b.querySelector("small").textContent = `${p.token}, ${aboBlocked(p) ? `${p.donor.bloodGroup} to ${p.recipient.bloodGroup}` : "antibodies"}`;
        b.querySelector("b").textContent = String(d);
        const bar = b.querySelector(".w-bar i");
        bar.className = aboBlocked(p) ? "abo" : "hla";
        bar.style.setProperty("--w", `${Math.max(4, (d / most) * 100)}%`);
        bar.style.animationDelay = `${300 + i * 60}ms`;
        b.addEventListener("click", () => open(p.token));
        li.append(b);
        return li;
      }),
    );
    fitList($("#activity"));
  }

  visiblePairs() {
    const q = this.query.toLowerCase();
    return this.state.pairs.filter((p) => {
      if (this.filter === "abo" && !aboBlocked(p)) return false;
      if (this.filter === "antibody" && aboBlocked(p)) return false;
      if (!q) return true;
      return [p.token, p.recipientName, p.donorName, p.relation, p.recipient.bloodGroup, p.donor.bloodGroup].join(" ").toLowerCase().includes(q);
    });
  }

  renderList() {
    const pairs = this.visiblePairs();
    if (!pairs.length) {
      const e = document.createElement("p");
      e.className = "list-empty";
      e.textContent = this.state.pairs.length ? "No pair matches" : "No pairs yet";
      $("#pool-list").replaceChildren(e);
      return;
    }
    $("#pool-list").replaceChildren(
      ...pairs.map((p, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `row${p.token === this.freshToken ? " fresh" : ""}${p.status === "withdrawn" ? " gone" : ""}`;
        b.style.animationDelay = `${i * 30}ms`;
        b.setAttribute("role", "listitem");
        b.setAttribute("aria-selected", String(p.token === this.selected));
        b.innerHTML = `${statusGlyph(p.status)}<span class="glyph${aboBlocked(p) ? " block" : ""}"><b></b><i></i><b></b></span><span class="who"><strong></strong><span></span></span><span class="age"></span>`;
        const [g1, g2] = b.querySelectorAll(".glyph b");
        g1.textContent = p.recipient.bloodGroup;
        g2.textContent = p.donor.bloodGroup;
        b.querySelector(".who strong").textContent = p.recipientName;
        b.querySelector(".who span").innerHTML = `<b class="tok"></b>`;
        b.querySelector(".who span").append(` ${p.donorName}, ${p.relation}`);
        b.querySelector(".who .tok").textContent = p.token;
        b.title = `${p.recipientName} and ${p.donorName}: ${this.whyIncompatible(p)}`;
        const d = daysAgo(p.createdAt);
        b.querySelector(".age").textContent = d === 0 ? "Today" : `${d}d`;
        b.addEventListener("click", () => {
          this.selected = p.token;
          for (const r of document.querySelectorAll("#pool-list .row")) r.setAttribute("aria-selected", String(r === b));
          this.renderDetail();
        });
        return b;
      }),
    );
  }

  renderDetail() {
    const box = $("#pool-detail");
    const p = this.state.pairs.find((x) => x.token === this.selected) || this.visiblePairs()[0];
    if (!p) {
      box.innerHTML = `<p class="d-empty">Select a pair</p>`;
      return;
    }
    if (!this.selected) this.selected = p.token;
    const { svg, conflicts, aboOk } = buildMirror(p, { width: 460 });
    box.innerHTML = `
      <div class="d-head">
        <div><p></p><h2></h2></div>
        <div class="d-actions">
          <button class="btn sm ghost" type="button" data-act="family" data-tip="Copy the family's private status link"><svg class="icon"><use href="#i-family"/></svg>Family link</button>
          <button class="btn sm" type="button" data-act="pdf"><svg class="icon"><use href="#i-pdf"/></svg>Summary PDF</button>
          <button class="btn sm ghost danger icon-only" type="button" data-act="withdraw" data-tip="Withdraw this pair" aria-label="Withdraw this pair"><svg class="icon"><use href="#i-trash"/></svg></button>
        </div>
      </div>
      <div class="d-mirror"></div>
      <dl class="d-facts">
        <div class="fact lead"><dt>Why not direct</dt><dd class="y"></dd></div>
        <div class="fact"><dt>Status</dt><dd class="s"></dd></div>
        <div class="fact"><dt>Recipient antibodies</dt><dd class="u"></dd></div>
        <div class="fact"><dt>Donor, ${escapeHtml(capital(p.relation))}</dt><dd class="d"></dd></div>
      </dl>`;
    box.querySelector(".d-head p").textContent = `${p.token}, registered ${ago(p.createdAt)}`;
    box.querySelector(".d-head h2").textContent = `${p.recipientName} and ${p.donorName}`;
    box.querySelector(".d-mirror").append(svg);
    box.querySelector(".y").textContent = aboOk ? `Antibodies against ${conflicts.join(", ") || "a donor antigen"}` : `Blood group ${p.donor.bloodGroup} cannot give to ${p.recipient.bloodGroup}`;
    box.querySelector(".u").replaceChildren(...(p.recipient.unacceptable.length ? p.recipient.unacceptable.map((a) => chip(a, conflicts.includes(a) ? "breaks" : "plain")) : [document.createTextNode("None")]));
    const donorFacts = document.createElement("span");
    donorFacts.className = "d-meta";
    donorFacts.textContent = `Age ${p.donor.age}${p.donor.egfr ? `, eGFR ${p.donor.egfr}` : ""}`;
    box.querySelector(".d").replaceChildren(donorFacts, ...p.donor.antigens.filter((a) => conflicts.includes(a)).map((a) => chip(a, "breaks")));
    box.querySelector(".s").innerHTML = statusMark(p.status);
    box.querySelector('[data-act="pdf"]').addEventListener("click", () => this.downloadSummary(p));
    box.querySelector('[data-act="family"]').addEventListener("click", async () => {
      const link = `${location.origin}/family.html?c=${p.familyCode}`;
      try { await navigator.clipboard.writeText(link); toast("Family link copied. It opens in a new tab too."); } catch { toast("Family link opened in a new tab"); }
      window.open(link, "_blank", "noopener");
    });
    const w = box.querySelector('[data-act="withdraw"]');
    if (p.status === "withdrawn") w.remove();
    else w.addEventListener("click", () => this.withdraw(p));
  }

  // ---------- what left this hospital ----------

  async loadLog() {
    try {
      const out = await (await fetch("/api/disclosures", { credentials: "same-origin" })).json();
      this.serverLog = out.disclosures || [];
    } catch {
      this.serverLog = [];
    }
    this.renderLog();
  }

  renderLog() {
    const box = $("#log");
    if (!box) return;
    const all = [...(this.modelLog || []), ...(this.serverLog || [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40);
    if (!all.length) {
      box.innerHTML = `<li class="log-empty">Nothing has left this hospital yet. Matching rounds and Kip's reads appear here.</li>`;
      return;
    }
    const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    box.replaceChildren(...all.map((d, i) => {
      const li = document.createElement("li");
      if (d.model) li.className = "model";
      li.style.animationDelay = `${Math.min(i, 10) * 30}ms`;
      li.innerHTML = `<strong></strong><span></span><time></time>`;
      li.querySelector("strong").textContent = d.destination;
      li.querySelector("span").textContent = d.fields;
      li.querySelector("time").textContent = `${fmt.format(new Date(d.at))}${d.note ? `, ${d.note}` : ""}`;
      return li;
    }));
  }

  // ---------- loops proposed by the Exchange ----------

  async loadProposals() {
    try {
      const res = await fetch("/api/proposals", { credentials: "same-origin" });
      this.proposals = await res.json();
    } catch {
      this.proposals = { ok: false, reason: "This hospital's server did not answer.", proposals: [] };
    }
    this.renderProposals();
    return this.proposals;
  }

  /** The proposals as the assistant may see them: tokens and blood groups, never names. */
  async proposalsForModel() {
    const p = await this.loadProposals();
    if (!p.ok) return { ok: false, reason: p.reason };
    return {
      ok: true,
      canAnswer: p.canVote,
      proposals: p.proposals.map((x) => ({
        id: x.id, status: x.status, reason: x.reason, loopSize: x.size, hospitals: x.hospitals, answers: x.answers,
        thisHospitalAnswer: x.myVote, deadline: x.deadline,
        thisHospitalPairs: x.mineDetail.map((m) => ({ token: m.token, recipientGroup: m.recipientGroup, donorGroup: m.donorGroup })),
        lastSend: x.local?.state || null,
      })),
    };
  }

  /** The check that answering runs first; the dialog shows its details. */
  checkVote(id, vote) {
    const p = this.proposals?.proposals?.find((x) => x.id === id);
    if (!p) return { ok: false, reason: "That proposal is not on this page. Read the proposals again first.", field: "proposal" };
    if (!["yes", "no"].includes(vote)) return { ok: false, reason: "Answer yes or no.", field: "vote" };
    if (!this.proposals.canVote) return { ok: false, reason: "Only this hospital's coordinator can answer. Sign in with the hospital passphrase.", field: "session" };
    if (p.status !== "open") return { ok: false, reason: `This loop is already ${p.status}: ${p.reason}.`, field: "proposal" };
    if (p.myVote && p.local?.state !== "unknown") return { ok: false, reason: `This hospital already answered ${p.myVote}. Answers are final.`, field: "vote" };
    if (p.local && p.local.vote !== vote) return { ok: false, reason: `This hospital's answer ${p.local.vote} is on its way. Answers are final.`, field: "vote" };
    return { ok: true, proposal: p };
  }

  /** Sends this hospital's final answer. Irreversible. */
  async sendVote(id, vote) {
    const c = this.checkVote(id, vote);
    if (!c.ok) return c;
    const res = await fetch(`/api/proposals/${id}/vote`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vote }) });
    const out = await res.json();
    await this.loadProposals();
    if (out.ok) {
      toast(vote === "yes" ? (out.status === "committed" ? "Every hospital confirmed: the loop is on" : "Confirmed. Waiting for the other hospitals") : "Declined. The loop is released");
      kipSay(vote === "yes" ? "happy" : "concerned", 2600);
    } else toast(out.reason, out.unknown ? "warn" : "breaks");
    return out;
  }

  renderProposals() {
    const box = $("#loops-list");
    if (!box || !this.state?.hospital) return; // drawn again once the hospital's state has loaded
    const data = this.proposals || { proposals: [] };
    const waiting = (data.proposals || []).filter((p) => p.status === "open" && !p.myVote).length;
    $("#loops-dot").hidden = !waiting;
    $("#loops-eyebrow").textContent = data.mode === "coordinator" ? "From the MIRROR Exchange, answering as this hospital's coordinator" : "Demo: anyone can answer for this hospital here. In real use, only its signed-in coordinator can.";
    $("#loops-title").textContent = waiting ? `${waiting === 1 ? "A loop is" : `${waiting} loops are`} waiting for your answer` : "Loops from the Exchange";
    if (!data.ok && data.reason) {
      box.innerHTML = `<div class="loops-empty"><p class="drop-title"></p></div>`;
      box.querySelector("p").textContent = data.reason;
      return;
    }
    if (!data.proposals.length) {
      box.innerHTML = `<div class="loops-empty"><span class="z-icon"><svg class="icon"><use href="#i-loop"/></svg></span><p class="drop-title">No loops proposed yet</p><p class="drop-sub">After a matching round, the Exchange proposes loops that include this hospital's pairs. They appear here for your answer.</p></div>`;
      return;
    }
    box.replaceChildren(...data.proposals.map((p, i) => this.proposalCard(p, data, i)));
  }

  proposalCard(p, data, i) {
    const card = document.createElement("article");
    card.className = `card loop-card ${p.status}`;
    card.style.animationDelay = `${i * 60}ms`;
    const label = { open: "Waiting for answers", committed: "Every hospital confirmed", released: "Released" }[p.status];
    const mark = { open: "waits", committed: "holds", released: "breaks" }[p.status];
    const glyphId = { open: "s-half", committed: "s-done", released: "s-off" }[p.status];
    const left = Date.parse(p.deadline) - Date.now();
    const hours = Math.max(0, Math.floor(left / 3600e3)), mins = Math.max(0, Math.floor((left % 3600e3) / 60e3));
    card.innerHTML = `
      <header class="loop-head">
        <div><p class="loop-id"></p><h2></h2></div>
        <span class="mark ${mark}">${glyph(glyphId)}<span></span></span>
      </header>
      <ol class="loop-chain"></ol>
      <div class="loop-mine"><p class="loop-k">This hospital's pairs in the loop</p><div class="loop-pairs"></div></div>
      <footer class="loop-foot"><p class="loop-note"></p><div class="loop-actions"></div></footer>`;
    card.querySelector(".loop-id").textContent = p.id;
    card.querySelector("h2").textContent = `A loop of ${p.size} transplants across ${p.hospitals.length} hospitals`;
    card.querySelector(".mark span").textContent = label;
    const chain = card.querySelector(".loop-chain");
    for (const h of p.hospitals) {
      const li = document.createElement("li");
      const a = p.answers[h];
      li.className = a === "yes" ? "yes" : a === "no" ? "no" : "wait";
      li.innerHTML = `<b></b><span></span>`;
      li.querySelector("b").textContent = h;
      li.querySelector("span").textContent = a === "yes" ? "Confirmed" : a === "no" ? "Declined" : "Waiting";
      if (h === this.state.hospital.code) li.classList.add("me");
      chain.append(li);
    }
    card.querySelector(".loop-pairs").replaceChildren(
      ...p.mineDetail.map((m) => {
        const d = document.createElement("div");
        d.className = "loop-pair";
        d.innerHTML = `<span class="tok"></span><span class="glyph"><b></b><i></i><b></b></span><span class="nm"></span>`;
        d.querySelector(".tok").textContent = m.token;
        const [rb, db] = d.querySelectorAll(".glyph b");
        rb.textContent = m.recipientGroup || "?";
        db.textContent = m.donorGroup || "?";
        d.querySelector(".nm").textContent = m.names || "";
        return d;
      }),
    );
    const note = card.querySelector(".loop-note");
    const actions = card.querySelector(".loop-actions");
    if (p.status === "committed") {
      note.textContent = "Every hospital confirmed.";
      if (p.schedule) card.querySelector(".loop-mine").after(planBlock(p.schedule, this.state.hospital.code));
    }
    else if (p.status === "released") note.textContent = `Released: ${p.reason}. The pairs return to the pool.`;
    else if (p.local?.state === "unknown") note.textContent = `Your answer ${p.local.vote} was sent, but the Exchange did not reply. Sending it again cannot count twice.`;
    else if (p.myVote) note.textContent = `You answered ${p.myVote}. Answer by ${hours} h ${mins} min for the others.`;
    else note.textContent = data.canVote ? `Answer within ${hours} h ${mins} min. Your answer is final.` : "Sign in as the coordinator to answer.";
    const btn = (text, vote, cls) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn sm ${cls}`;
      b.textContent = text;
      b.dataset.vote = vote;
      b.dataset.id = p.id;
      return b;
    };
    if (p.status === "open" && data.canVote) {
      if (p.local?.state === "unknown") actions.append(btn("Send the same answer again", p.local.vote, "primary"));
      else if (!p.myVote) actions.append(btn("Decline", "no", "ghost"), btn("Confirm the loop", "yes", "commit"));
    }
    return card;
  }

  whyIncompatible(p) {
    if (aboBlocked(p)) return `Group ${p.donor.bloodGroup} cannot give to ${p.recipient.bloodGroup}`;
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
    if (!report) return { ok: false, reason: "No report is loaded yet. Ask the coordinator to upload or paste it." };
    if (!$("#recipient-name").value.trim() || !$("#donor-name").value.trim()) {
      return { ok: false, reason: "Enter the recipient's and donor's names in the page's boxes first, so they can be removed before you read the report." };
    }
    const text = this.redactedReport();
    this.lastSeen = text;
    renderTagged($("#seen"), text);
    this.modelLog = [{ at: new Date().toISOString(), destination: "Your AI model, from this browser", fields: "the report text with names replaced", note: "when Kip read the report", model: true }, ...(this.modelLog || [])];
    this.renderLog();
    this.setDocView("assistant");
    setStatus("waits", "s-half", "Kip is reading");
    return { ok: true, report: text, note: "Names were replaced with [RECIPIENT], [DONOR] or [FAMILY NAME] on this page." };
  }

  // ---------- the report document ----------

  setReport(text, fileName = "") {
    $("#report").value = text;
    this.fileName = fileName;
    const pill = $("#file-pill");
    pill.hidden = !fileName;
    pill.textContent = fileName;
    const card = $("#drop-zone");
    card.classList.toggle("has-report", Boolean(text.trim()));
    $("#drop-empty").hidden = Boolean(text.trim());
    $("#report").hidden = true;
    this.setDocView("original");
    card.style.setProperty("--scan-h", `${card.querySelector(".doc-body").clientHeight}px`);
    card.classList.remove("scanning");
    void card.offsetWidth;
    if (text.trim()) card.classList.add("scanning");
    updateSteps();
  }

  setDocView(view) {
    this.docView = view;
    for (const b of document.querySelectorAll("[data-docview]")) b.setAttribute("aria-selected", String(b.dataset.docview === view));
    const text = $("#report").value;
    const pre = $("#doc-view");
    pre.hidden = !text.trim() || !$("#report").hidden;
    if (pre.hidden) return;
    if (view === "assistant") renderTagged(pre, this.redactedReport());
    else renderNames(pre, text, [$("#recipient-name").value, $("#donor-name").value]);
  }

  startPaste() {
    go("intake");
    $("#drop-empty").hidden = true;
    $("#doc-view").hidden = true;
    const ta = $("#report");
    ta.hidden = false;
    $("#drop-zone").classList.add("has-report");
    ta.focus();
  }

  async takeFiles(files) {
    const picked = [...files].slice(0, 4);
    if (!picked.length) return;
    go("intake");
    const texts = [];
    for (const f of picked) {
      try {
        texts.push(await readReportFile(f));
      } catch (e) {
        toast(e.message, "breaks");
      }
    }
    if (!texts.length) return;
    this.setReport(texts.join("\n\n"), picked.length === 1 ? picked[0].name : `${picked.length} files`);
    toast(`Read ${picked.length === 1 ? picked[0].name : `${picked.length} files`}`);
    if (!$("#recipient-name").value.trim()) setTimeout(() => $("#recipient-name").focus(), 400);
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
      const n = result.problems.length;
      verdict.textContent = human ? `${n} value${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} you` : `${n} value${n === 1 ? "" : "s"} to fix`;
      verdict.className = "verdict breaks";
      setStatus(human ? "human" : "breaks", human ? "s-warn" : "s-off", human ? "Needs a person" : "Needs fixing");
      $("#register-pair").disabled = true;
      this.drawMirror(partialPair(draft));
      return { ok: false, problems: result.problems, poolVersion: this.state.version };
    }
    this.drawMirror(result.pair);
    if (result.pair.directCompatible) {
      verdict.textContent = "Directly compatible: no exchange needed";
      verdict.className = "verdict breaks";
      setStatus("breaks", "s-off", "Not for the exchange");
      $("#register-pair").disabled = true;
      return { ok: false, problems: [{ field: "donor", reason: "Directly compatible: no exchange needed." }], poolVersion: this.state.version };
    }
    verdict.textContent = "Every value checks out";
    verdict.className = "verdict holds";
    setStatus("holds", "s-done", "Ready to register");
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
    if (!pair || (!pair.donor.antigens.length && !pair.recipient.unacceptable.length && !pair.recipient.bloodGroup)) {
      emptyMirror();
      return;
    }
    $("#mirror").replaceChildren(buildMirror(pair, { width: 540 }).svg);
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
    toast(`Registered as ${out.token}`);
    kipSay("happy", 2600);
    return { ok: true, token: out.token, poolVersion: this.state.version, note: "Registered on this hospital's server. Only the token will ever leave it." };
  }

  async withdraw(p) {
    const { confirmAction } = await import("./site.js");
    const ok = await confirmAction({
      title: `Withdraw ${p.token}?`,
      sentence: "The pair leaves this hospital's pool and will not be offered to the exchange.",
      details: { Pair: `${p.recipientName} and ${p.donorName}` },
      confirm: "Withdraw the pair",
      decline: "Keep it",
      exact: `withdraw ${p.token}`,
    });
    if (!ok) return;
    const res = await fetch(`/api/pairs/${p.token}/withdraw`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedVersion: this.state.version }),
    });
    const out = await res.json();
    if (!out.ok) return toast(out.reason, "breaks");
    await this.load();
    toast(`${p.token} withdrawn`);
  }

  async resetDemo() {
    await fetch("/api/sandbox/reset", { method: "POST", credentials: "same-origin" });
    clearIntake();
    this.selected = null;
    await this.load();
    toast("Demo started again with fresh synthetic pairs");
  }

  async fetchSample() {
    return (await fetch("/api/intake/sample", { credentials: "same-origin" })).json();
  }

  async loadSample() {
    const s = await this.fetchSample();
    $("#recipient-name").value = s.recipientName;
    $("#donor-name").value = s.donorName;
    $("#relation").value = s.relation;
    go("intake");
    this.setReport(s.report, ["tabular-report.txt", "narrative-report.txt", "lab-printout.txt"][s.style] || "report.txt");
    return { ok: true };
  }

  async downloadSamplePdf() {
    const s = await this.fetchSample();
    const surname = s.recipientName.split(" ").pop().toLowerCase();
    download(makePdf(s.report.split("\n"), { title: `${this.state.hospital?.name || "Hospital"} histocompatibility lab` }), `lab-report-${surname}.pdf`);
    toast("Sample lab report downloaded. Drop it on New pair.");
  }

  downloadSummary(p) {
    const lines = [
      `Pair ${p.token}`,
      `Registered ${p.createdAt.slice(0, 10)}, status ${p.status}`,
      "",
      `Recipient   ${p.recipientName}`,
      `  Blood group ${p.recipient.bloodGroup}`,
      `  HLA typing  ${p.recipient.typing.join(", ")}`,
      `  Antibodies  ${p.recipient.unacceptable.join(", ") || "none"}`,
      "",
      `Donor       ${p.donorName} (${p.relation})`,
      `  Blood group ${p.donor.bloodGroup}, age ${p.donor.age}${p.donor.egfr ? `, eGFR ${p.donor.egfr}` : ""}`,
      `  HLA typing  ${p.donor.typing.join(", ")}`,
      "",
      `Why not direct: ${this.whyIncompatible(p)}`,
    ];
    download(makePdf(lines, { title: `${this.state.hospital?.name || "Hospital"}: pair summary` }), `pair-${p.token}.pdf`);
    toast(`Summary for ${p.token} downloaded`);
  }

  exportCsv() {
    const rows = [["token", "status", "registered", "recipient", "recipient_group", "antibodies", "donor", "relation", "donor_group", "donor_age", "why_not_direct"]];
    for (const p of this.state.pairs) {
      rows.push([p.token, p.status, p.createdAt.slice(0, 10), p.recipientName, p.recipient.bloodGroup, p.recipient.unacceptable.join(" "), p.donorName, p.relation, p.donor.bloodGroup, p.donor.age, this.whyIncompatible(p)]);
    }
    download(new Blob([toCsv(rows)], { type: "text/csv" }), `mirror-pool-${this.state.hospital?.code || "hospital"}-${new Date().toISOString().slice(0, 10)}.csv`);
    toast(`Exported ${this.state.pairs.length} pairs`);
  }
}

// ---------- helpers ----------

function setStatus(cls, glyphId, label) {
  const s = $("#review-status");
  s.innerHTML = `${glyph(glyphId)}<span></span>`;
  s.querySelector("span").textContent = label;
  s.className = `mark ${cls}`;
}

function partialPair(draft) {
  const ag = (t) => [...new Set(t.map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen))];
  return {
    recipient: { bloodGroup: draft.recipient.bloodGroup, unacceptable: draft.recipient.unacceptable },
    donor: { bloodGroup: draft.donor.bloodGroup, antigens: ag(draft.donor.typing) },
  };
}

/** Shows only the rows that fit the list's box, so the card never scrolls. */
function fitList(ol) {
  const rows = [...ol.children];
  for (const li of rows) { li.hidden = false; li.classList.remove("last"); }
  const limit = ol.getBoundingClientRect().bottom;
  let last = null;
  for (const li of rows) {
    if (li.getBoundingClientRect().bottom > limit + 1) li.hidden = true;
    else last = li;
  }
  last?.classList.add("last");
}

/** The New pair stepper: report and names, then a clean check, then register. */
function updateSteps() {
  const named = ["#recipient-name", "#donor-name", "#relation"].every((s) => $(s).value.trim());
  const done = [Boolean($("#report").value.trim()) && named, $("#verdict").classList.contains("holds"), false];
  const current = done.indexOf(false);
  for (const li of document.querySelectorAll("#steps li")) {
    const i = Number(li.dataset.step) - 1;
    li.className = done[i] ? "done" : i === current ? "current" : "";
    if (i === current) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  }
}

function renderChips() {
  const donor = new Set(list($("#d-typing").value).map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen));
  const ab = document.querySelector("[data-antibodies]");
  ab.replaceChildren(
    ...list($("#r-unacceptable").value).map((x) => {
      const c = chip(x, donor.has(x) ? "breaks" : "plain");
      c.title = donor.has(x) ? `The donor carries ${x}` : "Antibody target";
      return c;
    }),
  );
  for (const box of document.querySelectorAll("[data-chips]")) {
    box.replaceChildren(
      ...list(document.getElementById(box.dataset.chips).value).map((a, i) => {
        const parsed = parseAllele(a);
        const ag = parsed.ok ? alleleToAntigen(parsed.value) : parsed;
        const cls = !parsed.ok ? "breaks" : ag.ok ? "holds" : ag.ambiguous ? "human" : "breaks";
        const c = chip(parsed.ok ? (ag.ok ? ag.antigen : parsed.value) : a, cls);
        c.style.animationDelay = `${i * 25}ms`;
        c.title = parsed.ok ? `${parsed.value}: ${ag.ok ? `antigen ${ag.antigen}` : ag.reason}` : parsed.reason;
        return c;
      }),
    );
  }
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function renderNames(pre, text, names) {
  pre.replaceChildren();
  const parts = names.flatMap((n) => [n.trim(), ...n.trim().split(/\s+/).filter((w) => w.length >= 3)]).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!parts.length) {
    pre.textContent = text;
    return;
  }
  const re = new RegExp(`(?<![\\p{L}])(${parts.map(escapeRe).join("|")})(?![\\p{L}])`, "giu");
  let last = 0;
  for (const m of text.matchAll(re)) {
    pre.append(document.createTextNode(text.slice(last, m.index)));
    const s = document.createElement("span");
    s.className = "nm";
    s.textContent = m[0];
    pre.append(s);
    last = m.index + m[0].length;
  }
  pre.append(document.createTextNode(text.slice(last)));
}

function renderTagged(pre, text) {
  pre.replaceChildren();
  let i = 0;
  for (const part of text.split(/(\[RECIPIENT\]|\[DONOR\]|\[FAMILY NAME\])/)) {
    if (/^\[(RECIPIENT|DONOR|FAMILY NAME)\]$/.test(part)) {
      const s = document.createElement("span");
      s.className = "tag";
      s.style.animationDelay = `${i++ * 70}ms`;
      s.textContent = part;
      pre.append(s);
    } else pre.append(document.createTextNode(part));
  }
}

function emptyMirror() {
  const wrap = document.createElement("div");
  wrap.className = "empty";
  const p = document.createElement("p");
  p.textContent = "Appears when the values are read";
  wrap.append(dotField({ height: 130 }), p);
  $("#mirror").replaceChildren(wrap);
}

function clearIntake() {
  for (const sel of ["#recipient-name", "#donor-name", "#relation", "#r-blood", "#r-typing", "#r-unacceptable", "#d-blood", "#d-typing", "#d-age", "#d-arteries", "#d-egfr"]) $(sel).value = "";
  for (const f of document.querySelectorAll("#review [data-problem]")) f.removeAttribute("data-problem");
  for (const s of document.querySelectorAll("#review .problem")) s.textContent = "";
  App.page.setReport("", "");
  renderChips();
  $("#verdict").textContent = "Waiting for values";
  $("#verdict").className = "verdict";
  $("#review-status").textContent = "Nothing read yet";
  $("#review-status").className = "mark";
  $("#register-pair").disabled = true;
  emptyMirror();
}

let currentView = null;
function go(view) {
  if (!VIEWS[view]) view = "overview";
  if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
  if (view !== currentView) {
    for (const v of document.querySelectorAll(".view")) {
      const on = v.dataset.view === view;
      v.hidden = !on;
      if (on) {
        v.classList.remove("entering");
        void v.offsetWidth;
        v.classList.add("entering");
      }
    }
    currentView = view;
  }
  let active = null;
  for (const a of document.querySelectorAll(".nav-item")) {
    if (a.dataset.view === view) {
      a.setAttribute("aria-current", "page");
      active = a;
    } else a.removeAttribute("aria-current");
  }
  if (active) $(".nav-ink").style.transform = `translateY(${active.offsetTop}px)`;
  $("#crumb").textContent = VIEWS[view];
  if (view === "loops" && App.page) App.page.loadProposals();
  if (view === "privacy" && App.page) App.page.loadLog();
}

const glyph = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
function statusGlyph(status) {
  const map = { waiting: ["s-dash", "waits"], proposed: ["s-half", "waits"], confirmed: ["s-done", "holds"], withdrawn: ["s-off", "ink-3"] };
  const [id, cls] = map[status] || map.waiting;
  return `<svg class="st" style="color:var(--${cls})" aria-label="${status}"><use href="#${id}"/></svg>`;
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
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const typing = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || el.closest("#agent-app"));

export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined") {
  const page = App.page;
  document.body.classList.add("boot");
  const dateFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
  $("#today").textContent = dateFmt.format(new Date());
  emptyMirror();
  initTooltips();
  go(location.hash.slice(1));
  window.addEventListener("hashchange", () => go(location.hash.slice(1)));
  window.addEventListener("resize", () => go(currentView));
  await page.load();
  go(currentView);

  const run = {
    upload: () => $("#file-input").click(),
    sample: () => page.loadSample(),
    "sample-pdf": () => page.downloadSamplePdf(),
    "export-csv": () => page.exportCsv(),
    paste: () => page.startPaste(),
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cmd]");
    if (b && run[b.dataset.cmd]) run[b.dataset.cmd]();
  });
  $("#upload-btn").addEventListener("click", run.upload);
  $("#file-input").addEventListener("change", (e) => {
    page.takeFiles(e.target.files);
    e.target.value = "";
  });
  $("#load-sample").addEventListener("click", run.sample);
  $("#clear-report").addEventListener("click", () => page.setReport("", ""));
  for (const b of document.querySelectorAll("[data-docview]")) b.addEventListener("click", () => page.setDocView(b.dataset.docview));
  $("#doc-view").addEventListener("dblclick", () => page.startPaste());
  $("#report").addEventListener("blur", () => {
    if (!$("#report").hidden) page.setReport($("#report").value, page.fileName);
  });
  for (const id of ["recipient-name", "donor-name"]) $(`#${id}`).addEventListener("input", () => page.setDocView(page.docView));

  // drag and drop anywhere on the report card
  const zone = $("#drop-zone");
  let depth = 0;
  zone.addEventListener("dragenter", (e) => { e.preventDefault(); depth++; zone.classList.add("dragging"); });
  zone.addEventListener("dragover", (e) => e.preventDefault());
  zone.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; zone.classList.remove("dragging"); } });
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    depth = 0;
    zone.classList.remove("dragging");
    page.takeFiles(e.dataTransfer.files);
  });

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

  $("#pool-search").addEventListener("input", (e) => {
    page.query = e.target.value;
    page.renderList();
  });
  for (const b of document.querySelectorAll("#pool-filter button")) {
    b.addEventListener("click", () => {
      page.filter = b.dataset.filter;
      for (const x of document.querySelectorAll("#pool-filter button")) x.setAttribute("aria-selected", String(x === b));
      page.renderList();
    });
  }

  new ResizeObserver(() => fitList($("#activity"))).observe($("#activity"));
  $("#view-intake").addEventListener("input", updateSteps);
  $("#start-tour").addEventListener("click", startTour);
  $("#refresh-loops").addEventListener("click", () => page.loadProposals());
  $("#refresh-log").addEventListener("click", () => page.loadLog());
  $("#loops-list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-vote]");
    if (!b) return;
    const { confirmExchange } = await import("./site.js");
    if (await confirmExchange(b.dataset.id, b.dataset.vote)) await page.sendVote(b.dataset.id, b.dataset.vote);
  });
  setInterval(() => { if (location.hash === "#loops" && !document.hidden) page.loadProposals(); }, 20000);
  page.loadProposals();
  if (!navigator.webdriver || /[?&]tour\b/.test(location.search)) setTimeout(offerTour, document.documentElement.classList.contains("intro") ? 3700 : 1200);
  new MutationObserver(updateSteps).observe($("#verdict"), { attributes: true, childList: true, characterData: true, subtree: true });
  updateSteps();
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
      toast("Live pool opened");
    }
  });

  // assistant dock
  const setDock = (open) => {
    $("#app").classList.toggle("dock-closed", !open);
    $("#toggle-dock").setAttribute("aria-expanded", String(open));
    localStorage.setItem("mirror.dock", open ? "open" : "closed");
  };
  setDock(localStorage.getItem("mirror.dock") !== "closed" && innerWidth > 1320);
  $("#toggle-dock").addEventListener("click", () => setDock($("#app").classList.contains("dock-closed")));

  // command palette and shortcuts
  const palette = initPalette(() => [
    { group: "Go to", label: "Overview", icon: "i-home", run: () => go("overview") },
    { group: "Go to", label: "New pair", icon: "i-intake", kbd: "N", run: () => go("intake") },
    { group: "Go to", label: "Pairs", icon: "i-pool", run: () => go("pool") },
    { group: "Go to", label: "Privacy", icon: "i-eye", run: () => go("privacy") },
    { group: "Reports", label: "Upload a lab report", icon: "i-upload", run: run.upload },
    { group: "Reports", label: "Load today's report", icon: "i-inbox", run: run.sample },
    { group: "Reports", label: "Paste a report", icon: "i-file", run: run.paste },
    { group: "Reports", label: "Download a sample report PDF", icon: "i-download", run: run["sample-pdf"] },
    { group: "Pool", label: "Export the pool as CSV", icon: "i-table", run: run["export-csv"] },
    { group: "Pool", label: "Start the demo again", icon: "i-reset", run: () => page.resetDemo() },
    { group: "Help", label: "Take the guided tour", icon: "i-tour", run: () => startTour() },
    { group: "Kip", label: "Show or hide Kip", icon: "i-panel", run: () => $("#toggle-dock").click() },
    ...page.state.pairs.map((p) => ({ group: "Pairs", label: `${p.token}  ${p.recipientName} and ${p.donorName}`, icon: "i-pool", run: () => { page.selected = p.token; go("pool"); page.renderList(); page.renderDetail(); } })),
  ]);
  $("#open-palette").addEventListener("click", palette.open);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      palette.open();
      return;
    }
    if (typing(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "n") { e.preventDefault(); go("intake"); $("#recipient-name").focus(); }
    else if (e.key === "/") { e.preventDefault(); go("pool"); $("#pool-search").focus(); }
  });
  document.addEventListener("paste", (e) => {
    if (currentView !== "intake" || typing(document.activeElement)) return;
    const text = e.clipboardData?.getData("text");
    if (text && text.length > 40) {
      page.setReport(text.replace(/\r\n?/g, "\n"), "Pasted text");
      toast("Report pasted");
    }
  });
}
