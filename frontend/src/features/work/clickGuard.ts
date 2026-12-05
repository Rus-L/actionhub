function holds(host: EventTarget, item: EventTarget): boolean {
  if (!("contains" in host) || typeof host.contains !== "function") return false;
  return host.contains(item as Node);
}

/** A click opens a card only when the press started on that same element. */
export function clickFromPress(down: EventTarget | null, click: EventTarget | null): boolean {
  if (!down || !click) return false;
  return down === click || holds(down, click) || holds(click, down);
}

let downTarget: EventTarget | null = null;

export function installClickGuard(): () => void {
  const remember = (event: PointerEvent) => {
    downTarget = event.target;
  };
  const keepExplicit = (event: MouseEvent) => {
    if (event.detail === 0) return;
    if (clickFromPress(downTarget, event.target)) {
      downTarget = null;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("pointerdown", remember, true);
  document.addEventListener("click", keepExplicit, true);
  return () => {
    document.removeEventListener("pointerdown", remember, true);
    document.removeEventListener("click", keepExplicit, true);
  };
}
