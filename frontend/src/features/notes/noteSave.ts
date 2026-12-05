import { commitLinkEntry } from "../../shared/links";
import { labelTokens } from "../work/labels";

export const NOTE_SAVE_PAUSE_MS = 400;

export type NoteSnapshot = {
  title: string;
  body: string;
  links: string[];
  labels: string;
  project: string;
  icon: string | null;
};

export type NoteChange = {
  title?: string;
  body?: string;
  links?: string[];
  labels?: string;
  project?: string;
  icon?: string | null;
};

export function noteSnapshot(draft: {
  title: string;
  body: string;
  links?: string[];
  link_entry: string;
  label_text: string;
  project_text: string;
  icon?: string | null;
}): NoteSnapshot {
  const folded = commitLinkEntry(draft.links ?? [], draft.link_entry);
  return {
    title: draft.title.trim(),
    body: draft.body,
    links: folded.links,
    labels: labelTokens(draft.label_text).join(" "),
    project: draft.project_text,
    icon: draft.icon?.trim() || null,
  };
}

export function noteSaveChanges(saved: NoteSnapshot, next: NoteSnapshot): NoteChange | null {
  const change: NoteChange = {};
  const title = next.title.trim();
  if (title && title !== saved.title) change.title = title;
  if (next.body !== saved.body) change.body = next.body;
  if (next.links.join("\n") !== saved.links.join("\n")) change.links = next.links;
  if (next.labels !== saved.labels) change.labels = next.labels;
  if (next.project !== saved.project) change.project = next.project;
  const icon = next.icon?.trim() || null;
  if (icon !== (saved.icon?.trim() || null)) change.icon = icon;
  return Object.keys(change).length === 0 ? null : change;
}
