import type { CSSProperties } from "react";

import type { TaskGrouping } from "../../store/viewState";
import type { Palette } from "../../theme/tokens";

const OPTIONS: { value: TaskGrouping; label: string }[] = [
  { value: "none", label: "Без группировки" },
  { value: "status", label: "Статус" },
  { value: "priority", label: "Приоритет" },
  { value: "project", label: "Проект" },
];

export function GroupingSelect({
  value,
  onChange,
  colors,
  fontSize,
  includeStatus = false,
  style,
}: {
  value: TaskGrouping;
  onChange: (value: TaskGrouping) => void;
  colors: Palette;
  fontSize: number;
  includeStatus?: boolean;
  style?: CSSProperties;
}) {
  const options = includeStatus ? OPTIONS : OPTIONS.filter((option) => option.value !== "status");
  return (
    <select
      aria-label="Группировка"
      value={value}
      onChange={(event) => onChange(event.target.value as TaskGrouping)}
      style={{
        height: 32,
        maxWidth: 180,
        color: colors.text,
        background: colors.background,
        border: `1px solid ${colors.outline}`,
        borderRadius: 8,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        ...style,
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}

export function ArchiveToggle({
  shown,
  colors,
  fontSize,
  onToggle,
}: {
  shown: boolean;
  colors: Palette;
  fontSize: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={onToggle}
      style={{
        display: "block",
        width: "100%",
        margin: 0,
        padding: "10px 12px",
        border: 0,
        borderTop: `1px solid ${colors.outline}`,
        background: "transparent",
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        textAlign: "center",
        cursor: "pointer",
      }}
    >
      {shown ? "Скрыть архив" : "Показать архив"}
    </button>
  );
}

export function GroupHeading({
  title,
  collapsed,
  colors,
  fontSize,
  band = false,
  onToggle,
}: {
  title: string;
  collapsed: boolean;
  colors: Palette;
  fontSize: number;
  band?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={band ? "group-heading is-band" : "group-heading"}
      aria-expanded={!collapsed}
      aria-label={`${collapsed ? "Развернуть" : "Свернуть"} ${title}`}
      onClick={onToggle}
      style={{ color: colors.text, fontSize, lineHeight: `${fontSize + 4}px` }}
    >
      <span className="material-symbols-outlined" aria-hidden style={{ fontSize, lineHeight: `${fontSize}px` }}>
        {collapsed ? "chevron_right" : "expand_more"}
      </span>
      <span className="group-heading-title">{title}</span>
    </button>
  );
}
