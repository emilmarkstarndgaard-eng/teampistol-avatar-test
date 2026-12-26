import { requirementRows } from "./acceptance.mjs";
import Progress from "./Progress";
import { Link } from "react-router-dom";
import { Field, rpc } from "./Controls";
import { matches } from "./stats.mjs";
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
  const [chosenYear, season] = useState(null);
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
      <Catalog key={athlete} {...{ db, athlete, report, chosenYear, season }} />
    </section>
  );
}
function Catalog({ db, athlete, report, chosenYear, season }) {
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
        <History
          chosenYear={chosenYear}
          season={season}
          key={code}
          record={items.find((x) => x.code === code).can_record}
          {...{ db, athlete, code }}
        />
      )}
    </>
  );
}
function Entry({ db, athlete, code, edit, close }) {
  const client = useQueryClient();
  const [scores, setScores] = useState(() =>
    Object.fromEntries(
      (edit?.result_series || []).map((x) => [
        x.segment_id + "-" + (x.series_number - 1),
        x.score,
      ]),
    ),
  );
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
    mutationFn: (args) =>
      edit
        ? rpc(db, "correct_final_result", args)
        : read(db.rpc("record_discipline_result", args)),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["history", athlete, code] }),
  });
  if (!q.data) return <Status q={q} />;
  if (!q.data.length) return <p>Disciplinen mangler serieopsætning.</p>;
  if (save.isSuccess)
    return (
      <>
        <p role="status">Resultatet er gemt.</p>
        {close ? (
          <button onClick={close}>Tilbage til statistik</button>
        ) : (
          <button
            onClick={() => {
              setScores({});
              save.reset();
            }}
          >
            Indberet endnu et resultat
          </button>
        )}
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
    if (edit && f.reason.trim().length < 5) {
      alert("Begrundelsen skal være mindst fem tegn.");
      return;
    }
    if (
      edit &&
      !confirm(
        "Gem rettelsen til resultatet fra " + formatDate(edit.shot_date) + "?",
      )
    )
      return;
    const args = {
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
    };
    const r = args.p_result;
    save.mutate(
      edit
        ? {
            p_result_id: edit.id,
            p_shot_date: r.shot_date,
            p_shot_time: r.shot_time,
            p_kind: r.kind,
            p_at_home: r.at_home,
            p_duration_minutes: r.duration_minutes,
            p_note: r.note,
            p_series: args.p_series,
            p_reason: f.reason.trim(),
          }
        : args,
    );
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
              defaultValue={
                edit?.shot_date ||
                new Date().toLocaleDateString("sv-SE", {
                  timeZone: "Europe/Copenhagen",
                })
              }
            />
          </label>
          <label>
            Tidspunkt
            <input
              name="time"
              defaultValue={edit?.shot_time?.slice(0, 5)}
              placeholder="HH:MM"
              pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
            />
          </label>
          <label>
            Type
            <select name="kind" defaultValue={edit?.kind}>
              <option value="training">Træning</option>
              <option value="competition">Konkurrence</option>
            </select>
          </label>
          <label>
            Varighed i minutter
            <input
              name="duration"
              max="600"
              defaultValue={edit?.duration_minutes}
              type="number"
              min="1"
            />
          </label>
        </div>
        <label>
          <input name="home" defaultChecked={edit?.at_home} type="checkbox" />{" "}
          Hjemmebane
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
                      defaultValue={scores[key]}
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
          <textarea name="note" maxLength={5000} defaultValue={edit?.note} />
        </label>
        {edit && (
          <Field
            name="reason"
            label="Begrundelse for rettelse"
            minLength={5}
            pattern=".*\S.*"
          />
        )}
        {close && (
          <button type="button" className="outline-action" onClick={close}>
            Annuller
          </button>
        )}
        {save.isError && (
          <p role="alert">
            Kunne ikke bekræfte lagringen. Kontrollér historikken før et nyt
            forsøg. {save.error.message}
          </p>
        )}
        <button>{save.isPending ? "Gemmer…" : "Gem resultat"}</button>
      </fieldset>
    </form>
  );
}
function History({ db, athlete, code, record, chosenYear, season }) {
  const [edit, setEdit] = useState(null),
    [f, set] = useState({}),
    [selected, pick] = useState([]),
    [trend, toggle] = useState(false);
  const national = useQuery({
    queryKey: ["national-context", athlete],
    queryFn: () =>
      rpc(db, "statistics_national_qualification_context", {
        p_person_id: athlete,
      }).catch(() => []),
  });
  const available = useQuery({
    queryKey: ["seasons", athlete, code],
    staleTime: 0,
    queryFn: () =>
      rpc(db, "available_qualification_seasons", {
        p_person_id: athlete,
        p_code: code,
      }),
  });
  const years = (available.data || []).map((r) => r.season);
  const year = years.includes(chosenYear) ? chosenYear : years[0];
  const target = useQuery({
    enabled: !!year,
    queryKey: ["lines", athlete, code, year],
    queryFn: () =>
      Promise.all([
        rpc(db, "statistics_qualification_targets", {
          p_person_id: athlete,
          p_code: code,
          p_season: year,
        }),
        rpc(db, "statistics_shooter_class", {
          p_person_id: athlete,
          p_date: year + "-01-01",
        }),
        national.data || [],
      ]),
  });
  const [raw, category] = target.data || [[], null];
  const context = national.data;
  const targets = requirementRows(raw);
  const keyOf = (r) => r.reference_competition || r.id;
  const name = (r) => r.reference_competition || r.name;
  const lines = targets.filter((x) => selected.includes(keyOf(x)));
  const segments = useQuery({
    queryKey: ["history-format", code],
    queryFn: () =>
      read(
        db
          .from("discipline_segments")
          .select("id,series_count")
          .eq("discipline_code", code)
          .order("segment_order"),
      ),
  });
  const q = useQuery({
    queryKey: ["history", athlete, code],
    queryFn: async () => {
      const results = [];
      for (let offset = 0; ; offset += 500) {
        const page = await read(
          db
            .from("results")
            .select(
              "id,kind,at_home,duration_minutes,note,shot_date,shot_time,result_series(segment_id,series_number,score)",
            )
            .eq("athlete_person_id", athlete)
            .eq("discipline_code", code)
            .eq("status", "final")
            .order("shot_date", { ascending: false })
            .order("shot_time", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + 499),
        );
        results.push(...page);
        if (page.length < 500) return results;
      }
    },
  });
  if (!q.data) return <Status q={q} />;
  if (q.isError) return <Status q={q} />;
  if (edit)
    return (
      <Entry
        {...{ db, athlete, code }}
        edit={edit.id ? edit : null}
        close={() => setEdit(null)}
      />
    );
  const factor = ["FREE15", "CENTER15", "STD15"].includes(code) ? 2 : 1;
  const order = new Map(segments.data?.map((s, i) => [s.id, i]));
  const rows = q.data
    .filter((r) => matches(r, f))
    .map((r) => ({
      ...r,
      result_series: (r.result_series || [])
        .map((x) => ({ ...x, score: Number(x.score) * factor }))
        .sort(
          (a, b) =>
            (order.get(a.segment_id) ?? a.segment_id) -
              (order.get(b.segment_id) ?? b.segment_id) ||
            a.series_number - b.series_number,
        ),
    }));
  const totals = rows.map((r) => sum(r.result_series.map((s) => s.score)));
  const change = (e) => set({ ...f, [e.target.name]: e.target.value });
  const menu = (name, label, opts) => (
    <Field
      {...{ name, label }}
      choices={[["", "Alle"], ...Object.entries(opts)]}
      optional
      onChange={change}
    />
  );
  return (
    <>
      {record && <button onClick={() => setEdit({})}>Indberet resultat</button>}
      <details>
        <summary>Periode og filtre</summary>
        <button
          className="outline-action"
          onClick={() => {
            q.refetch();
            available.refetch();
            if (year) target.refetch();
            national.refetch();
          }}
        >
          Opdatér statistik
        </button>
        <div className="grid gap-3 sm:grid-cols-2" key={f.reset}>
          <Field
            type="date"
            name="from"
            label="Fra"
            optional
            onChange={change}
          />
          <Field type="date" name="to" label="Til" optional onChange={change} />
          {menu("place", "Bane", { home: "Hjemme", away: "Ude" })}
          {menu("kind", "Type", {
            training: "Træning",
            competition: "Konkurrence",
          })}
          {menu("time", "Tidspunkt", {
            morning: "05:00–11:59",
            afternoon: "12:00–16:59",
            evening: "17:00–04:59",
          })}
          {menu("duration", "Varighed", {
            short: "Under 50 min",
            medium: "50–60 min",
            long: "Over 60 min",
            custom: "Vælg selv",
          })}
          {f.duration === "custom" && (
            <>
              <Field
                label="Grænse"
                name="operator"
                value={f.operator}
                choices={[
                  ["under", "Under"],
                  ["over", "Over"],
                ]}
                onChange={change}
              />
              <Field
                type="number"
                label="Minutter"
                value={f.minutes}
                min="0"
                name="minutes"
                max="600"
                onChange={change}
              />
            </>
          )}
          <button onClick={() => set({ reset: Date.now() })}>
            Nulstil filtre
          </button>
        </div>
      </details>
      <p>
        {rows.length} af {q.data.length} resultater{" "}
        {factor === 2 && "· Omregnet til 10-skudsserier"}
      </p>
      {rows.length > 0 && rows.every((r) => r.result_series.length) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {["Seneste", "Gennemsnit", "Personlig rekord", 5, 10, 20].map(
            (n, i) => (
              <div className="metric" key={n}>
                {i < 3 ? n : "Seneste " + n}
                <strong>
                  {fmt(
                    i < 3
                      ? [
                          totals[0],
                          sum(totals) / rows.length,
                          Math.max(...totals),
                        ][i]
                      : sum(totals.slice(0, n)) / Math.min(n, rows.length),
                  )}
                </strong>
              </div>
            ),
          )}
        </div>
      )}
      <details>
        <summary>Udtagelseskrav og trend</summary>
        <label className="choice-row">
          <input
            type="checkbox"
            checked={trend}
            onChange={() => toggle(!trend)}
          />
          Trend
        </label>
        {context?.[0] && !context[0].country_code && (
          <p>
            Primær klub mangler land. <Link to="/min-profil">Min profil</Link>
          </p>
        )}
        {available.isError || available.isPending ? (
          <Status q={available} />
        ) : !year ? (
          <p>Ingen tilgængelige krav for denne skytte og disciplin.</p>
        ) : (
          <>
            <Field
              label="Sæson"
              key={year}
              value={year}
              choices={years.map((y) => [y, y + "/" + (y + 1)])}
              onChange={(e) => {
                season(+e.target.value);
                pick([]);
              }}
            />
            {target.isError || target.isPending ? (
              <Status q={target} />
            ) : (
              <>
                <p>
                  {{
                    dame: "Dame",
                    herre: "Herre",
                    dame_junior: "Dame junior",
                    herre_junior: "Herre junior",
                  }[category] || "Konkurrenceklasse mangler"}
                </p>
                {[...new Map(targets.map((r) => [keyOf(r), r]))].map(
                  ([n, item]) => (
                    <label key={n} className="choice-row">
                      <input
                        type="checkbox"
                        checked={selected.includes(n)}
                        onChange={(e) =>
                          pick(
                            e.target.checked
                              ? [...selected, n]
                              : selected.filter((x) => x !== n),
                          )
                        }
                      />
                      {name(item)}{" "}
                      {!item.reference_competition && item.detail && (
                        <small>({item.detail})</small>
                      )}
                    </label>
                  ),
                )}
              </>
            )}
          </>
        )}
      </details>
      {lines.map((l, i) => (
        <b key={i} style={{ color: l.color }}>
          {l.name} {l.detail && <small>({l.detail})</small>} · {fmt(+l.points)}
        </b>
      ))}
      {!rows.length ? (
        <p>Ingen resultater at vise.</p>
      ) : rows.some((r) => !r.result_series.length) ? (
        <p>Seriedata mangler.</p>
      ) : (
        <Progress
          {...{ rows, totals, lines, trend }}
          segments={segments.data}
        />
      )}
      <h2>Resultathistorik</h2>
      {rows.map((r, i) => (
        <details key={r.id}>
          <summary>
            {formatDate(r.shot_date)} {r.shot_time?.slice(0, 5)} ·{" "}
            {fmt(totals[i])}
          </summary>
          <p>
            {r.kind === "training" ? "Træning" : "Konkurrence"} ·{" "}
            {r.at_home ? "Hjemme" : "Ude"}{" "}
            {r.duration_minutes && " · " + r.duration_minutes + " min"}
          </p>
          <p>{r.result_series.map((s) => fmt(s.score)).join(" · ")}</p>
          <p>{r.note}</p>
          <button onClick={() => setEdit(q.data.find((x) => x.id === r.id))}>
            Ret serier
          </button>
        </details>
      ))}
    </>
  );
}
