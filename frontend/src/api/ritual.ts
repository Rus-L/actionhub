import { api } from "./client";
import type { TaskStatus } from "./work";

export type RitualSpan = { starts_at: string; ends_at: string };

export type OccupiedSpan = RitualSpan & {
  kind: "event" | "block" | "buffer" | "road";
  title: string;
};

export type RitualPick = {
  position: number;
  task_id: string;
  title: string;
  status: TaskStatus;
  starts_at: string | null;
  ends_at: string | null;
};

export type RitualTask = { id: string; title: string; status: TaskStatus };

export type RitualDay = {
  local_date: string;
  closed_at: string | null;
  picks: RitualPick[];
  tasks: RitualTask[];
  occupied: OccupiedSpan[];
  free: RitualSpan[];
};

export function readRitual(): Promise<RitualDay> {
  return api("/api/v1/ritual");
}

export function chooseRitual(
  position: number,
  taskId: string,
  startsAt: string | null,
): Promise<RitualDay> {
  return api("/api/v1/ritual/picks", {
    method: "PUT",
    body: JSON.stringify({ position, task_id: taskId, starts_at: startsAt }),
  });
}

export function clearRitual(position: number): Promise<RitualDay> {
  return api(`/api/v1/ritual/picks/${position}`, { method: "DELETE" });
}

export function closeRitual(): Promise<RitualDay> {
  return api("/api/v1/ritual/close", { method: "POST" });
}
