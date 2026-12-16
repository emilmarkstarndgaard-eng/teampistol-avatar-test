import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { BedDouble, CalendarDays, MapPin, FileText, Bus } from "lucide-react";
import {
  activityDates,
  activityDateKey,
  localTravelInstant,
  DANISH_ZONE,
} from "../activity-dates";
import { formatDate, formatDateTime } from "../display-dates";
import { Feedback, read } from "./Tools";
import { moduleLink } from "./modules.mjs";

function Block({ title, icon: Icon, ctx, source, children, always }) {
  const { db, event, person } = ctx;
  const q = useQuery({
    queryKey: ["practical", event.id, person, source],
    queryFn: () => read(db.rpc(source, { p_event_id: event.id })),
  });
  if (q.data?.length === 0 && !always && !q.isError) return null;
  return (
    <section className="panel grid gap-3">
      <h2 className="flex items-center gap-2">
        <Icon size={21} />
        {title}
      </h2>
      {!q.data || q.isError ? <Feedback query={q} /> : children(q.data)}
    </section>
  );
}
function Meetings({ rows, event }) {
  const fallback = new Date(event.starts_at);
  const time = fallback.toLocaleTimeString("en-GB", {
    timeZone: DANISH_ZONE,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });
  const meetings = rows.filter((r) => r.category === "meeting");
  if (!meetings.length) meetings.push({});
  return meetings
    .map((r) => ({
      ...r,
      day: r.details?.date || activityDateKey(fallback),
      clock: r.details?.time?.slice(0, 5) || time,
    }))
    .sort((a, b) => (a.day + a.clock).localeCompare(b.day + b.clock))
    .map((r) => (
      <article className="meeting" key={r.id || "start"}>
        <b>
          {formatDate(r.day)} kl. {r.clock}
        </b>
        <div>{r.details?.place || event.location || "Sted ikke angivet"}</div>
        {r.details?.address && <p>{r.details.address}</p>}
        {r.description && <p>{r.description}</p>}
      </article>
    ));
}
function Rooms({ ctx, nights }) {
  const [chosen, set] = useState("");
  const night = nights.includes(chosen) ? chosen : nights[0];
  const { db, event, person } = ctx;
  const args = { p_event_id: event.id, p_night_date: night };
  const rooms = useQuery({
    queryKey: ["practical", event.id, person, "rooms", night],
    enabled: !!night,
    queryFn: () => read(db.rpc("list_event_rooms_by_night", args)),
  });
  const code = useMutation({
    mutationFn: () => read(db.rpc("my_event_room_by_night", args)),
  });
  if (!night) return null;
  return (
    <>
      <label>
        Vælg nat
        <select
          value={night}
          onChange={(e) => {
            code.reset();
            set(e.target.value);
          }}
        >
          {nights.map((day) => (
            <option value={day} key={day}>
              {formatDate(day)}
            </option>
          ))}
        </select>
      </label>
      {!rooms.data || rooms.isError ? (
        <Feedback query={rooms} />
      ) : !rooms.data.length ? (
        <p>Ingen værelser for denne nat.</p>
      ) : (
        rooms.data.map((r) => (
          <details
            key={r.room_id}
            className="py-2 border-t border-slate-200"
            onToggle={(e) => {
              if (r.is_my_room && !e.currentTarget.open) code.reset();
            }}
          >
            <summary>
              {r.is_my_room ? "Mit værelse" : "Værelse"}{" "}
              {r.room_number || "uden nummer"} · {r.occupied}/{r.capacity}
            </summary>
            <p>{(r.athletes || []).map((a) => a.name).join(" · ")}</p>
            {r.is_my_room && (
              <div className="mt-3">
                {code.isSuccess ? (
                  <>
                    <p>{code.data?.[0]?.access_code || "Ingen kode angivet"}</p>
                    <button onClick={() => code.reset()}>Skjul kode</button>
                  </>
                ) : (
                  <button
                    disabled={code.isPending}
                    onClick={() => code.mutate()}
                  >
                    Vis min kode
                  </button>
                )}
                {code.isError && <p role="alert">Koden kunne ikke hentes.</p>}
              </div>
            )}
          </details>
        ))
      )}
    </>
  );
}
function Hotel({ hotel }) {
  let link;
  try {
    const u = new URL(hotel.website);
    if (["https:", "http:"].includes(u.protocol)) link = u.href;
  } catch {}
  return (
    <article>
      <b>{hotel.accommodation_name}</b>
      <p>{hotel.address}</p>
      <p>{hotel.notes}</p>
      {link && (
        <a
          href={link}
          className="more"
          target="_blank"
          rel="noopener noreferrer"
        >
          Se overnatningsstedet ↗
        </a>
      )}
    </article>
  );
}
function Travel({ row: r }) {
  const modes = {
    car: "Bil",
    bus: "Bus",
    flight: "Fly",
    train: "Tog",
    ferry: "Færge",
  };
  const arrival = r.arrival_time?.slice(0, 5);
  let danish = null;
  if (
    arrival &&
    r.arrival_date &&
    r.arrival_timezone &&
    r.arrival_timezone !== DANISH_ZONE
  ) {
    try {
      danish = localTravelInstant(r.arrival_date, arrival, r.arrival_timezone);
    } catch {}
  }
  return (
    <article className="night">
      <b>
        {modes[r.transport_mode]} · {r.origin} → {r.destination}
      </b>
      <p>
        Afgang · {formatDate(r.departure_date)} kl.{" "}
        {r.departure_time?.slice(0, 5)} {r.departure_timezone}
      </p>
      {arrival && r.arrival_date && (
        <p>
          Ankomst · {formatDate(r.arrival_date)} kl. {arrival}{" "}
          {r.arrival_timezone}
        </p>
      )}
      {danish != null && <p>Dansk ankomsttid · {formatDateTime(danish)}</p>}
      {r.notes && <p>{r.notes}</p>}
    </article>
  );
}
function Pdf({ sb, row }) {
  const download = useMutation({
    mutationFn: async () => {
      const data = await read(
        sb.storage.from("tp-event-documents-dev").download(row.storage_path),
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(data);
      link.download = row.title + ".pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    },
  });
  return (
    <article className="person">
      <div>
        <b>{row.title}</b>
        <small>{row.description}</small>
      </div>
      <button disabled={download.isPending} onClick={() => download.mutate()}>
        Hent PDF
      </button>
      {download.isError && <p role="alert">Filen kunne ikke hentes.</p>}
    </article>
  );
}
export default function Practical(ctx) {
  const { event, coach, sb } = ctx;
  const dates = activityDates(event).slice(0, -1);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div>
          <small>{event.title}</small>
          <h1>Praktisk information</h1>
        </div>
        {coach && (
          <Link
            className="cta"
            to={moduleLink("praktisk", { id: event.id, ret: "1" })}
          >
            Ret information
          </Link>
        )}
      </div>
      <Block
        title="Mødetid"
        ctx={ctx}
        icon={MapPin}
        source="list_structured_practical_info"
        always
      >
        {(rows) => <Meetings rows={rows} event={event} />}
      </Block>
      <Block
        title="Program"
        ctx={ctx}
        icon={CalendarDays}
        source="list_event_program_combined"
      >
        {(rows) =>
          rows.map((r, i) => (
            <div key={i} className="night">
              <small>
                {formatDate(r.program_date)} {r.starts_at?.slice(0, 5)}
                {r.ends_at && "–" + r.ends_at.slice(0, 5)}
              </small>
              <b>{r.title}</b>
              <p>{r.location}</p>
              <p>{r.description}</p>
            </div>
          ))
        }
      </Block>
      <Block
        title="Rejse"
        ctx={ctx}
        icon={Bus}
        source="list_event_travel_legs_with_timezones"
      >
        {(rows) => rows.map((r) => <Travel key={r.id} row={r} />)}
      </Block>
      <Block
        title="Overnatning"
        ctx={ctx}
        icon={BedDouble}
        source="list_event_accommodations"
      >
        {(rows) =>
          rows.map((h) => <Hotel key={h.accommodation_id} hotel={h} />)
        }
      </Block>
      <Block
        title="Værelser"
        ctx={ctx}
        icon={BedDouble}
        source="my_overnight_choices"
      >
        {(rows) => (
          <Rooms
            ctx={ctx}
            nights={dates.filter((d) => rows.some((r) => r.night_date === d))}
          />
        )}
      </Block>
      <Block
        title="Dokumenter"
        ctx={ctx}
        icon={FileText}
        source="list_practical_documents"
      >
        {(rows) => rows.map((r) => <Pdf sb={sb} key={r.document_id} row={r} />)}
      </Block>
    </div>
  );
}
