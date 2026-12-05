export type LaneRow<T> = { item: T; start: number; end: number; lane: number; lanes: number };

export function assignLanes<T>(rows: { item: T; start: number; end: number }[]): LaneRow<T>[] {
  const ordered = [...rows].sort((left, right) => left.start - right.start || left.end - right.end);
  const placed: LaneRow<T>[] = [];
  let index = 0;
  while (index < ordered.length) {
    const cluster = [ordered[index]];
    let clusterEnd = ordered[index].end;
    let next = index + 1;
    while (next < ordered.length && ordered[next].start < clusterEnd) {
      cluster.push(ordered[next]);
      clusterEnd = Math.max(clusterEnd, ordered[next].end);
      next += 1;
    }
    const laneEnds: number[] = [];
    const laid = cluster.map((row) => {
      let lane = laneEnds.findIndex((end) => end <= row.start);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(row.end);
      } else laneEnds[lane] = row.end;
      return { ...row, lane };
    });
    const lanes = laneEnds.length;
    for (const row of laid) placed.push({ ...row, lanes });
    index = next;
  }
  return placed;
}
