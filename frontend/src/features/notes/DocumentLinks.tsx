import { useEffect, useState } from "react";

import { listTasks, type Task } from "../../api/work";
import { subscribeWork } from "../calendar/refresh";
import { bodyLinks, dropUrl, unlinkTask, type BodyLink } from "./noteFragments";
import { meetingLinks } from "../../shared/meetings";
import { hostMatches, linkHost, openLink, shortLink } from "../../shared/links";
import { ServiceMark } from "../../shared/serviceMark";
import type { Palette } from "../../theme/tokens";

export function DocumentLinks({
  stored,
  domain,
  colors,
  fontSize,
  onChange,
  onOpenTask,
}: {
  stored: string;
  domain?: string | null;
  colors: Palette;
  fontSize: number;
  onChange: (body: string) => void;
  onOpenTask?: (id: string, anchor: HTMLElement) => void;
}) {
  const links = bodyLinks(stored);
  const [tasks, setTasks] = useState<Task[]>([]);
  const needsTitles = links.some((link) => link.kind === "task");

  useEffect(() => {
    if (!needsTitles) return undefined;
    let live = true;
    const load = () => {
      void listTasks()
        .then((rows) => {
          if (live) setTasks(rows);
        })
        .catch(() => undefined);
    };
    load();
    const stop = subscribeWork(load);
    return () => {
      live = false;
      stop();
    };
  }, [needsTitles]);

  return (
    <div style={{ position: "relative", minHeight: fontSize + 16 }}>
      {links.length === 0 ? (
        <span
          style={{
            position: "absolute",
            left: 0,
            top: 8,
            color: colors.frame,
            fontSize,
            fontFamily: "Roboto, sans-serif",
            pointerEvents: "none",
          }}
        >
          Ссылки
        </span>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {links.map((link) => (
          <Chip
            key={link.kind === "url" ? link.url : link.taskId}
            link={link}
            title={link.kind === "task" ? taskTitle(link, tasks) : ""}
            marked={link.kind === "url" && Boolean(domain && hostMatches(link.url, domain))}
            colors={colors}
            fontSize={fontSize}
            onOpen={(node) => {
              if (link.kind === "url") openLink(link.url);
              else onOpenTask?.(link.taskId, node);
            }}
            onRemove={() => onChange(link.kind === "url" ? dropUrl(stored, link.url) : unlinkTask(stored, link.taskId))}
          />
        ))}
      </div>
    </div>
  );
}

function taskTitle(link: Extract<BodyLink, { kind: "task" }>, tasks: Task[]): string {
  const found = tasks.find((task) => task.id.toLowerCase() === link.taskId);
  return found?.title.trim() || link.title;
}

function Chip({
  link,
  title,
  marked = false,
  colors,
  fontSize,
  onOpen,
  onRemove,
}: {
  link: BodyLink;
  title: string;
  marked?: boolean;
  colors: Palette;
  fontSize: number;
  onOpen: (node: HTMLElement) => void;
  onRemove: () => void;
}) {
  const meeting = link.kind === "url" ? meetingLinks(link.url)[0]?.kind : undefined;
  const label = link.kind === "url" ? link.url : `Задача ${title}`;
  return (
    <span className="link-chip" style={{ color: colors.text, fontSize, fontFamily: "Roboto, sans-serif" }}>
      <button type="button" className="link-chip-open" aria-label={label} onClick={(event) => onOpen(event.currentTarget)}>
        {link.kind === "task" ? (
          <span className="material-symbols-outlined" aria-hidden style={{ fontSize, lineHeight: `${fontSize}px`, marginRight: 4 }}>
            checklist
          </span>
        ) : null}
        {link.kind === "url" && meeting ? <ServiceMark kind={meeting} /> : null}
        {link.kind === "url" && !meeting ? (marked ? linkHost(link.url) : shortLink(link.url)) : null}
        {link.kind === "task" ? title : null}
      </button>
      <button
        type="button"
        className="link-chip-remove"
        aria-label="Убрать ссылку"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onRemove}
      >
        ×
      </button>
    </span>
  );
}
