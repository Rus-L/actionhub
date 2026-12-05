import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { listLabels, listTasks, taskDone, updateTask, type Label, type Task } from "../../api/work";
import { todayIso, wallClock } from "../../shared/week";
import { fontScale, type Palette } from "../../theme/tokens";
import { useDragFlag, useTaskDrag } from "../calendar/drag";
import { notifyWork, subscribeWork } from "../calendar/refresh";
import { signalLabelDrop } from "../work/detachLabel";
import { chipsOf, type LabelTone } from "../work/labelColor";
import { GroupHeading } from "./GroupingSelect";
import { TaskFace, taskLine } from "./taskFace";
import { isSeriesChild, occurrenceWaits, seriesIds } from "./seriesList";
import { todayBlocks } from "./todayBlocks";

export function TodayPanel({
  colors,
  fontSize,
  timeZone,
  hiddenStatuses,
  collapsed,
  onToggle,
  onOpen,
}: {
  colors: Palette;
  fontSize: "small" | "medium" | "large";
  timeZone: string;
  hiddenStatuses: Task["status"][];
  collapsed: readonly string[];
  onToggle: (key: string) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
}) {
  const type = fontScale(fontSize);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const today = todayIso(timeZone);
  const owners = seriesIds(tasks);
  const sections = todayBlocks(
    tasks
      .filter((task) => !occurrenceWaits(task, tasks, today, timeZone, 0))
      .map((task) => ({
        ...task,
        schedule_on: isSeriesChild(task, owners) && task.block_start ? wallClock(task.block_start, timeZone).date : null,
      })),
    today,
    hiddenStatuses,
  );

  useEffect(() => {
    let live = true;
    function load() {
      Promise.all([listTasks(), listLabels()])
        .then(([nextTasks, nextLabels]) => {
          if (!live) return;
          setTasks(nextTasks);
          setLabels(nextLabels);
          setError("");
        })
        .catch((caught: unknown) => {
          if (!live) return;
          setError(caught instanceof ApiError ? caught.message : "Не удалось загрузить задачи");
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }
    load();
    const stop = subscribeWork(load);
    return () => {
      live = false;
      stop();
    };
  }, []);

  function removeTag(task: Task, label: LabelTone) {
    if (!label.id) return;
    signalLabelDrop(task.id, label.name);
    void updateTask(task.id, { label_ids: task.label_ids.filter((id) => id !== label.id) })
      .then(() => notifyWork())
      .catch((caught: unknown) => setError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
  }

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 12 }}>
      {loading ? <span style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.body }}>Загрузка</span> : null}
      {error ? <span style={{ display: "block", color: colors.danger, fontFamily: "Roboto, sans-serif", fontSize: type.body, marginBottom: 8 }}>{error}</span> : null}
      {!loading && sections.length === 0 ? <span style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.body }}>Нет задач на сегодня</span> : null}
      {sections.map((section) => {
        const closed = collapsed.includes(section.key);
        return (
          <div key={section.key} style={{ minWidth: 0 }}>
            <GroupHeading title={section.title} collapsed={closed} colors={colors} fontSize={type.body} onToggle={() => onToggle(section.key)} />
            {closed ? null : section.groups ? (
              section.groups.map((group) => {
                const groupKey = `${section.key}:${group.key}`;
                const groupClosed = collapsed.includes(groupKey);
                return (
                  <div key={group.key} style={{ minWidth: 0, paddingLeft: 12 }}>
                    <GroupHeading title={group.title} collapsed={groupClosed} colors={colors} fontSize={type.body} onToggle={() => onToggle(groupKey)} />
                    {groupClosed ? null : group.tasks.map((task) => (
                      <TodayCard key={`${groupKey}:${task.id}`} task={task} block={groupKey} colors={colors} fontSize={type.body} today={today} labels={labels} onRemoveTag={removeTag} onOpen={onOpen} />
                    ))}
                  </div>
                );
              })
            ) : section.tasks.map((task) => (
              <TodayCard key={`${section.key}:${task.id}`} task={task} block={section.key} colors={colors} fontSize={type.body} today={today} labels={labels} onRemoveTag={removeTag} onOpen={onOpen} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function TodayCard({
  task,
  block,
  colors,
  fontSize,
  today,
  labels,
  onRemoveTag,
  onOpen,
}: {
  task: Task;
  block: string;
  colors: Palette;
  fontSize: number;
  today: string;
  labels: Label[];
  onRemoveTag: (task: Task, label: LabelTone) => void;
  onOpen: (taskId: string, anchor: HTMLElement) => void;
}) {
  const { setNodeRef, listeners, transform } = useTaskDrag(task.id, task.title, `today:${block}:${task.id}`);
  const dragging = useDragFlag();
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-editor-anchor="record"
      data-record-id={task.id}
      className="task-row"
      role="button"
      aria-label={task.on_calendar ? `${task.title}, на сетке` : task.title}
      onClick={(event) => {
        if (dragging.current) return;
        onOpen(task.id, event.currentTarget);
      }}
      style={{
        display: "flow-root",
        boxSizing: "border-box",
        flex: "0 0 auto",
        minWidth: 0,
        maxWidth: "100%",
        marginBottom: 8,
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
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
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
