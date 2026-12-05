import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ScrollView, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import {
  createNote,
  createTask,
  deleteNote,
  listLabels,
  listNotes,
  listProjects,
  listTasks,
  taskDone,
  updateNote,
  type Task,
  type Label,
  type Note,
  type NoteBody,
  type Project,
} from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { confirmDelete } from "../work/confirmDelete";
import { fontScale } from "../../theme/tokens";
import { notifyWork, subscribeWork } from "../calendar/refresh";
import { FieldRow, fieldStyle, NativeArea, TitleField } from "../work/controls";
import { ProjectField } from "../work/ProjectField";
import { LabelChips } from "../work/LabelChips";
import { LabelMenu } from "../work/LabelMenu";
import { chipsFromNames } from "../work/labelColor";
import { labelText, labelTokens, withoutLabel } from "../work/labels";
import { subscribeLabelDrop } from "../work/detachLabel";
import { NoteLinksField } from "../work/NoteLinksField";
import { requestOpen, subscribeNoteLinks } from "../work/noteLinks";
import { gridClickSuppressed, useNoteDrag } from "../calendar/drag";
import { rememberCard, rememberView, viewMemory } from "../../store/viewState";
import { NoteGlyph, NoteIconField } from "./NoteIconField";
import { DocumentLinks } from "./DocumentLinks";
import { DEFAULT_NOTE_ICON } from "./noteIcons";
import { noteAncestors, noteTree, type TreeNode } from "./noteTree";
import { NOTE_SAVE_PAUSE_MS, noteSaveChanges, noteSnapshot, type NoteSnapshot } from "./noteSave";
import { applyWiki, blockId, bodyLinks, linkSpan, reconcile, reveal, wikiAt } from "./noteFragments";
import { lineBody } from "../../shared/checks";

type NoteDraft = NoteBody & { label_text: string; project_text: string; link_entry: string };

const UNTITLED = "Без названия";

