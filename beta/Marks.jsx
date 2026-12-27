import React from "react";
export function Mark({ status, children }) {
  const tone =
    {
      confirmed: "green",
      registered: "green",
      free: "green",
      yes: "green",
      selected: "blue",
      pending: "amber",
      limited: "amber",
      unknown: "amber",
      declined: "red",
      rejected: "red",
      cancelled: "red",
      full: "red",
    }[status] || "grey";
  return <span className={"status-mark tone-" + tone}>{children}</span>;
}
export function Capacity({ free, children }) {
  if (free == null) return children || null;
  return (
    <Mark status={free <= 0 ? "full" : free === 1 ? "limited" : "free"}>
      {children ||
        (free <= 0
          ? "Fyldt"
          : free === 1
            ? "1 ledig plads"
            : free + " ledige pladser")}
    </Mark>
  );
}
