// The guided demo, led by Kip: a spotlight walks the desk in order, one idea per step.
import { createKip } from "./kip.js";

// Arrow keys or Enter move on, Escape ends. Steps can navigate and prepare the page.

const $ = (s) => document.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const view = async (name) => {
  if (location.hash !== `#${name}`) {
    location.hash = name;
    await wait(480);
  }
};
const dockOpen = async () => {
  if ($("#app").classList.contains("dock-closed") || innerWidth <= 1320) {
    if ($("#app").classList.contains("dock-closed")) $("#toggle-dock").click();
    await wait(450);
  }
};

const STEPS = [
  { at: null, mood: "wave", title: "Hi, I'm Kip", text: "I help this hospital register kidney donor pairs for exchange. Let me show you around. It takes about two minutes.", go: () => view("overview") },
  { at: ".hero", mood: "point", title: "Your hospital's pool", text: "Each mark is a recipient beside the relative who wants to donate, but cannot give to them. Teal arcs show where one pair's donor could help another pair.", go: () => view("overview") },
  { at: ".why-card", mood: "concerned", title: "Why they are stuck", text: "Either the blood groups do not fit, or the recipient has antibodies against the donor. A swap between pairs gets around both." },
  { at: '.nav-item[data-view="intake"]', mood: "point", title: "Register a new pair", text: "New pair is where a coordinator brings in a pair. Let's go there.", pad: 4 },
  { at: "#steps", mood: "idle", title: "Three steps, in order", text: "Report and names, then check the values, then register. The current step lights up as you go.", go: () => view("intake") },
  {
    at: "#drop-zone", mood: "happy", title: "Step 1: add the report", text: "Drop a PDF or text report from any lab, or load today's sample. I loaded one for you.",
    go: async () => { await view("intake"); if (!$("#report").value.trim()) { $("#load-sample").click(); await wait(900); } },
  },
  { at: ".names", mood: "idle", title: "Names stay here", text: "Names live on this page and this hospital's server. I never see them: they are replaced before I read the report." },
  { at: "#drop-zone .seg", mood: "point", title: "See what I see", text: "Kip's view shows the report exactly as I receive it, with the names removed.", pad: 6 },
  { at: "#assistant", mood: "wave", title: "Step 2: ask me to read it", text: "Connect your AI model with the gear, then ask: \"Read the report and check the pair.\" You can also talk to me with the microphone.", go: dockOpen },
  { at: ".values-card", mood: "idle", title: "Or type the values yourself", text: "Every value is checked in plain code, not by me. Problems show beside the field." },
  { at: ".mirror-card", mood: "surprised", title: "The Mirror", text: "Once the values are in, the Mirror shows why this donor cannot give: blood groups at the top, and a red thread for each antibody that meets a donor antigen." },
  { at: ".verdict-bar", mood: "happy", title: "Step 3: register", text: "When every value checks out, Register lights up. You confirm before anything is saved." },
  { at: ".pool-grid", mood: "point", title: "Every pair, in one place", text: "Search and filter the pool, open a pair to see its Mirror, download a summary PDF, or withdraw it.", go: () => view("pool") },
  { at: "#loops-list", mood: "point", title: "Loops from the Exchange", text: "When the MIRROR Exchange finds a loop that includes your pairs, it appears here. Your answer is final, and the loop goes ahead only if every hospital confirms.", go: () => view("loops"), pad: 6 },
  { at: ".zones", mood: "happy", title: "What leaves the hospital", text: "Only a pair token and a yes or no from a private check. That's the tour. When you're ready, start with New pair.", go: () => view("privacy") },
];

let state = null;

export function startTour() {
  if (state) return;
  document.querySelector(".tour-offer")?.remove();
  const root = document.createElement("div");
  root.className = "tour";
  root.innerHTML = `
    <div class="tour-spot"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div class="tour-top"><span class="tour-kip"></span><div class="tour-who"><strong>Kip</strong><span class="tour-count"></span></div><button class="tour-x" type="button" aria-label="End the tour"><svg class="icon"><use href="#i-x"/></svg></button></div>
      <h2 id="tour-title"></h2>
      <p class="tour-text"></p>
      <div class="tour-foot">
        <div class="tour-dots">${STEPS.map(() => "<i></i>").join("")}</div>
        <div class="tour-btns"><button class="btn sm ghost" type="button" data-t="back">Back</button><button class="btn sm primary" type="button" data-t="next">Next</button></div>
      </div>
    </div>`;
  document.body.append(root);
  const kip = createKip({ size: 58, mood: "wave" });
  root.querySelector(".tour-kip").append(kip);
  state = { root, kip, i: -1, busy: false };
  root.querySelector('[data-t="next"]').addEventListener("click", () => move(1));
  root.querySelector('[data-t="back"]').addEventListener("click", () => move(-1));
  root.querySelector(".tour-x").addEventListener("click", endTour);
  addEventListener("keydown", onKey, true);
  addEventListener("resize", place);
  requestAnimationFrame(() => root.classList.add("on"));
  move(1);
}

