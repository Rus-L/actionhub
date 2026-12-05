import { createElement, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { updateProfile } from "../../api/auth";
import { ExchangeBox } from "./ExchangeBox";
import { ApiError } from "../../api/client";
import type { Profile } from "../../api/types";
import { TASK_STATUS_OPTIONS, type ListedStatus } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { fontScale } from "../../theme/tokens";

const WEEKDAYS = [
  { value: 1, label: "Понедельник" },
  { value: 2, label: "Вторник" },
  { value: 3, label: "Среда" },
  { value: 4, label: "Четверг" },
  { value: 5, label: "Пятница" },
  { value: 6, label: "Суббота" },
  { value: 7, label: "Воскресенье" },
];

export function SettingsPanel({
  profile,
  colors,
  onSaved,
  onLogout,
  exchangeNote = "",
}: {
  profile: Profile;
  colors: Palette;
  onSaved: (profile: Profile) => void;
  onLogout: () => void;
  exchangeNote?: string;
}) {
  const type = fontScale(profile.font_size);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [theme, setTheme] = useState(profile.theme);
  const [fontSize, setFontSize] = useState(profile.font_size);
  const [weekStart, setWeekStart] = useState(String(profile.week_start));
  const [dayStart, setDayStart] = useState(String(profile.day_start_hour));
  const [workEnd, setWorkEnd] = useState(String(profile.work_end_hour));
  const [remind, setRemind] = useState(String(profile.default_reminder_minutes));
  const [devices, setDevices] = useState(profile.reminder_channel);
  const [siyuanDomain, setSiyuanDomain] = useState(profile.siyuan_domain ?? "");
  const [hiddenStatuses, setHiddenStatuses] = useState<ListedStatus[]>(profile.hidden_task_statuses ?? []);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmingExit, setConfirmingExit] = useState(false);

  async function save() {
    const day = Number(dayStart);
    const end = Number(workEnd);
    const week = Number(weekStart);
    if (!Number.isInteger(day) || day < 0 || day > 23 || !Number.isInteger(end) || end < 0 || end > 23) {
      setError("Рабочие часы — числа от 0 до 23");
      return;
    }
    if (end <= day) {
      setError("Окончание рабочего времени позже начала");
      return;
    }
    if (!Number.isInteger(week) || week < 1 || week > 7) {
      setError("Начало недели — от понедельника до воскресенья");
      return;
    }
    const reminderMinutes = Number(remind);
    if (!Number.isInteger(reminderMinutes) || reminderMinutes < 1 || reminderMinutes > 1440) {
      setError("Напоминание — от 1 до 1440 минут");
      return;
    }
    setPending(true);
    setError("");
    try {
      const next = await updateProfile({
        timezone: timezone.trim(),
        theme,
        font_size: fontSize,
        week_start: week,
        day_start_hour: day,
        work_end_hour: end,
        default_reminder_minutes: reminderMinutes,
        reminder_channel: devices,
        siyuan_domain: siyuanDomain.trim() || null,
        hidden_task_statuses: hiddenStatuses,
      });
      onSaved(next);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось сохранить");
    } finally {
      setPending(false);
    }
  }

  const label = { color: colors.text, fontSize: type.caption, marginBottom: 4, fontFamily: "Roboto, sans-serif" };
  const field = {
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    color: colors.text,
    backgroundColor: colors.background,
    marginBottom: 12,
    fontSize: type.body,
    fontFamily: "Roboto, sans-serif",
  };
  const select = {
    boxSizing: "border-box" as const,
    display: "block",
    width: "100%",
    height: type.body + 26,
    margin: "0 0 12px",
    padding: "0 8px",
    lineHeight: "normal",
    fontSize: type.body,
    fontFamily: "Roboto, sans-serif",
    color: colors.text,
    backgroundColor: colors.background,
    border: `1px solid ${colors.outline}`,
    borderRadius: 8,
    "--ah-select-size": `${type.body}px`,
  };

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
        <Text style={{ color: colors.text, fontSize: type.card, fontFamily: "Roboto, sans-serif" }}>Профиль</Text>
        <View style={{ flex: 1 }} />
        {confirmingExit ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Выйти из профиля?</Text>
            <Pressable accessibilityRole="button" onPress={onLogout}>
              <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>Выйти</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setConfirmingExit(false)}>
              <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Отмена</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Выйти" onPress={() => setConfirmingExit(true)}>
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Выйти</Text>
          </Pressable>
        )}
      </View>
      <Text style={label}>Email</Text>
      <Text style={{ ...field, marginBottom: 12 }}>{profile.email}</Text>
      <Text style={label}>Часовой пояс</Text>
      <TimeZoneSelect value={timezone} onChange={setTimezone} style={select} />
      <Text style={label}>Тема</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Choice label="Светлая" active={theme === "light"} colors={colors} onPress={() => setTheme("light")} />
        <Choice label="Тёмная" active={theme === "dark"} colors={colors} onPress={() => setTheme("dark")} />
      </View>
      <Text style={label}>Размер шрифта</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Choice label="Мелкий" active={fontSize === "small"} colors={colors} onPress={() => setFontSize("small")} />
        <Choice label="Обычный" active={fontSize === "medium"} colors={colors} onPress={() => setFontSize("medium")} />
        <Choice label="Крупный" active={fontSize === "large"} colors={colors} onPress={() => setFontSize("large")} />
      </View>
      <Text style={label}>Начало недели</Text>
      <WeekStartSelect value={weekStart} onChange={setWeekStart} style={select} />
      <Text style={label}>Начало рабочего времени</Text>
      <HourSelect label="Начало рабочего времени" value={dayStart} onChange={setDayStart} style={select} />
      <Text style={label}>Окончание рабочего времени</Text>
      <HourSelect label="Окончание рабочего времени" value={workEnd} onChange={setWorkEnd} style={select} />
      <Text style={label}>Напоминать за, мин</Text>
      {createElement("input", {
        "aria-label": "Напоминать за, мин",
        inputMode: "numeric",
        value: remind,
        onChange: (event: { target: { value: string } }) => setRemind(event.target.value),
        style: select,
      })}
      <Text style={label}>Куда слать уведомления</Text>
      {createElement(
        "select",
        {
          className: "ah-select",
          "aria-label": "Куда слать уведомления",
          value: devices,
          onChange: (event: { target: { value: string } }) => setDevices(event.target.value as Profile["reminder_channel"]),
          style: select,
        },
        createElement("option", { value: "computer" }, "Компьютер"),
        createElement("option", { value: "phone" }, "Телефон"),
        createElement("option", { value: "both" }, "Оба"),
      )}
      <Text style={label}>Домен SiYuan</Text>
      {createElement("input", {
        "aria-label": "Домен SiYuan",
        value: siyuanDomain,
        onChange: (event: { target: { value: string } }) => setSiyuanDomain(event.target.value),
        style: select,
      })}
      <Text style={label}>Скрывать статусы</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {TASK_STATUS_OPTIONS.map((item) => (
          <Choice
            key={item.value}
            label={item.label}
            active={hiddenStatuses.includes(item.value)}
            colors={colors}
            onPress={() =>
              setHiddenStatuses((current) =>
                current.includes(item.value) ? current.filter((status) => status !== item.value) : [...current, item.value],
              )
            }
          />
        ))}
      </View>
      <ExchangeBox colors={colors} note={exchangeNote} />
      {error ? <Text style={{ color: colors.danger, marginBottom: 8, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={pending} onPress={() => void save()} style={{
        backgroundColor: colors.save,
        borderRadius: 8,
        paddingVertical: 10,
        alignItems: "center",
        marginTop: 8,
      }}>
        <Text style={{ color: colors.onSave, fontFamily: "Roboto, sans-serif" }}>
          {pending ? "Сохраняем" : "Сохранить"}
        </Text>
      </Pressable>
    </View>
  );
}

const ZONES = timezoneNames();

function timezoneNames(): string[] {
  const supported = Intl.supportedValuesOf("timeZone");
  return [...supported].sort((left, right) => left.localeCompare(right, "ru"));
}

function TimeZoneSelect({
  value,
  onChange,
  style,
}: {
  value: string;
  onChange: (value: string) => void;
  style: object;
}) {
  const zones = ZONES.includes(value) ? ZONES : [value, ...ZONES];
  return createElement(
    "select",
    {
      className: "ah-select",
      "aria-label": "Часовой пояс",
      value,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      style,
    },
    zones.map((zone) => createElement("option", { key: zone, value: zone }, zone)),
  );
}

function WeekStartSelect({
  value,
  onChange,
  style,
}: {
  value: string;
  onChange: (value: string) => void;
  style: object;
}) {
  return createElement(
    "select",
    {
      className: "ah-select",
      "aria-label": "Начало недели",
      value,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      style,
    },
    WEEKDAYS.map((day) => createElement("option", { key: day.value, value: String(day.value) }, day.label)),
  );
}

function HourSelect({
  label,
  value,
  onChange,
  style,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style: object;
}) {
  const hours = Array.from({ length: 24 }, (_, hour) => String(hour));
  return createElement(
    "select",
    {
      className: "ah-select",
      "aria-label": label,
      value,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      style,
    },
    hours.map((hour) =>
      createElement("option", { key: hour, value: hour }, `${hour.padStart(2, "0")}:00`),
    ),
  );
}

function Choice({
  label,
  active,
  colors,
  onPress,
}: {
  label: string;
  active: boolean;
  colors: Palette;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        borderWidth: 1,
        borderColor: colors.outline,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 6,
        marginBottom: 4,
        backgroundColor: active ? colors.button : colors.surface,
      }}
    >
      <Text style={{ color: active ? colors.onButton : colors.text, fontFamily: "Roboto, sans-serif" }}>{label}</Text>
    </Pressable>
  );
}
