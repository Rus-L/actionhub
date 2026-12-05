export type Profile = {
  email: string;
  timezone: string;
  theme: "light" | "dark";
  font_size: "small" | "medium" | "large";
  week_start: number;
  day_start_hour: number;
  work_end_hour: number;
  default_reminder_minutes: number;
  reminder_channel: "phone" | "computer" | "both";
  siyuan_domain: string | null;
  hidden_task_statuses: ("todo" | "queued" | "in_progress" | "waiting" | "done" | "archived")[];
  created_at: string;
};

export type ProfilePatch = Partial<
  Pick<
    Profile,
    | "timezone"
    | "theme"
    | "font_size"
    | "week_start"
    | "day_start_hour"
    | "work_end_hour"
    | "default_reminder_minutes"
    | "reminder_channel"
    | "siyuan_domain"
    | "hidden_task_statuses"
  >
>;
