export type CalendarScale = "day" | "week" | "days7" | "fortnight" | "month" | "agenda";
export type ViewScale = CalendarScale | "board";
export type TaskView = "list" | "board";
export type ViewSection = "today" | "tasks" | "notes" | "labels" | "projects";
export type LowerSection = "labels" | "projects";
export type ViewPhone = "calendar" | ViewSection;

export type OpenCard =
  | { kind: "task"; id: string; fromGrid: boolean }
  | { kind: "note"; id: string }
  | { kind: "event"; id: string; at: string }
  | { kind: "event-move"; id: string; original: string }
  | { kind: "task-move"; id: string; original: string };

export type TaskGrouping = "none" | "status" | "priority" | "project";
export type NoteTab = { id: string; title: string; icon?: string | null };

export type ViewMemory = {
  section: ViewSection;
  panelOpen: boolean;
  panelWidth: number;
  lower: LowerSection | null;
  lowerShare: number;
  noteTabs: NoteTab[];
  foldedNotes: string[];
  noteSide: boolean;
  boardTab: boolean;
  activeTab: string;
  tasksOpen: boolean;
  phone: ViewPhone;
  weekAnchor: string | null;
  scale: CalendarScale;
  calendarScale: CalendarScale;
  taskView: TaskView;
  hourHeight: number | null;
  taskGrouping: TaskGrouping;
  collapsedGroups: string[];
  collapsedToday: string[];
  collapsedColumns: string[];
  showArchive: boolean;
  card: OpenCard | null;
};

const SCALES = new Set<ViewScale>(["day", "week", "days7", "fortnight", "month", "agenda", "board"]);
const SECTIONS = new Set<ViewSection>(["today", "tasks", "notes", "labels", "projects"]);
const LOWER = new Set<LowerSection>(["labels", "projects"]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const VIEW_DEFAULTS: ViewMemory = {
  section: "tasks",
  panelOpen: true,
  panelWidth: 320,
  lower: null,
  lowerShare: 0.4,
  noteTabs: [],
  foldedNotes: [],
  noteSide: false,
  boardTab: false,
  activeTab: "calendar",
  tasksOpen: true,
  phone: "calendar",
  weekAnchor: null,
  scale: "week",
  calendarScale: "week",
  taskView: "list",
  hourHeight: null,
  taskGrouping: "none",
  collapsedGroups: [],
  collapsedToday: [],
  collapsedColumns: [],
  showArchive: false,
  card: null,
};

export function parseView(raw: string | null): ViewMemory {
  if (!raw) return { ...VIEW_DEFAULTS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...VIEW_DEFAULTS };
  }
  if (!parsed || typeof parsed !== "object") return { ...VIEW_DEFAULTS };
  const row = parsed as Partial<ViewMemory>;
  const record = parsed as Record<string, unknown>;
  const stored = SCALES.has(row.scale as ViewScale) ? row.scale as ViewScale : VIEW_DEFAULTS.scale;
  const storedCalendar = typeof record.calendarScale === "string" ? record.calendarScale : "";
  const calendarScale = storedCalendar !== "board" && SCALES.has(storedCalendar as ViewScale)
    ? storedCalendar as CalendarScale
    : "week";
  const scale: CalendarScale = stored === "board" ? calendarScale : stored;
  const taskView: TaskView = record.taskView === "board" || record.taskView === "list"
    ? record.taskView
    : stored === "board" ? "board" : "list";
  const width = typeof row.panelWidth === "number" && Number.isFinite(row.panelWidth)
    ? Math.min(1600, Math.max(240, Math.round(row.panelWidth)))
    : VIEW_DEFAULTS.panelWidth;
  let section = SECTIONS.has(row.section as ViewSection) ? row.section as ViewSection : VIEW_DEFAULTS.section;
  let lower = LOWER.has(record.lower as LowerSection) ? record.lower as LowerSection : null;
  if (record.lower === "notes" && section === "tasks") section = "notes";
  if (!lower && (section === "labels" || section === "projects")) {
    lower = section;
    section = "tasks";
  }
  const share = typeof record.lowerShare === "number" && Number.isFinite(record.lowerShare)
    ? Math.min(0.8, Math.max(0.2, Math.round(record.lowerShare * 1000) / 1000))
    : VIEW_DEFAULTS.lowerShare;
  const storedTabs = parseNoteTabs(record.noteTabs);
  const legacyBoard = !Array.isArray(record.noteTabs) && record.boardTab !== true && record.boardTab !== false && taskView === "board";
  const boardTab = record.boardTab === true || legacyBoard;
  let noteTabs = storedTabs;
  const legacyNote = !Array.isArray(record.noteTabs) && row.card && typeof row.card === "object" && (row.card as { kind?: string }).kind === "note"
    ? (row.card as { id?: string }).id
    : "";
  if (legacyNote && !noteTabs.some((tab) => tab.id === legacyNote)) noteTabs = [...noteTabs, { id: legacyNote, title: "Заметка" }];
  let activeTab = typeof record.activeTab === "string" ? record.activeTab : "";
  if (!activeTab && legacyBoard) activeTab = "board";
  else if (!activeTab && legacyNote) activeTab = legacyNote;
  if (activeTab !== "calendar" && activeTab !== "board" && !noteTabs.some((tab) => tab.id === activeTab)) activeTab = "calendar";
  if (!activeTab) activeTab = "calendar";
  const tasksOpen = record.tasksOpen === false ? false : true;
  return {
    section,
    panelOpen: row.panelOpen === false ? false : true,
    panelWidth: width,
    lower,
    lowerShare: share,
    noteTabs,
    foldedNotes: parseFolded(record.foldedNotes),
    noteSide: record.noteSide === true,
    boardTab,
    activeTab,
    tasksOpen,
    phone: row.phone === "calendar" || SECTIONS.has(row.phone as ViewSection) ? row.phone as ViewPhone : VIEW_DEFAULTS.phone,
    weekAnchor: typeof row.weekAnchor === "string" && DAY.test(row.weekAnchor) ? row.weekAnchor : null,
    scale,
    calendarScale,
    taskView,
    taskGrouping: parseGrouping(record.taskGrouping),
    collapsedGroups: parseCollapsed(record.collapsedGroups),
    collapsedToday: parseCollapsed(record.collapsedToday),
    collapsedColumns: parseColumns(record.collapsedColumns),
    showArchive: record.showArchive === true,
    hourHeight: typeof record.hourHeight === "number" && record.hourHeight >= 64 && record.hourHeight <= 4000
      ? Math.round(record.hourHeight)
      : null,
    card: parseCard(row.card),
  };
}

