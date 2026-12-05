import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { createElement } from "react";
import { createPortal } from "react-dom";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { api } from "../../api/client";
import { logout } from "../../api/auth";
import { flushOffline } from "../../services/offlineQueue";
import { notifyWork } from "../calendar/refresh";
import { bindOpener } from "../work/noteLinks";
import type { Profile } from "../../api/types";
import { type Task } from "../../api/work";
import { useUi } from "../../store/ui";
import { rememberView, viewMemory, visibleCard, type LowerSection, type OpenCard, type TaskGrouping, type ViewSection } from "../../store/viewState";
import { dockParent } from "./dock";
import { closeOtherTabs, closeTab, openNote, paintNotes, retitle, savedTabs, tabKey, tabLabel, type StripTab } from "./workTabs";
import { NoteGlyph } from "../notes/NoteIconField";
import { DEFAULT_NOTE_ICON } from "../notes/noteIcons";
import { todayIso } from "../../shared/week";
import { fontScale, palette } from "../../theme/tokens";
import { DragBoard } from "../calendar/drag";
import { BoardView } from "../calendar/BoardView";
import { WeekGrid } from "../calendar/WeekGrid";
import { NotesPanel } from "../notes/NotesPanel";
import { SettingsPanel } from "../settings/SettingsPanel";
import { ProjectsPanel } from "../projects/ProjectsPanel";
import { LabelsPanel } from "../labels/LabelsPanel";
import { GroupingSelect } from "../tasks/GroupingSelect";
import type { LaneFields } from "../tasks/taskGroups";
import { TasksPanel } from "../tasks/TasksPanel";
import { TodayPanel } from "../tasks/TodayPanel";
import { installClickGuard } from "../work/clickGuard";
import { claimPopup, dismissPopup, releasePopup } from "../work/popup";

const RAIL_TOP = [
  { id: "today" as const, icon: "today", label: "Сегодня" },
  { id: "tasks" as const, icon: "checklist", label: "Задачи" },
  { id: "notes" as const, icon: "sticky_note_2", label: "Заметки" },
];

const RAIL_END = [
  { id: "labels" as const, icon: "bookmark", label: "Метки" },
  { id: "projects" as const, icon: "folder", label: "Проекты" },
];

const SECTION_TITLE = {
  today: "Сегодня",
  tasks: "Задачи",
  notes: "Заметки",
  labels: "Метки",
  projects: "Проекты",
};

const SETTINGS = { id: "settings" as const, icon: "settings", label: "Настройки" };
const PANEL_MIN = 240;
const CALENDAR_MIN = 360;

