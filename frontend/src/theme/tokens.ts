export const light = {
  background: "#ECEDEF",
  surface: "#F4F5F6",
  text: "#1A1C1E",
  outline: "#C4C7C9",
  frame: "#7D848A",
  button: "#2C2F33",
  onButton: "#F4F5F6",
  add: "#454C52",
  onAdd: "#F4F5F6",
  save: "#3E6F99",
  onSave: "#F4F5F6",
  danger: "#C62828",
  today: "#E4E6E8",
  work: "#F7F8F9",
  line: "#1A1C1E",
};

export const dark = {
  background: "#1C1E21",
  surface: "#2A2D31",
  text: "#E6E8EA",
  outline: "#3E4348",
  frame: "#6A727A",
  button: "#E6E8EA",
  onButton: "#1C1E21",
  add: "#C5CCD1",
  onAdd: "#1C1E21",
  save: "#9EC3E0",
  onSave: "#1C1E21",
  danger: "#C62828",
  today: "#32363B",
  work: "#2A2D31",
  line: "#E6E8EA",
};

export const priorityMark = { 1: "#C62828", 2: "#E07A3D", 3: "#8A8F94", 4: "#6E93B0" } as const;

export type Palette = typeof light;

export function palette(theme: "light" | "dark"): Palette {
  return theme === "dark" ? dark : light;
}

export function fontScale(size: "small" | "medium" | "large") {
  const delta = size === "small" ? -2 : size === "large" ? 2 : 0;
  return {
    title: 22 + delta,
    card: 16 + delta,
    body: 14 + delta,
    caption: Math.max(11, 12 + delta),
  };
}
