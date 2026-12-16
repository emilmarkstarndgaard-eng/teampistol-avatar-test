import React, { useState } from "react";
import { CarFront, MapPin } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  activityDateKey,
  activityDateOptions,
  readDateTime,
  DANISH_ZONE,
} from "../activity-dates";
import { formatDateTime } from "../display-dates";
import { read, Feedback } from "./Tools";

function RideTime({ event, value, name, label, required = false }) {
  const time = value
    ? new Date(value).toLocaleTimeString("en-GB", {
        timeZone: DANISH_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : "";
  return (
    <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
      <label>
        {label}
        <select
          name={name}
          defaultValue={value ? activityDateKey(value) : ""}
          required={required}
        >
          <option value="">{required ? "Vælg dato" : "Ingen hjemrejse"}</option>
          {activityDateOptions(event).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        Dansk tid
        <input
          name={name + "Time"}
          defaultValue={time}
          placeholder="HH:MM"
          pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
          required={required}
        />
      </label>
    </div>
  );
}
function RideForm({ event, ride, act, cancel }) {
  const [error, setError] = useState("");
  function submit(e) {
    e.preventDefault();
    const f = e.currentTarget.elements;
    try {
      const departure = readDateTime(f.departure, f.departureTime);
      const back = readDateTime(f.back, f.backTime);
      if (back && back < departure)
        throw Error("Hjemrejsen skal ligge efter afgangen.");
      setError("");
      act(
        ride ? "update_my_ride" : "offer_event_ride",
        {
          ...(ride ? { p_offer_id: ride.offer_id } : { p_event_id: event.id }),
          p_departure: departure,
          p_return: back,
          p_place: f.place.value.trim(),
          p_seats: Number(f.seats.value),
          p_notes: f.notes.value.trim() || null,
        },
        "Kørslen er gemt.",
      );
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <form className="grid gap-3 w-full my-4" onSubmit={submit}>
      <label>
        Afgangssted
        <input
          name="place"
          required
          pattern=".*\S.*"
          defaultValue={ride?.departure_place}
        />
      </label>
      <RideTime
        event={event}
        name="departure"
        value={ride?.departure_at}
        label="Afgang"
        required
      />
      <RideTime
        event={event}
        name="back"
        value={ride?.return_at}
        label="Hjemrejse"
      />
      <label>
        Passagerpladser
        <input
          type="number"
          min={Math.max(1, ride?.booked || 0)}
          max="20"
          required
          name="seats"
          defaultValue={ride?.seats}
        />
      </label>
      <label>
        Bemærkning
        <input name="notes" defaultValue={ride?.notes} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button>Gem kørsel</button>
        <button type="button" className="outline-action" onClick={cancel}>
          Annuller
        </button>
      </div>
    </form>
  );
}
function Driver({ db, event, ride, act, needs, cancel, person }) {
  const id = ride.offer_id;
  const q = useQuery({
    queryKey: ["passengers", person, id],
    queryFn: () => read(db.rpc("my_ride_passengers", { p_offer_id: id })),
  });
  if (!q.data) return <Feedback query={q} />;
  return (
    <div className="grid gap-3 mt-4">
      <h2>Passagerer</h2>
      {q.data.map((p) => (
        <div key={p.person_id} className="event flex-wrap">
          <b>{p.display_name}</b>
          <button
            className="outline-action"
            onClick={() => {
              if (confirm("Fjern " + p.display_name + " fra bilen?"))
                act(
                  "leave_event_ride",
                  { p_offer_id: id, p_person_id: p.person_id },
                  "Passageren er fjernet.",
                );
            }}
          >
            Fjern
          </button>
        </div>
      ))}
      {ride.booked < ride.seats && (
        <form
          className="w-full grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              "reserve_event_ride",
              {
                p_offer_id: id,
                p_person_id: e.target.elements.passenger.value.trim(),
              },
              "Passageren er tilføjet.",
            );
          }}
        >
          <label>
            Vælg en passager eller skriv et Performio-id
            <input list="needs" name="passenger" required />
          </label>
          <datalist id="needs">
            {needs
              .filter(
                (n) =>
                  n.person_id &&
                  n.person_id !== person &&
                  !q.data.some((p) => p.person_id === n.person_id),
              )
              .map((n) => (
                <option key={n.person_id} value={n.person_id}>
                  {n.display_name}
                </option>
              ))}
          </datalist>
          <button>Tilføj passager</button>
        </form>
      )}
      <RideForm {...{ event, ride, act, cancel }} />
      <button
        className="danger-action"
        onClick={() => {
          if (
            confirm(
              "Aflys kørslen og alle reservationer? Passagererne får besked.",
            )
          )
            act("delete_my_ride", { p_offer_id: id }, "Kørslen er aflyst.");
        }}
      >
        Aflys kørsel
      </button>
    </div>
  );
}
export default function Transport({ db, event, person }) {
  const client = useQueryClient();
  const [panel, setPanel] = useState(null);
  const id = event.id;
  const rpc = (name) => read(db.rpc(name, { p_event_id: id }));
  const prefix = ["rides", person, id];
  const needs = useQuery({
    queryKey: [...prefix, "needs"],
    queryFn: () => rpc("event_transport_needs"),
    staleTime: 0,
  });
  const rides = useQuery({
    queryKey: [...prefix, "cars"],
    queryFn: async () => {
      const [offers, states, names] = await Promise.all(
        [
          "event_rides",
          "my_event_ride_status",
          "event_ride_passenger_names",
        ].map(rpc),
      );
      return offers.map((r) => ({
        ...r,
        ...states.find((s) => s.offer_id === r.offer_id),
        passengers: names
          .filter((n) => n.offer_id === r.offer_id)
          .map((n) => n.passenger_name),
      }));
    },
    staleTime: 0,
  });
  const mutation = useMutation({
    mutationFn: ({ name, args }) => read(db.rpc(name, args)),
    onSuccess: async () => {
      setPanel(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: prefix }),
        client.invalidateQueries({ queryKey: ["passengers", person] }),
      ]);
    },
  });
  const act = (name, args, message) => mutation.mutate({ name, args, message });
  const toggle = (value) => {
    mutation.reset();
    setPanel(panel === value ? null : value);
  };
  const mine = needs.data?.find((n) => n.person_id === person);
  const cancel = () => toggle(null);
  return (
    <fieldset disabled={mutation.isPending} className="grid gap-4 min-w-0">
      <div>
        <small>{event.title}</small>
        <h1>Transport</h1>
      </div>
      <section className="panel">
        <h2>
          Hvem mangler transport? {needs.data && "(" + needs.data.length + ")"}
        </h2>
        {!needs.data || needs.isError ? (
          <Feedback query={needs} />
        ) : (
          <>
            {!needs.data.length && <p>Ingen har meldt behov for transport.</p>}
            {needs.data.map((n) => (
              <div key={n.person_id || n.display_name} className="person">
                <b>{n.display_name}</b>
                {n.notes && <small>{n.notes}</small>}
              </div>
            ))}
            <button className="mt-4" onClick={() => toggle("need")}>
              {mine ? "Ret mit transportbehov" : "Jeg mangler transport"}
            </button>
            {panel === "need" && (
              <form
                className="grid gap-3 mt-4 w-full"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(
                    "set_my_transport_need",
                    {
                      p_event_id: id,
                      p_needed: true,
                      p_notes: e.target.elements.comment.value.trim() || null,
                    },
                    "Transportbehov gemt.",
                  );
                }}
              >
                <label>
                  Bemærkning
                  <input name="comment" defaultValue={mine?.notes} />
                </label>
                <button>Gem transportbehov</button>
                {mine && (
                  <button
                    type="button"
                    className="outline-action"
                    onClick={() =>
                      act(
                        "set_my_transport_need",
                        { p_event_id: id, p_needed: false, p_notes: null },
                        "Transportbehov fjernet.",
                      )
                    }
                  >
                    Jeg har fundet transport
                  </button>
                )}
              </form>
            )}
          </>
        )}
      </section>
      <div className="event flex-wrap">
        <h2>Registrerede biler</h2>
        <button onClick={() => toggle("new")}>
          <CarFront />
          Tilbyd kørsel
        </button>
      </div>
      {panel === "new" && (
        <section className="panel">
          <RideForm {...{ event, act, cancel }} />
        </section>
      )}
      {!rides.data || rides.isError ? (
        <Feedback query={rides} />
      ) : !rides.data.length ? (
        <p>Ingen registrerede biler endnu.</p>
      ) : (
        rides.data.map((r) => {
          const free = r.seats - r.booked;
          return (
            <article className="panel" key={r.offer_id}>
              <div className="person">
                <b>{r.driver_name}</b>
                <span>
                  {free === 1
                    ? "1 ledig plads"
                    : free > 0
                      ? free + " ledige pladser"
                      : "Fyldt"}
                </span>
              </div>
              <div className="flex gap-2">
                <MapPin size={20} />
                {r.departure_place}
              </div>
              <p>Afgang · {formatDateTime(r.departure_at)}</p>
              {r.return_at && <p>Hjemrejse · {formatDateTime(r.return_at)}</p>}
              {r.notes && <p>{r.notes}</p>}
              <p>Passagerer · {r.passengers.join(", ") || "Ingen endnu"}</p>
              <div className="mt-4">
                {r.is_driver ? (
                  <button onClick={() => toggle(r.offer_id)}>
                    Administrér bil
                  </button>
                ) : r.is_passenger ? (
                  <button
                    className="outline-action"
                    onClick={() =>
                      act(
                        "leave_event_ride",
                        { p_offer_id: r.offer_id },
                        "Pladsen er afmeldt.",
                      )
                    }
                  >
                    Afmeld min plads
                  </button>
                ) : (
                  free > 0 && (
                    <button
                      onClick={() =>
                        act(
                          "reserve_event_ride",
                          { p_offer_id: r.offer_id },
                          "Din plads er reserveret.",
                        )
                      }
                    >
                      Reservér plads
                    </button>
                  )
                )}
              </div>
              {panel === r.offer_id && r.is_driver && (
                <Driver
                  {...{
                    db,
                    event,
                    ride: r,
                    act,
                    needs: needs.data || [],
                    cancel,
                    person,
                  }}
                />
              )}
            </article>
          );
        })
      )}
      {!mutation.isIdle && (
        <div className="sticky bottom-3 meeting" role="status">
          {mutation.isPending
            ? "Gemmer…"
            : mutation.isError
              ? "Ændringen kunne ikke gemmes. Kontrollér oplysningerne og prøv igen."
              : mutation.variables.message}
        </div>
      )}
    </fieldset>
  );
}