export function Shell({ profile, onProfile, onLogout }: { profile: Profile; onProfile: (profile: Profile) => void; onLogout: () => void }) {
  const colors = palette(profile.theme);
  const type = fontScale(profile.font_size);
  const windowWidth = useWindowDimensions().width;
  const wide = windowWidth >= 840;
  const panelMax = Math.max(PANEL_MIN, windowWidth - 56 - CALENDAR_MIN);
  const booted = useRef(false);
  if (!booted.current) {
    booted.current = true;
    const saved = viewMemory();
    useUi.setState({
      section: saved.section,
      panelOpen: saved.panelOpen,
      phone: saved.phone,
      ...(saved.weekAnchor ? { weekAnchor: saved.weekAnchor } : {}),
    });
  }
  const [panelWidth, setPanelWidth] = useState(() => viewMemory().panelWidth);
  const [lower, setLower] = useState<LowerSection | null>(() => viewMemory().lower);
  const [lowerShare, setLowerShare] = useState(() => viewMemory().lowerShare);
  const [tasksSlot, setTasksSlot] = useState<HTMLDivElement | null>(null);
  const [notesSlot, setNotesSlot] = useState<HTMLDivElement | null>(null);
  const [pageSlot, setPageSlot] = useState<HTMLDivElement | null>(null);
  const [strip, setStrip] = useState<StripTab[]>(() => {
    const saved = viewMemory();
    return [
      { kind: "board" as const },
      ...saved.noteTabs.map((tab) => ({ kind: "note" as const, id: tab.id, title: tab.title, icon: tab.icon ?? null })),
    ];
  });
  const [active, setActive] = useState(() => viewMemory().activeTab);
  const [tasksOpen, setTasksOpen] = useState(() => viewMemory().tasksOpen);
  const stripRef = useRef(strip);
  stripRef.current = strip;
  const ui = useUi();
  const anchor = ui.weekAnchor;
  const [taskCompose, setTaskCompose] = useState(0);
  const [noteCompose, setNoteCompose] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [taskFocus, setTaskFocus] = useState<{ id: string; anchor: HTMLElement | null; nonce: number; fromGrid?: boolean; pin?: "link" } | null>(null);
  const [taskGrouping, setTaskGrouping] = useState<TaskGrouping>(() => viewMemory().taskGrouping);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>(() => viewMemory().collapsedGroups);
  const [collapsedToday, setCollapsedToday] = useState<string[]>(() => viewMemory().collapsedToday);
  const [collapsedColumns, setCollapsedColumns] = useState<string[]>(() => viewMemory().collapsedColumns);
  const [showArchive, setShowArchive] = useState(() => viewMemory().showArchive);
  const [restoreCard] = useState<OpenCard | null>(() => viewMemory().card);
  const [noteFocus, setNoteFocus] = useState<{ id: string; nonce: number; block?: string } | null>(null);
  const [noteQuiet, setNoteQuiet] = useState(0);
  const [requestedEvent, setRequestedEvent] = useState<{ id: string; at: string; nonce: number } | null>(null);
  const [params, setParams] = useSearchParams();
  const [exchangeNote, setExchangeNote] = useState("");
  const addAnchor = useRef<HTMLButtonElement>(null);
  const boardAdd = useRef<({ status: Task["status"]; anchor: HTMLElement } & LaneFields) | null>(null);

  function addTask(status: Task["status"], anchor: HTMLElement, lane?: LaneFields) {
    hideSettings();
    boardAdd.current = { status, anchor, ...lane };
    setTaskCompose((value) => value + 1);
  }

  function persistTabs(tabs: StripTab[], activeTab: string, tasks = tasksOpen) {
    const saved = savedTabs(tabs);
    rememberView({
      noteTabs: saved.notes,
      boardTab: saved.board,
      activeTab: activeTab === "draft" ? "calendar" : activeTab,
      tasksOpen: tasks,
      taskView: "list",
    });
  }

  function applyStrip(next: { tabs: StripTab[]; active: string }, tasks = tasksOpen) {
    stripRef.current = next.tabs;
    setStrip(next.tabs);
    setActive(next.active);
    persistTabs(next.tabs, next.active, tasks);
  }

  function showNote(id: string, title: string, icon?: string | null) {
    applyStrip(openNote(stripRef.current, id, title, icon));
    if (!wide) ui.showCalendar();
  }

  function showFaces(faces: { id: string; icon: string | null }[]) {
    const next = paintNotes(stripRef.current, new Map(faces.map((face) => [face.id, face.icon])));
    if (next.every((tab, index) => tab === stripRef.current[index])) return;
    stripRef.current = next;
    setStrip(next);
    rememberView({ noteTabs: savedTabs(next).notes });
  }

  function renameTab(id: string | null, title: string) {
    const next = retitle(stripRef.current, id, title);
    stripRef.current = next;
    setStrip(next);
    if (id) rememberView({ noteTabs: savedTabs(next).notes });
  }

  function dismissTab(key: string) {
    applyStrip(closeTab(stripRef.current, active, key));
  }

  function dismissOtherTabs(key: string) {
    const next = closeOtherTabs(stripRef.current, key);
    forgetNoteCard(next.active);
    applyStrip(next);
  }

  function showTasks() {
    setTasksOpen(true);
    persistTabs(stripRef.current, active, true);
    ui.openSection("tasks");
  }

  function forgetNoteCard(nextTab: string) {
    const card = viewMemory().card;
    if (card?.kind === "note" && nextTab !== card.id) rememberView({ card: null });
  }

  function showCalendarTab() {
    hideSettings();
    forgetNoteCard("calendar");
    setActive("calendar");
    persistTabs(stripRef.current, "calendar");
    ui.showCalendar();
  }

  function selectTab(key: string) {
    hideSettings();
    void dismissPopup();
    forgetNoteCard(key);
    setActive(key);
    persistTabs(stripRef.current, key);
    if (!wide) ui.showCalendar();
    if (key !== "calendar" && key !== "board" && key !== "draft") setNoteFocus({ id: key, nonce: Date.now() });
  }

  useEffect(() => {
    let live = true;
    const run = () => {
      void flushOffline(api).then((changed) => {
        if (live && changed) notifyWork();
      });
    };
    const timer = window.setInterval(run, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => installClickGuard(), []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".editor-pop, .settings-pop, .choice-menu, .step-menu, .link-tip, .confirm-layer, .ritual-pop, .notice-panel")) return;
      void dismissPopup();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  function hideSettings() {
    setSettingsOpen(false);
    releasePopup("settings");
  }

  async function showSettings() {
    const opened = await claimPopup("settings", async () => {
      setSettingsOpen(false);
      releasePopup("settings");
      return true;
    });
    if (opened) setSettingsOpen(true);
  }

  useEffect(() => {
    const kind = params.get("open");
    const id = params.get("id");
    if (!kind || !id) return;
    if (kind === "task") {
      ui.openSection("tasks");
      setTaskFocus({ id, anchor: null, nonce: Date.now() });
    } else if (kind === "event") {
      ui.showCalendar();
      setRequestedEvent({ id, at: params.get("at") ?? "", nonce: Date.now() });
    }
    setParams({}, { replace: true });
  }, [params, setParams, ui]);

  useEffect(() => {
    const flag = params.get("exchange");
    if (!flag) return;
    if (flag === "error") setExchangeNote("Не удалось подключить Exchange");
    void showSettings();
    setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    document.documentElement.dataset.theme = profile.theme;
  }, [profile.theme]);

  useEffect(() => useUi.subscribe((state) => {
    rememberView({
      section: state.section,
      panelOpen: state.panelOpen,
      phone: state.phone,
      weekAnchor: state.weekAnchor,
    });
  }), []);

  useEffect(() => {
    const card = visibleCard(viewMemory().activeTab, restoreCard);
    if (restoreCard?.kind === "note" && !card) rememberView({ card: null });
    if (card?.kind !== "task") return;
    setTaskFocus({ id: card.id, anchor: null, nonce: Date.now(), fromGrid: card.fromGrid });
  }, [restoreCard]);

  const chooseGrouping = useCallback((value: TaskGrouping) => {
    setTaskGrouping(value);
    rememberView({ taskGrouping: value });
  }, []);

  const revealArchive = useCallback(() => {
    setShowArchive((current) => {
      if (!current) rememberView({ showArchive: true });
      return true;
    });
  }, []);

  const toggleArchive = useCallback(() => {
    setShowArchive((current) => {
      rememberView({ showArchive: !current });
      return !current;
    });
  }, []);

  const toggleGroup = useCallback((key: string) => {
    setCollapsedGroups((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
      rememberView({ collapsedGroups: next });
      return next;
    });
  }, []);

  const toggleToday = useCallback((key: string) => {
    setCollapsedToday((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
      rememberView({ collapsedToday: next });
      return next;
    });
  }, []);

  const toggleColumn = useCallback((status: string) => {
    setCollapsedColumns((current) => {
      const next = current.includes(status) ? current.filter((item) => item !== status) : [...current, status];
      rememberView({ collapsedColumns: next });
      return next;
    });
  }, []);

  function chooseWidth(width: number) {
    setPanelWidth(width);
    rememberView({ panelWidth: width });
  }

  function chooseLower(next: LowerSection) {
    hideSettings();
    setLower(next);
    rememberView({ lower: next });
    useUi.setState({ panelOpen: true });
  }

  function openRail(id: ViewSection) {
    if (id === "labels" || id === "projects") {
      chooseLower(id);
      return;
    }
    if (id === "today") {
      hideSettings();
      ui.openSection("today");
      return;
    }
    if (id === "notes") {
      hideSettings();
      useUi.setState({ panelOpen: true, section: "notes" });
      if (!stripRef.current.some((tab) => tab.kind === "note")) {
        setNoteFocus(null);
        setNoteQuiet((value) => value + 1);
      }
      return;
    }
    if (id === "tasks") {
      showTasks();
      return;
    }
    setTasksOpen(true);
    rememberView({ tasksOpen: true });
    ui.openSection(id);
  }

  function hideLower() {
    setLower(null);
    rememberView({ lower: null });
  }

  function chooseShare(share: number) {
    const next = Math.min(0.8, Math.max(0.2, Math.round(share * 1000) / 1000));
    setLowerShare(next);
    rememberView({ lowerShare: next });
  }

  useEffect(() => bindOpener((request) => {
    hideSettings();
    if (request.kind === "note") {
      const known = stripRef.current.find((tab) => tab.kind === "note" && tab.id === request.id);
      showNote(request.id, known && known.kind === "note" ? known.title : "Заметка", known && known.kind === "note" ? known.icon : undefined);
      return;
    }
    if (request.kind === "task") {
      if (request.anchor) {
        setTaskFocus({ id: request.id, anchor: request.anchor, nonce: Date.now(), pin: "link" });
      } else {
        ui.openSection("tasks");
        setTaskFocus({ id: request.id, anchor: null, nonce: Date.now() });
      }
      return;
    }
    hideSettings();
    forgetNoteCard("calendar");
    setActive("calendar");
    persistTabs(stripRef.current, "calendar");
    ui.showCalendar();
    setRequestedEvent({ id: request.id, at: request.at ?? "", nonce: Date.now() });
  }), [wide, active, ui]);

  useEffect(() => {
    if (active === "calendar" || active === "board" || active === "draft") {
      setNoteFocus(null);
      return;
    }
    setNoteFocus((current) => (current?.id === active ? current : { id: active, nonce: Date.now() }));
  }, [active]);

  useEffect(() => {
    if (!wide) return;
    if (ui.section !== "labels" && ui.section !== "projects") return;
    setLower(ui.section);
    rememberView({ lower: ui.section });
    useUi.setState({ section: "tasks" });
  }, [wide, ui.section]);

  useEffect(() => {
    if (ui.weekAnchor) return;
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: profile.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    ui.setWeekAnchor(today);
  }, [profile.timezone, ui]);

  const openedLower: LowerSection | null = wide
    ? (ui.section === "labels" || ui.section === "projects" ? ui.section : lower)
    : null;
  const topSection: ViewSection = !wide ? ui.section : ui.section === "notes" || ui.section === "today" ? ui.section : "tasks";
  const showTop = !wide || topSection === "notes" || topSection === "today" || tasksOpen;

  function sectionPane(section: ViewSection, onClose: (() => void) | null, closeLabel: string) {
    if (section === "today") {
      return (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", background: colors.surface }}>
          <div className="panel-head">
            <div className="panel-head-main">
              <span className="panel-head-title" style={{ color: colors.text, fontSize: type.card }}>Сегодня</span>
              <span className="panel-head-spacer" />
            </div>
            {onClose ? (
              <button type="button" className="panel-close" aria-label={closeLabel} onClick={onClose} style={{ color: colors.text }}>
                <span className="material-symbols-outlined" aria-hidden>left_panel_close</span>
              </button>
            ) : null}
          </div>
          <TodayPanel
            colors={colors}
            fontSize={profile.font_size}
            timeZone={profile.timezone}
            hiddenStatuses={profile.hidden_task_statuses}
            collapsed={collapsedToday}
            onToggle={toggleToday}
            onOpen={(id, node) => {
              hideSettings();
              setTaskFocus({ id, anchor: node, nonce: Date.now() });
            }}
          />
        </div>
      );
    }
    if (section === "tasks") {
      return <div ref={setTasksSlot} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }} />;
    }
    if (section === "notes") {
      return (
        <View style={{ flex: 1, minHeight: 0, height: "100%", backgroundColor: colors.surface }}>
          <div className="panel-head">
            <div className="panel-head-main">
              <span className="panel-head-title" style={{ color: colors.text, fontSize: type.card }}>Заметки</span>
              <button
                type="button"
                className="add-button add-button-quiet"
                data-editor-anchor="add"
                aria-label="Добавить"
                onClick={() => setNoteCompose((value) => value + 1)}
                style={{ color: colors.text }}
              >
                +
              </button>
              <span className="panel-head-spacer" />
            </div>
            {onClose ? (
              <button type="button" className="panel-close" aria-label={closeLabel} onClick={onClose} style={{ color: colors.text }}>
                <span className="material-symbols-outlined" aria-hidden>left_panel_close</span>
              </button>
            ) : null}
          </div>
          <div ref={setNotesSlot} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }} />
        </View>
      );
    }
    return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.surface }}>
      <div className="panel-head">
        <div className="panel-head-main">
          <span className="panel-head-title" style={{ color: colors.text, fontSize: type.card }}>
            {SECTION_TITLE[section]}
          </span>
          <span className="panel-head-spacer" />
        </div>
        {onClose ? (
          <button type="button" className="panel-close" aria-label={closeLabel} onClick={onClose} style={{ color: colors.text }}>
            <span className="material-symbols-outlined" aria-hidden>left_panel_close</span>
          </button>
        ) : null}
      </div>
      {section === "labels" ? <LabelsPanel colors={colors} fontSize={profile.font_size} /> : null}
      {section === "projects" ? <ProjectsPanel colors={colors} fontSize={profile.font_size} /> : null}
    </View>
    );
  }

  const railShown = Boolean(ui.panelOpen);
  const topRail = railShown && showTop ? topSection : null;
  const lowerRail = railShown && openedLower ? openedLower : null;
  function railButton(item: (typeof RAIL_TOP)[number] | (typeof RAIL_END)[number], pad: number) {
    const on = item.id === topRail || item.id === lowerRail;
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: on }}
        onPress={() => openRail(item.id)}
        style={{ alignItems: "center", paddingVertical: pad }}
      >
        <span className={on ? "rail-mark is-current" : "rail-mark"} style={{ color: colors.text }}>
          <Icon name={item.icon} color={colors.text} filled={on} />
        </span>
      </Pressable>
    );
  }

  const topPane = showTop ? sectionPane(topSection, wide ? ui.closePanel : null, "Скрыть панель") : null;
  const lowerPane = wide && openedLower ? sectionPane(openedLower, hideLower, "Скрыть нижний блок") : null;
  const panel = topPane && lowerPane ? (
    <PanelSplit
      share={lowerShare}
      line={colors.outline}
      mark={colors.frame}
      onShare={chooseShare}
      top={topPane}
      bottom={lowerPane}
    />
  ) : topPane ?? lowerPane;

  const bottomBar = (
    <View style={{ height: 56, flexDirection: "row", borderTopWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Календарь" onPress={showCalendarTab} style={tab}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontFamily: "Roboto, sans-serif" }}>Календарь</Text>
      </Pressable>
      {[...RAIL_TOP, ...RAIL_END].map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          onPress={() => { hideSettings(); openRail(item.id); }}
          style={tab}
        >
          <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontFamily: "Roboto, sans-serif" }}>{item.label}</Text>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel={SETTINGS.label} onPress={() => { void showSettings(); }} style={tab}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontFamily: "Roboto, sans-serif" }}>{SETTINGS.label}</Text>
      </Pressable>
    </View>
  );

  const narrowSection = !wide && !settingsOpen && ui.phone !== "calendar";
  const pageOpen = active === "draft" || (active !== "calendar" && active !== "board");

  return (
    <DragBoard colors={colors}>
    <View style={{ flex: 1, backgroundColor: colors.background, flexDirection: wide ? "row" : "column" }}>
      {wide ? (
        <View style={{ width: 56, justifyContent: "space-between", borderRightWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface }}>
          <View>
            {RAIL_TOP.map((item) => railButton(item, 8))}
          </View>
          <View>
            {RAIL_END.map((item) => railButton(item, 12))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={SETTINGS.label}
              onPress={() => { void showSettings(); }}
              style={{ alignItems: "center", paddingVertical: 12 }}
            >
              <Icon name={SETTINGS.icon} color={colors.text} />
            </Pressable>
          </View>
        </View>
      ) : null}
      {wide && ui.panelOpen && panel ? (
        <PanelSizer
          width={Math.min(panelWidth, panelMax)}
          min={PANEL_MIN}
          max={panelMax}
          line={colors.outline}
          mark={colors.frame}
          onWidth={chooseWidth}
        >
          {panel}
        </PanelSizer>
      ) : null}
      {!wide && settingsOpen ? (
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <ScrollView style={{ flex: 1 }}>
            <View style={{ padding: 16 }}>
              <SettingsPanel
                profile={profile}
                colors={colors}
                exchangeNote={exchangeNote}
                onSaved={(next) => {
                  onProfile(next);
                  hideSettings();
                }}
                onLogout={() => {
                  void logout().finally(onLogout);
                }}
              />
            </View>
          </ScrollView>
        </View>
      ) : (
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: colors.background, position: "relative", zIndex: 2 }}>
          <WorkTabs tabs={strip} active={active} text={colors.text} line={colors.outline} surface={colors.surface} onSelect={selectTab} onClose={dismissTab} onCloseOthers={dismissOtherTabs} />
          {narrowSection ? <div style={{ flex: 1, minHeight: 0, display: "flex" }}>{panel}</div> : null}
          <div style={{ flex: narrowSection ? "0 0 0" : 1, minHeight: 0, display: narrowSection ? "none" : "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: active === "calendar" ? "flex" : "none", flexDirection: "column" }}>
              {anchor ? (
                <WeekGrid
                  profile={profile}
                  anchor={anchor}
                  onAnchor={ui.setWeekAnchor}
                  colors={colors}
                  requestedEvent={requestedEvent}
                  restoreCard={restoreCard}
                  onOpenTask={(id, node, fromGrid) => {
                    hideSettings();
                    showTasks();
                    setTaskFocus({
                      id,
                      anchor: wide ? node : null,
                      nonce: Date.now(),
                      fromGrid: fromGrid === true,
                    });
                  }}
                  onOpenNote={(id, title) => {
                    hideSettings();
                    showNote(id, title);
                  }}
                />
              ) : (
                <Text style={{ color: colors.text, padding: 16 }}>Загрузка</Text>
              )}
            </div>
            {strip.some((item) => item.kind === "board") ? (
              <div style={{ flex: active === "board" ? 1 : "0 0 0", minWidth: 0, minHeight: 0, overflow: "hidden", display: active === "board" ? "flex" : "none", flexDirection: "column", background: colors.surface }}>
                <div className="panel-head">
                  <div className="panel-head-main">
                    <span className="panel-head-title" style={{ color: colors.text, fontSize: type.card }}>Доска</span>
                    <div className="panel-head-group">
                      <GroupingSelect
                        value={taskGrouping}
                        onChange={chooseGrouping}
                        colors={colors}
                        fontSize={type.caption}
                        includeStatus
                        style={{ width: "100%", maxWidth: "none" }}
                      />
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
                  <BoardView
                    colors={colors}
                    fontSize={type.body}
                    today={todayIso(profile.timezone)}
                    timeZone={profile.timezone}
                    hiddenStatuses={profile.hidden_task_statuses}
                    onOpenTask={(id, node) => {
                      hideSettings();
                      setTaskFocus({ id, anchor: node, nonce: Date.now() });
                    }}
                    onAddTask={addTask}
                    grouping={taskGrouping === "status" ? "none" : taskGrouping}
                    collapsed={collapsedGroups}
                    onToggleGroup={toggleGroup}
                    collapsedColumns={collapsedColumns}
                    onToggleColumn={toggleColumn}
                    showArchive={showArchive}
                  />
                </div>
              </div>
            ) : null}
            {pageOpen ? <div ref={setPageSlot} style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", background: colors.surface }} /> : null}
          </div>
        </div>
      )}
      {!wide ? bottomBar : null}
      {wide && settingsOpen
        ? createPortal(
            <div
              className="settings-pop"
              style={{ backgroundColor: colors.background, border: `1.5px solid ${colors.frame}` }}
            >
              <SettingsPanel
                profile={profile}
                colors={colors}
                exchangeNote={exchangeNote}
                onSaved={(next) => {
                  onProfile(next);
                  hideSettings();
                }}
                onLogout={() => {
                  void logout().finally(onLogout);
                }}
              />
            </div>,
            document.body,
          )
        : null}
      <Dock into={tasksSlot}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, height: "100%", background: colors.surface }}>
          <div className="panel-head">
            <div className="panel-head-main">
              <span className="panel-head-title" style={{ color: colors.text, fontSize: type.card }}>Задачи</span>
              <button
                ref={addAnchor}
                type="button"
                className="add-button add-button-quiet"
                data-editor-anchor="add"
                aria-label="Добавить задачу"
                onClick={(event) => addTask("todo", event.currentTarget)}
                style={{ color: colors.text }}
              >
                +
              </button>
              <span className="panel-head-spacer" />
            </div>
            {wide ? (
              <button type="button" className="panel-close" aria-label="Скрыть панель" aria-pressed onClick={ui.closePanel} style={{ color: colors.text }}>
                <span className="material-symbols-outlined" aria-hidden>left_panel_close</span>
              </button>
            ) : null}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <TasksPanel colors={colors} fontSize={profile.font_size} composeToken={taskCompose} boardAdd={boardAdd} addAnchor={addAnchor} timeZone={profile.timezone} focus={taskFocus} defaultMinutes={profile.default_reminder_minutes} siyuanDomain={profile.siyuan_domain} weekStart={profile.week_start} hiddenStatuses={profile.hidden_task_statuses} grouping={taskGrouping} collapsedGroups={collapsedGroups} onToggleGroup={toggleGroup} showArchive={showArchive} onToggleArchive={toggleArchive} onRevealArchive={revealArchive} onOpenNote={(id, title, block) => { showNote(id, title); setNoteFocus({ id, nonce: Date.now(), block }); }} />
          </div>
        </div>
      </Dock>
      <Dock into={notesSlot}>
        <NotesPanel
          colors={colors}
          fontSize={profile.font_size}
          composeToken={noteCompose}
          siyuanDomain={profile.siyuan_domain}
          focus={noteFocus}
          activeId={active !== "calendar" && active !== "board" && active !== "draft" ? active : null}
          quiet={noteQuiet}
          surface={pageSlot}
          onOpenTab={showNote}
          onFaces={showFaces}
          onRetitle={renameTab}
          onCloseTab={dismissTab}
          onOpenTask={(id, anchor) => {
            setTaskFocus({ id, anchor, nonce: Date.now(), pin: "link" });
          }}
        />
      </Dock>
    </View>
    </DragBoard>
  );
}