export function endTour() {
  if (!state) return;
  const { root } = state;
  state = null;
  removeEventListener("keydown", onKey, true);
  removeEventListener("resize", place);
  try { localStorage.setItem("mirror.tour", "done"); } catch {}
  root.classList.remove("on");
  setTimeout(() => root.remove(), 300);
}

function onKey(e) {
  if (!state) return;
  if (e.key === "Escape") { e.preventDefault(); endTour(); }
  else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); move(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); move(-1); }
}

async function move(d) {
  if (!state || state.busy) return;
  const next = state.i + d;
  if (next < 0) return;
  if (next >= STEPS.length) return endTour();
  state.busy = true;
  state.i = next;
  const step = STEPS[next];
  const card = state.root.querySelector(".tour-card");
  card.classList.add("leaving");
  if (step.go) await step.go();
  if (!state) return;
  state.busy = false;
  card.querySelector(".tour-count").textContent = `${next + 1} of ${STEPS.length}`;
  state.kip.setMood(step.mood || "idle");
  card.querySelector("h2").textContent = step.title;
  card.querySelector(".tour-text").textContent = step.text;
  card.querySelector('[data-t="back"]').hidden = next === 0;
  card.querySelector('[data-t="next"]').textContent = next === STEPS.length - 1 ? "Finish" : "Next";
  [...card.querySelectorAll(".tour-dots i")].forEach((dot, k) => dot.className = k < next ? "past" : k === next ? "now" : "");
  place();
  card.classList.remove("leaving");
  card.querySelector('[data-t="next"]').focus({ preventScroll: true });
}

function place() {
  if (!state || state.i < 0) return;
  const step = STEPS[state.i];
  const target = step.at && $(step.at);
  const spot = state.root.querySelector(".tour-spot");
  const card = state.root.querySelector(".tour-card");
  if (!target) {
    Object.assign(spot.style, { opacity: "1", left: `${innerWidth / 2}px`, top: `${innerHeight / 2}px`, width: "0px", height: "0px" });
    spot.classList.add("none");
    card.style.left = `${(innerWidth - card.offsetWidth) / 2}px`;
    card.style.top = `${(innerHeight - card.offsetHeight) / 2}px`;
    state.kip.look(0, 0);
    return;
  }
  spot.classList.remove("none");
  const pad = step.pad ?? 8;
  const r = target.getBoundingClientRect();
  const box = { x: Math.max(4, r.left - pad), y: Math.max(4, r.top - pad), w: r.width + pad * 2, h: r.height + pad * 2 };
  box.w = Math.min(box.w, innerWidth - box.x - 4);
  box.h = Math.min(box.h, innerHeight - box.y - 4);
  Object.assign(spot.style, { opacity: "1", left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });

  // the card goes on the side with the most room, kept inside the window
  const cw = card.offsetWidth, ch = card.offsetHeight, gap = 16, m = 12;
  const room = { right: innerWidth - (box.x + box.w), left: box.x, below: innerHeight - (box.y + box.h), above: box.y };
  let x, y;
  if (room.right >= cw + gap + m) { x = box.x + box.w + gap; y = box.y + box.h / 2 - ch / 2; }
  else if (room.left >= cw + gap + m) { x = box.x - cw - gap; y = box.y + box.h / 2 - ch / 2; }
  else if (room.below >= ch + gap + m) { x = box.x + box.w / 2 - cw / 2; y = box.y + box.h + gap; }
  else if (room.above >= ch + gap + m) { x = box.x + box.w / 2 - cw / 2; y = box.y - ch - gap; }
  else { x = box.x + box.w / 2 - cw / 2; y = box.y + box.h - ch - gap; }
  const left = Math.max(m, Math.min(innerWidth - cw - m, x));
  const top = Math.max(m, Math.min(innerHeight - ch - m, y));
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  // Kip looks toward what he is showing
  const kx = left + 40, ky = top + 36;
  const dx = box.x + box.w / 2 - kx, dy = box.y + box.h / 2 - ky;
  const d = Math.hypot(dx, dy) || 1;
  state.kip.look(dx / d, dy / d);
}

/** A quiet offer on a first visit; never starts by itself. */
export function offerTour() {
  try { if (localStorage.getItem("mirror.tour")) return; } catch { return; }
  const card = document.createElement("div");
  card.className = "tour-offer";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Guided tour");
  card.innerHTML = `<span class="offer-kip"></span><div><strong>Hi, I'm Kip</strong><p>Want me to show you around? It takes two minutes.</p></div><button class="btn sm primary" type="button" data-o="start">Show me</button><button class="btn sm ghost" type="button" data-o="no">Not now</button>`;
  card.querySelector(".offer-kip").append(createKip({ size: 52, mood: "wave" }));
  const close = (start) => {
    try { localStorage.setItem("mirror.tour", "offered"); } catch {}
    card.classList.add("leaving");
    setTimeout(() => card.remove(), 260);
    if (start) startTour();
  };
  card.querySelector('[data-o="start"]').addEventListener("click", () => close(true));
  card.querySelector('[data-o="no"]').addEventListener("click", () => close(false));
  document.body.append(card);
}
