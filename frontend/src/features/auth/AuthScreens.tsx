import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { login, register } from "../../api/auth";
import { ApiError } from "../../api/client";
import { fontScale, light } from "../../theme/tokens";

const type = fontScale("medium");

export function LoginScreen({ onSuccess, onSwitch }: { onSuccess: () => void; onSwitch: () => void }) {
  return (
    <AuthForm
      title="Вход"
      submitLabel="Войти"
      mode="login"
      switchLabel="Создать аккаунт"
      onSuccess={onSuccess}
      onSwitch={onSwitch}
    />
  );
}

export function RegisterScreen({ onSuccess, onSwitch }: { onSuccess: () => void; onSwitch: () => void }) {
  return (
    <AuthForm
      title="Регистрация"
      submitLabel="Создать аккаунт"
      mode="register"
      switchLabel="Уже есть аккаунт"
      onSuccess={onSuccess}
      onSwitch={onSwitch}
    />
  );
}

function AuthForm({
  title,
  submitLabel,
  switchLabel,
  mode,
  onSuccess,
  onSwitch,
}: {
  title: string;
  submitLabel: string;
  switchLabel: string;
  mode: "login" | "register";
  onSuccess: () => void;
  onSwitch: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    setError("");
    setPending(true);
    try {
      if (mode === "register") {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        await register(email.trim(), password, timezone);
      } else {
        await login(email.trim(), password);
      }
      onSuccess();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "validation_error") {
        setError("Неверный email или пароль");
      } else {
        setError(caught instanceof ApiError ? caught.message : "Не удалось выполнить запрос");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.heading}>{title}</Text>
        <Text style={styles.label}>Email</Text>
        <TextInput
          accessibilityLabel="Email"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        <Text style={styles.label}>Пароль</Text>
        <TextInput
          accessibilityLabel="Пароль"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          style={styles.input}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={pending} onPress={() => void submit()} style={styles.button}>
          <Text style={styles.buttonText}>{pending ? "Подождите" : submitLabel}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={onSwitch} style={styles.link}>
          <Text style={styles.linkText}>{switchLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: light.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: light.surface,
    borderColor: light.outline,
    borderWidth: 1,
    borderRadius: 8,
    padding: 16,
  },
  heading: {
    color: light.text,
    fontSize: type.title,
    marginBottom: 16,
    fontFamily: "Roboto, sans-serif",
  },
  label: {
    color: light.text,
    fontSize: type.caption,
    marginBottom: 4,
    fontFamily: "Roboto, sans-serif",
  },
  input: {
    borderWidth: 1,
    borderColor: light.outline,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    color: light.text,
    backgroundColor: light.background,
    fontSize: type.body,
    marginBottom: 12,
    fontFamily: "Roboto, sans-serif",
  },
  button: {
    backgroundColor: light.button,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 4,
  },
  buttonText: {
    color: light.onButton,
    fontSize: type.body,
    fontFamily: "Roboto, sans-serif",
  },
  link: { marginTop: 12, alignItems: "center" },
  linkText: { color: light.text, fontSize: type.body, fontFamily: "Roboto, sans-serif" },
  error: {
    color: "#C62828",
    fontSize: type.body,
    marginBottom: 8,
    fontFamily: "Roboto, sans-serif",
  },
});
