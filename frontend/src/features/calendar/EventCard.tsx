import { createElement } from "react";
import { Pressable, Text, View } from "react-native";

import type { Palette } from "../../theme/tokens";
import { parseRepeat, repeatRule, repeatSummary, weekdayCode } from "../tasks/repeat";
import { EditorFrame } from "../work/EditorFrame";
import { NoteLinksField } from "../work/NoteLinksField";
import { FieldRow, NativeArea, TitleField, fieldStyle } from "../work/controls";
import { LinksField } from "../work/LinksField";
import { ProjectField } from "../work/ProjectField";
import { LabelChips } from "../work/LabelChips";
import { LabelMenu } from "../work/LabelMenu";
import { chipsFromNames } from "../work/labelColor";
import { labelTokens } from "../work/labels";
import { notifyWork } from "./refresh";
import { updateEvent } from "../../api/work";
import { ApiError } from "../../api/client";
import type { Label } from "../../api/work";
import { ReminderFields, type ReminderPlan } from "../work/ReminderFields";
import { RepeatRow } from "../work/RepeatFields";
import { clockLabel } from "./eventTime";
import { BufferControls } from "./BufferControls";
import { RoadRow } from "./RoadRow";
import { WhenRow } from "./whenRow";

export type EventDraft = {
  id: string | null;
  day: string;
  start: number;
  end: number;
  title: string;
  description: string;
  links: string[];
  linkEntry: string;
  projectText: string;
  rrule: string | null;
  bufferBefore: number | null;
  bufferAfter: number | null;
  routePoints: string[];
  transport: "car" | "public_transport" | null;
  travelMinutes: number | null;
  travelStale: boolean;
  reminder: ReminderPlan | null;
  source: "local" | "email" | "google" | "exchange";
  labelText: string;
  attendees: string;
  organizer: string;
  location: string;
  response: "none" | "tentative" | null;
};

