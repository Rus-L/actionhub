export type MeetingLink = { url: string; kind: "zoom" | "salutejazz" };

const ZOOM_TOKEN = /https:\/\/(?:[a-z0-9-]+\.)*zoom\.us\/[^\s<>"']+/gi;
const SALUTEJAZZ = /https:\/\/salutejazz\.ru\/[^\s]+/g;
const JOIN = /^\/(?:j|s)\/\d+$/;
const ROOM = /^\/my\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
const WEB = /^\/wc\/(?:join\/\d+|\d+\/join)$/;

export function meetingLinks(...parts: Array<string | null | undefined>): MeetingLink[] {
  const found: MeetingLink[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    for (const url of zoomConferences(part)) {
      if (seen.has(url)) continue;
      seen.add(url);
      found.push({ url, kind: "zoom" });
    }
    SALUTEJAZZ.lastIndex = 0;
    for (const match of part.matchAll(SALUTEJAZZ)) {
      const url = match[0];
      if (seen.has(url)) continue;
      seen.add(url);
      found.push({ url, kind: "salutejazz" });
    }
  }
  const plain = found.some((item) => item.kind === "zoom" && !withNotes(item.url));
  return plain ? found.filter((item) => item.kind !== "zoom" || !withNotes(item.url)) : found;
}

function zoomConferences(text: string): string[] {
  ZOOM_TOKEN.lastIndex = 0;
  const found: string[] = [];
  for (const match of text.matchAll(ZOOM_TOKEN)) {
    const url = zoomConference(match[0]);
    if (url) found.push(url);
  }
  return found;
}

function zoomConference(raw: string): string | null {
  const url = raw.replace(/[),.;>]+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "zoom.us" && !host.endsWith(".zoom.us")) return null;
  const path = parsed.pathname.replace(/\/+$/, "") || "/";
  if (JOIN.test(path) || ROOM.test(path) || WEB.test(path)) return url;
  const confno = parsed.searchParams.get("confno") ?? "";
  if (path === "/join" && /^\d+$/.test(confno)) return url;
  return null;
}

function withNotes(url: string): boolean {
  try {
    return new URL(url).searchParams.get("mynotes")?.toLowerCase() === "on";
  } catch {
    return false;
  }
}