function Dock({ into, children }: { into: HTMLElement | null; children: ReactNode }) {
  // The host element never changes. React remounts portal children when the
  // container changes, and a remount of the task list replays the last card.
  const [host] = useState(() => {
    const node = document.createElement("div");
    node.style.display = "flex";
    node.style.flexDirection = "column";
    node.style.flex = "1 1 auto";
    node.style.minHeight = "0";
    node.style.minWidth = "0";
    node.style.height = "100%";
    return node;
  });
  const [park, setPark] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const parent = dockParent(into, park);
    if (!parent || host.parentElement === parent) return;
    parent.appendChild(host);
  }, [host, into, park]);
  useEffect(() => () => host.remove(), [host]);
  return (
    <>
      <div ref={setPark} style={{ display: "none" }} />
      {createPortal(children, host)}
    </>
  );
}

function WorkTabs({
  tabs,
  active,
  text,
  line,
  surface,
  onSelect,
  onClose,
  onCloseOthers,
}: {
  tabs: readonly StripTab[];
  active: string;
  text: string;
  line: string;
  surface: string;
  onSelect: (key: string) => void;
  onClose: (key: string) => void;
  onCloseOthers: (key: string) => void;
}) {
  const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const menuNode = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && menuNode.current?.contains(target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [menu]);
  const items: { key: string; label: string; closable: boolean; icon: string | null }[] = [
    { key: "calendar", label: "Календарь", closable: false, icon: null },
    ...tabs.map((tab) => ({
      key: tabKey(tab),
      label: tabLabel(tab),
      closable: tab.kind !== "board",
      icon: tab.kind === "note" ? (tab.icon?.trim() || DEFAULT_NOTE_ICON) : null,
    })),
  ];
  return (
    <div className="work-tabs" style={{ borderBottom: `1px solid ${line}` }}>
      {items.map((item) => {
        const current = item.key === active;
        return (
          <div
            key={item.key}
            className={["work-tab", current ? "is-active" : "", item.closable ? "" : "is-fixed"].filter(Boolean).join(" ")}
            style={{ color: text, background: current ? surface : "transparent", borderColor: current ? line : "transparent" }}
            onContextMenu={(event) => {
              event.preventDefault();
              const width = 340;
              const height = 44;
              setMenu({
                key: item.key,
                x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
                y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
              });
            }}
          >
            <button
              type="button"
              className="work-tab-main"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                onSelect(item.key);
              }}
            >
              {item.icon ? <span className="work-tab-icon" aria-hidden><NoteGlyph icon={item.icon} /></span> : null}
              <span className="work-tab-label">{item.label}</span>
            </button>
            {item.closable ? (
              <button
                type="button"
                className="work-tab-close"
                aria-label={`Закрыть ${item.label}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => onClose(item.key)}
                style={{ color: text }}
              >
                <span className="material-symbols-outlined" aria-hidden>close</span>
              </button>
            ) : null}
          </div>
        );
      })}
      {menu
        ? createPortal(
            <div
              ref={menuNode}
              className="choice-menu choice-menu-fit tab-menu"
              role="menu"
              style={{ top: menu.y, left: menu.x, background: surface, border: `1px solid ${line}`, color: text }}
            >
              <button
                type="button"
                className="choice-option"
                role="menuitem"
                onClick={() => {
                  const key = menu.key;
                  setMenu(null);
                  onCloseOthers(key);
                }}
              >
                Закрыть все вкладки, кроме текущей
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function PanelSplit({
  share,
  line,
  mark,
  onShare,
  top,
  bottom,
}: {
  share: number;
  line: string;
  mark: string;
  onShare: (share: number) => void;
  top: ReactNode;
  bottom: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; share: number } | null>(null);
  const topGrow = 1 - share;
  function clamp(value: number) {
    return Math.min(0.8, Math.max(0.2, value));
  }
  return (
    <div ref={box} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ flex: `${topGrow} 1 0`, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>{top}</div>
      <div style={{ flex: `${share} 1 0`, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", borderTop: `1px solid ${line}` }}>{bottom}</div>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Высота нижнего блока"
        aria-valuemin={20}
        aria-valuemax={80}
        aria-valuenow={Math.round(share * 100)}
        tabIndex={0}
        style={{ position: "absolute", left: 0, right: 0, top: `${topGrow * 100}%`, height: 14, marginTop: -7, cursor: "row-resize", touchAction: "none", zIndex: 3 }}
        onPointerDown={(event) => {
          drag.current = { y: event.clientY, share };
          event.currentTarget.setPointerCapture(event.pointerId);
          event.preventDefault();
        }}
        onPointerMove={(event) => {
          if (!drag.current || !box.current) return;
          const height = box.current.getBoundingClientRect().height;
          if (height <= 0) return;
          onShare(clamp(drag.current.share - (event.clientY - drag.current.y) / height));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") onShare(clamp(share + 0.04));
          if (event.key === "ArrowDown") onShare(clamp(share - 0.04));
        }}
      >
        <span
          aria-hidden
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            display: "flex",
            gap: 3,
            padding: "3px 5px",
            borderRadius: 4,
            background: line,
          }}
        >
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
        </span>
      </div>
    </div>
  );
}

function PanelSizer({
  width,
  min,
  max,
  line,
  mark,
  onWidth,
  children,
}: {
  width: number;
  min: number;
  max: number;
  line: string;
  mark: string;
  onWidth: (width: number) => void;
  children: ReactNode;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  function clamp(value: number) {
    return Math.min(max, Math.max(min, value));
  }
  return (
    <div style={{ width, minWidth: 0, position: "relative", zIndex: 1, display: "flex", flexDirection: "column", minHeight: 0, borderRight: `1px solid ${line}` }}>
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>{children}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина списка"
        aria-valuemin={min}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        style={{ position: "absolute", top: 0, bottom: 0, right: -7, width: 14, cursor: "col-resize", touchAction: "none" }}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, width };
          event.currentTarget.setPointerCapture(event.pointerId);
          event.preventDefault();
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          onWidth(clamp(drag.current.width + event.clientX - drag.current.x));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") onWidth(clamp(width - 16));
          if (event.key === "ArrowRight") onWidth(clamp(width + 16));
        }}
      >
        <span
          aria-hidden
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            display: "flex",
            flexDirection: "column",
            gap: 3,
            padding: "5px 3px",
            borderRadius: 4,
            background: line,
          }}
        >
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
          <i style={{ width: 3, height: 3, borderRadius: 2, background: mark, display: "block" }} />
        </span>
      </div>
    </div>
  );
}

function Icon({ name, color, filled = false }: { name: string; color: string; filled?: boolean }) {
  return createElement(
    "span",
    {
      className: filled ? "material-symbols-outlined rail-icon-on" : "material-symbols-outlined",
      style: { color, fontSize: 24 },
      "aria-hidden": true,
    },
    name,
  );
}

const tab = { flex: 1, alignItems: "center" as const, justifyContent: "center" as const };
