const listeners = new Set<(objectId: string, name: string) => void>();

export function subscribeLabelDrop(listener: (objectId: string, name: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function signalLabelDrop(objectId: string, name: string): void {
  listeners.forEach((listener) => listener(objectId, name));
}
