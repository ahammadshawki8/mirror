// The page's own confirmation dialog for irreversible actions, shared by every MIRROR site.

export function openDialog(content) {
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

export function keepFocusInChat() {
  if (document.activeElement === document.body || document.activeElement === null) {
    document.querySelector("#ns-input")?.focus();
  }
}

/** A confirmation for the page's own irreversible buttons, such as withdrawing a pair. */
export function confirmAction({ title, sentence, details = {}, confirm, decline, exact = "" }) {
  return openDialog({ title, sentence, details, confirm, decline, exact });
}
