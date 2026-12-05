import { createElement } from "react";
import { Pressable, Text, View } from "react-native";

import type { Palette } from "../../theme/tokens";
import { EditorFrame } from "../work/EditorFrame";
import { fieldStyle } from "../work/controls";
import { BufferControls } from "./BufferControls";
import { WhenRow } from "./whenRow";

export function OccurrenceMoveCard({
  title,
  day,
  start,
  duration,
  anchor,
  colors,
  fontSize,
  error,
  onDay,
  onStart,
  onSave,
  onCancel,
  onDismiss,
  onDelete,
  bufferBefore,
  bufferAfter,
  onBuffer,
  weekStart,
}: {
  title: string;
  day: string;
  start: number;
  duration: number;
  anchor: HTMLElement;
  colors: Palette;
  fontSize: number;
  error: string | null;
  onDay: (day: string) => void;
  onStart: (start: number) => void;
  onSave: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onDelete?: () => void;
  bufferBefore?: number | null;
  bufferAfter?: number | null;
  onBuffer?: (before: number | null, after: number | null) => void;
  weekStart: number;
}) {
  const input = { ...fieldStyle(colors, fontSize), height: fontSize + 16, padding: "0 4px" };
  return (
    <EditorFrame
      anchor={anchor}
      colors={colors}
      label="Появление"
      onClose={onDismiss}
      onSave={onSave}
      layoutKey={`${day}-${start}`}
    >
      <div className="time-split">
        <div className="time-split-main">
          <div className="field-row" style={{ color: colors.text }}>
            <span className="material-symbols-outlined field-row-icon" aria-hidden="true">
              title
            </span>
            <span style={{ fontFamily: "Roboto, sans-serif", fontSize, lineHeight: `${fontSize + 8}px` }}>{title}</span>
          </div>
          <WhenRow
            start={start}
            duration={duration}
            colors={colors}
            style={input}
            date={day}
            dateAfter
            dateLabel="Дата события"
            onDate={onDay}
            onStart={onStart}
            onDuration={() => undefined}
            lockEnd
            weekStart={weekStart}
          />
          {error ? <Text style={{ color: colors.danger, marginTop: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
          <div className="editor-actions">
            {onDelete ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Удалить" onPress={onDelete} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {createElement("span", { className: "material-symbols-outlined", style: { color: colors.danger, fontSize: 20 }, "aria-hidden": true }, "delete")}
                <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>Удалить</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable accessibilityRole="button" onPress={onCancel} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Отмена</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onSave} style={{ backgroundColor: colors.save, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: colors.onSave, fontFamily: "Roboto, sans-serif" }}>Сохранить</Text>
              </Pressable>
            </View>
          </div>
        </div>
        {onBuffer ? (
          <div className="time-split-side">
            <BufferControls
              before={bufferBefore ?? null}
              after={bufferAfter ?? null}
              colors={colors}
              fontSize={fontSize}
              onChange={onBuffer}
            />
          </div>
        ) : null}
      </div>
    </EditorFrame>
  );
}
