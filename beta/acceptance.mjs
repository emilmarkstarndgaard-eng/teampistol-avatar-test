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
    const rank = r.reference_rank ?? r.name?.match(/\btop\s+(8|15|30)\b/i)?.[1];
    return {
      ...r,
      detail: duplicate ? r.group_name || r.reference_competition : "",
      color:
        { 8: "#EF0000", 15: "#00B050", 30: "#000000" }[rank] ||
        r.color ||
        colors[i % 3],
    };
  });
}

export function participants(rows, pre) {
  const people = [...new Map(rows.map((r) => [r.id, r])).values()];
  const attending = people.filter(
    (r) => r.coach || !["cancelled", "waitlisted"].includes(r.status),
  );
  const ids = new Set(
    attending
      .filter((r) => r.shooter && ["registered", "selected"].includes(r.status))
      .map((r) => r.id),
  );
  const unresolved = pre.filter(
    (r) => ["pending", "declined"].includes(r.status) && !ids.has(r.person_id),
  );
  const pendingIds = new Set(unresolved.map((r) => r.person_id));
  return {
    active: attending,
    ordinary: people.filter((r) => r.coach || !pendingIds.has(r.id)),
    unresolved,
  };
}
export function rosterRows(rows) {
  return byPerson(rows, "athlete_id").map((memberships) => {
    const first = memberships[0];
    return {
      ...first,
      memberships,
      group_name: memberships.map((r) => r.group_name).join(", "),
      contact_email: memberships.find((r) => r.contact_email)?.contact_email,
      contact_phone: memberships.find((r) => r.contact_phone)?.contact_phone,
    };
  });
}
export function programDays(rows) {
  const days = new Map();
  for (const row of [...rows].sort(
    (a, b) =>
      a.program_date.localeCompare(b.program_date) ||
      (a.starts_at || "24").localeCompare(b.starts_at || "24"),
  )) {
    if (!days.has(row.program_date)) days.set(row.program_date, []);
    days.get(row.program_date).push(row);
  }
  return [...days];
}
export function zoneLabel(zone, display) {
  if (!zone) return "";
  const canonical = (timeZone) =>
    new Intl.DateTimeFormat("da-DK", { timeZone }).resolvedOptions().timeZone;
  try {
    return canonical(zone) === canonical(display) ? "" : zone;
  } catch {
    return zone;
  }
}
