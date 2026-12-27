import React from "react";
import { formatDate } from "../display-dates";
import { programDays } from "./acceptance.mjs";
export default function Schedule({ rows, children }) {
  return programDays(rows).map(([date, items]) => (
    <section key={date} className="agenda">
      <h3>{formatDate(date)}</h3>
      {items.map((r, i) => (
        <article key={r.item_id || r.session_id || i}>
          <strong>
            {r.starts_at?.slice(0, 5) || "Tid aftales"}
            {r.ends_at && "–" + r.ends_at.slice(0, 5)}
          </strong>
          <div>
            <b>{r.title}</b>
            {r.location && <small>{r.location}</small>}
            {r.description && <p>{r.description}</p>}
            {children?.(r)}
          </div>
        </article>
      ))}
    </section>
  ));
}
