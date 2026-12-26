export function byPerson(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const id = row[key];
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return [...groups.values()];
}
export function distances(items) {
  const groups = new Map();
  for (const x of items.filter((x) => x.selectable)) {
    const d =
      Number(x.distance_m || x.name.match(/^\s*(\d+)\s*m\b/i)?.[1]) || Infinity;
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(x);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([d, items]) => [
      d === Infinity ? "Øvrige discipliner" : d + " m",
      items,
    ]);
}
const colors = ["#c83d42", "#259b63", "#273746"];
export function requirementRows(targets) {
  return targets.map((r, i) => {
    const duplicate = targets.some((x) => x.id !== r.id && x.name === r.name);
    const rank = [8, 15, 30].indexOf(r.reference_rank);
    return {
      ...r,
      detail: duplicate ? r.group_name || r.reference_competition : "",
      color: colors[rank < 0 ? i % 3 : rank],
    };
  });
}
