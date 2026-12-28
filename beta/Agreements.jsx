import { useRoster, athleteId } from "./Coach";
import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, formatDateTime } from "../display-dates";
import { Feedback, read } from "./Tools";
const fields = {
  long_term_goals: "Langsigtede mål",
  short_term_goals: "Kortsigtede mål",
  technical_focus: "Tekniske fokusområder",
  training_volume: "Træningsmængde",
  agreements: "Aftaler med trænerteamet",
  evaluation: "Evaluering",
};
const goals = {
  not_started: "Ikke påbegyndt",
  in_progress: "I gang",
  achieved: "Opnået",
  closed: "Afsluttet",
};
const states = {
  draft: "Kladde",
  active: "Aktiv",
  open: "Åben",
  closed: "Afsluttet",
  archived: "Arkiveret",
};
const required = ["long_term_goals", "short_term_goals", "agreements"];
function Content({ data }) {
  if (!data) return <p>Der er ikke gemt en version endnu.</p>;
  return (
    <dl className="grid gap-4 my-4">
      {Object.entries(fields).map(
        ([field, title]) =>
          data[field] && (
            <div key={field}>
              <dt>
                <b>{title}</b>
              </dt>
              <dd className="whitespace-pre-line">{data[field]}</dd>
            </div>
          ),
      )}
      <div className="meeting">
        {goals[data.goal_status]}
        {data.review_date && (
          <div>Næste evaluering · {formatDate(data.review_date)}</div>
        )}
      </div>
    </dl>
  );
}
function History({ db, id, person }) {
  const [open, toggle] = useState(false);
  const history = useQuery({
    queryKey: ["agreementHistory", person, id],
    enabled: open,
    gcTime: 0,
    queryFn: () =>
      read(
        db
          .from("agreement_versions")
          .select("id,version_number,content,changed_at")
          .eq("agreement_id", id)
          .order("version_number", { ascending: false })
          .limit(50),
      ),
  });
  return (
    <details className="panel" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Versionshistorik</summary>
      {open &&
        (!history.data || history.isError ? (
          <Feedback query={history} />
        ) : (
          history.data.map((v) => (
            <details key={v.id} className="night">
              <summary>
                Version {v.version_number} · {formatDateTime(v.changed_at)}
              </summary>
              <Content data={v.content} />
            </details>
          ))
        ))}
    </details>
  );
}
function Sharing({ db, id, person }) {
  const client = useQueryClient();
  const guests = useQuery({
    queryKey: ["agreementGuests", person, id],
    staleTime: 0,
    queryFn: () =>
      read(db.rpc("my_agreement_guest_options", { p_agreement_id: id })),
  });
  const change = useMutation({
    mutationFn: (g) =>
      read(
        db.rpc("set_guest_agreement_access", {
          p_agreement_id: id,
          p_guest_person_id: g.guest_person_id,
          p_allow: !g.allowed,
        }),
      ),
    onSuccess: () =>
      Promise.all([
        guests.refetch(),
        client.invalidateQueries({ queryKey: ["access", person] }),
      ]),
  });
  if (!guests.data || guests.isError) return <Feedback query={guests} />;
  if (!guests.data.length) return null;
  return (
    <section className="panel">
      <h2>Gæstetrænere</h2>
      <p>Du kan give læseadgang til den seneste godkendte version.</p>
      {guests.data.map((g) => (
        <div className="person" key={g.guest_person_id}>
          <b>{g.guest_name}</b>
          <button
            disabled={guests.isFetching || change.isPending}
            onClick={() => change.mutate(g)}
          >
            {g.allowed ? "Fjern adgang" : "Giv læseadgang"}
          </button>
        </div>
      ))}
      {change.isError && (
        <p role="alert">
          Adgangen kunne ikke ændres. Kontrollér gæstetrænerens adgang til
          resultater under Min profil.
        </p>
      )}
      {change.isSuccess && <p role="status">Delingen er opdateret.</p>}
    </section>
  );
}
function Agreement({ db, person, row, busy, onEdit, creating, onCreated }) {
  const id = row.agreement_id,
    version = row.version_id;
  const [editing, edit] = useState(!!creating);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const rights = useQuery({
    queryKey: ["canEdit", person, id],
    enabled: !creating,
    staleTime: 0,
    queryFn: () => read(db.rpc("can_edit_agreement", { p_agreement_id: id })),
  });
  const approval = useQuery({
    queryKey: ["approval", person, version],
    enabled: !!version,
    queryFn: () =>
      read(db.rpc("agreement_approval_status", { p_version_id: version })),
  });
  const save = useMutation({
    mutationFn: (content) =>
      creating
        ? read(
            db.rpc("create_athlete_agreement", {
              p_group: row.group_id,
              p_athlete: row.athlete_person_id,
              p_content: content,
            }),
          )
        : content
          ? read(
              db.rpc("save_agreement_version", {
                p_agreement_id: id,
                p_content: content,
              }),
            )
          : read(
              db.rpc("approve_agreement_version", { p_version_id: version }),
            ),
    onSuccess: async (created) => {
      if (!creating) edit(false);
      onEdit(false);
      await Promise.all(
        ["agreements", "agreementHistory", "approval"].map((key) =>
          client.invalidateQueries({ queryKey: [key, person] }),
        ),
      );
      if (creating) onCreated(created);
    },
  });
  function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    if (required.some((k) => !values[k]?.trim())) {
      setError("Udfyld mål og aftaler med trænerteamet.");
      return;
    }
    setError("");
    save.mutate(values);
  }
  const status = approval.data;
  const canEdit =
    creating ||
    (rights.data === true && !rights.isError && row.status !== "archived");
  const own = !creating && row.athlete_person_id === person;
  return (
    <>
      <section className="panel">
        <h2>
          {creating ? row.label : states[row.status] || "Atletaftale"}{" "}
          {version && "· Version " + row.version_number}
        </h2>
        {version &&
          (!status || approval.isError ? (
            <Feedback query={approval} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="metric">
                Atlet
                <b className="block">
                  {status.athlete_approved ? "Godkendt" : "Afventer"}
                </b>
              </div>
              <div className="metric">
                Træner
                <b className="block">
                  {status.coach_approved ? "Godkendt" : "Afventer"}
                </b>
              </div>
            </div>
          ))}
        {editing && canEdit ? (
          <form className="w-full mt-4" onSubmit={submit}>
            <fieldset disabled={save.isPending} className="grid gap-4">
              <details>
                <summary>ⓘ Om personoplysninger</summary>
                <p>
                  Skriv kun oplysninger, der er relevante for aftalen. Undlad
                  diagnoser, skader og andre helbredsoplysninger, medmindre
                  klubben har godkendt registreringen og fastlagt regler for
                  brug, adgang og sletning.
                </p>
              </details>
              {Object.entries(fields).map(([field, label]) => (
                <label key={field}>
                  {label}
                  {required.includes(field) ? " *" : ""}
                  <textarea
                    required={required.includes(field)}
                    name={field}
                    maxLength="4000"
                    rows={3}
                    defaultValue={row.content?.[field] || ""}
                  />
                </label>
              ))}
              <label>
                Status på mål
                <select
                  name="goal_status"
                  defaultValue={row.content?.goal_status || "not_started"}
                >
                  {Object.entries(goals).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Næste evaluering *
                <input
                  type="date"
                  name="review_date"
                  required
                  defaultValue={row.content?.review_date}
                />
              </label>
              <p>
                Den nye version kræver godkendelse fra både atlet og træner.
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="flex flex-wrap gap-3">
                <button>{creating ? "Opret aftale" : "Gem ny version"}</button>
                <button
                  type="button"
                  className="outline-action"
                  onClick={() => {
                    edit(false);
                    onEdit(false);
                    save.reset();
                  }}
                >
                  Annuller
                </button>
              </div>
            </fieldset>
          </form>
        ) : (
          <>
            <Content data={row.content} />
            {rights.isError && <Feedback query={rights} />}
            {canEdit && (
              <div className="flex flex-wrap gap-3">
                <button
                  className="outline-action"
                  disabled={save.isPending || busy}
                  onClick={() => {
                    edit(true);
                    onEdit(true);
                    save.reset();
                    setError("");
                  }}
                >
                  {version ? "Opret ny version" : "Skriv første version"}
                </button>
                {version &&
                  status &&
                  !status.fully_approved &&
                  !(own ? status.athlete_approved : status.coach_approved) && (
                    <button
                      disabled={save.isPending || busy}
                      onClick={() => {
                        if (
                          confirm("Godkend version " + row.version_number + "?")
                        )
                          save.mutate(null);
                      }}
                    >
                      Godkend version {row.version_number}
                    </button>
                  )}
              </div>
            )}
          </>
        )}
        {save.isError && (
          <p role="alert">
            Ændringen kunne ikke gemmes. Kontrollér din adgang og versionen.
          </p>
        )}
        {save.isSuccess && (
          <p role="status">
            {save.variables
              ? "Ny version gemt."
              : "Godkendelsen er registreret."}
          </p>
        )}
      </section>
      {version && (own || canEdit) && <History {...{ db, id, person }} />}
      {own && row.status !== "archived" && <Sharing {...{ db, id, person }} />}
    </>
  );
}
export default function Agreements({
  db,
  person,
  requestedGroup,
  requestedAgreement,
  requestedAthlete,
}) {
  const [choice, choose] = useState(requestedAgreement || "");
  const roster = useRoster(db, person);
  const [newRow, start] = useState(null);
  const [created, notice] = useState(false);
  const [editing, set] = useState(false);
  const q = useQuery({
    queryKey: ["agreements", person],
    gcTime: 0,
    refetchOnWindowFocus: !editing,
    queryFn: async () => {
      const [labels, rows] = await Promise.all([
        read(db.rpc("my_agreement_labels", {})),
        read(
          db
            .from("agreement_latest")
            .select(
              "agreement_id,athlete_person_id,group_id,status,version_id,version_number,content,changed_at",
            )
            .order("agreement_id"),
        ),
      ]);
      return rows
        .map((r) => {
          const label = labels.find((l) => l.agreement_id === r.agreement_id);
          return {
            ...r,
            label: label
              ? label.athlete_name + " · " + label.group_name
              : "Atletaftale",
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label, "da"));
    },
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const available = (roster.data || []).filter(
    (r) =>
      !q.data.some(
        (a) =>
          a.athlete_person_id === athleteId(r) && a.group_id === r.group_id,
      ),
  );
  if (newRow)
    return (
      <Agreement
        key="new"
        {...{ db, person }}
        creating
        row={newRow}
        onEdit={(active) => {
          if (!active) start(null);
        }}
        onCreated={(id) => {
          choose(id);
          notice(true);
        }}
      />
    );
  const requested = requestedAgreement || (requestedGroup && requestedAthlete);
  const row =
    q.data.find((x) => x.agreement_id === choice) ||
    (requested
      ? q.data.find(
          (x) =>
            x.group_id === requestedGroup &&
            x.athlete_person_id === requestedAthlete,
        )
      : q.data[0]);
  const pair = available.find(
    (x) => x.group_id === requestedGroup && athleteId(x) === requestedAthlete,
  );
  return (
    <div className="grid gap-4">
      <section className="panel">
        <h1>Atletaftaler</h1>
        {created && (
          <p role="status">Aftalen er oprettet og afventer godkendelse.</p>
        )}
        {roster.isError ? (
          <Feedback query={roster} />
        ) : (
          !!available.length && (
            <details open={!row}>
              <summary>Ny atletaftale</summary>
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const r = available.find(
                    (x) =>
                      x.group_id + ":" + athleteId(x) ===
                      e.currentTarget.elements.pair.value,
                  );
                  if (r) {
                    notice(false);
                    start({
                      group_id: r.group_id,
                      athlete_person_id: athleteId(r),
                      label: r.full_name + " · " + r.group_name,
                    });
                  }
                }}
              >
                <label>
                  Skytte og gruppe
                  <select
                    defaultValue={
                      pair ? requestedGroup + ":" + requestedAthlete : ""
                    }
                    name="pair"
                    required
                    disabled={editing}
                  >
                    <option value="">Vælg skytte</option>
                    {available.map((r) => (
                      <option
                        key={r.group_id + ":" + athleteId(r)}
                        value={r.group_id + ":" + athleteId(r)}
                      >
                        {r.full_name} · {r.group_name}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={editing || roster.isFetching}>
                  Skriv første version
                </button>
              </form>
            </details>
          )
        )}
        {!row ? (
          <p>
            {requested
              ? "Der er ingen tilgængelig aftale for denne skytte i gruppen."
              : "Du har ingen tilgængelige aftaler."}
          </p>
        ) : (
          <label>
            Vælg aftale
            <select
              disabled={editing || q.isFetching}
              value={row.agreement_id}
              onChange={(e) => choose(e.target.value)}
            >
              {q.data.map((x) => (
                <option key={x.agreement_id} value={x.agreement_id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {row && (
        <Agreement
          key={row.agreement_id}
          {...{ db, person, row }}
          busy={q.isFetching}
          onEdit={set}
        />
      )}
    </div>
  );
}
