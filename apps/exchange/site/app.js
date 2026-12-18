// The MIRROR Exchange page. The page's buttons and Kip's actions call the same methods.
import { toast, countUp, initTooltips, initPalette } from "./js/ui.js";
import { buildFedRing } from "./js/fed-ring.js";
import { arbitrate, solve } from "./js/mirror-arbiter/index.mjs";
import { kipSay } from "./js/kip.js";
import { pilot } from "./js/pilot.js";
import { startTour, offerTour } from "./js/tour.js";

const $ = (s) => document.querySelector(s);
const VIEWS = { round: "Round", loops: "Loops", verify: "Verify", hospitals: "Hospitals" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const transplantsOf = (key) => {
  const ids = key.slice(2).split(",");
  return ids.map((id, i) => ({ from: id, to: ids[(i + 1) % ids.length] }));
};
const policyTool = (h) => h.policyNetwork.split("/").pop();
const dateFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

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

class ExchangePage {
  constructor() {
    this.fed = null;
    this.round = null;
    this.proposals = [];
    this.running = false;
  }

  hosp(code) {
    return this.fed.hospitals.find((h) => h.code === code);
  }

  async load() {
    this.fed = await (await fetch("/api/federation")).json();
    const word = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][this.fed.hospitals.length] ?? String(this.fed.hospitals.length);
    $("#round-title").textContent = `${word} hospitals, one pool`;
    $("#fed-size").textContent = `${this.fed.hospitals.length} hospitals, ${new Set(this.fed.hospitals.map((h) => h.city)).size} cities`;
    $("#fed-legend").replaceChildren(...this.fed.hospitals.map((h) => {
      const li = document.createElement("li");
      li.innerHTML = `<i></i><span></span>`;
      li.querySelector("i").style.background = h.accent;
      li.querySelector("span").textContent = `${h.code} ${h.city}`;
      return li;
    }));
    this.renderHospitals();
    const latest = await (await fetch("/api/rounds/latest")).json();
    this.round = latest.ok ? latest : null;
    await this.loadProposals();
    this.render();
  }

  // ---------- running a round ----------

  async runRound() {
    if (this.running) return { ok: false, reason: "A round is already running on this page." };
    // A round left unfinished (a closed tab, a lost connection) is resumed, not abandoned:
    // every finished step is kept, so only the missing ones run.
    let start;
    if (this.round?.status === "running" && this.round.plan) start = { ok: true, round: this.round.id, plan: this.round.plan, resumed: true };
    else start = await (await fetch("/api/rounds", { method: "POST" })).json();
    if (!start.ok) {
      toast(start.reason, "warn");
      if (start.round) await this.openRound(start.round);
      return start;
    }
    if (start.resumed) toast(`Resuming round ${start.round}`);
    this.running = true;
    $("#run-round").disabled = true;
    if (!start.resumed) this.round = { id: start.round, plan: start.plan, done: [], summaries: {}, status: "running", hospitals: this.fed.hospitals.map((h) => h.code), results: [], prescreens: [], offers: [] };
    this.render();
    kipSay("thinking", 60000);
    const groups = [start.plan.filter((s) => /^(recipients|donors|local)/.test(s)), start.plan.filter((s) => s.startsWith("reblind")), start.plan.filter((s) => s.startsWith("match")), ["solve"]];
    try {
      for (const group of groups) {
        const queue = [...group];
        const worker = async () => {
          while (queue.length) {
            const step = queue.shift();
            if (this.round.done.includes(step)) continue;
            for (let attempt = 0; attempt < 3; attempt++) {
              const out = await (await fetch(`/api/rounds/${start.round}/steps/${step}`, { method: "POST" })).json();
              if (out.ok) {
                if (!this.round.done.includes(step)) this.round.done.push(step);
                this.round.summaries[step] = out.summary;
                this.renderPsi();
                break;
              }
              if (attempt === 2) throw new Error(out.reason);
              await sleep(400);
            }
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      }
      await this.openRound(start.round);
      kipSay("happy", 2600);
      toast(`Round done: ${this.latest().transplants} transplants in ${this.latest().loops.length} loops`);
    } catch (error) {
      kipSay("concerned", 3000);
      toast(`The round stopped: ${error.message}`, "breaks");
    } finally {
      this.running = false;
      $("#run-round").disabled = false;
    }
    return { ok: true, round: start.round };
  }

  async openRound(id) {
    const r = await (await fetch(`/api/rounds/${id}`)).json();
    if (r.ok) this.round = r;
    this.render();
    return r;
  }

  latest() {
    return this.round?.results?.at(-1) || null;
  }

  // ---------- pre-screen, re-plan, propose ----------

  async prescreen(donorToken, recipientToken, claimed) {
    const q = new URLSearchParams({ donor: donorToken, recipient: recipientToken });
    const out = await (await fetch(`/api/rounds/${this.round.id}/prescreen?${q}`)).json();
    await this.openRound(this.round.id);
    if (!out.ok) return out;
    const res = { ok: true, hospital: out.hospital, donorToken, recipientToken, accept: out.accept, reason: out.reason, recordedFrom: "the receiving hospital's own server" };
    if (claimed && (claimed === "accept") !== out.accept) res.note = `The hospital's server answered ${out.accept ? "accept" : "decline"}, not ${claimed}; that is what was recorded.`;
    return res;
  }

  async prescreenAll() {
    const offers = (this.round?.offers || []).filter((o) => !this.screen(o));
    for (const o of offers) {
      const out = await this.prescreen(o.donorToken, o.recipientToken);
      if (out.ok) toast(`${out.hospital} ${out.accept ? "accepts" : "declines"} ${o.donorToken} to ${o.recipientToken}`, out.accept ? "" : "warn");
    }
    if (!offers.length) toast("Every offer in the plan is already pre-screened");
    return { ok: true, screened: offers.length };
  }

  screen(o) {
    return (this.round?.prescreens || []).find((p) => p.from === o.donorToken && p.to === o.recipientToken) || null;
  }

  async replan() {
    if (!this.round || this.round.status !== "solved") return { ok: false, reason: "Run a round first." };
    const out = await (await fetch(`/api/rounds/${this.round.id}/plan`)).json();
    await this.openRound(this.round.id);
    if (out.ok) toast(out.unchanged ? `The plan already reflects every answer: ${out.transplants} transplants` : `Re-planned around ${out.declined} declined offer${out.declined === 1 ? "" : "s"}: ${out.transplants} transplants`);
    return out;
  }

  checkPropose(round, loopKey) {
    if (!this.round || this.round.id !== round) return { ok: false, reason: "That round is not the one on this page. Read the round again.", field: "round" };
    const loop = this.latest()?.loops.find((l) => l.key === loopKey);
    if (!loop) return { ok: false, reason: "That loop is not in the round's current plan.", field: "loopKey" };
    const missing = transplantsOf(loopKey).filter((t) => !(this.round.prescreens || []).some((p) => p.from === t.from && p.to === t.to && p.accept));
    if (missing.length) return { ok: false, reason: `Pre-screen every offer in the loop first: ${missing.map((t) => `${t.from} to ${t.to}`).join(", ")}.`, field: "prescreen" };
    if (this.proposals.some((p) => p.loopKey === loopKey && p.round === round)) return { ok: false, reason: "That loop was already proposed.", field: "loopKey" };
    return { ok: true, loop, hospitals: [...new Set(loopKey.slice(2).split(",").map((t) => t.slice(0, 2)))] };
  }

  async propose(round, loopKey) {
    const c = this.checkPropose(round, loopKey);
    if (!c.ok) return c;
    const out = await (await fetch("/api/proposals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ round, loopKey }) })).json();
    await this.loadProposals();
    this.renderLoops();
    if (out.ok) {
      toast(`Proposed to ${c.hospitals.join(", ")}. Each answers on its own site.`);
      kipSay("happy", 2400);
      return { ok: true, proposal: out.proposal.id, hospitals: c.hospitals, deadline: out.proposal.deadline, note: "Each hospital's coordinator answers on their own site. The loop goes ahead only if every hospital confirms." };
    }
    return out;
  }

  async loadProposals() {
    const out = await (await fetch("/api/proposals")).json().catch(() => ({ proposals: [] }));
    this.proposals = out.proposals || [];
    return this.proposals;
  }

  /** The round as Kip may see it: tokens, anonymised donor profiles and decisions. */
  async roundForModel() {
    if (this.round?.id) await this.openRound(this.round.id);
    if (!this.round || !this.latest()) return { ok: false, reason: "No round has run yet. The Run a round button starts one." };
    const latest = this.latest();
    return {
      ok: true,
      round: this.round.id,
      transplants: latest.transplants,
      inputHash: latest.inputHash,
      hospitals: this.fed.hospitals.map((h) => ({ code: h.code, name: h.name, city: h.city, link: h.origin, partnerTool: policyTool(h) })),
      loops: latest.loops.map((l) => ({
        key: l.key,
        size: l.key.slice(2).split(",").length,
        proposed: this.proposals.find((p) => p.loopKey === l.key && p.round === this.round.id)?.id || null,
        offers: (this.round.offers || []).filter((o) => o.loop === l.key).map((o) => {
          const s = this.screen(o);
          return { donorToken: o.donorToken, recipientToken: o.recipientToken, receivingHospital: o.recipientHospital, partnerTool: policyTool(this.hosp(o.recipientHospital)), donor: o.donor, prescreen: s ? { accept: s.accept, reason: s.reason } : null };
        }),
      })),
      declinedSoFar: (this.round.prescreens || []).filter((p) => !p.accept).map((p) => ({ donorToken: p.from, recipientToken: p.to, hospital: p.hospital, reason: p.reason })),
    };
  }

  // ---------- rendering ----------

  render() {
    const r = this.round;
    $("#run-round").lastChild.textContent = r?.status === "running" && !this.running ? "Resume the round" : "Run a round";
    $("#round-meta").textContent = r ? `${r.status === "running" ? "Running" : "Round"} ${r.id}${r.createdAt ? `, ${dateFmt.format(new Date(r.createdAt))}` : ""}` : "No round yet";
    this.renderRing();
    this.renderPsi();
    this.renderTogether();
    this.renderLoops();
    this.renderVerify();
  }

  renderRing() {
    const latest = this.latest();
    if (!latest || !this.round.input) {
      $("#fed-ring").replaceChildren();
      $("#fed-foot").textContent = this.round?.status === "running" ? "Hospitals are matching privately…" : "Run a round to match pairs across hospitals.";
      return;
    }
    const declined = latest.declined || [];
    $("#fed-ring").replaceChildren(buildFedRing({ pairs: this.round.input.pairs, edges: this.round.input.edges, loops: latest.loops, hospitals: this.fed.hospitals, declined }));
    const cross = latest.loops.filter((l) => new Set(l.key.slice(2).split(",").map((t) => t.slice(0, 2))).size > 1).length;
    $("#fed-foot").textContent = `${this.round.input.pairs.length} pairs, ${this.round.input.edges.length} compatible links found privately, ${latest.loops.length} loops, ${cross} of them across hospital walls.`;
  }

  renderPsi() {
    const codes = this.fed?.hospitals.map((h) => h.code) || [];
    const r = this.round;
    const box = $("#psi");
    const t = document.createElement("table");
    t.innerHTML = `<thead><tr><th><span class="axis">donors</span></th>${codes.map((c) => `<th>${c}</th>`).join("")}</tr></thead>`;
    const tb = document.createElement("tbody");
    for (const y of codes) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<th>${y}</th>`;
      for (const x of codes) {
        const td = document.createElement("td");
        let n = null, state = "idle";
        if (r) {
          if (x === y) {
            const s = r.summaries?.[`local:${y}`];
            if (s) { n = s.edges; state = "local"; }
          } else {
            const m = r.summaries?.[`match:${y}:${x}`];
            if (m) { n = m.edges; state = "done"; } else if (r.done?.includes(`reblind:${x}:${y}`)) state = "half";
          }
        }
        td.className = state;
        td.textContent = n == null ? "" : String(n);
        td.title = x === y ? `${y} inside its own walls` : `${y}'s recipients against ${x}'s donors`;
        tr.append(td);
      }
      tb.append(tr);
    }
    t.append(tb);
    const cap = document.createElement("caption");
    cap.textContent = "Recipients' hospital down, donors' hospital across";
    cap.style.captionSide = "bottom";
    t.append(cap);
    box.replaceChildren(t);
    const total = r?.plan?.length || 0;
    const done = r?.done?.length || 0;
    $("#psi-status").textContent = !r ? "Waiting for a round" : r.status === "running" ? `Matching privately: ${done} of ${total} steps` : `Done: ${done} steps, every answer signed by its hospital`;
    $("#psi-status").style.setProperty("--p", total ? done / total : 0);
  }

  renderTogether() {
    const box = $("#together");
    const latest = this.latest();
    if (!latest || !this.round.input) {
      box.innerHTML = `<p class="t-empty">Run a round to compare each hospital alone with all of them together.</p>`;
      return;
    }
    const alone = this.fed.hospitals.map((h) => {
      const pairs = this.round.input.pairs.filter((p) => p.id.startsWith(`${h.code}-`));
      const edges = this.round.input.edges.filter((e) => e.from.startsWith(`${h.code}-`) && e.to.startsWith(`${h.code}-`));
      return { code: h.code, accent: h.accent, n: pairs.length ? solve({ pairs, edges, options: this.round.input.options }).transplants : 0 };
    });
    const aloneSum = alone.reduce((s, a) => s + a.n, 0);
    const max = Math.max(1, latest.transplants, aloneSum);
    box.innerHTML = `
      <div class="t-row"><span class="t-label">Each hospital alone</span><span class="t-bar"><i class="alone"></i></span><b class="numeral t-n" data-n="${aloneSum}"></b></div>
      <div class="t-row"><span class="t-label">All together</span><span class="t-bar"><i class="together"></i></span><b class="numeral t-n" data-n="${latest.transplants}"></b></div>
      <p class="t-split"></p>`;
    requestAnimationFrame(() => {
      box.querySelector("i.alone").style.width = `${(aloneSum / max) * 100}%`;
      box.querySelector("i.together").style.width = `${(latest.transplants / max) * 100}%`;
    });
    for (const b of box.querySelectorAll(".t-n")) countUp(b, Number(b.dataset.n));
    box.querySelector(".t-split").textContent = alone.map((a) => `${a.code} ${a.n}`).join(", ");
  }

  renderLoops() {
    const box = $("#ex-loops");
    const latest = this.latest();
    const sections = [];
    if (!latest) {
      box.innerHTML = `<div class="loops-empty"><span class="z-icon"><svg class="icon"><use href="#i-loop"/></svg></span><p class="drop-title">No round yet</p><p class="drop-sub">Run a round on the Round page. Its loops appear here, ready to pre-screen and propose.</p></div>`;
      return;
    }
    latest.loops.forEach((l, i) => sections.push(this.loopCard(l, i)));
    if (!latest.loops.length) {
      const p = document.createElement("p");
      p.className = "loops-empty drop-sub";
      p.textContent = "This plan has no loops.";
      sections.push(p);
    }
    const mine = this.proposals.filter((p) => p.round === this.round.id);
    if (mine.length) {
      const h = document.createElement("h2");
      h.className = "ex-sub";
      h.textContent = "Proposed to hospitals";
      sections.push(h, ...mine.map((p) => this.proposalCard(p)));
    }
    box.replaceChildren(...sections);
    $("#loops-meta").textContent = `Round ${this.round.id}: ${latest.transplants} transplants in ${latest.loops.length} loops${latest.declined?.length ? `, re-planned around ${latest.declined.length} declined` : ""}`;
  }

  loopCard(l, i) {
    const card = document.createElement("article");
    card.className = "card ex-loop";
    card.style.animationDelay = `${i * 60}ms`;
    const offers = (this.round.offers || []).filter((o) => o.loop === l.key);
    const hospitals = [...new Set(l.key.slice(2).split(",").map((t) => t.slice(0, 2)))];
    const proposed = this.proposals.find((p) => p.loopKey === l.key && p.round === this.round.id);
    card.innerHTML = `
      <header class="loop-head"><div><p class="loop-id"></p><h2></h2></div><div class="loop-hosp"></div></header>
      <table class="offers"><thead><tr><th>Offer</th><th>Donor</th><th>Receiving hospital says</th><th></th></tr></thead><tbody></tbody></table>
      <footer class="loop-foot"><p class="loop-note"></p><div class="loop-actions"></div></footer>`;
    card.querySelector(".loop-id").textContent = l.key;
    card.querySelector("h2").textContent = `${offers.length} transplants across ${hospitals.length} hospital${hospitals.length === 1 ? "" : "s"}`;
    card.querySelector(".loop-hosp").replaceChildren(...hospitals.map((c) => {
      const s = document.createElement("span");
      s.className = "h-chip";
      s.textContent = c;
      s.style.setProperty("--c", this.hosp(c)?.accent);
      return s;
    }));
    const tb = card.querySelector("tbody");
    let accepted = 0;
    for (const o of offers) {
      const s = this.screen(o);
      if (s?.accept) accepted += 1;
      const tr = document.createElement("tr");
      tr.innerHTML = `<td class="mono"></td><td></td><td class="say"></td><td class="act"></td>`;
      tr.children[0].textContent = `${o.donorToken} to ${o.recipientToken}`;
      tr.children[1].textContent = o.donor ? `${o.donor.age} y, eGFR ${o.donor.egfr ?? "?"}, ${o.donor.renalArteries} ${o.donor.renalArteries === 1 ? "artery" : "arteries"}${o.donor.bmi ? `, BMI ${o.donor.bmi}` : ""}` : "Profile not shared";
      const say = tr.children[2];
      if (s) {
        say.innerHTML = `<span class="mark ${s.accept ? "holds" : "breaks"}"><span></span></span><small></small>`;
        say.querySelector(".mark span").textContent = `${s.hospital} ${s.accept ? "accepts" : "declines"}`;
        say.querySelector("small").textContent = s.reason;
      } else {
        say.textContent = "Not asked yet";
        say.classList.add("muted");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn sm ghost";
        b.textContent = "Ask";
        b.dataset.offer = `${o.donorToken}>${o.recipientToken}`;
        tr.children[3].append(b);
      }
      tb.append(tr);
    }
    const note = card.querySelector(".loop-note");
    const act = card.querySelector(".loop-actions");
    if (proposed) note.textContent = `Proposed as ${proposed.id}: ${proposed.reason}.`;
    else if (accepted === offers.length) {
      note.textContent = "Every receiving hospital accepts. Ready to propose.";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn sm commit";
      b.textContent = `Propose to ${hospitals.length} hospital${hospitals.length === 1 ? "" : "s"}`;
      b.dataset.propose = l.key;
      act.append(b);
    } else note.textContent = `${accepted} of ${offers.length} offers accepted. Pre-screen the rest before proposing.`;
    return card;
  }

  proposalCard(p) {
    const card = document.createElement("article");
    card.className = `card loop-card ${p.status}`;
    card.innerHTML = `<header class="loop-head"><div><p class="loop-id"></p><h2></h2></div><span class="mark"><span></span></span></header><ol class="loop-chain"></ol>`;
    card.querySelector(".loop-id").textContent = p.id;
    card.querySelector("h2").textContent = `${p.size} transplants: ${p.reason}`;
    const mark = card.querySelector(".mark");
    mark.classList.add({ open: "waits", committed: "holds", released: "breaks" }[p.status]);
    mark.querySelector("span").textContent = { open: "Waiting for hospitals", committed: "Every hospital confirmed", released: "Released" }[p.status];
    card.querySelector(".loop-chain").replaceChildren(...p.hospitals.map((h) => {
      const li = document.createElement("li");
      const a = p.answers[h];
      li.className = a === "yes" ? "yes" : a === "no" ? "no" : "wait";
      li.innerHTML = `<b></b><span></span>`;
      li.querySelector("b").textContent = h;
      li.querySelector("span").textContent = a === "yes" ? "Confirmed" : a === "no" ? "Declined" : "Waiting";
      return li;
    }));
    if (p.status === "committed" && p.schedule) card.append(planBlock(p.schedule));
    return card;
  }

  renderVerify(result) {
    const box = $("#verify");
    const latest = this.latest();
    if (!latest || !this.round.input) {
      box.innerHTML = `<div class="loops-empty"><span class="z-icon"><svg class="icon"><use href="#i-check"/></svg></span><p class="drop-title">Nothing to verify yet</p><p class="drop-sub">After a round, its exact input and result are published here. Re-run the arbiter in your own browser and compare.</p></div>`;
      return;
    }
    box.innerHTML = `
      <article class="card v-card">
        <header class="card-head"><h2>What the Exchange published</h2></header>
        <dl class="v-props"></dl>
      </article>
      <article class="card v-card v-result">
        <header class="card-head"><h2>Your re-run</h2></header>
        <div class="v-body"></div>
      </article>`;
    const props = {
      Round: this.round.id,
      "Input hash": latest.inputHash,
      Solver: latest.solver,
      Pairs: this.round.input.pairs.length,
      "Compatible links": this.round.input.edges.length,
      "Declined offers removed": (latest.declined || []).length,
      Loops: latest.loops.map((l) => l.key).join("  ") || "None",
      Transplants: latest.transplants,
    };
    box.querySelector(".v-props").replaceChildren(...Object.entries(props).flatMap(([k, v]) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      if (k === "Input hash") dd.className = "mono";
      return [dt, dd];
    }));
    const body = box.querySelector(".v-body");
    if (!result) {
      body.innerHTML = `<p class="drop-sub">The arbiter is deterministic: the same input always gives the same loops and the same SHA-256 hash, on any machine. Press Re-run in this browser to check this round yourself.</p>`;
      return;
    }
    body.innerHTML = `<div class="v-verdict ${result.ok ? "ok" : "bad"}"><svg class="icon"><use href="#${result.ok ? "i-check" : "i-x"}"/></svg><div><strong></strong><p></p></div></div><dl class="v-props"></dl>`;
    body.querySelector("strong").textContent = result.ok ? "Identical: this round checks out" : "Different from what was published";
    body.querySelector("p").textContent = `Re-run in ${result.ms} ms in this browser.`;
    body.querySelector(".v-props").replaceChildren(...Object.entries({ "Your hash": result.mine.inputHash, "Same hash": result.sameHash ? "Yes" : "No", "Same loops": result.sameLoops ? "Yes" : "No", "Your transplants": result.mine.transplants }).flatMap(([k, v]) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      if (k === "Your hash") dd.className = "mono";
      return [dt, dd];
    }));
  }

  async verify() {
    const latest = this.latest();
    if (!latest) return { ok: false, reason: "No round to verify yet." };
    const t0 = performance.now();
    const mine = await arbitrate(this.round.input);
    const ms = Math.round(performance.now() - t0);
    const sameHash = mine.inputHash === latest.inputHash;
    const sameLoops = JSON.stringify(mine.loops.map((l) => l.key)) === JSON.stringify(latest.loops.map((l) => l.key));
    const result = { ok: sameHash && sameLoops, sameHash, sameLoops, mine, ms };
    this.renderVerify(result);
    kipSay(result.ok ? "happy" : "concerned", 2400);
    return result;
  }

  downloadInput() {
    if (!this.round?.input) return toast("Run a round first", "warn");
    const blob = new Blob([JSON.stringify({ round: this.round.id, input: this.round.input, published: this.latest() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mirror-${this.round.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Round input downloaded");
  }

  renderHospitals() {
    $("#ex-hospitals").replaceChildren(...this.fed.hospitals.map((h, i) => {
      const card = document.createElement("article");
      card.className = "card h-card";
      card.style.animationDelay = `${i * 70}ms`;
      card.style.setProperty("--c", h.accent);
      card.innerHTML = `<div class="h-top"><span class="h-badge"></span><div><h2></h2><p></p></div></div><dl class="v-props"></dl><div class="h-actions"><a class="btn sm primary" target="_blank" rel="noopener">Open the hospital's site</a></div>`;
      card.querySelector(".h-badge").textContent = h.code;
      card.querySelector("h2").textContent = h.name;
      card.querySelector("p").textContent = h.city;
      card.querySelector("a").href = h.origin;
      card.querySelector(".v-props").replaceChildren(...Object.entries({ Site: h.origin.replace("https://", ""), "Policy desk": h.policyNetwork ? policyTool(h) : "", "Signing key": `${h.publicKey.slice(0, 16)}…` }).flatMap(([k, v]) => {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        dd.className = "mono";
        return [dt, dd];
      }));
      const facts = document.createElement("div");
      facts.className = "h-facts";
      facts.innerHTML = `<span class="h-facts-tag">AgentFacts</span><span class="h-facts-text">Reading this hospital's agent record…</span>`;
      card.querySelector(".h-actions").before(facts);
      this.loadFacts(h, facts);
      return card;
    }));
  }

  /**
   * Shows a hospital's agents from its AgentFacts record (Project NANDA's format). The Exchange's
   * own server reads the records, so this page contacts no partner origin by itself.
   */
  async loadFacts(h, el) {
    const text = el.querySelector(".h-facts-text");
    try {
      this.factsReq ??= fetch("/api/agentfacts", { cache: "no-store" }).then((r) => r.json());
      const entry = (await this.factsReq).hospitals.find((x) => x.code === h.code);
      if (!entry?.ok) throw new Error(entry?.reason || "no record");
      const f = entry.facts;
      text.textContent = "";
      const name = document.createElement("code");
      name.textContent = f.agent_name;
      const skills = document.createElement("span");
      skills.textContent = ` ${f.skills.length} skills: ${f.skills.map((s) => s.id).join(", ")}. `;
      const link = document.createElement("a");
      link.href = entry.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Open the record";
      text.append(name, skills, link);
      el.classList.add("ok");
    } catch (e) {
      this.factsReq = null;
      text.textContent = `Could not read this hospital's AgentFacts (${e.message}).`;
      el.classList.add("bad");
    }
  }
}

// ---------- navigation and wiring ----------

let currentView = null;
function go(view) {
  if (!VIEWS[view]) view = "round";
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
    if (a.dataset.view === view) { a.setAttribute("aria-current", "page"); active = a; } else a.removeAttribute("aria-current");
  }
  const ink = document.querySelector(".nav-ink");
  if (active && ink) ink.style.transform = `translateY(${active.offsetTop}px)`;
  $("#crumb").textContent = VIEWS[view];
  if (view === "loops" && App.page) App.page.loadProposals().then(() => App.page.renderLoops());
}

