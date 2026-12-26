import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { read, Feedback } from "./Tools";

export default function Qualifications({ db, person, requested }) {
  const [group, setGroup] = useState(requested);
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("dame");
  const [year, setYear] = useState(
    new Date().toLocaleDateString("da-DK", {
      year: "numeric",
      timeZone: "Europe/Copenhagen",
    }),
  );
  const q = useQuery({
    queryKey: ["qualification-options", person],
    queryFn: () =>
      Promise.all(
        ["qualification_coach_groups", "discipline_catalog"].map((name) =>
          read(db.rpc(name)),
        ),
      ),
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const [groups, catalog] = q.data;
  if (!groups.length) return <p>Du har ikke adgang til at ændre gruppekrav.</p>;
  const id =
    groups.find((g) => g.group_id === group)?.group_id || groups[0].group_id;
  const options = catalog.filter(
    (d) => d.active && (!d.group_id || d.group_id === id),
  );
  const selected =
    options.find((d) => d.code === code)?.code || options[0]?.code;
  const scope = {
    p_group_id: id,
    p_code: selected,
    p_class: category,
    p_season: Number(year),
  };
  return (
    <div className="grid gap-4">
      <section className="panel grid gap-4">
        <h1>Gruppens udtagelseskrav</h1>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Gruppe
            <select value={id} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((g) => (
                <option key={g.group_id} value={g.group_id}>
                  {g.group_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Disciplin
            <select
              value={selected || ""}
              onChange={(e) => setCode(e.target.value)}
            >
              {options.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                  {d.group_id ? " · v" + d.format_version : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Klasse
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {Object.entries({
                dame: "Dame",
                herre: "Herre",
                dame_junior: "Dame junior",
                herre_junior: "Herre junior",
                all: "Alle klasser",
              }).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sæson
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              {Array.from({ length: 101 }, (_, i) => 2000 + i).map((y) => (
                <option key={y} value={y}>
                  {y}/{y + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      {selected ? (
        <Targets key={JSON.stringify(scope)} {...{ scope, db, person }} />
      ) : (
        <p>Gruppen har ingen aktive discipliner.</p>
      )}
    </div>
  );
}
function Targets({ scope, db, person }) {
  const [target, setTarget] = useState("");
  const [source, setSource] = useState("");
  const { p_group_id, ...national } = scope;
  const q = useQuery({
    queryKey: ["targets", person, scope],
    queryFn: () =>
      Promise.all([
        read(db.rpc("coach_qualification_targets", scope)),
        read(db.rpc("qualification_copy_sources", national)),
      ]),
  });
  const save = useMutation({
    mutationFn: async ({ copy, args }) => {
      const result = await read(
        db.rpc(
          copy
            ? "copy_national_qualification_targets"
            : "save_group_qualification_target",
          { ...scope, ...args },
        ),
      );
      await q.refetch();
      setTarget(copy ? "" : result);
      return copy
        ? result
          ? result + " krav er kopieret til gruppen."
          : "Gruppen har allerede de valgte krav."
        : "Kravet er gemt.";
    },
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const [entries, sources] = q.data;
  const row = entries.find((r) => r.id === target);
  const country = sources.find((s) => s.country_code === source) || sources[0];
  return (
    <fieldset className="panel grid gap-4 min-w-0" disabled={save.isPending}>
      <h2>Gruppekrav ({entries.length})</h2>
      <label>
        Vælg krav
        <select
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            save.reset();
          }}
        >
          <option value="">Nyt krav</option>
          {entries.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.points} point
            </option>
          ))}
        </select>
      </label>
      <form
        className="grid gap-3"
        key={target}
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget.elements;
          save.mutate({
            args: {
              p_id: row?.id ?? null,
              p_updated_at: row?.updated_at ?? null,
              p_name: f.title.value.trim(),
              p_points: f.points.valueAsNumber,
            },
          });
        }}
      >
        <label>
          Navn på krav
          <input
            name="title"
            required
            maxLength={100}
            defaultValue={row?.name || ""}
          />
        </label>
        <label>
          Point
          <input
            name="points"
            required
            type="number"
            step="0.1"
            min="0"
            max={row?.max_points ?? undefined}
            defaultValue={row?.points ?? ""}
          />
        </label>
        <button>Gem krav</button>
      </form>
      {country && (
        <details>
          <summary>Kopiér nationale krav</summary>
          <label>
            National udgiver
            <select
              value={country.country_code}
              onChange={(e) => setSource(e.target.value)}
            >
              {sources.map((s) => (
                <option key={s.country_code} value={s.country_code}>
                  {s.country_code} · {s.organization_name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-3 mt-3">
            {["EM", "VM"].map((c) => (
              <button
                key={c}
                disabled={!country.competitions?.includes(c)}
                onClick={() =>
                  save.mutate({
                    copy: true,
                    args: { p_country: country.country_code, p_competition: c },
                  })
                }
              >
                Kopiér {c}-krav
              </button>
            ))}
          </div>
        </details>
      )}
      {save.isError ? (
        <p role="alert">Kunne ikke gemme. {save.error.message}</p>
      ) : (
        <p role="status">{save.isPending ? "Gemmer…" : save.data}</p>
      )}
    </fieldset>
  );
}
