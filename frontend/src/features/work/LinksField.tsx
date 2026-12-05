import { useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import type { Palette } from "../../theme/tokens";
import { commitLinkEntry, linkChips, openLink, placeText, shortLink, type LinkChip } from "../../shared/links";
import { ServiceMark } from "../../shared/serviceMark";

const HOVER_MS = 700;

export function LinksField({
  links,
  entry,
  title,
  description,
  domain,
  place = "",
  colors,
  fontSize,
  onChange,
}: {
  links: string[];
  entry: string;
  title?: string | null;
  description?: string | null;
  domain?: string | null;
  place?: string;
  colors: Palette;
  fontSize: number;
  onChange: (links: string[], entry: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [tip, setTip] = useState<{ url: string; top: number; left: number } | null>(null);
  const timer = useRef<number | null>(null);
  const room = place.trim();
  const chips = linkChips({ title, description, links, domain, place: room });
  const rest = placeText(room, chips.map((chip) => chip.url));
  const restIsUrl = /^https?:\/\//i.test(rest);
  const showLabel = chips.length === 0 && entry === "" && !focused && rest === "";

  function clearTip() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setTip(null);
  }

  function armTip(chip: LinkChip, node: HTMLElement) {
    clearTip();
    timer.current = window.setTimeout(() => {
      const rect = node.getBoundingClientRect();
      const left = Math.min(rect.left, window.innerWidth - 280);
      setTip({ url: chip.url, top: rect.bottom + 4, left: Math.max(8, left) });
    }, HOVER_MS);
  }

  function blurEntry() {
    const next = commitLinkEntry(links, entry);
    onChange(next.links, next.entry);
  }

  const inputStyle: CSSProperties = {
    flex: 1,
    minWidth: "8ch",
    height: fontSize + 16,
    margin: 0,
    padding: 0,
    border: 0,
    outline: "none",
    background: "transparent",
    color: colors.text,
    fontSize,
    fontFamily: "Roboto, sans-serif",
  };

  return (
    <div style={{ position: "relative", minHeight: fontSize + 16 }} onMouseLeave={clearTip}>
      {showLabel ? (
        <span
          style={{
            position: "absolute",
            left: 0,
            top: 8,
            color: colors.frame,
            fontSize,
            fontFamily: "Roboto, sans-serif",
            pointerEvents: "none",
          }}
        >
          Ссылки
        </span>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {rest ? (
          restIsUrl ? (
            <button type="button" className="link-chip-open" aria-label={rest} onClick={() => openLink(rest)}>
              {shortLink(rest)}
            </button>
          ) : (
            <span style={{ color: colors.text, fontSize, fontFamily: "Roboto, sans-serif" }}>{rest}</span>
          )
        ) : null}
        {chips.map((chip) => (
          <span
            key={chip.url}
            className="link-chip"
            onMouseEnter={(event) => armTip(chip, event.currentTarget)}
            onMouseLeave={clearTip}
          >
            <button
              type="button"
              className="link-chip-open"
              aria-label={chip.url}
              onClick={() => openLink(chip.url)}
            >
              {chip.kind === "text" ? (
                shortLink(chip.url)
              ) : (
                <ServiceMark kind={chip.kind} />
              )}
            </button>
            {chip.stored ? (
              <button
                type="button"
                className="link-chip-remove"
                aria-label="Убрать ссылку"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onChange(links.filter((url) => url !== chip.url), entry)}
              >
                ×
              </button>
            ) : null}
          </span>
        ))}
        <input
          aria-label="Ссылки"
          value={entry}
          style={inputStyle}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            blurEntry();
          }}
          onChange={(event) => onChange(links, event.target.value)}
        />
      </div>
      {tip
        ? createPortal(
            <div
              className="link-tip"
              style={{
                top: tip.top,
                left: tip.left,
                background: colors.surface,
                color: colors.text,
                border: `1px solid ${colors.frame}`,
              }}
            >
              {tip.url}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
