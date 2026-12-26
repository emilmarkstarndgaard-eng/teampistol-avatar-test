import Manage from "./Manage";
import EditPractical from "./EditPractical";
import Helpers from "./Helpers";
import { downloadCSV } from "./csv";
import Registration from "./Registration";
import Practical from "./Practical";
import Booking from "./Booking";
import Transport from "./Transport";
import Documents from "./Documents";
import { moduleLink } from "./modules.mjs";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  MapPin,
  CalendarDays,
  ArrowUpRight,
  ChevronRight,
} from "lucide-react";
import { formatDate, formatDateTime } from "../display-dates";

const labels = {
  registered: "Tilmeldt",
  selected: "Udtaget",
  waitlisted: "Venteliste",
  cancelled: "Afmeldt",
  pending: "Afventer svar",
  confirmed: "Bekræftet",
  declined: "Deltager ikke",
  expired: "Svarfrist udløbet",
};
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
function Loading({ query }) {
  return query.isError ? (
    <section className="panel">
      <p role="alert">
        Oplysningerne kunne ikke hentes. Kontrollér din adgang eller prøv igen.
      </p>
      <button onClick={() => query.refetch()}>Prøv igen</button>
    </section>
  ) : (
    <p role="status">Henter oplysninger…</p>
  );
}
async function loadEvent(db, id, person) {
  const [event, members, roles] = await Promise.all([
    read(
      db
        .from("events")
        .select(
          "id,title,location,description,starts_at,ends_at,registration_deadline,group_id,event_type,visibility",
        )
        .eq("id", id)
        .single(),
    ),
    read(
      db
        .from("group_memberships")
        .select("group_id,status")
        .eq("person_id", person),
    ),
    read(
      db
        .from("group_role_grants")
        .select("group_id,role")
        .eq("person_id", person),
    ),
  ]);
  const coach =
    members.some(
      (m) => m.group_id === event.group_id && m.status === "active",
    ) &&
    roles.some(
      (r) =>
        r.group_id === event.group_id &&
        ["coach", "group_admin"].includes(r.role),
    );
  return { event, coach };
}
export default function Activity({
  db,
  id,
  person,
  list,
  meeting,
  sb,
  documents,
  transport,
  booking,
  editInfo,
  view,
}) {
  const query = useQuery({
    queryKey: ["activity", person, id],
    queryFn: () => loadEvent(db, id, person),
  });
  if (!query.data || query.isError) return <Loading query={query} />;
  const { event: e, coach } = query.data;
  const suffix = "?id=" + encodeURIComponent(id);
  const links = [
    ["Tilmelding", "tilmelding"],
    ["Transport", "transport"],
    ["Praktisk information", "praktisk"],
    ["Dokumenter", "dokumenter"],
  ];
  if (coach)
    links.push(
      ["Administrér aktivitet", "administrer"],
      ["Deltagere på aktivitetspas", "hold"],
      ["Aktivitetshjælpere", "hjaelpere"],
      ["Bestillingsoversigt", "bestilling"],
    );
  if (view === "hjaelpere")
    return <Helpers key={id} event={e} {...{ db, person, coach }} />;
  if (view === "administrer" || editInfo) {
    if (!coach)
      return <p>Du har ikke adgang til at redigere denne aktivitet.</p>;
    return editInfo ? (
      <EditPractical event={e} {...{ db, sb, person }} />
    ) : (
      <Manage event={e} {...{ db, person }} />
    );
  }
  if (view === "hold")
    return coach ? (
      <Sessions {...{ db, id, person }} />
    ) : (
      <p>Kun gruppens trænere har adgang til holdoversigten.</p>
    );
  if (view === "tilmelding")
    return <Registration event={e} {...{ db, person, coach }} />;
  if (view === "praktisk")
    return <Practical event={e} {...{ db, person, coach, sb }} />;
  if (booking)
    return coach ? (
      <Booking db={db} event={e} person={person} />
    ) : (
      <p>Du har ikke adgang til bestillingsoversigten.</p>
    );
  if (transport) return <Transport db={db} event={e} person={person} />;
  if (documents) return <Documents {...{ db, sb, id, person, coach }} />;
  if (list)
    return <Participants {...{ db, id, person, coach }} title={e.title} />;
  return (
    <div className="grid gap-5 md:grid-cols-[3fr_2fr]">
      <section className="panel grid gap-5 break-words">
        <h1>{e.title}</h1>
        <div className="flex gap-3">
          <CalendarDays className="shrink-0" />
          <div>
            <b>{formatDateTime(e.starts_at)}</b>
            <small>til {formatDateTime(e.ends_at)}</small>
          </div>
        </div>
        {e.location && (
          <div className="flex gap-3">
            <MapPin className="shrink-0" />
            {e.location}
          </div>
        )}
        {meeting && (
          <div className="meeting">
            {meeting.split("\n").map((line, i) => (
              <div key={i}>
                {line.replace(
                  /^Møde: (\d{4}-\d{2}-\d{2})/,
                  (_, day) => "Møde: " + formatDate(day),
                )}
              </div>
            ))}
          </div>
        )}
        {e.description && (
          <p className="whitespace-pre-line">{e.description}</p>
        )}
        {e.registration_deadline && (
          <div>
            <b>Tilmeldingsfrist</b>
            <p>{formatDateTime(e.registration_deadline)}</p>
          </div>
        )}
      </section>
      <aside className="panel">
        <Link className="cta" to={"/aktiviteter" + suffix + "&vis=deltagere"}>
          <Users />
          Deltagere
          <ChevronRight />
        </Link>
        {links.map(([name, url]) => (
          <Link
            key={url}
            className="event"
            to={
              url === "dokumenter"
                ? "/aktiviteter" + suffix + "&vis=dokumenter"
                : moduleLink(url, { id })
            }
          >
            {name}
            <ChevronRight size={17} />
          </Link>
        ))}
      </aside>
    </div>
  );
}
async function loadPeople(db, id, coach) {
  const rpc = (name) => read(db.rpc(name, { p_event_id: id }));
  const [visible, anonymous, all, pre] = await Promise.all([
    rpc("visible_participant_shooting_times"),
    rpc("event_anonymous_participant_count"),
    coach ? rpc("coach_event_all_participants") : null,
    coach ? rpc("event_preregistration_status") : [],
  ]);
  const times = new Map(visible.map((x) => [x.person_id, x.shooting_times]));
  const rows = (coach ? all : visible).map((r) => ({
    id: r.person_id,
    name: r.display_name,
    coach: coach && r.participates_as_coach,
    shooter: !coach || r.participates_as_shooter,
    status: coach ? r.shooter_registration_status : r.registration_status,
    days: [
      ...new Set([...(r.coach_days || []), ...(r.shooter_days || [])]),
    ].sort(),
    times: times.get(r.person_id) || [],
  }));
  return { rows, anonymous: Number(anonymous || 0), pre };
}
function Participants({ db, id, person, coach, title }) {
  const [search, setSearch] = useState("");
  const [filter, choose] = useState("all");
  const waiting = useQuery({
    queryKey: ["waiting", person, id],
    enabled: coach,
    staleTime: 0,
    queryFn: () => read(db.rpc("coach_shooting_waitlist", { p_event_id: id })),
  });
  const q = useQuery({
    queryKey: ["participants", person, id, coach],
    queryFn: () => loadPeople(db, id, coach),
    staleTime: 0,
  });
  if (!q.data || q.isError) return <Loading query={q} />;
  const { rows, anonymous, pre } = q.data;
  const active = rows.filter(
    (r) => r.coach || !["waitlisted", "cancelled"].includes(r.status),
  );
  const total = active.length + anonymous;
  const match = (name) =>
    String(name).toLowerCase().includes(search.trim().toLowerCase());
  const confirmed = new Set(
    pre.filter((r) => r.status === "confirmed").map((r) => r.person_id),
  );
  const filtered = rows.filter(
    (r) =>
      match(r.name) &&
      (filter === "all" ||
        (filter === "waitlisted" ? r.status === filter : r[filter])),
  );
  const others = filtered.filter((r) => !confirmed.has(r.id));
  const reserved = pre.filter(
    (r) =>
      match(r.full_name) &&
      (filter === "all" || filtered.some((x) => x.id === r.person_id)),
  );
  function download() {
    downloadCSV(
      [
        ["Navn", "Træner", "Skytte", "Status", "Dage", "Tider"],
        ...filtered.map((r) => [
          r.name,
          r.coach ? "Ja" : "Nej",
          r.shooter ? "Ja" : "Nej",
          labels[r.status] || "",
          r.days.map(formatDate).join(", "),
          r.times
            .map((t) =>
              [
                t.discipline_name,
                formatDate(t.session_date),
                t.starts_at?.slice(0, 5),
              ]
                .filter(Boolean)
                .join(" · "),
            )
            .join(", "),
        ]),
      ],
      "aktivitetsdeltagere.csv",
    );
  }
  function card(r, name, status, deadline) {
    return (
      <article className="person" key={r?.id || name}>
        <div>
          <b>{name}</b>
          {coach && r && (
            <small>
              {[r.coach && "Træner", r.shooter && "Skytte"]
                .filter(Boolean)
                .join(" og ")}
            </small>
          )}
          {deadline && <small>Svar senest {formatDateTime(deadline)}</small>}
          {r?.days.length > 0 && (
            <small>{r.days.map(formatDate).join(" · ")}</small>
          )}
          {r?.times.map((t, i) => (
            <small key={i}>
              {t.discipline_name || "Skydetid"} · {formatDate(t.session_date)}{" "}
              {t.starts_at?.slice(0, 5)}
            </small>
          ))}
        </div>
        {status && (
          <span className={status === "pending" ? "pending" : ""}>
            {labels[status] || "Ukendt status"}
          </span>
        )}
      </article>
    );
  }
  return (
    <section className="panel grid gap-4">
      <div>
        <small>{title}</small>
        <h1>
          {total} {total === 1 ? "deltager" : "deltagere"}
        </h1>
        {anonymous > 0 && <small>Heraf {anonymous} anonymiserede</small>}
      </div>
      {coach && (
        <div className="grid grid-cols-3 gap-2">
          {[
            ["Kun skytte", (r) => r.shooter && !r.coach],
            ["Kun træner", (r) => r.coach && !r.shooter],
            ["Begge roller", (r) => r.coach && r.shooter],
          ].map(([label, filter]) => (
            <div className="metric" key={label}>
              {label}
              <strong>{active.filter(filter).length}</strong>
            </div>
          ))}
        </div>
      )}
      {!!(pre.length + rows.length) && (
        <input
          type="search"
          aria-label="Søg efter navn"
          placeholder="Søg efter navn"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      {coach && (
        <>
          <div className="flex flex-wrap gap-3 items-center">
            <label className="flex-auto">
              Deltagere
              <select value={filter} onChange={(e) => choose(e.target.value)}>
                <option value="all">Alle</option>
                <option value="shooter">Skytter</option>
                <option value="coach">Trænere</option>
                <option value="waitlisted">Venteliste</option>
              </select>
            </label>
            <button disabled={!filtered.length} onClick={download}>
              Eksportér CSV ({filtered.length})
            </button>
          </div>
          <small>
            Eksporten indeholder de filtrerede deltagere. Ubesvarede
            invitationer medtages ikke.
          </small>
          {waiting.isError ? (
            <Loading query={waiting} />
          ) : (
            !!waiting.data?.length && (
              <details>
                <summary>
                  Venteliste til aktivitetspas · {waiting.data.length}
                </summary>
                {waiting.data.map((w, i) => (
                  <div className="person" key={i}>
                    <b>
                      {w.queue_position}. {w.athlete_name}
                    </b>
                    <small>
                      {w.discipline_name || w.distance_m + " m"} ·{" "}
                      {formatDate(w.session_date)}
                    </small>
                  </div>
                ))}
              </details>
            )
          )}
        </>
      )}
      {!!reserved.length && (
        <div>
          <h2>Forhåndstilmeldte skytter</h2>
          {reserved.map((r) =>
            card(
              rows.find((x) => x.id === r.person_id),
              r.full_name,
              r.status,
              r.status === "pending" && r.reply_by,
            ),
          )}
        </div>
      )}
      {!!others.length && (
        <div>
          {!!pre.length && <h2>Øvrige deltagere</h2>}
          {others.map((r) => card(r, r.name, r.status))}
        </div>
      )}
      {!others.length && !reserved.length && (
        <p>
          {search
            ? "Ingen navne matcher søgningen."
            : "Ingen synlige deltagere endnu."}
        </p>
      )}
      {coach && (
        <Link className="more" to={moduleLink("hold", { id })}>
          Deltagere på aktivitetspas <ChevronRight />
        </Link>
      )}
    </section>
  );
}
function Sessions({ db, id, person }) {
  const [day, select] = useState("");
  const q = useQuery({
    queryKey: ["sessionRoster", id, person],
    staleTime: 0,
    queryFn: () =>
      Promise.all(
        ["list_activity_sessions", "activity_session_participants"].map(
          (name) => read(db.rpc(name, { p_event_id: id })),
        ),
      ),
  });
  if (!q.data || q.isError) return <Loading query={q} />;
  const [sessions, people] = q.data;
  const dates = [...new Set(sessions.map((s) => s.session_date))].sort();
  return (
    <div className="grid gap-4">
      <section className="panel">
        <h1>Deltagere på aktivitetspas</h1>
        {!dates.length ? (
          <p>Ingen aktivitetspas endnu.</p>
        ) : (
          <label>
            Dato
            <select value={day} onChange={(e) => select(e.target.value)}>
              <option value="">Alle dage</option>
              {dates.map((d) => (
                <option key={d} value={d}>
                  {formatDate(d)}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {sessions
        .filter((s) => !day || day === s.session_date)
        .map((s) => {
          const rows = people.filter((p) => p.session_id === s.session_id);
          return (
            <section className="panel" key={s.session_id}>
              <small>
                {formatDate(s.session_date)} ·{" "}
                {s.starts_at?.slice(0, 5) || "Tid ikke fastlagt"}
                {s.ends_at && "–" + s.ends_at.slice(0, 5)}
              </small>
              <h2>
                {s.discipline_name ||
                  (s.distance_m ? s.distance_m + " m træning" : "Træning")}
              </h2>
              <p>
                {rows.length} {rows.length === 1 ? "tilmeldt" : "tilmeldte"}
              </p>
              <ul>
                {rows.map((r, i) => (
                  <li className="person" key={i}>
                    {r.athlete_name}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </div>
  );
}
