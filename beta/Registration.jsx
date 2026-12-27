import { Mark, Capacity } from "./Marks";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { activityDates } from "../activity-dates";
import { formatDate, formatDateTime } from "../display-dates";
import { read, Feedback } from "./Tools";

function useSection({ db, event, person }, ...names) {
  return useQuery({
    queryKey: ["registration", event.id, person, ...names],
    staleTime: 0,
    queryFn: () =>
      Promise.all(
        names.map((name) => read(db.rpc(name, { p_event_id: event.id }))),
      ),
  });
}
const first = (x) => (Array.isArray(x) ? x[0] : x);
function toggle(list, item) {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}
function Invitation(props) {
  const q = useSection(props, "event_preregistration_status");
  if (!q.data || q.isError) return <Feedback query={q} />;
  const item = q.data[0]?.find((r) => r.person_id === props.person);
  if (!item) return null;
  const pending = item.status === "pending";
  return (
    <section className="panel grid gap-3">
      <h2>Forhåndstilmelding</h2>
      <p>
        <Mark status={item.status}>
          {
            {
              pending: "Afventer dit svar",
              confirmed: "Bekræftet",
              declined: "Deltager ikke",
              expired: "Svarfrist udløbet",
            }[item.status]
          }
        </Mark>
        {pending &&
          item.reply_by &&
          " · Svar senest " + formatDateTime(item.reply_by)}
      </p>
      {pending && (
        <div className="flex flex-wrap gap-3">
          {[true, false].map((answer) => (
            <button
              key={String(answer)}
              className={answer ? "" : "outline-action"}
              onClick={() => {
                if (answer || confirm("Afvis tilmeldingen og frigiv pladsen?"))
                  props.act(
                    "reply_to_event_preregistration",
                    { p_accept: answer },
                    "Dit svar er gemt.",
                  );
              }}
            >
              {answer ? "Bekræft deltagelse" : "Deltager ikke"}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
function Coach(props) {
  const q = useSection(props, "my_coach_attendance");
  const [draft, set] = useState(null);
  if (!q.data || q.isError) return <Feedback query={q} />;
  const current = first(q.data[0]);
  const days = draft ?? current?.attendance_days ?? [];
  return (
    <details className="panel">
      <summary>
        Deltag som træner · {days.length} {days.length === 1 ? "dag" : "dage"}
      </summary>
      <p>Trænerdeltagelse og skyttetilmelding registreres hver for sig.</p>
      {activityDates(props.event).map((day) => (
        <label key={day} className="choice-row">
          <input
            type="checkbox"
            checked={days.includes(day)}
            onChange={() => set(toggle(days, day))}
          />
          {formatDate(day)}
        </label>
      ))}
      <div className="flex flex-wrap gap-3 mt-4">
        <button
          disabled={!days.length || !draft}
          onClick={() =>
            props.act(
              "set_my_coach_attendance",
              { p_days: [...days].sort() },
              "Trænerdeltagelsen er gemt.",
              () => set(null),
            )
          }
        >
          Gem trænerdage
        </button>
        {current?.is_registered && (
          <button
            className="outline-action"
            onClick={() => {
              if (confirm("Afmeld kun din trænerdeltagelse?"))
                props.act(
                  "cancel_my_coach_attendance",
                  {},
                  "Trænerdeltagelsen er afmeldt.",
                  () => set(null),
                );
            }}
          >
            Afmeld som træner
          </button>
        )}
      </div>
    </details>
  );
}
function Nights(props) {
  const q = useSection(props, "my_overnight_choices");
  if (!q.data || q.isError) return <Feedback query={q} />;
  const dates = activityDates(props.event).slice(0, -1);
  const nights = q.data[0]?.filter((n) => dates.includes(n.night_date));
  if (!nights?.length) return null;
  return (
    <section className="panel grid gap-4">
      <h2>Overnatning</h2>
      {nights.map((n) => {
        const required = n.accommodation_mode === "required";
        const expired =
          n.response_deadline && Date.parse(n.response_deadline) < Date.now();
        return (
          <div key={n.night_date} className="night">
            <b>{formatDate(n.night_date)} → næste dag</b>
            {required ? (
              <p>
                {n.my_response === "no"
                  ? "Undtaget af træner"
                  : "Obligatorisk fælles overnatning"}
              </p>
            ) : (
              <>
                <small>
                  <Mark status={n.my_response || "pending"}>
                    {n.my_response === "yes"
                      ? "Fælles overnatning"
                      : n.my_response === "no"
                        ? "Egen overnatning"
                        : "Mangler svar"}
                  </Mark>{" "}
                  {expired
                    ? "Svarfristen er udløbet"
                    : n.response_deadline
                      ? "Svar senest " + formatDateTime(n.response_deadline)
                      : ""}
                </small>
                <div className="flex flex-wrap gap-2 mt-2">
                  {["yes", "no"].map((value) => (
                    <button
                      key={value}
                      aria-pressed={n.my_response === value}
                      disabled={!!expired}
                      className={
                        n.my_response === value ? "" : "outline-action"
                      }
                      onClick={() => {
                        if (n.my_response !== value)
                          props.act(
                            "set_my_overnight_response",
                            { p_night_date: n.night_date, p_response: value },
                            "Overnatning gemt for " +
                              formatDate(n.night_date) +
                              ".",
                          );
                      }}
                    >
                      {value === "yes"
                        ? "Fælles overnatning"
                        : "Egen overnatning"}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
function Sessions(props) {
  const { event, act } = props;
  const q = useSection(
    props,
    "list_activity_sessions",
    "my_activity_session_ids",
    "my_event_registration",
    "my_session_waitlist",
    "registration_capacity_status",
  );
  const [draft, set] = useState(null);
  if (!q.data || q.isError) return <Feedback query={q} />;
  const [sessions, mine, registration, waitlist, snapshot] = q.data;
  const cap = first(snapshot);
  const current = first(registration)?.status || cap?.my_registration_status;
  const registered = current === "registered";
  const open = event.visibility === "open" && cap?.registration_open === true;
  const competition = event.event_type === "competition";
  const existing = mine.map((s) => s.session_id);
  const selected = draft ?? existing;
  const changed =
    selected.length !== existing.length ||
    selected.some((id) => !existing.includes(id));
  const info = new Map((cap?.sessions || []).map((s) => [s.session_id, s]));
  const groups = new Map();
  for (const s of sessions) {
    const key = competition
      ? s.discipline_name || s.discipline_code
      : formatDate(s.session_date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const blocked = selected.some(
    (id) =>
      !existing.includes(id) &&
      (info.get(id)?.can_register_directly === false || info.get(id)?.is_full),
  );
  function submit() {
    if (!selected.length && !confirm("Fjern alle valgte tider?")) return;
    act(
      registered
        ? "change_my_activity_sessions"
        : "register_event_with_sessions",
      { p_session_ids: selected },
      "Tilmeldingen er gemt.",
      () => set(null),
    );
  }
  return (
    <section className="panel grid gap-4">
      <div>
        <h2>{competition ? "Skydetider" : "Træninger"}</h2>
        <div className="meeting">
          {registered || current === "selected" ? (
            <Mark status={current}>
              {current === "selected" ? "Udtaget" : "Tilmeldt som skytte"}
            </Mark>
          ) : current === "waitlisted" ? (
            <Mark status={current}>Venteliste</Mark>
          ) : (
            ""
          )}{" "}
          <Capacity
            free={
              open && cap?.event_capacity != null
                ? cap.event_capacity - cap.event_occupied
                : null
            }
          >
            {!open
              ? "Tilmeldingen er lukket."
              : cap?.event_full
                ? "Alle pladser er optaget."
                : cap?.event_capacity != null
                  ? cap.event_occupied +
                    " af " +
                    cap.event_capacity +
                    " pladser er optaget."
                  : "Åben for tilmelding"}
          </Capacity>
        </div>
      </div>
      {!sessions.length && <p>Der er endnu ingen tider at vælge.</p>}
      {[...groups].map(([label, rows]) => (
        <div key={label}>
          <b>{label}</b>
          {rows.map((s) => {
            const id = s.session_id;
            const live = info.get(id);
            const full =
              live?.is_full ??
              (s.capacity != null && Number(s.registered) >= s.capacity);
            const waiting = waitlist.some((w) => w.session_id === id);
            const disabled =
              !open ||
              (!existing.includes(id) &&
                (full || live?.can_register_directly === false));
            return (
              <div key={id}>
                <label className="choice-row">
                  <input
                    type="checkbox"
                    disabled={(disabled && !selected.includes(id)) || !open}
                    checked={selected.includes(id)}
                    onChange={() => set(toggle(selected, id))}
                  />
                  <span>
                    {competition
                      ? formatDate(s.session_date)
                      : s.distance_m
                        ? s.distance_m + " m"
                        : "Træning"}{" "}
                    · {s.starts_at?.slice(0, 5) || "Tid ikke fastlagt"}
                    {s.ends_at && "–" + s.ends_at.slice(0, 5)}
                    {s.label && <small>{s.label}</small>}
                    <small>
                      <Capacity
                        free={
                          full
                            ? 0
                            : (live?.available ??
                              (s.capacity != null
                                ? s.capacity - s.registered
                                : null))
                        }
                      >
                        {full
                          ? "Fuldt booket"
                          : live?.available != null
                            ? live.available === 1
                              ? "1 ledig plads"
                              : live.available + " ledige pladser"
                            : s.capacity != null
                              ? s.registered +
                                " af " +
                                s.capacity +
                                " pladser optaget"
                              : ""}
                      </Capacity>
                    </small>
                  </span>
                </label>
                {waiting ? (
                  <button
                    className="outline-action"
                    onClick={() =>
                      act(
                        "leave_session_waitlist",
                        { p_session_id: id },
                        "Du er fjernet fra ventelisten.",
                      )
                    }
                  >
                    Forlad venteliste
                  </button>
                ) : (
                  open &&
                  full &&
                  registered &&
                  !existing.includes(id) && (
                    <button
                      className="outline-action"
                      onClick={() =>
                        act(
                          "request_session_waitlist",
                          { p_session_id: id },
                          "Du står nu på ventelisten.",
                        )
                      }
                    >
                      Skriv mig på venteliste
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      ))}
      {!!sessions.length && open && (
        <div className="flex items-center gap-3 flex-wrap">
          <button
            disabled={
              !changed ||
              blocked ||
              (!registered && !selected.length) ||
              q.isFetching
            }
            onClick={submit}
          >
            {registered ? "Gem ændringer" : "Bekræft tilmelding"} ·{" "}
            {selected.length} valgt
          </button>
          {changed && (
            <button className="outline-action" onClick={() => set(null)}>
              Nulstil valg
            </button>
          )}
        </div>
      )}
      {registered && (
        <details>
          <summary>Afmelding</summary>
          <button
            className="danger-action mt-3"
            onClick={() => {
              if (confirm("Afmeld dig som skytte fra denne aktivitet?"))
                act(
                  "cancel_my_event_registration",
                  {},
                  "Du er afmeldt som skytte.",
                  () => set(null),
                );
            }}
          >
            Afmeld som skytte
          </button>
        </details>
      )}
    </section>
  );
}
export default function Registration({ db, event, person, coach }) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ name, args }) =>
      read(
        db.rpc(
          name,
          name.endsWith("_session_waitlist")
            ? args
            : { p_event_id: event.id, ...args },
        ),
      ),
    onSuccess: async (_, action) => {
      action.done?.();
      await Promise.all(
        [
          "registration",
          "participants",
          "waiting",
          "sessionRoster",
          "upcoming",
          "inbox",
          "booking",
          "catalog",
          "practical",
        ].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const props = {
    db,
    event,
    person,
    act: (name, args, message, done) =>
      mutation.mutate({ name, args, message, done }),
  };
  return (
    <fieldset className="grid gap-4 min-w-0" disabled={mutation.isPending}>
      <div>
        <small>{event.title}</small>
        <h1>Tilmelding</h1>
      </div>
      <Invitation {...props} />
      {coach && <Coach {...props} />}
      <Sessions {...props} />
      <Nights {...props} />
      {!mutation.isIdle && (
        <div className="meeting sticky bottom-3" role="status">
          {mutation.isPending
            ? "Gemmer…"
            : mutation.isError
              ? "Ændringen kunne ikke gemmes. Kontrollér frist og ledige pladser, og prøv igen."
              : mutation.variables.message}
        </div>
      )}
    </fieldset>
  );
}
