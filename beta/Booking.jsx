import { Mark } from "./Marks";
import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { activityDates } from "../activity-dates";
import { formatDate } from "../display-dates";
import { read, Feedback } from "./Tools";
const types = [
  ["yes", "Fælles overnatning", "staying_together"],
  ["no", "Egen overnatning", "staying_independently"],
  ["unknown", "Mangler svar", "unanswered"],
];
export default function Booking({ event, person, db }) {
  const [date, choose] = useState(null);
  const [filter, set] = useState(null);
  const [search, find] = useState("");
  const q = useQuery({
    queryKey: ["booking", event.id, person],
    staleTime: 0,
    queryFn: async () => {
      const [nights, people] = await Promise.all(
        [
          "coach_overnight_booking_overview",
          "coach_overnight_booking_details",
        ].map((name) => read(db.rpc(name, { p_event_id: event.id }))),
      );
      const available = activityDates(event).slice(0, -1);
      return {
        nights: nights
          .filter((n) => available.includes(n.night_date))
          .sort((a, b) => a.night_date.localeCompare(b.night_date)),
        people,
      };
    },
  });
  const change = useMutation({
    mutationFn: (args) => read(db.rpc("set_overnight_override", args)),
    onSuccess: () => q.refetch(),
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const { nights, people } = q.data;
  const night = nights.find((n) => n.night_date === date) || nights[0];
  if (!night)
    return (
      <section className="panel">
        <h1>Bestillingsoversigt</h1>
        <p>Der er endnu ingen fælles overnatning for aktiviteten.</p>
      </section>
    );
  const rows = people.filter(
    (p) =>
      p.night_date === night.night_date &&
      p.athlete_name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const groups = types
    .filter(([key]) => !filter || filter === key)
    .map(([key, title]) => [
      title,
      rows.filter(
        (p) =>
          (["yes", "no"].includes(p.effective_response)
            ? p.effective_response
            : "unknown") === key,
      ),
    ]);
  return (
    <section className="panel grid gap-4">
      <div>
        <small>{event.title}</small>
        <h1>Bestillingsoversigt</h1>
      </div>
      <fieldset disabled={change.isPending} className="grid gap-4">
        <label>
          Overnatningsdato
          <select
            value={night.night_date}
            onChange={(e) => {
              choose(e.target.value);
              set(null);
              change.reset();
              find("");
            }}
          >
            {nights.map((n) => (
              <option key={n.night_date} value={n.night_date}>
                {formatDate(n.night_date)}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-2">
          {types.map(([key, title, field]) => (
            <button
              key={key}
              className="booking-count"
              aria-pressed={key === filter}
              onClick={() => set(filter === key ? null : key)}
            >
              {title}
              <b>
                <Mark status={key}>{night[field] || 0}</Mark>
              </b>
            </button>
          ))}
        </div>
        <input
          aria-label="Søg efter deltager"
          type="search"
          placeholder="Søg efter deltager"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        {change.isSuccess && <p role="status">Overnatning opdateret.</p>}
        {change.isError && (
          <p role="alert">
            Svaret kunne ikke gemmes. Kontrollér, at personen stadig deltager.
          </p>
        )}
        {!groups.some(([, members]) => members.length) && (
          <p>Ingen deltagere matcher dit valg.</p>
        )}
        {groups.map(
          ([title, members]) =>
            !!members.length && (
              <div key={title}>
                <h2>{title}</h2>
                {members.map((r) => (
                  <details
                    className="py-2 border-t border-slate-200"
                    key={r.person_id + night.night_date + r.response_source}
                  >
                    <summary>
                      {r.athlete_name}
                      {r.response_source === "coach_override" && (
                        <small>Ændret af træner</small>
                      )}
                    </summary>
                    <form
                      className="grid gap-3 w-full"
                      onSubmit={(e) => {
                        e.preventDefault();
                        change.mutate({
                          p_event_id: event.id,
                          p_night_date: night.night_date,
                          p_person_id: r.person_id,
                          p_response: e.target.elements.choice.value || null,
                          p_reason: null,
                        });
                      }}
                    >
                      <label>
                        Overnatning
                        <select
                          name="choice"
                          defaultValue={
                            r.response_source === "coach_override"
                              ? r.effective_response
                              : ""
                          }
                        >
                          <option value="">Følg deltagerens svar</option>
                          <option value="yes">Fælles overnatning</option>
                          <option value="no">Egen overnatning</option>
                        </select>
                      </label>
                      <button>Gem svar</button>
                    </form>
                  </details>
                ))}
              </div>
            ),
        )}
      </fieldset>
    </section>
  );
}
