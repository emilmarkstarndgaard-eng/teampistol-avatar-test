import Progress from "./Progress";
import { Link } from "react-router-dom";
import { moduleLink } from "./modules.mjs";
import React, { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { formatDate } from "../display-dates";
const fmt = (n) => n.toLocaleString("da-DK", { maximumFractionDigits: 2 });
const sum = (values) => values.reduce((n, x) => n + Number(x), 0);
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data || [];
}
function Status({ q }) {
  return q.isError ? (
    <button onClick={() => q.refetch()}>
      Kunne ikke hente data. Prøv igen
    </button>
  ) : (
    <p role="status">Henter oplysninger…</p>
  );
}
export default function Results({ db, person, report }) {
  const roster = useQuery({
    queryKey: ["roster", person.id, report],
    queryFn: () =>
      read(db.rpc(report ? "my_coach_roster" : "my_statistics_athletes")),
  });
  const [selected, choose] = useState("");
  const names = new Map([[person.id, person.full_name + " (mig)"]]);
  for (const row of roster.data || []) {
    const id = row.athlete_id || row.person_id;
    if (id && id !== person.id) names.set(id, row.full_name);
  }
  const athlete = names.has(selected) ? selected : person.id;
  return (
    <section className="panel grid gap-5">
      <h1>{report ? "Indberet resultat" : "Statistik"}</h1>
      {roster.isError && <Status q={roster} />}
      {names.size > 1 && (
        <label>
          Skytte
          <select value={athlete} onChange={(e) => choose(e.target.value)}>
            {Array.from(names, ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Catalog key={athlete} {...{ db, athlete, report }} />
    </section>
  );
}
function Catalog({ db, athlete, report }) {
  const [selected, choose] = useState("");
  const q = useQuery({
    queryKey: ["disciplines", athlete],
    queryFn: () =>
      read(db.rpc("statistics_discipline_catalog", { p_athlete: athlete })),
  });
  if (!q.data) return <Status q={q} />;
  const items = q.data.filter((x) => !report || x.can_record);
  if (!items.length)
    return (
      <p>Ingen tilgængelige discipliner. Kontrollér valget under Min profil.</p>
    );
  const code = items.find((x) => x.code === selected)?.code || items[0].code;
  return (
    <>
      <label>
        Disciplin
        <select value={code} onChange={(e) => choose(e.target.value)}>
          {items.map((x) => (
            <option key={x.code} value={x.code}>
              {x.name}
              {x.group_name && " · " + x.group_name + " · v" + x.format_version}
              {x.active === false ? " (historik)" : ""}
            </option>
          ))}
        </select>
      </label>
      {report ? (
        <Entry key={code} {...{ db, athlete, code }} />
      ) : (
        <History {...{ db, athlete, code }} />
      )}
    </>
  );
}
function Entry({ db, athlete, code }) {
  const client = useQueryClient();
  const [scores, setScores] = useState({});
  const q = useQuery({
    queryKey: ["segments", code],
    queryFn: () =>
      read(
        db
          .from("discipline_segments")
          .select(
            "id,name,series_count,shots_per_series,max_series_score,score_step",
          )
          .eq("discipline_code", code)
          .order("segment_order"),
      ),
  });
  const save = useMutation({
    mutationFn: (args) => read(db.rpc("record_discipline_result", args)),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["history", athlete, code] }),
  });
  if (!q.data) return <Status q={q} />;
  if (!q.data.length) return <p>Disciplinen mangler serieopsætning.</p>;
  if (save.isSuccess)
    return (
      <>
        <p role="status">Resultatet er gemt.</p>
        <button
          onClick={() => {
            setScores({});
            save.reset();
          }}
        >
          Indberet endnu et resultat
        </button>
      </>
    );
  const fields = q.data.flatMap((s) =>
    Array.from({ length: s.series_count }, (_, i) => ({
      s,
      num: i + 1,
      key: s.id + "-" + i,
    })),
  );
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    save.mutate({
      p_result: {
        athlete_person_id: athlete,
        discipline_code: code,
        shot_date: f.date,
        shot_time: f.time ? f.time + ":00" : null,
        kind: f.kind,
        at_home: !!f.home,
        duration_minutes: f.duration ? Number(f.duration) : null,
        note: f.note.trim() || null,
        status: "draft",
      },
      p_series: fields.map(({ s, num, key }) => ({
        segment_id: Number(s.id),
        series_number: num,
        score: Number(scores[key]),
      })),
    });
  }
  return (
    <form className="w-full" onSubmit={submit}>
      <fieldset disabled={save.isPending} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Dato
            <input
              name="date"
              type="date"
              required
              defaultValue={new Date().toLocaleDateString("sv-SE", {
                timeZone: "Europe/Copenhagen",
              })}
            />
          </label>
          <label>
            Tidspunkt
            <input
              name="time"
              placeholder="HH:MM"
              pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
            />
          </label>
          <label>
            Type
            <select name="kind">
              <option value="training">Træning</option>
              <option value="competition">Konkurrence</option>
            </select>
          </label>
          <label>
            Varighed i minutter
            <input name="duration" type="number" min="1" />
          </label>
        </div>
        <label>
          <input name="home" type="checkbox" /> Hjemmebane
        </label>
        {q.data.map((s) => (
          <div key={s.id}>
            {q.data.length > 1 && <b>{s.name}</b>}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
              {fields
                .filter((x) => x.s === s)
                .map(({ num, key }) => (
                  <label key={key}>
                    Serie {num}
                    <input
                      required
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={s.max_series_score ?? s.shots_per_series * 10}
                      step={s.score_step ?? 0.1}
                      onChange={(e) =>
                        setScores({ ...scores, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
            </div>
          </div>
        ))}
        <h2 aria-live="polite">Total · {fmt(sum(Object.values(scores)))}</h2>
        <label>
          Note
          <input name="note" />
        </label>
        {save.isError && (
          <p role="alert">
            Kunne ikke bekræfte lagringen. Kontrollér historikken før et nyt
            forsøg.
          </p>
        )}
        <button>{save.isPending ? "Gemmer…" : "Gem resultat"}</button>
      </fieldset>
    </form>
  );
}
function History({ db, athlete, code }) {
  const q = useQuery({
    queryKey: ["history", athlete, code],
    queryFn: () =>
      read(
        db
          .from("results")
          .select(
            "id,shot_date,shot_time,result_series(segment_id,series_number,score)",
          )
          .eq("athlete_person_id", athlete)
          .eq("discipline_code", code)
          .eq("status", "final")
          .order("shot_date", { ascending: false })
          .order("shot_time", { ascending: false })
          .limit(20),
      ),
  });
  if (!q.data) return <Status q={q} />;
  if (!q.data.length)
    return <p>Der er endnu ingen afsluttede resultater i denne disciplin.</p>;
  if (q.data.some((r) => !r.result_series?.length))
    return <p>Serierne kunne ikke vises.</p>;
  const totals = q.data.map((r) => sum(r.result_series.map((s) => s.score)));
  return (
    <>
      <h2>
        Seneste {totals.length}{" "}
        {totals.length === 1 ? "resultat" : "resultater"}
      </h2>
      <div className="grid grid-cols-3 gap-1">
        {["Seneste", "Gennemsnit", "Bedste"].map((label, i) => (
          <div className="metric" key={label}>
            {label}
            <strong>
              {fmt(
                [totals[0], sum(totals) / totals.length, Math.max(...totals)][
                  i
                ],
              )}
            </strong>
          </div>
        ))}
      </div>
      <Progress rows={q.data} totals={totals} />
      <h2>Resultathistorik</h2>
      <div>
        {q.data.map((r, i) => (
          <div key={r.id} className="event">
            <span>
              {formatDate(r.shot_date)} {r.shot_time?.slice(0, 5)}
            </span>
            <b>{fmt(totals[i])}</b>
          </div>
        ))}
      </div>
      <Link className="more" to={moduleLink("analyse")}>
        Fuld statistik og filtre →
      </Link>
    </>
  );
}
