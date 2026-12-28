import Preview from "./Preview";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Users,
  Notebook,
  CalendarPlus,
  ShieldCheck,
  ChevronRight,
  ClipboardList,
} from "lucide-react";
import { moduleLink } from "./modules.mjs";
import { formatDateTime } from "../display-dates";

export async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export function Feedback({ query }) {
  return query.isError ? (
    <div role="alert">
      <p>Oplysningerne kunne ikke hentes.</p>
      <button onClick={() => query.refetch()}>Prøv igen</button>
    </div>
  ) : (
    <p role="status">Henter oplysninger…</p>
  );
}
export function Permissions({ db, id, compact = false }) {
  const q = useQuery({
    queryKey: ["permissions", id],
    queryFn: async () => {
      const [members, roles, admin] = await Promise.all([
        read(
          db
            .from("group_memberships")
            .select("group_id,status")
            .eq("person_id", id),
        ),
        read(
          db
            .from("group_role_grants")
            .select("group_id,role")
            .eq("person_id", id),
        ),
        read(db.rpc("my_admin_capabilities")).catch(() => null),
      ]);
      const active = new Set(
        members.filter((m) => m.status === "active").map((m) => m.group_id),
      );
      return {
        coach: roles.some(
          (r) =>
            active.has(r.group_id) && ["coach", "group_admin"].includes(r.role),
        ),
        caps: Array.isArray(admin) ? admin[0] : admin,
      };
    },
  });
  if (!q.data) return <Feedback query={q} />;
  const { coach, caps } = q.data;
  return (
    <>
      {coach && (
        <Link className="shortcut" to={moduleLink("opret")}>
          <CalendarPlus />
          Opret aktivitet
        </Link>
      )}
      {!compact && coach && (
        <Link className="shortcut" to={moduleLink("atleter")}>
          <Users />
          Atletoversigt
        </Link>
      )}
      {!compact && caps && Object.values(caps).some(Boolean) && (
        <Link className="shortcut" to={moduleLink("brugere")}>
          <ShieldCheck />
          {caps.can_manage_groups || caps.can_manage_coaches
            ? "Brugeradministration"
            : "Skytteadministration"}
        </Link>
      )}
    </>
  );
}
export function More({ db, id }) {
  return (
    <section className="panel">
      <h1>Flere funktioner</h1>
      <Link className="shortcut" to="/notifikationer">
        <Bell />
        Notifikationer
      </Link>
      <Link className="shortcut" to={moduleLink("aftaler")}>
        <Notebook />
        Atletaftaler
      </Link>
      <Link className="shortcut" to={moduleLink("analyse")}>
        <ClipboardList />
        Fuld statistik og filtre
      </Link>
      {id && (
        <>
          <Permissions db={db} id={id} />
          <Preview db={db} id={id} />
        </>
      )}
      <a className="more" href="https://performio.dk/dashboard.html">
        Oprindelig forside ↗
      </a>
    </section>
  );
}
export function Inbox({ db, id }) {
  const [unread, setUnread] = useState(false);
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["inbox", id],
    queryFn: async () => {
      const [items, links, messages] = await Promise.all([
        read(db.rpc("my_notifications")),
        read(db.rpc("my_preregistration_notification_links")).catch(() => []),
        read(db.rpc("communication_links")).catch(() => []),
      ]);
      return items.map((x) => ({
        ...x,
        event: links.find((l) => l.id === x.id)?.event_id,
        target: messages.find((m) => m.id === x.id),
      }));
    },
  });
  const mark = useMutation({
    mutationFn: (key) =>
      read(db.rpc("mark_my_notification_read", { p_notification_id: key })),
    onSuccess: () => client.invalidateQueries({ queryKey: ["inbox", id] }),
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const rows = q.data.filter((n) => !unread || !n.read_at);
  return (
    <section className="panel">
      <h1>Notifikationer</h1>
      <div className="event">
        <label>
          <input
            type="checkbox"
            checked={unread}
            onChange={(e) => setUnread(e.target.checked)}
          />{" "}
          Kun ulæste ({q.data.filter((n) => !n.read_at).length})
        </label>
        <button disabled={q.isFetching} onClick={() => q.refetch()}>
          Opdatér
        </button>
      </div>
      {mark.isError && (
        <p role="alert">Kunne ikke markere beskeden som læst.</p>
      )}
      {!rows.length && (
        <p>{unread ? "Ingen ulæste beskeder." : "Ingen beskeder endnu."}</p>
      )}
      {rows.map((n) => (
        <article
          key={n.id}
          className={"message " + (n.read_at ? "" : "unread")}
        >
          <small>
            {formatDateTime(n.created_at)}
            {!n.read_at && " · Ulæst"}
          </small>
          <h2>{n.title}</h2>
          <p className="whitespace-pre-line">{n.body}</p>
          <div className="flex flex-wrap gap-3 mt-3">
            {n.target?.agreement_id && (
              <Link
                className="more"
                to={moduleLink("aftaler", { aftale: n.target.agreement_id })}
              >
                Se atletaftale →
              </Link>
            )}
            {n.target?.event_id &&
              !n.event &&
              n.target.kind !== "cancelled" && (
                <Link
                  className="more"
                  to={moduleLink(
                    n.target.kind === "transport"
                      ? "praktisk"
                      : {
                          program: "praktisk",
                          overnight: "praktisk",
                          transport: "transport",
                        }[n.target.category] || "tilmelding",
                    { id: n.target.event_id },
                  )}
                >
                  Se aktivitet →
                </Link>
              )}
            {n.event && (
              <Link
                className="more"
                to={moduleLink("tilmelding", { id: n.event })}
              >
                Gå til tilmelding <ChevronRight />
              </Link>
            )}
            {!n.read_at && (
              <button
                disabled={mark.isPending}
                onClick={() => mark.mutate(n.id)}
              >
                Markér som læst
              </button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

export function Catalog({ db, id }) {
  const [search, filter] = useState("");
  const [period, choose] = useState("next");
  const q = useQuery({
    queryKey: ["catalog", id],
    queryFn: () =>
      read(
        db
          .from("events")
          .select(
            "id,title,starts_at,ends_at,location,visibility,registration_status,registration_deadline",
          )
          .order("starts_at"),
      ),
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const items = q.data.filter(
    (e) =>
      (period === "all" ||
        (period === "past"
          ? Date.parse(e.ends_at) < Date.now()
          : Date.parse(e.ends_at) >= Date.now())) &&
      [e.location, e.title]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  if (period === "past") items.reverse();
  const status = {
    draft: "Kladde",
    closed: "Lukket",
    completed: "Afsluttet",
    selected: "Udtagelser offentliggjort",
  };
  return (
    <section className="panel">
      <h1>Aktiviteter</h1>
      {id && <Permissions db={db} id={id} compact />}
      <div className="grid gap-3 sm:grid-cols-2 my-4">
        <input
          aria-label="Søg aktiviteter"
          type="search"
          placeholder="Søg efter aktivitet eller sted"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <select
          aria-label="Periode"
          value={period}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="next">Kommende og igangværende</option>
          <option value="past">Tidligere aktiviteter</option>
          <option value="all">Alle aktiviteter</option>
        </select>
      </div>
      {!items.length && <p>Ingen aktiviteter matcher dit valg.</p>}
      {items.map((e) => (
        <Link
          className="event"
          key={e.id}
          to={"/aktiviteter?id=" + encodeURIComponent(e.id)}
        >
          <div>
            <b>{e.title}</b>
            <small>
              {formatDateTime(e.starts_at)}
              {e.location && " · " + e.location}
            </small>
            <small>
              {e.visibility === "open"
                ? e.registration_status === "open" &&
                  (!e.registration_deadline ||
                    Date.parse(e.registration_deadline) >= Date.now())
                  ? "Åben for tilmelding"
                  : "Lukket for tilmelding"
                : status[e.visibility]}
            </small>
          </div>
          <ChevronRight />
        </Link>
      ))}
    </section>
  );
}
