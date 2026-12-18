// Group collinear wires by layer and track. Sweep endpoints so a partially
// shared span remains gray even if the two routers split it differently.
function wireDiff(current, reference) {
  const lines = new Map(),
    result = { shared: [], current: [], reference: [] };
  const diagonals = [new Map(), new Map()];
  for (const [side, segments] of [current, reference].entries()) {
    for (const s of segments) {
      const [layer, x, y, X, Y] = s;
      if (x !== X && y !== Y) {
        diagonals[side].set(JSON.stringify(s), s);
        continue;
      }
      const vertical = x === X,
        track = vertical ? x : y;
      const id = JSON.stringify([layer, vertical, track]);
      if (!lines.has(id)) lines.set(id, { layer, vertical, track, events: [] });
      const { events } = lines.get(id);
      const from = vertical ? y : x,
        to = vertical ? Y : X;
      events.push(
        [Math.min(from, to), side, 1],
        [Math.max(from, to), side, -1],
      );
    }
  }
  for (const { layer, vertical, track, events } of lines.values()) {
    const count = [0, 0];
    let start;
    for (const [end, side, delta] of events.sort((a, b) => a[0] - b[0])) {
      if (start < end && (count[0] || count[1])) {
        const group = count[0]
          ? count[1]
            ? "shared"
            : "current"
          : "reference";
        result[group].push(
          vertical
            ? [layer, track, start, track, end]
            : [layer, start, track, end, track],
        );
      }
      count[side] += delta;
      start = end;
    }
  }
  for (const [key, s] of diagonals[0])
    result[diagonals[1].has(key) ? "shared" : "current"].push(s);
  for (const [key, s] of diagonals[1])
    if (!diagonals[0].has(key)) result.reference.push(s);
  return result;
}
if (typeof module !== "undefined") module.exports = { wireDiff };
