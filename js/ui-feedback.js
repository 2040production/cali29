(() => {
  "use strict";
  const ensureStack = () => {
    let stack = document.querySelector(".cali-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "cali-toast-stack";
      stack.setAttribute("aria-live", "polite");
      stack.setAttribute("aria-atomic", "false");
      document.body.appendChild(stack);
    }
    return stack;
  };

  window.caliToast = (message, type = "info", duration = 4200) => {
    if (!document.body) return;
    const toast = document.createElement("div");
    toast.className = "cali-toast";
    toast.dataset.type = type;
    const text = document.createElement("span");
    text.textContent = String(message ?? "");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "cali-toast-close";
    close.setAttribute("aria-label", "Fermer la notification");
    close.textContent = "×";
    close.addEventListener("click", () => toast.remove());
    toast.append(text, close);
    ensureStack().appendChild(toast);
    window.setTimeout(() => toast.remove(), duration);
  };

  window.caliAlert = (message, options = {}) => new Promise(resolve => {
    const previousFocus = document.activeElement;
    const backdrop = document.createElement("div");
    backdrop.className = "cali-dialog-backdrop";
    const dialog = document.createElement("section");
    dialog.className = "cali-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    const heading = document.createElement("h2");
    heading.id = "cali-alert-title";
    heading.textContent = options.title || "Information";
    dialog.setAttribute("aria-labelledby", heading.id);
    const body = document.createElement("p");
    body.textContent = String(message ?? "");
    const actions = document.createElement("div");
    actions.className = "cali-dialog-actions";
    const close = document.createElement("button");
    close.type = "button";
    close.dataset.primary = "true";
    close.textContent = "Compris";
    actions.appendChild(close);
    dialog.append(heading, body, actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const finish = () => {
      backdrop.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
      resolve();
    };
    close.addEventListener("click", finish);
    backdrop.addEventListener("click", event => { if (event.target === backdrop) finish(); });
    backdrop.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(); }
      if (event.key === "Tab") { event.preventDefault(); close.focus(); }
    });
    close.focus();
  });

  window.caliConfirm = (message, options = {}) => new Promise(resolve => {
    const previousFocus = document.activeElement;
    const backdrop = document.createElement("div");
    backdrop.className = "cali-dialog-backdrop";
    const dialog = document.createElement("section");
    dialog.className = "cali-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    const heading = document.createElement("h2");
    heading.textContent = options.title || "Confirmer l’action";
    const body = document.createElement("p");
    body.textContent = String(message ?? "");
    const actions = document.createElement("div");
    actions.className = "cali-dialog-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = options.cancelLabel || "Annuler";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.dataset.primary = "true";
    accept.textContent = options.confirmLabel || "Confirmer";
    actions.append(cancel, accept);
    dialog.append(heading, body, actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    const finish = value => {
      backdrop.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
      resolve(value);
    };
    cancel.addEventListener("click", () => finish(false));
    accept.addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", event => { if (event.target === backdrop) finish(false); });
    const onKey = event => {
      if (event.key === "Escape") { event.preventDefault(); finish(false); }
    };
    backdrop.addEventListener("keydown", onKey);
    backdrop.addEventListener("keydown", event => {
      if (event.key !== "Tab") return;
      const buttons = [...dialog.querySelectorAll("button:not(:disabled)")];
      if (buttons.length < 2) return;
      if (event.shiftKey && document.activeElement === buttons[0]) {
        event.preventDefault(); buttons[buttons.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
        event.preventDefault(); buttons[0].focus();
      }
    });
    cancel.focus();
  });
})();
