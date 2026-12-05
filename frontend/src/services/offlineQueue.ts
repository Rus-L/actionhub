type Body = Record<string, unknown>;

type Queued = {
  op_id: string;
  kind: string;
  entity_id: string | null;
  body: Body;
  updated_at: string;
};

type Changes = {
  now: string;
  tasks: string[];
  notes: string[];
  events: string[];
  projects: string[];
  labels: string[];
  reminders: string[];
  ritual: string[];
  settings: boolean;
  removed: string[];
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("action-hub", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "op_id" });
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache", { keyPath: "path" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexedDB"));
  });
}

function request<T>(done: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    done.onsuccess = () => resolve(done.result);
    done.onerror = () => reject(done.error ?? new Error("indexedDB"));
  });
}

type Cached = { path: string; value: unknown };

export async function rememberGet(path: string, value: unknown): Promise<void> {
  const db = await openDb();
  const row: Cached = { path, value };
  await request(db.transaction("cache", "readwrite").objectStore("cache").put(row));
}

export async function cachedGet(path: string): Promise<unknown> {
  const db = await openDb();
  const row = await request<Cached | undefined>(db.transaction("cache", "readonly").objectStore("cache").get(path));
  return row?.value;
}

export function describe(method: string, path: string, body: Body | null): Queued | null {
  const url = new URL(path, "http://local");
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "api" || parts[1] !== "v1") return null;
  const tail = parts.slice(2);
  const id = () => crypto.randomUUID();
  const op = (kind: string, entity: string | null, payload: Body): Queued => ({
    op_id: id(),
    kind,
    entity_id: entity,
    body: payload,
    updated_at: new Date().toISOString(),
  });
  const payload = body ?? {};
  if (method === "POST" && tail.length === 1 && tail[0] === "tasks") {
    const entity = id();
    return op("task.create", entity, { ...payload, id: entity });
  }
  if (method === "PATCH" && tail[0] === "tasks" && tail.length === 2) return op("task.update", tail[1], payload);
  if (method === "PUT" && tail[0] === "tasks" && tail[1] === "order") return op("task.order", null, payload);
  if (method === "DELETE" && tail[0] === "tasks" && tail.length === 2) return op("task.delete", tail[1], {});
  if (method === "POST" && tail[0] === "tasks" && tail[2] === "duplicate") return op("task.duplicate", tail[1], {});
  if (method === "POST" && tail[0] === "tasks" && tail[2] === "blocks") return op("block.place", tail[1], payload);
  if (method === "DELETE" && tail[0] === "tasks" && tail[2] === "calendar") return op("calendar.clear", tail[1], {});
  if (method === "POST" && tail[0] === "tasks" && tail[2] === "occurrences") {
    return op("occurrence.move", tail[1], payload);
  }
  if (method === "POST" && tail[0] === "notes") {
    const entity = id();
    return op("note.create", entity, { ...payload, id: entity });
  }
  if (method === "PATCH" && tail[0] === "notes") return op("note.update", tail[1], payload);
  if (method === "DELETE" && tail[0] === "notes") return op("note.delete", tail[1], {});
  if (method === "POST" && tail.length === 1 && tail[0] === "note-links") return op("note.link", null, payload);
  if (method === "DELETE" && tail[0] === "note-links" && tail.length === 3) {
    return op("note.unlink", null, { note_id: tail[1], object_id: tail[2] });
  }
  if (method === "POST" && tail[0] === "events" && tail.length === 1) {
    const entity = id();
    return op("event.create", entity, { ...payload, id: entity });
  }
  if (method === "PATCH" && tail[0] === "events" && tail.length === 2) return op("event.update", tail[1], payload);
  if (method === "DELETE" && tail[0] === "events" && tail.length === 2) return op("event.delete", tail[1], {});
  if (method === "DELETE" && tail[0] === "events" && tail[2] === "occurrences" && tail.length === 3) {
    return op("event.occurrence.exclude", tail[1], { original_starts_at: url.searchParams.get("original_starts_at") });
  }
  if (method === "POST" && tail[0] === "events" && tail[3] === "move") return op("event.occurrence.move", tail[1], payload);
  if (method === "POST" && tail[0] === "events" && tail[3] === "buffer") {
    return op("event.occurrence.buffer", tail[1], payload);
  }
  if (method === "POST" && tail[0] === "projects") {
    const entity = id();
    return op("project.create", entity, { ...payload, id: entity });
  }
  if (method === "PATCH" && tail[0] === "projects" && tail.length === 2) return op("project.update", tail[1], payload);
  if (method === "DELETE" && tail[0] === "projects") return op("project.delete", tail[1], {});
  if (method === "POST" && tail[0] === "labels") {
    const entity = id();
    return op("label.create", entity, { ...payload, id: entity });
  }
  if (method === "PATCH" && tail[0] === "labels" && tail.length === 2) return op("label.update", tail[1], payload);
  if (method === "DELETE" && tail[0] === "labels") return op("label.delete", tail[1], {});
  if (method === "PATCH" && tail[0] === "me") return op("settings.update", null, payload);
  if (method === "PUT" && tail[0] === "reminders") return op("reminder.save", null, payload);
  if (method === "PUT" && tail[0] === "ritual" && tail[1] === "picks") return op("ritual.choose", null, payload);
  if (method === "DELETE" && tail[0] === "ritual" && tail[1] === "picks") {
    return op("ritual.clear", null, { position: Number(tail[2]) });
  }
  if (method === "POST" && tail[0] === "ritual" && tail[1] === "close") return op("ritual.close", null, {});
  if (method === "PATCH" && tail[0] === "task-blocks") return op("block.move", tail[1], payload);
  if (method === "DELETE" && tail[0] === "task-blocks") return op("block.delete", tail[1], {});
  return null;
}

