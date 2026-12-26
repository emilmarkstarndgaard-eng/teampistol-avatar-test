export function matches(r, f) {
  const d = r.duration_minutes,
    t = r.shot_time?.slice(0, 5);
  if (
    (f.from && r.shot_date < f.from) ||
    (f.to && r.shot_date > f.to) ||
    (f.place && r.at_home !== (f.place === "home")) ||
    (f.kind && f.kind !== r.kind)
  )
    return false;
  if (
    f.time &&
    (!t ||
      (t < "05:00" || t >= "17:00"
        ? "evening"
        : t < "12:00"
          ? "morning"
          : "afternoon") !== f.time)
  )
    return false;
  if (!f.duration) return true;
  if (d == null) return false;
  if (f.duration === "short") return d < 50;
  if (f.duration === "medium") return d >= 50 && d <= 60;
  if (f.duration === "long") return d > 60;
  return (
    !!f.minutes &&
    (f.operator === "over" ? d > Number(f.minutes) : d < Number(f.minutes))
  );
}
export function trend(values) {
  const mid = (values.length - 1) / 2,
    mean = values.reduce((a, b) => a + b, 0) / values.length;
  const slope =
    values.reduce((s, v, i) => s + (i - mid) * v, 0) /
    values.reduce((s, _, i) => s + (i - mid) ** 2, 0);
  return [mean - mid * slope, mean + mid * slope];
}
