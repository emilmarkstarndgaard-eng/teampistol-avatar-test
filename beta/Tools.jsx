import Preview from "./Preview";
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
import { modules, moduleLink } from "./modules.mjs";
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
export function FormPage({ tool }) {
  const frame = useRef(null);
  const observer = useRef(null);
  const { search, hash } = useLocation();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const params = new URLSearchParams(search);
  params.delete("vis");
  const [source, title] = modules[tool];
  useEffect(() => {
    function created(e) {
      if (
        tool === "opret" &&
        e.origin === location.origin &&
        e.source === frame.current?.contentWindow &&
        e.data?.type === "performio-created" &&
        e.data.id
      ) {
        navigate(moduleLink("administrer", { id: e.data.id }), {
          replace: true,
        });
      }
    }
    window.addEventListener("message", created);
    return () => {
      window.removeEventListener("message", created);
      observer.current?.disconnect();
      for (const key of [
        "upcoming",
        "participants",
        "activity",
        "catalog",
        "history",
        "profile",
        "identity",
        "settings",
        "photo",
        "access",
        "documents",
        "booking",
        "rides",
        "choices",
        "disciplines",
        "inbox",
        "permissions",
      ])
        client.invalidateQueries({ queryKey: [key] });
    };
  }, [tool, client, navigate]);
  function loaded() {
    const el = frame.current;
    const doc = el.contentDocument;
    if (!doc?.querySelector("main")) {
      setFailed(true);
      return;
    }
    observer.current?.disconnect();
    const resize = () => {
      el.style.height =
        Math.ceil(doc.body.getBoundingClientRect().height + 8) + "px";
    };
    observer.current = new ResizeObserver(resize);
    observer.current.observe(doc.body);
    resize();
    doc.addEventListener("click", (e) => {
      const a = e.target.closest("a[href]");
      if (
        !a ||
        a.target ||
        a.download ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey
      )
        return;
      const url = new URL(a.href);
      if (!a.getAttribute("href") || a.getAttribute("href").startsWith("#"))
        return;
      if (url.origin !== location.origin) return;
      const name = url.pathname
        .split("/")
        .pop()
        .replace(/\.html$/, "");
      if (name === "privacy") {
        e.preventDefault();
        window.open(
          "https://performio.dk/privacy.html",
          "_blank",
          "noopener,noreferrer",
        );
        return;
      }
      const key = Object.keys(modules).find((k) => modules[k][0] === name);
      const route = {
        event: "/aktiviteter",
        events: "/aktiviteter",
        dashboard: "/",
        notifications: "/notifikationer",
        calendar: "/kalender",
        "event-documents": "/aktiviteter",
      }[name];
      if (!key && !route) return;
      e.preventDefault();
      if (name === "event-documents") url.searchParams.set("vis", "dokumenter");
      navigate(
        (key ? moduleLink(key, url.search) : route + url.search) + url.hash,
      );
    });
    setReady(true);
  }
  return (
    <div className="mt-4">
      {!ready && !failed && <p role="status">Henter {title.toLowerCase()}…</p>}
      {failed && <p role="alert">Visningen kunne ikke åbnes.</p>}
      <iframe
        className="w-full border-0"
        style={{ visibility: ready ? "visible" : "hidden" }}
        title={title}
        ref={frame}
        onLoad={loaded}
        src={
          import.meta.env.BASE_URL +
          "moduler/" +
          tool +
          ".html?" +
          params +
          hash
        }
      />
      <a
        className="more"
        href={"https://performio.dk/" + source + ".html?" + params + hash}
      >
        Åbn i den oprindelige visning ↗
      </a>
    </div>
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
      const [items, links] = await Promise.all([
        read(db.rpc("my_notifications")),
        read(db.rpc("my_preregistration_notification_links")).catch(() => []),
      ]);
      return items.map((x) => ({
        ...x,
        event: links.find((l) => l.id === x.id)?.event_id,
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