export function EventCard({
  draft,
  anchor,
  colors,
  fontSize,
  error,
  onChange,
  onSave,
  onCancel,
  onDismiss,
  onDelete,
  projects,
  labels,
  addresses,
  defaultMinutes,
  siyuanDomain,
  weekStart,
  notes,
  onOpenNote,
  onError,
}: {
  draft: EventDraft;
  anchor: HTMLElement;
  colors: Palette;
  fontSize: number;
  error: string | null;
  onChange: (next: EventDraft) => void;
  onSave: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onDelete: () => void;
  projects: { id: string; title: string }[];
  labels: Label[];
  addresses: readonly string[];
  defaultMinutes: number;
  siyuanDomain: string | null;
  weekStart: number;
  notes: readonly { id: string; title: string }[];
  onOpenNote: (id: string) => void;
  onError: (message: string) => void;
}) {
  const input = { ...fieldStyle(colors, fontSize), height: fontSize + 16, padding: "0 4px" };
  const duration = Math.max(draft.end - draft.start, 1);
  return (
    <EditorFrame
      anchor={anchor}
      colors={colors}
      label="Событие"
      onClose={onDismiss}
      onSave={onSave}
      layoutKey={`${draft.day}-${draft.start}-${draft.end}`}
      drop={draft.id ? { id: draft.id, kind: "event" } : null}
    >
      <LabelMenu
        value={draft.labelText}
        labels={labels}
        colors={colors}
        fontSize={fontSize}
        onChange={(labelText) => onChange({ ...draft, labelText })}
        onDetach={(labelText) => {
          if (!draft.id) return;
          void updateEvent(draft.id, { label_names: labelTokens(labelText) })
            .then(() => notifyWork())
            .catch((caught: unknown) => onError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
        }}
      />
      <FieldRow icon="title" color={colors.text}>
        <div className="title-with-labels">
          <TitleField
            label="Название"
            value={draft.title}
            selectAll={draft.id !== null}
            hug={labelTokens(draft.labelText).length > 0}
            onChange={(title) => onChange({ ...draft, title })}
            style={input}
          />
          <LabelChips
            labels={chipsFromNames(labelTokens(draft.labelText), labels)}
            fontSize={fontSize}
            inline
            onRemove={(item) => {
              const labelText = labelTokens(draft.labelText).filter((name) => name.toLocaleLowerCase("ru") !== item.name.toLocaleLowerCase("ru")).join(" ");
              onChange({ ...draft, labelText });
              if (!draft.id) return;
              void updateEvent(draft.id, { label_names: labelTokens(labelText) })
                .then(() => notifyWork())
                .catch((caught: unknown) => onError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
            }}
          />
        </div>
      </FieldRow>
      <FieldRow icon="notes" color={colors.text} top grow>
        <NativeArea
          label="Описание"
          value={draft.description}
          onChange={(description) => onChange({ ...draft, description })}
          style={input}
          rows={3}
          maxRows={10}
          checks
          paper={colors.background}
        />
      </FieldRow>
      <div className="time-split">
        <div className="time-split-main">
      <WhenRow
        start={draft.start}
        duration={duration}
        colors={colors}
        style={input}
        onStart={(start) => {
          const next = { ...draft, start, end: start + duration };
          if (draft.source === "local" && draft.rrule) {
            const parts = parseRepeat(draft.rrule);
            parts.time = clockLabel(start);
            if (parts.freq === "YEARLY") {
              parts.month = String(Number(draft.day.slice(5, 7)));
              parts.monthDay = String(Number(draft.day.slice(8, 10)));
            }
            next.rrule = repeatRule(parts);
          }
          onChange(next);
        }}
        onDuration={(next) => onChange({ ...draft, end: draft.start + next })}
        date={draft.rrule ? undefined : draft.day}
        dateAfter
        dateLabel="Дата события"
        onDate={draft.rrule ? undefined : (day) => onChange({ ...draft, day })}
      />
      {draft.source === "exchange" && draft.organizer ? (
        <FieldRow icon="person" color={colors.text} top>
          <span aria-label="Организатор" style={{ display: "block", padding: "8px 4px", color: colors.text, fontSize, fontFamily: "Roboto, sans-serif", whiteSpace: "pre-wrap" }}>
            {draft.organizer}
          </span>
        </FieldRow>
      ) : null}
      {draft.source === "exchange" && draft.attendees ? (
        <FieldRow icon="group" color={colors.text} top>
          <span aria-label="Участники" style={{ display: "block", padding: "8px 4px", color: colors.text, fontSize, fontFamily: "Roboto, sans-serif", whiteSpace: "pre-wrap" }}>
            {draft.attendees}
          </span>
        </FieldRow>
      ) : null}
      {draft.source === "exchange" && draft.rrule ? (
        <FieldRow icon="repeat" color={colors.text}>
          <span aria-label={`Повтор: ${repeatSummary(draft.rrule, "many", "event", weekStart)}`} style={{ display: "block", padding: "8px 4px", color: colors.text, fontSize, fontFamily: "Roboto, sans-serif" }}>
            {repeatSummary(draft.rrule, "many", "event", weekStart)}
          </span>
        </FieldRow>
      ) : null}
      {draft.source === "local" ? (
        <FieldRow icon="notifications" color={colors.text} top>
          <ReminderFields
            objectId={draft.id}
            colors={colors}
            input={input}
            defaultMinutes={defaultMinutes}
            onPending={draft.id ? undefined : (reminder) => onChange({ ...draft, reminder })}
          />
        </FieldRow>
      ) : null}
      {draft.source === "local" ? (
        <RepeatRow
          rule={draft.rrule}
          weekdays="many"
          colors={colors}
          style={input}
          seed={{
            freq: "",
            day: weekdayCode(draft.day),
            days: [weekdayCode(draft.day)],
            month: String(Number(draft.day.slice(5, 7))),
            monthDay: String(Number(draft.day.slice(8, 10))),
            time: clockLabel(draft.start),
          }}
          weekStart={weekStart}
          anchorDate={draft.day}
          onChange={(rrule) => onChange({ ...draft, rrule })}
        />
      ) : null}
      {draft.source === "local" ? (
        <RoadRow
          points={draft.routePoints}
          travel={draft.travelMinutes}
          addresses={addresses}
          colors={colors}
          style={input}
          onChange={(next) =>
            onChange({
              ...draft,
              routePoints: next.points,
              travelMinutes: next.travel,
            })
          }
        />
      ) : null}
      <FieldRow icon="link" color={colors.text} top={draft.links.length > 0 || draft.linkEntry.length > 0}>
        <LinksField
          links={draft.links}
          entry={draft.linkEntry}
          title={draft.title}
          description={draft.description}
          domain={siyuanDomain}
          place={draft.location}
          colors={colors}
          fontSize={fontSize}
          onChange={(links, linkEntry) => onChange({ ...draft, links, linkEntry })}
        />
      </FieldRow>
      <FieldRow icon="sticky_note_2" color={colors.text} top={notes.length > 0}>
        <NoteLinksField
          ownerId={draft.id}
          ownerKind="event"
          items={notes.map((item) => ({ ...item, type: "note" as const }))}
          colors={colors}
          fontSize={fontSize}
          onError={onError}
          onOpen={(item) => onOpenNote(item.id)}
        />
      </FieldRow>
      <FieldRow icon="folder" color={colors.text}>
        <ProjectField
          value={draft.projectText}
          projects={projects}
          colors={colors}
          style={input}
          onChange={(projectText) => onChange({ ...draft, projectText })}
        />
      </FieldRow>
      {error ? <Text style={{ color: colors.danger, marginBottom: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
        </div>
        <div className="time-split-side">
          <BufferControls
            before={draft.bufferBefore}
            after={draft.bufferAfter}
            travel={draft.source === "local" ? draft.travelMinutes : undefined}
            colors={colors}
            fontSize={fontSize}
            onChange={(bufferBefore, bufferAfter) => onChange({ ...draft, bufferBefore, bufferAfter })}
            onTravel={
              draft.source === "local"
                ? (travelMinutes) => onChange({ ...draft, travelMinutes })
                : undefined
            }
          />
        </div>
      </div>
      <div className="editor-actions">
        {draft.id ? (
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
    </EditorFrame>
  );
}
