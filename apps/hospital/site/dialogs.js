// This site's own confirmations for Kip's irreversible actions and the page's buttons,
// its greeting, and what Kip acts out on screen before each dialog.
import { App } from "./app.js";
import { openDialog } from "./js/dialog.js";
import { registerMoves, voteMoves } from "./js/pilot.js";

export const GREETING =
  "Hi, I'm Kip. I read lab reports with the names removed, fill in the check, and register the pair once you confirm. Load a report on New pair, then ask me to read it.";

export const DIALOGS = {
  confirm_exchange: {
    title: "Send this hospital's answer on the loop?",
    sentence: "The answer goes to the MIRROR Exchange, signed with this hospital's key, and it is final. The loop goes ahead only if every hospital confirms; one decline releases it for everyone.",
    confirm: "Send the answer",
    decline: "Not yet",
  },
  register_pair: {
    title: "Register this pair with the exchange?",
    sentence: "The pair joins this hospital's pool. Names stay on this hospital's server; other hospitals only ever see the pair's token and the results of private checks.",
    confirm: "Register the pair",
    decline: "Not yet",
  },
};

/** Kip points at the button the dialog stands for, before it opens. */
export async function beforeDialog(item) {
  if (item.action === "register_pair") await registerMoves();
  else if (item.action === "confirm_exchange") await voteMoves(item.arguments?.proposal, item.arguments?.vote);
}

export function dialogContent(item) {
  const words = DIALOGS[item.action];
  const exact = `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`;
  if (item.action === "confirm_exchange") {
    const { proposal: id, vote } = item.arguments || {};
    const c = App.page.checkVote(id, vote);
    if (!c.ok) return { ...words, refusal: c.reason, details: {}, exact };
    const p = c.proposal;
    return {
      ...words,
      title: vote === "yes" ? "Confirm this loop for your hospital?" : "Decline this loop?",
      confirm: vote === "yes" ? "Confirm the loop" : "Decline the loop",
      exact,
      details: {
        Loop: `${p.size} transplants across ${p.hospitals.join(", ")}`,
        "Your pairs": p.mineDetail.map((m) => m.names ? `${m.token} (${m.names})` : m.token).join(", "),
        "Answers so far": p.hospitals.map((h) => `${h}: ${p.answers[h] || "waiting"}`).join(", "),
        "Your answer": vote === "yes" ? "Yes, confirm" : "No, decline",
      },
    };
  }
  if (item.action !== "register_pair") return { ...words, details: {}, exact };
  const c = App.page.checkRegister(item.arguments?.expectedVersion);
  if (!c.ok) return { ...words, refusal: c.reason, details: {}, exact };
  return {
    ...words,
    exact,
    details: {
      Recipient: `${c.recipientName}, group ${c.summary.recipient.bloodGroup}`,
      "Recipient's unacceptable antigens": c.summary.recipient.unacceptable.join(", ") || "None",
      Donor: `${c.donorName} (${c.relation}), group ${c.summary.donor.bloodGroup}, age ${c.summary.donor.age}`,
      "Donor's antigens": c.summary.donor.antigens.join(", "),
    },
  };
}

/** The confirmation used by the page's own Confirm and Decline buttons on a loop. */
export async function confirmExchange(proposal, vote) {
  const content = dialogContent({ action: "confirm_exchange", origin: location.origin, effect: "irreversible", arguments: { proposal, vote } });
  if (content.refusal) {
    const { toast } = await import("./js/ui.js");
    toast(content.refusal, "breaks");
    return false;
  }
  return openDialog(content);
}

/** The confirmation used by the page's own Register button too. */
export async function confirmRegister(version) {
  const content = dialogContent({ action: "register_pair", origin: location.origin, effect: "irreversible", arguments: { expectedVersion: version } });
  if (content.refusal) {
    const v = document.querySelector("#verdict");
    v.textContent = content.refusal;
    v.className = "verdict breaks";
    return false;
  }
  return openDialog(content);
}