export function NotesPanel({
  colors,
  fontSize,
  composeToken,
  siyuanDomain,
  focus = null,
  activeId = null,
  quiet = 0,
  surface = null,
  onOpenTab,
  onFaces,
  onRetitle,
  onCloseTab,
  onOpenTask,
}: {
  colors: Palette;
  fontSize: "small" | "medium" | "large";
  composeToken: number;
  siyuanDomain: string | null;
  focus?: { id: string; nonce: number; block?: string } | null;
  activeId?: string | null;
  onOpenTask?: (id: string, anchor: HTMLElement) => void;
  quiet?: number;
  surface?: HTMLElement | null;
  onOpenTab?: (id: string, title: string, icon?: string | null) => void;
  onFaces?: (faces: { id: string; icon: string | null }[]) => void;
  onRetitle?: (id: string | null, title: string) => void;
  onCloseTab?: (id: string) => void;
}) {
  const type = fontScale(fontSize);
  const [notes, setNotes] = useState<Note[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [folded, setFolded] = useState<string[]>(() => viewMemory().foldedNotes);
  const [side, setSide] = useState(() => viewMemory().noteSide);
  const seenToken = useRef(composeToken);
  const seenFocus = useRef(0);
  const seenQuiet = useRef(quiet);
  const pendingScroll = useRef<string | null>(null);
  const draftRef = useRef<NoteDraft | null>(draft);
  const editingRef = useRef<string | null>(editing);
  const savedRef = useRef<NoteSnapshot | null>(null);
  const discarding = useRef(false);
  const saveTimer = useRef(0);
  const queue = useRef(Promise.resolve());
  const labelsRef = useRef(labels);
  const persistRef = useRef<() => Promise<boolean>>(async () => true);
  const runRef = useRef<<T>(job: () => Promise<T>) => Promise<T>>(async (job) => job());
  const startRef = useRef<(parentId: string | null) => Promise<void>>(async () => undefined);
  const facesRef = useRef(onFaces);
  facesRef.current = onFaces;
  draftRef.current = draft;
  editingRef.current = editing;
  labelsRef.current = labels;

  function run<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.current.then(job, job);
    queue.current = next.then(() => undefined, () => undefined);
    return next;
  }
  runRef.current = run;

  function noteDraft(note: Note): NoteDraft {
    return {
      title: note.title,
      body: note.body,
      icon: note.icon ?? null,
      siyuan_url: note.siyuan_url,
      links: note.links ?? [],
      link_entry: "",
      project_id: note.project_id,
      project_text: note.project_title ?? "",
      label_ids: note.label_ids,
      label_text: labelText(note.label_ids, labelsRef.current),
    };
  }

  function adopt(note: Note) {
    const next = noteDraft(note);
    editingRef.current = note.id;
    draftRef.current = next;
    savedRef.current = noteSnapshot(next);
    setEditing(note.id);
    setFormError("");
    setDraft(next);
  }

  async function load() {
    setError("");
    const [nextNotes, nextProjects, nextLabels] = await Promise.all([
      listNotes(),
      listProjects(),
      listLabels(),
    ]);
    labelsRef.current = nextLabels;
    setNotes(nextNotes);
    facesRef.current?.(nextNotes.map((note) => ({ id: note.id, icon: note.icon ?? null })));
    setProjects(nextProjects);
    setLabels(nextLabels);
    return nextNotes;
  }

  async function persist(): Promise<boolean> {
    if (discarding.current) return true;
    const current = draftRef.current;
    const id = editingRef.current;
    const saved = savedRef.current;
    if (!current || !id || !saved) return true;
    const next = noteSnapshot(current);
    const changes = noteSaveChanges(saved, next);
    if (!changes) return true;
    const body: Partial<NoteBody> = {};
    if (changes.title) body.title = changes.title;
    if (changes.body !== undefined) body.body = changes.body;
    if (changes.links) body.links = changes.links;
    if (changes.labels !== undefined) body.label_names = labelTokens(changes.labels);
    if (changes.project !== undefined) body.project_name = changes.project;
    if (changes.icon !== undefined) body.icon = changes.icon;
    try {
      await updateNote(id, body);
      if (savedRef.current === saved && editingRef.current === id) {
        savedRef.current = { ...saved, ...changes, title: changes.title ?? saved.title };
      }
      if (draftRef.current === current && next.links.join("\n") !== (current.links ?? []).join("\n")) {
        const cleaned = { ...current, links: next.links, link_entry: "" };
        draftRef.current = cleaned;
        setDraft(cleaned);
      }
      setFormError("");
      await load();
      notifyWork();
      if (changes.title) onRetitle?.(id, changes.title);
      return true;
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить заметку");
      return false;
    }
  }
  persistRef.current = persist;

  function schedule() {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void runRef.current(() => persistRef.current());
    }, NOTE_SAVE_PAUSE_MS);
  }

  function edit(patch: Partial<NoteDraft>) {
    const current = draftRef.current;
    if (!current) return;
    const next = { ...current, ...patch };
    draftRef.current = next;
    setDraft(next);
    if ("title" in patch) {
      const typed = next.title.trim();
      onRetitle?.(editingRef.current, typed || savedRef.current?.title || UNTITLED);
    }
    if ("icon" in patch && editingRef.current) {
      facesRef.current?.([{ id: editingRef.current, icon: next.icon?.trim() || null }]);
    }
    schedule();
  }

  async function startNote(parentId: string | null) {
    const created = await createNote({
      title: UNTITLED,
      body: "",
      icon: null,
      siyuan_url: null,
      links: [],
      project_id: null,
      label_ids: [],
      parent_id: parentId,
    });
    if (parentId) {
      setFolded((current) => {
        if (!current.includes(parentId)) return current;
        const next = current.filter((item) => item !== parentId);
        rememberView({ foldedNotes: next });
        return next;
      });
    }
    await load();
    onOpenTab?.(created.id, created.title, created.icon ?? null);
    adopt(created);
    notifyWork();
  }
  startRef.current = startNote;

  function close() {
    discarding.current = true;
    window.clearTimeout(saveTimer.current);
    draftRef.current = null;
    editingRef.current = null;
    savedRef.current = null;
    setDraft(null);
    setEditing(null);
    setFormError("");
  }

  function finish(): Promise<boolean> {
    return run(async () => {
      discarding.current = false;
      window.clearTimeout(saveTimer.current);
      if (!(await persist())) return false;
      close();
      return true;
    });
  }

  useEffect(() => subscribeLabelDrop((objectId, name) => {
    if (editingRef.current !== objectId) return;
    const current = draftRef.current;
    if (!current) return;
    const next = { ...current, label_text: withoutLabel(current.label_text, name) };
    draftRef.current = next;
    setDraft(next);
    schedule();
  }), []);

  useEffect(() => {
    load()
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Не удалось открыть заметки"))
      .finally(() => setLoading(false));
    const reload = () => {
      void load().catch((caught) => setError(caught instanceof ApiError ? caught.message : "Не удалось открыть заметки"));
    };
    const stopLinks = subscribeNoteLinks(reload);
    const stopWork = subscribeWork(reload);
    return () => {
      stopLinks();
      stopWork();
    };
  }, []);

  useEffect(() => () => {
    window.clearTimeout(saveTimer.current);
    void persistRef.current();
  }, []);

  useEffect(() => {
    const flushNow = () => {
      window.clearTimeout(saveTimer.current);
      void runRef.current(() => persistRef.current());
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    window.addEventListener("pagehide", flushNow);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  const surfaceSeen = useRef(surface);
  useEffect(() => {
    if (surfaceSeen.current && !surface) {
      window.clearTimeout(saveTimer.current);
      void runRef.current(() => persistRef.current());
    }
    surfaceSeen.current = surface;
  }, [surface]);

  useEffect(() => {
    if (composeToken === seenToken.current) return;
    seenToken.current = composeToken;
    void run(async () => {
      discarding.current = false;
      window.clearTimeout(saveTimer.current);
      if (!(await persistRef.current())) return;
      try {
        await startRef.current(null);
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : "Не удалось создать заметку");
      }
    });
  }, [composeToken]);

  useEffect(() => {
    if (!editing || editing !== activeId) return;
    rememberCard("notes", { kind: "note", id: editing });
  }, [editing, activeId]);

  function revealPath(id: string) {
    const chain = noteAncestors(notes, id);
    if (chain.length === 0) return;
    setFolded((current) => {
      if (!chain.some((item) => current.includes(item))) return current;
      const hidden = new Set(chain);
      const next = current.filter((item) => !hidden.has(item));
      rememberView({ foldedNotes: next });
      return next;
    });
  }

  useEffect(() => {
    if (!focus || focus.nonce === seenFocus.current) return;
    if (!activeId || focus.id !== activeId) return;
    const note = notes.find((item) => item.id === focus.id);
    if (!note) return;
    seenFocus.current = focus.nonce;
    pendingScroll.current = note.id;
    revealPath(note.id);
    adoptNote(note);
    if (!focus.block) return;
    const block = focus.block;
    window.setTimeout(() => {
      document.querySelector(`[data-block="${CSS.escape(block)}"]`)?.scrollIntoView({ block: "center" });
    }, 0);
  }, [focus, notes, activeId]);

  useEffect(() => {
    if (quiet === seenQuiet.current) return;
    seenQuiet.current = quiet;
    void run(async () => {
      window.clearTimeout(saveTimer.current);
      await persistRef.current();
      draftRef.current = null;
      editingRef.current = null;
      savedRef.current = null;
      setDraft(null);
      setEditing(null);
      setFormError("");
    });
  }, [quiet]);

  useEffect(() => {
    const id = pendingScroll.current;
    if (!id) return;
    const row = document.querySelector(`[data-record-id="${CSS.escape(id)}"]`);
    if (!(row instanceof HTMLElement)) return;
    pendingScroll.current = null;
    row.scrollIntoView({ block: "nearest" });
  }, [folded, notes, focus]);

  function adoptNote(note: Note) {
    if (editingRef.current === note.id) return;
    void run(async () => {
      discarding.current = false;
      window.clearTimeout(saveTimer.current);
      if (!(await persist())) return;
      adopt(note);
    });
  }

  function openNote(note: Note) {
    onOpenTab?.(note.id, note.title, note.icon ?? null);
    adoptNote(note);
  }

  const input = { ...fieldStyle(colors, type.body), height: type.body + 16, padding: "0 4px" };
  const tree = noteTree(notes);
  function toggleFold(id: string) {
    setFolded((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      rememberView({ foldedNotes: next });
      return next;
    });
  }
  function addChild(parentId: string) {
    void run(async () => {
      discarding.current = false;
      window.clearTimeout(saveTimer.current);
      if (!(await persist())) return;
      try {
        await startNote(parentId);
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : "Не удалось создать заметку");
      }
    });
  }
  function toggleSide() {
    setSide((current) => {
      const next = !current;
      rememberView({ noteSide: next });
      return next;
    });
  }
  async function remove() {
    const id = editingRef.current;
    if (!id) return;
    if (!(await confirmDelete("Удалить заметку?"))) return;
    window.clearTimeout(saveTimer.current);
    discarding.current = true;
    try {
      await deleteNote(id);
      onCloseTab?.(id);
      close();
      notifyWork();
      await load();
    } catch (caught) {
      discarding.current = false;
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось удалить заметку");
    }
  }
  const linked = editing ? notes.find((item) => item.id === editing)?.related ?? [] : [];

  const page = draft ? (
    <div className="note-surface" style={{ background: colors.surface, color: colors.text }}>
      <div className="note-top">
        {surface ? null : (
          <button type="button" className="note-back" style={{ color: colors.text }} onClick={() => void finish()}>К списку</button>
        )}
        <NoteIconField
          value={draft.icon ?? null}
          colors={colors}
          fontSize={type.body}
          onChange={(icon) => edit({ icon })}
        />
        <div className="title-with-labels">
          <TitleField
            key={editing ?? "note"}
            label="Название"
            value={draft.title}
            selectAll={editing !== null}
            hug={labelTokens(draft.label_text).length > 0}
            onChange={(title) => edit({ title })}
            style={input}
          />
          <LabelChips
            labels={chipsFromNames(labelTokens(draft.label_text), labels)}
            fontSize={type.body}
            inline
            onRemove={(item) => edit({
              label_text: labelTokens(draft.label_text).filter((name) => name.toLocaleLowerCase("ru") !== item.name.toLocaleLowerCase("ru")).join(" "),
            })}
          />
        </div>
        <LabelMenu
          inline
          value={draft.label_text}
          labels={labels}
          colors={colors}
          fontSize={type.body}
          onChange={(label_text) => edit({ label_text })}
          onDetach={(label_text) => edit({ label_text })}
        />
        <button
          type="button"
          className="note-side-toggle"
          aria-label={side ? "Скрыть панель" : "Показать панель"}
          aria-pressed={side}
          style={{ color: colors.text }}
          onClick={toggleSide}
        >
          <span className="material-symbols-outlined" aria-hidden>{side ? "right_panel_close" : "right_panel_open"}</span>
        </button>
      </div>
      {formError ? <Text style={{ color: colors.danger, padding: "0 16px 8px", fontFamily: "Roboto, sans-serif" }}>{formError}</Text> : null}
      <div className={side ? "note-body" : "note-body is-alone"}>
        <NoteText
          stored={draft.body}
          project={draft.project_text}
          labels={draft.label_text}
          colors={colors}
          input={input}
          onChange={(body) => edit({ body })}
          onOpenTask={onOpenTask}
        />
        {side ? (
          <aside className="note-side" style={{ borderLeft: `1px solid ${colors.outline}` }}>
            <FieldRow icon="link" color={colors.text} top={bodyLinks(draft.body).length > 0}>
              <DocumentLinks
                stored={draft.body}
                domain={siyuanDomain}
                colors={colors}
                fontSize={type.body}
                onChange={(body) => edit({ body })}
                onOpenTask={onOpenTask}
              />
            </FieldRow>
            {linked.length > 0 ? (
              <NoteLinksField
                ownerId={editing}
                ownerKind="note"
                items={linked}
                colors={colors}
                fontSize={type.body}
                onError={setFormError}
                onOpen={(item, anchor) => {
                  void finish().then((ok) => {
                    if (!ok) return;
                    if (item.type === "event") requestOpen({ kind: "event", id: item.id, at: item.starts_at });
                    else requestOpen({ kind: "task", id: item.id, anchor });
                  });
                }}
              />
            ) : null}
            <FieldRow icon="folder" color={colors.text}>
              <ProjectField
                value={draft.project_text}
                projects={projects}
                colors={colors}
                style={input}
                onChange={(project_text) => edit({ project_text })}
              />
            </FieldRow>
            {editing ? (
              <div className="note-side-delete">
                <button type="button" className="note-delete" aria-label="Удалить" style={{ color: colors.danger }} onClick={() => void remove()}>
                  <span className="material-symbols-outlined" aria-hidden>delete</span>
                  <span>Удалить</span>
                </button>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  ) : (
    <div className="note-surface-empty" style={{ color: colors.text }}>Выберите заметку</div>
  );
  const hosted = surface ? createPortal(page, surface) : null;

  return (
    <View style={{ flex: 1, minHeight: 0, height: "100%" }}>
      {hosted}
      <ScrollView style={{ flex: 1 }}>
        <View style={{ padding: 12 }}>
          {loading ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Загрузка</Text> : null}
          {error ? <Text style={{ color: colors.danger, marginBottom: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
          {!loading && notes.length === 0 ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Заметок нет</Text> : null}
          <div className="note-tree" data-note-parent="" style={{ minHeight: 80, paddingBottom: 24 }}>
            <NoteBranch
              nodes={tree}
              depth={0}
              folded={folded}
              colors={colors}
              fontSize={type.body}
              selectedId={activeId}
              iconFor={(note) => ((editing === note.id ? draft?.icon : note.icon) || "").trim() || DEFAULT_NOTE_ICON}
              onOpen={openNote}
              onToggle={toggleFold}
              onNest={addChild}
            />
          </div>
        </View>
      </ScrollView>
    </View>
  );
}

function NoteBranch({
  nodes,
  depth,
  folded,
  colors,
  fontSize,
  selectedId,
  onOpen,
  onToggle,
  onNest,
  iconFor,
}: {
  nodes: TreeNode<Note>[];
  depth: number;
  folded: string[];
  colors: Palette;
  fontSize: number;
  selectedId: string | null;
  iconFor: (note: Note) => string;
  onOpen: (note: Note) => void;
  onToggle: (id: string) => void;
  onNest: (id: string) => void;
}) {
  return (
    <>
      {nodes.map((node) => {
        const open = !folded.includes(node.note.id);
        return (
          <div key={node.note.id}>
            <NoteRow
              note={node.note}
              depth={depth}
              colors={colors}
              fontSize={fontSize}
              selected={selectedId === node.note.id}
              icon={iconFor(node.note)}
              branched={node.children.length > 0}
              open={open}
              onOpen={onOpen}
              onToggle={onToggle}
              onNest={onNest}
            />
            {node.children.length > 0 && open ? (
              <NoteBranch
                nodes={node.children}
                depth={depth + 1}
                folded={folded}
                colors={colors}
                fontSize={fontSize}
                selectedId={selectedId}
                iconFor={iconFor}
                onOpen={onOpen}
                onToggle={onToggle}
                onNest={onNest}
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function NoteRow({
  note,
  depth,
  colors,
  fontSize,
  selected,
  icon,
  branched,
  open,
  onOpen,
  onToggle,
  onNest,
}: {
  note: Note;
  depth: number;
  colors: Palette;
  fontSize: number;
  selected: boolean;
  icon: string;
  branched: boolean;
  open: boolean;
  onOpen: (note: Note) => void;
  onToggle: (id: string) => void;
  onNest: (id: string) => void;
}) {
  const { setNodeRef, listeners } = useNoteDrag(note.id, note.title);
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-record-id={note.id}
      data-note-parent={note.id}
      className={selected ? "note-tree-row is-current" : "note-tree-row"}
      role="button"
      tabIndex={0}
      aria-label={note.title}
      aria-current={selected ? "true" : undefined}
      style={{ paddingLeft: 4 + depth * 16, color: colors.text, background: selected ? colors.today : undefined, borderRadius: selected ? 4 : undefined }}
      onClick={() => {
        if (gridClickSuppressed()) return;
        onOpen(note);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen(note);
      }}
    >
      {branched ? (
        <button
          type="button"
          className="note-twist"
          aria-label={open ? "Свернуть" : "Развернуть"}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(note.id);
          }}
        >
          <span className="material-symbols-outlined" aria-hidden>{open ? "expand_more" : "chevron_right"}</span>
        </button>
      ) : null}
      <span className="note-tree-icon" aria-hidden><NoteGlyph icon={icon} /></span>
      <span className="note-tree-title" style={{ fontSize }}>{note.title}</span>
      <button
        type="button"
        className="note-nest"
        aria-label="Вложенная заметка"
        style={{ color: colors.text }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onNest(note.id);
        }}
      >
        +
      </button>
    </div>
  );
}

function blankTask(title: string, project: string, labels: string) {
  const name = project.trim();
  return {
    title,
    description: null,
    siyuan_url: null,
    links: [],
    project_id: null,
    project_name: name || null,
    label_ids: [],
    label_names: labelTokens(labels),
    deadline: null,
    duration_minutes: null,
    priority: 3 as const,
    status: "todo" as const,
    rrule: null,
  };
}

function offsetOf(text: string, line: number, caret: number): number {
  const lines = text.split("\n");
  let offset = 0;
  for (let index = 0; index < line; index += 1) offset += (lines[index]?.length ?? 0) + 1;
  const raw = lines[line] ?? "";
  return offset + (raw.length - lineBody(raw).length) + caret;
}

function NoteText({
  stored,
  project,
  labels,
  colors,
  input,
  onChange,
  onOpenTask,
}: {
  stored: string;
  project: string;
  labels: string;
  colors: Palette;
  input: CSSProperties;
  onChange: (body: string) => void;
  onOpenTask?: (id: string, anchor: HTMLElement) => void;
}) {
  const shown = reveal(stored);
  const [pick, setPick] = useState<{ start: number; end: number; text: string; top: number; left: number } | null>(null);
  const [linking, setLinking] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [query, setQuery] = useState("");
  const [caret, setCaret] = useState<{ line: number; caret: number; top: number; left: number } | null>(null);
  const [active, setActive] = useState(0);
  const [wikiClosed, setWikiClosed] = useState(false);

  const wiki = (() => {
    if (!caret) return null;
    const lines = shown.text.split("\n");
    const raw = lines[caret.line] ?? "";
    const at = wikiAt(lineBody(raw), caret.caret);
    if (!at) return null;
    return { start: offsetOf(shown.text, caret.line, at.start), query: at.query, top: caret.top, left: caret.left };
  })();
  const wikiQuery = wiki?.query ?? null;

  useEffect(() => {
    if (!pick && wikiQuery === null && shown.marks.length === 0) return undefined;
    let live = true;
    const load = () => {
      void listTasks().then((rows) => {
        if (live) setTasks(rows);
      }).catch(() => undefined);
    };
    load();
    const stop = shown.marks.length > 0 ? subscribeWork(load) : () => undefined;
    return () => {
      live = false;
      stop();
    };
  }, [pick, wikiQuery, shown.text]);

  useEffect(() => {
    setActive(0);
    setWikiClosed(false);
  }, [wikiQuery]);

  async function bind(alias: string, start: number, end: number, taskId?: string) {
    const title = alias.replace(/\s+/g, " ").trim() || "Без названия";
    const id = taskId ?? (await createTask(blankTask(title, project, labels))).id;
    onChange(linkSpan(stored, start, end, id, blockId()));
    setPick(null);
    setLinking(false);
    notifyWork();
  }

  const needle = (wiki?.query ?? query).trim().toLocaleLowerCase("ru");
  const found = tasks.filter((task) => task.title.toLocaleLowerCase("ru").includes(needle)).slice(0, 8);
  const exact = wiki !== null && found.some((task) => task.title.toLocaleLowerCase("ru") === needle);
  const suggestions = wiki
    ? [
        ...found.map((task) => ({ kind: "task" as const, id: task.id, title: task.title })),
        ...(needle && !exact ? [{ kind: "create" as const, id: "new", title: needle }] : []),
      ]
    : [];

  useEffect(() => {
    if (!wiki || wikiClosed || suggestions.length === 0) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setWikiClosed(true);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((index) => (index + step + suggestions.length) % suggestions.length);
        return;
      }
      const choice = suggestions[Math.min(active, suggestions.length - 1)];
      if (!choice) return;
      if (choice.kind === "task") {
        onChange(applyWiki(stored, choice.title, choice.id, blockId(), { start: wiki.start, query: wiki.query }));
        notifyWork();
        return;
      }
      const title = wiki.query.trim() || "Без названия";
      void createTask(blankTask(title, project, labels)).then((created) => {
        onChange(applyWiki(stored, title, created.id, blockId(), { start: wiki.start, query: wiki.query }));
        notifyWork();
      });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [wiki, wikiClosed, suggestions, active, stored, onChange, project, labels]);

  return (
    <div
      className="note-text"
      onMouseUp={(event) => {
        const field = event.target instanceof HTMLTextAreaElement ? event.target : null;
        if (!field) return;
        const start = field.selectionStart ?? 0;
        const end = field.selectionEnd ?? 0;
        const text = field.value.slice(start, end);
        if (end <= start || !text.trim()) {
          setPick(null);
          return;
        }
        const rows = [...event.currentTarget.querySelectorAll(".ah-check-input")];
        const line = rows.indexOf(field);
        if (line < 0) return;
        const at = offsetOf(shown.text, line, start);
        setLinking(false);
        setQuery("");
        setPick({ start: at, end: at + (end - start), text, top: event.clientY + 8, left: event.clientX });
      }}
    >
      <NativeArea
        label="Текст"
        value={shown.text}
        onChange={(visible) => onChange(reconcile(stored, visible))}
        style={input}
        rows={10}
        maxRows={20}
        checks
        fill
        paper={colors.background}
        taskMarks={shown.marks.map((mark) => ({
          ...mark,
          done: tasks.some((task) => task.id.toLowerCase() === mark.taskId.toLowerCase() && taskDone(task.status)),
        }))}
        onOpenTask={onOpenTask}
        onCaret={setCaret}
        onMakeTask={(line) => {
          const lines = shown.text.split("\n");
          const raw = lines[line] ?? "";
          const phrase = lineBody(raw).trim();
          if (!phrase) return;
          const at = offsetOf(shown.text, line, 0);
          const bodyStart = raw.length - lineBody(raw).length;
          void bind(phrase, at + bodyStart, at + raw.length);
        }}
      />
      {pick ? createPortal(
        <div className="choice-menu note-task-menu" style={{ top: pick.top, left: pick.left, background: colors.surface, border: `1px solid ${colors.frame}`, color: colors.text }}>
          <button type="button" className="choice-option" onMouseDown={(event) => event.preventDefault()} onClick={() => void bind(pick.text, pick.start, pick.end)}>Создать задачу</button>
          <button type="button" className="choice-option" onMouseDown={(event) => event.preventDefault()} onClick={() => setLinking(true)}>Связать с задачей</button>
          {linking ? (
            <>
              <input aria-label="Найти задачу" value={query} onChange={(event) => setQuery(event.target.value)} style={{ margin: "4px 8px", border: 0, background: "transparent", color: "inherit", font: "inherit" }} />
              {found.map((task) => (
                <button key={task.id} type="button" className="choice-option" onMouseDown={(event) => event.preventDefault()} onClick={() => void bind(pick.text, pick.start, pick.end, task.id)}>{task.title}</button>
              ))}
            </>
          ) : null}
        </div>,
        document.body,
      ) : null}
      {wiki && !wikiClosed && suggestions.length > 0 ? createPortal(
        <div
          className="choice-menu note-task-menu"
          role="listbox"
          aria-label="Задачи"
          style={{ top: wiki.top, left: wiki.left, background: colors.surface, border: `1px solid ${colors.frame}`, color: colors.text, maxHeight: 240 }}
        >
          {suggestions.map((item, index) => (
            <button
              key={item.kind === "task" ? item.id : "new"}
              type="button"
              role="option"
              aria-selected={index === active}
              className="choice-option"
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => {
                if (item.kind === "task") {
                  onChange(applyWiki(stored, item.title, item.id, blockId(), { start: wiki.start, query: wiki.query }));
                  notifyWork();
                  return;
                }
                const title = wiki.query.trim() || "Без названия";
                void createTask(blankTask(title, project, labels)).then((created) => {
                  onChange(applyWiki(stored, title, created.id, blockId(), { start: wiki.start, query: wiki.query }));
                  notifyWork();
                });
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <span className="material-symbols-outlined" aria-hidden style={{ fontSize: 18, lineHeight: "18px", width: 18, height: 18 }}>
                  {item.kind === "task" ? "checklist" : "add"}
                </span>
                <span>{item.kind === "task" ? item.title : `Создать «${item.title}»`}</span>
              </span>
            </button>
          ))}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