function parseFolded(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const notes: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    notes.push(item);
    if (notes.length === 200) break;
  }
  return notes;
}

function parseNoteTabs(value: unknown): NoteTab[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const tabs: NoteTab[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { id?: unknown; title?: unknown; icon?: unknown };
    if (typeof row.id !== "string" || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    const title = typeof row.title === "string" && row.title.trim() ? row.title.trim().slice(0, 200) : "Заметка";
    const icon = typeof row.icon === "string" && row.icon.trim() ? row.icon.trim().slice(0, 64) : null;
    tabs.push({ id: row.id, title, ...(icon ? { icon } : {}) });
    if (tabs.length >= 30) break;
  }
  return tabs;
}

function parseGrouping(value: unknown): TaskGrouping {
  return value === "status" || value === "priority" || value === "project" ? value : "none";
}

function parseCollapsed(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0 && item.length <= 200).slice(0, 100);
}

const BOARD_COLUMNS = new Set(["todo", "queued", "in_progress", "waiting", "done", "archived"]);

function parseColumns(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const columns: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !BOARD_COLUMNS.has(item) || seen.has(item)) continue;
    seen.add(item);
    columns.push(item);
  }
  return columns;
}

function parseCard(value: unknown): OpenCard | null {
  if (!value || typeof value !== "object") return null;
  const card = value as Partial<OpenCard> & { fromGrid?: boolean; at?: string; original?: string };
  if (typeof card.id !== "string" || !card.id) return null;
  if (card.kind === "task") return { kind: "task", id: card.id, fromGrid: card.fromGrid === true };
  if (card.kind === "note") return { kind: "note", id: card.id };
  if (card.kind === "event" && typeof card.at === "string") return { kind: "event", id: card.id, at: card.at };
  if (card.kind === "event-move" && typeof card.original === "string") return { kind: "event-move", id: card.id, original: card.original };
  if (card.kind === "task-move" && typeof card.original === "string") return { kind: "task-move", id: card.id, original: card.original };
  return null;
}

const memoryByAccount = new Map<string, ViewMemory>();
let account = "";
let cardOwner = "";

function storageKey(email: string) {
  return `ah-view:${email}`;
}

export function bindView(email: string): ViewMemory {
  if (account === email && memoryByAccount.has(email)) return memoryByAccount.get(email) ?? VIEW_DEFAULTS;
  account = email;
  cardOwner = "";
  const stored = parseView(typeof localStorage === "undefined" ? null : localStorage.getItem(storageKey(email)));
  memoryByAccount.set(email, stored);
  return stored;
}

export function viewMemory(): ViewMemory {
  return memoryByAccount.get(account) ?? VIEW_DEFAULTS;
}

export function rememberView(patch: Partial<ViewMemory>) {
  const next = { ...viewMemory(), ...patch };
  if (!account) return;
  memoryByAccount.set(account, next);
  localStorage.setItem(storageKey(account), JSON.stringify(next));
}

export function visibleCard(active: string, card: OpenCard | null): OpenCard | null {
  if (!card) return null;
  if (card.kind === "note") return active === card.id ? card : null;
  if (card.kind === "task") return card;
  return active === "calendar" ? card : null;
}

export function rememberCard(owner: string, card: OpenCard | null) {
  if (card === null && cardOwner !== owner) return;
  cardOwner = card ? owner : "";
  rememberView({ card });
}