function asRows(value: unknown): Body[] {
  return Array.isArray(value) ? (value as Body[]) : [];
}

function localTask(body: Body, id: string): Body {
  return {
    id,
    title: body.title ?? "",
    description: (body.description as string | null) ?? null,
    siyuan_url: (body.siyuan_url as string | null) ?? null,
    links: body.links ?? [],
    project_id: (body.project_id as string | null) ?? null,
    project_title: (body.project_name as string | null) ?? null,
    label_ids: body.label_ids ?? [],
    due_at: (body.due_at as string | null) ?? null,
    deadline: (body.deadline as string | null) ?? null,
    duration_minutes: (body.duration_minutes as number | null) ?? null,
    priority: body.priority ?? 3,
    status: body.status ?? "todo",
    rrule: (body.rrule as string | null) ?? null,
    on_calendar: false,
    board_order: null,
    notes: [],
    parent_id: (body.parent_id as string | null) ?? null,
    block_start: null,
    fragment: null,
  };
}

function localEvent(body: Body, id: string): Body {
  return {
    ...localTask(body, id),
    source: "local",
    link: (body.link as string | null) ?? null,
    starts_at: body.starts_at,
    ends_at: body.ends_at,
    join_links: [],
    first_on: null,
    buffer_before_minutes: (body.buffer_before_minutes as number | null) ?? null,
    buffer_after_minutes: (body.buffer_after_minutes as number | null) ?? null,
    route_points: body.route_points ?? [],
    transport: (body.transport as string | null) ?? null,
    travel_minutes: (body.travel_minutes as number | null) ?? null,
    travel_stale: false,
    location: null,
    attendees: null,
    organizer: null,
    response: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

async function rewrite(prefix: string, change: (rows: Body[]) => Body[]): Promise<void> {
  const db = await openDb();
  const saved = await request<Cached[]>(db.transaction("cache", "readonly").objectStore("cache").getAll());
  const next = saved.flatMap((row) => {
    const url = new URL(row.path, "http://local");
    if (url.pathname !== prefix) return [];
    return [{ path: row.path, value: change(asRows(row.value)) }];
  });
  if (next.length === 0) return;
  const store = db.transaction("cache", "readwrite").objectStore("cache");
  await Promise.all(next.map((row) => request(store.put(row))));
}

function withChip(list: unknown, chip: Body): Body[] {
  const rows = Array.isArray(list) ? (list as Body[]) : [];
  if (rows.some((row) => row.id === chip.id)) return rows;
  return [...rows, chip];
}

async function cachedRows(pathname: string): Promise<Body[]> {
  const db = await openDb();
  const saved = await request<Cached[]>(db.transaction("cache", "readonly").objectStore("cache").getAll());
  for (const row of saved) {
    if (new URL(row.path, "http://local").pathname === pathname) return asRows(row.value);
  }
  return [];
}

async function attachLink(op: Queued, added: boolean): Promise<Body> {
  const noteId = String(op.body.note_id ?? "");
  const objectId = String(op.body.object_id ?? "");
  const notes = await cachedRows("/api/v1/notes");
  const tasks = await cachedRows("/api/v1/tasks");
  const events = await cachedRows("/api/v1/events");
  const note = notes.find((row) => row.id === noteId);
  const task = tasks.find((row) => row.id === objectId);
  const event = events.find((row) => row.id === objectId);
  const object = task ?? event;
  const noteTitle = typeof note?.title === "string" ? note.title : "";
  const objectTitle = typeof object?.title === "string" ? object.title : "";
  const objectType = task ? "task" : "event";
  const startsAt = typeof event?.starts_at === "string" ? event.starts_at : null;
  const noteChip: Body = { id: noteId, title: noteTitle };
  const objectChip: Body = {
    id: objectId,
    title: objectTitle,
    type: objectType,
    starts_at: objectType === "event" ? startsAt : null,
  };
  const tune = (rows: Body[], id: string, key: string, chip: Body) =>
    rows.map((row) => {
      if (row.id !== id && row.task_id !== id && row.event_id !== id) return row;
      const current = added ? withChip(row[key], chip) : (Array.isArray(row[key]) ? (row[key] as Body[]) : []).filter((item) => item.id !== chip.id);
      return { ...row, [key]: current };
    });
  await rewrite("/api/v1/tasks", (rows) => tune(rows, objectId, "notes", noteChip));
  await rewrite("/api/v1/notes", (rows) => tune(rows, noteId, "related", objectChip));
  await rewrite("/api/v1/events", (rows) => tune(rows, objectId, "notes", noteChip));
  await rewrite("/api/v1/task-blocks", (rows) => tune(rows, objectId, "notes", noteChip));
  await rewrite("/api/v1/task-occurrences", (rows) => tune(rows, objectId, "notes", noteChip));
  await rewrite("/api/v1/event-occurrences", (rows) => tune(rows, objectId, "notes", noteChip));
  return {
    note_id: noteId,
    note_title: noteTitle,
    object_id: objectId,
    object_title: objectTitle,
    object_type: objectType,
    starts_at: startsAt,
  };
}

export async function showLocal(op: Queued): Promise<unknown> {
  if (op.kind === "task.create" && op.entity_id) {
    const row = localTask(op.body, op.entity_id);
    await rewrite("/api/v1/tasks", (rows) => [...rows, row]);
    return row;
  }
  if (op.kind === "task.update" && op.entity_id) {
    let shown: Body = { id: op.entity_id, ...op.body };
    await rewrite("/api/v1/tasks", (rows) =>
      rows.map((row) => {
        if (row.id !== op.entity_id) return row;
        shown = { ...row, ...op.body, title: op.body.title ?? row.title };
        return shown;
      }),
    );
    return shown;
  }
  if (op.kind === "task.order" && Array.isArray(op.body.ids)) {
    const ids = op.body.ids.filter((id): id is string => typeof id === "string");
    const rank = new Map(ids.map((id, index) => [id, index]));
    await rewrite("/api/v1/tasks", (rows) =>
      rows.map((row) => (typeof row.id === "string" && rank.has(row.id) ? { ...row, board_order: rank.get(row.id) } : row)),
    );
    return undefined;
  }
  if (op.kind === "task.delete" && op.entity_id) {
    await rewrite("/api/v1/tasks", (rows) => rows.filter((row) => row.id !== op.entity_id));
    return undefined;
  }
  if (op.kind === "note.create" && op.entity_id) {
    const row = {
      id: op.entity_id,
      title: op.body.title ?? "",
      parent_id: op.body.parent_id ?? null,
      icon: op.body.icon ?? null,
      body: op.body.body ?? "",
      siyuan_url: op.body.siyuan_url ?? null,
      links: op.body.links ?? [],
      project_id: op.body.project_id ?? null,
      project_title: op.body.project_name ?? null,
      label_ids: op.body.label_ids ?? [],
      related: [],
    };
    await rewrite("/api/v1/notes", (rows) => [...rows, row]);
    return row;
  }
  if (op.kind === "note.update" && op.entity_id) {
    let shown: Body = { id: op.entity_id, ...op.body };
    await rewrite("/api/v1/notes", (rows) =>
      rows.map((row) => {
        if (row.id !== op.entity_id) return row;
        shown = { ...row, ...op.body };
        return shown;
      }),
    );
    return shown;
  }
  if (op.kind === "note.delete" && op.entity_id) {
    await rewrite("/api/v1/notes", (rows) => rows.filter((row) => row.id !== op.entity_id));
    return undefined;
  }
  if (op.kind === "event.create" && op.entity_id) {
    const row = localEvent(op.body, op.entity_id);
    await rewrite("/api/v1/events", (rows) => [...rows, row]);
    return row;
  }
  if (op.kind === "event.update" && op.entity_id) {
    let shown: Body = { id: op.entity_id, ...op.body };
    await rewrite("/api/v1/events", (rows) =>
      rows.map((row) => {
        if (row.id !== op.entity_id) return row;
        shown = { ...row, ...op.body };
        return shown;
      }),
    );
    return shown;
  }
  if (op.kind === "event.delete" && op.entity_id) {
    await rewrite("/api/v1/events", (rows) => rows.filter((row) => row.id !== op.entity_id));
    return undefined;
  }
  if (op.kind === "project.create" && op.entity_id) {
    const row = { id: op.entity_id, title: op.body.title ?? "", area: op.body.area ?? null, links: 0 };
    await rewrite("/api/v1/projects", (rows) => [...rows, row]);
    return row;
  }
  if (op.kind === "label.create" && op.entity_id) {
    const row = { id: op.entity_id, name: op.body.name ?? "", color: null, uses: 0 };
    await rewrite("/api/v1/labels", (rows) => [...rows, row]);
    return row;
  }
  if (op.kind === "project.update" && op.entity_id) {
    await rewrite("/api/v1/projects", (rows) =>
      rows.map((row) => (row.id === op.entity_id && typeof op.body.title === "string" ? { ...row, title: op.body.title } : row)),
    );
    return undefined;
  }
  if (op.kind === "project.delete" && op.entity_id) {
    await rewrite("/api/v1/projects", (rows) => rows.filter((row) => row.id !== op.entity_id));
    return undefined;
  }
  if (op.kind === "label.update" && op.entity_id) {
    await rewrite("/api/v1/labels", (rows) =>
      rows.map((row) =>
        row.id === op.entity_id
          ? {
              ...row,
              name: typeof op.body.name === "string" ? op.body.name : row.name,
              color: "color" in op.body ? (typeof op.body.color === "string" ? op.body.color : null) : row.color,
            }
          : row,
      ),
    );
    return undefined;
  }
  if (op.kind === "label.delete" && op.entity_id) {
    await rewrite("/api/v1/labels", (rows) => rows.filter((row) => row.id !== op.entity_id));
    return undefined;
  }
  if (op.kind === "note.link" || op.kind === "note.unlink") return attachLink(op, op.kind === "note.link");
  if (op.kind === "settings.update") {
    const current = await cachedGet("/api/v1/me");
    const next = { ...(typeof current === "object" && current ? current : {}), ...op.body };
    await rememberGet("/api/v1/me", next);
    return next;
  }
  return undefined;
}

export async function enqueue(op: Queued): Promise<void> {
  const db = await openDb();
  await request(db.transaction("queue", "readwrite").objectStore("queue").put(op));
}

async function queued(): Promise<Queued[]> {
  const db = await openDb();
  return request(db.transaction("queue", "readonly").objectStore("queue").getAll());
}

async function drop(ids: string[]): Promise<void> {
  const db = await openDb();
  const store = db.transaction("queue", "readwrite").objectStore("queue");
  await Promise.all(ids.map((id) => request(store.delete(id))));
}

async function meta(key: string): Promise<string | undefined> {
  const db = await openDb();
  const value = await request(db.transaction("meta", "readonly").objectStore("meta").get(key));
  return typeof value === "string" ? value : undefined;
}

async function setMeta(key: string, value: string): Promise<void> {
  const db = await openDb();
  await request(db.transaction("meta", "readwrite").objectStore("meta").put(value, key));
}

export async function flushOffline(send: <T>(path: string, init?: RequestInit) => Promise<T>): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const pending = await queued();
  if (pending.length > 0) {
    const result = await send<{ applied: string[] }>("/api/v1/sync/push", {
      method: "POST",
      body: JSON.stringify({ operations: pending }),
    });
    await drop(result.applied);
  }
  const since = (await meta("since")) ?? "2000-01-01T00:00:00.000Z";
  const changes = await send<Changes>(`/api/v1/sync/changes?since=${encodeURIComponent(since)}`);
  await setMeta("since", changes.now);
  return (
    changes.settings ||
    changes.removed.length > 0 ||
    [changes.tasks, changes.notes, changes.events, changes.projects, changes.labels, changes.reminders, changes.ritual].some(
      (rows) => rows.length > 0,
    )
  );
}
