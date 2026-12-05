import { create } from "zustand";

type Section = "today" | "tasks" | "notes" | "labels" | "projects";
type Phone = "calendar" | Section;

type UiState = {
  section: Section;
  panelOpen: boolean;
  phone: Phone;
  weekAnchor: string | null;
  openSection: (section: Section) => void;
  closePanel: () => void;
  showCalendar: () => void;
  setWeekAnchor: (iso: string) => void;
};

export const useUi = create<UiState>((set) => ({
  section: "tasks",
  panelOpen: true,
  phone: "calendar",
  weekAnchor: null,
  openSection: (section) => set({ section, panelOpen: true, phone: section }),
  closePanel: () => set({ panelOpen: false }),
  showCalendar: () => set({ phone: "calendar" }),
  setWeekAnchor: (iso) => set({ weekAnchor: iso }),
}));
