import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { ApiError } from "../../api/client";
import { createLabel, deleteLabel, updateLabel, type Label } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { notifyWork } from "../calendar/refresh";
import { confirmDelete } from "./confirmDelete";
import { LABEL_PALETTE, labelPaint } from "./labelColor";
import { labelTokens, withoutLabel } from "./labels";

const MENU_WIDTH = 280;

export function LabelMenu({
  value,
  labels,
  colors,
  fontSize,
  onChange,
  onDetach,
  inline = false,
}: {
  value: string;
  labels: readonly Label[];
  colors: Palette;
  fontSize: number;
  onChange: (value: string) => void;
  onDetach?: (value: string) => void;
  inline?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = new Set(labelTokens(value).map((item) => item.toLocaleLowerCase("ru")));
  const needle = search.trim().toLocaleLowerCase("ru");
  const shown = labels.filter((item) => !needle || item.name.toLocaleLowerCase("ru").includes(needle));

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const place = () => {
      const rect = button.current?.getBoundingClientRect();
      const node = menu.current;
      if (!rect || !node) return;
      const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
      const height = node.offsetHeight;
      let top = rect.bottom + 4;
      if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - 4 - height);
      setSpot({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, shown.length, editing]);

  useEffect(() => {
    if (open) searchField.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function commit(next: string) {
    onChange(next);
    onDetach?.(next);
  }

  function toggle(item: Label) {
    const key = item.name.toLocaleLowerCase("ru");
    commit(chosen.has(key) ? withoutLabel(value, item.name) : `${value} ${item.name}`.trim());
  }

  async function create() {
    const text = query.trim();
    if (!text || busy) return;
    const found = labels.find((item) => item.name.toLocaleLowerCase("ru") === text.toLocaleLowerCase("ru"));
    if (found) {
      if (!chosen.has(found.name.toLocaleLowerCase("ru"))) commit(`${value} ${found.name}`.trim());
      setQuery("");
      setError("");
      return;
    }
    setBusy(true);
    try {
      const created = await createLabel(text);
      setQuery("");
      setError("");
      notifyWork();
      commit(`${value} ${created.name}`.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось создать метку");
    } finally {
      setBusy(false);
    }
  }

  function beginEdit(item: Label) {
    setEditing(item.id);
    setName(item.name);
    setColor(item.color);
    setError("");
  }

  async function saveEdit(item: Label) {
    const text = name.trim();
    if (!text) {
      setError("Название метки пустое");
      return;
    }
    setBusy(true);
    try {
      const saved = await updateLabel(item.id, text, color);
      if (chosen.has(item.name.toLocaleLowerCase("ru")) && saved.name !== item.name) {
        commit(`${withoutLabel(value, item.name)} ${saved.name}`.trim());
      }
      setEditing(null);
      setError("");
      notifyWork();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось сохранить метку");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: Label) {
    if (!(await confirmDelete("Удалить метку?"))) return;
    setBusy(true);
    try {
      await deleteLabel(item.id);
      if (chosen.has(item.name.toLocaleLowerCase("ru"))) commit(withoutLabel(value, item.name));
      setEditing(null);
      setError("");
      notifyWork();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось удалить метку");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (editing) setEditing(null);
          else setOpen(false);
        }
        if (event.key === "Enter") event.stopPropagation();
      }}
    >
      <button
        type="button"
        ref={button}
        className={inline ? "card-label-add is-inline" : "card-label-add"}
        aria-label="Метки"
        aria-expanded={open}
        style={{ color: colors.text }}
        onClick={() => {
          setSearch("");
          setOpen((current) => !current);
        }}
      >
        <span className="material-symbols-outlined" aria-hidden>
          sell
        </span>
      </button>
      {open ? (
        <div
          ref={menu}
          className="choice-menu choice-menu-wide label-menu"
          role="listbox"
          aria-label="Метки"
          onWheel={(event) => event.stopPropagation()}
          style={
            {
              top: spot?.top ?? 0,
              left: spot?.left ?? 0,
              visibility: spot ? "visible" : "hidden",
              background: colors.surface,
              border: `1px solid ${colors.frame}`,
              color: colors.text,
              fontSize,
            } as CSSProperties
          }
        >
          <div className="label-menu-search">
            <span className="material-symbols-outlined" aria-hidden>
              search
            </span>
            <input
              ref={searchField}
              aria-label="Поиск метки"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="label-menu-list">
            {shown.map((item) => {
              const paint = labelPaint(item.color);
              const onCard = chosen.has(item.name.toLocaleLowerCase("ru"));
              if (editing === item.id) {
                return (
                  <div key={item.id} className="label-menu-edit">
                    <input aria-label="Название метки" value={name} onChange={(event) => setName(event.target.value)} />
                    <div className="label-swatches" aria-label="Цвет метки">
                      {LABEL_PALETTE.map((swatch) => (
                        <button
                          key={swatch.id}
                          type="button"
                          className={color === swatch.id ? "label-swatch is-selected" : "label-swatch"}
                          aria-label={swatch.name}
                          aria-pressed={color === swatch.id}
                          onClick={() => setColor(swatch.id)}
                          style={{ background: swatch.bg, color: swatch.fg }}
                        >
                          a
                        </button>
                      ))}
                    </div>
                    <button type="button" className="choice-option" onClick={() => setColor(null)}>
                      Цвет не выбран
                    </button>
                    <button type="button" className="choice-option" disabled={busy} onClick={() => void remove(item)} style={{ color: colors.danger }}>
                      Удалить
                    </button>
                    <button type="button" className="choice-option" disabled={busy} onClick={() => void saveEdit(item)}>
                      Сохранить
                    </button>
                  </div>
                );
              }
              return (
                <div key={item.id} className="label-menu-row">
                  <button
                    type="button"
                    role="option"
                    aria-selected={onCard}
                    className="choice-option"
                    onClick={() => toggle(item)}
                  >
                    <span
                      className="label-chip"
                      style={{
                        background: paint?.bg,
                        color: paint?.fg ?? colors.text,
                        borderColor: paint ? "transparent" : colors.outline,
                      }}
                    >
                      {item.name}
                    </span>
                    <span className="material-symbols-outlined choice-check" aria-hidden="true">
                      {onCard ? "check" : ""}
                    </span>
                  </button>
                  <button type="button" className="label-menu-icon" aria-label={`Изменить ${item.name}`} onClick={() => beginEdit(item)}>
                    <span className="material-symbols-outlined" aria-hidden style={{ fontSize: 18 }}>
                      edit
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <input
            className="label-menu-new"
            aria-label="Новая метка"
            placeholder="Новая метка"
            value={query}
            disabled={busy}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void create();
            }}
          />
          {error ? <div style={{ color: colors.danger, padding: "4px 10px" }}>{error}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
