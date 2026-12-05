import { useState, type CSSProperties } from "react";

import type { Palette } from "../../theme/tokens";
import { FieldRow } from "../work/controls";

export function RoadRow({
  points,
  travel,
  addresses,
  colors,
  style,
  onChange,
}: {
  points: string[];
  travel: number | null;
  addresses: readonly string[];
  colors: Palette;
  style: CSSProperties;
  onChange: (next: { points: string[]; travel: number | null }) => void;
}) {
  const [address, setAddress] = useState(points[0] ?? "");
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  const [active, setActive] = useState(0);
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const showAddressLabel = address.length === 0 && !focused;
  const query = address.trim().toLocaleLowerCase("ru");
  const matches = query
    ? addresses.filter((item) => item.toLocaleLowerCase("ru").includes(query)).slice(0, 8)
    : [];
  const open = focused && !closed && matches.length > 0;
  const pick = matches[Math.min(active, Math.max(matches.length - 1, 0))];

  function emit(nextAddress: string, nextTravel: number | null) {
    const text = nextAddress.trim();
    onChange({ points: text ? [text] : [], travel: nextTravel });
  }

  function choose(next: string) {
    setAddress(next);
    setClosed(false);
    setActive(0);
    emit(next, travel);
  }

  if (travel == null) return null;

  return (
    <>
      <FieldRow icon="location_on" color={colors.text} top>
        <div
          className="field-shell"
          style={
            {
              "--field-h": typeof style.height === "number" ? `${style.height}px` : "40px",
              "--field-hint": colors.text,
              "--field-label-size": `${Math.max(12, fontSize - 1)}px`,
              position: "relative",
              width: "100%",
            } as CSSProperties
          }
        >
          {showAddressLabel ? <span className="field-shell-label">Адрес</span> : null}
          <input
            className="ah-select"
            aria-label="Адрес"
            aria-expanded={open}
            role="combobox"
            value={address}
            style={{ ...style, paddingLeft: showAddressLabel ? Math.ceil(5 * fontSize * 0.62) + 16 : 8 }}
            onFocus={() => {
              setFocused(true);
              setClosed(false);
            }}
            onChange={(event) => {
              setAddress(event.target.value);
              setClosed(false);
              setActive(0);
            }}
            onBlur={() => {
              setFocused(false);
              emit(address, travel);
            }}
            onKeyDown={(event) => {
              if (!open || !pick) return;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                event.stopPropagation();
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActive((index) => (index + step + matches.length) % matches.length);
              } else if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                choose(pick);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setClosed(true);
              }
            }}
          />
          {open ? (
            <div
              role="listbox"
              aria-label="Подсказки адресов"
              className="choice-menu suggest-menu"
              style={{
                background: colors.surface,
                border: `1px solid ${colors.frame}`,
                color: colors.text,
              }}
            >
              {matches.map((item, index) => (
                <button
                  key={item}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className="choice-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(item)}
                >
                  <span>{item}</span>
                  <span className="material-symbols-outlined choice-check" aria-hidden="true">
                    {index === active ? "check" : ""}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </FieldRow>
    </>
  );
}
