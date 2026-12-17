// Mounts the reference runtime in the desk's assistant panel and owns the
// confirmation dialog for irreversible actions. Adapted from the agentify-website
// skill's template (Apache-2.0); see runtime/LICENSE.txt.
import { App } from "./app.js";
import { initVoice } from "./js/voice.js";

const DIALOGS = {
  register_pair: {
    title: "Register this pair with the exchange?",
    sentence: "The pair joins this hospital's pool. Names stay on this hospital's server; other hospitals only ever see the pair's token and the results of private checks.",
    confirm: "Register the pair",
    decline: "Not yet",
  },
};

export class AssistantMount {
  static GREETING =
    "I read lab reports with the names already removed, fill the check form for you, and register the pair once you confirm. Paste a report and the two names, or press Load today's report, then ask me to read it.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      initVoice(document.querySelector("#agent-app"));
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = !booted.engine.mockLLM && !booted.engine.publisherFundedLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      status.textContent = needsKey ? "Needs a model key" : "Ready";
      status.className = `dock-chip ${needsKey ? "key" : "ready"}`;
      const settings = document.querySelector(".assistant-settings");
      document.querySelector("#assistant")?.classList.toggle("needs-key", needsKey);
      if (settings) settings.open = false; // the chat stays in view; the coral bar under it opens the key setup
      status.onclick = () => { if (settings) settings.open = !settings.open; };
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      status.textContent = "Offline";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /** Confirms this page's irreversible actions with its own dialog; anything else gets the runtime's. */
  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${DIALOGS[item.action].confirm}" needs its own confirmation, so ask for it on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin && Object.hasOwn(DIALOGS, items[0].action);
    if (!own) return AssistantMount.defaultReview(items);
    const content = dialogContent(items[0]);
    if (content.refusal) throw new Error(content.refusal);
    const ok = await openDialog(content);
    keepFocusInChat();
    return ok;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card?.querySelector(".ns-consent-title");
    if (title) {
      card.setAttribute("role", "group");
      card.setAttribute("aria-label", title.textContent);
      title.tabIndex = -1;
      title.focus();
    }
    const decision = await answer;
    keepFocusInChat();
    return decision;
  }
}

function dialogContent(item) {
  const words = DIALOGS[item.action];
  const exact = `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`;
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

/** A confirmation for the page's own irreversible buttons, such as withdrawing a pair. */
export function confirmAction({ title, sentence, details = {}, confirm, decline, exact = "" }) {
  return openDialog({ title, sentence, details, confirm, decline, exact });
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

function openDialog(content) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "review";
    dialog.setAttribute("aria-labelledby", "review-dialog-title");
    const h = document.createElement("h2");
    h.id = "review-dialog-title";
    h.textContent = content.title;
    h.tabIndex = -1;
    h.autofocus = true;
    const p = document.createElement("p");
    p.textContent = content.sentence;
    const body = document.createElement("div");
    body.className = "d-body";
    body.append(h, p);
    dialog.append(body);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const dl = document.createElement("dl");
      for (const [k, v] of entries) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = String(v);
        dl.append(dt, dd);
      }
      body.append(dl);
    }
    const exact = document.createElement("details");
    const sum = document.createElement("summary");
    sum.textContent = "Technical details";
    const pre = document.createElement("pre");
    pre.textContent = content.exact;
    exact.append(sum, pre);
    if (!entries.length) exact.open = true;
    body.append(exact);
    const actions = document.createElement("div");
    actions.className = "actions";
    const yes = document.createElement("button");
    yes.className = "btn commit";
    yes.textContent = content.confirm;
    yes.addEventListener("click", () => dialog.close("confirm"));
    const no = document.createElement("button");
    no.className = "btn ghost";
    no.textContent = content.decline;
    no.addEventListener("click", () => dialog.close("decline"));
    actions.append(no, yes);
    dialog.append(actions);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

function keepFocusInChat() {
  if (document.activeElement === document.body || document.activeElement === null) {
    document.querySelector("#ns-input")?.focus();
  }
}

if (typeof window !== "undefined" && !window.__mirrorAssistant) {
  window.__mirrorAssistant = true;
  await AssistantMount.start();
}
