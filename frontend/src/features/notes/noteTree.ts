export type TreeNote = { id: string; title: string; parent_id?: string | null };

export type TreeNode<T> = { note: T; children: TreeNode<T>[] };

export function noteTree<T extends TreeNote>(notes: readonly T[]): TreeNode<T>[] {
  const ids = new Set(notes.map((note) => note.id));
  const byParent = new Map<string | null, T[]>();
  for (const note of notes) {
    const parent = note.parent_id && ids.has(note.parent_id) ? note.parent_id : null;
    const bucket = byParent.get(parent);
    if (bucket) bucket.push(note);
    else byParent.set(parent, [note]);
  }
  const title = (left: T, right: T) => left.title.localeCompare(right.title, "ru");
  const walk = (parent: string | null, seen: Set<string>): TreeNode<T>[] =>
    (byParent.get(parent) ?? [])
      .filter((note) => !seen.has(note.id))
      .sort(title)
      .map((note) => {
        const next = new Set(seen);
        next.add(note.id);
        return { note, children: walk(note.id, next) };
      });
  return walk(null, new Set());
}

export function noteAncestors<T extends TreeNote>(notes: readonly T[], id: string): string[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const chain: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id)?.parent_id ?? null;
  while (current && byId.has(current) && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = byId.get(current)?.parent_id ?? null;
  }
  return chain;
}
