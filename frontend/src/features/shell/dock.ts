export function dockParent<T extends { isConnected: boolean }>(into: T | null, park: T | null): T | null {
  if (into?.isConnected) return into;
  return park;
}
