export const LABEL_PALETTE = [
  { id: "red", name: "Красный", bg: "#E53935", fg: "#FFFFFF" },
  { id: "rose", name: "Розовый", bg: "#D81B60", fg: "#FFFFFF" },
  { id: "magenta", name: "Маджента", bg: "#C2185B", fg: "#FFFFFF" },
  { id: "purple", name: "Пурпурный", bg: "#8E24AA", fg: "#FFFFFF" },
  { id: "violet", name: "Фиолетовый", bg: "#5E35B1", fg: "#FFFFFF" },
  { id: "indigo", name: "Индиго", bg: "#3949AB", fg: "#FFFFFF" },
  { id: "blue", name: "Синий", bg: "#1E88E5", fg: "#FFFFFF" },
  { id: "sky", name: "Голубой", bg: "#039BE5", fg: "#FFFFFF" },
  { id: "cyan", name: "Бирюзовый", bg: "#00ACC1", fg: "#FFFFFF" },
  { id: "teal", name: "Сине-зелёный", bg: "#00897B", fg: "#FFFFFF" },
  { id: "green", name: "Зелёный", bg: "#43A047", fg: "#FFFFFF" },
  { id: "lime", name: "Лайм", bg: "#C0CA33", fg: "#1A1A1A" },
  { id: "yellow", name: "Жёлтый", bg: "#FDD835", fg: "#1A1A1A" },
  { id: "amber", name: "Янтарный", bg: "#FFB300", fg: "#1A1A1A" },
  { id: "orange", name: "Оранжевый", bg: "#FB8C00", fg: "#1A1A1A" },
  { id: "brown", name: "Коричневый", bg: "#6D4C41", fg: "#FFFFFF" },
] as const;

export type LabelTone = { id?: string; name: string; color: string | null };

export function labelPaint(color: string | null | undefined): { bg: string; fg: string } | null {
  if (!color) return null;
  const row = LABEL_PALETTE.find((item) => item.id === color);
  return row ? { bg: row.bg, fg: row.fg } : null;
}

export function chipsOf(
  ids: readonly string[] | undefined,
  catalog: readonly { id: string; name: string; color: string | null }[],
): LabelTone[] {
  if (!ids?.length) return [];
  const byId = new Map(catalog.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ id: row.id, name: row.name, color: row.color }] : [];
  });
}

export function chipsFromNames(
  names: readonly string[],
  catalog: readonly { id?: string; name: string; color: string | null }[],
): LabelTone[] {
  return names.map((name) => {
    const found = catalog.find((row) => row.name.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"));
    return { id: found?.id, name: found?.name ?? name, color: found?.color ?? null };
  });
}
