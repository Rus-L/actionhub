const TITLE_LIMIT = 500;
const TEXT_LIMIT = 8000;

export function pageTask(title, url) {
  const name = (title || "").trim() || url;
  return {
    title: name.slice(0, TITLE_LIMIT),
    links: [url],
    priority: 3,
    status: "todo",
  };
}

export function selectionTask(text, url) {
  const body = text.trim().slice(0, TEXT_LIMIT);
  const first = body.split("\n")[0].trim();
  return {
    title: (first || "Выделенный текст").slice(0, TITLE_LIMIT),
    description: body,
    links: url ? [url] : [],
    priority: 3,
    status: "todo",
  };
}
