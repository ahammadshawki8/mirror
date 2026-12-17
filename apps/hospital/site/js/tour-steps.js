// This site's tour: the steps Kip walks, in order. The engine is js/tour.js.
export const $ = (s) => document.querySelector(s);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const view = async (name) => {
  if (location.hash !== `#${name}`) {
    location.hash = name;
    await wait(480);
  }
};
export const dockOpen = async () => {
  if ($("#app").classList.contains("dock-closed") || innerWidth <= 1320) {
    if ($("#app").classList.contains("dock-closed")) $("#toggle-dock").click();
    await wait(450);
  }
};

export const OFFER = { title: "Hi, I'm Kip", text: "Want me to show you around? It takes two minutes." };

export const STEPS = [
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
