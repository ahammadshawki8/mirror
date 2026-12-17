// What Kip acts out on the Exchange page before each of his actions.
import { pilot } from "./js/pilot.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function glanceRound() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    p.say("Reading the round", "point");
    await p.open("round");
    await p.to("#fed-ring", { at: "top" });
    await sleep(300);
  });
}

export function screenMoves(donor, recipient) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("loops");
    await sleep(350);
    p.say(`Recording ${recipient.slice(0, 2)}'s answer`, "thinking");
    const b = document.querySelector(`[data-offer="${donor}>${recipient}"]`);
    if (b) await p.press(b, { real: false });
    else await p.to("#ex-loops", { at: "top" });
  });
}

export function replanMoves() {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("loops");
    p.say("Re-planning", "thinking");
    await p.press("#replan", { real: false });
  });
}

export function proposeMoves(loopKey) {
  return pilot.run(async (p) => {
    if (!p.live) return;
    await p.launch();
    await p.open("loops");
    await sleep(350);
    p.say("Your turn to confirm", "point");
    const b = document.querySelector(`[data-propose="${loopKey}"]`);
    if (b) await p.press(b, { real: false });
  });
}
