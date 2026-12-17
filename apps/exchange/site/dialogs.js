// The Exchange's own confirmation for proposing a loop, its greeting, and what Kip
// acts out before the dialog.
import { App } from "./app.js";
import { openDialog } from "./js/dialog.js";
import { proposeMoves } from "./exchange-moves.js";

export const GREETING =
  "Hi, I'm Kip, the Exchange coordinator. I read each round, ask the receiving hospitals' policy desks to pre-screen offers, re-plan around declines and propose loops. Run a round, then ask me to pre-screen the top loop.";

export const DIALOGS = {
  propose_loop: {
    title: "Propose this loop to its hospitals?",
    sentence: "Each hospital in the loop gets the proposal and answers on its own site. The loop goes ahead only if every hospital confirms; one decline, or the deadline, releases it.",
    confirm: "Propose the loop",
    decline: "Not yet",
  },
};

export async function beforeDialog(item) {
  if (item.action === "propose_loop") await proposeMoves(item.arguments?.loopKey);
}

export function dialogContent(item) {
  const words = DIALOGS[item.action];
  const exact = `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`;
  const { round, loopKey } = item.arguments || {};
  const c = App.page.checkPropose(round, loopKey);
  if (!c.ok) return { ...words, refusal: c.reason, details: {}, exact };
  return {
    ...words,
    exact,
    details: {
      Round: round,
      Loop: loopKey,
      Transplants: String(loopKey.slice(2).split(",").length),
      Hospitals: c.hospitals.join(", "),
      Deadline: "12 hours from now",
    },
  };
}

/** The confirmation used by the page's own Propose button too. */
export async function confirmPropose(round, loopKey) {
  const content = dialogContent({ action: "propose_loop", origin: location.origin, effect: "irreversible", arguments: { round, loopKey } });
  if (content.refusal) {
    const { toast } = await import("./js/ui.js");
    toast(content.refusal, "breaks");
    return false;
  }
  return openDialog(content);
}
