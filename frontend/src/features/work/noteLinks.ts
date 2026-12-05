import { linkNote, unlinkNote, type NoteLinkResult } from "../../api/work";
import { notifyWork } from "../calendar/refresh";

export type NoteLinkChange = {
  added: boolean;
  noteId: string;
  noteTitle: string;
  objectId: string;
  objectTitle: string;
  objectType: "task" | "event";
  startsAt: string | null;
};

export type OpenRequest = { kind: "task" | "note" | "event"; id: string; at?: string | null; anchor?: HTMLElement | null };

const listeners = new Set<(change: NoteLinkChange) => void>();
let opener: ((request: OpenRequest) => void) | null = null;

export function subscribeNoteLinks(listener: (change: NoteLinkChange) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishNoteLink(change: NoteLinkChange): void {
  listeners.forEach((listener) => listener(change));
  notifyWork();
}

export function changeFrom(result: NoteLinkResult, added: boolean): NoteLinkChange {
  return {
    added,
    noteId: result.note_id,
    noteTitle: result.note_title,
    objectId: result.object_id,
    objectTitle: result.object_title,
    objectType: result.object_type,
    startsAt: result.starts_at,
  };
}

export async function connectNote(noteId: string, objectId: string): Promise<NoteLinkChange> {
  const change = changeFrom(await linkNote(noteId, objectId), true);
  publishNoteLink(change);
  return change;
}

export async function disconnectNote(noteId: string, objectId: string, known: NoteLinkChange): Promise<void> {
  await unlinkNote(noteId, objectId);
  publishNoteLink({ ...known, added: false });
}

export function bindOpener(fn: (request: OpenRequest) => void): () => void {
  opener = fn;
  return () => {
    if (opener === fn) opener = null;
  };
}

export function requestOpen(request: OpenRequest): void {
  opener?.(request);
}
