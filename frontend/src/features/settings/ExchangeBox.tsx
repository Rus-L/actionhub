import { createElement, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import { disconnectExchange, readExchange, saveExchange, syncExchange, type ExchangeStatus } from "../../api/exchange";
import type { Palette } from "../../theme/tokens";
import { notifyWork } from "../calendar/refresh";

export function ExchangeBox({ colors, note }: { colors: Palette; note: string }) {
  const [status, setStatus] = useState<ExchangeStatus | null>(null);
  const [server, setServer] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(note);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    void readExchange()
      .then((next) => {
        if (!live) return;
        setStatus(next);
        setServer(next.server ?? "");
        setEmail(next.email ?? "");
        setUsername(next.username && next.username !== next.email ? next.username : "");
        if (next.last_error) setError(next.last_error);
      })
      .catch((caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Не удалось прочитать Exchange");
      });
    return () => {
      live = false;
    };
  }, []);

  async function run(action: () => Promise<ExchangeStatus | void>, clearPassword: boolean) {
    setPending(true);
    setError("");
    try {
      const next = await action();
      if (next) {
        setStatus(next);
        setServer(next.server ?? "");
        setEmail(next.email ?? "");
        setUsername(next.username && next.username !== next.email ? next.username : "");
        if (next.last_error) setError(next.last_error);
      } else {
        setStatus({ connected: false, server: null, email: null, username: null, last_error: null });
        setServer("");
        setEmail("");
        setUsername("");
      }
      if (clearPassword) setPassword("");
      notifyWork();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось обновить Exchange");
    } finally {
      setPending(false);
    }
  }

  const failed = Boolean(error || status?.last_error);
  const verdict = pending
    ? "Проверяем подключение"
    : status === null
      ? "Проверяем подключение"
      : !status.connected
        ? error || "Не подключено"
        : error || status.last_error
          ? `Учётная запись сохранена. ${error || status.last_error}`
          : "Подключено. События ящика стоят в календаре.";
  const text = { color: colors.text, fontFamily: "Roboto, sans-serif" };
  const field = {
    boxSizing: "border-box" as const,
    display: "block",
    width: "100%",
    marginBottom: 8,
    padding: "8px",
    color: colors.text,
    backgroundColor: colors.background,
    border: `1px solid ${colors.outline}`,
    borderRadius: 8,
    fontFamily: "Roboto, sans-serif",
  };
  return (
    <View style={{ marginTop: 8, marginBottom: 12 }}>
      <Text style={{ ...text, marginBottom: 8 }}>Exchange</Text>
      <Text style={{ ...text, marginBottom: 8 }}>Календарь рабочей учётной записи. В Exchange ничего не отправляется.</Text>
      <Text style={{ color: failed && !pending ? colors.danger : colors.text, fontFamily: "Roboto, sans-serif", marginBottom: 8 }}>
        {verdict}
      </Text>
      {createElement("input", {
        "aria-label": "Сервер Exchange",
        placeholder: "Сервер",
        value: server,
        onChange: (event: { target: { value: string } }) => setServer(event.target.value),
        style: field,
      })}
      {createElement("input", {
        "aria-label": "Почта Exchange",
        placeholder: "Почта ящика",
        value: email,
        onChange: (event: { target: { value: string } }) => setEmail(event.target.value),
        style: field,
      })}
      {createElement("input", {
        "aria-label": "Логин Exchange",
        placeholder: "Логин, если отличается от почты",
        value: username,
        onChange: (event: { target: { value: string } }) => setUsername(event.target.value),
        style: field,
      })}
      {createElement("input", {
        "aria-label": "Пароль Exchange",
        placeholder: status?.connected ? "Пароль, пустой не меняет сохранённый" : "Пароль",
        type: "password",
        value: password,
        onChange: (event: { target: { value: string } }) => setPassword(event.target.value),
        style: field,
      })}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Action
          label="Сохранить Exchange"
          colors={colors}
          disabled={pending}
          onPress={() =>
            void run(
              () => saveExchange({ server, email, username, password }),
              true,
            )
          }
        />
        {status?.connected ? (
          <Action label="Обновить" colors={colors} disabled={pending} onPress={() => void run(syncExchange, false)} />
        ) : null}
        {status?.connected ? (
          <Action
            label="Отключить"
            colors={colors}
            disabled={pending}
            onPress={() => void run(disconnectExchange, true)}
          />
        ) : null}
      </View>
    </View>
  );
}

function Action({
  label,
  colors,
  disabled,
  onPress,
}: {
  label: string;
  colors: Palette;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        borderWidth: 1,
        borderColor: colors.outline,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 6,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>{label}</Text>
    </Pressable>
  );
}
