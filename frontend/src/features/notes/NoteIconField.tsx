import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import type { Palette } from "../../theme/tokens";
import { DEFAULT_NOTE_ICON, iconChoices, isMaterialIcon } from "./noteIcons";

const MENU_WIDTH = 320;

export function NoteIconField({
  value,
  colors,
  fontSize,
  onChange,
}: {
  value: string | null;
  colors: Palette;
  fontSize: number;
  onChange: (icon: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null);
  const chosen = value?.trim() || DEFAULT_NOTE_ICON;
  const choices = iconChoices(search);
  const empty = choices.material.length === 0 && choices.emoji.length === 0;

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
  }, [open, search, choices.material.length, choices.emoji.length]);

  useEffect(() => {
    if (open) searchField.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="note-icon-field">
      <button
        type="button"
        ref={button}
        className="note-icon-button"
        aria-label="Иконка"
        aria-expanded={open}
        style={{ color: colors.text }}
        onClick={() => {
          setSearch("");
          setOpen((current) => !current);
        }}
      >
        <NoteGlyph icon={chosen} />
      </button>
      {open ? (
        <div
          ref={menu}
          className="choice-menu note-icon-menu"
          role="dialog"
          aria-label="Иконка заметки"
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
              aria-label="Поиск иконки"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="note-icon-scroll">
            {choices.emoji.length > 0 ? (
              <>
                <div className="note-icon-heading">Эмодзи</div>
                <div className="note-icon-grid">
                  {choices.emoji.map((item) => (
                    <button
                      key={item.char}
                      type="button"
                      className={chosen === item.char ? "note-icon-choice is-current" : "note-icon-choice"}
                      aria-label={item.words}
                      aria-pressed={chosen === item.char}
                      onClick={() => {
                        onChange(item.char);
                        setOpen(false);
                      }}
                    >
                      {item.char}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {choices.material.length > 0 ? (
              <>
                <div className="note-icon-heading">Значки</div>
                <div className="note-icon-grid">
                  {choices.material.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      className={chosen === item.name ? "note-icon-choice is-current" : "note-icon-choice"}
                      aria-label={item.words}
                      aria-pressed={chosen === item.name}
                      onClick={() => {
                        onChange(item.name);
                        setOpen(false);
                      }}
                    >
                      <span className="material-symbols-outlined" aria-hidden>
                        {item.name}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {empty ? <div className="note-icon-empty">Ничего не найдено</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function NoteGlyph({ icon }: { icon: string }) {
  if (isMaterialIcon(icon)) {
    return (
      <span className="material-symbols-outlined" aria-hidden>
        {icon}
      </span>
    );
  }
  return <span className="note-emoji" aria-hidden>{icon}</span>;
}
