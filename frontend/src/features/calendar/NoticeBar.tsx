import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import { enablePush } from "../../api/push";
import { listNotifications, markNoticeSeen, type Notice } from "../../api/notices";
import type { Profile } from "../../api/types";
import type { Palette } from "../../theme/tokens";
import { fontScale } from "../../theme/tokens";
import { claimPopup, releasePopup } from "../work/popup";
import { subscribeWork } from "./refresh";

const CLOSE_GAP_MS = 15 * 60 * 1000;

export function NoticeBar({
  profile,
  colors,
  onOpenTask,
  onOpenEvent,
}: {
  profile: Profile;
  colors: Palette;
  onOpenTask: (taskId: string, anchor: HTMLElement) => void;
  onOpenEvent: (eventId: string, startsAt: string, anchor: HTMLElement) => void;
}) {
  const type = fontScale(profile.font_size);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [permission, setPermission] = useState(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  async function load() {
    try {
      setNotices(await listNotifications());
      setError("");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось загрузить уведомления");
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearInterval(timer);
      releasePopup("notices");
    };
  }, []);

  useEffect(() => subscribeWork(() => void load()), []);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const unseen = notices.filter((item) => item.status === "sent" && !item.seen).length;
  const blocked = typeof Notification !== "undefined" && Notification.permission === "denied";

  async function toggle() {
    if (open) {
      setOpen(false);
      releasePopup("notices");
      return;
    }
    const claimed = await claimPopup("notices", async () => {
      setOpen(false);
      releasePopup("notices");
      return true;
    });
    if (claimed) setOpen(true);
  }

  async function openNotice(item: Notice, node: HTMLElement) {
    try {
      const seen = await markNoticeSeen(item.id);
      setNotices((rows) => rows.map((row) => (row.id === seen.id ? seen : row)));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось открыть уведомление");
      return;
    }
    if (item.object_type === "task") onOpenTask(item.object_id, node);
    if (item.object_type === "event") onOpenEvent(item.object_id, item.object_starts_at, node);
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Уведомления" onPress={() => void toggle()}>
          <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
            Уведомления{unseen > 0 ? ` ${unseen}` : ""}
          </Text>
        </Pressable>
      </View>
      {error ? <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
      {open ? (
        <div className="notice-panel" style={{ backgroundColor: colors.surface, borderRadius: 8, padding: 8, display: "flex", flexDirection: "column", gap: 8, maxWidth: 360 }}>
          {unseen > 0 ? (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
              Новых напоминаний: {unseen}
            </Text>
          ) : null}
          {permission === "granted" ? (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
              Уведомления приходят и при закрытой вкладке.
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Включить уведомления"
              onPress={() => {
                void enablePush()
                  .then((next) => setPermission(next === "granted" ? "granted" : next === "denied" ? "denied" : "unsupported"))
                  .catch((caught: unknown) => {
                    setError(caught instanceof ApiError ? caught.message : "Не удалось включить уведомления");
                  });
              }}
            >
              <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
                Включить уведомления
              </Text>
            </Pressable>
          )}
          {permission === "denied" || blocked ? (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
              Браузер заблокировал уведомления.
            </Text>
          ) : null}
          {permission === "unsupported" ? (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
              Этот браузер не принимает пуш.
            </Text>
          ) : null}
          <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
            Пуш при закрытом приложении обязателен в Android и в Chrome на Windows. В остальных системах при полностью закрытом браузере пуш приходит, только если система это позволяет. Если Chrome полностью завершён, система может не доставить пуш, пока браузер снова не запустят. Закрытая вкладка и закрытое окно пуш получают.
          </Text>
          {installPrompt ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Установить"
              onPress={() => {
                void installPrompt.prompt();
                setInstallPrompt(null);
              }}
            >
              <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>Установить</Text>
            </Pressable>
          ) : (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
              Установить можно из меню браузера. Установка не создаёт второй аккаунт.
            </Text>
          )}
          {notices.length === 0 ? (
            <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.body }}>
              Уведомлений нет
            </Text>
          ) : null}
          {groupNotices(notices).map((group) => (
            <View key={group.key} style={{ gap: 4 }}>
              <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.caption }}>
                {group.title}
              </Text>
              {group.items.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={(event) => void openNotice(item, event.currentTarget as unknown as HTMLElement)}
                >
                  <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif", fontSize: type.body }}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </div>
      ) : null}
    </View>
  );
}

function groupNotices(items: Notice[]): { key: string; title: string; items: Notice[] }[] {
  const rest = items
    .slice()
    .sort((left, right) => Date.parse(left.scheduled_at) - Date.parse(right.scheduled_at));
  const groups: { key: string; title: string; items: Notice[] }[] = [];
  for (const item of rest) {
    const previous = groups.at(-1);
    const gap = previous
      ? Date.parse(item.scheduled_at) - Date.parse(previous.items[previous.items.length - 1].scheduled_at)
      : CLOSE_GAP_MS + 1;
    if (!previous || gap > CLOSE_GAP_MS) {
      groups.push({ key: item.id, title: clockTitle(item.scheduled_at), items: [item] });
    } else {
      previous.items.push(item);
    }
  }
  return groups;
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

function clockTitle(iso: string): string {
  return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
