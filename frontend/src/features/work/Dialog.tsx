import type { CSSProperties, ReactNode } from "react";

import type { Palette } from "../../theme/tokens";

export function recordTitle(color: string) {
  return {
    flex: 1,
    minWidth: 0,
    maxWidth: "100%" as const,
    color,
    fontFamily: "Roboto, sans-serif",
    overflowWrap: "anywhere" as const,
  };
}

export function RecordBlock({
  colors,
  recordId,
  label,
  selected,
  onPress,
  nodeRef,
  listeners,
  children,
}: {
  colors: Palette;
  recordId: string;
  label: string;
  selected: boolean;
  onPress: (node: HTMLDivElement) => void;
  nodeRef?: (node: HTMLElement | null) => void;
  listeners?: Record<string, unknown>;
  children: ReactNode;
}) {
  const style = {
    "--record-outline": colors.outline,
    "--record-bg": colors.background,
    "--record-hover": colors.today,
  } as CSSProperties;
  return (
    <div
      ref={nodeRef}
      {...listeners}
      data-record-id={recordId}
      className={selected ? "record-block is-selected" : "record-block"}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-current={selected ? "true" : undefined}
      style={{ ...style, cursor: listeners ? "grab" : undefined }}
      onClick={(event) => onPress(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === "Enter") onPress(event.currentTarget);
      }}
    >
      {children}
    </div>
  );
}
