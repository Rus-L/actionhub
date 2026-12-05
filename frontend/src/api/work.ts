import { api } from "./client";

export type Project = { id: string; title: string; area: string | null; links: number };
export type Label = { id: string; name: string; color: string | null; uses: number };

export type TaskStatus = "todo" | "queued" | "in_progress" | "waiting" | "done" | "archived" | "series";
export type ListedStatus = Exclude<TaskStatus, "series">;

export const TASK_STATUS_OPTIONS: { value: ListedStatus; label: string }[] = [
  { value: "todo", label: "Новая" },
  { value: "queued", label: "В очереди" },
  { value: "in_progress", label: "В работе" },
  { value: "waiting", label: "Ожидание" },
  { value: "done", label: "Готово" },
  { value: "archived", label: "Архив" },
];

export function taskDone(status: TaskStatus): boolean {
  return status === "done" || status === "archived";
}

export type Task = {
  id: string;
  title: string;
  description: string | null;
  siyuan_url: string | null;
  links: string[];
  project_id: string | null;
  project_title: string | null;
  label_ids: string[];
  due_at: string | null;
  deadline: string | null;
  duration_minutes: number | null;
  priority: 1 | 2 | 3 | 4 | null;
  status: TaskStatus;
  rrule: string | null;
  on_calendar: boolean;
  board_order?: number | null;
  notes?: { id: string; title: string }[];
  parent_id?: string | null;
  fragment?: { note_id: string; note_title: string; block_id: string; wikilink: string } | null;
  block_start?: string | null;
};

export type TaskBlock = {
  id: string;
  task_id: string;
  title: string;
  description: string | null;
  status: Task["status"];
  priority: 1 | 2 | 3 | 4 | null;
  duration_minutes: number | null;
  starts_at: string;
  ends_at: string;
  buffer_before_minutes: number | null;
  buffer_after_minutes: number | null;
  route_points: string[];
  transport: "car" | "public_transport" | null;
  travel_minutes: number | null;
  travel_stale: boolean;
  deadline: string | null;
  label_ids?: string[];
  notes?: { id: string; title: string }[];
};

export type Note = {
  id: string;
  title: string;
  parent_id?: string | null;
  icon?: string | null;
  body: string;
  siyuan_url: string | null;
  links: string[];
  project_id: string | null;
  project_title: string | null;
  label_ids: string[];
  related?: { id: string; title: string; type: "task" | "event"; starts_at: string | null }[];
};

export type TaskBody = {
  title: string;
  description: string | null;
  siyuan_url: string | null;
  links?: string[];
  project_id: string | null;
  project_name?: string | null;
  label_ids: string[];
  label_names?: string[];
  due_at?: string | null;
  deadline: string | null;
  duration_minutes: number | null;
  priority: 1 | 2 | 3 | 4 | null;
  status: Task["status"];
  rrule: string | null;
  parent_id?: string | null;
};

export type NoteBody = {
  title: string;
  body: string;
  parent_id?: string | null;
  icon?: string | null;
  siyuan_url: string | null;
  links?: string[];
  project_id: string | null;
  project_name?: string | null;
  label_ids: string[];
  label_names?: string[];
};

export function listProjects(): Promise<Project[]> {
  return api("/api/v1/projects");
}

export function createProject(title: string, area: string | null): Promise<Project> {
  return api("/api/v1/projects", { method: "POST", body: JSON.stringify({ title, area }) });
}

