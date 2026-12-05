import { useEffect } from "react";

import type { Palette } from "../../theme/tokens";
import { EditorFrame } from "../work/EditorFrame";

export function SeriesChoice({
  anchor,
  colors,
  fontSize,
  oneLabel,
  onOne,
  onSeries,
  onClose,
}: {
  anchor: HTMLElement;
  colors: Palette;
  fontSize: number;
  oneLabel: string;
  onOne: () => void;
  onSeries: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(".editor-pop, .confirm-layer")) return;
      onClose();
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [onClose]);
  return (
    <EditorFrame anchor={anchor} colors={colors} label="Повтор" onClose={onClose} onSave={() => undefined} preferredWidth={220} fill={colors.surface} compact>
      <div className="series-choice" role="listbox" aria-label="Что изменить" style={{ color: colors.text, ["--series-hover" as string]: colors.background }}>
        <button type="button" role="option" style={{ fontSize }} onClick={onOne}>
          {oneLabel}
        </button>
        <button type="button" role="option" style={{ fontSize }} onClick={onSeries}>
          Вся серия
        </button>
      </div>
    </EditorFrame>
  );
}
