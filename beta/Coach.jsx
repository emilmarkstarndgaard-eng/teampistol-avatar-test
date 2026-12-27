import Directory from "./Directory";
import { rosterRows } from "./acceptance.mjs";
import { downloadCSV } from "./csv";
import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { activityDateKey, readDateTime } from "../activity-dates";
import { formatDate } from "../display-dates";
import { moduleLink } from "./modules.mjs";
import { read, Feedback } from "./Tools";

function DateAndTime({ name, label, required = false }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label>
        {label}
        <input type="date" name={name} required={required} />
      </label>
      <label>
        Dansk tid
        <input
          name={name + "Time"}
          placeholder="HH:MM"
          pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
          required={required}
        />
      </label>
    </div>
  );
}
export function Create({ db, person }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const groups = useQuery({
    queryKey: ["organizers", person],
    queryFn: async () => {
      const [members, grants] = await Promise.all([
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
      const active = new Set(
        members.filter((m) => m.status === "active").map((m) => m.group_id),
      );
      const ids = grants
        .filter(
          (g) =>
            active.has(g.group_id) && ["coach", "group_admin"].includes(g.role),
        )
        .map((g) => g.group_id);
      return ids.length
        ? read(db.from("groups").select("id,name").in("id", ids))
        : [];
    },
  });
  const save = useMutation({
    mutationFn: (args) => read(db.rpc("create_group_event", args)),
    onSuccess: (id) => {
      client.invalidateQueries({ queryKey: ["catalog"] });
      client.invalidateQueries({ queryKey: ["upcoming"] });
      if (id) navigate(moduleLink("administrer", { id }), { replace: true });
    },
  });
  function submit(e) {
    e.preventDefault();
    const f = e.currentTarget.elements;
    try {
      const start = readDateTime(f.start, f.startTime),
        end = readDateTime(f.end, f.endTime);
      if (end <= start) throw Error("Sluttidspunktet skal ligge efter start.");
      if (f.title.value.trim().length < 3)
        throw Error("Skriv mindst tre tegn i navnet.");
      const deadline = readDateTime(f.deadline, f.deadlineTime);
      setError("");
      save.mutate({
        p_group_id: f.group.value,
        p_title: f.title.value.trim(),
        p_type: f.kind.value,
        p_starts_at: start,
        p_ends_at: end,
        p_deadline: deadline,
        p_capacity: f.capacity.value ? Number(f.capacity.value) : null,
        p_allow_waitlist: f.waitlist.checked,
      });
    } catch (err) {
      setError(err.message);
    }
  }
  if (!groups.data || groups.isError) return <Feedback query={groups} />;
  if (!groups.data.length)
    return <p>Du har ingen grupper, hvor du kan oprette aktiviteter.</p>;
  return (
    <section className="panel">
      <h1>Opret aktivitet</h1>
      <form onSubmit={submit} className="mt-4 w-full">
        <fieldset
          disabled={save.isPending || save.isSuccess}
          className="grid gap-4"
        >
          <label>
            Gruppe
            <select required name="group">
              {groups.data.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Aktivitetens navn
            <input name="title" required minLength="3" />
          </label>
          <label>
            Type
            <select name="kind">
              <option value="competition">Stævne</option>
              <option value="camp">Samling</option>
              <option value="training">Træning</option>
              <option value="other">Andet</option>
            </select>
          </label>
          <DateAndTime name="start" label="Startdato" required />
          <DateAndTime name="end" label="Slutdato" required />
          <DateAndTime name="deadline" label="Tilmeldingsfrist (valgfri)" />
          <label>
            Antal pladser (valgfrit)
            <input name="capacity" min="1" type="number" />
          </label>
          <label>
            <input type="checkbox" name="waitlist" /> Tillad venteliste
          </label>
          {error && <p role="alert">{error}</p>}
          {save.isError && (
            <p role="alert">
              Aktiviteten kunne ikke oprettes. Kontrollér oplysningerne.
            </p>
          )}
          <button>{save.isPending ? "Opretter…" : "Opret og fortsæt"}</button>
        </fieldset>
      </form>
    </section>
  );
}
const kinds = {
  instruction: "Instruktion",
  coaching: "Coaching",
  conversation: "Samtale",
};
export function useRoster(db, person) {
  return useQuery({
    queryKey: ["coachRoster", person],
    queryFn: () => read(db.rpc("my_coach_roster")),
    staleTime: 0,
  });
}
export const athleteId = (r) => r.athlete_id || r.person_id || r.id;
const key = athleteId;
export function Roster({ db, person }) {
  const roster = useRoster(db, person);
  const [group, selectGroup] = useState("");
  const [level, setLevel] = useState("");
  const [search, find] = useState("");
  const [picked, select] = useState([]);
  const [message, say] = useState("");
  if (!roster.data || roster.isError) return <Feedback query={roster} />;
  const groups = new Map(roster.data.map((r) => [r.group_id, r.group_name]));
  const visible = rosterRows(
    roster.data.filter(
      (r) =>
        (!group || r.group_id === group) &&
        (!level || r.is_junior === (level === "junior")) &&
        [r.full_name, r.group_name, r.contact_email, r.contact_phone]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ),
  );
  const chosen = rosterRows(roster.data).filter((r) => picked.includes(key(r)));
  const rows = chosen.length ? chosen : visible;
  async function copy() {
    const emails = [
      ...new Set(rows.map((r) => r.contact_email?.trim()).filter(Boolean)),
    ];
    if (!emails.length) {
      say("Ingen e-mailadresser at kopiere.");
      return;
    }
    try {
      await navigator.clipboard.writeText(emails.join("; "));
      say(emails.length + " e-mailadresser kopieret.");
    } catch {
      say("Browseren kunne ikke kopiere adresserne.");
    }
  }
  function download() {
    const data = [
      [
        "Navn",
        "Gruppe",
        "Klasse",
        "Første seniorår",
        "År til senior",
        "E-mail",
        "Telefon",
      ],
      ...rows.map((r) => [
        r.full_name,
        r.group_name,
        r.is_junior == null ? "" : r.is_junior ? "Junior" : "Senior",
        r.first_senior_year,
        r.years_until_senior,
        r.contact_email,
        r.contact_phone,
      ]),
    ];
    downloadCSV(data, "atletoversigt.csv");
  }
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3">
        <h1>Atletoversigt</h1>
        <Link
          className="more"
          to={moduleLink("atleter", { krav: "1" }) + "#qualificationPanel"}
        >
          Administrér udtagelseskrav →
        </Link>
        <input
          type="search"
          aria-label="Søg efter atlet"
          placeholder="Søg efter navn, gruppe eller e-mail"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            aria-label="Gruppe"
            value={group}
            onChange={(e) => selectGroup(e.target.value)}
          >
            <option value="">Alle grupper</option>
            {Array.from(groups, ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Aldersklasse"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">Alle klasser</option>
            <option value="junior">Juniorer</option>
            <option value="senior">Seniorer</option>
          </select>
        </div>
        <details>
          <summary>
            Kopiér eller eksportér ·{" "}
            {chosen.length
              ? chosen.length + " valgte"
              : visible.length + " viste"}
          </summary>
          <div className="flex flex-wrap gap-2 mt-3">
            <button
              className="outline-action"
              onClick={() => select(visible.map(key))}
            >
              Vælg alle viste
            </button>
            <button className="outline-action" onClick={() => select([])}>
              Ryd valg
            </button>
            <button disabled={!rows.length} onClick={copy}>
              Kopiér e-mailadresser
            </button>
            <button disabled={!rows.length} onClick={download}>
              Eksportér CSV
            </button>
          </div>
          <p role="status">{message}</p>
        </details>
      </section>
      {!visible.length && <p>Ingen atleter matcher dit valg.</p>}
      <div className="panel">
        <Directory
          columns={["Vælg", "Navn", "Grupper", "Klasse", "E-mail", "Telefon"]}
          rows={visible}
          identify={key}
          cells={(r) => [
            <input
              aria-label={"Vælg " + r.full_name}
              type="checkbox"
              checked={picked.includes(key(r))}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...picked, key(r)]
                    : picked.filter((k) => k !== key(r)),
                )
              }
            />,
            <b>{r.full_name}</b>,
            r.group_name,
            r.is_junior == null ? "–" : r.is_junior ? "Junior" : "Senior",
            r.contact_email && (
              <a href={"mailto:" + r.contact_email}>{r.contact_email}</a>
            ),
            r.contact_phone && (
              <a href={"tel:" + r.contact_phone}>{r.contact_phone}</a>
            ),
          ]}
          details={(r) => (
            <>
              {r.first_senior_year && (
                <p>Første seniorår · {r.first_senior_year}</p>
              )}
              {r.memberships.map((x) => {
                const scope = { group: x.group_id, athlete: athleteId(x) };
                return (
                  <div
                    key={x.group_id}
                    className="flex flex-wrap gap-3 items-center"
                  >
                    <b>{x.group_name}</b>
                    <Link
                      className="more"
                      to={moduleLink("interaktioner", scope)}
                    >
                      Trænerinteraktioner →
                    </Link>
                    <Link className="more" to={moduleLink("aftaler", scope)}>
                      Atletaftale →
                    </Link>
                  </div>
                );
              })}
            </>
          )}
        />
      </div>
    </div>
  );
}
export function Interactions({ db, person, params }) {
  const group = params.get("group"),
    athlete = params.get("athlete");
  const roster = useRoster(db, person);
  const row = roster.data?.find(
    (r) => r.group_id === group && athleteId(r) === athlete,
  );
  const scope = { p_group: group, p_athlete: athlete };
  const [draft, set] = useState(null);
  const q = useQuery({
    queryKey: ["interactions", person, group, athlete],
    enabled: !!row,
    queryFn: () => read(db.rpc("list_coach_interactions", scope)),
    gcTime: 0,
  });
  const save = useMutation({
    mutationFn: (args) => read(db.rpc("save_coach_interaction", args)),
    onSuccess: async () => {
      set(null);
      await q.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: (id) =>
      read(db.rpc("delete_coach_interaction", { ...scope, p_id: id })),
    onSuccess: () => q.refetch(),
  });
  if (!roster.data || roster.isError) return <Feedback query={roster} />;
  if (!row) return <p>Du har ikke adgang til atleten i denne gruppe.</p>;
  function edit(r) {
    save.reset();
    remove.reset();
    set(r);
    window.scrollTo(0, 0);
  }
  function submit(e) {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.description.value.trim()) return;
    save.mutate({
      ...scope,
      p_kind: f.kind.value,
      p_date: f.date.value,
      p_description: f.description.value.trim(),
      p_id: draft.id || null,
    });
  }
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3">
        <h1>Trænerinteraktioner</h1>
        <p>
          {row.full_name} · {row.group_name}
        </p>
        {!draft ? (
          <button onClick={() => edit({})}>Ny interaktion</button>
        ) : (
          <form onSubmit={submit} className="w-full">
            <fieldset disabled={save.isPending} className="grid gap-3">
              <label>
                Type
                <select name="kind" defaultValue={draft.kind}>
                  {Object.entries(kinds).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Dato
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={
                    draft.interaction_date || activityDateKey(Date.now())
                  }
                />
              </label>
              <details>
                <summary>ⓘ Hvad må jeg skrive?</summary>
                <p>
                  Du har ansvar for, at dine noter er relevante for træningen.
                  Beskriv aftalen med atleten. Undlad diagnoser, skader og andre
                  helbredsoplysninger, medmindre klubben har godkendt
                  registreringen og har en procedure for brug, adgang og
                  sletning.
                </p>
              </details>
              <label>
                Beskrivelse
                <textarea
                  name="description"
                  rows="5"
                  maxLength="5000"
                  required
                  defaultValue={draft.description}
                />
              </label>
              <small>Gruppens trænere kan læse noten.</small>
              <div className="flex gap-3">
                <button>Gem</button>
                <button
                  className="outline-action"
                  type="button"
                  onClick={() => set(null)}
                >
                  Annuller
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {save.isError && <p role="alert">Interaktionen kunne ikke gemmes.</p>}
        {remove.isError && (
          <p role="alert">Interaktionen kunne ikke slettes.</p>
        )}
        {remove.isSuccess && <p role="status">Interaktionen er slettet.</p>}
        {save.isSuccess && <p role="status">Interaktionen er gemt.</p>}
      </section>
      {q.isError || !q.data ? (
        <Feedback query={q} />
      ) : !q.data.length ? (
        <p>Ingen interaktioner endnu.</p>
      ) : (
        q.data.map((r) => (
          <article className="panel" key={r.id}>
            <h2>{kinds[r.kind]}</h2>
            <small>
              {formatDate(r.interaction_date)} · {r.author_name}
            </small>
            <p className="whitespace-pre-line">{r.description}</p>
            {r.can_edit && !draft && (
              <div className="flex items-center gap-3">
                <button
                  disabled={remove.isPending}
                  className="outline-action"
                  onClick={() => edit(r)}
                >
                  Ret
                </button>
                <button
                  className="danger-action"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        "Slet interaktionen fra " +
                          formatDate(r.interaction_date) +
                          " permanent?",
                      )
                    ) {
                      save.reset();
                      remove.mutate(r.id);
                    }
                  }}
                >
                  Slet
                </button>
              </div>
            )}
          </article>
        ))
      )}
    </div>
  );
}
