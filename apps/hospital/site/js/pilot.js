// Kip at work, in plain sight: when the assistant uses the page, a floating Kip with a
// cursor flies out of the panel, glides to each field, types, presses buttons and
// changes pages in front of the coordinator, then flies home.
// Motion: the cursor travels curved paths (eased cubic Bezier); Kip trails it on a
// damped spring and leans into the direction of travel. Reduced motion or a hidden
// tab skips the show and the work happens at once.

import { createKip } from "./kip.js";

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const OFFSET = { x: 22, y: 20 }; // where Kip floats relative to the cursor tip

class Pilot {
  constructor() {
    this.el = null;
    this.cursor = { x: innerWidth - 120, y: 60 };
    this.body = { x: innerWidth - 100, y: 80, vx: 0, vy: 0 };
    this.side = 1;
    this.out = false;
    this.parkTimer = 0;
    this.queue = Promise.resolve();
    this.frame = 0;
  }

  get live() {
    return !matchMedia("(prefers-reduced-motion: reduce)").matches && !document.hidden;
  }

  mount() {
    if (this.el) return;
    const el = document.createElement("div");
    el.className = "pilot";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `
      <div class="pilot-body"></div>
      <div class="pilot-say"></div>
      <svg class="pilot-cursor" viewBox="0 0 24 24"><defs><linearGradient id="pilot-g" x1="0.1" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#9be6d8"/><stop offset="0.55" stop-color="#54c4b1"/><stop offset="1" stop-color="#34a693"/></linearGradient></defs><path d="M4 2.5 L19.5 12.6 L12.4 13.9 L9 20.8 Z" fill="url(#pilot-g)"/></svg>
`;
    this.kip = createKip({ size: 46, mood: "idle" });
    el.querySelector(".pilot-body").prepend(this.kip);
    document.body.append(el);
    this.el = el;
    this.cEl = el.querySelector(".pilot-cursor");
    this.bEl = el.querySelector(".pilot-body");
    this.sayEl = el.querySelector(".pilot-say");
  }

  /** Runs one piece of choreography after the previous one finishes. */
  run(fn) {
    const job = this.queue.then(async () => {
      clearTimeout(this.parkTimer);
      try {
        return await fn(this);
      } finally {
        this.parkTimer = setTimeout(() => this.park(), 1100);
      }
    });
    this.queue = job.catch(() => {});
    return job;
  }

  // ---------- the loop: Kip follows the cursor on a spring ----------

