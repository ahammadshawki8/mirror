// Kip: MIRROR's assistant. A small kidney bean in the brand teal with two dot eyes.
// One SVG, many moods; CSS does the faces (see .kip in page.css).
// Moods: idle, happy, wave, thinking, listening, concerned, surprised, point, sleep.

const BODY = "M34 6 C49 6 58 17 58 32 C58 47 48 58 34 58 C22 58 10 54 9 45 C8 39 16 37 18 32 C16 27 8 25 9 19 C10 10 22 6 34 6 Z";

const SVG = `
<svg class="kip-svg" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <radialGradient id="kip-g" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#3bb5a3"/><stop offset="1" stop-color="#1a7a6d"/></radialGradient>
  </defs>
  <g class="k-bob">
    <path class="k-shadow" d="${BODY}" transform="translate(0 2)"/>
    <path class="k-body" d="${BODY}" fill="url(#kip-g)"/>
    <ellipse class="k-shine" cx="30" cy="14" rx="9" ry="3.6" transform="rotate(-12 30 14)"/>
    <g class="k-face">
      <g class="k-eye l"><rect class="k-open" x="26.5" y="24" width="5.4" height="9" rx="2.7"/><path class="k-happy" d="M26 30.5 Q29.2 25.8 32.4 30.5"/><path class="k-shut" d="M26 29 H32.4"/></g>
      <g class="k-eye r"><rect class="k-open" x="38.5" y="24" width="5.4" height="9" rx="2.7"/><path class="k-happy" d="M38 30.5 Q41.2 25.8 44.4 30.5"/><path class="k-shut" d="M38 29 H44.4"/></g>
      <path class="k-brow l" d="M25.8 22.6 L31.8 20.8"/><path class="k-brow r" d="M38.6 20.8 L44.6 22.6"/>
      <circle class="k-cheek" cx="23.5" cy="36" r="2.6"/><circle class="k-cheek" cx="47" cy="36" r="2.6"/>
      <path class="k-mouth smile" d="M31.5 38.5 Q35.2 42 39 38.5"/>
      <path class="k-mouth grin" d="M30.5 37.5 Q35.2 44.5 40 37.5 Z"/>
      <ellipse class="k-mouth oh" cx="35.2" cy="40" rx="2.2" ry="2.6"/>
      <path class="k-mouth flat" d="M32 40 Q35.2 38.6 38.5 40"/>
    </g>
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
  const still = SVG.replace('class="kip-svg"', 'xmlns="http://www.w3.org/2000/svg"')
    .replace(/<g class="k-(think|waves|spark)">[\s\S]*?<\/g>/g, "")
    .replace(/<text[\s\S]*?<\/text>/, "")
    .replace(/<path class="k-(happy|shut)"[^>]*\/>/g, "")
    .replace(/<path class="k-brow[^>]*\/>/g, "")
    .replace(/<path class="k-mouth (grin|flat)"[^>]*\/>|<ellipse class="k-mouth oh"[^>]*\/>/g, "")
    .replace('class="k-shadow"', 'fill="#12304a" opacity=".12"')
    .replace('class="k-shine"', 'fill="#fff" opacity=".22"')
    .replace(/class="k-open"/g, 'fill="#fff"')
    .replace(/class="k-cheek"/g, 'fill="#ee7b5b" opacity=".75"')
    .replace('class="k-mouth smile"', 'fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"');
  return `data:image/svg+xml,${encodeURIComponent(still.replace(/\s+/g, " ").trim())}`;
}

/** The page's Kip moods follow these events: dispatch `kip` with { mood, ms }. */
export function kipSay(mood, ms = 2400) {
  window.dispatchEvent(new CustomEvent("kip", { detail: { mood, ms } }));
}
