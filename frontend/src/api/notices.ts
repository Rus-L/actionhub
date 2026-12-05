import { api } from "./client";

export type Notice = {
  id: string;
  scheduled_at: string;
  status: "sent" | "failed" | "pending";
  title: string;
  object_id: string;
  object_type: "task" | "note" | "event";
  block_id: string | null;
  object_starts_at: string;
  seen: boolean;
};

export type Reminder = {
  id: string;
  object_id: string;
  block_id: string | null;
  kind: "offset" | "rrule" | "off";
  offset_minutes: number | null;
  offset_unit: "minute" | "hour";
  uses_default: boolean;
  rrule: string | null;
  channel: "phone" | "computer" | "both";
};

export function listNotifications(): Promise<Notice[]> {
  return api("/api/v1/notifications");
}

export function markNoticeSeen(id: string): Promise<Notice> {
  return api(`/api/v1/notifications/${id}/seen`, { method: "POST" });
}

export function listReminders(objectId: string): Promise<Reminder[]> {
  return api(`/api/v1/reminders?object_id=${objectId}`);
}

export function saveReminder(body: {
  object_id: string;
  block_id?: string | null;
  mode: "default" | "off" | "minutes" | "rrule" | "offsets";
  offset_minutes?: number | null;
  offsets?: { value: number; unit: "minute" | "hour" }[];
  rrule?: string | null;
  channel?: "phone" | "computer" | "both";
}): Promise<Reminder | null> {
  return api("/api/v1/reminders", { method: "PUT", body: JSON.stringify(body) });
}
