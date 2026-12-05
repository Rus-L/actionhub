import { Fragment, createElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { ApiError } from "../../api/client";
import { saveReminder } from "../../api/notices";
import {
  createEvent,
  deleteEvent,
  listEventOccurrences,
  listEvents,
  listAddresses,
  listLabels,
  listProjects,
  listOccurrences,
  listTaskBlocks,
  listTasks,
  excludeEventOccurrence,
  moveEventOccurrence,
  setEventOccurrenceBuffer,
  moveOccurrence,
  moveTaskBlock,
  placeTaskBlock,
  updateEvent,
  updateTask,
  taskDone,
  type CalendarEvent,
  type EventOccurrence,
  type Label,
  type Project,
  type Occurrence,
  type Task,
  type TaskBlock,
} from "../../api/work";
import type { Profile } from "../../api/types";
import { commitLinkEntry, meetingMarks } from "../../shared/links";
import { meetingLinks } from "../../shared/meetings";
import {
  addDays,
  addMonths,
  continuesAfter,
  formatDay,
  formatMonth,
  formatRange,
  gridDays,
  anchoredScroll,
  hourHeightFor,
  showQuarterLines,
  zoomedHourHeight,
  MIN_HOUR_HEIGHT,
  minutesInZone,
  outsideWork,
  monthCells,
  scrollOffset,
  slotMinutes,
  spanOnDay,
  todayIso,
  wallClock,
  weekdayLabel,
  zonedStamp,
} from "../../shared/week";
import type { Palette } from "../../theme/tokens";
import { fontScale, priorityMark } from "../../theme/tokens";
import { DropColumn, gridClickSuppressed, useBindGrid, useEventDrag, useEventOccurrenceDrag } from "./drag";
import { StretchEdges } from "./StretchEdges";
import { ContinueMark, EventGridBody, eventFace, eventOpen, eventTone, GRID, GRID_RADIUS, type GridTone } from "./gridFace";
import { SideCar } from "./SideCar";
import { EventCard, type EventDraft } from "./EventCard";
import { OccurrenceMoveCard } from "./OccurrenceMoveCard";
import { occurrencesBesidesBlocks } from "./seriesBlocks";
import { SeriesChoice } from "./SeriesChoice";
import { labelText, labelTokens, withoutLabel } from "../work/labels";
import { chipsFromNames, chipsOf, type LabelTone } from "../work/labelColor";
import { signalLabelDrop, subscribeLabelDrop } from "../work/detachLabel";
import { requestOpen, subscribeNoteLinks } from "../work/noteLinks";
import { parseRepeat, repeatRule } from "../tasks/repeat";
import { NoticeBar } from "./NoticeBar";
import { clockLabel, DEFAULT_EVENT_MINUTES, endOnDay } from "./eventTime";
import { blockLengthSize, minuteLabel, showsBlockLength, spanMinutes } from "./minuteLabel";
import { bufferSpans, overlaps, paddedOnDay } from "./buffer";
import { roadLayout } from "./road";
import { assignLanes } from "./lanes";
import { notifyWork, previewTaskBlock, subscribeWork } from "./refresh";
import { rememberCard, rememberView, viewMemory, type OpenCard } from "../../store/viewState";
import { AgendaView } from "./AgendaView";
import { agendaSpan } from "./agendaRows";
import { CalendarChip, MonthView } from "./MonthView";
import { allDayChips } from "./monthChips";
import { RitualButton, RitualDay } from "./RitualDay";
import { OccurrenceBlock } from "./OccurrenceBlock";
import { TaskBlockView } from "./TaskBlock";
import { confirmDelete } from "../work/confirmDelete";
import { claimPopup, dismissPopup, releasePopup } from "../work/popup";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const GRID_EDGE_RIGHT = 8;
const GRID_EDGE_BOTTOM = 40;
const NOW = "#C62828";

type SeriesAsk =
  | { kind: "event"; occurrence: EventOccurrence; anchor: HTMLElement }
  | { kind: "task"; occurrence: Occurrence; anchor: HTMLElement; fromGrid: boolean }
  | { kind: "placed"; taskId: string; seriesId: string; anchor: HTMLElement };

type MoveEdit = {
  kind: "event" | "task";
  id: string;
  original: string;
  title: string;
  day: string;
  start: number;
  duration: number;
  anchor: HTMLElement;
  bufferBefore: number | null;
  bufferAfter: number | null;
  seriesBefore: number | null;
  seriesAfter: number | null;
};

function dash(top: number, color: string): CSSProperties {
  return {
    position: "absolute",
    top,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: color,
  };
}

function draftClock(current: EventDraft, day: string, start: number, end: number): EventDraft {
  const next: EventDraft = { ...current, day, start, end };
  if (!current.rrule || (current.day === day && current.start === start)) return next;
  const parts = parseRepeat(current.rrule);
  parts.time = clockLabel(start);
  if (parts.freq === "YEARLY") {
    parts.month = String(Number(day.slice(5, 7)));
    parts.monthDay = String(Number(day.slice(8, 10)));
  }
  next.rrule = repeatRule(parts);
  return next;
}

function occurrenceClock(startsAt: string, endsAt: string, timeZone: string): { day: string; start: number; duration: number } {
  const start = wallClock(startsAt, timeZone);
  const end = wallClock(endsAt, timeZone);
  return {
    day: start.date,
    start: start.minutes,
    duration: Math.max(1, endOnDay(start.date, start.minutes, end.date, end.minutes) - start.minutes),
  };
}

type Scale = "day" | "week" | "days7" | "fortnight" | "month" | "agenda";

function pageDays(scale: Scale): number {
  if (scale === "fortnight") return 14;
  if (scale === "week" || scale === "days7") return 7;
  return 1;
}

export function WeekGrid({
  profile,
  anchor,
  onAnchor,
  colors,
  onOpenTask,
  onOpenNote,
  requestedEvent = null,
  restoreCard = null,
}: {
  profile: Profile;
  anchor: string;
  onAnchor: (iso: string) => void;
  colors: Palette;
  onOpenTask: (taskId: string, anchor: HTMLElement, fromGrid?: boolean) => void;
  onOpenNote: (id: string, title: string) => void;
  requestedEvent?: { id: string; at: string; nonce: number } | null;
  restoreCard?: OpenCard | null;
}) {
  const type = fontScale(profile.font_size);
  const narrow = useWindowDimensions().width < 840;
  const today = todayIso(profile.timezone);
  const [ritualOpen, setRitualOpen] = useState(false);
  async function openRitual() {
    const opened = await claimPopup("ritual", async () => {
      setRitualOpen(false);
      releasePopup("ritual");
      return true;
    });
    if (opened) setRitualOpen(true);
  }
  function closeRitual() {
    setRitualOpen(false);
    releasePopup("ritual");
  }
  const tone = GRID[profile.theme === "dark" ? "dark" : "light"];
  const [scale, setScale] = useState<Scale>(() => viewMemory().scale);
  const restoredCard = useRef(false);
  const timed = scale === "day" || scale === "week" || scale === "days7" || scale === "fortnight";
  const days = timed
    ? gridDays(scale, anchor, profile.week_start)
    : scale === "agenda"
      ? agendaSpan(anchor)
      : [anchor];
  const monthDays = monthCells(anchor, profile.week_start);
  const rangeStart = scale === "month" ? monthDays[0] : days[0];
  const rangeEnd = scale === "month" ? addDays(monthDays[monthDays.length - 1], 1) : addDays(days[days.length - 1], 1);
  const heading = scale === "month"
      ? formatMonth(anchor)
      : scale === "day"
        ? `${formatDay(anchor)} ${anchor.slice(0, 4)}`
        : formatRange(days[0], days[days.length - 1]);
  const [now, setNow] = useState(() => new Date());
  const [viewport, setViewport] = useState(0);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [noticeEvent, setNoticeEvent] = useState<{ id: string; at: string } | null>(null);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [eventRepeats, setEventRepeats] = useState<EventOccurrence[]>([]);
  const [projectCatalog, setProjectCatalog] = useState<Project[]>([]);
  const [labelCatalog, setLabelCatalog] = useState<Label[]>([]);
  const [addresses, setAddresses] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<TaskBlock[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const allDayByDay = timed
    ? days.map((day) => allDayChips(day, tasks.filter((task) => !profile.hidden_task_statuses.some((status) => status === task.status)), profile.timezone))
    : [];
  const allDayShown = allDayByDay.some((rows) => rows.length > 0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [draftBlock, setDraftBlock] = useState<HTMLElement | null>(null);
  const [pinned, setPinned] = useState(false);
  const [ask, setAsk] = useState<SeriesAsk | null>(null);
  const [moveEdit, setMoveEdit] = useState<MoveEdit | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [stretch, setStretch] = useState<{ key: string; startsAt: string; endsAt: string } | null>(null);
  const moveRef = useRef<MoveEdit | null>(null);
  const saveMoveRef = useRef<() => Promise<boolean>>(async () => true);
  moveRef.current = moveEdit;
  const [formError, setFormError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [gridReady, setGridReady] = useState(false);
  const draftRef = useRef<EventDraft | null>(null);
  const stretchRef = useRef(stretch);
  const heldPreview = useRef<HTMLElement | null>(null);
  const bindDraftBlock = useCallback((node: HTMLDivElement | null) => {
    setDraftBlock((current) => {
      if (node) return current === node ? current : node;
      return current === heldPreview.current ? null : current;
    });
    heldPreview.current = node;
  }, []);
  const saveDraftRef = useRef<() => Promise<boolean>>(async () => true);
  const saving = useRef(false);
  draftRef.current = draft;
  stretchRef.current = stretch;
  useEffect(() => subscribeLabelDrop((objectId, name) => {
    const current = draftRef.current;
    if (!current || current.id !== objectId) return;
    const next = { ...current, labelText: withoutLabel(current.labelText, name) };
    draftRef.current = next;
    setDraft(next);
  }), []);
  function removeTaskLabel(taskId: string, ids: readonly string[] | undefined, label: LabelTone) {
    if (!label.id) return;
    signalLabelDrop(taskId, label.name);
    void updateTask(taskId, { label_ids: (ids ?? []).filter((id) => id !== label.id) })
      .then(() => notifyWork())
      .catch((caught: unknown) => setLoadError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
  }
  function removeEventLabel(eventId: string, ids: readonly string[] | undefined, label: LabelTone) {
    if (!label.id) return;
    signalLabelDrop(eventId, label.name);
    const names = chipsOf((ids ?? []).filter((id) => id !== label.id), labelCatalog).map((item) => item.name);
    void updateEvent(eventId, { label_names: names })
      .then(() => notifyWork())
      .catch((caught: unknown) => setLoadError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
  }
  useEffect(() => () => {
    void saveMoveRef.current().finally(() => {
      void saveDraftRef.current().finally(() => releasePopup("series"));
    });
  }, []);
  const [hourHeight, setHourHeight] = useState(() => viewMemory().hourHeight ?? MIN_HOUR_HEIGHT);
  const [scaleReady, setScaleReady] = useState(false);
  const scaleLocked = useRef(false);
  const nowMinutes = minutesInZone(profile.timezone, now);
  const lineTop = (nowMinutes / 60) * hourHeight;
  const scroller = useRef<WeekScroller | null>(null);
  const gridHost = useRef<HTMLDivElement | null>(null);
  const scrollTop = useRef(0);
  const heldScroll = useRef<number | null>(null);
  const zoomScroll = useRef<number | null>(null);
  const followed = useRef(true);
  const ignoreUntil = useRef(0);
  const placeKey = `${profile.day_start_hour}|${profile.timezone}`;
  const place = useRef(placeKey);
  if (place.current !== placeKey) {
    place.current = placeKey;
    followed.current = true;
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!followed.current || !scaleReady || viewport <= 0 || !timed) return;
    ignoreUntil.current = Date.now() + 80;
    scroller.current?.scrollTo({
      y: scrollOffset({
        viewportHeight: viewport,
        hourHeight,
        dayStartHour: profile.day_start_hour,
        nowMinutes,
      }),
      animated: false,
    });
  }, [scaleReady, hourHeight, profile.day_start_hour, nowMinutes, timed]);

  const wasTimed = useRef(timed);
  useLayoutEffect(() => {
    const entered = timed && !wasTimed.current;
    wasTimed.current = timed;
    if (!timed || !scaleReady || viewport <= 0) return;
    const y = followed.current
      ? scrollOffset({
          viewportHeight: viewport,
          hourHeight,
          dayStartHour: profile.day_start_hour,
          nowMinutes,
        })
      : entered
        ? heldScroll.current
        : scrollTop.current;
    if (y == null) return;
    scrollTop.current = y;
    ignoreUntil.current = Date.now() + 80;
    scroller.current?.scrollTo({ y, animated: false });
  }, [timed, scale, scaleReady, viewport, hourHeight, profile.day_start_hour]);

  useLayoutEffect(() => {
    if (zoomScroll.current == null) return;
    const next = zoomScroll.current;
    zoomScroll.current = null;
    scrollTop.current = next;
    ignoreUntil.current = Date.now() + 80;
    scroller.current?.scrollTo({ y: next, animated: false });
  }, [hourHeight]);

  useEffect(() => {
    const node = gridHost.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const pointerY = event.clientY - node.getBoundingClientRect().top;
      followed.current = false;
      setHourHeight((current) => {
        const next = zoomedHourHeight(current, event.deltaY, node.clientHeight, event.deltaMode);
        if (next === current) return current;
        zoomScroll.current = anchoredScroll(scrollTop.current, pointerY, current, next);
        rememberView({ hourHeight: next });
        return next;
      });
    };
    const onClick = (event: MouseEvent) => {
      if (gridClickSuppressed()) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-editor-anchor], .editor-pop, .confirm-layer, button, a, input, textarea, select, .stretch-edge, .buffer-band")) return;
      void dismissPopup();
    };
    node.addEventListener("wheel", onWheel, { passive: false, capture: true });
    node.addEventListener("click", onClick);
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("click", onClick);
    };
  }, [scale]);

  useEffect(() => subscribeWork(() => setRevision((value) => value + 1)), []);

  useBindGrid(hourHeight, (drop) => {
    const starts = zonedStamp(drop.day, drop.minutes, profile.timezone);
    const own = drop.kind === "event" || drop.kind === "block" ? drop.id : drop.original ? `${drop.id}:${drop.original}` : null;
    const minutes = dropMinutes(drop, events, eventRepeats, blocks, occurrences);
    const draftOwner = draft?.id ?? "draft";
    if (
      minutes > 0 &&
      (bufferHit(drop.day, drop.minutes, drop.minutes + minutes, own, events, eventRepeats, blocks, profile.timezone) ||
        (own !== draftOwner && draftBlocks(draft, drop.day, drop.minutes, drop.minutes + minutes)))
    ) {
      setLoadError("Это время занято буфером");
      return;
    }
    if (drop.kind === "event") {
      const event = events.find((item) => item.id === drop.id);
      if (!event) return;
      const duration = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime();
      const ends = new Date(new Date(starts).getTime() + Math.max(duration, 60_000)).toISOString();
      void updateEvent(event.id, {
        title: event.title,
        description: event.description,
        siyuan_url: event.siyuan_url,
        link: event.link,
        rrule: event.rrule,
        starts_at: starts,
        ends_at: ends,
      })
        .then(() => setRevision((value) => value + 1))
        .catch((caught: unknown) => {
          setLoadError(caught instanceof ApiError ? caught.message : "Не удалось перенести событие");
        });
      return;
    }
    if (drop.kind === "event-occurrence" && drop.original) {
      void moveEventOccurrence(drop.id, drop.original, starts)
        .then(() => notifyWork())
        .catch((caught: unknown) => {
          setLoadError(caught instanceof ApiError ? caught.message : "Не удалось перенести появление");
        });
      return;
    }
    if (drop.kind === "occurrence" && drop.original) {
      void moveOccurrence(drop.id, drop.original, starts)
        .then(() => notifyWork())
        .catch((caught: unknown) => {
          setLoadError(caught instanceof ApiError ? caught.message : "Не удалось перенести появление");
        });
      return;
    }
    const owned = blocks.filter((block) => block.task_id === drop.id);
    const existing = owned.length > 0 ? owned[owned.length - 1] : null;
    const job = drop.kind === "block"
      ? moveTaskBlock(drop.id, starts)
      : existing
        ? moveTaskBlock(existing.id, starts)
        : placeTaskBlock(drop.id, starts);
    void job.then(() => notifyWork()).catch((caught: unknown) => {
      setLoadError(caught instanceof ApiError ? caught.message : "Не удалось поставить задачу");
    });
  });

  function showStretchInCard(key: string, startsAt: string, endsAt: string) {
    const start = wallClock(startsAt, profile.timezone);
    const end = wallClock(endsAt, profile.timezone);
    const endMinutes = endOnDay(start.date, start.minutes, end.date, end.minutes);
    setDraft((current) => {
      if (!current || current.id !== key) return current;
      if (current.day === start.date && current.start === start.minutes && current.end === endMinutes) return current;
      const next = draftClock(current, start.date, start.minutes, endMinutes);
      draftRef.current = next;
      return next;
    });
    const moved = occurrenceClock(startsAt, endsAt, profile.timezone);
    setMoveEdit((current) => {
      if (!current || `${current.id}:${current.original}` !== key) return current;
      if (current.day === moved.day && current.start === moved.start && current.duration === moved.duration) return current;
      const next = { ...current, ...moved };
      moveRef.current = next;
      return next;
    });
  }

  function paintStretch(key: string, startsAt: string, endsAt: string): boolean {
    if (stretchBlocked(startsAt, endsAt, key, false)) {
      setLoadError("Это время занято буфером");
      return false;
    }
    setStretch((current) =>
      current?.key === key && current.startsAt === startsAt && current.endsAt === endsAt ? current : { key, startsAt, endsAt },
    );
    showStretchInCard(key, startsAt, endsAt);
    return true;
  }

  function paintDraft(startsAt: string, endsAt: string): boolean {
    if (stretchBlocked(startsAt, endsAt, draft?.id ?? "draft", true)) {
      setLoadError("Это время занято буфером");
      return false;
    }
    const start = wallClock(startsAt, profile.timezone);
    const end = wallClock(endsAt, profile.timezone);
    const endMinutes = endOnDay(start.date, start.minutes, end.date, end.minutes);
    setDraft((current) => {
      if (!current) return current;
      if (current.day === start.date && current.start === start.minutes && current.end === endMinutes) return current;
      const next = draftClock(current, start.date, start.minutes, endMinutes);
      draftRef.current = next;
      return next;
    });
    return true;
  }

  function stretchBlocked(startsAt: string, endsAt: string, own: string | null, skipDraft: boolean): boolean {
    const start = wallClock(startsAt, profile.timezone);
    const end = wallClock(endsAt, profile.timezone);
    let day = start.date;
    while (day <= end.date) {
      const span = spanOnDay(start, end, day);
      if (
        span &&
        (bufferHit(day, span.start, span.end, own, events, eventRepeats, blocks, profile.timezone) ||
          (!skipDraft && draftBlocks(draft, day, span.start, span.end)))
      ) {
        return true;
      }
      day = addDays(day, 1);
      if (day > addDays(start.date, 3)) break;
    }
    return false;
  }

  function restoreStretchCard(key: string) {
    const event = events.find((row) => row.id === key);
    if (event) {
      showStretchInCard(event.id, event.starts_at, event.ends_at);
      return;
    }
    const occurrence = eventRepeats.find((row) => `${row.event_id}:${row.original_starts_at}` === key);
    if (occurrence) {
      showStretchInCard(key, occurrence.starts_at, occurrence.ends_at);
      return;
    }
    const block = blocks.find((row) => row.id === key);
    if (block) {
      previewTaskBlock(null);
      return;
    }
    const repeated = occurrences.find((row) => `${row.task_id}:${row.original_starts_at}` === key);
    if (repeated) showStretchInCard(key, repeated.starts_at, repeated.ends_at);
    else previewTaskBlock(null);
  }

  function shownTask(block: TaskBlock): TaskBlock {
    if (!stretch) return block;
    if (stretch.key !== block.id && stretch.key !== `${block.task_id}:${block.id}`) return block;
    if (block.starts_at === stretch.startsAt && block.ends_at === stretch.endsAt) return block;
    return { ...block, starts_at: stretch.startsAt, ends_at: stretch.endsAt };
  }

  function commitTaskStretch(block: TaskBlock, startsAt: string, endsAt: string) {
    if (stretchBlocked(startsAt, endsAt, block.id, false)) {
      setStretch(null);
      previewTaskBlock(null);
      setLoadError("Это время занято буфером");
      return;
    }
    previewTaskBlock({ id: block.id, startsAt, endsAt });
    void moveTaskBlock(block.id, startsAt, endsAt)
      .then((saved) => {
        setBlocks((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
        setStretch(null);
        previewTaskBlock({ id: saved.id, startsAt: saved.starts_at, endsAt: saved.ends_at });
        notifyWork();
      })
      .catch((caught: unknown) => {
        setStretch(null);
        previewTaskBlock(null);
        setLoadError(caught instanceof ApiError ? caught.message : "Не удалось изменить задачу");
      });
  }

  function commitTaskOccurrenceStretch(block: TaskBlock, startsAt: string, endsAt: string) {
    const key = `${block.task_id}:${block.id}`;
    if (stretchBlocked(startsAt, endsAt, key, false)) {
      setStretch(null);
      restoreStretchCard(key);
      setLoadError("Это время занято буфером");
      return;
    }
    showStretchInCard(key, startsAt, endsAt);
    void moveOccurrence(block.task_id, block.id, startsAt, endsAt)
      .then((saved) => {
        setOccurrences((rows) =>
          rows.map((row) =>
            row.task_id === saved.task_id && row.original_starts_at === saved.original_starts_at ? saved : row,
          ),
        );
        setStretch(null);
        showStretchInCard(`${saved.task_id}:${saved.original_starts_at}`, saved.starts_at, saved.ends_at);
        notifyWork();
      })
      .catch((caught: unknown) => {
        setStretch(null);
        restoreStretchCard(key);
        setLoadError(caught instanceof ApiError ? caught.message : "Не удалось изменить задачу");
      });
  }

  function commitEventStretch(event: CalendarEvent, startsAt: string, endsAt: string) {
    if (stretchBlocked(startsAt, endsAt, event.id, draft?.id === event.id)) {
      setStretch(null);
      restoreStretchCard(event.id);
      setLoadError("Это время занято буфером");
      return;
    }
    showStretchInCard(event.id, startsAt, endsAt);
    void updateEvent(event.id, {
      title: event.title,
      description: event.description,
      siyuan_url: event.siyuan_url,
      link: event.link,
      rrule: event.rrule,
      starts_at: startsAt,
      ends_at: endsAt,
    })
      .then((saved) => {
        setEvents((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
        setStretch(null);
        showStretchInCard(saved.id, saved.starts_at, saved.ends_at);
        setRevision((value) => value + 1);
      })
      .catch((caught: unknown) => {
        setStretch(null);
        restoreStretchCard(event.id);
        setLoadError(caught instanceof ApiError ? caught.message : "Не удалось изменить событие");
      });
  }

  function commitOccurrenceStretch(occurrence: EventOccurrence, startsAt: string, endsAt: string) {
    const own = `${occurrence.event_id}:${occurrence.original_starts_at}`;
    if (stretchBlocked(startsAt, endsAt, own, false)) {
      setStretch(null);
      restoreStretchCard(own);
      setLoadError("Это время занято буфером");
      return;
    }
    showStretchInCard(own, startsAt, endsAt);
    void moveEventOccurrence(occurrence.event_id, occurrence.original_starts_at, startsAt, endsAt)
      .then((saved) => {
        setEventRepeats((rows) =>
          rows.map((row) =>
            row.event_id === saved.event_id && row.original_starts_at === saved.original_starts_at ? saved : row,
          ),
        );
        setStretch(null);
        showStretchInCard(`${saved.event_id}:${saved.original_starts_at}`, saved.starts_at, saved.ends_at);
        notifyWork();
      })
      .catch((caught: unknown) => {
        setStretch(null);
        restoreStretchCard(own);
        setLoadError(caught instanceof ApiError ? caught.message : "Не удалось изменить событие");
      });
  }

  useEffect(() => {
    let live = true;
    setGridReady(false);
    const from = zonedStamp(rangeStart, 0, profile.timezone);
    const to = zonedStamp(rangeEnd, 0, profile.timezone);
    Promise.all([
      listEvents(from, to),
      listTaskBlocks(from, to),
      listTasks(),
      listOccurrences(from, to),
      listEventOccurrences(from, to),
      listLabels(),
      listProjects(),
      listAddresses(),
    ])
      .then(([rows, placed, listed, repeated, repeatedEvents, nextLabels, nextProjects, nextAddresses]) => {
        if (!live) return;
        setEvents(rows);
        setBlocks(placed);
        setTasks(listed);
        setOccurrences(repeated);
        setEventRepeats(repeatedEvents);
        setProjectCatalog(nextProjects);
        setLabelCatalog(nextLabels);
        setAddresses(nextAddresses);
        setLoadError(null);
        setGridReady(true);
      })
      .catch((caught: unknown) => {
        if (!live) return;
        setLoadError(caught instanceof ApiError ? caught.message : "Не удалось загрузить календарь");
        setGridReady(true);
      });
    return () => {
      live = false;
    };
  }, [rangeStart, rangeEnd, profile.timezone, revision, scale]);

  useEffect(() => subscribeNoteLinks(() => setRevision((value) => value + 1)), []);

  async function persist(current: EventDraft): Promise<boolean> {
    if (saving.current) return false;
    if (!current.title.trim()) {
      if (current.id) {
        setFormError("Нужно название");
        return false;
      }
      return true;
    }
    if (current.end <= current.start) {
      setFormError("Окончание позже начала");
      return false;
    }
    const folded = commitLinkEntry(current.links, current.linkEntry);
    const body = {
      title: current.title.trim(),
      description: current.description.trim() || null,
      links: folded.links,
      project_name: current.projectText,
      rrule: current.source === "local" ? current.rrule : null,
      buffer_before_minutes: current.bufferBefore,
      buffer_after_minutes: current.bufferAfter,
      route_points: current.routePoints,
      transport: current.transport,
      travel_minutes: current.travelMinutes,
      label_names: labelTokens(current.labelText),
      starts_at: zonedStamp(current.day, current.start, profile.timezone),
      ends_at: zonedStamp(current.day, current.end, profile.timezone),
    };
    saving.current = true;
    try {
      let id = current.id;
      const saved = id ? await updateEvent(id, body) : await createEvent(body);
      id = saved.id;
      const stored = {
        ...current,
        id,
        links: folded.links,
        linkEntry: "",
        travelMinutes: saved.travel_minutes,
        travelStale: saved.travel_stale,
        attendees: saved.attendees ?? "",
        organizer: saved.organizer ?? "",
        location: saved.location ?? "",
        response: saved.response ?? null,
      };
      draftRef.current = stored;
      setDraft(stored);
      if (current.reminder && id) {
        await saveReminder({ object_id: id, block_id: null, ...current.reminder });
        const stored = draftRef.current;
        if (stored) {
          const next = { ...stored, reminder: null };
          draftRef.current = next;
          setDraft(next);
        }
      }
      setFormError(null);
      notifyWork();
      return true;
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить событие");
      return false;
    } finally {
      saving.current = false;
    }
  }

  function chooseScale(next: Scale) {
    const nextTimed = next === "day" || next === "week" || next === "days7" || next === "fortnight";
    if (timed && !nextTimed) heldScroll.current = scrollTop.current;
    setScale(next);
    rememberView({ scale: next, calendarScale: next });
  }

  useEffect(() => {
    if (moveEdit?.kind === "event") rememberCard("calendar", { kind: "event-move", id: moveEdit.id, original: moveEdit.original });
    else if (moveEdit?.kind === "task") rememberCard("calendar", { kind: "task-move", id: moveEdit.id, original: moveEdit.original });
    else if (draft?.id) rememberCard("calendar", { kind: "event", id: draft.id, at: zonedStamp(draft.day, draft.start, profile.timezone) });
    else rememberCard("calendar", null);
  }, [moveEdit, draft, profile.timezone]);

  function eventNode(id: string, startsAt: string): HTMLElement | null {
    const node = document.querySelector(`[data-event-id="${CSS.escape(id)}"][data-starts-at="${CSS.escape(startsAt)}"]`);
    return node instanceof HTMLElement && node.isConnected ? node : null;
  }

  async function openDraft(next: EventDraft, anchor?: HTMLElement | null) {
    if (!(await claimPopup("events", () => saveDraft()))) return;
    setAsk(null);
    const current = draftRef.current;
    if (current && !(await persist(current))) return;
    followed.current = false;
    setFormError(null);
    const pin = anchor?.isConnected === true;
    setPinned(pin);
    setDraftBlock(pin ? anchor : null);
    setDraft(next);
  }

  async function saveDraft(): Promise<boolean> {
    const current = draftRef.current;
    if (!current) {
      releasePopup("events");
      return true;
    }
    if (!(await persist(current))) return false;
    setPinned(false);
    draftRef.current = null;
    setDraft(null);
    releasePopup("events");
    return true;
  }
  saveDraftRef.current = saveDraft;

  function projectCaption(id: string | null | undefined): string {
    if (!id) return "";
    return projectCatalog.find((project) => project.id === id)?.title ?? "";
  }

  function draftFrom(event: CalendarEvent): EventDraft {
    const series = eventRepeats.find((item) => item.event_id === event.id && item.starts_at === event.starts_at);
    const startAt = wallClock(series?.series_starts_at ?? event.starts_at, profile.timezone);
    const endAt = wallClock(series?.series_ends_at ?? event.ends_at, profile.timezone);
    return {
      id: series?.event_id ?? event.id,
      day: startAt.date,
      start: startAt.minutes,
      end: endOnDay(startAt.date, startAt.minutes, endAt.date, endAt.minutes),
      title: series?.title ?? event.title,
      description: (series?.description ?? event.description) ?? "",
      links: series?.links ?? event.links ?? [],
      linkEntry: "",
      projectText: projectCaption(series?.project_id ?? event.project_id) || event.project_title || "",
      rrule: series?.rrule ?? event.rrule,
      bufferBefore: series?.series_buffer_before_minutes ?? event.buffer_before_minutes,
      bufferAfter: series?.series_buffer_after_minutes ?? event.buffer_after_minutes,
      routePoints: series?.route_points ?? event.route_points ?? [],
      transport: series?.transport ?? event.transport,
      travelMinutes: series?.travel_minutes ?? event.travel_minutes,
      travelStale: series?.travel_stale ?? event.travel_stale,
      reminder: null,
      source: event.source,
      labelText: labelText(event.label_ids ?? [], labelCatalog),
      attendees: event.attendees ?? "",
      organizer: event.organizer ?? "",
      location: event.location ?? "",
      response: event.response ?? null,
    };
  }

  useEffect(() => {
    if (!noticeEvent) return;
    const event = events.find((item) => item.id === noticeEvent.id);
    const repeat = eventRepeats.find((item) => item.event_id === noticeEvent.id);
    if (!event && !repeat) return;
    setNoticeEvent(null);
    void openDraft(draftFrom(event ?? repeatAsEvent(repeat as EventOccurrence)), eventNode(noticeEvent.id, noticeEvent.at));
  }, [noticeEvent, events, eventRepeats]);

  function openNoticeEvent(id: string, startsAt: string, anchor?: HTMLElement | null) {
    const event = events.find((item) => item.id === id);
    const repeat = eventRepeats.find((item) => item.event_id === id);
    const pin = eventNode(id, startsAt) ?? (anchor?.isConnected ? anchor : null);
    if (event) {
      void openDraft(draftFrom(event), pin);
      return;
    }
    if (repeat) {
      void openDraft(draftFrom(repeatAsEvent(repeat)), pin);
      return;
    }
    setNoticeEvent({ id, at: startsAt });
    onAnchor(wallClock(startsAt, profile.timezone).date);
  }

  useEffect(() => {
    if (!requestedEvent) return;
    openNoticeEvent(requestedEvent.id, requestedEvent.at);
  }, [requestedEvent]);

  function openSeries(series: EventOccurrence, anchor: HTMLElement) {
    const startAt = wallClock(series.series_starts_at, profile.timezone);
    const endAt = wallClock(series.series_ends_at, profile.timezone);
    void openDraft({
      id: series.event_id,
      day: startAt.date,
      start: startAt.minutes,
      end: endOnDay(startAt.date, startAt.minutes, endAt.date, endAt.minutes),
      title: series.title,
      description: series.description ?? "",
      links: series.links ?? [],
      linkEntry: "",
      projectText: projectCaption(series.project_id),
      rrule: series.rrule,
      bufferBefore: series.series_buffer_before_minutes,
      bufferAfter: series.series_buffer_after_minutes,
      routePoints: series.route_points ?? [],
      transport: series.transport,
      travelMinutes: series.travel_minutes,
      travelStale: series.travel_stale,
      reminder: null,
      source: series.source ?? "local",
      labelText: labelText(series.label_ids ?? [], labelCatalog),
      attendees: series.attendees ?? "",
      organizer: series.organizer ?? "",
      location: series.location ?? "",
      response: series.response ?? null,
    }, anchor);
  }

  function openRepeat(occurrence: EventOccurrence, anchor: HTMLElement) {
    if (occurrence.source === "exchange") {
      openSeries(occurrence, anchor);
      return;
    }
    void askSeries({ kind: "event", occurrence, anchor });
  }

  function dismissAsk() {
    setAsk(null);
    releasePopup("series");
  }

  function dismissMove() {
    moveRef.current = null;
    setMoveEdit(null);
    setMoveError(null);
    releasePopup("occurrence");
  }

  async function saveMove(): Promise<boolean> {
    const current = moveRef.current;
    if (!current) return true;
    try {
      const starts = zonedStamp(current.day, current.start, profile.timezone);
      if (current.kind === "event") {
        await moveEventOccurrence(current.id, current.original, starts);
        await setEventOccurrenceBuffer(current.id, current.original, current.bufferBefore, current.bufferAfter);
      } else await moveOccurrence(current.id, current.original, starts);
      notifyWork();
      dismissMove();
      return true;
    } catch (caught) {
      setMoveError(caught instanceof ApiError ? caught.message : "Не удалось перенести появление");
      return false;
    }
  }
  saveMoveRef.current = saveMove;

  async function deleteOne() {
    const current = moveRef.current;
    if (!current || current.kind !== "event") return;
    if (!(await confirmDelete("Удалить это появление?"))) return;
    const live = moveRef.current;
    if (!live || live.kind !== "event" || live.id !== current.id || live.original !== current.original) return;
    try {
      await excludeEventOccurrence(live.id, live.original);
      notifyWork();
      dismissMove();
    } catch (caught) {
      setMoveError(caught instanceof ApiError ? caught.message : "Не удалось удалить событие");
    }
  }

  async function askSeries(next: SeriesAsk) {
    const opened = await claimPopup("series", async () => {
      dismissAsk();
      return true;
    });
    if (!opened) return;
    setMoveError(null);
    setAsk(next);
  }

  function openRecord(taskId: string, node: HTMLElement, fromGrid = false) {
    const task = tasks.find((item) => item.id === taskId);
    const parent = task?.parent_id ? tasks.find((item) => item.id === task.parent_id) : undefined;
    if (task?.parent_id && parent?.status === "series") {
      void askSeries({ kind: "placed", taskId, seriesId: task.parent_id, anchor: node });
      return;
    }
    onOpenTask(taskId, node, fromGrid);
  }

  function chooseSeries() {
    const current = ask;
    if (!current) return;
    dismissAsk();
    if (current.kind === "placed") {
      onOpenTask(current.seriesId, current.anchor, true);
      return;
    }
    if (current.kind === "event") openSeries(current.occurrence, current.anchor);
    else onOpenTask(current.occurrence.task_id, current.anchor, current.fromGrid);
  }

  function chooseOne() {
    const current = ask;
    if (!current) return;
    if (current.kind === "placed") {
      dismissAsk();
      onOpenTask(current.taskId, current.anchor, true);
      return;
    }
    const clock = occurrenceClock(current.occurrence.starts_at, current.occurrence.ends_at, profile.timezone);
    const next: MoveEdit = current.kind === "event"
      ? {
          kind: "event",
          id: current.occurrence.event_id,
          original: current.occurrence.original_starts_at,
          title: current.occurrence.title,
          anchor: current.anchor,
          bufferBefore: current.occurrence.buffer_before_minutes,
          bufferAfter: current.occurrence.buffer_after_minutes,
          seriesBefore: current.occurrence.series_buffer_before_minutes,
          seriesAfter: current.occurrence.series_buffer_after_minutes,
          ...clock,
        }
      : {
          kind: "task",
          id: current.occurrence.task_id,
          original: current.occurrence.original_starts_at,
          title: current.occurrence.title,
          anchor: current.anchor,
          bufferBefore: null,
          bufferAfter: null,
          seriesBefore: null,
          seriesAfter: null,
          ...clock,
        };
    dismissAsk();
    setMoveError(null);
    setMoveEdit(next);
    void claimPopup("occurrence", () => saveMoveRef.current());
  }

  useEffect(() => {
    if (restoredCard.current || !restoreCard || !gridReady) return;
    restoredCard.current = true;
    if (restoreCard.kind === "event-move") {
      const occurrence = eventRepeats.find((item) => item.event_id === restoreCard.id && item.original_starts_at === restoreCard.original);
      const node = occurrence ? eventNode(occurrence.event_id, occurrence.starts_at) : null;
      if (!occurrence || !node) return;
      restoredCard.current = true;
      const clock = occurrenceClock(occurrence.starts_at, occurrence.ends_at, profile.timezone);
      setMoveError(null);
      setMoveEdit({
        kind: "event",
        id: occurrence.event_id,
        original: occurrence.original_starts_at,
        title: occurrence.title,
        anchor: node,
        bufferBefore: occurrence.buffer_before_minutes,
        bufferAfter: occurrence.buffer_after_minutes,
        seriesBefore: occurrence.series_buffer_before_minutes,
        seriesAfter: occurrence.series_buffer_after_minutes,
        ...clock,
      });
      void claimPopup("occurrence", () => saveMoveRef.current());
      return;
    }
    if (restoreCard.kind === "task-move") {
      const occurrence = occurrences.find((item) => item.task_id === restoreCard.id && item.original_starts_at === restoreCard.original);
      const node = occurrence ? document.querySelector(`[data-task-id="${CSS.escape(occurrence.task_id)}"][data-original="${CSS.escape(occurrence.original_starts_at)}"]`) : null;
      if (!occurrence || !(node instanceof HTMLElement)) return;
      restoredCard.current = true;
      const clock = occurrenceClock(occurrence.starts_at, occurrence.ends_at, profile.timezone);
      setMoveError(null);
      setMoveEdit({
        kind: "task",
        id: occurrence.task_id,
        original: occurrence.original_starts_at,
        title: occurrence.title,
        anchor: node,
        bufferBefore: null,
        bufferAfter: null,
        seriesBefore: null,
        seriesAfter: null,
        ...clock,
      });
      void claimPopup("occurrence", () => saveMoveRef.current());
      return;
    }
    if (restoreCard.kind !== "event") return;
    const repeated = eventRepeats.find((item) => item.event_id === restoreCard.id);
    const listed = events.find((item) => item.id === restoreCard.id);
    const node = repeated
      ? eventNode(repeated.event_id, repeated.starts_at)
      : listed
        ? eventNode(listed.id, listed.starts_at)
        : null;
    if (!node || (!repeated && !listed)) return;
    restoredCard.current = true;
    if (repeated) openSeries(repeated, node);
    else if (listed) void openDraft(draftFrom(listed), node);
  }, [restoreCard, gridReady, eventRepeats, occurrences, events, profile.timezone]);

  async function removeDraft() {
    const current = draftRef.current;
    if (!current?.id) return;
    if (!(await confirmDelete("Удалить событие?"))) return;
    if (draftRef.current?.id !== current.id) return;
    try {
      await deleteEvent(current.id);
      setPinned(false);
      setDraft(null);
      releasePopup("events");
      setRevision((value) => value + 1);
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось удалить событие");
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ padding: "4px 8px 2px", zIndex: 5 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <ScaleMenu
            value={scale}
            colors={colors}
            fontSize={type.caption}
            onChange={chooseScale}
          />
          <Chip
            label="Назад"
            icon="arrow_back"
            colors={colors}
            onPress={() => onAnchor(scale === "month" ? addMonths(anchor, -1) : addDays(anchor, -pageDays(scale)))}
          />
          <Chip label="Сегодня" icon="circle" colors={colors} onPress={() => onAnchor(today)} />
          <Chip
            label="Вперёд"
            icon="arrow_forward"
            colors={colors}
            onPress={() => onAnchor(scale === "month" ? addMonths(anchor, 1) : addDays(anchor, pageDays(scale)))}
          />
          {narrow ? null : (
            <Text style={{ color: colors.text, fontSize: type.card, flex: 1, fontFamily: "Roboto, sans-serif" }}>{heading}</Text>
          )}
          <NoticeBar profile={profile} colors={colors} onOpenTask={onOpenTask} onOpenEvent={openNoticeEvent} />
        </View>
        {narrow ? (
          <Text style={{ color: colors.text, fontSize: type.body, fontFamily: "Roboto, sans-serif" }}>{heading}</Text>
        ) : null}
        {loadError ? <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>{loadError}</Text> : null}
      </View>
      {timed ? (
      <>
      <View style={{ flexDirection: "row", paddingLeft: 48, paddingRight: GRID_EDGE_RIGHT }}>
        {days.map((day) => {
          const current = day === today;
          return (
            <View key={day} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingBottom: 4, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: current ? NOW : colors.text, fontSize: type.caption, fontFamily: "Roboto, sans-serif", marginRight: 4, flexShrink: 0 }}>
                {weekdayLabel(day)}
              </Text>
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  display: "grid",
                  placeItems: "center",
                  background: current ? NOW : "transparent",
                  color: current ? "#F4F5F6" : colors.text,
                  fontSize: type.caption,
                  lineHeight: 1,
                  fontFamily: "Roboto, sans-serif",
                  fontVariantNumeric: "tabular-nums",
                  flexShrink: 0,
                }}
              >
                <span style={{ display: "block", lineHeight: 1, transform: "translateY(1px)" }}>
                  {Number(day.slice(8))}
                </span>
              </div>
              {current ? <RitualButton colors={colors} fontSize={type.caption} onPress={() => void openRitual()} /> : null}
            </View>
          );
        })}
      </View>
      {allDayShown ? (
        <div style={{ display: "flex", paddingLeft: 48, paddingRight: GRID_EDGE_RIGHT, background: tone.field }}>
          {days.map((day, index) => (
            <div
              key={day}
              style={{
                flex: "1 1 0",
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                gap: 2,
                padding: "2px 2px 4px",
                borderLeft: `1px solid ${tone.line}`,
                borderRight: index === days.length - 1 ? `1px solid ${tone.line}` : undefined,
                boxSizing: "border-box",
              }}
            >
              {allDayByDay[index]?.map((item) => (
                <CalendarChip
                  key={item.key}
                  item={item}
                  tone={tone}
                  fontSize={type.caption}
                  fill={tone.fill}
                  mark={tone.border}
                  gridAnchor={false}
                  onOpen={(node) => {
                    if (item.taskId) openRecord(item.taskId, node);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div ref={gridHost} style={{ flex: 1, minHeight: 0, display: "flex" }}>
      <ScrollView
        ref={scroller}
        style={{ flex: 1, backgroundColor: tone.field }}
        scrollEventThrottle={16}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.height;
          setViewport((current) => (current === next ? current : next));
          if (!scaleLocked.current && next > 0) {
            scaleLocked.current = true;
            if (viewMemory().hourHeight == null) setHourHeight(hourHeightFor(next));
            setScaleReady(true);
          }
        }}
        onScroll={(event) => {
          scrollTop.current = event.nativeEvent.contentOffset.y;
          if (Date.now() < ignoreUntil.current) return;
          followed.current = false;
        }}
      >
        <View style={{ height: 24 * hourHeight + GRID_EDGE_BOTTOM, flexDirection: "row", alignItems: "flex-start", paddingRight: GRID_EDGE_RIGHT, position: "relative", backgroundColor: tone.field }}>
          <View style={{ width: 48, height: 24 * hourHeight }}>
            {HOURS.map((hour) => (
              <Text key={hour} style={{ height: hourHeight, color: tone.meta, fontSize: type.caption, fontFamily: "Roboto, sans-serif" }}>
                {String(hour).padStart(2, "0")}:00
              </Text>
            ))}
          </View>
          {days.map((day) => {
            return (
            <DropColumn
              key={day}
              day={day}
              style={{
                position: "relative",
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: 0,
                minWidth: 0,
                height: 24 * hourHeight,
                borderLeft: `1px solid ${tone.line}`,
                borderRight: day === days[days.length - 1] ? `1px solid ${tone.line}` : undefined,
                boxSizing: "border-box",
              }}
            >
              {HOURS.map((hour) => {
                const shade = outsideWork(day, hour, profile.day_start_hour, profile.work_end_hour);
                const gray = profile.theme === "dark" ? shade.off : !shade.off;
                return (
                <View key={hour} style={{ height: hourHeight, borderTopWidth: 1, borderColor: shade.edge ? tone.edge : tone.line, backgroundColor: gray ? tone.off : tone.field }}>
                  {showQuarterLines(hourHeight) ? <View style={dash(hourHeight / 4, tone.line)} /> : null}
                  <View style={dash(hourHeight / 2, tone.line)} />
                  {showQuarterLines(hourHeight) ? <View style={dash((hourHeight * 3) / 4, tone.line)} /> : null}
                </View>
                );
              })}
              {createElement("div", {
                className: "slot-layer",
                role: "button",
                "aria-label": `Новое событие ${day}`,
                onDoubleClick: (event: ReactMouseEvent<HTMLDivElement>) => {
                  if (gridClickSuppressed()) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  const minutes = slotMinutes(event.clientY - rect.top, hourHeight);
                  if (
                    bufferHit(day, minutes, minutes + DEFAULT_EVENT_MINUTES, null, events, eventRepeats, blocks, profile.timezone) ||
                    draftBlocks(draft, day, minutes, minutes + DEFAULT_EVENT_MINUTES)
                  ) return;
                  void openDraft({
                    id: null,
                    day,
                    start: minutes,
                    end: minutes + DEFAULT_EVENT_MINUTES,
                    title: "",
                    description: "",
                    links: [],
                    linkEntry: "",
                    projectText: "",
                    rrule: null,
                    bufferBefore: null,
                    bufferAfter: null,
                    routePoints: [],
                    transport: null,
                    travelMinutes: null,
                    travelStale: false,
                    reminder: null,
                    source: "local",
                    labelText: "",
                    attendees: "",
                    organizer: "",
                    location: "",
                    response: null,
                  });
                },
              })}
              {draft && !pinned && draft.day === day
                ? draftHatches(draft, hourHeight).map((band) => (
                    <BufferBand
                      key={band.key}
                      top={band.top}
                      height={band.height}
                      minutes={band.minutes}
                      start={band.start}
                      fontSize={type.caption}
                      lengthColor={tone.border}
                      line={tone.line}
                      stroke={tone.border}
                      box={{ left: 2, right: 2 }}
                    />
                  ))
                : null}
              {draft && !pinned && draft.day === day && draft.end > draft.start
                ? createElement(
                    "div",
                    {
                      ref: bindDraftBlock,
                      "data-editor-anchor": "record",
                      "data-draft-preview": "true",
                      style: {
                        position: "absolute",
                        top: (draft.start / 60) * hourHeight,
                        height: ((Math.min(draft.end, 24 * 60) - draft.start) / 60) * hourHeight,
                        left: 2,
                        right: 2,
                        zIndex: 3,
                        overflow: draft.end > 24 * 60 ? "visible" : "hidden",
                        boxSizing: "border-box",
                        borderRadius: GRID_RADIUS,
                        backgroundColor: eventOpen(draft.response) ? eventTone(draft.source, tone).fill : tone.fill,
                        border: `1px ${eventOpen(draft.response) ? "dashed" : "solid"} ${eventOpen(draft.response) ? eventTone(draft.source, tone).border : tone.border}`,
                        display: "flex",
                      },
                    },
                    createElement(EventGridBody, {
                      start: clockLabel(draft.start),
                      title: draft.title.trim() || "Новое событие",
                      detail: draft.description,
                      labels: chipsFromNames(labelTokens(draft.labelText), labelCatalog),
                      onRemoveLabel: (label: LabelTone) => {
                        const current = draftRef.current;
                        if (!current) return;
                        const next = { ...current, labelText: withoutLabel(current.labelText, label.name) };
                        draftRef.current = next;
                        setDraft(next);
                        if (current.id) {
                          void updateEvent(current.id, { label_names: labelTokens(next.labelText) })
                            .then(() => notifyWork())
                            .catch((caught: unknown) => setLoadError(caught instanceof ApiError ? caught.message : "Не удалось убрать метку"));
                        }
                      },
                      tone,
                      fontSize: type.caption,
                      minutes: Math.max(1, draft.end - draft.start),
                      blockHeight: ((Math.min(draft.end, 24 * 60) - draft.start) / 60) * hourHeight,
                      marks: meetingMarks(meetingLinks(draft.title, draft.description, draft.location, ...draft.links, draft.linkEntry)),
                    }),
                    createElement(StretchEdges, {
                      day,
                      timeZone: profile.timezone,
                      hourHeight,
                      startsAt: zonedStamp(draft.day, draft.start, profile.timezone),
                      endsAt: zonedStamp(draft.day, draft.end, profile.timezone),
                      stroke: tone.border,
                      onPreview: paintDraft,
                      onCommit: paintDraft,
                    }),
                    draft.end > 24 * 60 ? createElement(ContinueMark, { tone }) : null,
                  )
                : null}
              {laid(events.filter((event) => !event.rrule).map((event) => stretch?.key === event.id ? { ...event, starts_at: stretch.startsAt, ends_at: stretch.endsAt } : event), [...blocks, ...occurrenceBlocks(occurrencesBesidesBlocks(blocks, occurrences))].map(shownTask), eventRepeats.map((item) => stretch?.key === `${item.event_id}:${item.original_starts_at}` ? { ...item, starts_at: stretch.startsAt, ends_at: stretch.endsAt } : item), day, profile.timezone, hourHeight).map((item) => {
                const openOwner = (node: HTMLElement) => {
                  if (gridClickSuppressed()) return;
                  const laidItem = item.item;
                  if (laidItem.kind === "road") {
                    if (laidItem.open === "task") {
                      const stored = blocks.some((row) => row.task_id === laidItem.id && `road:${row.id}` === laidItem.key);
                      if (!stored) {
                        const occurrence = occurrences.find((row) => row.task_id === laidItem.id && `road:${row.original_starts_at}` === laidItem.key);
                        if (occurrence) {
                          void askSeries({ kind: "task", occurrence, anchor: node, fromGrid: true });
                          return;
                        }
                      }
                      openRecord(laidItem.id, node, true);
                      return;
                    }
                    const repeat = eventRepeats.find((row) => `road:${row.event_id}:${row.original_starts_at}` === laidItem.key);
                    if (repeat) {
                      openRepeat(repeat, node);
                      return;
                    }
                    const eventRow = events.find((row) => row.id === laidItem.id && !row.rrule);
                    if (eventRow) void openDraft(draftFrom(eventRow), node);
                    return;
                  }
                  if (laidItem.kind === "task") {
                    const block = laidItem.block;
                    if (!blocks.some((row) => row.id === block.id)) {
                      const occurrence = occurrences.find((row) => row.task_id === block.task_id && row.original_starts_at === block.id);
                      if (occurrence) void askSeries({ kind: "task", occurrence, anchor: node, fromGrid: true });
                      return;
                    }
                    openRecord(block.task_id, node, true);
                    return;
                  }
                  if (laidItem.kind === "event-occurrence") {
                    openRepeat(laidItem.occurrence, node);
                    return;
                  }
                  if (!pinned && laidItem.event.id === draft?.id) return;
                  void openDraft(draftFrom(laidItem.event), node);
                };
                const bands = (
                  <BufferBands
                    lane={item.lane}
                    lanes={item.lanes}
                    hatches={item.hatches}
                    line={tone.line}
                    stroke={tone.border}
                    lengthColor={tone.border}
                    fontSize={type.caption}
                    onOpen={openOwner}
                  />
                );
                if (item.item.kind === "road") {
                  const road = item.item;
                  const address = road.points.map((point) => point.trim()).find(Boolean) ?? "";
                  return (
                    <Fragment key={road.key}>
                      {bands}
                      {item.height > 0 ? (
                        <div
                          role="button"
                          aria-label={address ? `Дорога, ${address}` : "Дорога"}
                          data-editor-anchor="record"
                          onClick={(event) => openOwner(event.currentTarget)}
                          className="road-card"
                          style={{
                            ...cardBox(item.lane, item.lanes, item.top, item.height, tone, item.continues),
                            overflow: "hidden",
                            ["--buffer-line" as string]: tone.line,
                          } as CSSProperties}
                        >
                          <EventGridBody
                            title={address}
                            titleColor={tone.meta}
                            lead={
                              <>
                                <SideCar size={type.caption} />
                                <span style={{ marginLeft: 3, fontSize: "0.8em" }}>→</span>
                              </>
                            }
                            start={eventFace(road.roadStart, profile.timezone)}
                            tone={tone}
                            fontSize={type.caption}
                            minutes={spanMinutes(road.roadStart, road.roadEnd)}
                            blockHeight={item.height}
                            marks={[]}
                          />
                        </div>
                      ) : null}
                    </Fragment>
                  );
                }
                if (item.item.kind === "task") {
                  const block = item.item.block;
                  if (!blocks.some((row) => row.id === block.id)) {
                    return (
                      <Fragment key={`${block.task_id}:${block.id}`}>
                      {bands}
                      <OccurrenceBlock
                        taskId={block.task_id}
                        original={block.id}
                        title={block.title}
                        detail={block.description}
                        start={eventFace(block.starts_at, profile.timezone)}
                        minutes={spanMinutes(block.starts_at, block.ends_at)}
                        tone={tone}
                        fontSize={type.caption}
                        marks={meetingMarks(meetingLinks(block.title, block.description))}
                        struck={taskDone(block.status)}
                        mark={priorityMark[block.priority ?? 3]}
                        deadline={block.deadline}
                        today={today}
                        noted={(block.notes ?? []).length > 0}
                        labels={chipsOf(block.label_ids, labelCatalog)}
                        onRemoveLabel={(label) => removeTaskLabel(block.task_id, block.label_ids, label)}
                        lane={item.lane}
                        lanes={item.lanes}
                        top={item.top}
                        height={item.height}
                        continues={item.continues}
                        onOpen={(id, node) => {
                          const occurrence = occurrences.find((item) => item.task_id === id && item.original_starts_at === block.id);
                          if (occurrence) void askSeries({ kind: "task", occurrence, anchor: node, fromGrid: true });
                        }}
                      >
                        <StretchEdges
                          day={day}
                          timeZone={profile.timezone}
                          hourHeight={hourHeight}
                          startsAt={block.starts_at}
                          endsAt={block.ends_at}
                          stroke={tone.border}
                          onPreview={(startsAt, endsAt) => paintStretch(`${block.task_id}:${block.id}`, startsAt, endsAt)}
                          onCommit={(startsAt, endsAt) => commitTaskOccurrenceStretch(block, startsAt, endsAt)}
                        />
                      </OccurrenceBlock>
                      </Fragment>
                    );
                  }
                  return (
                    <Fragment key={block.id}>
                    {bands}
                    <TaskBlockView
                      block={block}
                      start={eventFace(block.starts_at, profile.timezone)}
                      tone={tone}
                      fontSize={type.caption}
                      lane={item.lane}
                      lanes={item.lanes}
                      top={item.top}
                      height={item.height}
                      continues={item.continues}
                      marks={meetingMarks(
                        meetingLinks(
                          block.title,
                          block.description,
                          ...(tasks.find((task) => task.id === block.task_id)?.links ?? []),
                        ),
                      )}
                      deadline={block.deadline}
                      today={today}
                      labels={chipsOf(block.label_ids, labelCatalog)}
                      onRemoveLabel={(label) => removeTaskLabel(block.task_id, block.label_ids, label)}
                      onOpen={(id, node) => openRecord(id, node, true)}
                    >
                      <StretchEdges
                        day={day}
                        timeZone={profile.timezone}
                        hourHeight={hourHeight}
                        startsAt={block.starts_at}
                        endsAt={block.ends_at}
                        stroke={tone.border}
                        onPreview={(startsAt, endsAt) => {
                          const ok = paintStretch(block.id, startsAt, endsAt);
                          if (ok) previewTaskBlock({ id: block.id, startsAt, endsAt });
                          return ok;
                        }}
                        onCommit={(startsAt, endsAt) => commitTaskStretch(block, startsAt, endsAt)}
                      />
                    </TaskBlockView>
                    </Fragment>
                  );
                }
                if (item.item.kind === "event-occurrence") {
                  const series = item.item.occurrence;
                  return (
                    <Fragment key={`${series.event_id}:${series.original_starts_at}`}>
                    {bands}
                    {item.height > 0 ? (
                    <EventSeriesBlock
                      occurrence={series}
                      lane={item.lane}
                      lanes={item.lanes}
                      top={item.top}
                      height={item.height}
                      continues={item.continues}
                      start={eventFace(series.starts_at, profile.timezone)}
                      tone={eventTone(series.source, tone)}
                      open={eventOpen(series.response)}
                      fontSize={type.caption}
                      marks={meetingMarks(meetingLinks(series.title, series.description, series.link, ...(series.links ?? [])))}
                      labels={chipsOf(series.label_ids, labelCatalog)}
                      notes={series.notes ?? []}
                      onOpenNote={onOpenNote}
                      onRemoveLabel={(label) => removeEventLabel(series.event_id, series.label_ids, label)}
                      minutes={spanMinutes(series.starts_at, series.ends_at)}
                      startsAt={series.starts_at}
                      onOpen={(node) => openRepeat(series, node)}
                    >
                      {series.source === "exchange" ? null : (
                      <StretchEdges
                        day={day}
                        timeZone={profile.timezone}
                        hourHeight={hourHeight}
                        startsAt={series.starts_at}
                        endsAt={series.ends_at}
                        stroke={eventTone(series.source, tone).border}
                        onPreview={(startsAt, endsAt) => paintStretch(`${series.event_id}:${series.original_starts_at}`, startsAt, endsAt)}
                        onCommit={(startsAt, endsAt) => commitOccurrenceStretch(series, startsAt, endsAt)}
                      />
                      )}
                    </EventSeriesBlock>
                    ) : null}
                    </Fragment>
                  );
                }
                if (!pinned && item.item.event.id === draft?.id) return null;
                const event = item.item.event;
                return (
                  <Fragment key={event.id}>
                  {bands}
                  {item.height > 0 ? (
                  <EventBlockView
                    title={event.title}
                    detail={event.description}
                    eventId={event.id}
                    startsAt={event.starts_at}
                    lane={item.lane}
                    lanes={item.lanes}
                    top={item.top}
                    height={item.height}
                    continues={item.continues}
                    start={eventFace(event.starts_at, profile.timezone)}
                    minutes={spanMinutes(event.starts_at, event.ends_at)}
                    tone={eventTone(event.source, tone)}
                    source={event.source}
                    open={eventOpen(event.response)}
                    fontSize={type.caption}
                    marks={meetingMarks(event.join_links)}
                    notes={event.notes ?? []}
                    onOpenNote={onOpenNote}
                    labels={chipsOf(event.label_ids, labelCatalog)}
                    onRemoveLabel={(label) => removeEventLabel(event.id, event.label_ids, label)}
                    onOpen={(node) => {
                      void openDraft(draftFrom(event), node);
                    }}
                  >
                    <StretchEdges
                      day={day}
                      timeZone={profile.timezone}
                      hourHeight={hourHeight}
                      startsAt={event.starts_at}
                      endsAt={event.ends_at}
                      stroke={tone.border}
                      onPreview={(startsAt, endsAt) => paintStretch(event.id, startsAt, endsAt)}
                      onCommit={(startsAt, endsAt) => commitEventStretch(event, startsAt, endsAt)}
                    />
                  </EventBlockView>
                  ) : null}
                  </Fragment>
                );
              })}
            </DropColumn>
            );
          })}
          <div style={{ position: "absolute", left: 0, right: GRID_EDGE_RIGHT, top: 24 * hourHeight, height: 1, background: tone.line, pointerEvents: "none", zIndex: 1 }} />
          <NowLine top={lineTop} days={days} today={today} label={clockLabel(nowMinutes)} color={NOW} field={tone.field} />
        </View>
      </ScrollView>
      </div>
      </>
      ) : null}
      {scale === "month" ? (
        <View style={{ flex: 1, minHeight: 0 }}>
          <MonthView
            days={monthDays}
            month={anchor.slice(0, 7)}
            today={today}
            events={[...events.filter((event) => !event.rrule), ...eventRepeats.map(repeatAsEvent)]}
            blocks={[...blocks, ...occurrenceBlocks(occurrencesBesidesBlocks(blocks, occurrences))]}
            tasks={tasks.filter((task) => !profile.hidden_task_statuses.some((status) => status === task.status))}
            timeZone={profile.timezone}
            fontSize={type.caption}
            tone={tone}
            onRitual={() => void openRitual()}
            onOpenDay={(iso) => {
              void dismissPopup().then((closed) => {
                if (!closed) return;
                onAnchor(iso);
                chooseScale("day");
              });
            }}
            onOpenChip={(chip, node) => {
              if (chip.eventId && chip.startsAt) {
                const repeated = eventRepeats.find((item) => item.event_id === chip.eventId && item.starts_at === chip.startsAt);
                if (repeated) {
                  openRepeat(repeated, node);
                  return;
                }
                const listed = events.find((item) => item.id === chip.eventId && item.starts_at === chip.startsAt);
                if (listed) void openDraft(draftFrom(listed), node);
                return;
              }
              if (chip.taskId && chip.blockId) {
                const occurrence = occurrences.find((item) => item.task_id === chip.taskId && item.original_starts_at === chip.blockId);
                const stored = blocks.some((row) => row.id === chip.blockId);
                if (occurrence && !stored) {
                  void askSeries({ kind: "task", occurrence, anchor: node, fromGrid: false });
                  return;
                }
              }
              if (chip.taskId) openRecord(chip.taskId, node);
            }}
          />
        </View>
      ) : null}
      {scale === "agenda" ? (
        <View style={{ flex: 1, minHeight: 0 }}>
          <AgendaView
            days={days}
            today={today}
            events={[...events.filter((event) => !event.rrule), ...eventRepeats.map(repeatAsEvent)]}
            blocks={[...blocks, ...occurrenceBlocks(occurrencesBesidesBlocks(blocks, occurrences))]}
            tasks={tasks.filter((task) => !profile.hidden_task_statuses.some((status) => status === task.status))}
            timeZone={profile.timezone}
            tone={tone}
            fontSize={type.caption}
            onRitual={() => void openRitual()}
            onOpenEvent={(event, node) => {
              const repeated = eventRepeats.find((item) => item.event_id === event.id && item.starts_at === event.starts_at);
              if (repeated) {
                openRepeat(repeated, node);
                return;
              }
              void openDraft(draftFrom(event), node);
            }}
            onOpenTask={(id, node, blockId) => {
              if (blockId) {
                const occurrence = occurrences.find((item) => item.task_id === id && item.original_starts_at === blockId);
                const stored = blocks.some((row) => row.id === blockId);
                if (occurrence && !stored) {
                  void askSeries({ kind: "task", occurrence, anchor: node, fromGrid: false });
                  return;
                }
              }
              openRecord(id, node);
            }}
          />
        </View>
      ) : null}
      {ask?.anchor.isConnected ? (
        <SeriesChoice
          anchor={ask.anchor}
          colors={colors}
          fontSize={type.body}
          oneLabel={ask.kind === "event" ? "Это событие" : "Это появление"}
          onOne={chooseOne}
          onSeries={chooseSeries}
          onClose={dismissAsk}
        />
      ) : null}
      {moveEdit?.anchor.isConnected ? (
        <OccurrenceMoveCard
          title={moveEdit.title}
          day={moveEdit.day}
          start={moveEdit.start}
          duration={moveEdit.duration}
          anchor={moveEdit.anchor}
          colors={colors}
          fontSize={type.body}
          error={moveError}
          onDay={(day) => setMoveEdit((current) => (current ? { ...current, day } : current))}
          onStart={(start) => setMoveEdit((current) => (current ? { ...current, start } : current))}
          onSave={() => void saveMove()}
          onCancel={dismissMove}
          onDismiss={() => void saveMove()}
          onDelete={moveEdit.kind === "event" ? () => void deleteOne() : undefined}
          bufferBefore={moveEdit.bufferBefore}
          bufferAfter={moveEdit.bufferAfter}
          onBuffer={
            moveEdit.kind === "event"
              ? (bufferBefore, bufferAfter) => setMoveEdit((current) => (current ? { ...current, bufferBefore, bufferAfter } : current))
              : undefined
          }
          weekStart={profile.week_start}
        />
      ) : null}
      {draft && draftBlock?.isConnected ? (
        <EventCard
          draft={draft}
          anchor={draftBlock}
          colors={colors}
          fontSize={type.body}
          error={formError}
          onChange={setDraft}
          onSave={() => void saveDraft()}
          onCancel={() => {
            setFormError(null);
            setPinned(false);
            setDraft(null);
            releasePopup("events");
          }}
          onDismiss={() => void saveDraft()}
          onDelete={() => void removeDraft()}
          projects={projectCatalog}
          labels={labelCatalog}
          addresses={addresses}
          defaultMinutes={profile.default_reminder_minutes}
          siyuanDomain={profile.siyuan_domain}
          weekStart={profile.week_start}
          notes={events.find((item) => item.id === draft.id)?.notes ?? eventRepeats.find((item) => item.event_id === draft.id)?.notes ?? []}
          onError={(message) => setFormError(message)}
          onOpenNote={(id) => {
            void saveDraft().then((ok) => {
              if (ok) requestOpen({ kind: "note", id });
            });
          }}
        />
      ) : null}
      {ritualOpen ? (
        <RitualDay
          colors={colors}
          fontSize={type.body}
          timeZone={profile.timezone}
          onClose={closeRitual}
        />
      ) : null}
    </View>
  );
}

type GridItem =
  | { kind: "event"; event: CalendarEvent }
  | { kind: "task"; block: TaskBlock }
  | { kind: "event-occurrence"; occurrence: EventOccurrence }
  | { kind: "road"; key: string; open: "event" | "task"; id: string; roadStart: string; roadEnd: string; points: string[] };

function repeatAsEvent(item: EventOccurrence): CalendarEvent {
  return {
    id: item.event_id,
    title: item.title,
    description: item.description,
    siyuan_url: item.siyuan_url,
    link: item.link,
    source: item.source ?? "local",
    starts_at: item.starts_at,
    ends_at: item.ends_at,
    join_links: meetingLinks(item.title, item.description, item.link, ...(item.links ?? [])),
    links: item.links ?? [],
    project_id: item.project_id,
    project_title: null,
    rrule: item.rrule,
    first_on: null,
    buffer_before_minutes: item.series_buffer_before_minutes,
    buffer_after_minutes: item.series_buffer_after_minutes,
    route_points: item.route_points ?? [],
    transport: item.transport,
    travel_minutes: item.travel_minutes,
    travel_stale: item.travel_stale,
    location: item.location ?? null,
    attendees: item.attendees ?? null,
    organizer: item.organizer ?? null,
    response: item.response ?? null,
    label_ids: item.label_ids,
  };
}

function occurrenceBlocks(rows: Occurrence[]): TaskBlock[] {
  return rows.map((item) => ({
    id: item.original_starts_at,
    task_id: item.task_id,
    title: item.title,
    description: item.description,
    status: item.status,
    priority: item.priority,
    duration_minutes: item.duration_minutes,
    starts_at: item.starts_at,
    ends_at: item.ends_at,
    buffer_before_minutes: null,
    buffer_after_minutes: null,
    route_points: [],
    transport: null,
    travel_minutes: null,
    travel_stale: false,
    deadline: item.deadline,
    label_ids: item.label_ids,
  }));
}

function laid(
  events: CalendarEvent[],
  blocks: TaskBlock[],
  repeats: EventOccurrence[],
  day: string,
  timeZone: string,
  hourHeight: number,
) {
  const rows: { item: GridItem; start: number; end: number }[] = [
    ...events.flatMap((event) => {
      const span = paddedOnDay(day, timeZone, event.starts_at, event.ends_at, event.buffer_before_minutes, event.buffer_after_minutes);
      return span ? [{ item: { kind: "event" as const, event }, start: span.start, end: span.end }] : [];
    }),
    ...repeats.flatMap((occurrence) => {
      const span = paddedOnDay(
        day,
        timeZone,
        occurrence.starts_at,
        occurrence.ends_at,
        occurrence.buffer_before_minutes,
        occurrence.buffer_after_minutes,
      );
      return span ? [{ item: { kind: "event-occurrence" as const, occurrence }, start: span.start, end: span.end }] : [];
    }),
    ...blocks.flatMap((block) => {
      const span = paddedOnDay(
        day,
        timeZone,
        block.starts_at,
        block.ends_at,
        block.buffer_before_minutes,
        block.buffer_after_minutes,
      );
      return span ? [{ item: { kind: "task" as const, block }, start: span.start, end: span.end }] : [];
    }),
    ...roadPlaced(events, blocks, repeats, day, timeZone),
  ];
  return assignLanes(rows).map((row) => {
    const visual = visualSpan(row.item, day, timeZone);
    return {
      ...row,
      continues: visual ? continuesAfter(wallClock(endsAt(row.item), timeZone), day) : false,
      top: visual ? (visual.start / 60) * hourHeight : 0,
      height: visual ? ((visual.end - visual.start) / 60) * hourHeight : 0,
      hatches: hatchBands(row.start, row.end, visual, hourHeight),
    };
  });
}

function roadPlaced(
  events: CalendarEvent[],
  blocks: TaskBlock[],
  repeats: EventOccurrence[],
  day: string,
  timeZone: string,
) {
  const sources = [
    ...events.filter((event) => !event.rrule).map((event) => ({
      key: `road:${event.id}`,
      open: "event" as const,
      id: event.id,
      startsAt: event.starts_at,
      points: event.route_points ?? [],
      travel: event.travel_minutes,
      mainBefore: event.buffer_before_minutes,
    })),
    ...repeats.map((item) => ({
      key: `road:${item.event_id}:${item.original_starts_at}`,
      open: "event" as const,
      id: item.event_id,
      startsAt: item.starts_at,
      points: item.route_points ?? [],
      travel: item.travel_minutes,
      mainBefore: item.buffer_before_minutes,
    })),
    ...blocks.map((block) => ({
      key: `road:${block.id}`,
      open: "task" as const,
      id: block.task_id,
      startsAt: block.starts_at,
      points: block.route_points ?? [],
      travel: block.travel_minutes,
      mainBefore: block.buffer_before_minutes,
    })),
  ];
  return sources.flatMap((source) => {
    const laidRoad = roadLayout(source.startsAt, source.mainBefore, source.travel);
    if (!laidRoad) return [];
    const span = paddedOnDay(day, timeZone, laidRoad.roadStart, laidRoad.roadEnd, 0, 0);
    if (!span) return [];
    return [{
      item: {
        kind: "road" as const,
        key: source.key,
        open: source.open,
        id: source.id,
        roadStart: laidRoad.roadStart,
        roadEnd: laidRoad.roadEnd,
        points: source.points,
      },
      start: span.start,
      end: span.end,
    }];
  });
}

function visualSpan(item: GridItem, day: string, timeZone: string): { start: number; end: number } | null {
  if (item.kind === "road") {
    return spanOnDay(wallClock(item.roadStart, timeZone), wallClock(item.roadEnd, timeZone), day);
  }
  if (item.kind === "event") {
    return spanOnDay(wallClock(item.event.starts_at, timeZone), wallClock(item.event.ends_at, timeZone), day);
  }
  if (item.kind === "event-occurrence") {
    return spanOnDay(wallClock(item.occurrence.starts_at, timeZone), wallClock(item.occurrence.ends_at, timeZone), day);
  }
  return spanOnDay(wallClock(item.block.starts_at, timeZone), wallClock(item.block.ends_at, timeZone), day);
}

function hatchBands(
  start: number,
  end: number,
  visual: { start: number; end: number } | null,
  hourHeight: number,
): { top: number; height: number; minutes: number; start: number }[] {
  const pieces: { start: number; end: number }[] = [];
  if (!visual) pieces.push({ start, end });
  else {
    if (start < visual.start) pieces.push({ start, end: visual.start });
    if (end > visual.end) pieces.push({ start: visual.end, end });
  }
  return pieces
    .filter((piece) => piece.end > piece.start)
    .map((piece) => ({
      top: (piece.start / 60) * hourHeight,
      height: ((piece.end - piece.start) / 60) * hourHeight,
      minutes: piece.end - piece.start,
      start: piece.start,
    }));
}

function bufferHit(
  day: string,
  start: number,
  end: number,
  own: string | null,
  events: CalendarEvent[],
  repeats: EventOccurrence[],
  blocks: TaskBlock[],
  timeZone: string,
): boolean {
  const spans = bufferSpans(day, timeZone, [
    ...events
      .filter((event) => !event.rrule)
      .map((event) => ({
        key: event.id,
        startsAt: event.starts_at,
        endsAt: event.ends_at,
        before: event.buffer_before_minutes,
        after: event.buffer_after_minutes,
      })),
    ...repeats.map((item) => ({
      key: `${item.event_id}:${item.original_starts_at}`,
      startsAt: item.starts_at,
      endsAt: item.ends_at,
      before: item.buffer_before_minutes,
      after: item.buffer_after_minutes,
    })),
    ...blocks.map((block) => ({
      key: block.id,
      startsAt: block.starts_at,
      endsAt: block.ends_at,
      before: block.buffer_before_minutes,
      after: block.buffer_after_minutes,
    })),
  ]);
  return spans.some((span) => spanOwner(span.key) !== own && overlaps(start, end, span));
}

function spanOwner(key: string): string {
  return key.replace(/:(before|after)$/, "");
}

function dropMinutes(
  drop: { kind: string; id: string; original?: string },
  events: CalendarEvent[],
  repeats: EventOccurrence[],
  blocks: TaskBlock[],
  occurrences: Occurrence[],
): number {
  if (drop.kind === "event") {
    const event = events.find((item) => item.id === drop.id);
    return event ? clockSpan(event.starts_at, event.ends_at) : 0;
  }
  if (drop.kind === "event-occurrence" && drop.original) {
    const item = repeats.find((row) => row.event_id === drop.id && row.original_starts_at === drop.original);
    return item ? clockSpan(item.starts_at, item.ends_at) : 0;
  }
  if (drop.kind === "occurrence" && drop.original) {
    const item = occurrences.find((row) => row.task_id === drop.id && row.original_starts_at === drop.original);
    return item ? clockSpan(item.starts_at, item.ends_at) : 30;
  }
  if (drop.kind === "block") {
    const block = blocks.find((row) => row.id === drop.id);
    return block ? clockSpan(block.starts_at, block.ends_at) : 30;
  }
  const owned = blocks.filter((block) => block.task_id === drop.id);
  const existing = owned.length > 0 ? owned[owned.length - 1] : null;
  return existing ? clockSpan(existing.starts_at, existing.ends_at) : 30;
}

function clockSpan(start: string, end: string): number {
  return Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
}

function draftBlocks(draft: EventDraft | null, day: string, start: number, end: number): boolean {
  if (!draft || draft.day !== day) return false;
  if (draft.bufferBefore) {
    const from = Math.max(0, draft.start - draft.bufferBefore);
    if (start < draft.start && end > from) return true;
  }
  if (draft.bufferAfter) {
    const to = Math.min(24 * 60, draft.end + draft.bufferAfter);
    if (start < to && end > draft.end) return true;
  }
  return false;
}

function draftHatches(draft: EventDraft, hourHeight: number): { key: string; top: number; height: number; minutes: number; start: number }[] {
  const bands: { key: string; top: number; height: number; minutes: number; start: number }[] = [];
  if (draft.bufferBefore) {
    const start = Math.max(0, draft.start - draft.bufferBefore);
    const end = Math.min(draft.start, 24 * 60);
    if (end > start) bands.push({ key: "before", top: (start / 60) * hourHeight, height: ((end - start) / 60) * hourHeight, minutes: end - start, start });
  }
  if (draft.bufferAfter) {
    const start = Math.max(0, Math.min(draft.end, 24 * 60));
    const end = Math.min(24 * 60, draft.end + draft.bufferAfter);
    if (end > start) bands.push({ key: "after", top: (start / 60) * hourHeight, height: ((end - start) / 60) * hourHeight, minutes: end - start, start });
  }
  return bands;
}

function BufferBands({
  lane,
  lanes,
  hatches,
  line,
  stroke,
  lengthColor,
  fontSize,
  onOpen,
}: {
  lane: number;
  lanes: number;
  hatches: { top: number; height: number; minutes: number; start: number }[];
  line: string;
  stroke: string;
  lengthColor: string;
  fontSize: number;
  onOpen: (node: HTMLElement) => void;
}) {
  return hatches.map((hatch, index) => (
    <BufferBand
      key={index}
      top={hatch.top}
      height={hatch.height}
      minutes={hatch.minutes}
      start={hatch.start}
      fontSize={fontSize}
      lengthColor={lengthColor}
      line={line}
      stroke={stroke}
      box={{ left: `calc(${lane * (100 / lanes)}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
      onOpen={onOpen}
    />
  ));
}

function BufferBand({
  top,
  height,
  minutes,
  start,
  fontSize,
  lengthColor,
  line,
  stroke,
  box,
  onOpen,
}: {
  top: number;
  height: number;
  minutes: number;
  start: number;
  fontSize: number;
  lengthColor: string;
  line: string;
  stroke: string;
  box: CSSProperties;
  onOpen?: (node: HTMLElement) => void;
}) {
  const timed = showsBlockLength(height, fontSize);
  const timeSize = Math.max(10, fontSize - 2);
  const lengthSize = blockLengthSize(fontSize);
  const label = minuteLabel(minutes);
  const clock = clockLabel(start);
  return (
    <div
      role="button"
      aria-label={timed ? `Буфер, ${clock}, ${label}` : `Буфер, ${clock}`}
      data-editor-anchor="record"
      className="buffer-band"
      onClick={onOpen ? (event) => onOpen(event.currentTarget) : undefined}
      style={{
        top,
        height,
        ...box,
        ["--buffer-line" as string]: line,
        ["--buffer-stroke" as string]: stroke,
        ["--time-size" as string]: `${timeSize}px`,
        ["--length-color" as string]: lengthColor,
        ["--length-size" as string]: `${lengthSize}px`,
      } as CSSProperties}
    >
      <span className="buffer-start">{clock}</span>
      {timed ? <span className="buffer-length">{label}</span> : null}
    </div>
  );
}

function endsAt(item: GridItem): string {
  if (item.kind === "road") return item.roadEnd;
  if (item.kind === "event") return item.event.ends_at;
  if (item.kind === "event-occurrence") return item.occurrence.ends_at;
  return item.block.ends_at;
}

function scrollPort(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement ?? null;
  while (current) {
    const overflow = getComputedStyle(current).overflowY;
    if (overflow === "auto" || overflow === "scroll" || overflow === "overlay") return current;
    current = current.parentElement;
  }
  return null;
}

function dotOnLine(columnLeft: number, lineCss: number): { size: number; left: number; center: number } {
  const dpr = window.devicePixelRatio || 1;
  const lineDevice = Math.max(1, Math.round(lineCss * dpr));
  let sizeDevice = Math.round(11 * dpr);
  if ((sizeDevice - lineDevice) % 2 !== 0) sizeDevice += 1;
  const lineStart = Math.round(columnLeft * dpr);
  const size = sizeDevice / dpr;
  const center = (lineStart + lineDevice / 2) / dpr - columnLeft;
  return { size, left: center - size / 2, center };
}

function visibleRight(node: HTMLElement): number {
  const port = scrollPort(node);
  const portRight = port ? port.getBoundingClientRect().left + port.clientWidth : window.innerWidth;
  return Math.min(window.innerWidth, portRight);
}

function NowLine({
  top,
  days,
  today,
  label,
  color,
  field,
}: {
  top: number;
  days: string[];
  today: string;
  label: string;
  color: string;
  field: string;
}) {
  const index = days.indexOf(today);
  const host = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const [frame, setFrame] = useState({ left: 0, width: 0, center: 0, dot: 11, dotLeft: -5 });
  useLayoutEffect(() => {
    const place = () => {
      const node = host.current;
      const box = badge.current;
      const row = node?.parentElement;
      const column = row?.querySelector<HTMLElement>(`[data-drop-day="${today}"]`);
      if (!node || !box || !row || !column) return;
      const rowRect = row.getBoundingClientRect();
      const columnRect = column.getBoundingClientRect();
      const border = Number.parseFloat(getComputedStyle(column).borderLeftWidth) || 1;
      const placed = dotOnLine(columnRect.left, border);
      const left = columnRect.left - rowRect.left;
      const width = columnRect.width;
      const center = placed.center;
      const dot = placed.size;
      const dotLeft = placed.left;
      setFrame((current) =>
        Math.abs(current.left - left) < 0.1
        && Math.abs(current.width - width) < 0.1
        && Math.abs(current.center - center) < 0.1
        && Math.abs(current.dot - dot) < 0.1
        && Math.abs(current.dotLeft - dotLeft) < 0.1
          ? current
          : { left, width, center, dot, dotLeft },
      );
      const naturalRight = columnRect.right + box.offsetWidth;
      const overflow = naturalRight - visibleRight(node) + 8;
      const next = overflow > 0 ? overflow : 0;
      setShift((current) => (current === next ? current : next));
    };
    place();
    window.addEventListener("resize", place);
    const observer = new ResizeObserver(place);
    const row = host.current?.parentElement;
    const column = row?.querySelector<HTMLElement>(`[data-drop-day="${today}"]`);
    if (column) observer.observe(column);
    const port = scrollPort(host.current);
    if (port) observer.observe(port);
    return () => {
      window.removeEventListener("resize", place);
      observer.disconnect();
    };
  }, [label, today, index, days.length]);
  if (index < 0) return null;
  const count = days.length;
  const track = `100% - 48px - ${GRID_EDGE_RIGHT}px`;
  const start = frame.width > 0 ? frame.left : `calc(48px + (${track}) * ${index} / ${count})`;
  const size = frame.width > 0 ? frame.width : `calc((${track}) / ${count})`;
  return (
    <div
      ref={host}
      style={{ position: "absolute", left: start, width: size, top, height: 0, zIndex: 4, pointerEvents: "none" }}
    >
      <div style={{ position: "absolute", left: frame.dotLeft, top: -frame.dot / 2, width: frame.dot, height: frame.dot, borderRadius: frame.dot / 2, background: color }} />
      <div style={{ position: "absolute", left: frame.center, right: shift, top: -1, height: 2, background: color }} />
      <div
        ref={badge}
        style={{
          position: "absolute",
          left: `calc(100% - ${shift}px)`,
          top: -11,
          border: `1px solid ${color}`,
          borderRadius: 8,
          color,
          background: field,
          padding: "0 4px",
          fontSize: 12,
          lineHeight: "20px",
          fontFamily: "Roboto, sans-serif",
          fontVariantNumeric: "tabular-nums",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </div>
    </div>
  );
}

function EventSeriesBlock({
  occurrence,
  lane,
  lanes,
  top,
  height,
  continues,
  start,
  minutes,
  tone,
  open = false,
  fontSize,
  marks,
  notes,
  onOpenNote,
  labels = [],
  onRemoveLabel,
  startsAt,
  onOpen,
  children,
}: {
  occurrence: EventOccurrence;
  lane: number;
  lanes: number;
  top: number;
  height: number;
  continues: boolean;
  start: string;
  minutes: number;
  tone: GridTone;
  open?: boolean;
  fontSize: number;
  marks: ReturnType<typeof meetingMarks>;
  notes: readonly { id: string; title: string }[];
  onOpenNote: (id: string, title: string) => void;
  labels?: ReturnType<typeof chipsOf>;
  onRemoveLabel?: (label: LabelTone) => void;
  startsAt: string;
  onOpen: (node: HTMLElement) => void;
  children?: ReactNode;
}) {
  const { setNodeRef, listeners } = useEventOccurrenceDrag(
    occurrence.event_id,
    occurrence.original_starts_at,
    occurrence.title,
    tone.fill,
    tone.border,
    minutes,
    open,
  );
  return (
    <div
      ref={setNodeRef}
      {...(occurrence.source === "exchange" ? {} : listeners)}
      data-editor-anchor="record"
      data-event-id={occurrence.event_id}
      data-note-drop={occurrence.event_id}
      data-note-kind="event"
      data-starts-at={startsAt}
      role="button"
      aria-label={`${occurrence.title}, повтор события`}
      onClick={(event) => {
        if (gridClickSuppressed()) return;
        onOpen(event.currentTarget);
      }}
      style={cardBox(lane, lanes, top, height, tone, continues, open)}
    >
      <EventGridBody title={occurrence.title} detail={occurrence.description} start={start} minutes={minutes} blockHeight={height} tone={tone} fontSize={fontSize} marks={marks} notes={notes} onOpenNote={onOpenNote} labels={labels} onRemoveLabel={onRemoveLabel} />
      {children}
      {continues ? <ContinueMark tone={tone} /> : null}
    </div>
  );
}

function cardBox(lane: number, lanes: number, top: number, height: number, tone: GridTone, continues: boolean, open = false): CSSProperties {
  return {
    position: "absolute",
    top,
    height,
    left: `calc(${lane * (100 / lanes)}% + 2px)`,
    width: `calc(${100 / lanes}% - 4px)`,
    zIndex: 2,
    boxSizing: "border-box",
    overflow: continues ? "visible" : "hidden",
    borderRadius: GRID_RADIUS,
    background: tone.fill,
    border: `1px ${open ? "dashed" : "solid"} ${tone.border}`,
    display: "flex",
    alignItems: "flex-start",
  };
}

function EventBlockView({
  eventId,
  title,
  detail,
  start,
  minutes,
  lane,
  lanes,
  top,
  height,
  continues,
  tone,
  source,
  open = false,
  fontSize,
  marks,
  notes,
  onOpenNote,
  labels = [],
  onRemoveLabel,
  startsAt,
  onOpen,
  children,
}: {
  eventId: string;
  title: string;
  detail: string | null;
  start: string;
  minutes: number;
  lane: number;
  lanes: number;
  top: number;
  height: number;
  continues: boolean;
  tone: GridTone;
  source: string;
  open?: boolean;
  fontSize: number;
  marks: ReturnType<typeof meetingMarks>;
  notes: readonly { id: string; title: string }[];
  onOpenNote: (id: string, title: string) => void;
  labels?: ReturnType<typeof chipsOf>;
  onRemoveLabel?: (label: LabelTone) => void;
  startsAt: string;
  onOpen: (node: HTMLElement) => void;
  children?: ReactNode;
}) {
  const { setNodeRef, listeners } = useEventDrag(eventId, title, tone.fill, tone.border, minutes, open);
  const calendar = source === "exchange" ? "календарь Exchange" : "локальный календарь";
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-editor-anchor="record"
      data-event-id={eventId}
      data-note-drop={eventId}
      data-note-kind="event"
      data-starts-at={startsAt}
      role="button"
      aria-label={`${title}, ${calendar}`}
      onClick={(event) => {
        if (gridClickSuppressed()) return;
        onOpen(event.currentTarget);
      }}
      style={cardBox(lane, lanes, top, height, tone, continues, open)}
    >
      <EventGridBody title={title} detail={detail} start={start} minutes={minutes} blockHeight={height} tone={tone} fontSize={fontSize} marks={marks} notes={notes} onOpenNote={onOpenNote} labels={labels} onRemoveLabel={onRemoveLabel} />
      {children}
      {continues ? <ContinueMark tone={tone} /> : null}
    </div>
  );
}

type WeekScroller = { scrollTo: (options: { y: number; animated?: boolean }) => void };

function Chip({
  label,
  icon,
  onPress,
  colors,
}: {
  label: string;
  icon: string;
  onPress: () => void;
  colors: Palette;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        borderWidth: 1,
        borderColor: colors.outline,
        borderRadius: 8,
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surface,
      }}
    >
      {createElement(
        "span",
        {
          className: "material-symbols-outlined",
          style: { color: colors.text, fontSize: icon === "circle" ? 14 : 20 },
          "aria-hidden": true,
        },
        icon,
      )}
    </Pressable>
  );
}

const SCALES = [
  { id: "agenda", label: "Список" },
  { id: "day", label: "День" },
  { id: "week", label: "Неделя" },
  { id: "days7", label: "7 дней" },
  { id: "fortnight", label: "Две недели" },
  { id: "month", label: "Месяц" },
] as const;

function ScaleMenu({
  value,
  colors,
  fontSize,
  onChange,
}: {
  value: Scale;
  colors: Palette;
  fontSize: number;
  onChange: (scale: (typeof SCALES)[number]["id"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = SCALES.find((item) => item.id === value);
  const label = current?.label ?? "Неделя";
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div ref={root} style={{ position: "relative", flex: "none" }}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Масштаб"
        onClick={() => setOpen((currentOpen) => !currentOpen)}
        style={{
          height: 32,
          minWidth: 156,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "0 8px 0 12px",
          borderRadius: 8,
          border: `1px solid ${colors.outline}`,
          background: colors.surface,
          color: colors.text,
          fontFamily: "Roboto, sans-serif",
          fontSize,
          cursor: "pointer",
        }}
      >
        <span>{label}</span>
        {createElement("span", { className: "material-symbols-outlined", style: { fontSize: 18 }, "aria-hidden": true }, open ? "expand_less" : "expand_more")}
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Масштаб"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            zIndex: 20,
            minWidth: "100%",
            margin: 0,
            padding: 4,
            borderRadius: 8,
            border: `1px solid ${colors.outline}`,
            background: colors.background,
          }}
        >
          {SCALES.map((item) => {
            const selected = item.id === value;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
                style={{
                  width: "100%",
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "0 8px",
                  border: "none",
                  borderRadius: 6,
                  background: "transparent",
                  color: colors.text,
                  fontFamily: "Roboto, sans-serif",
                  fontSize,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {createElement(
                  "span",
                  { className: "material-symbols-outlined", style: { width: 18, fontSize: 18, visibility: selected ? "visible" : "hidden" }, "aria-hidden": true },
                  "check",
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