export function updateProject(id: string, title: string): Promise<Project> {
  return api(`/api/v1/projects/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
}

export function deleteProject(id: string): Promise<void> {
  return api(`/api/v1/projects/${id}`, { method: "DELETE" });
}

export function listLabels(): Promise<Label[]> {
  return api("/api/v1/labels");
}

export function listAddresses(): Promise<string[]> {
  return api("/api/v1/addresses");
}

export function createLabel(name: string): Promise<Label> {
  return api("/api/v1/labels", { method: "POST", body: JSON.stringify({ name }) });
}

export function updateLabel(id: string, name: string, color: string | null): Promise<Label> {
  return api(`/api/v1/labels/${id}`, { method: "PATCH", body: JSON.stringify({ name, color }) });
}

export function deleteLabel(id: string): Promise<void> {
  return api(`/api/v1/labels/${id}`, { method: "DELETE" });
}

export function listTasks(): Promise<Task[]> {
  return api("/api/v1/tasks");
}

export function createTask(body: TaskBody): Promise<Task> {
  return api("/api/v1/tasks", { method: "POST", body: JSON.stringify(body) });
}

export function orderTasks(ids: string[]): Promise<void> {
  return api("/api/v1/tasks/order", { method: "PUT", body: JSON.stringify({ ids }) });
}

export function updateTask(id: string, body: Partial<TaskBody>): Promise<Task> {
  return api(`/api/v1/tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function duplicateTask(id: string): Promise<Task> {
  return api(`/api/v1/tasks/${id}/duplicate`, { method: "POST" });
}

export function deleteTask(id: string): Promise<void> {
  return api(`/api/v1/tasks/${id}`, { method: "DELETE" });
}

export function listTaskBlocks(startsFrom: string, startsTo: string): Promise<TaskBlock[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/task-blocks?${query.toString()}`);
}

export function listBlocksOf(taskId: string): Promise<TaskBlock[]> {
  return api(`/api/v1/tasks/${taskId}/blocks`);
}

export function placeTaskBlock(taskId: string, startsAt: string): Promise<TaskBlock> {
  return api(`/api/v1/tasks/${taskId}/blocks`, { method: "POST", body: JSON.stringify({ starts_at: startsAt }) });
}

export function moveTaskBlock(blockId: string, startsAt: string, endsAt?: string): Promise<TaskBlock> {
  return api(`/api/v1/task-blocks/${blockId}`, {
    method: "PATCH",
    body: JSON.stringify({ starts_at: startsAt, ...(endsAt ? { ends_at: endsAt } : {}) }),
  });
}

export function setTaskBlockBuffer(
  blockId: string,
  startsAt: string,
  endsAt: string,
  before: number | null,
  after: number | null,
): Promise<TaskBlock> {
  return api(`/api/v1/task-blocks/${blockId}`, {
    method: "PATCH",
    body: JSON.stringify({
      starts_at: startsAt,
      ends_at: endsAt,
      buffer_before_minutes: before,
      buffer_after_minutes: after,
    }),
  });
}

export function setTaskBlockRoad(
  blockId: string,
  startsAt: string,
  endsAt: string,
  routePoints: string[],
  travel: number | null,
): Promise<TaskBlock> {
  return api(`/api/v1/task-blocks/${blockId}`, {
    method: "PATCH",
    body: JSON.stringify({
      starts_at: startsAt,
      ends_at: endsAt,
      route_points: routePoints,
      travel_minutes: travel,
    }),
  });
}

export function deleteTaskBlock(blockId: string): Promise<void> {
  return api(`/api/v1/task-blocks/${blockId}`, { method: "DELETE" });
}

export function clearTaskCalendar(taskId: string): Promise<void> {
  return api(`/api/v1/tasks/${taskId}/calendar`, { method: "DELETE" });
}

export function listNotes(): Promise<Note[]> {
  return api("/api/v1/notes");
}

export function createNote(body: NoteBody): Promise<Note> {
  return api("/api/v1/notes", { method: "POST", body: JSON.stringify(body) });
}

export function updateNote(id: string, body: Partial<NoteBody>): Promise<Note> {
  return api(`/api/v1/notes/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteNote(id: string): Promise<void> {
  return api(`/api/v1/notes/${id}`, { method: "DELETE" });
}

export type JoinLink = { url: string; kind: "zoom" | "salutejazz" };

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  siyuan_url: string | null;
  link: string | null;
  links: string[];
  source: "local" | "email" | "google" | "exchange";
  starts_at: string;
  ends_at: string;
  join_links: JoinLink[];
  project_id: string | null;
  project_title: string | null;
  rrule: string | null;
  first_on: string | null;
  buffer_before_minutes: number | null;
  buffer_after_minutes: number | null;
  route_points: string[];
  transport: "car" | "public_transport" | null;
  travel_minutes: number | null;
  travel_stale: boolean;
  location: string | null;
  attendees: string | null;
  organizer: string | null;
  response: "none" | "tentative" | null;
  label_ids: string[];
  notes?: { id: string; title: string }[];
};

export type EventBody = {
  title: string;
  description: string | null;
  siyuan_url?: string | null;
  link?: string | null;
  links?: string[];
  starts_at: string;
  ends_at: string;
  project_name?: string | null;
  rrule: string | null;
  label_names?: string[];
  buffer_before_minutes?: number | null;
  buffer_after_minutes?: number | null;
  route_points?: string[];
  transport?: "car" | "public_transport" | null;
  travel_minutes?: number | null;
};

export function listEvents(startsFrom: string, startsTo: string): Promise<CalendarEvent[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/events?${query.toString()}`);
}

export function createEvent(body: EventBody): Promise<CalendarEvent> {
  return api("/api/v1/events", { method: "POST", body: JSON.stringify(body) });
}

export function updateEvent(id: string, body: Partial<EventBody>): Promise<CalendarEvent> {
  return api(`/api/v1/events/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteEvent(id: string): Promise<void> {
  return api(`/api/v1/events/${id}`, { method: "DELETE" });
}

export type Occurrence = {
  task_id: string;
  title: string;
  description: string | null;
  status: Task["status"];
  priority: 1 | 2 | 3 | 4 | null;
  duration_minutes: number | null;
  original_starts_at: string;
  starts_at: string;
  ends_at: string;
  deadline: string | null;
  label_ids?: string[];
  notes?: { id: string; title: string }[];
};

export type NoteLinkChoice = {
  id: string;
  title: string;
  type: "note" | "task" | "event";
  starts_at: string | null;
};

export type NoteLinkResult = {
  note_id: string;
  note_title: string;
  object_id: string;
  object_title: string;
  object_type: "task" | "event";
  starts_at: string | null;
};

export function listNoteLinkChoices(side: "notes" | "objects"): Promise<NoteLinkChoice[]> {
  return api(`/api/v1/note-links/choices?side=${side}`);
}

export function linkNote(noteId: string, objectId: string): Promise<NoteLinkResult> {
  return api("/api/v1/note-links", {
    method: "POST",
    body: JSON.stringify({ note_id: noteId, object_id: objectId }),
  });
}

export function unlinkNote(noteId: string, objectId: string): Promise<void> {
  return api(`/api/v1/note-links/${noteId}/${objectId}`, { method: "DELETE" });
}

export function listOccurrences(startsFrom: string, startsTo: string): Promise<Occurrence[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/task-occurrences?${query.toString()}`);
}

export function listTaskOccurrences(taskId: string, startsFrom: string, startsTo: string): Promise<Occurrence[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/tasks/${taskId}/occurrences?${query.toString()}`);
}

export type EventOccurrence = {
  event_id: string;
  title: string;
  description: string | null;
  siyuan_url: string | null;
  link: string | null;
  links: string[];
  project_id: string | null;
  rrule: string;
  series_starts_at: string;
  series_ends_at: string;
  original_starts_at: string;
  starts_at: string;
  ends_at: string;
  buffer_before_minutes: number | null;
  buffer_after_minutes: number | null;
  series_buffer_before_minutes: number | null;
  series_buffer_after_minutes: number | null;
  route_points: string[];
  transport: "car" | "public_transport" | null;
  travel_minutes: number | null;
  travel_stale: boolean;
  label_ids: string[];
  source?: "local" | "email" | "google" | "exchange";
  organizer?: string | null;
  attendees?: string | null;
  location?: string | null;
  response?: "none" | "tentative" | null;
  notes?: { id: string; title: string }[];
};

export function listEventOccurrences(startsFrom: string, startsTo: string): Promise<EventOccurrence[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/event-occurrences?${query.toString()}`);
}

export function listOneEventOccurrences(eventId: string, startsFrom: string, startsTo: string): Promise<EventOccurrence[]> {
  const query = new URLSearchParams({ starts_from: startsFrom, starts_to: startsTo });
  return api(`/api/v1/events/${eventId}/occurrences?${query.toString()}`);
}

export function excludeEventOccurrence(eventId: string, originalStartsAt: string): Promise<void> {
  const query = new URLSearchParams({ original_starts_at: originalStartsAt });
  return api(`/api/v1/events/${eventId}/occurrences?${query.toString()}`, { method: "DELETE" });
}

export function setEventOccurrenceBuffer(
  eventId: string,
  originalStartsAt: string,
  before: number | null,
  after: number | null,
): Promise<void> {
  return api(`/api/v1/events/${eventId}/occurrences/buffer`, {
    method: "POST",
    body: JSON.stringify({
      original_starts_at: originalStartsAt,
      buffer_before_minutes: before,
      buffer_after_minutes: after,
    }),
  });
}

export function moveEventOccurrence(
  eventId: string,
  originalStartsAt: string,
  startsAt: string,
  endsAt?: string,
): Promise<EventOccurrence> {
  return api(`/api/v1/events/${eventId}/occurrences/move`, {
    method: "POST",
    body: JSON.stringify({
      original_starts_at: originalStartsAt,
      starts_at: startsAt,
      ...(endsAt ? { ends_at: endsAt } : {}),
    }),
  });
}

export function moveOccurrence(
  taskId: string,
  originalStartsAt: string,
  startsAt: string,
  endsAt?: string,
): Promise<Occurrence> {
  return api(`/api/v1/tasks/${taskId}/occurrences/move`, {
    method: "POST",
    body: JSON.stringify({
      original_starts_at: originalStartsAt,
      starts_at: startsAt,
      ...(endsAt ? { ends_at: endsAt } : {}),
    }),
  });
}
