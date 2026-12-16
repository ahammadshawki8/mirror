// Small interaction pieces: toasts, tooltips, count-up numerals, command palette.

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function toast(message, kind = "") {
  const box = document.getElementById("toasts");
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  const dot = document.createElement("span");
  dot.className = "dot";
  const text = document.createElement("span");
  text.textContent = message;
  t.append(dot, text);
  box.append(t);
  setTimeout(() => {
    t.classList.add("leaving");
    t.addEventListener("animationend", () => t.remove(), { once: true });
  }, 3600);
}

export function countUp(el, to, { duration = 900 } = {}) {
  const from = Number(el.dataset.value || 0);
  el.dataset.value = String(to);
  const node = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : el.insertBefore(document.createTextNode(""), el.firstChild);
  if (reduced() || from === to) {
    node.textContent = String(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / duration);
    const e = 1 - Math.pow(1 - k, 3);
    node.textContent = String(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function initTooltips() {
  const tip = document.getElementById("tip");
  const show = (e) => {
    const el = e.target.closest?.("[data-tip]");
    if (!el) return;
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const w = Math.min(280, tip.offsetWidth);
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - tip.offsetHeight - 8 : r.bottom + 8}px`;
  };
  const hide = (e) => {
    if (e.target.closest?.("[data-tip]")) tip.hidden = true;
  };
  document.addEventListener("mouseover", show);
  document.addEventListener("mouseout", hide);
  document.addEventListener("focusin", show);
  document.addEventListener("focusout", hide);
}

/**
 * A command palette. commands: [{group, label, icon, kbd, run}].
 */
export function initPalette(getCommands) {
  const dlg = document.getElementById("palette");
  const input = document.getElementById("palette-input");
  const list = document.getElementById("palette-list");
  let items = [];
  let index = 0;

  const render = () => {
    const q = input.value.trim().toLowerCase();
    items = getCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || (c.group || "").toLowerCase().includes(q));
    index = Math.min(index, Math.max(0, items.length - 1));
    list.replaceChildren();
    let group = null;
    items.forEach((c, i) => {
      if (c.group !== group) {
        group = c.group;
        const g = document.createElement("li");
        g.className = "group";
        g.textContent = group;
        list.append(g);
      }
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === index));
      li.innerHTML = `<svg class="icon"><use href="#${c.icon || "i-chevron"}"/></svg><span></span>${c.kbd ? `<kbd>${c.kbd}</kbd>` : ""}`;
      li.querySelector("span").textContent = c.label;
      li.addEventListener("mousemove", () => {
        if (index !== i) {
          index = i;
          render();
        }
      });
      li.addEventListener("click", () => run(i));
      list.append(li);
    });
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "group";
      li.textContent = "No command matches";
      list.append(li);
    }
  };
  const run = (i) => {
    const c = items[i];
    if (!c) return;
    dlg.close();
    c.run();
  };
  const open = () => {
    input.value = "";
    index = 0;
    render();
    dlg.showModal();
    input.focus();
  };
  input.addEventListener("input", () => {
    index = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { index = Math.min(items.length - 1, index + 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { index = Math.max(0, index - 1); render(); e.preventDefault(); }
    else if (e.key === "Enter") { run(index); e.preventDefault(); }
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  return { open };
}
