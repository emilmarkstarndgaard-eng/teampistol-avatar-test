import { Capacity } from "./Marks";
import Schedule from "./Schedule";
import { zoneLabel } from "./acceptance.mjs";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  activityDateOptions,
  activityDateKey,
  localTravelInstant,
  DANISH_ZONE,
} from "../activity-dates";
import { formatDate, formatDateTime } from "../display-dates";
import { Action, Field, Load, rpc, options } from "./Controls";
import Documents from "./Documents";
const transportModes = [
  ["car", "Bil"],
  ["bus", "Bus"],
  ["train", "Tog"],
  ["flight", "Fly"],
  ["ferry", "Færge"],
];
const zoneLabels = new Map([
  ["Europe/Copenhagen", "Danmark · København"],
  ["Europe/London", "Storbritannien · London"],
  ["Europe/Paris", "Frankrig · Paris"],
  ["Europe/Berlin", "Tyskland · Berlin"],
  ["Europe/Oslo", "Norge · Oslo"],
  ["Europe/Stockholm", "Sverige · Stockholm"],
  ["Europe/Helsinki", "Finland · Helsinki"],
  ["Atlantic/Reykjavik", "Island · Reykjavik"],
  ["America/New_York", "USA · New York"],
  ["Asia/Tokyo", "Japan · Tokyo"],
  ["UTC", "UTC"],
]);
function Remove({ label = "Slet", run, ask = "Vil du slette dette punkt?" }) {
  return <Action {...{ label, run, ask }} done="Fjernet." />;
}
const notes = (
  <Field label="Bemærkning" name="notes" optional type="textarea" />
);
function Travel({ call, dates }) {
  const [arrival, set] = useState(null);
  const zones = [
    ...zoneLabels,
    ...(Intl.supportedValuesOf?.("timeZone") || [])
      .filter((z) => !zoneLabels.has(z))
      .map((z) => [z, z.replaceAll("_", " ")]),
  ];
  return (
    <Action
      label="Tilføj rejseetape"
      reset
      after={() => set(null)}
      run={({ values: v }) => {
        if (
          localTravelInstant(v.date, v.start, v.dtz) == null ||
          ((v.adate || v.atime) &&
            localTravelInstant(v.adate, v.atime, v.atz) == null)
        )
          throw Error("Kontrollér dato, klokkeslæt og tidszone.");
        return call("save_event_travel_leg_with_timezones", {
          p_transport_mode: v.mode,
          p_departure_date: v.date,
          p_departure_time: v.start,
          p_departure_timezone: v.dtz,
          p_origin: v.from,
          p_destination: v.to,
          p_arrival_date: v.adate || null,
          p_arrival_time: v.atime || null,
          p_arrival_timezone: v.atz,
          p_notes: v.notes || null,
          p_visibility: "group",
        });
      }}
    >
      <Field
        name="mode"
        label="Transportmiddel"
        choices={transportModes}
        value="train"
      />
      <Field name="from" label="Afgangssted" />
      <Field name="to" label="Destination" />
      <div
        className="grid gap-3 sm:grid-cols-2"
        onChange={(e) => {
          const f = e.target.form.elements;
          set(
            zoneLabel(f.atz.value, DANISH_ZONE)
              ? localTravelInstant(f.adate.value, f.atime.value, f.atz.value)
              : null,
          );
        }}
      >
        <Field name="date" label="Afgangsdato" choices={dates} />
        <Field name="start" label="Afgangstid" type="clock" />
        <Field
          name="dtz"
          label="Afgangstidszone"
          choices={zones}
          value={DANISH_ZONE}
        />
        <Field
          name="adate"
          label="Ankomstdato"
          choices={[["", "Vælg dato"], ...dates]}
          optional
        />
        <Field name="atime" label="Ankomsttid" type="clock" optional />
        <Field
          name="atz"
          label="Ankomsttidszone"
          choices={zones}
          value={DANISH_ZONE}
        />
      </div>
      {arrival != null && (
        <p>
          Dansk ankomsttid · {formatDateTime(new Date(arrival).toISOString())}
        </p>
      )}
      {notes}
    </Action>
  );
}
function RoomFields({ room = {} }) {
  return (
    <>
      <Field
        label="Værelsesnummer"
        name="num"
        optional
        value={room.room_number}
      />
      <Field
        name="capacity"
        type="number"
        label="Antal pladser"
        min="1"
        max="20"
        value={room.capacity ?? 2}
      />
    </>
  );
}
function Hotel({ h = {}, call, db }) {
  const id = h.accommodation_id;
  return (
    <details>
      <summary>
        {id
          ? h.accommodation_name + " · " + h.room_count + " værelser"
          : "Tilføj overnatningssted"}
      </summary>
      {!id && <p>Gem stedet, før du tilføjer værelser.</p>}
      <details open={!id}>
        <summary>{id ? "Ret sted" : "Oplysninger"}</summary>
        <Action
          label="Gem sted"
          reset={!id}
          run={({ values: v }) =>
            call("save_event_accommodation", {
              ...(id ? { p_accommodation_id: id } : {}),
              p_name: v.name,
              p_address: v.address || null,
              p_website: v.url || null,
              p_notes: v.notes || null,
            })
          }
        >
          <Field label="Navn" name="name" value={h.accommodation_name} />
          <Field label="Adresse" name="address" optional value={h.address} />
          <Field
            label="Hjemmeside"
            name="url"
            type="url"
            optional
            value={h.website}
          />
          <Field name="notes" label="Bemærkning" optional value={h.notes} />
        </Action>
        {id && (
          <Remove
            ask={"Slet " + h.accommodation_name + "?"}
            run={() =>
              rpc(db, "delete_event_accommodation", { p_accommodation_id: id })
            }
          />
        )}
      </details>
      {id && (
        <details>
          <summary>Tilføj værelse</summary>
          <Action
            label="Opret værelse"
            reset
            run={({ values: v }) =>
              call("create_event_accommodation_room", {
                p_accommodation_id: id,
                p_capacity: +v.capacity,
                p_room_number: v.num || null,
                p_access_code: v.code || null,
              })
            }
          >
            <RoomFields />
            <Field name="code" type="password" label="Adgangskode" optional />
          </Action>
        </details>
      )}
    </details>
  );
}
function Room({ db, call, r, hotels, available, night }) {
  const [mode, set] = useState("keep"),
    [code, show] = useState(false);
  const args = { p_room_id: r.room_id },
    p_night_date = night;
  return (
    <details>
      <summary>
        Værelse {r.room_number || "uden nummer"} ·{" "}
        <Capacity free={r.capacity - r.occupied}>
          {r.occupied}/{r.capacity} pladser
        </Capacity>
      </summary>
      {r.is_my_room && (
        <>
          <button onClick={() => show(!code)}>
            {code ? "Skjul" : "Vis"} min kode
          </button>
          {code && (
            <Load
              keys={["my-room", r.room_id, night]}
              load={() => call("my_event_room_by_night", { p_night_date })}
            >
              {(rows) => <p>{rows[0]?.access_code || "Ingen kode"}</p>}
            </Load>
          )}
        </>
      )}
      {(r.athletes || []).map((a) => (
        <div key={a.person_id} className="event flex-wrap">
          {a.name}
          <Remove
            label="Fjern"
            ask={"Fjern " + a.name + " fra værelset denne nat?"}
            run={() =>
              call("remove_event_room_night", {
                p_night_date,
                p_person_id: a.person_id,
              })
            }
          />
        </div>
      ))}
      {available.length > 0 && r.occupied < r.capacity && (
        <Action
          label="Tildel plads"
          run={({ values: v }) =>
            rpc(db, "assign_event_room_night", {
              ...args,
              p_night_date,
              p_person_id: v.person,
            })
          }
        >
          <Field
            label="Skytte"
            name="person"
            choices={options(available, "person_id", "athlete_name")}
          />
        </Action>
      )}
      <details>
        <summary>Ret værelse</summary>
        <Action
          label="Gem værelse"
          ask="Gem ændringer for alle nætter?"
          run={async ({ values: v }) => {
            await rpc(db, "update_event_room_preserving_code", {
              ...args,
              p_capacity: +v.capacity,
              p_room_number: v.num || null,
              p_code_action: v.mode,
              p_new_code: v.mode === "replace" ? v.code : null,
            });
            if (v.hotel !== "keep")
              await rpc(db, "assign_room_to_accommodation", {
                ...args,
                p_accommodation_id: v.hotel || null,
              });
          }}
        >
          <RoomFields room={r} />
          <Field
            label="Overnatningssted"
            name="hotel"
            optional
            value="keep"
            choices={[
              ["keep", "Behold nuværende sted"],
              ["", "Uden sted"],
              ...options(hotels, "accommodation_id", "accommodation_name"),
            ]}
          />
          <Field
            name="mode"
            label="Kode"
            choices={[
              ["keep", "Behold"],
              ["clear", "Fjern"],
              ["replace", "Erstat"],
            ]}
            onChange={(e) => set(e.target.value)}
          />
          {mode === "replace" && (
            <Field name="code" label="Ny kode" type="password" />
          )}
        </Action>
        <Remove
          label="Slet værelse"
          ask="Slet værelse og alle tildelinger?"
          run={() => rpc(db, "delete_event_room", args)}
        />
      </details>
    </details>
  );
}
function Rooms({ db, call, dates, keys, hotels, book, choices }) {
  const [selected, set] = useState("");
  const nights = dates
    .slice(0, -1)
    .filter(([d]) => [...choices, ...book].some((r) => r.night_date === d));
  const night = nights.find(([d]) => d === selected)?.[0] || nights[0]?.[0];
  if (!night) return <p>Ingen aktive overnatningsnætter.</p>;
  return (
    <>
      <Field
        label="Vælg nat"
        choices={nights}
        value={night}
        onChange={(e) => set(e.target.value)}
      />
      <Load
        keys={[...keys, night]}
        load={() => call("list_event_rooms_by_night", { p_night_date: night })}
      >
        {(rows) => {
          const used = new Set(
            rows.flatMap((r) => (r.athletes || []).map((a) => a.person_id)),
          );
          const available = book.filter(
            (r) =>
              r.night_date === night &&
              r.effective_response === "yes" &&
              !used.has(r.person_id),
          );
          return (
            <>
              <p>{available.length} mangler et værelse.</p>
              {rows.map((r) => (
                <Room
                  key={night + r.room_id}
                  {...{ r, available, night, call, hotels, db }}
                />
              ))}
            </>
          );
        }}
      </Load>
    </>
  );
}
export default function EditPractical({ db, sb, event: e, person }) {
  const id = e.id,
    dates = activityDateOptions(e),
    keys = ["practicalEdit", person, id];
  const call = (name, args) => rpc(db, name, { p_event_id: id, ...args });
  const section = (label, sources, render) => (
    <details className="panel">
      <summary>{label}</summary>
      <Load
        keys={[...keys, label]}
        load={() => Promise.all(sources.map((n) => call(n)))}
      >
        {render}
      </Load>
    </details>
  );
  const fallback = {
    date: activityDateKey(e.starts_at),
    time: new Date(e.starts_at).toLocaleTimeString("en-GB", {
      timeZone: DANISH_ZONE,
      hour: "2-digit",
      minute: "2-digit",
    }),
    place: e.location,
  };
  return (
    <div className="grid gap-4">
      <h1>Ret praktisk information</h1>
      {section("Mødetider", ["list_structured_practical_info"], ([rows]) =>
        [...rows.filter((x) => x.category === "meeting"), {}].map((r) => {
          const d = { ...fallback, ...r.details };
          return (
            <details key={r.id || "new"}>
              <summary>
                {r.id
                  ? formatDate(d.date) + " · " + d.time + " · " + d.place
                  : "Tilføj mødetid"}
              </summary>
              <Action
                label="Gem mødetid"
                reset={!r.id}
                run={({ values: v }) =>
                  r.id
                    ? call("update_structured_meeting", {
                        p_id: r.id,
                        p_date: v.date,
                        p_time: v.time,
                        p_place: v.place,
                        p_description: v.notes,
                      })
                    : call("save_structured_practical_info", {
                        p_details: {
                          date: v.date,
                          time: v.time,
                          place: v.place,
                        },
                        p_category: "meeting",
                        p_visibility: "group",
                        p_description: v.notes || null,
                      })
                }
              >
                <Field
                  label="Dato"
                  name="date"
                  choices={dates}
                  value={d.date}
                />
                <Field
                  name="time"
                  type="clock"
                  label="Tid"
                  value={d.time?.slice(0, 5)}
                />
                <Field label="Mødested" name="place" value={d.place} />
                <Field
                  label="Bemærkning"
                  name="notes"
                  optional
                  value={r.description}
                />
              </Action>
              {r.id && (
                <Remove
                  run={() =>
                    rpc(db, "delete_structured_practical_info", { p_id: r.id })
                  }
                />
              )}
            </details>
          );
        }),
      )}
      {section(
        "Overnatning",
        ["list_event_accommodations", "coach_overnight_booking_details"],
        ([hotels, book]) => (
          <>
            {[...hotels, {}].map((h) => (
              <Hotel key={h.accommodation_id || "new"} {...{ h, call, db }} />
            ))}
            <Load
              keys={[...keys, "choices"]}
              load={() => call("my_overnight_choices").catch(() => [])}
            >
              {(choices) => (
                <Rooms {...{ keys, db, dates, call, choices, hotels, book }} />
              )}
            </Load>
            <Link
              className="more"
              to={"/aktiviteter?id=" + id + "&vis=bestilling"}
            >
              Bestillingsoversigt →
            </Link>
          </>
        ),
      )}
      {section("Rejse", ["list_event_travel_legs_with_timezones"], ([rows]) => (
        <>
          {rows.map((r) => (
            <details key={r.id}>
              <summary>
                {formatDate(r.departure_date)} · {r.origin} → {r.destination}
              </summary>
              <p>
                {r.departure_time?.slice(0, 5)}{" "}
                {zoneLabel(r.departure_timezone, DANISH_ZONE)} {r.notes}
              </p>
              <Remove
                run={() =>
                  rpc(db, "delete_event_travel_leg", { p_leg_id: r.id })
                }
              />
            </details>
          ))}
          <details>
            <summary>Tilføj rejse</summary>
            <Travel {...{ call, dates }} />
          </details>
          <Link
            className="more"
            to={"/aktiviteter?id=" + id + "&vis=transport"}
          >
            Transport →
          </Link>
        </>
      ))}
      {section(
        "Program",
        ["list_event_program_combined", "list_activity_sessions"],
        ([rows, sessions]) => {
          const free = sessions.filter(
            (s) => !rows.some((r) => r.session_id === s.session_id),
          );
          return (
            <>
              <Schedule rows={rows}>
                {(r) => (
                  <details>
                    <summary>Handlinger</summary>
                    <Remove
                      label="Fjern fra program"
                      run={() =>
                        r.source_type === "manual"
                          ? rpc(db, "delete_event_program_item", {
                              p_item_id: r.item_id,
                            })
                          : call("remove_session_from_program", {
                              p_session_id: r.session_id,
                            })
                      }
                    />
                  </details>
                )}
              </Schedule>
              {free.length > 0 && (
                <Action
                  label="Tilføj til programmet"
                  run={({ values: v }) =>
                    call("add_session_to_program", { p_session_id: v.id })
                  }
                >
                  <Field
                    name="id"
                    label="Eksisterende aktivitetspas"
                    choices={options(free, "session_id", (s) =>
                      [
                        formatDate(s.session_date),
                        s.starts_at?.slice(0, 5),
                        s.discipline_name || s.distance_m + " m",
                        s.label,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    )}
                  />
                </Action>
              )}
              <details>
                <summary>Nyt programpunkt</summary>
                <Action
                  label="Gem programpunkt"
                  reset
                  run={({ values: v }) =>
                    call("save_event_program_item", {
                      p_program_date: v.date,
                      p_starts_at: v.start,
                      p_ends_at: v.end || null,
                      p_title: v.title,
                      p_location: v.place || null,
                      p_description: v.notes || null,
                      p_visibility: "group",
                    })
                  }
                >
                  <Field label="Dato" name="date" choices={dates} />
                  <Field name="start" label="Start" type="clock" />
                  <Field name="end" label="Slut" type="clock" optional />
                  <Field label="Titel" name="title" />
                  <Field label="Sted" name="place" optional />
                  {notes}
                </Action>
              </details>
            </>
          );
        },
      )}
      <details className="panel">
        <summary>Dokumenter</summary>
        <Documents {...{ db, sb, id, person }} coach practical />
      </details>
      <Link className="more" to={"/aktiviteter?id=" + id + "&vis=hjaelpere"}>
        Administrér hjælpere →
      </Link>
    </div>
  );
}
