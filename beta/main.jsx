import { Contacts } from "./Contact";
import { Users } from "lucide-react";
import Admin from "./Admin";
import Qualifications from "./Qualifications";
import Agreements from "./Agreements";
import { Create, Roster, Interactions } from "./Coach";
import { Avatar } from "./Personal";
import { More, Inbox, Catalog } from "./Tools";
import { modules, moduleLink, eventTools } from "./modules.mjs";
import { Bell, Notebook, LayoutGrid } from "lucide-react";
import Activity from "./Activity";
import Profile from "./Profile";
import Results from "./Results";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  NavLink,
  Link,
  useLocation,
  Navigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import {
  Home,
  User,
  CalendarDays,
  ListChecks,
  LogOut,
  ArrowUpRight,
  ChartNoAxesColumn,
  Plus,
  ChevronRight,
} from "lucide-react";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";
import { formatDate, formatDateTime } from "../display-dates.js";
import { calendar } from "./calendar";
import "./style.css";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { detectSessionInUrl: false },
});
const db = sb.schema("tp_next");
const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 60000, retry: 1 } },
});
const live = "https://performio.dk/";
const pages = [
  ["/", "Forside", Home],
  ["/aktiviteter", "Aktiviteter", ListChecks],
  ["/statistik", "Statistik", ChartNoAxesColumn],
  ["/min-profil", "Min profil", User],
  ["/kontakter", "Kontakter", Users],
  ["/mere", "Flere funktioner", LayoutGrid],
  ["/notifikationer", "Notifikationer", Bell],
  ["/indberet", "Indberet resultat", Plus],
  ["/kalender", "Kalender", CalendarDays],
];
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
async function profile(id) {
  const p = await read(
    db.from("people").select("id,full_name").eq("auth_user_id", id).single(),
  );
  const [groups, clubs] = await Promise.all([
    read(
      db
        .from("group_memberships")
        .select("group_id")
        .eq("person_id", p.id)
        .eq("status", "active"),
    ),
    read(
      db
        .from("person_clubs")
        .select("club_id,is_primary")
        .eq("person_id", p.id),
    ),
  ]);
  const [g, c] = await Promise.all([
    groups.length
      ? read(
          db
            .from("groups")
            .select("name")
            .in(
              "id",
              groups.map((x) => x.group_id),
            ),
        )
      : [],
    clubs.length
      ? read(
          db
            .from("clubs")
            .select("id,name")
            .eq("active", true)
            .in(
              "id",
              clubs.map((x) => x.club_id),
            ),
        )
      : [],
  ]);
  return {
    ...p,
    clubs: c,
    primary: clubs.find((x) => x.is_primary)?.club_id || "",
    names: [...g, ...c].map((x) => x.name).join(" · "),
  };
}
function Login() {
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    try {
      if (forgot) {
        await read(
          sb.auth.resetPasswordForEmail(
            e.currentTarget.elements.email.value.trim(),
            { redirectTo: live + "reset.html" },
          ),
        );
        setSent(true);
        return;
      }
      await read(
        sb.auth.signInWithPassword(Object.fromEntries(new FormData(e.target))),
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center">
      <form onSubmit={submit} className="panel grid gap-5 w-full max-w-sm">
        <strong className="brand">performio</strong>
        <h1>{forgot ? "Nulstil adgangskode" : "Log ind"}</h1>
        <label>
          E-mail
          <input type="email" name="email" autoComplete="username" required />
        </label>
        {!forgot && (
          <label>
            Adgangskode
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </label>
        )}
        {error && (
          <p role="alert">
            {forgot
              ? "Kunne ikke anmode om nulstilling. Prøv igen senere."
              : "Login mislykkedes. Tjek oplysningerne og forbindelsen."}
          </p>
        )}
        {sent ? (
          <p role="status">
            Hvis kontoen findes, får du en mail med et link til at nulstille
            adgangskoden.
          </p>
        ) : (
          <button disabled={busy}>
            {busy
              ? "Vent venligst…"
              : forgot
                ? "Send nulstillingslink"
                : "Log ind"}
          </button>
        )}
        <button
          className="outline-action"
          disabled={busy}
          type="button"
          onClick={() => {
            setForgot(!forgot);
            setError(false);
            setSent(false);
          }}
        >
          {forgot ? "Tilbage til login" : "Glemt adgangskode?"}
        </button>
        <a href={live + "privacy.html"}>Privatlivspolitik</a>
      </form>
    </main>
  );
}
function Events({ query, compact }) {
  if (query.isPending) return <p role="status">Henter aktiviteter…</p>;
  if (query.isError)
    return (
      <button onClick={() => query.refetch()}>
        Kunne ikke hente aktiviteter. Prøv igen
      </button>
    );
  if (!query.data.length) return <p>Du har ingen kommende aktiviteter.</p>;
  return query.data.slice(0, compact ? 3 : undefined).map((a) => (
    <Link
      className="event"
      key={a.event_id}
      to={"/aktiviteter?id=" + encodeURIComponent(a.event_id)}
    >
      <span>
        <b>{a.title}</b>
        <small>{formatDateTime(a.starts_at)}</small>
        {a.meeting_details?.split("\n").map((line, i) => (
          <small key={i}>
            {line.replace(
              /^Møde: (\d{4}-\d{2}-\d{2})/,
              (_, day) => "Møde: " + formatDate(day),
            )}
          </small>
        ))}
      </span>
      <ChevronRight size={18} />
    </Link>
  ));
}
function Shell({ id, path }) {
  const me = useQuery({
    queryKey: ["profile", id],
    queryFn: () => profile(id),
  });
  const events = useQuery({
    queryKey: ["upcoming", id],
    queryFn: () => read(db.rpc("my_upcoming_activities")),
  });
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  const view = params.get("vis");
  const tool =
    ["opret", "aftaler", "interaktioner", "atleter", "brugere"].includes(
      view,
    ) && moduleLink(view).split("?")[0] === path
      ? view
      : null;
  const qualification =
    tool === "atleter" &&
    (params.has("krav") ||
      params.has("qualificationGroup") ||
      hash === "#qualificationPanel");
  const editInfo = view === "praktisk" && params.get("ret") === "1";
  const back =
    qualification && params.get("fra") === "gruppe"
      ? moduleLink("brugere", {
          niveau: "group",
          valg: params.get("qualificationGroup"),
        })
      : tool === "interaktioner" ||
          qualification ||
          (tool === "aftaler" && params.has("athlete"))
        ? moduleLink("atleter")
        : path;
  useEffect(() => {
    document.title =
      (Object.hasOwn(modules, view)
        ? modules[view][1]
        : view === "dokumenter"
          ? "Dokumenter"
          : view === "deltagere"
            ? "Deltagere"
            : params.get("id")
              ? "Aktivitet"
              : pages.find((p) => p[0] === path)?.[1]) + " – Performio";
    window.scrollTo(0, 0);
  }, [search, path]);
  const activity = path === "/aktiviteter" && params.get("id");
  const list = view === "deltagere" || view === "deltagerliste";
  const subpage = list || view === "dokumenter" || eventTools.includes(view);

  const home = path === "/";
  const [failed, setFailed] = useState(false);
  const setup = useQuery({
    queryKey: ["setup", id],
    queryFn: () => read(db.rpc("my_profile_setup")),
  });
  if (setup.isPending) return <main role="status">Henter profil…</main>;
  if (setup.isError)
    return (
      <main>
        <button onClick={() => setup.refetch()}>Hent profil igen</button>
        <a href={live}>Åbn Performio</a>
      </main>
    );
  if (setup.data?.[0]?.required && path !== "/min-profil")
    return <Navigate replace to="/min-profil" />;
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between flex-wrap">
          <Link className="brand" to="/">
            performio
          </Link>
          <nav className="flex w-full sm:w-auto order-last sm:order-none">
            {pages
              .filter(
                ([url]) =>
                  !["/mere", "/notifikationer", "/indberet"].includes(url),
              )
              .map(([url, label, Icon]) => (
                <NavLink key={url} to={url}>
                  <Icon size={17} />
                  {label}
                </NavLink>
              ))}
          </nav>
          <NavLink
            className="bell"
            aria-label="Notifikationer"
            to="/notifikationer"
          >
            <Bell size={21} />
          </NavLink>
          <button
            onClick={async () => {
              const { error } = await sb.auth.signOut({ scope: "local" });
              setFailed(!!error);
            }}
          >
            <LogOut size={17} />
            Log ud
          </button>
        </div>
      </header>
      <main className="wrap" key={path}>
        <div className="notice">Beta · Ændringer gemmes også i Performio.</div>
        {failed && <p role="alert">Kunne ikke logge ud. Prøv igen.</p>}
        {home ? (
          <section className="hero">
            <div className="flex items-center gap-4">
              <Link to="/min-profil" aria-label="Åbn min profil">
                <Avatar sb={sb} user={id} name={me.data?.full_name} />
              </Link>
              <div>
                <h1>
                  Hej{me.data ? " " + me.data.full_name.split(" ")[0] : ""}
                </h1>
                <p>{me.data?.names}</p>
                {me.isError && (
                  <button onClick={() => me.refetch()}>Hent profil igen</button>
                )}
              </div>
            </div>
            <Link className="cta" to="/indberet">
              <Plus />
              Indberet resultat
            </Link>
          </section>
        ) : tool ? (
          <Link to={back}>← Tilbage</Link>
        ) : activity && editInfo ? (
          <Link to={moduleLink("praktisk", { id: activity })}>
            ← Tilbage til praktisk information
          </Link>
        ) : activity ? (
          <Link
            to={
              subpage
                ? "/aktiviteter?id=" + encodeURIComponent(activity)
                : "/aktiviteter"
            }
          >
            {subpage ? "← Tilbage til aktivitet" : "← Alle aktiviteter"}
          </Link>
        ) : (
          <Link to="/">← Tilbage til forsiden</Link>
        )}
        {tool ? (
          me.data ? (
            tool === "brugere" ? (
              <Admin db={db} sb={sb} person={me.data.id} />
            ) : tool === "aftaler" ? (
              <Agreements
                key={search}
                requestedAgreement={params.get("aftale")}
                requestedGroup={params.get("group")}
                requestedAthlete={params.get("athlete")}
                db={db}
                person={me.data.id}
              />
            ) : tool === "opret" ? (
              <Create db={db} person={me.data.id} />
            ) : tool === "interaktioner" ? (
              <Interactions
                key={search}
                params={params}
                db={db}
                person={me.data.id}
              />
            ) : qualification ? (
              <Qualifications
                key={search}
                requested={params.get("qualificationGroup")}
                db={db}
                person={me.data.id}
              />
            ) : (
              <Roster db={db} person={me.data.id} />
            )
          ) : me.isError ? (
            <button onClick={() => me.refetch()}>Hent profil igen</button>
          ) : (
            <p>Henter profil…</p>
          )
        ) : path === "/kontakter" ? (
          me.data ? (
            <Contacts db={db} id={me.data.id} />
          ) : (
            <p>Henter profil…</p>
          )
        ) : path === "/mere" ? (
          <More db={db} id={me.data?.id} />
        ) : path === "/notifikationer" ? (
          <Inbox db={db} id={id} />
        ) : activity ? (
          me.data ? (
            <Activity
              key={activity}
              db={db}
              id={activity}
              person={me.data.id}
              list={list}
              sb={sb}
              view={view}
              editInfo={editInfo}
              booking={view === "bestilling"}
              transport={view === "transport"}
              documents={view === "dokumenter"}
              meeting={
                events.data?.find((x) => x.event_id === activity)
                  ?.meeting_details
              }
            />
          ) : me.isError ? (
            <button onClick={() => me.refetch()}>Hent profil igen</button>
          ) : (
            <p>Henter profil…</p>
          )
        ) : ["/statistik", "/indberet", "/min-profil"].includes(path) ? (
          me.data ? (
            path === "/min-profil" ? (
              <Profile db={db} sb={sb} user={id} person={me.data} />
            ) : (
              <Results
                db={db}
                person={me.data}
                report={
                  path === "/indberet" ||
                  (view === "analyse" && params.get("report") === "1")
                }
              />
            )
          ) : me.isError ? (
            <button onClick={() => me.refetch()}>Hent profil igen</button>
          ) : (
            <p>Henter profil…</p>
          )
        ) : path === "/aktiviteter" ? (
          <Catalog db={db} id={me.data?.id} />
        ) : path === "/kalender" ? (
          <section className="panel">
            <h1>Stævnekalender</h1>
            <iframe
              title="Team Pistols stævnekalender"
              src={calendar}
              className="w-full h-[70vh] mt-5"
            />
          </section>
        ) : (
          <div className={home ? "grid gap-5 md:grid-cols-[2fr_1fr]" : ""}>
            <section className="panel">
              <h2>Kommende aktiviteter</h2>
              <Events query={events} compact={home} />
              {home && (
                <Link className="more" to="/aktiviteter">
                  Se alle aktiviteter <ChevronRight size={16} />
                </Link>
              )}
            </section>
            {home && (
              <aside className="panel">
                <h2>Genveje</h2>
                <Link className="shortcut" to="/kalender">
                  <CalendarDays />
                  Stævnekalender
                </Link>
                <Link className="shortcut" to="/statistik">
                  <ChartNoAxesColumn />
                  Statistik
                </Link>
                <Link className="shortcut" to={moduleLink("aftaler")}>
                  <Notebook />
                  Atletaftaler
                </Link>
                <Link className="shortcut" to="/notifikationer">
                  <Bell />
                  Notifikationer
                </Link>
                <Link className="shortcut" to="/mere">
                  <LayoutGrid />
                  Flere funktioner
                </Link>
              </aside>
            )}
          </div>
        )}
        <footer>Beta · ↗ åbner den nuværende version af Performio</footer>
      </main>
    </>
  );
}
function App() {
  const [id, setId] = useState(undefined);
  const pathname = useLocation().pathname.replace(/\/$/, "") || "/";
  const page = pages.find(([url]) => url === pathname);
  useEffect(() => {
    let previous;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (!session || previous !== session.user.id) client.clear();
      previous = session?.user.id;
      setId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (id === null) document.title = "Log ind – Performio";
  }, [id]);
  if (id === undefined) return <main role="status">Henter Performio…</main>;
  if (!id) return <Login />;
  return page ? (
    <Shell key={id} id={id} path={pathname} />
  ) : (
    <Navigate replace to="/" />
  );
}
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={client}>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
