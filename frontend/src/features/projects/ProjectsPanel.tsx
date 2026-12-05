import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import { deleteProject, listProjects, updateProject, type Project } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { fontScale } from "../../theme/tokens";
import { notifyWork, subscribeWork } from "../calendar/refresh";
import { confirmDelete } from "../work/confirmDelete";

export function ProjectsPanel({ colors, fontSize }: { colors: Palette; fontSize: "small" | "medium" | "large" }) {
  const type = fontScale(fontSize);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () => {
      listProjects()
        .then((rows) => {
          if (!live) return;
          setProjects([...rows].sort((left, right) => left.title.localeCompare(right.title, "ru")));
          setError("");
          setLoading(false);
        })
        .catch((caught: unknown) => {
          if (!live) return;
          setError(caught instanceof ApiError ? caught.message : "Не удалось открыть проекты");
          setLoading(false);
        });
    };
    load();
    const stop = subscribeWork(load);
    return () => {
      live = false;
      stop();
    };
  }, []);

  function open(item: Project) {
    setEditing(item.id);
    setTitle(item.title);
    setFormError("");
  }

  async function save() {
    if (!editing) return;
    const next = title.trim();
    if (!next) {
      setFormError("Название проекта пустое");
      return;
    }
    setBusy(true);
    try {
      await updateProject(editing, next);
      setEditing(null);
      setFormError("");
      notifyWork();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить проект");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    if (!(await confirmDelete("Удалить проект?"))) return;
    setBusy(true);
    try {
      await deleteProject(editing);
      setEditing(null);
      setFormError("");
      notifyWork();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось удалить проект");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1 }}>
      <View style={{ padding: 12 }}>
        {loading ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Загрузка</Text> : null}
        {error ? <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
        {!loading && projects.length === 0 ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Проектов нет</Text> : null}
        {projects.map((item) => {
          const openEditor = editing === item.id;
          return (
            <View key={item.id} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={() => open(item)} style={{ flexShrink: 1 }}>
                  <Text style={{ color: colors.text, fontSize: type.body, fontFamily: "Roboto, sans-serif" }}>{item.title}</Text>
                </Pressable>
                <Text style={{ color: colors.text, fontSize: type.caption, fontFamily: "Roboto, sans-serif", opacity: 0.72 }}>{item.links ?? 0}</Text>
              </View>
              {openEditor ? (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <input
                    aria-label="Название проекта"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      height: type.body + 16,
                      padding: "0 8px",
                      color: colors.text,
                      background: colors.background,
                      border: `1px solid ${colors.outline}`,
                      borderRadius: 8,
                      fontFamily: "Roboto, sans-serif",
                      fontSize: type.body,
                    }}
                  />
                  {formError ? <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>{formError}</Text> : null}
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Pressable accessibilityRole="button" accessibilityLabel="Удалить" disabled={busy} onPress={() => void remove()} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <span className="material-symbols-outlined" aria-hidden style={{ color: colors.danger, fontSize: 20 }}>delete</span>
                      <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>Удалить</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={{ backgroundColor: colors.save, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
                      <Text style={{ color: colors.onSave, fontFamily: "Roboto, sans-serif" }}>Сохранить</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
