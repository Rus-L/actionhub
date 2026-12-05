import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { Palette } from "../../theme/tokens";
import { MINUTE_SPAN_MAX, minuteLabel, minuteOptions } from "./minuteLabel";
import { placeStepMenu } from "./placeStepMenu";
import { SideCar } from "./SideCar";

type Slot = "travel" | "before" | "after";
type Menu = { kind: "add" } | { kind: "pick"; slot: Slot };

const NAME: Record<Slot, string> = {
  travel: "Время на дорогу",
  before: "Буфер до",
  after: "Буфер после",
};

export function BufferControls({
  before,
  after,
  travel,
  colors,
  fontSize,
  onChange,
  onTravel,
}: {
  before: number | null;
  after: number | null;
  travel?: number | null;
  colors: Palette;
  fontSize: number;
  onChange: (before: number | null, after: number | null) => void;
  onTravel?: (travel: number | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [box, setBox] = useState<ReturnType<typeof placeStepMenu> | null>(null);
  const slots: Slot[] = onTravel ? ["travel", "before", "after"] : ["before", "after"];
  const minutes = (slot: Slot) => (slot === "travel" ? (travel ?? null) : slot === "before" ? before : after);
  const filled = slots.filter((slot) => minutes(slot) != null);
  const missing = slots.filter((slot) => minutes(slot) == null);

  useEffect(() => {
    if (!menu) return;
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      setBox(
        placeStepMenu({
          fieldTop: rect.top,
          fieldBottom: rect.bottom,
          fieldLeft: rect.left,
          menuWidth: 200,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
      );
    };
    place();
    const close = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (root.current?.contains(target) || pop.current?.contains(target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(null);
    };
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menu]);

  function open(next: Menu, element: HTMLElement) {
    anchor.current = element;
    setMenu(next);
  }

  function apply(slot: Slot, value: string) {
    const picked = value ? Number(value) : null;
    if (slot === "travel") onTravel?.(picked);
    else onChange(slot === "before" ? picked : before, slot === "after" ? picked : after);
    setMenu(null);
  }

  const picking = menu?.kind === "pick" ? menu.slot : null;
  const options = picking
    ? [{ value: "", label: "Нет" }, ...minuteOptions(MINUTE_SPAN_MAX, minutes(picking))]
    : [];

  return (
    <div
      ref={root}
      className="when-extras buffer-stack"
      onKeyDown={(event) => event.stopPropagation()}
      style={{ color: colors.text, fontSize, fontFamily: "Roboto, sans-serif" }}
    >
      {filled.map((slot) => (
        <button
          key={slot}
          type="button"
          className="buffer-line"
          aria-label={NAME[slot]}
          aria-expanded={picking === slot}
          onClick={(event) => open({ kind: "pick", slot }, event.currentTarget)}
        >
          <SlotIcon slot={slot} />
          {minuteLabel(minutes(slot) ?? 0)}
        </button>
      ))}
      {missing.length > 0 ? (
        <button
          type="button"
          className="when-plus"
          aria-label="Добавить время"
          aria-expanded={menu?.kind === "add" || (menu?.kind === "pick" && missing.includes(menu.slot))}
          onClick={(event) => {
            if (menu) {
              setMenu(null);
              return;
            }
            open({ kind: "add" }, event.currentTarget);
          }}
        >
          +
        </button>
      ) : null}
      {menu && box
        ? createPortal(
            <div
              ref={pop}
              className="choice-menu"
              role="listbox"
              aria-label={menu.kind === "add" ? "Добавить время" : NAME[menu.slot]}
              onWheel={(event) => event.stopPropagation()}
              style={{
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                maxHeight: box.maxHeight,
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
                fontSize,
                fontFamily: "Roboto, sans-serif",
              }}
            >
              {menu.kind === "pick" ? <div className="buffer-menu-caption">{NAME[menu.slot]}</div> : null}
              {menu.kind === "add"
                ? missing.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className="choice-option"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setMenu({ kind: "pick", slot })}
                    >
                      <span>{NAME[slot]}</span>
                    </button>
                  ))
                : options.map((option) => (
                    <button
                      key={option.value || "empty"}
                      type="button"
                      role="option"
                      className="choice-option"
                      aria-selected={option.value === (minutes(menu.slot) == null ? "" : String(minutes(menu.slot)))}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => apply(menu.slot, option.value)}
                    >
                      <span>{option.label}</span>
                      <span className="material-symbols-outlined choice-check" aria-hidden="true">
                        {option.value === (minutes(menu.slot) == null ? "" : String(minutes(menu.slot))) ? "check" : ""}
                      </span>
                    </button>
                  ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function SlotIcon({ slot }: { slot: Slot }) {
  if (slot === "travel") {
    return (
      <span className="buffer-line-icon" aria-hidden="true">
        <SideCar size={18} stroke={1.5} />
      </span>
    );
  }
  return (
    <span className="material-symbols-outlined buffer-line-icon" aria-hidden="true">
      {slot === "before" ? "arrow_upward" : "arrow_downward"}
    </span>
  );
}
