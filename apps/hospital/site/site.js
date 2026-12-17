// Mounts the reference runtime in the desk's assistant panel and owns the
// confirmation dialog for irreversible actions. Adapted from the agentify-website
// skill's template (Apache-2.0); see runtime/LICENSE.txt.
import { App } from "./app.js";
import { initVoice } from "./js/voice.js";
import { createKip, kipDataUrl } from "./js/kip.js";
import { registerMoves } from "./js/pilot.js";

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
    "Hi, I'm Kip. I read lab reports with the names removed, fill in the check, and register the pair once you confirm. Load a report on New pair, then ask me to read it.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const kip = createKip({ size: 38, mood: "idle" });
    AssistantMount.kip = kip;
    document.querySelector("#dock-kip")?.replaceChildren(kip);
    document.querySelector("#agent-app")?.style.setProperty("--kip-img", `url("${kipDataUrl()}")`);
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
      AssistantMount.wireDock(booted.engine);
      return booted.engine;
    } catch (error) {
      status.textContent = "Offline";
      status.className = "dock-dot off";
      status.dataset.tip = "Kip could not start";
      AssistantMount.kip?.setMood("sleep");
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine = AssistantMount.engine) {
    return !!engine && !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  /** Header dot, settings gear and new-chat button; key notices arrive as chat messages, not banners. */
  static wireDock(engine) {
    const status = document.querySelector("#assistant-status");
    const settings = document.querySelector(".assistant-settings");
    const gear = document.querySelector("#dock-settings");
    const msgs = document.querySelector("#ns-msgs");
    const refresh = () => {
      const needs = AssistantMount.needsKey(engine);
      status.textContent = needs ? "Needs a model key" : "Ready";
      status.className = `dock-dot ${needs ? "key" : "ready"}`;
      status.dataset.tip = needs ? "Connect an AI model in settings to start" : "Connected to your AI model";
      AssistantMount.kip?.setMood(needs ? "concerned" : "idle");
      return needs;
    };
    const setOpen = (open) => {
      settings.open = open;
      gear.setAttribute("aria-expanded", String(open));
      if (!open) { refresh(); document.querySelector("#ns-input")?.focus(); }
    };
    settings.open = false; // the runtime opens it when no key is set; the chat stays in view instead
    settings.addEventListener("toggle", () => { gear.setAttribute("aria-expanded", String(settings.open)); if (!settings.open) refresh(); });
    gear.addEventListener("click", () => setOpen(!settings.open));
    document.querySelector("#dock-newchat").addEventListener("click", () => {
      const own = document.querySelector("#ns-newchat");
      if (own && !own.disabled) own.click();
    });

    const notice = () => {
      const card = document.createElement("div");
      card.className = "ns-msg bot dock-notice";
      card.innerHTML = `<p>Connect an AI model first. Your key stays in this browser.</p><button type="button" class="btn sm primary">Open settings</button>`;
      card.querySelector("button").addEventListener("click", () => setOpen(true));
      return card;
    };
    const first = msgs?.querySelector(".ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
    AssistantMount.kip?.setMood("wave", 2200);
    setTimeout(() => { if (refresh() && msgs) msgs.append(notice()); }, 1600);
    const kip = AssistantMount.kip;
    const bar = document.querySelector("#agent-app .ns-inputbar");
    if (bar && kip) {
      new MutationObserver(() => {
        if (bar.classList.contains("listening")) kip.setMood("listening", 60000);
        else if (bar.dataset.turnActive === "true") kip.setMood("thinking", 120000);
        else if (["listening", "thinking"].includes(kip.dataset.mood)) { kip.settle(); refresh(); }
      }).observe(bar, { attributes: true, attributeFilter: ["class", "data-turn-active"] });
    }
    window.addEventListener("kip", (e) => kip?.setMood(e.detail.mood, e.detail.ms));

    // asking before a model is connected gets the same notice, in the conversation
    const block = (e) => {
      if (!refresh()) return;
      if (e.type === "keydown" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      msgs?.append(notice());
      AssistantMount.kip?.setMood("concerned", 2400);
      msgs?.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" });
    };
    document.querySelector("#ns-send")?.addEventListener("click", block, true);
    document.querySelector("#ns-input")?.addEventListener("keydown", block, true);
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
    await registerMoves();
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
