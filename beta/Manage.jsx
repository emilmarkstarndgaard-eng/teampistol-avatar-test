import { ActivityCommunication } from "./Communication";
import { Mark, Capacity } from "./Marks";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  activityDateOptions,
  activityDateKey,
  readDateTime,
  localTravelInstant,
  DANISH_ZONE,
} from "../activity-dates";
import { formatDate, formatDateTime } from "../display-dates";
import { Action, Field, Load, rpc, options } from "./Controls";
import { read } from "./Tools";
const clock = (value) =>
  value
    ? new Date(value).toLocaleTimeString("en-GB", {
        timeZone: DANISH_ZONE,
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
function DateTime({ name, label, value, optional = false }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Field
        type="date"
        {...{ name, label, optional }}
        value={value ? activityDateKey(value) : ""}
      />
      <Field
        type="clock"
        optional={optional}
        name={name + "Time"}
        label="Dansk tid"
        value={clock(value)}
      />
    </div>
  );
}
const instant = (form, key) =>
  readDateTime(form.elements[key], form.elements[key + "Time"]);
function Basics({ e, call, location }) {
  const [move, set] = useState(null);
  return (
    <Action
      label={move ? "Bekræft flytning og gem" : "Gem grundoplysninger"}
      run={async ({ values: v, form }) => {
        const start = instant(form, "start"),
          end = instant(form, "end"),
          deadline = instant(form, "deadline");
        if (end <= start || (deadline && deadline > start))
          throw Error("Kontrollér start, slut og tilmeldingsfrist.");
        const dates = { p_starts_at: start, p_ends_at: end };
        if (
          Date.parse(start) !== Date.parse(e.starts_at) ||
          Date.parse(end) !== Date.parse(e.ends_at)
        ) {
          const affected = (
            await call("preview_event_date_change", dates)
          ).filter((x) => x.outside_new_period);
          if (
            affected.length &&
            (!move ||
              move.start !== start ||
              move.end !== end ||
              JSON.stringify(affected) !== JSON.stringify(move.rows))
          ) {
            set({ start, end, rows: affected });
            return false;
          }
          if (
            !confirm(
              "Gem datoer og flyt " + affected.length + " aktivitetspas?",
            )
          )
            return false;
          await call("update_event_dates_with_sessions", {
            ...dates,
            p_session_dates: Object.fromEntries(
              affected.map((x) => [x.session_id, v[x.session_id]]),
            ),
          });
        }
        await call("update_event_basics", {
          ...dates,
          p_title: v.title.trim(),
          p_description: v.description.trim() || null,
          p_deadline: deadline,
        });
        await call("save_event_location", {
          p_location: v.place.trim() || null,
        });
        set(null);
      }}
    >
      <Field label="Titel" name="title" value={e.title} />
      <Field label="Sted" name="place" optional value={location} />
      <Field
        label="Beskrivelse"
        name="description"
        type="textarea"
        optional
        value={e.description}
      />
      <div className="grid gap-2" onChange={() => set(null)}>
        <DateTime name="start" label="Start" value={e.starts_at} />
        <DateTime name="end" label="Slut" value={e.ends_at} />
      </div>
      <DateTime
        name="deadline"
        label="Tilmeldingsfrist"
        optional
        value={e.registration_deadline}
      />
      {move?.rows.map((r) => (
        <Field
          key={r.session_id}
          name={r.session_id}
          label={
            "Flyt " +
            (r.discipline_name || r.distance_m + " m") +
            " · " +
            formatDate(r.session_day) +
            " · " +
            r.signed_up +
            " tilmeldte"
          }
          choices={activityDateOptions({
            starts_at: move.start,
            ends_at: move.end,
          })}
        />
      ))}
    </Action>
  );
}
function Session({ db, e, disc, r = {}, call }) {
  const comp = e.event_type === "competition",
    id = r.session_id;
  return (
    <details>
      <summary>
        {id ? (
          <>
            {formatDate(r.session_date) +
              " · " +
              (r.discipline_name || r.discipline_code || r.distance_m + " m") +
              " · " +
              (r.starts_at?.slice(0, 5) || "Tid mangler") +
              " · "}
            <Capacity
              free={r.capacity == null ? null : r.capacity - r.registered}
            >
              {r.registered}/{r.capacity ?? "∞"}
            </Capacity>
          </>
        ) : (
          "Tilføj aktivitetspas"
        )}
      </summary>
      <Action
        label="Gem aktivitetspas"
        reset={!id}
        ask={
          id && "Gem ændringer? Det kan påvirke " + r.registered + " deltagere."
        }
        run={({ values: v }) => {
          if (
            Boolean(v.start) !== Boolean(v.end) ||
            (v.start && v.start >= v.end)
          )
            throw Error("Kontrollér tidsintervallet.");
          const args = {
            p_date: v.day,
            p_discipline: comp ? v.kind : null,
            p_distance: comp ? null : +v.kind,
            p_start: v.start || null,
            p_end: v.end || null,
            p_capacity: +v.capacity || null,
            p_label: v.note.trim() || null,
          };
          return id
            ? rpc(db, "manage_activity_session", {
                ...args,
                p_session_id: id,
                p_action: "updated",
              })
            : call("add_activity_session", args);
        }}
      >
        <Field
          label="Dato"
          name="day"
          choices={activityDateOptions(e)}
          value={r.session_date}
        />
        <Field
          label={comp ? "Disciplin" : "Afstand"}
          name="kind"
          choices={
            comp
              ? [["", "Vælg disciplin"], ...options(disc, "code", "name")]
              : [10, 25, 50].map((n) => [n, n + " m"])
          }
          value={comp ? r.discipline_code : r.distance_m}
        />
        <Field
          name="start"
          label="Start"
          type="clock"
          optional={!comp}
          value={r.starts_at?.slice(0, 5)}
        />
        <Field
          name="end"
          label="Slut"
          type="clock"
          optional={!comp}
          value={r.ends_at?.slice(0, 5)}
        />
        <Field
          name="capacity"
          type="number"
          label={id ? "Kapacitet (tom = uændret)" : "Maks. deltagere"}
          min={1}
          max={10000}
          optional
          value={r.capacity}
        />
        <Field
          name="note"
          label="Bemærkning"
          maxLength={200}
          optional
          value={r.label}
        />
      </Action>
      {id && (
        <Action
          label="Slet aktivitetspas"
          ask={
            "Slet passet? " + r.registered + " deltagere mister reservationen."
          }
          run={() =>
            rpc(db, "manage_activity_session", {
              p_session_id: id,
              p_action: "cancelled",
            })
          }
        />
      )}
    </details>
  );
}
function Nights({ call, e, data }) {
  const nights = activityDateOptions(e).slice(0, -1);
  return (
    <Action
      label="Gem overnatning"
      run={async ({ values: v, form }) => {
        const args = {
          p_new_mode: v.mode,
          p_new_nights: v.mode === "none" ? [] : nights.map(([k]) => k),
        };
        if (v.mode !== "none" && (!nights.length || nights.length > 60))
          throw Error("Vælg en periode med 1–60 nætter.");
        const affected = (
          await call("preview_overnight_settings_change", args)
        ).filter((r) => r.requires_review).length;
        if (
          affected &&
          !confirm(
            "Fortsæt med ændringer der påvirker " +
              affected +
              " værelsestildelinger?",
          )
        )
          return false;
        return call("apply_overnight_settings_change", {
          ...args,
          p_deadline: instant(form, "reply"),
          p_notes: v.notes,
          p_expected_affected: affected,
          p_confirm_affected: affected > 0,
        });
      }}
    >
      <Field
        label="Fælles overnatning"
        name="mode"
        value={data?.accommodation_mode}
        choices={[
          ["none", "Ingen"],
          ["optional", "Valgfri"],
          ["required", "Obligatorisk"],
        ]}
      />
      <p>{nights.map((x) => x[1]).join(" · ")}</p>
      <DateTime
        name="reply"
        label="Svarfrist"
        optional
        value={data?.response_deadline}
      />
      <Field name="notes" optional label="Bemærkninger" value={data?.notes} />
    </Action>
  );
}
function Pre({ e, call, roster, invites, participants }) {
  const busy = new Set(
    [
      ...invites.filter((x) => ["pending", "confirmed"].includes(x.status)),
      ...participants.filter((x) =>
        ["registered", "selected"].includes(x.shooter_registration_status),
      ),
    ].map((x) => x.person_id),
  );
  const people = roster.filter((x) => !busy.has(x.athlete_id));
  const day = new Date(activityDateKey(e.starts_at) + "T00:00:00Z"),
    dates = [];
  for (let n = 1; n <= 30; n++) {
    day.setUTCDate(day.getUTCDate() - 1);
    const ms = localTravelInstant(
      day.toISOString().slice(0, 10),
      clock(e.starts_at),
    );
    if (ms > Date.now())
      dates.push([
        new Date(ms).toISOString(),
        n +
          (n === 1 ? " dag" : " dage") +
          " før · " +
          formatDateTime(new Date(ms).toISOString()),
      ]);
  }
  return !dates.length || !people.length ? (
    <p>Ingen ledige svarfrister eller skytter.</p>
  ) : (
    <Action
      reset
      label="Forhåndstilmeld skytte"
      ask="Reservér pladsen og send en notifikation?"
      run={({ values: v }) =>
        call("coach_preregister_athlete", {
          p_person_id: v.person,
          p_reply_by: v.by,
        })
      }
    >
      <Field
        name="person"
        label="Skytte"
        choices={[
          ["", "Vælg skytte"],
          ...options(people, "athlete_id", "full_name"),
        ]}
      />
      <Field
        name="by"
        label="Svarfrist"
        choices={dates}
        value={
          dates.filter(([, label]) => parseInt(label) <= 7).at(-1)?.[0] ||
          dates[0][0]
        }
      />
    </Action>
  );
}
export default function Manage({ db, event, person }) {
  const id = event.id,
    call = (name, args) => rpc(db, name, { p_event_id: id, ...args });
  const load = (key, fn, render) => (
    <Load keys={["manage", id, person, key]} load={fn}>
      {render}
    </Load>
  );
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3">
        <h1>{event.title}</h1>
        {load(
          "state",
          async () =>
            read(
              db
                .from("events")
                .select("visibility,registration_status")
                .eq("id", id)
                .single(),
            ),
          (s) => {
            const draft = s.visibility === "draft",
              open = s.visibility === "open",
              active = open && s.registration_status === "open";
            return (
              <>
                <h2>
                  {draft
                    ? "Kladde"
                    : open
                      ? "Offentliggjort"
                      : s.visibility === "selected"
                        ? "Kun udtagne"
                        : "Lukket"}{" "}
                  · {active ? "Åben" : "Lukket"} for tilmelding
                </h2>
                {open && (
                  <Action
                    label={active ? "Luk tilmelding" : "Åbn tilmelding"}
                    ask={
                      active
                        ? "Luk for nye tilmeldinger og venteliste?"
                        : "Åbn for tilmeldinger?"
                    }
                    run={() =>
                      call("set_event_registration_status", {
                        p_status: active ? "closed" : "open",
                      })
                    }
                  />
                )}
                {(open || s.visibility === "selected") && (
                  <>
                    <ActivityCommunication call={call} />
                    <details>
                      <summary>Aflys aktivitet</summary>
                      <p>
                        Aflysning lukker aktiviteten og giver de berørte en
                        intern besked. Brug Luk tilmelding, hvis aktiviteten
                        stadig skal gennemføres.
                      </p>
                      <Action
                        label="Aflys aktivitet"
                        ask={
                          "Aflys " +
                          event.title +
                          " og giv deltagerne besked? Dette kan ikke fortrydes."
                        }
                        run={() => call("communication_cancel")}
                      />
                    </details>
                  </>
                )}
                {(draft || s.visibility === "selected") &&
                  load(
                    "selection",
                    () =>
                      Promise.all([
                        call("coach_event_selections"),
                        rpc(db, "my_coach_roster"),
                      ]),
                    ([rows, all]) => {
                      const candidates = all.filter(
                        (x) =>
                          x.group_id === event.group_id &&
                          !rows.some((r) => r.person_id === x.athlete_id),
                      );
                      const pending = rows.some((x) => !x.published);
                      return (
                        <>
                          {draft && !pending && (
                            <Action
                              label="Offentliggør aktivitet"
                              ask="Offentliggør aktiviteten med lukket tilmelding?"
                              run={() => call("publish_group_event")}
                            />
                          )}
                          <details open={pending}>
                            <summary>Udtagelser ({rows.length})</summary>
                            {rows.map((r) => (
                              <div
                                key={r.person_id}
                                className="event flex-wrap"
                              >
                                {r.full_name}
                                {r.published ? (
                                  <Mark status="selected">
                                    Udtaget · offentliggjort
                                  </Mark>
                                ) : (
                                  <Action
                                    label="Fjern fra kladde"
                                    ask={"Fjern " + r.full_name + "?"}
                                    run={() =>
                                      call("coach_remove_pending_selection", {
                                        p_athlete_id: r.person_id,
                                      })
                                    }
                                  />
                                )}
                              </div>
                            ))}
                            {candidates.length > 0 && (
                              <Action
                                label="Gem i kladde"
                                reset
                                run={({ values: v }) =>
                                  call("coach_select_athlete", {
                                    p_athlete_id: v.id,
                                  })
                                }
                              >
                                <Field
                                  label="Skytte"
                                  name="id"
                                  choices={[
                                    ["", "Vælg skytte"],
                                    ...options(
                                      candidates,
                                      "athlete_id",
                                      "full_name",
                                    ),
                                  ]}
                                />
                              </Action>
                            )}
                            {pending && (
                              <Action
                                label="Offentliggør udtagelser"
                                ask="Gør aktiviteten synlig for de udtagne?"
                                run={() => call("publish_event_selection")}
                              />
                            )}
                          </details>
                        </>
                      );
                    },
                  )}
                {open && Date.parse(event.starts_at) > Date.now() && (
                  <details>
                    <summary>Forhåndstilmelding</summary>
                    {load(
                      "pre",
                      () =>
                        Promise.all([
                          rpc(db, "my_coach_roster"),
                          call("event_preregistration_status"),
                          call("coach_event_all_participants"),
                        ]),
                      ([people, invites, participants]) => (
                        <Pre
                          e={event}
                          {...{ call, invites, participants }}
                          roster={people.filter(
                            (r) => r.group_id === event.group_id,
                          )}
                        />
                      ),
                    )}
                  </details>
                )}
              </>
            );
          },
        )}
      </section>
      <section className="panel grid gap-4">
        <details>
          <summary>Grundoplysninger og frister</summary>
          {load(
            "location",
            () => call("get_event_location"),
            (place) => (
              <Basics e={event} call={call} location={place} />
            ),
          )}
        </details>
        {["competition", "training", "camp"].includes(event.event_type) && (
          <details>
            <summary>Aktivitetspas og kapacitet</summary>
            {load(
              "sessions",
              () =>
                Promise.all([
                  call("list_activity_sessions"),
                  read(
                    db
                      .from("disciplines")
                      .select("code,name")
                      .eq("active", true)
                      .order("name"),
                  ),
                ]),
              ([rows, disc]) => (
                <>
                  {[...rows, {}].map((r) => (
                    <Session
                      key={r.session_id || "new"}
                      e={event}
                      {...{ db, r, call, disc }}
                    />
                  ))}
                </>
              ),
            )}
          </details>
        )}
        <details>
          <summary>Fælles overnatning</summary>
          {load(
            "nights",
            () => call("coach_overnight_settings_view"),
            (data) => (
              <Nights e={event} {...{ data, call }} />
            ),
          )}
        </details>
        {Object.entries({
          deltagere: "Deltagere og eksport",
          hold: "Hold",
          tilmelding: "Tilmelding og venteliste",
          praktisk: "Praktisk information",
          hjaelpere: "Hjælpere",
          bestilling: "Bestillingsoversigt",
        }).map(([v, n]) => (
          <Link
            className="more"
            key={v}
            to={"/aktiviteter?id=" + id + "&vis=" + v}
          >
            {n} →
          </Link>
        ))}
      </section>
    </div>
  );
}
