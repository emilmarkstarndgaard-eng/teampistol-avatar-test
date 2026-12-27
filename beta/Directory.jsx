import React, { useState } from "react";
export default function Directory({ columns, rows, identify, cells, details }) {
  const [expanded, set] = useState(null);
  return (
    <table className="directory">
      <thead>
        <tr>
          {[...columns, ...(details ? ["Detaljer"] : [])].map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const id = identify(r),
            open = expanded === id;
          return (
            <React.Fragment key={id}>
              <tr>
                {cells(r).map((value, i) => (
                  <td key={columns[i]} data-label={columns[i]}>
                    {value || "–"}
                  </td>
                ))}
                {details && (
                  <td>
                    <button
                      className="outline-action"
                      aria-expanded={open}
                      aria-label={
                        (open ? "Luk" : "Vis") +
                        " detaljer for " +
                        (r.full_name || r.fullName)
                      }
                      onClick={() => set(open ? null : id)}
                    >
                      {open ? "Luk" : "Vis"}
                    </button>
                  </td>
                )}
              </tr>
              {details && open && (
                <tr>
                  <td colSpan={columns.length + 1} className="expanded">
                    {details(r)}
                  </td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
