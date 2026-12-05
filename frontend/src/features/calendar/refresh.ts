const listeners = new Set<() => void>();

export function subscribeWork(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyWork(): void {
  listeners.forEach((listener) => listener());
}

export type TaskBlockFace = { id: string; startsAt: string; endsAt: string };

const faces = new Set<(next: TaskBlockFace | null) => void>();
let taskFace: TaskBlockFace | null = null;

export function previewTaskBlock(next: TaskBlockFace | null): void {
  taskFace = next;
  faces.forEach((listener) => listener(next));
}

export function subscribeTaskBlock(listener: (next: TaskBlockFace | null) => void): () => void {
  faces.add(listener);
  listener(taskFace);
  return () => {
    faces.delete(listener);
  };
}
