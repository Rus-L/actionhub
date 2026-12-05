import { palette } from "../../theme/tokens";

let closeCurrent: ((accepted: boolean) => void) | null = null;

export function confirmDelete(question: string): Promise<boolean> {
  closeCurrent?.(false);
  const colors = palette(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const layer = document.createElement("div");
  layer.className = "confirm-layer";
  const dialog = document.createElement("div");
  dialog.className = "confirm-dialog";
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", question);
  dialog.style.background = colors.surface;
  dialog.style.color = colors.text;
  dialog.style.border = `1px solid ${colors.frame}`;

  const text = document.createElement("p");
  text.className = "confirm-question";
  text.textContent = question;

  const actions = document.createElement("div");
  actions.className = "confirm-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "confirm-cancel";
  cancel.textContent = "Отмена";
  cancel.style.color = colors.text;
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "confirm-ok";
  ok.textContent = "Удалить";
  ok.style.color = colors.danger;

  let settled = false;
  let resolve: (accepted: boolean) => void = () => undefined;
  let onKey: (event: KeyboardEvent) => void = () => undefined;
  const pending = new Promise<boolean>((done) => {
    resolve = done;
  });
  const finish = (accepted: boolean) => {
    if (settled) return;
    settled = true;
    if (closeCurrent === finish) closeCurrent = null;
    document.removeEventListener("keydown", onKey, true);
    layer.remove();
    resolve(accepted);
  };
  onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
  };
  closeCurrent = finish;
  cancel.addEventListener("click", () => finish(false));
  ok.addEventListener("click", () => finish(true));
  layer.addEventListener("pointerdown", (event) => {
    if (event.target === layer) finish(false);
  });
  document.addEventListener("keydown", onKey, true);
  actions.append(cancel, ok);
  dialog.append(text, actions);
  layer.append(dialog);
  document.body.append(layer);
  cancel.focus();
  return pending;
}
