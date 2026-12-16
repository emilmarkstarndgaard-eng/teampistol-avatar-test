import React, { useState } from "react";
import { formatDate } from "../display-dates";
const fmt = (n) => n.toLocaleString("da-DK", { maximumFractionDigits: 2 });
export default function Progress({ rows, totals }) {
  const [point, setPoint] = useState(null);
  const active = rows.findIndex((r) => r.id === point);
  const index = active < 0 ? 0 : active;
  const min = Math.min(...totals),
    max = Math.max(...totals);
  const x = (i) =>
    totals.length === 1 ? 260 : 470 - (420 * i) / (totals.length - 1);
  const y = (v) => (min === max ? 90 : 154 - (128 * (v - min)) / (max - min));
  const series = new Map();
  for (const r of rows)
    for (const item of r.result_series) {
      if (item.series_number == null) continue;
      const key = item.segment_id + "-" + item.series_number;
      if (!series.has(key))
        series.set(key, {
          segment: item.segment_id,
          num: item.series_number,
          values: [],
        });
      series.get(key).values.push(Number(item.score));
    }
  const sorted = [...series.values()].sort(
    (a, b) => a.segment - b.segment || a.num - b.num,
  );
  return (
    <>
      {totals.length > 1 && (
        <div>
          <h2>Resultatudvikling</h2>
          <svg
            role="img"
            aria-label="Udvikling fra ældste til nyeste resultat"
            viewBox="0 0 490 180"
            className="w-full max-h-72"
          >
            {(min === max ? [min] : [min, (min + max) / 2, max]).map((n) => (
              <g key={n}>
                <text x="0" y={y(n) + 5} fontSize="14" fill="#50697c">
                  {fmt(n)}
                </text>
                <line x1="50" y1={y(n)} x2="470" y2={y(n)} stroke="#dfe8ef" />
              </g>
            ))}
            <polyline
              stroke="#08736f"
              strokeWidth="3"
              fill="none"
              points={totals.map((v, i) => x(i) + "," + y(v)).join(" ")}
            />
            {totals.map((v, i) => (
              <g
                key={i}
                onClick={() => setPoint(rows[i].id)}
                style={{ cursor: "pointer" }}
              >
                <circle
                  cx={x(i)}
                  cy={y(v)}
                  r={index === i ? 7 : 4}
                  fill={index === i ? "#132f47" : "#08736f"}
                />
                <circle cx={x(i)} cy={y(v)} r="11" fill="transparent" />
              </g>
            ))}
          </svg>
          <div className="flex items-center justify-between gap-2">
            <button
              className="outline-action"
              aria-label="Ældre resultat"
              disabled={index >= rows.length - 1}
              onClick={() => setPoint(rows[index + 1].id)}
            >
              ←
            </button>
            <span aria-live="polite">
              {formatDate(rows[index].shot_date)} · <b>{fmt(totals[index])}</b>
            </span>
            <button
              className="outline-action"
              aria-label="Nyere resultat"
              disabled={!index}
              onClick={() => setPoint(rows[index - 1].id)}
            >
              →
            </button>
          </div>
        </div>
      )}
      {sorted.length > 0 && (
        <details>
          <summary>Gennemsnit pr. serie</summary>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
            {sorted.map((s, i) => (
              <div className="metric" key={i}>
                Serie {i + 1}
                <strong>
                  {fmt(s.values.reduce((a, b) => a + b, 0) / s.values.length)}
                </strong>
              </div>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
