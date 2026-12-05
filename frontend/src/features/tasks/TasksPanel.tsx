import { createElement, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import {
  createTask,
  deleteTask,
  clearTaskCalendar,
  listBlocksOf,
  moveTaskBlock,
  setTaskBlockBuffer,
  setTaskBlockRoad,
  listAddresses,
  listLabels,
  listProjects,
  listTasks,
  TASK_STATUS_OPTIONS,
  taskDone,
  updateTask,
  type Label,
  type Project,
  type Task,
  type TaskBlock,
  type TaskBody,
} from "../../api/work";
import { wallClock, zonedStamp } from "../../shared/week";
import type { Palette } from "../../theme/tokens";
import { fontScale } from "../../theme/tokens";
import { TaskFace, taskLine } from "./taskFace";
import { clockLabel } from "../calendar/eventTime";
import { BufferControls } from "../calendar/BufferControls";
import { RoadRow } from "../calendar/RoadRow";
import { DeadlineField } from "../calendar/dayCalendar";
import { WhenRow } from "../calendar/whenRow";
import { parseRepeat, repeatRule, weekdayCode, type RepeatParts } from "./repeat";
import { ReminderFields } from "../work/ReminderFields";
import { RepeatRow } from "../work/RepeatFields";
import { useDragFlag, useTaskDrag } from "../calendar/drag";
import { notifyWork, previewTaskBlock, subscribeTaskBlock, subscribeWork, type TaskBlockFace } from "../calendar/refresh";
import { confirmDelete } from "../work/confirmDelete";
import { ChoiceField, dayLabel, FieldRow, fieldStyle, NativeArea, TitleField } from "../work/controls";
import { LinksField } from "../work/LinksField";
import { EditorFrame } from "../work/EditorFrame";
import { NoteLinksField } from "../work/NoteLinksField";
import { requestOpen } from "../work/noteLinks";
import { ProjectField } from "../work/ProjectField";
import { LabelChips } from "../work/LabelChips";
import { LabelMenu } from "../work/LabelMenu";
import { chipsFromNames, chipsOf, type LabelTone } from "../work/labelColor";
import { labelText, labelTokens, withoutLabel } from "../work/labels";
import { signalLabelDrop, subscribeLabelDrop } from "../work/detachLabel";
import { commitLinkEntry } from "../../shared/links";
import { claimPopup, releasePopup } from "../work/popup";
import { rememberCard, type TaskGrouping } from "../../store/viewState";
import { ArchiveToggle, GroupHeading } from "./GroupingSelect";
import { takeTaskFocus, taskFocusSeen } from "./focusGate";
import { listSplit, occurrenceWhen, seriesHistory, seriesNextDate } from "./seriesList";
import { groupTasks, type LaneFields } from "./taskGroups";

type TaskDraft = TaskBody & { label_text: string; project_text: string; link_entry: string };

const EMPTY: TaskDraft = {
  title: "",
  description: null,
  siyuan_url: null,
  links: [],
  link_entry: "",
  project_id: null,
  label_ids: [],
  due_at: null,
  deadline: null,
  duration_minutes: null,
  priority: 3,
  status: "todo",
  rrule: null,
  label_text: "",
  project_text: "",
};

function shownBox(node: Element | null | undefined): HTMLElement | null {
  if (!(node instanceof HTMLElement) || !node.isConnected) return null;
  const rect = node.getBoundingClientRect();
  return rect.width >= 1 && rect.height >= 1 ? node : null;
}

function firstShown(selector: string): HTMLElement | null {
  for (const node of document.querySelectorAll(selector)) {
    const box = shownBox(node);
    if (box) return box;
  }
  return null;
}

export function TasksPanel({
  colors,
  fontSize,
  composeToken,
  boardAdd,
  addAnchor,
  timeZone,
  focus,
  defaultMinutes,
  siyuanDomain,
  weekStart,
  hiddenStatuses,
  grouping,
  collapsedGroups,
  onToggleGroup,
  showArchive,
  onToggleArchive,
  onRevealArchive,
  onOpenNote,
}: {
  colors: Palette;
  fontSize: "small" | "medium" | "large";
  composeToken: number;
  boardAdd: RefObject<({ status: Task["status"]; anchor: HTMLElement } & LaneFields) | null>;
  addAnchor: RefObject<HTMLButtonElement | null>;
  timeZone: string;
  focus: { id: string; anchor: HTMLElement | null; nonce: number; fromGrid?: boolean; pin?: "link" } | null;
  defaultMinutes: number;
  siyuanDomain: string | null;
  weekStart: number;
  hiddenStatuses: Task["status"][];
  grouping: TaskGrouping;
  collapsedGroups: readonly string[];
  onToggleGroup: (key: string) => void;
  showArchive: boolean;
  onToggleArchive: () => void;
  onRevealArchive: () => void;
  onOpenNote?: (id: string, title: string, block: string) => void;
}) {
  const type = fontScale(fontSize);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [addresses, setAddresses] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [blocks, setBlocks] = useState<TaskBlock[]>([]);
  const [face, setFace] = useState<TaskBlockFace | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [showBlockDate, setShowBlockDate] = useState(true);
  const [openSubs, setOpenSubs] = useState<string[]>([]);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const seenToken = useRef(composeToken);
  const draftRef = useRef<TaskDraft | null>(draft);
  const editingRef = useRef<string | null>(editing);
  const discarding = useRef(false);
  const blocksEpoch = useRef(0);
  const loaded = useRef<TaskBody | null>(null);
  const queue = useRef(Promise.resolve());
  draftRef.current = draft;
  editingRef.current = editing;
  useEffect(() => subscribeLabelDrop((objectId, name) => {
    if (editingRef.current !== objectId) return;
    const current = draftRef.current;
    if (!current) return;
    const next = { ...current, label_text: withoutLabel(current.label_text, name) };
    draftRef.current = next;
    setDraft(next);
  }), []);
  function removeTag(task: Task, label: LabelTone) {
    if (!label.id) return;
    signalLabelDrop(task.id, label.name);
    void updateTask(task.id, { label_ids: task.label_ids.filter((id) => id !== label.id) })
      .then(() => notifyWork())
      .catch((caught: unknown) => setError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
  }

  async function load() {
    setError("");
    const [nextTasks, nextProjects, nextLabels, nextAddresses] = await Promise.all([
      listTasks(),
      listProjects(),
      listLabels(),
      listAddresses(),
    ]);
    setTasks(nextTasks);
    setProjects(nextProjects);
    setLabels(nextLabels);
    setAddresses(nextAddresses);
  }

  useEffect(() => {
    load()
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Не удалось открыть задачи"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => subscribeTaskBlock(setFace), []);

  useEffect(() => subscribeWork(() => {
    void load().catch((caught) => setError(caught instanceof ApiError ? caught.message : "Не удалось открыть задачи"));
    const id = editingRef.current;
    if (!id) return;
    const epoch = blocksEpoch.current;
    void listBlocksOf(id)
      .then((rows) => {
        if (blocksEpoch.current === epoch && editingRef.current === id) setBlocks(rows);
      })
      .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось открыть блоки"));
  }), []);

  useEffect(() => {
    if (!editing) {
      setBlocks([]);
      return;
    }
    const epoch = blocksEpoch.current;
    let live = true;
    listBlocksOf(editing)
      .then((rows) => {
        if (live && blocksEpoch.current === epoch) setBlocks(rows);
      })
      .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось открыть блоки"));
    return () => {
      live = false;
    };
  }, [editing]);

  function run<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.current.then(job, job);
    queue.current = next.then(() => undefined, () => undefined);
    return next;
  }

  async function commit() {
    if (discarding.current) return true;
    const current = draftRef.current;
    const id = editingRef.current;
    if (!current) return true;
    if (!current.title.trim()) {
      if (id) {
        setFormError("Нужно название задачи");
        return false;
      }
      return true;
    }
    const { label_text, project_text, link_entry, ...fields } = current;
    const folded = commitLinkEntry(fields.links ?? [], link_entry);
    const body: TaskBody = {
      ...fields,
      links: folded.links,
      title: current.title.trim(),
      label_names: labelTokens(label_text),
      project_name: project_text,
      due_at: undefined,
    };
    const patch: Partial<TaskBody> = { ...body };
    if (loaded.current?.duration_minutes === current.duration_minutes) delete patch.duration_minutes;
    try {
      if (id) await updateTask(id, patch);
      else {
        const created = await createTask(body);
        editingRef.current = created.id;
        setEditing(created.id);
      }
      setFormError("");
      await load();
      notifyWork();
      return true;
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить задачу");
      return false;
    }
  }

  useEffect(() => () => {
    void commit();
    releasePopup("tasks");
  }, []);

  useEffect(() => {
    const pending = boardAdd.current;
    if (composeToken === seenToken.current && !pending) return;
    seenToken.current = composeToken;
    const status = pending?.status ?? "todo";
    const requested = pending?.anchor ?? null;
    const lane = pending;
    boardAdd.current = null;
    void run(async () => {
      if (!(await claimPopup("tasks", () => finish()))) return;
      discarding.current = false;
      if (!(await commit())) return;
      editingRef.current = null;
      const next = {
        ...EMPTY,
        status,
        ...(lane?.priority != null ? { priority: lane.priority } : {}),
        ...("project_id" in (lane ?? {}) ? { project_id: lane?.project_id ?? null, project_text: lane?.project_title ?? "" } : {}),
      };
      draftRef.current = next;
      loaded.current = next;
      setEditing(null);
      setShowBlockDate(true);
      setFormError("");
      setDraft(next);
      setAnchor(requested?.isConnected ? requested : addAnchor.current);
    });
  }, [composeToken, addAnchor, boardAdd]);

  function close() {
    discarding.current = true;
    draftRef.current = null;
    editingRef.current = null;
    loaded.current = null;
    setDraft(null);
    setEditing(null);
    setFormError("");
    setAnchor(null);
    releasePopup("tasks");
  }

  function finish(): Promise<boolean> {
    return run(async () => {
      discarding.current = false;
      if (!(await commit())) return false;
      close();
      return true;
    });
  }

  function taskDraft(task: Task): TaskDraft {
    return {
      title: task.title,
      description: task.description,
      siyuan_url: task.siyuan_url,
      links: task.links ?? [],
      link_entry: "",
      project_id: task.project_id,
      label_ids: task.label_ids,
      label_text: labelText(task.label_ids, labels),
      project_text: task.project_title ?? "",
      due_at: task.due_at,
      deadline: task.deadline,
      duration_minutes: task.duration_minutes,
      priority: task.priority ?? 3,
      status: task.status,
      rrule: task.rrule,
    };
  }

  async function addChild(parentId: string, node: HTMLElement) {
    try {
      const created = await createTask({
        title: "Без названия",
        description: null,
        siyuan_url: null,
        links: [],
        project_id: null,
        label_ids: [],
        deadline: null,
        duration_minutes: null,
        priority: 3,
        status: "todo",
        rrule: null,
        parent_id: parentId,
      });
      setOpenSubs((rows) => (rows.includes(parentId) ? rows : [...rows, parentId]));
      await load();
      notifyWork();
      openTask(created, node);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось создать подзадачу");
    }
  }

  function openTask(task: Task, node: HTMLElement, keepAnchor = false, fromGrid = false) {
    setShowBlockDate(!fromGrid);
    if (editingRef.current === task.id) {
      if (keepAnchor) setAnchor(node);
      return;
    }
    void run(async () => {
      if (!(await claimPopup("tasks", () => finish()))) return;
      discarding.current = false;
      if (!(await commit())) return;
      const fresh = keepAnchor ? null : document.querySelector(`[data-record-id="${task.id}"]`);
      const next = taskDraft(task);
      editingRef.current = task.id;
      draftRef.current = next;
      loaded.current = next;
      setAnchor(fresh instanceof HTMLElement ? fresh : node);
      setEditing(task.id);
      setFormError("");
      setDraft(next);
    });
  }

  useEffect(() => {
    if (editing) rememberCard("tasks", { kind: "task", id: editing, fromGrid: !showBlockDate });
    else rememberCard("tasks", null);
  }, [editing, showBlockDate]);

  useEffect(() => {
    if (!focus || taskFocusSeen(focus.nonce) || loading) return;
    const task = tasks.find((item) => item.id.toLowerCase() === focus.id.toLowerCase());
    if (!task) {
      takeTaskFocus(focus.nonce);
      return;
    }
    const place = () => {
      if (focus.pin === "link") return shownBox(focus.anchor);
      const grid = focus.fromGrid ? firstShown(`[data-task-id="${CSS.escape(focus.id)}"]`) : null;
      const row = firstShown(`[data-record-id="${CSS.escape(focus.id)}"]`);
      return shownBox(focus.anchor) ?? grid ?? shownBox(row);
    };
    if (task.parent_id && grouping === "none") {
      const parentId = task.parent_id;
      setOpenSubs((rows) => (rows.includes(parentId) ? rows : [...rows, parentId]));
    }
    if (task.status === "archived" && !showArchive && !hiddenStatuses.includes("archived")) onRevealArchive();
    const openAt = (node: HTMLElement) => {
      const row = firstShown(`[data-record-id="${CSS.escape(focus.id)}"]`);
      if (row) row.scrollIntoView({ block: "nearest" });
      const grid = focus.fromGrid ? firstShown(`[data-task-id="${CSS.escape(focus.id)}"]`) : null;
      takeTaskFocus(focus.nonce);
      openTask(task, node, grid instanceof HTMLElement || shownBox(focus.anchor) !== null, focus.fromGrid === true);
    };
    const ready = place();
    if (ready) {
      openAt(ready);
      return;
    }
    const timer = window.setTimeout(() => {
      if (taskFocusSeen(focus.nonce)) return;
      const later = place();
      takeTaskFocus(focus.nonce);
      if (later) openAt(later);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [focus, tasks, loading]);

  function save() {
    void finish();
  }

  function dismiss() {
    void finish();
  }

  async function removeFromCalendar() {
    const id = editingRef.current;
    if (!id) return;
    if (!(await confirmDelete("Удалить из календаря?"))) return;
    const epoch = ++blocksEpoch.current;
    const previousRule = draftRef.current?.rrule ?? null;
    previewTaskBlock(null);
    setBlocks([]);
    const current = draftRef.current;
    if (current) {
      const next = { ...current, rrule: null };
      draftRef.current = next;
      setDraft(next);
    }
    if (loaded.current) loaded.current = { ...loaded.current, rrule: null };
    const row = document.querySelector(`[data-record-id="${CSS.escape(id)}"]`);
    if (row instanceof HTMLElement) setAnchor(row);
    void clearTaskCalendar(id)
      .then(() => {
        if (blocksEpoch.current === epoch) notifyWork();
      })
      .catch((caught) => {
        setFormError(caught instanceof ApiError ? caught.message : "Не удалось убрать задачу из календаря");
        if (editingRef.current === id && blocksEpoch.current === epoch) {
          const live = draftRef.current;
          if (live) {
            const next = { ...live, rrule: previousRule };
            draftRef.current = next;
            setDraft(next);
          }
          if (loaded.current) loaded.current = { ...loaded.current, rrule: previousRule };
          void listBlocksOf(id)
            .then((left) => {
              if (blocksEpoch.current === epoch && editingRef.current === id) setBlocks(left);
            })
            .catch(() => undefined);
        }
        notifyWork();
      });
  }

  const input = { ...fieldStyle(colors, type.body), height: type.body + 16, padding: "0 4px" };
  const visibleTasks = tasks.filter(
    (task) =>
      (task.status !== "archived" || showArchive) &&
      !hiddenStatuses.includes(task.status),
  );
  const today = wallClock(new Date().toISOString(), timeZone).date;
  const split = listSplit(visibleTasks, today, timeZone);
  const seriesOpen = collapsedGroups.includes("series:later:open");
  const openRow = editing ? tasks.find((item) => item.id === editing) : undefined;
  const seriesCard = openRow?.status === "series";
  const occurrenceCard = Boolean(
    openRow?.parent_id && tasks.find((item) => item.id === openRow.parent_id)?.status === "series",
  );

  return (
    <View style={{ flex: 1 }}>
      {draft && anchor ? (
        <EditorFrame anchor={anchor} colors={colors} label={editing ? "Задача" : "Новая задача"} onClose={dismiss} onSave={save} drop={editing ? { id: editing, kind: "task" } : null}>
          {occurrenceCard ? null : (
          <LabelMenu
            value={draft.label_text}
            labels={labels}
            colors={colors}
            fontSize={type.body}
            onChange={(label_text) => setDraft({ ...draft, label_text })}
            onDetach={(label_text) => {
              if (!editing) return;
              void updateTask(editing, { label_names: labelTokens(label_text) })
                .then(() => notifyWork())
                .catch((caught: unknown) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
            }}
          />
          )}
          <FieldRow icon="title" color={colors.text}>
            <div className="title-with-labels">
              <TitleField
                key={editing ?? `new-${composeToken}`}
                label="Название"
                value={draft.title}
                selectAll={editing !== null}
                hug={labelTokens(draft.label_text).length > 0}
                readOnly={occurrenceCard}
                onChange={(title) => setDraft({ ...draft, title })}
                style={{ ...input, textDecoration: taskDone(draft.status) ? "line-through" : "none" }}
              />
              {occurrenceCard ? null : (
              <LabelChips
                labels={chipsFromNames(labelTokens(draft.label_text), labels)}
                fontSize={type.body}
                inline
                onRemove={(item) => {
                  const label_text = labelTokens(draft.label_text).filter((name) => name.toLocaleLowerCase("ru") !== item.name.toLocaleLowerCase("ru")).join(" ");
                  setDraft({ ...draft, label_text });
                  if (!editing) return;
                  void updateTask(editing, { label_names: labelTokens(label_text) })
                    .then(() => notifyWork())
                    .catch((caught: unknown) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
                }}
              />
              )}
            </div>
          </FieldRow>
          {occurrenceCard ? null : (
          <FieldRow icon="notes" color={colors.text} top grow>
            <NativeArea
              label="Описание"
              value={draft.description ?? ""}
              onChange={(description) => setDraft({ ...draft, description })}
              style={input}
              rows={3}
              maxRows={10}
              checks
              paper={colors.background}
            />
          </FieldRow>
          )}
          {occurrenceCard ? null : (
          <FieldRow icon="priority_high" color={colors.text}>
            <ChoiceField
              label="Приоритет"
              value={String(draft.priority ?? 3)}
              onChange={(value) => setDraft({ ...draft, priority: Number(value) as 1 | 2 | 3 | 4 })}
              style={input}
              colors={colors}
              options={[
                { value: "1", label: "Высокий" },
                { value: "2", label: "Средний" },
                { value: "3", label: "Обычный" },
                { value: "4", label: "Низкий" },
              ]}
            />
          </FieldRow>
          )}
          {seriesCard ? null : (
          <FieldRow icon="view_kanban" color={colors.text}>
            <ChoiceField
              label="Статус"
              value={draft.status}
              onChange={(value) => setDraft({ ...draft, status: value as Task["status"] })}
              style={input}
              colors={colors}
              options={TASK_STATUS_OPTIONS}
            />
          </FieldRow>
          )}
          {seriesCard || occurrenceCard ? null : (
          <FieldRow icon="calendar_today" color={colors.text}>
            <DeadlineField
              value={draft.deadline?.slice(0, 10) ?? ""}
              today={wallClock(new Date().toISOString(), timeZone).date}
              weekStart={weekStart}
              colors={colors}
              style={input}
              plain={taskDone(draft.status)}
              onChange={(value) => setDraft({ ...draft, deadline: value ? `${value}T00:00:00Z` : null })}
            />
          </FieldRow>
          )}
          {blocks.length > 0 ? (
            <div
              className="calendar-bind"
              style={{ "--bind-line": colors.frame, "--bind-fill": colors.background, color: colors.text } as CSSProperties}
            >
              <div className="time-split">
              <div className="time-split-main">
              {blocks.map((block) => {
                const shown = face?.id === block.id ? { ...block, starts_at: face.startsAt, ends_at: face.endsAt } : block;
                const clock = wallClock(shown.starts_at, timeZone);
                const placed = Math.max(1, Math.round((Date.parse(shown.ends_at) - Date.parse(shown.starts_at)) / 60000));
                const pending = loaded.current && loaded.current.duration_minutes !== draft.duration_minutes ? draft.duration_minutes : null;
                const minutes = pending ?? placed;
                const moveBlock = (date: string, start: number) => {
                  if (!date) return;
                  const startsAt = zonedStamp(date, start, timeZone);
                  const length = Date.parse(shown.ends_at) - Date.parse(shown.starts_at);
                  const endsAt = new Date(Date.parse(startsAt) + Math.max(length, 60_000)).toISOString();
                  previewTaskBlock(null);
                  void moveTaskBlock(block.id, startsAt)
                    .then(() => {
                      const next = blocks.map((row) => (row.id === block.id ? { ...row, starts_at: startsAt, ends_at: endsAt } : row));
                      setBlocks(next);
                      const first = next.reduce((best, row) => (row.starts_at < best.starts_at ? row : best));
                      const clock = wallClock(first.starts_at, timeZone);
                      const time = clockLabel(clock.minutes);
                      setDraft((current) => {
                        if (!current?.rrule) return current;
                        const parts = parseRepeat(current.rrule);
                        const nextRule = {
                          ...parts,
                          time,
                          month: parts.freq === "YEARLY" ? String(Number(clock.date.slice(5, 7))) : parts.month,
                          monthDay: parts.freq === "YEARLY" ? String(Number(clock.date.slice(8, 10))) : parts.monthDay,
                        };
                        const rule = repeatRule(nextRule);
                        if (rule === current.rrule) return current;
                        return { ...current, rrule: rule };
                      });
                      notifyWork();
                    })
                    .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось перенести блок"));
                };
                return (
                  <WhenRow
                    key={block.id}
                    start={clock.minutes}
                    duration={minutes}
                    colors={colors}
                    style={input}
                    date={showBlockDate ? clock.date : undefined}
                    onDate={showBlockDate ? (date) => moveBlock(date, clock.minutes) : undefined}
                    onStart={(start) => moveBlock(clock.date, start)}
                    onDuration={(next) => setDraft({ ...draft, duration_minutes: next })}
                    weekStart={weekStart}
                  />
                );
              })}
              {editing
                ? blocks.map((block) => {
                    const shown = face?.id === block.id ? { ...block, starts_at: face.startsAt, ends_at: face.endsAt } : block;
                    const clock = wallClock(shown.starts_at, timeZone);
                    return (
                      <FieldRow key={`reminder-${block.id}`} icon="notifications" color={colors.text}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          {blocks.length > 1 ? (
                            <Text style={{ color: colors.text, opacity: 0.72, fontFamily: "Roboto, sans-serif" }}>
                              {dayLabel(clock.date)} {clockLabel(clock.minutes)}
                            </Text>
                          ) : null}
                          <ReminderFields
                            objectId={editing}
                            blockId={block.id}
                            colors={colors}
                            input={input}
                            defaultMinutes={defaultMinutes}
                          />
                        </View>
                      </FieldRow>
                    );
                  })
                : null}
              {occurrenceCard ? null : (
              <RepeatRow
                rule={draft.rrule}
                colors={colors}
                style={input}
                seed={repeatSeed(blocks, timeZone)}
                weekStart={weekStart}
                anchorDate={repeatAnchor(blocks, timeZone)}
                onChange={(rrule) => setDraft({ ...draft, rrule })}
              />
              )}
              {editing
                ? blocks.map((block) => {
                    const shown = face?.id === block.id ? { ...block, starts_at: face.startsAt, ends_at: face.endsAt } : block;
                    return (
                      <RoadRow
                        key={`road-${block.id}`}
                        points={shown.route_points}
                        travel={shown.travel_minutes}
                        addresses={addresses}
                        colors={colors}
                        style={input}
                        onChange={(next) => {
                          void setTaskBlockRoad(
                            shown.id,
                            shown.starts_at,
                            shown.ends_at,
                            next.points,
                            next.travel,
                          )
                              .then((saved) => {
                                setBlocks((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
                                notifyWork();
                              })
                              .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить дорогу"));
                          }}
                        />
                    );
                  })
                : null}
              </div>
              <div className="time-split-side">
                {blocks.map((block) => {
                  const shown = face?.id === block.id ? { ...block, starts_at: face.startsAt, ends_at: face.endsAt } : block;
                  return (
                    <BufferControls
                      key={`time-${block.id}`}
                      before={shown.buffer_before_minutes}
                      after={shown.buffer_after_minutes}
                      travel={shown.travel_minutes}
                      colors={colors}
                      fontSize={type.body}
                      onTravel={(travel) => {
                        void setTaskBlockRoad(shown.id, shown.starts_at, shown.ends_at, shown.route_points, travel)
                          .then((saved) => {
                            setBlocks((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
                            notifyWork();
                          })
                          .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить дорогу"));
                      }}
                      onChange={(before, after) => {
                        void setTaskBlockBuffer(block.id, block.starts_at, block.ends_at, before, after)
                          .then((saved) => {
                            setBlocks((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
                            notifyWork();
                          })
                          .catch((caught) => setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить буфер"));
                      }}
                    />
                  );
                })}
              </div>
              </div>
              {occurrenceCard ? null : (
              <button type="button" className="calendar-bind-remove" onClick={removeFromCalendar}>
                Удалить из календаря
              </button>
              )}
            </div>
          ) : null}
          {seriesCard && blocks.length === 0 ? (
            <RepeatRow
              rule={draft.rrule}
              colors={colors}
              style={input}
              seed={parseRepeat(draft.rrule)}
              weekStart={weekStart}
              anchorDate={wallClock(new Date().toISOString(), timeZone).date}
              onChange={(rrule) => setDraft({ ...draft, rrule })}
            />
          ) : null}
          {occurrenceCard ? null : (
          <>
          <FieldRow icon="link" color={colors.text} top={(draft.links?.length ?? 0) > 0 || draft.link_entry.length > 0}>
            <LinksField
              links={draft.links ?? []}
              entry={draft.link_entry}
              title={draft.title}
              description={draft.description}
              domain={siyuanDomain}
              colors={colors}
              fontSize={type.body}
              onChange={(links, link_entry) => setDraft({ ...draft, links, link_entry })}
            />
          </FieldRow>
          <FieldRow icon="sticky_note_2" color={colors.text} top={(tasks.find((item) => item.id === editing)?.notes ?? []).length > 0}>
            <NoteLinksField
              ownerId={editing}
              ownerKind="task"
              items={(tasks.find((item) => item.id === editing)?.notes ?? []).map((item) => ({ ...item, type: "note" as const }))}
              colors={colors}
              fontSize={type.body}
              onError={setFormError}
              onOpen={(item) => {
                void finish().then((ok) => {
                  if (ok) requestOpen({ kind: "note", id: item.id });
                });
              }}
            />
          </FieldRow>
          <FieldRow icon="folder" color={colors.text}>
            <ProjectField
              value={draft.project_text}
              projects={projects}
              colors={colors}
              style={input}
              onChange={(project_text) => setDraft({ ...draft, project_text })}
            />
          </FieldRow>
          </>
          )}
          {editing && !occurrenceCard ? (
            <FieldRow icon="account_tree" color={colors.text} top>
              <Subtasks
                parentId={editing}
                tasks={tasks}
                series={seriesCard}
                timeZone={timeZone}
                colors={colors}
                fontSize={type.body}
                fragment={tasks.find((item) => item.id === editing)?.fragment ?? null}
                onOpen={(task, node) => openTask(task, node)}
                onAdd={(node) => void addChild(editing, node)}
                onOpenNote={onOpenNote}
              />
            </FieldRow>
          ) : null}
          {formError ? <Text style={{ color: colors.danger, marginBottom: 8, fontFamily: "Roboto, sans-serif" }}>{formError}</Text> : null}
          <div className="editor-actions">
            {editing && !occurrenceCard ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Удалить" onPress={() => { void confirmDelete(seriesCard ? "Удалить серию?" : "Удалить задачу?").then((ok) => { if (!ok) return; void deleteTask(editing).then(() => { close(); notifyWork(); return load(); }); }); }} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {createElement("span", { className: "material-symbols-outlined", style: { color: colors.danger, fontSize: 20 }, "aria-hidden": true }, "delete")}
                <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>Удалить</Text>
              </Pressable>
            ) : <View />}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable accessibilityRole="button" onPress={close} style={quietButton()}>
                <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Отмена</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void save()} style={saveButton(colors)}>
                <Text style={{ color: colors.onSave, fontFamily: "Roboto, sans-serif" }}>Сохранить</Text>
              </Pressable>
            </View>
          </div>
        </EditorFrame>
      ) : null}
      <ScrollView style={{ flex: 1 }}>
        <div ref={panelRef} className="task-list-host">
        <View style={{ padding: 12 }}>
          {loading ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Загрузка</Text> : null}
          {error ? <Text style={{ color: colors.danger, marginBottom: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
          {!loading && split.work.length === 0 && split.series.length === 0 ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Задач нет</Text> : null}
          <GroupedTasks
            tasks={split.work}
            grouping={grouping}
            collapsed={collapsedGroups}
            colors={colors}
            fontSize={type.body}
            today={today}
            selectedId={editing}
            labels={labels}
            onRemoveTag={removeTag}
            onOpen={openTask}
            onToggleGroup={onToggleGroup}
            openSubs={openSubs}
            onToggleSub={(id) => setOpenSubs((rows) => (rows.includes(id) ? rows.filter((item) => item !== id) : [...rows, id]))}
            onAddChild={(id, node) => void addChild(id, node)}
          />
          {split.series.length > 0 ? (
            <div style={{ minWidth: 0 }}>
              <GroupHeading title="Серии" collapsed={!seriesOpen} colors={colors} fontSize={type.body} onToggle={() => onToggleGroup("series:later:open")} />
              {seriesOpen
                ? split.series.map((task) => {
                    const when = seriesNextDate(tasks, task.id, timeZone);
                    return (
                      <TaskRow
                        key={task.id}
                        task={task}
                        title={when ? `${task.title} · ${when}` : task.title}
                        colors={colors}
                        fontSize={type.body}
                        today={today}
                        selected={editing === task.id}
                        labels={labels}
                        onRemoveTag={removeTag}
                        onOpen={openTask}
                      />
                    );
                  })
                : null}
            </div>
          ) : null}
        </View>
        </div>
      </ScrollView>
      <ArchiveToggle shown={showArchive} colors={colors} fontSize={type.body} onToggle={onToggleArchive} />
    </View>
  );
}

function GroupedTasks({
  tasks,
  grouping,
  collapsed,
  colors,
  fontSize,
  today,
  selectedId,
  labels,
  onRemoveTag,
  onOpen,
  onToggleGroup,
  openSubs,
  onToggleSub,
  onAddChild,
}: {
  tasks: Task[];
  grouping: TaskGrouping;
  collapsed: readonly string[];
  colors: Palette;
  fontSize: number;
  today: string;
  selectedId: string | null;
  labels: { id: string; name: string; color: string | null }[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (task: Task, node: HTMLElement) => void;
  onToggleGroup: (key: string) => void;
  openSubs: readonly string[];
  onToggleSub: (id: string) => void;
  onAddChild: (id: string, node: HTMLElement) => void;
}) {
  const groups = groupTasks(tasks, grouping) ?? [{ key: "", title: "", tasks }];
  return (
    <>
      {groups.map((group) => {
        const closed = group.key !== "" && collapsed.includes(group.key);
        const ids = new Set(group.tasks.map((task) => task.id));
        const rows = grouping === "none"
          ? group.tasks.filter((task) => !task.parent_id || !ids.has(task.parent_id))
          : group.tasks;
        return (
          <div key={group.key || "all"} style={{ minWidth: 0 }}>
            {group.key ? (
              <GroupHeading title={group.title} collapsed={closed} colors={colors} fontSize={fontSize} onToggle={() => onToggleGroup(group.key)} />
            ) : null}
            {closed
              ? null
              : rows.map((task) => {
                  const kids = grouping === "none" ? group.tasks.filter((item) => item.parent_id === task.id) : [];
                  const open = openSubs.includes(task.id);
                  return (
                    <div key={task.id}>
                      <TaskRow task={task} colors={colors} fontSize={fontSize} today={today} selected={selectedId === task.id} labels={labels} onRemoveTag={onRemoveTag} onOpen={onOpen} kids={kids.length} open={open} onToggleSub={() => onToggleSub(task.id)} onAddChild={(node) => onAddChild(task.id, node)} />
                      {open ? kids.map((child) => (
                        <TaskRow key={child.id} task={child} colors={colors} fontSize={fontSize} today={today} selected={selectedId === child.id} labels={labels} onRemoveTag={onRemoveTag} onOpen={onOpen} nested />
                      )) : null}
                    </div>
                  );
                })}
          </div>
        );
      })}
    </>
  );
}

function TaskRow({
  task,
  title,
  colors,
  fontSize,
  today,
  selected,
  labels,
  onRemoveTag,
  onOpen,
  kids = 0,
  open = false,
  nested = false,
  onToggleSub,
  onAddChild,
}: {
  task: Task;
  title?: string;
  colors: Palette;
  fontSize: number;
  today: string;
  selected: boolean;
  labels: { id: string; name: string; color: string | null }[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (task: Task, node: HTMLElement) => void;
  kids?: number;
  open?: boolean;
  nested?: boolean;
  onToggleSub?: () => void;
  onAddChild?: (node: HTMLElement) => void;
}) {
  const { setNodeRef, listeners, transform } = useTaskDrag(task.id, task.title);
  const dragging = useDragFlag();
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-editor-anchor="record"
      data-record-id={task.id}
      className={nested ? "task-row subtask-row" : "task-row"}
      role="button"
      aria-label={task.on_calendar ? `${title ?? task.title}, на сетке` : (title ?? task.title)}
      onClick={(event) => {
        if (dragging.current) return;
        onOpen(task, event.currentTarget);
      }}
      style={{
        display: "flow-root",
        boxSizing: "border-box",
        minWidth: 0,
        maxWidth: "100%",
        marginBottom: 8,
        overflow: "hidden",
        overflowWrap: "anywhere",
        padding: 8,
        border: `1px solid ${colors.outline}`,
        borderRadius: 8,
        background: selected ? colors.today : colors.surface,
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        lineHeight: `${taskLine(fontSize)}px`,
        cursor: "grab",
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
      }}
    >
      {kids > 0 ? (
        <button type="button" className="subtask-toggle" aria-label={open ? "Свернуть подзадачи" : "Подзадачи"} style={{ color: colors.text }} onClick={(event) => { event.stopPropagation(); onToggleSub?.(); }}>
          <span className="material-symbols-outlined" aria-hidden>{open ? "expand_more" : "chevron_right"}</span>
        </button>
      ) : null}
      <TaskFace
        title={title ?? task.title}
        priority={task.priority}
        done={taskDone(task.status)}
        deadline={task.deadline}
        today={today}
        onCalendar={task.on_calendar === true}
        notes={task.notes ?? []}
        tags={chipsOf(task.label_ids, labels)}
        onRemoveTag={(label) => onRemoveTag(task, label)}
        colors={colors}
        fontSize={fontSize}
      />
      {onAddChild ? (
        <button type="button" className="task-sub-add" aria-label="Подзадача" style={{ color: colors.text }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onAddChild(event.currentTarget); }}>+</button>
      ) : null}
    </div>
  );
}

function saveButton(colors: Palette) {
  return { backgroundColor: colors.save, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 };
}

function quietButton() {
  return { paddingHorizontal: 12, paddingVertical: 8 };
}

function repeatAnchor(rows: TaskBlock[], timeZone: string): string {
  const first = rows.reduce((best, row) => (row.starts_at < best.starts_at ? row : best), rows[0]);
  return first ? wallClock(first.starts_at, timeZone).date : "2026-01-05";
}

function repeatSeed(rows: TaskBlock[], timeZone: string): RepeatParts {
  const first = rows.reduce((best, row) => (row.starts_at < best.starts_at ? row : best), rows[0]);
  const clock = first ? wallClock(first.starts_at, timeZone) : { date: "2026-01-05", minutes: 9 * 60 };
  const day = weekdayCode(clock.date);
  return {
    freq: "",
    day,
    days: [day],
    month: String(Number(clock.date.slice(5, 7))),
    monthDay: String(Number(clock.date.slice(8, 10))),
    time: clockLabel(clock.minutes),
  };
}

function Subtasks({
  parentId,
  tasks,
  series = false,
  timeZone,
  colors,
  fontSize,
  fragment,
  onOpen,
  onAdd,
  onOpenNote,
}: {
  parentId: string;
  tasks: Task[];
  series?: boolean;
  timeZone: string;
  colors: Palette;
  fontSize: number;
  fragment: Task["fragment"];
  onOpen: (task: Task, node: HTMLElement) => void;
  onAdd: (node: HTMLElement) => void;
  onOpenNote?: (id: string, title: string, block: string) => void;
}) {
  const children = series ? seriesHistory(tasks, parentId) : tasks.filter((task) => task.parent_id === parentId);
  return (
    <div className="subtask-block" style={{ color: colors.text, fontSize }}>
      {fragment && !series ? (
        <button type="button" className="subtask-note" onClick={() => onOpenNote?.(fragment.note_id, fragment.note_title, fragment.block_id)}>
          {fragment.note_title}
        </button>
      ) : null}
      {children.map((task) => (
        <button key={task.id} type="button" className={taskDone(task.status) ? "subtask-line is-done" : "subtask-line"} onClick={(event) => onOpen(task, event.currentTarget)}>
          <span className={taskDone(task.status) ? "subtask-mark is-done" : "subtask-mark"} aria-hidden />
          <span>{series ? occurrenceWhen(task.block_start, timeZone) : task.title}</span>
        </button>
      ))}
      {series ? null : (
        <button type="button" className="task-sub-add" aria-label="Подзадача" onClick={(event) => onAdd(event.currentTarget)}>+</button>
      )}
    </div>
  );
}
