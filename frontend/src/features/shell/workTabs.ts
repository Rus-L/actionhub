export type NoteTab = { kind: "note"; id: string; title: string; icon?: string | null };
export type StripTab = NoteTab | { kind: "draft"; title: string } | { kind: "board" };
export type TabKey = "calendar" | "draft" | "board" | string;

export function tabKey(tab: StripTab): string {
  if (tab.kind === "note") return tab.id;
  return tab.kind;
}

export function tabLabel(tab: StripTab): string {
  if (tab.kind === "note") return tab.title.trim() || "Заметка";
  if (tab.kind === "draft") return tab.title.trim() || "Новая заметка";
  return "Доска";
}

export function openNote(
  tabs: readonly StripTab[],
  id: string,
  title: string,
  icon?: string | null,
): { tabs: StripTab[]; active: string } {
  const label = title.trim() || "Заметка";
  const existing = tabs.find((tab) => tab.kind === "note" && tab.id === id);
  if (existing && existing.kind === "note") {
    return {
      tabs: tabs.map((tab) => (
        tab.kind === "note" && tab.id === id
          ? { ...tab, title: label, ...(icon !== undefined ? { icon } : {}) }
          : tab
      )),
      active: id,
    };
  }
  return { tabs: [...tabs, { kind: "note", id, title: label, ...(icon !== undefined ? { icon } : {}) }], active: id };
}

export function paintNotes(tabs: readonly StripTab[], icons: ReadonlyMap<string, string | null>): StripTab[] {
  let changed = false;
  const next = tabs.map((tab) => {
    if (tab.kind !== "note" || !icons.has(tab.id)) return tab;
    const icon = icons.get(tab.id) ?? null;
    if ((tab.icon ?? null) === icon) return tab;
    changed = true;
    return { ...tab, icon };
  });
  return changed ? next : [...tabs];
}

export function openDraft(tabs: readonly StripTab[]): { tabs: StripTab[]; active: "draft" } {
  if (tabs.some((tab) => tab.kind === "draft")) return { tabs: [...tabs], active: "draft" };
  return { tabs: [...tabs, { kind: "draft", title: "" }], active: "draft" };
}

export function bindDraft(tabs: readonly StripTab[], id: string, title: string): { tabs: StripTab[]; active: string } {
  const label = title.trim() || "Заметка";
  const note: NoteTab = { kind: "note", id, title: label };
  const withoutDraft = tabs.filter((tab) => tab.kind !== "draft");
  if (withoutDraft.some((tab) => tab.kind === "note" && tab.id === id)) {
    return {
      tabs: withoutDraft.map((tab) => (tab.kind === "note" && tab.id === id ? note : tab)),
      active: id,
    };
  }
  const at = tabs.findIndex((tab) => tab.kind === "draft");
  if (at < 0) return openNote(tabs, id, label);
  const next = tabs.slice();
  next[at] = note;
  return { tabs: next, active: id };
}

export function openBoard(tabs: readonly StripTab[]): { tabs: StripTab[]; active: "board" } {
  return { tabs: [{ kind: "board" }, ...tabs.filter((tab) => tab.kind !== "board")], active: "board" };
}

export function retitle(tabs: readonly StripTab[], id: string | null, title: string): StripTab[] {
  if (!id) return tabs.map((tab) => (tab.kind === "draft" ? { ...tab, title } : tab));
  const label = title.trim() || "Заметка";
  return tabs.map((tab) => (tab.kind === "note" && tab.id === id ? { ...tab, title: label } : tab));
}

export function closeOtherTabs(tabs: readonly StripTab[], key: string): { tabs: StripTab[]; active: string } {
  const next = tabs.filter((tab) => tab.kind === "board" || tabKey(tab) === key);
  if (key === "calendar") return { tabs: next, active: "calendar" };
  if (next.some((tab) => tabKey(tab) === key)) return { tabs: next, active: key };
  return { tabs: next, active: next.some((tab) => tab.kind === "board") ? "board" : "calendar" };
}

export function closeTab(tabs: readonly StripTab[], active: string, key: string): { tabs: StripTab[]; active: string } {
  if (key === "board") return { tabs: [...tabs], active };
  const index = tabs.findIndex((tab) => tabKey(tab) === key);
  if (index < 0) return { tabs: [...tabs], active };
  const next = tabs.filter((_, item) => item !== index);
  if (active !== key) return { tabs: next, active };
  const neighbor = next[index] ?? next[index - 1];
  return { tabs: next, active: neighbor ? tabKey(neighbor) : "calendar" };
}

export function savedTabs(tabs: readonly StripTab[]): { notes: NoteTab[]; board: boolean } {
  return {
    notes: tabs.filter((tab): tab is NoteTab => tab.kind === "note"),
    board: tabs.some((tab) => tab.kind === "board"),
  };
}
