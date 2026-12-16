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
    read(db.from("person_clubs").select("club_id").eq("person_id", p.id)),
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
            .select("name")
            .eq("active", true)
            .in(
              "id",
              clubs.map((x) => x.club_id),
            ),
        )
      : [],
  ]);
  return { ...p, names: [...g, ...c].map((x) => x.name).join(" · ") };
}
function Login() {
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    try {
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
        <h1>Log ind</h1>
        <label>
          E-mail
          <input type="email" name="email" autoComplete="username" required />
        </label>
        <label>
          Adgangskode
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert">
            Login mislykkedes. Tjek oplysningerne og forbindelsen.
          </p>
        )}
        <button disabled={busy}>{busy ? "Logger ind…" : "Log ind"}</button>
        <a href={live + "dashboard.html"}>Glemt adgangskode? Åbn Performio</a>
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
  const params = new URLSearchParams(useLocation().search);
  const activity = path === "/aktiviteter" && params.get("id");
  const list = params.get("vis") === "deltagere";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activity, list]);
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
              .filter(([url]) => url !== "/indberet")
              .map(([url, label, Icon]) => (
                <NavLink key={url} to={url}>
                  <Icon size={17} />
                  {label}
                </NavLink>
              ))}
          </nav>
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
            <div>
              <h1>Hej{me.data ? " " + me.data.full_name.split(" ")[0] : ""}</h1>
              <p>{me.data?.names}</p>
              {me.isError && (
                <button onClick={() => me.refetch()}>Hent profil igen</button>
              )}
            </div>
            <Link className="cta" to="/indberet">
              <Plus />
              Indberet resultat
            </Link>
          </section>
        ) : activity ? (
          <Link
            to={
              list
                ? "/aktiviteter?id=" + encodeURIComponent(activity)
                : "/aktiviteter"
            }
          >
            {list ? "← Tilbage til aktivitet" : "← Alle kommende aktiviteter"}
          </Link>
        ) : (
          <Link to="/">← Tilbage til forsiden</Link>
        )}
        {activity ? (
          me.data ? (
            <Activity
              key={activity}
              db={db}
              id={activity}
              person={me.data.id}
              list={list}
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
              <Profile db={db} person={me.data} />
            ) : (
              <Results db={db} person={me.data} report={path === "/indberet"} />
            )
          ) : me.isError ? (
            <button onClick={() => me.refetch()}>Hent profil igen</button>
          ) : (
            <p>Henter profil…</p>
          )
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
                  Se alle kommende aktiviteter <ChevronRight size={16} />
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
                <a className="shortcut" href={live + "dashboard.html"}>
                  <Home />
                  Alle funktioner
                  <ArrowUpRight size={16} />
                </a>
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
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (!session) client.clear();
      setId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    document.title =
      (id === null ? "Log ind" : page?.[1] || "Forside") + " – Performio";
    window.scrollTo(0, 0);
  }, [id, pathname]);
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
