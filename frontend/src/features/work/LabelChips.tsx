import type { LabelTone } from "./labelColor";
import { labelPaint } from "./labelColor";

export function LabelChips({
  labels,
  fontSize,
  clear = false,
  inline = false,
  onRemove,
}: {
  labels: readonly LabelTone[];
  fontSize: number;
  clear?: boolean;
  inline?: boolean;
  onRemove?: (label: LabelTone) => void;
}) {
  if (labels.length === 0) return null;
  const size = Math.max(11, fontSize - 2);
  const chips = labels.map((item) => <Chip key={`${item.id ?? ""}:${item.name}`} item={item} size={size} inline={inline} onRemove={onRemove} />);
  if (inline) return <>{chips}</>;
  return <div className={clear ? "label-chips label-chips-clear" : "label-chips"}>{chips}</div>;
}

function Chip({
  item,
  size,
  inline,
  onRemove,
}: {
  item: LabelTone;
  size: number;
  inline: boolean;
  onRemove?: (label: LabelTone) => void;
}) {
  const paint = labelPaint(item.color);
  return (
    <span
      className="label-chip"
      style={{
        display: inline ? "inline-block" : undefined,
        marginLeft: inline ? 4 : undefined,
        verticalAlign: inline ? "baseline" : undefined,
        fontSize: size,
        lineHeight: `${size + 2}px`,
        background: paint?.bg,
        color: paint?.fg,
        borderColor: paint ? "transparent" : "currentColor",
      }}
    >
      {item.name}
      {onRemove ? (
        <button
          type="button"
          className="label-chip-x"
          aria-label={`Убрать метку ${item.name}`}
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            event.preventDefault();
            onRemove(item);
          }}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}
