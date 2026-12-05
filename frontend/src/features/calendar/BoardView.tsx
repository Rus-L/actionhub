import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions } from "react-native";

import { ApiError } from "../../api/client";
import { listLabels, listTasks, orderTasks, TASK_STATUS_OPTIONS, taskDone, updateTask, type Label, type Task, type TaskBody } from "../../api/work";
import { chipsOf, type LabelTone } from "../work/labelColor";
import { signalLabelDrop } from "../work/detachLabel";
import type { TaskGrouping } from "../../store/viewState";
import type { Palette } from "../../theme/tokens";
import { TaskFace, taskLine } from "../tasks/taskFace";
import { GroupHeading } from "../tasks/GroupingSelect";
import { boardTasks } from "../tasks/seriesList";
import { groupTasks, laneFields, placeInCell, sortBoard, type LaneFields, type TaskGroup } from "../tasks/taskGroups";
import { dismissPopup } from "../work/popup";
import { notifyWork, subscribeWork } from "./refresh";

export function BoardView({
  colors,
  fontSize,
  today,
  timeZone,
  hiddenStatuses,
  onOpenTask,
  onAddTask,
  grouping,
  collapsed,
  onToggleGroup,
  collapsedColumns,
  onToggleColumn,
  showArchive,
}: {
  colors: Palette;
  fontSize: number;
  today: string;
  timeZone: string;
  hiddenStatuses: Task["status"][];
  onOpenTask: (taskId: string, anchor: HTMLElement) => void;
  onAddTask: (status: Task["status"], anchor: HTMLElement, lane?: LaneFields) => void;
  grouping: TaskGrouping;
  collapsed: readonly string[];
  onToggleGroup: (key: string) => void;
  collapsedColumns: readonly string[];
  onToggleColumn: (status: Task["status"]) => void;
  showArchive: boolean;
}) {
  const narrow = useWindowDimensions().width < 840;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const suppressUntil = useRef(0);
  const [dragTask, setDragTask] = useState<Task | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const columns = TASK_STATUS_OPTIONS.filter(
    (item) => (item.value !== "archived" || showArchive) && !hiddenStatuses.includes(item.value),
  ).map((item) => ({ status: item.value, title: item.label }));

  useEffect(() => {
    let live = true;
    const load = () => {
      Promise.all([listTasks(), listLabels()])
        .then(([rows, marks]) => {
          if (!live) return;
          setTasks(rows);
          setLabels(marks);
          setError("");
          setLoading(false);
        })
        .catch((caught: unknown) => {
          if (!live) return;
          setError(caught instanceof ApiError ? caught.message : "Не удалось загрузить доску");
          setLoading(false);
        });
    };
    load();
    const stop = subscribeWork(() => {
      if (live) load();
    });
    return () => {
      live = false;
      stop();
    };
  }, []);

  const cards = boardTasks(tasks, today, timeZone);
  const laneMode = grouping === "priority" || grouping === "project";
  const shown = cards.filter((task) => columns.some((column) => column.status === task.status));
  const lanes = laneMode ? groupTasks(shown, grouping) : null;

  function statusIds(status: Task["status"]): string[] {
    const rows = cards.filter((task) => task.status === status);
    if (!laneMode) return sortBoard(rows).map((task) => task.id);
    return (groupTasks(rows, grouping) ?? []).flatMap((lane) => sortBoard(lane.tasks).map((task) => task.id));
  }

  function visibleIds(status: Task["status"], groupKey?: string): string[] {
    if (groupKey && lanes) {
      const lane = lanes.find((item) => item.key === groupKey);
      return sortBoard((lane?.tasks ?? []).filter((task) => task.status === status)).map((task) => task.id);
    }
    return sortBoard(shown.filter((task) => task.status === status)).map((task) => task.id);
  }

  function drop(event: DragEndEvent) {
    const taskId = event.active.data.current?.taskId;
    const over = event.over?.data.current;
    const status = over?.status as Task["status"] | undefined;
    if (typeof taskId !== "string" || !status || !event.over || !columns.some((item) => item.status === status)) return;
    const current = tasks.find((task) => task.id === taskId);
    if (!current) return;
    const groupKey = typeof over?.groupKey === "string" ? over.groupKey : undefined;
    const fields = groupKey ? laneFields(groupKey, String(over?.groupTitle ?? "")) : {};
    const patch: Partial<TaskBody> = {};
    if (current.status !== status) patch.status = status;
    if (fields.priority !== undefined && (current.priority ?? 3) !== fields.priority) patch.priority = fields.priority;
    if ("project_id" in fields && current.project_id !== (fields.project_id ?? null)) patch.project_id = fields.project_id ?? null;
    const beforeId = cardBefore(String(event.over.id), pointerY(event), taskId);
    const targetIds = statusIds(status);
    const sourceIds = current.status === status ? targetIds : statusIds(current.status);
    const nextTarget = placeInCell(targetIds, visibleIds(status, groupKey), taskId, beforeId);
    const nextSource = current.status === status ? nextTarget : sourceIds.filter((id) => id !== taskId);
    const orderChanged = nextTarget.join("|") !== targetIds.join("|") || nextSource.join("|") !== sourceIds.join("|");
    if (Object.keys(patch).length === 0 && !orderChanged) return;
    const moved: Task = {
      ...current,
      ...patch,
      project_title: "project_title" in fields ? fields.project_title ?? null : current.project_title,
    };
    const rank = new Map<string, number>();
    if (orderChanged) {
      nextTarget.forEach((id, index) => rank.set(id, index));
      if (current.status !== status) nextSource.forEach((id, index) => rank.set(id, index));
    }
    const previous = tasks;
    setTasks((rows) =>
      rows.map((task) => {
        const order = rank.get(task.id);
        if (task.id === taskId) return { ...moved, board_order: order ?? moved.board_order ?? null };
        return order == null ? task : { ...task, board_order: order };
      }),
    );
    void (async () => {
      try {
        if (Object.keys(patch).length > 0) await updateTask(taskId, patch);
        if (orderChanged) {
          await orderTasks(nextTarget);
          if (current.status !== status) await orderTasks(nextSource);
        }
        notifyWork();
      } catch (caught: unknown) {
        setError(caught instanceof ApiError ? caught.message : "Не удалось перенести задачу");
        const fresh = await listTasks().catch(() => previous);
        setTasks(fresh);
      }
    })();
  }

  function removeTag(task: Task, label: LabelTone) {
    if (!label.id) return;
    signalLabelDrop(task.id, label.name);
    void updateTask(task.id, { label_ids: task.label_ids.filter((id) => id !== label.id) })
      .then(() => notifyWork())
      .catch((caught: unknown) => setError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
  }

  const swimlanes = lanes && lanes.length > 0 ? lanes : null;

  useEffect(() => {
    if (!dragTask) return undefined;
    const root = document.documentElement;
    const previous = root.style.overflowX;
    root.style.overflowX = "clip";
    const nodes = [...document.querySelectorAll<HTMLElement>(".board-scroll")];
    const lefts = nodes.map((node) => node.scrollLeft);
    const hold = () => {
      nodes.forEach((node, index) => {
        if (node.scrollLeft !== lefts[index]) node.scrollLeft = lefts[index];
      });
    };
    nodes.forEach((node) => node.addEventListener("scroll", hold));
    const pageLeft = window.scrollX;
    const holdPage = () => {
      if (window.scrollX !== pageLeft) window.scrollTo(pageLeft, window.scrollY);
    };
    window.addEventListener("scroll", holdPage);
    return () => {
      root.style.overflowX = previous;
      nodes.forEach((node) => node.removeEventListener("scroll", hold));
      window.removeEventListener("scroll", holdPage);
    };
  }, [dragTask]);

  function beginDrag(event: DragStartEvent) {
    suppressUntil.current = Number.POSITIVE_INFINITY;
    const taskId = event.active.data.current?.taskId;
    setDragTask(typeof taskId === "string" ? tasks.find((task) => task.id === taskId) ?? null : null);
  }

  function endDrag(event?: DragEndEvent) {
    suppressUntil.current = Date.now() + 400;
    setDragTask(null);
    if (event) drop(event);
  }

  if (loading) return <Text style={{ color: colors.text, padding: 16, fontFamily: "Roboto, sans-serif" }}>Загрузка</Text>;
  return (
    <DndContext
      sensors={sensors}
      autoScroll={{ enabled: false, layoutShiftCompensation: false }}
      onDragStart={beginDrag}
      onDragEnd={endDrag}
      onDragCancel={() => endDrag()}
    >
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {error ? <Text style={{ color: colors.danger, paddingHorizontal: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
        {swimlanes ? (
          <Swimlanes
            columns={columns}
            lanes={swimlanes}
            colors={colors}
            fontSize={fontSize}
            today={today}
            labels={labels}
            onRemoveTag={removeTag}
            collapsed={collapsed}
            onToggleGroup={onToggleGroup}
            collapsedColumns={collapsedColumns}
            onToggleColumn={onToggleColumn}
            onOpen={(id, node) => {
              if (Date.now() < suppressUntil.current) return;
              onOpenTask(id, node);
            }}
            onEmpty={() => {
              if (Date.now() < suppressUntil.current) return;
              void dismissPopup();
            }}
            onAdd={onAddTask}
          />
        ) : (
          <div style={{ flex: 1, display: "flex", flexDirection: narrow ? "column" : "row", minWidth: 0, minHeight: 0, overflow: "hidden" }}>
            {columns.map((column, index) => (
              <Column
                key={column.status}
                status={column.status}
                title={column.title}
                lined={index > 0}
                tasks={sortBoard(shown.filter((task) => task.status === column.status))}
                colors={colors}
                fontSize={fontSize}
                today={today}
                labels={labels}
                onRemoveTag={removeTag}
                onOpen={(id, node) => {
                  if (Date.now() < suppressUntil.current) return;
                  onOpenTask(id, node);
                }}
                onEmpty={() => {
                  if (Date.now() < suppressUntil.current) return;
                  void dismissPopup();
                }}
                onAdd={onAddTask}
                folded={collapsedColumns.includes(column.status)}
                narrow={narrow}
                onToggle={() => onToggleColumn(column.status)}
              />
            ))}
          </div>
        )}
        <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
          {dragTask ? (
            <div
              style={{
                boxSizing: "border-box",
                width: "100%",
                height: "100%",
                overflow: "hidden",
                padding: 8,
                border: `1px solid ${colors.outline}`,
                borderRadius: 8,
                background: colors.surface,
                color: colors.text,
                fontFamily: "Roboto, sans-serif",
                fontSize,
                lineHeight: `${taskLine(fontSize)}px`,
                cursor: "grabbing",
              }}
            >
              <TaskFace
                title={dragTask.title}
                priority={dragTask.priority}
                done={taskDone(dragTask.status)}
                deadline={dragTask.deadline}
                today={today}
                onCalendar={dragTask.on_calendar === true}
                notes={dragTask.notes ?? []}
                tags={chipsOf(dragTask.label_ids, labels)}
                colors={colors}
                fontSize={fontSize}
              />
            </div>
          ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
}

function Swimlanes({
  columns,
  lanes,
  colors,
  fontSize,
  today,
  labels,
  onRemoveTag,
  collapsed,
  onToggleGroup,
  collapsedColumns,
  onToggleColumn,
  onOpen,
  onEmpty,
  onAdd,
}: {
  columns: { status: Task["status"]; title: string }[];
  lanes: TaskGroup<Task>[];
  colors: Palette;
  fontSize: number;
  today: string;
  labels: Label[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  collapsed: readonly string[];
  onToggleGroup: (key: string) => void;
  collapsedColumns: readonly string[];
  onToggleColumn: (status: Task["status"]) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
  onEmpty: () => void;
  onAdd: (status: Task["status"], anchor: HTMLElement, lane?: LaneFields) => void;
}) {
  const track = { display: "flex", minWidth: columns.reduce((sum, column) => sum + (collapsedColumns.includes(column.status) ? FOLDED_COLUMN : 180), 0) } as const;
  return (
    <div className="board-scroll" style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto" }}>
      <div style={{ ...track, position: "sticky", top: 0, zIndex: 1, background: colors.background, alignItems: "stretch", borderBottom: `1px solid ${colors.outline}` }}>
        {columns.map((column, index) => (
          <ColumnHead
            key={column.status}
            status={column.status}
            title={column.title}
            count={lanes.reduce((sum, lane) => sum + lane.tasks.filter((task) => task.status === column.status).length, 0)}
            folded={collapsedColumns.includes(column.status)}
            lined={index > 0}
            line={colors.outline}
            colors={colors}
            fontSize={fontSize}
            onToggle={() => onToggleColumn(column.status)}
          />
        ))}
      </div>
      {lanes.map((lane) => {
        const closed = collapsed.includes(lane.key);
        return (
          <div key={lane.key} style={{ borderTop: `1px solid ${colors.outline}` }}>
            <GroupHeading band title={lane.title} collapsed={closed} colors={colors} fontSize={fontSize} onToggle={() => onToggleGroup(lane.key)} />
            {closed ? null : (
              <div style={track}>
                {columns.map((column, index) => (
                  <LaneCell
                    key={column.status}
                    status={column.status}
                    lane={lane}
                    folded={collapsedColumns.includes(column.status)}
                    lined={index > 0}
                    line={colors.outline}
                    onToggle={() => onToggleColumn(column.status)}
                    tasks={sortBoard(lane.tasks.filter((task) => task.status === column.status))}
                    colors={colors}
                    fontSize={fontSize}
                    today={today}
                    labels={labels}
                    onRemoveTag={onRemoveTag}
                    onOpen={onOpen}
                    onEmpty={onEmpty}
                    onAdd={onAdd}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function LaneCell({
  status,
  lane,
  folded,
  lined,
  line,
  onToggle,
  tasks,
  colors,
  fontSize,
  today,
  labels,
  onRemoveTag,
  onOpen,
  onEmpty,
  onAdd,
}: {
  status: Task["status"];
  lane: TaskGroup<Task>;
  folded: boolean;
  lined: boolean;
  line: string;
  onToggle: () => void;
  tasks: Task[];
  colors: Palette;
  fontSize: number;
  today: string;
  labels: Label[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
  onEmpty: () => void;
  onAdd: (status: Task["status"], anchor: HTMLElement, lane?: LaneFields) => void;
}) {
  const fields = laneFields(lane.key, lane.title);
  const { setNodeRef, isOver } = useDroppable({
    id: `lane:${lane.key}:${status}`,
    data: { status, groupKey: lane.key, groupTitle: lane.title },
  });
  return (
    <div
      ref={setNodeRef}
      data-board-cell={`lane:${lane.key}:${status}`}
      onClick={(event) => {
        if (folded) {
          onToggle();
          return;
        }
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest("[data-editor-anchor], button, a, input, textarea, select")) return;
        onEmpty();
      }}
      style={{
        ...columnBox(folded),
        minHeight: 72,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: folded ? 0 : 8,
        borderLeft: lined ? `1px solid ${line}` : undefined,
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        background: isOver ? colors.today : "transparent",
      }}
    >
      {folded ? <CardSquares count={tasks.length} spread={false} /> : tasks.map((task) => (
        <Card key={task.id} task={task} colors={colors} fontSize={fontSize} today={today} labels={labels} onRemoveTag={onRemoveTag} onOpen={onOpen} />
      ))}
      {folded ? null : (
        <QuietAdd
          label={`Добавить задачу, ${lane.title}, ${statusName(status)}`}
          color={colors.text}
          onClick={(node) => onAdd(status, node, fields)}
        />
      )}
    </div>
  );
}

function statusName(status: Task["status"]) {
  return TASK_STATUS_OPTIONS.find((item) => item.value === status)?.label ?? status;
}

function QuietAdd({ label, color, onClick }: { label: string; color: string; onClick: (node: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      className="add-button add-button-quiet"
      data-editor-anchor="add"
      aria-label={label}
      onClick={(event) => onClick(event.currentTarget)}
      style={{ color, alignSelf: "flex-start", marginLeft: 0 }}
    >
      +
    </button>
  );
}

function Column({
  status,
  title,
  tasks,
  colors,
  fontSize,
  today,
  labels,
  onRemoveTag,
  onOpen,
  onEmpty,
  onAdd,
  folded,
  narrow,
  lined,
  onToggle,
}: {
  status: Task["status"];
  title: string;
  tasks: Task[];
  colors: Palette;
  fontSize: number;
  today: string;
  labels: Label[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
  onEmpty: () => void;
  onAdd: (status: Task["status"], anchor: HTMLElement, lane?: LaneFields) => void;
  folded: boolean;
  narrow: boolean;
  lined: boolean;
  onToggle: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}`, data: { status } });
  return (
    <div
      ref={setNodeRef}
      data-board-cell={`column:${status}`}
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest("[data-editor-anchor], button, a, input, textarea, select")) return;
        if (folded) {
          onToggle();
          return;
        }
        onEmpty();
      }}
      style={{
        flex: folded && !narrow ? "0 0 auto" : 1,
        width: folded && !narrow ? FOLDED_COLUMN : undefined,
        minWidth: folded && !narrow ? FOLDED_COLUMN : 0,
        minHeight: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        borderLeft: lined && !narrow ? `1px solid ${colors.outline}` : undefined,
        borderTop: lined && narrow ? `1px solid ${colors.outline}` : undefined,
        background: isOver ? colors.today : colors.background,
      }}
    >
      <ColumnTitle title={title} count={tasks.length} folded={folded} onToggle={onToggle} />
      <div style={{ flex: 1, minHeight: 0, overflowX: "hidden", overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, padding: folded ? 0 : 8, minWidth: 0 }}>
        {folded ? <CardSquares count={tasks.length} spread={narrow} /> : tasks.map((task) => (
          <Card key={task.id} task={task} colors={colors} fontSize={fontSize} today={today} labels={labels} onRemoveTag={onRemoveTag} onOpen={onOpen} />
        ))}
        {folded ? null : <QuietAdd label={`Добавить задачу, ${title}`} color={colors.text} onClick={(node) => onAdd(status, node)} />}
      </div>
    </div>
  );
}

const FOLDED_COLUMN = 96;

function ColumnHead({
  status,
  title,
  count,
  folded,
  lined,
  line,
  colors,
  fontSize,
  onToggle,
}: {
  status: Task["status"];
  title: string;
  count: number;
  folded: boolean;
  lined: boolean;
  line: string;
  colors: Palette;
  fontSize: number;
  onToggle: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column-head:${status}`, data: { status }, disabled: !folded });
  return (
    <div
      ref={setNodeRef}
      data-board-cell={`column-head:${status}`}
      style={{
        ...columnBox(folded),
        height: 32,
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        borderLeft: lined ? `1px solid ${line}` : undefined,
        background: folded && isOver ? colors.today : "transparent",
      }}
    >
      <ColumnTitle title={title} count={count} folded={folded} onToggle={onToggle} />
    </div>
  );
}

function columnBox(folded: boolean): { flex: string | number; width?: number; minWidth: number } {
  return folded ? { flex: "0 0 auto", width: FOLDED_COLUMN, minWidth: FOLDED_COLUMN } : { flex: 1, minWidth: 180 };
}

function ColumnTitle({
  title,
  count,
  folded,
  onToggle,
}: {
  title: string;
  count: number;
  folded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="board-column-head"
      aria-expanded={!folded}
      aria-label={`${folded ? "Развернуть" : "Свернуть"} ${title}`}
      onClick={onToggle}
    >
      <span className="material-symbols-outlined" aria-hidden>{folded ? "chevron_left" : "chevron_right"}</span>
      <span className="board-column-title">{title}</span>
      <span className="board-count">{count}</span>
    </button>
  );
}

function CardSquares({ count, spread }: { count: number; spread: boolean }) {
  if (count <= 0) return null;
  return (
    <div className={spread ? "board-squares is-spread" : "board-squares"} aria-hidden>
      {Array.from({ length: count }, (_, index) => <span key={index} className="board-square" />)}
    </div>
  );
}

function pointerY(event: DragEndEvent): number {
  const start = event.activatorEvent;
  const origin = start && "clientY" in start ? Number(start.clientY) : 0;
  return origin + event.delta.y;
}

function cardBefore(cellId: string, y: number, movingId: string): string | null {
  const node = document.querySelector(`[data-board-cell="${cellId}"]`);
  if (!(node instanceof HTMLElement)) return null;
  const cards = [...node.querySelectorAll<HTMLElement>("[data-task-id]")].filter((card) => card.dataset.taskId !== movingId);
  const hit = cards.find((card) => {
    const box = card.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  return hit?.dataset.taskId ?? null;
}

function Card({
  task,
  colors,
  fontSize,
  today,
  labels,
  onRemoveTag,
  onOpen,
}: {
  task: Task;
  colors: Palette;
  fontSize: number;
  today: string;
  labels: Label[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `board:${task.id}`, data: { taskId: task.id } });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-editor-anchor="record"
      data-task-id={task.id}
      data-note-drop={task.id}
      data-note-kind="task"
      role="button"
      aria-label={task.on_calendar ? `${task.title}, на сетке` : task.title}
      onClick={(event) => onOpen(task.id, event.currentTarget)}
      style={{
        display: "flow-root",
        boxSizing: "border-box",
        flex: "0 0 auto",
        minWidth: 0,
        maxWidth: "100%",
        overflow: "hidden",
        overflowWrap: "anywhere",
        padding: 8,
        border: `1px solid ${colors.outline}`,
        borderRadius: 8,
        background: colors.surface,
        color: colors.text,
        fontFamily: "Roboto, sans-serif",
        fontSize,
        lineHeight: `${taskLine(fontSize)}px`,
        cursor: "grab",
        opacity: isDragging ? 0.4 : 1,
      }}
    >
      <TaskFace
        title={task.title}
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
    </div>
  );
}
