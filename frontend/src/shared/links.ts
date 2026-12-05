import { meetingLinks, type MeetingLink } from "./meetings";

export type LinkKind = "zoom" | "salutejazz" | "text";

export type LinkChip = {
  url: string;
  kind: LinkKind;
  stored: boolean;
};

const URL_IN_TEXT = /https?:\/\/[^\s<>]+/gi;

export function shortLink(url: string): string {
  const host = linkHost(url);
  if (host.length <= 7) return host || url.slice(0, 7);
  return `${host.slice(0, 6)}...`;
}

export function linkHost(url: string): string {
  const text = url.trim();
  try {
    const host = new URL(text.includes("://") ? text : `https://${text}`).hostname;
    return host.replace(/^www\./, "").toLowerCase();
  } catch {
    return text.replace(/^www\./, "").toLowerCase();
  }
}

export function hostMatches(url: string, domain: string): boolean {
  const host = linkHost(url);
  const name = domain.trim().toLowerCase().replace(/^www\./, "");
  return host === name || host.endsWith(`.${name}`);
}

export function commitLinkEntry(links: string[], entry: string): { links: string[]; entry: string } {
  const added = urlsIn(entry);
  if (added.length === 0) return { links, entry };
  const next = [...links];
  for (const url of added) {
    if (!next.includes(url)) next.push(url);
  }
  return { links: next, entry: "" };
}

export function placeText(place: string, urls: string[]): string {
  let text = place;
  for (const url of urls) {
    if (url) text = text.split(url).join(" ");
  }
  return text.replace(/\s+/g, " ").trim();
}

export function linkChips(input: {
  title?: string | null;
  description?: string | null;
  links: string[];
  domain?: string | null;
  place?: string | null;
}): LinkChip[] {
  const stored = new Set(input.links);
  const chips: LinkChip[] = input.links.map((url) => ({ url, kind: linkKind(url), stored: true }));
  const seen = new Set(input.links);
  for (const item of meetingLinks(input.title, input.description, input.place)) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    chips.push({ url: item.url, kind: item.kind, stored: false });
  }
  const domain = input.domain?.trim();
  if (domain) {
    for (const url of urlsIn(`${input.title ?? ""} ${input.description ?? ""} ${input.place ?? ""}`)) {
      if (seen.has(url) || !hostMatches(url, domain)) continue;
      seen.add(url);
      chips.push({ url, kind: "text", stored: stored.has(url) });
    }
  }
  return chips;
}

export function meetingMarks(links: MeetingLink[]): MeetingLink[] {
  const seen = new Set<string>();
  const marks: MeetingLink[] = [];
  for (const item of links) {
    if (seen.has(item.kind)) continue;
    seen.add(item.kind);
    marks.push(item);
  }
  return marks;
}

export function openLink(url: string) {
  const target = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
  window.open(target, "_blank", "noopener,noreferrer");
}

function linkKind(url: string): LinkKind {
  const found = meetingLinks(url);
  return found[0]?.kind ?? "text";
}

function urlsIn(text: string): string[] {
  const found = text.match(URL_IN_TEXT) ?? [];
  if (found.length > 0) return found.map(trimUrl);
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (/^[\w.-]+\.[a-z]{2,}([/:?#]\S*)?$/i.test(trimmed)) return [trimUrl(`https://${trimmed}`)];
  return [];
}

function trimUrl(url: string): string {
  return url.replace(/[),.;]+$/, "");
}

export type TextPart = { kind: "text"; text: string } | { kind: "link"; text: string; url: string };

export function descriptionLinks(value: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /https?:\/\/[^\s<>]+/gi;
  let cursor = 0;
  const pushText = (text: string) => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last?.kind === "text") last.text += text;
    else parts.push({ kind: "text", text });
  };
  for (const match of value.matchAll(pattern)) {
    const raw = match[0];
    const index = match.index ?? cursor;
    const url = trimUrl(raw);
    pushText(value.slice(cursor, index));
    if (url) parts.push({ kind: "link", text: url, url });
    pushText(raw.slice(url.length));
    cursor = index + raw.length;
  }
  pushText(value.slice(cursor));
  return parts;
}