  loop() {
    if (this.frame) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(48, now - last) / 16.67;
      last = now;
      // Kip floats below and right of the cursor, and swaps sides near the window's edges
      const ox = this.cursor.x > innerWidth - 150 ? -70 : OFFSET.x;
      const oy = this.cursor.y > innerHeight - 96 ? -66 : OFFSET.y;
      const tx = this.cursor.x + ox, ty = this.cursor.y + oy;
      const k = 0.075, damp = 0.76;
      this.body.vx = (this.body.vx + (tx - this.body.x) * k * dt) * Math.pow(damp, dt);
      this.body.vy = (this.body.vy + (ty - this.body.y) * k * dt) * Math.pow(damp, dt);
      this.body.x += this.body.vx * dt;
      this.body.y += this.body.vy * dt;
      const hover = Math.sin(now / 520) * 2.6;
      const tilt = Math.max(-16, Math.min(16, this.body.vx * 1.4));
      const stretch = Math.min(0.08, Math.hypot(this.body.vx, this.body.vy) * 0.004);
      this.bEl.style.transform = `translate3d(${this.body.x}px, ${this.body.y + hover}px, 0) rotate(${tilt}deg) scale(${1 + stretch}, ${1 - stretch})`;
      this.cEl.style.transform = `translate3d(${this.cursor.x}px, ${this.cursor.y}px, 0)`;
      const sw = this.sayEl.offsetWidth;
      const sx = this.body.x + 54 + sw > innerWidth - 8 ? this.body.x - sw - 8 : this.body.x + 54;
      this.sayEl.style.translate = `${sx}px ${Math.max(8, this.body.y + hover + 4)}px`;
      this.kip.look(this.body.vx * 0.12, this.body.vy * 0.12);
      this.frame = this.out ? requestAnimationFrame(tick) : 0;
    };
    this.frame = requestAnimationFrame(tick);
  }

  // ---------- coming and going ----------

  home() {
    const k = $("#dock-kip");
    const r = k?.getBoundingClientRect();
    if (r && r.width && r.right <= innerWidth && !$("#app").classList.contains("dock-closed")) return { x: r.left + r.width / 2 - OFFSET.x - 23, y: r.top + r.height / 2 - OFFSET.y - 23 };
    return { x: innerWidth - 90, y: innerHeight - 110 };
  }

  /** Brings Kip out, from his place in the panel or from a given point (the centre of where he is drawn). */
  async launch(from) {
    this.mount();
    if (this.out) return;
    const h = from ? { x: from.x - OFFSET.x - 23, y: from.y - OFFSET.y - 23 } : this.home();
    this.cursor = { ...h };
    this.body = { x: h.x + OFFSET.x, y: h.y + OFFSET.y, vx: 0, vy: 0 };
    $("#dock-kip")?.classList.add("away");
    this.out = true;
    this.el.classList.add("on");
    this.loop();
    this.kip.setMood("wave", 900);
    await sleep(240);
  }

  async park() {
    if (!this.out) return;
    this.say("");
    await this.glideTo(this.home(), 700);
    this.el.classList.remove("on");
    await sleep(260);
    this.out = false;
    $("#dock-kip")?.classList.remove("away");
  }

  // ---------- moving ----------

  /** Glides the cursor along a gentle arc to a point. */
  glideTo(p, ms) {
    const from = { ...this.cursor };
    const dx = p.x - from.x, dy = p.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return Promise.resolve();
    const dur = ms ?? Math.max(300, Math.min(720, 220 + dist * 0.42));
    this.side = -this.side;
    const bend = Math.min(140, dist * 0.22) * this.side;
    const c1 = { x: from.x + dx * 0.3 - (dy / dist) * bend, y: from.y + dy * 0.3 + (dx / dist) * bend };
    const c2 = { x: from.x + dx * 0.75 - (dy / dist) * bend * 0.4, y: from.y + dy * 0.75 + (dx / dist) * bend * 0.4 };
    const start = performance.now();
    return new Promise((resolve) => {
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const e = ease(t), u = 1 - e;
        this.cursor.x = u * u * u * from.x + 3 * u * u * e * c1.x + 3 * u * e * e * c2.x + e * e * e * p.x;
        this.cursor.y = u * u * u * from.y + 3 * u * u * e * c1.y + 3 * u * e * e * c2.y + e * e * e * p.y;
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  /** Brings an element into view and glides to a point inside it. */
  async to(target, { at = "center", ms } = {}) {
    const el = typeof target === "string" ? $(target) : target;
    if (!el) return null;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > innerHeight) {
      el.scrollIntoView({ behavior: this.live ? "smooth" : "auto", block: "nearest" });
      await sleep(this.live ? 320 : 0);
    }
    const r = el.getBoundingClientRect();
    const p = at === "start" ? { x: r.left + Math.min(28, r.width / 3), y: r.top + r.height / 2 } : at === "top" ? { x: r.left + r.width / 2, y: r.top + 24 } : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (this.live) await this.glideTo(p, ms);
    else this.cursor = p;
    return el;
  }

  /** A visible press: the cursor dips and a ring spreads. `real` also clicks the element. */
  async press(target, { real = true } = {}) {
    const el = await this.to(target);
    if (!el) return null;
    if (this.live) {
      this.el.classList.remove("pressing");
      void this.el.offsetWidth;
      const ring = document.createElement("span");
      ring.className = "pilot-ring";
      ring.style.left = `${this.cursor.x - 16}px`;
      ring.style.top = `${this.cursor.y - 16}px`;
      this.el.append(ring);
      ring.addEventListener("animationend", () => ring.remove());
      this.el.classList.add("pressing");
      await sleep(120);
    }
    if (real) el.click();
    if (this.live) await sleep(110);
    return el;
  }

  /** Types into a field, a few characters at a time, firing input events as a person would. */
  async type(sel, value) {
    const el = $(sel);
    if (!el || value === undefined || value === null) return;
    const text = Array.isArray(value) ? value.join(", ") : String(value);
    if (!this.live) { el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); return; }
    await this.to(el, { at: "start" });
    const ring = el.closest(".mini") || el;
    ring.classList.add("pilot-target");
    el.focus({ preventScroll: true });
    if (el.tagName === "SELECT") {
      await this.press(el, { real: false });
      el.value = text;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(120);
    } else {
      el.value = "";
      const per = Math.max(6, Math.min(24, 340 / Math.max(1, text.length)));
      const r = el.getBoundingClientRect();
      for (let i = 1; i <= text.length; i++) {
        el.value = text.slice(0, i);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        this.cursor.x = Math.min(r.right - 12, r.left + 14 + i * 6.4);
        await sleep(per);
      }
    }
    el.blur();
    setTimeout(() => ring.classList.remove("pilot-target"), 450);
  }

  /** Opens a page by pressing its tab in the sidebar, as a person would. */
  async open(view) {
    if (location.hash === `#${view}`) return;
    await this.press(`.nav-item[data-view="${view}"]`);
    await sleep(this.live ? 380 : 0);
  }

  say(text, mood) {
    if (!this.el) return;
    if (mood) this.kip.setMood(mood);
    this.sayEl.textContent = text;
    this.sayEl.classList.toggle("on", Boolean(text));
  }
}

