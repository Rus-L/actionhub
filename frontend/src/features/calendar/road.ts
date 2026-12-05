/** Дорога кончается у буфера основного события или у его начала. */

export type RoadLayout = {
  roadStart: string;
  roadEnd: string;
  bufferEnd: string;
};

export function roadLayout(
  startsAt: string,
  mainBefore: number | null,
  travel: number | null,
): RoadLayout | null {
  if (travel == null || travel <= 0) return null;
  const start = Date.parse(startsAt);
  if (Number.isNaN(start)) return null;
  const bufferEnd = start - (mainBefore ?? 0) * 60_000;
  const roadStart = bufferEnd - travel * 60_000;
  return {
    roadStart: new Date(roadStart).toISOString(),
    roadEnd: new Date(bufferEnd).toISOString(),
    bufferEnd: new Date(bufferEnd).toISOString(),
  };
}
