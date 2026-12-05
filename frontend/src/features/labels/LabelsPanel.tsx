import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import { deleteLabel, listLabels, updateLabel, type Label } from "../../api/work";
import type { Palette } from "../../theme/tokens";
import { fontScale } from "../../theme/tokens";
import { notifyWork, subscribeWork } from "../calendar/refresh";
import { confirmDelete } from "../work/confirmDelete";
import { labelPaint, LABEL_PALETTE } from "../work/labelColor";

export function LabelsPanel({ colors, fontSize }: { colors: Palette; fontSize: "small" | "medium" | "large" }) {
  const type = fontScale(fontSize);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () => {
      listLabels()
        .then((rows) => {
          if (!live) return;
          setLabels(rows);
          setError("");
          setLoading(false);
        })
        .catch((caught: unknown) => {
          if (!live) return;
          setError(caught instanceof ApiError ? caught.message : "Не удалось открыть метки");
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

  function open(item: Label) {
    setEditing(item.id);
    setName(item.name);
    setColor(item.color);
    setFormError("");
  }

  async function save() {
    if (!editing) return;
    const next = name.trim();
    if (!next) {
      setFormError("Название метки пустое");
      return;
    }
    setBusy(true);
    try {
      await updateLabel(editing, next, color);
      setEditing(null);
      setFormError("");
      notifyWork();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось сохранить метку");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    if (!(await confirmDelete("Удалить метку?"))) return;
    setBusy(true);
    try {
      await deleteLabel(editing);
      setEditing(null);
      setFormError("");
      notifyWork();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Не удалось удалить метку");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1 }}>
      <View style={{ padding: 12 }}>
        {loading ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Загрузка</Text> : null}
        {error ? <Text style={{ color: colors.danger, fontFamily: "Roboto, sans-serif" }}>{error}</Text> : null}
        {!loading && labels.length === 0 ? <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Меток нет</Text> : null}
        {labels.map((item) => {
          const paint = labelPaint(item.color);
          const openEditor = editing === item.id;
          return (
            <View key={item.id} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={item.name} onPress={() => open(item)}>
                  <span
                    className="label-chip"
                    style={{
                      fontSize: type.body,
                      lineHeight: `${type.body + 4}px`,
                      background: paint?.bg ?? "transparent",
                      color: paint?.fg ?? colors.text,
                      borderColor: paint ? "transparent" : colors.outline,
                    }}
                  >
                    {item.name}
                  </span>
                </Pressable>
                <Text style={{ color: colors.text, fontSize: type.caption, fontFamily: "Roboto, sans-serif", opacity: 0.72 }}>{item.uses}</Text>
              </View>
              {openEditor ? (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <input
                    aria-label="Название метки"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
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
                  <div className="label-swatches" aria-label="Цвет метки">
                    {LABEL_PALETTE.map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        className={color === swatch.id ? "label-swatch is-selected" : "label-swatch"}
                        aria-label={swatch.name}
                        aria-pressed={color === swatch.id}
                        onClick={() => setColor(swatch.id)}
                        style={{ background: swatch.bg, color: swatch.fg }}
                      >
                        a
                      </button>
                    ))}
                  </div>
                  <Pressable accessibilityRole="button" onPress={() => setColor(null)} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
                    <Text style={{ color: colors.text, fontFamily: "Roboto, sans-serif" }}>Цвет не выбран</Text>
                  </Pressable>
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
