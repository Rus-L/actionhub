import { useEffect, useState, type CSSProperties } from "react";

import { ApiError } from "../../api/client";
import { listNoteLinkChoices, type NoteLinkChoice } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { connectNote, disconnectNote, subscribeNoteLinks, type NoteLinkChange } from "./noteLinks";

function matchingTitles<T extends { title: string }>(value: string, rows: readonly T[]): T[] {
  const query = value.trim().toLocaleLowerCase("ru");
  if (!query) return [];
  return rows.filter((row) => row.title.toLocaleLowerCase("ru").includes(query)).slice(0, 8);
}

export type LinkedItem = {
  id: string;
  title: string;
  type: "note" | "task" | "event";
  starts_at?: string | null;
};

function kindIcon(type: string): string | null {
  if (type === "task") return "checklist";
  if (type === "event") return "event";
  return null;
}

function apply(items: LinkedItem[], change: NoteLinkChange, side: "note" | "object"): LinkedItem[] {
  const id = side === "note" ? change.noteId : change.objectId;
  const title = side === "note" ? change.noteTitle : change.objectTitle;
  const type: LinkedItem["type"] = side === "note" ? "note" : change.objectType;
  if (!change.added) return items.filter((item) => item.id !== id);
  if (items.some((item) => item.id === id)) return items;
  return [...items, { id, title, type, starts_at: side === "object" ? change.startsAt : null }].sort((left, right) =>
    left.title.localeCompare(right.title, "ru"),
  );
}

export function NoteLinksField({
  ownerId,
  ownerKind,
  items,
  colors,
  fontSize,
  onOpen,
  onError,
}: {
  ownerId: string | null;
  ownerKind: "task" | "event" | "note";
  items: readonly LinkedItem[];
  colors: Palette;
  fontSize: number;
  onOpen: (item: LinkedItem, anchor: HTMLElement) => void;
  onError: (message: string) => void;
}) {
  const [chips, setChips] = useState<LinkedItem[]>([...items]);
  const [choices, setChoices] = useState<NoteLinkChoice[]>([]);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [closed, setClosed] = useState(false);
  const [active, setActive] = useState(0);
  const signature = items.map((item) => item.id).join("\n");
  const side = ownerKind === "note" ? "object" : "note";

  useEffect(() => {
    setChips([...items]);
  }, [signature]);

  useEffect(() => {
    if (!ownerId) return undefined;
    let live = true;
    listNoteLinkChoices(ownerKind === "note" ? "objects" : "notes")
      .then((rows) => {
        if (live) setChoices(rows);
      })
      .catch(() => {
        if (live) setChoices([]);
      });
    return () => {
      live = false;
    };
  }, [ownerId, ownerKind]);

  useEffect(() => {
    return subscribeNoteLinks((change) => {
      const mine = ownerKind === "note" ? change.noteId === ownerId : change.objectId === ownerId;
      if (!mine) return;
      setChips((current) => apply(current, change, side));
    });
  }, [ownerId, ownerKind, side]);

  const taken = new Set(chips.map((item) => item.id));
  const matches = matchingTitles(
    query,
    choices.filter((item) => !taken.has(item.id)),
  );
  const open = focused && !closed && ownerId !== null && matches.length > 0;
  const pick = matches[Math.min(active, Math.max(matches.length - 1, 0))];
  const input: CSSProperties = {
    boxSizing: "border-box",
    flex: "1 0 80px",
    minWidth: 80,
    height: fontSize + 16,
    padding: 0,
    border: "none",
    outline: "none",
    background: "transparent",
    color: colors.text,
    fontSize,
    fontFamily: "Roboto, sans-serif",
  };

  async function choose(item: NoteLinkChoice) {
    if (!ownerId) return;
    setQuery("");
    setClosed(false);
    setActive(0);
    try {
      if (ownerKind === "note") await connectNote(ownerId, item.id);
      else await connectNote(item.id, ownerId);
    } catch (caught) {
      onError(caught instanceof ApiError ? caught.message : "Не удалось связать");
    }
  }

  async function remove(item: LinkedItem) {
    if (!ownerId) return;
    const change: NoteLinkChange = {
      added: false,
      noteId: ownerKind === "note" ? ownerId : item.id,
      noteTitle: ownerKind === "note" ? "" : item.title,
      objectId: ownerKind === "note" ? item.id : ownerId,
      objectTitle: ownerKind === "note" ? item.title : "",
      objectType: item.type === "event" ? "event" : "task",
      startsAt: item.starts_at ?? null,
    };
    try {
      await disconnectNote(change.noteId, change.objectId, change);
    } catch (caught) {
      onError(caught instanceof ApiError ? caught.message : "Не удалось снять связь");
    }
  }

  return (
    <div style={{ position: "relative", minHeight: fontSize + 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {chips.map((item) => (
          <span key={item.id} className="link-chip">
            <button
              type="button"
              className="link-chip-open"
              aria-label={item.type === "event" ? `Событие ${item.title}` : item.type === "task" ? `Задача ${item.title}` : item.title}
              onClick={(event) => onOpen(item, event.currentTarget)}
            >
              {kindIcon(item.type) ? (
                <span
                  className="material-symbols-outlined"
                  aria-hidden
                  style={{ fontSize, lineHeight: `${fontSize}px`, marginRight: 4 }}
                >
                  {kindIcon(item.type)}
                </span>
              ) : null}
              {item.title}
            </button>
            <button
              type="button"
              className="link-chip-remove"
              aria-label="Снять связь"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void remove(item)}
            >
              ×
            </button>
          </span>
        ))}
        <input
          aria-label="Связанные"
          value={query}
          disabled={ownerId === null}
          style={input}
          onFocus={() => {
            setFocused(true);
            setClosed(false);
          }}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            setQuery(event.target.value);
            setClosed(false);
            setActive(0);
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
              void choose(pick);
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setClosed(true);
            }
          }}
        />
      </div>
      {open ? (
        <div
          role="listbox"
          aria-label="Подсказки"
          className="choice-menu suggest-menu"
          style={{ background: colors.surface, border: `1px solid ${colors.frame}`, color: colors.text }}
        >
          {matches.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className="choice-option"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void choose(item)}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                {kindIcon(item.type) ? (
                  <span className="material-symbols-outlined" aria-hidden style={{ fontSize: 18, lineHeight: "18px" }}>
                    {kindIcon(item.type)}
                  </span>
                ) : null}
                <span>{item.title}</span>
              </span>
              <span className="material-symbols-outlined choice-check" aria-hidden="true">
                {index === active ? "check" : ""}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
