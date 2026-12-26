import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { read, Feedback } from "./Tools";
import {
  activityDateKey,
  activityDateOptions,
  readDateTime,
  DANISH_ZONE,
} from "../activity-dates";
import { formatDateTime } from "../display-dates";
const rights = {
  can_view_participants: "Deltageroversigt",
  can_manage_rooms: "Værelser",
  can_manage_accommodation: "Overnatningssteder",
  can_manage_overnight: "Overnatning",
  can_manage_activities: "Aktiviteter og sessioner",
  can_manage_transport: "Transport og samkørsel",
};
function status(r) {
  return r.revoked_at
    ? "Tilbagekaldt"
    : r.valid_until && Date.parse(r.valid_until) <= Date.now()
      ? "Udløbet"
      : "Aktiv";
}
export default function Helpers({ event, person, coach, db }) {
  const [id, select] = useState("");
  const q = useQuery({
    queryKey: ["helpers", person, event.id, coach],
    queryFn: async () => {
      if (!coach && (await read(db.rpc("is_current_system_admin"))) !== true)
        return null;
      return read(db.rpc("event_helper_admin_list", { p_event_id: event.id }));
    },
  });
  const update = useMutation({
    mutationFn: async ({ grant, form }) => {
      if (grant)
        await read(db.rpc("revoke_event_helper_grant", { p_grant_id: grant }));
      else {
        const flags = Object.fromEntries(
          Object.keys(rights).map((k) => ["p_" + k, form[k].checked]),
        );
        if (!Object.values(flags).some(Boolean))
          throw Error("Vælg mindst én rettighed.");
        const until = readDateTime(form.day, form.clock);
        if (until && Date.parse(until) <= Date.now())
          throw Error("Udløb skal ligge i fremtiden.");
        await read(
          db.rpc("set_event_helper_grant", {
            ...flags,
            p_person_id: id,
            p_event_id: event.id,
            p_valid_until: until,
            p_note: form.note.value.trim() || null,
          }),
        );
      }
      select("");
      await q.refetch();
      return grant ? "Adgangen er tilbagekaldt." : "Hjælperadgangen er gemt.";
    },
  });
  if (q.isPending || q.isError) return <Feedback query={q} />;
  if (!q.data) return <p>Du har ikke adgang til at administrere hjælpere.</p>;
  const row = q.data.find((r) => r.person_id === id);
  const grants = q.data.filter((r) => r.grant_id);
  const until = row?.valid_until;
  const dates = activityDateOptions(event);
  const day = until ? activityDateKey(until) : "";
  return (
    <fieldset disabled={update.isPending} className="grid gap-4 min-w-0">
      <section className="panel grid gap-3">
        <h1>Aktivitetshjælpere</h1>
        <p>{event.title}</p>
        <label>
          Vælg hjælper
          <select
            value={id}
            onChange={(e) => {
              select(e.target.value);
              update.reset();
            }}
          >
            <option value="">Vælg person</option>
            {q.data.map((r) => (
              <option key={r.person_id} value={r.person_id}>
                {r.full_name}
                {r.grant_id ? " · " + status(r) : ""}
              </option>
            ))}
          </select>
        </label>
        {row && (
          <form
            key={id}
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate({ form: e.currentTarget.elements });
            }}
          >
            <h2>Rettigheder</h2>
            {Object.entries(rights).map(([k, label]) => (
              <label key={k} className="choice-row">
                <input type="checkbox" name={k} defaultChecked={!!row[k]} />
                {label}
              </label>
            ))}
            <label>
              Udløbsdato
              <select
                name="day"
                defaultValue={day}
                required={!!day && !dates.some(([d]) => d === day)}
              >
                <option value="">Ingen udløbsdato</option>
                {dates.map(([d, n]) => (
                  <option key={d} value={d}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Udløb i dansk tid
              <input
                name="clock"
                placeholder="HH:mm"
                defaultValue={
                  until
                    ? new Date(until).toLocaleTimeString("en-GB", {
                        timeZone: DANISH_ZONE,
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : ""
                }
              />
            </label>
            <label>
              Bemærkning
              <textarea name="note" defaultValue={row.note || ""} />
            </label>
            <div className="flex flex-wrap gap-3">
              <button>
                {row.grant_id && status(row) !== "Aktiv"
                  ? "Genaktivér adgang"
                  : "Gem adgang"}
              </button>
              <button
                type="button"
                className="outline-action"
                onClick={() => {
                  select("");
                  update.reset();
                }}
              >
                Annuller
              </button>
            </div>
          </form>
        )}
        {update.isError ? (
          <p role="alert">{update.error.message}</p>
        ) : (
          <p role="status">{update.isPending ? "Gemmer…" : update.data}</p>
        )}
      </section>
      <section className="panel grid gap-3">
        <h2>Adgange</h2>
        {!grants.length && <p>Der er endnu ingen hjælpere på aktiviteten.</p>}
        {grants.map((r) => (
          <details key={r.grant_id}>
            <summary>
              {r.full_name} · {status(r)}
            </summary>
            <p>
              {status(r) !== "Aktiv" ? "Tidligere rettigheder · " : ""}
              {Object.keys(rights)
                .filter((k) => r[k])
                .map((k) => rights[k])
                .join(", ")}
            </p>
            {r.valid_until && <p>Udløb · {formatDateTime(r.valid_until)}</p>}
            {r.revoked_at && (
              <p>Tilbagekaldt · {formatDateTime(r.revoked_at)}</p>
            )}
            <p>{r.note}</p>
            <div className="flex flex-wrap gap-3 mt-3">
              <button
                onClick={() => {
                  select(r.person_id);
                  update.reset();
                  window.scrollTo(0, 0);
                }}
              >
                Redigér
              </button>
              {status(r) === "Aktiv" && (
                <button
                  className="danger-action"
                  onClick={() => {
                    if (confirm("Tilbagekald adgang for " + r.full_name + "?"))
                      update.mutate({ grant: r.grant_id });
                  }}
                >
                  Tilbagekald adgang
                </button>
              )}
            </div>
          </details>
        ))}
      </section>
    </fieldset>
  );
}
