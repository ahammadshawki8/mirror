// Kip: MIRROR's assistant. A small kidney bean in the brand teal with two dot eyes.
// One SVG, many moods; CSS does the faces (see .kip in page.css).
// Moods: idle, happy, wave, thinking, listening, concerned, surprised, point, sleep.

const BODY = "M34 6 C49 6 58 17 58 32 C58 47 48 58 34 58 C22 58 10 54 9 45 C8 39 16 37 18 32 C16 27 8 25 9 19 C10 10 22 6 34 6 Z";

const FACE = `
      <g class="k-eye l"><g class="k-lid"><ellipse class="k-open" cx="29" cy="29.5" rx="2.7" ry="3.5"/><circle class="k-glint" cx="30" cy="28" r="1"/></g><path class="k-happy" d="M26.4 30.6 Q29 27 31.6 30.6"/><path class="k-shut" d="M26.4 30 H31.6"/></g>
      <g class="k-eye r"><g class="k-lid"><ellipse class="k-open" cx="41" cy="29.5" rx="2.7" ry="3.5"/><circle class="k-glint" cx="42" cy="28" r="1"/></g><path class="k-happy" d="M38.4 30.6 Q41 27 43.6 30.6"/><path class="k-shut" d="M38.4 30 H43.6"/></g>
      <path class="k-brow l" d="M26.6 24.8 L31 23.3"/><path class="k-brow r" d="M39 23.3 L43.4 24.8"/>
      <path class="k-mouth smile" d="M32.2 36.6 Q35 39.4 37.8 36.6"/>
      <path class="k-mouth grin" d="M31.4 35.8 Q35 42 38.6 35.8 Z"/>
      <ellipse class="k-mouth oh" cx="35" cy="37.6" rx="1.8" ry="2.2"/>
      <path class="k-mouth flat" d="M32.6 37.6 Q35 36.8 37.4 37.6"/>`;

const SVG = `
<svg class="kip-svg" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="kip-g" x1="0.15" y1="0.05" x2="0.85" y2="1"><stop offset="0" stop-color="#9be6d8"/><stop offset="0.55" stop-color="#54c4b1"/><stop offset="1" stop-color="#34a693"/></linearGradient>
    <radialGradient id="kip-h" cx="0.35" cy="0.25" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse class="k-ground" cx="34" cy="61.5" rx="17" ry="2.2"/>
  <g class="k-bob">
    <path class="k-body" d="${BODY}" fill="url(#kip-g)"/>
    <path class="k-glow" d="${BODY}" fill="url(#kip-h)"/>
    <g class="k-face"><g transform="translate(35 32) scale(1.22) translate(-35 -32)">${FACE}
    </g></g>
    <g class="k-think"><circle cx="54" cy="10" r="2.2"/><circle cx="60" cy="5" r="1.6"/><circle cx="48.5" cy="14" r="1.3"/></g>
    <g class="k-waves"><path d="M60 26 Q63 32 60 38"/><path d="M63.5 22 Q68 32 63.5 42"/></g>
    <g class="k-spark"><path d="M56 8 v6 M53 11 h6"/><path d="M8 8 v4 M6 10 h4"/></g>
    <text class="k-z" x="50" y="12">z</text>
  </g>
</svg>`;

/** Builds one Kip. `size` in px. Returns the element with setMood(mood, ms) and look(dx, dy). */
export function createKip({ size = 32, mood = "idle", label = "" } = {}) {
  const el = document.createElement("span");
  el.className = "kip";
  el.style.setProperty("--kip", `${size}px`);
  el.innerHTML = SVG;
  if (label) { el.setAttribute("role", "img"); el.setAttribute("aria-label", label); }
  else el.setAttribute("aria-hidden", "true");
  let base = mood;
  let timer = 0;
  let until = 0;
  el.dataset.mood = mood;
  // A mood with `ms` is a moment: it shows, then Kip settles back to his resting mood.
  // A mood without `ms` sets the resting mood; during a moment it waits its turn.
  el.setMood = (m, ms = 0) => {
    if (!ms && Date.now() < until) { base = m; return; }
    clearTimeout(timer);
    el.dataset.mood = m;
    if (ms) {
      until = Date.now() + ms;
      timer = setTimeout(el.settle, ms);
    } else base = m;
  };
  el.settle = () => { clearTimeout(timer); until = 0; el.dataset.mood = base; };
  el.look = (dx = 0, dy = 0) => {
    el.style.setProperty("--lx", `${Math.max(-1, Math.min(1, dx)) * 2.6}px`);
    el.style.setProperty("--ly", `${Math.max(-1, Math.min(1, dy)) * 2}px`);
  };
  return el;
}

/** A static picture of Kip for places that take an image (chat avatars). */
export function kipDataUrl() {
  const still = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><linearGradient id="g" x1="0.15" y1="0.05" x2="0.85" y2="1"><stop offset="0" stop-color="#9be6d8"/><stop offset="0.55" stop-color="#54c4b1"/><stop offset="1" stop-color="#34a693"/></linearGradient>
    <radialGradient id="h" cx="0.35" cy="0.25" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <path d="${BODY}" fill="url(#g)"/><path d="${BODY}" fill="url(#h)"/>
    <g transform="translate(35 32) scale(1.22) translate(-35 -32)"><ellipse cx="29" cy="29.5" rx="2.7" ry="3.5" fill="#12304a"/><ellipse cx="41" cy="29.5" rx="2.7" ry="3.5" fill="#12304a"/>
    <circle cx="30" cy="28" r="1" fill="#fff"/><circle cx="42" cy="28" r="1" fill="#fff"/>
    <path d="M32.2 36.6 Q35 39.4 37.8 36.6" fill="none" stroke="#12304a" stroke-width="1.8" stroke-linecap="round"/></g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(still.replace(/\s+/g, " ").trim())}`;
}

/** The page's Kip moods follow these events: dispatch `kip` with { mood, ms }. */
export function kipSay(mood, ms = 2400) {
  window.dispatchEvent(new CustomEvent("kip", { detail: { mood, ms } }));
}
