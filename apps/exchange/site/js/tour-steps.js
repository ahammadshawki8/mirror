// The Exchange's tour: the steps Kip walks, in order. The engine is js/tour.js.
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

export const OFFER = { title: "Hi, I'm Kip", text: "Want me to show you how a round works? It takes two minutes." };

export const STEPS = [
  { at: null, mood: "wave", title: "Hi, I'm Kip", text: "I coordinate the MIRROR Exchange: four fictional hospitals that pool their kidney donor pairs without pooling their patients' data. Let me show you how a round works.", go: () => view("round") },
  { at: "#run-round", mood: "point", title: "Run a round", text: "This starts a matching round. Each hospital checks its recipients against the other hospitals' donors, privately, step by step.", pad: 6 },
  { at: ".psi-card", mood: "thinking", title: "Private matching", text: "Each cell is one hospital's recipients against another's donors. Only scrambled, signed values cross: neither side sees the other's tissue typing or antibodies, only which pairs are compatible." },
  { at: ".hero", mood: "point", title: "The federation", text: "Every waiting pair, in its hospital's colour. The bold teal loops are the swaps the arbiter chose; most cross hospital walls." },
  { at: ".together-card", mood: "happy", title: "Together, not alone", text: "The same pairs, matched by each hospital alone and then all together. Pooling is where the extra transplants come from." },
  { at: "#prescreen-all", mood: "concerned", title: "Pre-screen before promising", text: "Each receiving hospital judges each donor offer by its own private rules, on its own server. A declined offer is removed before anyone is promised a kidney.", go: () => view("loops"), pad: 6 },
  { at: "#replan", mood: "point", title: "Re-plan", text: "The arbiter runs again without the declined offers, so the loops that remain are ones every hospital has accepted.", pad: 6 },
  { at: "#ex-loops", mood: "point", title: "Propose, then every hospital confirms", text: "When every offer in a loop is accepted, propose it. Each hospital's coordinator answers on their own site, and the loop goes ahead only if all of them confirm." },
  { at: "#verify", mood: "surprised", title: "Anyone can check a round", text: "Re-run the arbiter in your own browser: the same input always gives the same loops and the same hash.", go: () => view("verify") },
  { at: "#ex-hospitals", mood: "happy", title: "Four hospitals, four sites", text: "Each hospital runs its own site, server and data. Open one to see its side: intake, the loops waiting for its answer, and each family's private page.", go: () => view("hospitals") },
  { at: "#assistant", mood: "wave", title: "Ask me", text: "Connect your AI model with the gear, then ask me to pre-screen the top loop. I ask each hospital's policy desk, with your consent each time. That's the tour.", go: dockOpen },
];
