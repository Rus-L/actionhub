import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { ApiError } from "../../api/client";
import { createProject, deleteProject, updateProject } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { notifyWork } from "../calendar/refresh";
import { confirmDelete } from "./confirmDelete";

const MENU_WIDTH = 280;

export function ProjectField({
  value,
  projects,
  colors,
  style,
  onChange,
}: {
  value: string;
  projects: readonly { id: string; title: string }[];
  colors: Palette;
  style: CSSProperties;
  onChange: (value: string) => void;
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const needle = search.trim().toLocaleLowerCase("ru");
  const shown = [...projects]
    .filter((item) => !needle || item.title.toLocaleLowerCase("ru").includes(needle))
    .sort((left, right) => left.title.localeCompare(right.title, "ru"));
  const current = value.trim().toLocaleLowerCase("ru");
  const fontSize = typeof style.fontSize === "number" ? style.fontSize : 14;
  const showLabel = value.length === 0;

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const place = () => {
      const rect = button.current?.getBoundingClientRect();
      const node = menu.current;
      if (!rect || !node) return;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));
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

  function chosen(title: string) {
    return current === title.toLocaleLowerCase("ru");
  }

  function pick(title: string) {
    onChange(chosen(title) ? "" : title);
  }

  async function create() {
    const text = query.trim();
    if (!text || busy) return;
    const found = projects.find((item) => item.title.toLocaleLowerCase("ru") === text.toLocaleLowerCase("ru"));
    if (found) {
      onChange(found.title);
      setQuery("");
      setError("");
      return;
    }
    setBusy(true);
    try {
      const created = await createProject(text, null);
      setQuery("");
      setError("");
      notifyWork();
      onChange(created.title);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось создать проект");
    } finally {
      setBusy(false);
    }
  }

  function beginEdit(item: { id: string; title: string }) {
    setEditing(item.id);
    setName(item.title);
    setError("");
  }

  async function saveEdit(item: { id: string; title: string }) {
    const text = name.trim();
    if (!text) {
      setError("Название проекта пустое");
      return;
    }
    setBusy(true);
    try {
      const saved = await updateProject(item.id, text);
      if (chosen(item.title)) onChange(saved.title);
      setEditing(null);
      setError("");
      notifyWork();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось сохранить проект");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: { id: string; title: string }) {
    if (!(await confirmDelete("Удалить проект?"))) return;
    setBusy(true);
    try {
      await deleteProject(item.id);
      if (chosen(item.title)) onChange("");
      setEditing(null);
      setError("");
      notifyWork();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось удалить проект");
    } finally {
      setBusy(false);
    }
  }

  const shell = {
    "--field-h": typeof style.height === "number" ? `${style.height}px` : "40px",
    "--field-hint": typeof style.color === "string" ? style.color : "currentColor",
    "--field-label-size": `${Math.max(12, fontSize - 1)}px`,
    position: "relative",
    width: "100%",
  } as CSSProperties;

  return (
    <div
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          if (editing) setEditing(null);
          else setOpen(false);
        }
        if (event.key === "Enter" && open) event.stopPropagation();
      }}
    >
      <div className="field-shell" style={shell}>
        {showLabel ? <span className="field-shell-label">Проект</span> : null}
        <button
          type="button"
          ref={button}
          className="ah-select choice-field"
          aria-label="Проект"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => {
            setSearch("");
            setOpen((currentOpen) => !currentOpen);
          }}
          style={{ ...style, paddingLeft: showLabel ? Math.ceil("Проект".length * fontSize * 0.62) + 16 : 8, textAlign: "left" }}
        >
          {value}
        </button>
      </div>
      {open ? (
        <div
          ref={menu}
          className="choice-menu choice-menu-wide label-menu"
          role="listbox"
          aria-label="Проекты"
          onWheel={(event) => event.stopPropagation()}
          style={{
            top: spot?.top ?? 0,
            left: spot?.left ?? 0,
            visibility: spot ? "visible" : "hidden",
            background: colors.surface,
            border: `1px solid ${colors.frame}`,
            color: colors.text,
            fontSize,
          }}
        >
          <div className="label-menu-search">
            <span className="material-symbols-outlined" aria-hidden>
              search
            </span>
            <input
              ref={searchField}
              aria-label="Поиск проекта"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="label-menu-list">
            {shown.map((item) => {
              const onCard = chosen(item.title);
              if (editing === item.id) {
                return (
                  <div key={item.id} className="label-menu-edit">
                    <input aria-label="Название проекта" value={name} onChange={(event) => setName(event.target.value)} />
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
                  <button type="button" role="option" aria-selected={onCard} className="choice-option" onClick={() => pick(item.title)}>
                    <span>{item.title}</span>
                    <span className="material-symbols-outlined choice-check" aria-hidden="true">
                      {onCard ? "check" : ""}
                    </span>
                  </button>
                  <button type="button" className="label-menu-icon" aria-label={`Изменить ${item.title}`} onClick={() => beginEdit(item)}>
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
            aria-label="Новый проект"
            placeholder="Новый проект"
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
