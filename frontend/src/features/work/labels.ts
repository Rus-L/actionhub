export function withoutLabel(value: string, name: string): string {
  const key = name.toLocaleLowerCase("ru");
  return labelTokens(value).filter((item) => item.toLocaleLowerCase("ru") !== key).join(" ");
}

export function labelTokens(value: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const part of value.split(" ")) {
    const name = part.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase("ru");
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function labelText(ids: readonly string[], labels: readonly { id: string; name: string }[]): string {
  return ids
    .map((id) => labels.find((item) => item.id === id)?.name)
    .filter((name): name is string => Boolean(name))
    .join(" ");
}

export function tokenAt(value: string, cursor: number): { start: number; end: number; text: string } {
  const point = Math.min(Math.max(cursor, 0), value.length);
  const start = value.lastIndexOf(" ", point - 1) + 1;
  const next = value.indexOf(" ", point);
  const end = next === -1 ? value.length : next;
  return { start, end, text: value.slice(start, end) };
}

export function replaceToken(value: string, start: number, end: number, name: string): { value: string; cursor: number } {
  const rest = value.slice(end);
  const tail = rest.startsWith(" ") ? rest : ` ${rest}`;
  return { value: `${value.slice(0, start)}${name}${tail}`, cursor: start + name.length + 1 };
}