export class App {
  static page = null;
  static async start() {
    const page = new ExchangePage();
    App.page = page;
    initTooltips();
    window.addEventListener("hashchange", () => go(location.hash.slice(1)));
    go(location.hash.slice(1) || "round");
    document.body.classList.add("boot");

    $("#start-tour").addEventListener("click", startTour);
    if (!navigator.webdriver || /[?&]tour\b/.test(location.search)) setTimeout(offerTour, document.documentElement.classList.contains("intro") ? 3700 : 1200);
    $("#run-round").addEventListener("click", () => page.runRound());
    $("#prescreen-all").addEventListener("click", () => page.prescreenAll());
    $("#replan").addEventListener("click", () => page.replan());
    $("#verify-run").addEventListener("click", () => page.verify());
    $("#download-input").addEventListener("click", () => page.downloadInput());
    $("#ex-loops").addEventListener("click", async (e) => {
      const ask = e.target.closest("[data-offer]");
      if (ask) {
        ask.disabled = true;
        const [d, r] = ask.dataset.offer.split(">");
        const out = await page.prescreen(d, r);
        if (out.ok) toast(`${out.hospital} ${out.accept ? "accepts" : "declines"}: ${out.reason}`, out.accept ? "" : "warn");
        else toast(out.reason, "breaks");
        return;
      }
      const prop = e.target.closest("[data-propose]");
      if (prop) {
        const { confirmPropose } = await import("./site.js");
        if (await confirmPropose(page.round.id, prop.dataset.propose)) await page.propose(page.round.id, prop.dataset.propose);
      }
    });

    const setDock = (open) => {
      $("#app").classList.toggle("dock-closed", !open);
      $("#toggle-dock").setAttribute("aria-expanded", String(open));
      localStorage.setItem("mirror.dock", open ? "open" : "closed");
    };
    $("#toggle-dock").addEventListener("click", () => setDock($("#app").classList.contains("dock-closed")));
    setDock(localStorage.getItem("mirror.dock") !== "closed" && innerWidth > 1320);

    initPalette(() => [
      { group: "Go to", label: "Round", icon: "i-home", run: () => go("round") },
      { group: "Go to", label: "Loops", icon: "i-loop", run: () => go("loops") },
      { group: "Go to", label: "Verify", icon: "i-check", run: () => go("verify") },
      { group: "Go to", label: "Hospitals", icon: "i-pool", run: () => go("hospitals") },
      { group: "Round", label: "Run a round", icon: "i-loop", run: () => page.runRound() },
      { group: "Round", label: "Pre-screen every offer", icon: "i-check", run: () => page.prescreenAll() },
      { group: "Round", label: "Re-run this round in the browser", icon: "i-check", run: () => { go("verify"); page.verify(); } },
      { group: "Help", label: "Take the guided tour", icon: "i-tour", run: () => startTour() },
      { group: "Kip", label: "Show or hide Kip", icon: "i-panel", run: () => $("#toggle-dock").click() },
      ...(page.fed?.hospitals || []).map((h) => ({ group: "Hospitals", label: `Open ${h.name}`, icon: "i-pool", run: () => window.open(h.origin, "_blank", "noopener") })),
    ]);
    addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "r" && !e.metaKey && !e.ctrlKey) page.runRound();
    });

    await page.load();
    setInterval(async () => {
      if (document.hidden || location.hash !== "#loops") return;
      await page.loadProposals();
      page.renderLoops();
    }, 10000);
    return page;
  }
}

export { pilot };
await App.start();