export const pilot = new Pilot();

// ---------- choreography for each of Kip's actions ----------

export function glanceDesk() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    p.say("Looking at the pool", "point");
    const view = location.hash.slice(1) || "overview";
    const sel = { overview: ".hero", pool: "#pool-list", intake: "#review", privacy: ".zones" }[view] || ".view:not([hidden])";
    await p.to(sel, { at: "top" });
    await sleep(300);
  });
}

export function readReportMoves() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("intake");
    if (!$("#report").value.trim()) { p.say("No report yet", "concerned"); await p.to("#drop-zone"); await sleep(700); return; }
    if (!$("#recipient-name").value.trim() || !$("#donor-name").value.trim()) { p.say("I need the names first", "concerned"); await p.to(".names"); await sleep(800); return; }
    p.say("Taking the names out", "point");
    await p.press('[data-docview="assistant"]');
    p.say("Reading the report", "thinking");
    const body = $("#drop-zone .doc-body").getBoundingClientRect();
    const lines = Math.min(260, body.height - 70);
    await p.glideTo({ x: body.left + 60, y: body.top + 30 }, 340);
    for (let i = 1; i <= 4; i++) await p.glideTo({ x: body.left + (i % 2 ? body.width - 70 : 60), y: body.top + 30 + (lines * i) / 4 }, 240);
  });
}

export function fillMoves(d) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("intake");
    p.say("Filling in the values", "point");
    await p.type("#r-blood", d.recipient?.bloodGroup);
    await p.type("#r-typing", d.recipient?.typing);
    await p.type("#r-unacceptable", d.recipient?.unacceptable ?? []);
    await p.type("#d-blood", d.donor?.bloodGroup);
    await p.type("#d-typing", d.donor?.typing);
    await p.type("#d-age", d.donor?.age);
    await p.type("#d-arteries", d.donor?.renalArteries);
    await p.type("#d-egfr", d.donor?.egfr);
    p.say("Checking", "thinking");
    await p.press("#check-pair", { real: false });
  });
}

/** After the check: Kip reacts to the verdict. */
export function verdictMoves(ok, n) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.to(".verdict-bar", { at: "start" });
    p.say(ok ? "Every value checks out" : `${n} value${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} you`, ok ? "happy" : "concerned");
    await sleep(900);
  });
}

/** Before the confirmation dialog: Kip presses Register, then hands over. */
export function registerMoves() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("intake");
    p.say("Your turn to confirm", "point");
    await p.press("#register-pair", { real: false });
  });
}

export function doneMoves(text) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    p.say(text, "happy");
    await sleep(1300);
  });
}

/** Reading the loops: Kip opens the Loops page and looks over the cards. */
export function loopsMoves() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    p.say("Checking the loops", "point");
    await p.open("loops");
    await sleep(500);
    await p.to("#loops-list", { at: "top" });
    await sleep(300);
  });
}

/** Before the answer dialog: Kip points at the loop's buttons, then hands over. */
export function voteMoves(id, vote) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("loops");
    await sleep(400);
    p.say("Your turn to confirm", "point");
    const b = document.querySelector(`[data-id="${id}"][data-vote="${vote}"]`) || document.querySelector(`[data-id="${id}"]`);
    if (b) await p.press(b, { real: false });
  });
}
