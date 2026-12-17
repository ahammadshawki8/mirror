// Speak a request to the assistant. Uses the browser's speech recognition, on the
// device when the browser offers it; the words land in the chat box and are sent
// when the speaker stops. Hidden when the browser has no speech recognition.

import { toast } from "./ui.js";

export function initVoice(root) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const bar = root.querySelector(".ns-inputbar");
  const input = root.querySelector("#ns-input");
  const send = root.querySelector("#ns-send");
  if (!SR || !bar || !input || !send) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ns-mic";
  btn.setAttribute("aria-label", "Speak a request");
  btn.setAttribute("aria-pressed", "false");
  btn.dataset.tip = "Speak a request";
  btn.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-mic"/></svg><span class="mic-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
  bar.insertBefore(btn, send);

  let rec = null;
  let placeholder = "";
  const stop = () => {
    if (!rec) return;
    rec = null;
    btn.classList.remove("listening");
    bar.classList.remove("listening");
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Speak a request");
    input.placeholder = placeholder;
  };

  btn.addEventListener("click", async () => {
    if (rec) {
      rec.stop();
      return;
    }
    const r = new SR();
    rec = r;
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.continuous = false;
    try {
      if ("processLocally" in r && typeof SR.available === "function") {
        const where = await SR.available({ langs: [r.lang], processLocally: true });
        if (where === "available") r.processLocally = true;
      }
    } catch {
      // the browser's default recogniser is used
    }
    const before = input.value.trim();
    let sent = false;
    r.onresult = (e) => {
      let text = "";
      let final = false;
      for (const res of e.results) {
        text += res[0].transcript;
        if (res.isFinal) final = true;
      }
      input.value = [before, text.trim()].filter(Boolean).join(" ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (final && !sent && input.value.trim()) {
        sent = true;
        stop();
        send.click();
      }
    };
    r.onerror = (e) => {
      stop();
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Allow the microphone to speak a request", "warn");
      else if (e.error === "no-speech") toast("No speech heard. Try again.", "warn");
      else if (e.error !== "aborted") toast("Voice input is not available here", "warn");
    };
    r.onend = stop;
    placeholder = input.placeholder;
    input.placeholder = "Listening...";
    btn.classList.add("listening");
    bar.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    btn.setAttribute("aria-label", "Stop listening");
    try {
      r.start();
    } catch {
      stop();
    }
  });
}
