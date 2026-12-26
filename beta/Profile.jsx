import { distances } from "./acceptance.mjs";
import { Avatar, Clubs } from "./Personal";
import Contact, { Access } from "./Contact";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDate } from "../display-dates";
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export default function Profile({ db, person, sb, user }) {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["identity", person.id],
    queryFn: async () => {
      const [identity, setup] = await Promise.all([
        read(
          db
            .from("people")
            .select("full_name,date_of_birth")
            .eq("id", person.id)
            .single(),
        ),
        read(db.rpc("my_profile_setup")),
      ]);
      return { ...identity, ...setup[0] };
    },
  });
  const [edit, setEdit] = useState(false);
  const [copy, setCopy] = useState("");
  const save = useMutation({
    mutationFn: ({ name, args }) => read(db.rpc(name, args)),
    onSuccess: async () => {
      await Promise.all(
        ["identity", "profile", "setup"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
      setEdit(false);
    },
  });
  const data = q.data;
  if (!data)
    return q.isError ? (
      <button onClick={() => q.refetch()}>Hent profil igen</button>
    ) : (
      <p>Henter profil…</p>
    );
  const category = data.required || data.confirmed;
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const args = {
      p_full_name: form.get("name").trim(),
      p_birth_date: form.get("date") || null,
    };
    if (category)
      Object.assign(args, {
        p_category: form.get("category"),
        p_confirm_name: form.has("confirm"),
      });
    save.mutate({
      name: category ? "save_competition_profile" : "update_my_identity",
      args,
    });
  }
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section className="panel grid gap-4">
        <h1>Min profil</h1>
        <Avatar sb={sb} user={user} name={person.full_name} edit />
        {edit || data.required ? (
          <form className="grid gap-4 w-full" onSubmit={submit}>
            <label>
              Fulde navn
              <input
                required
                pattern=".*\S.*"
                name="name"
                defaultValue={data.full_name}
              />
            </label>
            <label>
              Fødselsdato
              <input
                type="date"
                name="date"
                required={category}
                defaultValue={data.date_of_birth}
              />
            </label>
            {category && (
              <label>
                Konkurrencekategori
                <select
                  name="category"
                  required
                  defaultValue={data.category || ""}
                >
                  <option value="">Vælg kategori</option>
                  <option value="dame">Dame</option>
                  <option value="herre">Herre</option>
                </select>
              </label>
            )}
            {data.required && (
              <label>
                <input name="confirm" type="checkbox" required /> Jeg bekræfter
                mit navn
              </label>
            )}
            <button disabled={save.isPending}>Gem oplysninger</button>
            {!data.required && (
              <button
                disabled={save.isPending}
                type="button"
                onClick={() => {
                  save.reset();
                  setEdit(false);
                }}
              >
                Annuller
              </button>
            )}
          </form>
        ) : (
          <>
            <h2>{data.full_name}</h2>
            <p>Fødselsdato · {formatDate(data.date_of_birth)}</p>
            {data.category && (
              <p>
                Konkurrencekategori ·{" "}
                {data.category === "dame" ? "Dame" : "Herre"}
              </p>
            )}
            <button
              onClick={() => {
                save.reset();
                setEdit(true);
              }}
            >
              Ret oplysninger
            </button>
          </>
        )}
        {save.isError && (
          <p role="alert">
            Kunne ikke gemme dine oplysninger. Kontrollér felterne og prøv igen.
          </p>
        )}
        {save.isSuccess && <p role="status">Oplysninger gemt.</p>}
        <Contact db={db} id={person.id} />
        <Contact db={db} id={person.id} share />
        <Access db={db} id={person.id} />
        <details>
          <summary>Performio-id</summary>
          <p className="break-all">{person.id}</p>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(person.id);
                setCopy("Kopieret");
              } catch {
                setCopy("Markér og kopiér id’et ovenfor.");
              }
            }}
          >
            Kopiér id
          </button>
          <small role="status">{copy}</small>
        </details>
        <details>
          <summary>Sletning af min Performio-profil</summary>
          <p>
            Vil du have din profil slettet på tværs af grupper, kan du skrive
            til Emil Strandgaard. Han kontakter dig direkte for at bekræfte din
            anmodning.
          </p>
          <a
            className="more"
            href="mailto:emstrander@gmail.com?subject=Anmodning%20om%20sletning%20af%20Performio-profil"
          >
            Skriv til Emil
          </a>
        </details>
      </section>
      <section className="panel grid gap-4">
        <h2>Grupper og klubber</h2>
        <p>{person.names || "Ingen aktive tilknytninger"}</p>
        <Clubs db={db} person={person} />
        <Disciplines db={db} id={person.id} />
      </section>
    </div>
  );
}
function Disciplines({ db, id }) {
  const client = useQueryClient();
  const [search, filter] = useState("");
  const [changes, set] = useState(null);
  const q = useQuery({
    queryKey: ["choices", id],
    queryFn: () =>
      Promise.all([
        read(db.rpc("discipline_catalog")),
        read(
          db
            .from("athlete_disciplines")
            .select("discipline_code")
            .eq("person_id", id),
        ),
      ]),
  });
  const save = useMutation({
    mutationFn: (codes) =>
      read(db.rpc("set_my_disciplines", { p_codes: codes })),
    onSuccess: async (_, codes) => {
      client.setQueryData(["choices", id], (old) => [
        old[0],
        codes.map((discipline_code) => ({ discipline_code })),
      ]);
      set(null);
      await client.invalidateQueries({ queryKey: ["disciplines", id] });
    },
  });
  if (!q.data)
    return q.isError ? (
      <button onClick={() => q.refetch()}>Hent discipliner igen</button>
    ) : (
      <p>Henter discipliner…</p>
    );
  const [items, rows] = q.data;
  const chosen = changes || rows.map((x) => x.discipline_code);
  const name = (x) =>
    x.name +
    (x.group_name ? " · " + x.group_name + " · v" + x.format_version : "");
  const options = items.filter(
    (x) =>
      x.selectable &&
      name(x).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <>
      <h2>Mine discipliner</h2>
      <ul>
        {chosen.map((code) => (
          <li key={code}>
            {items.find((x) => x.code === code)
              ? name(items.find((x) => x.code === code))
              : code}
          </li>
        ))}
      </ul>
      <details>
        <summary>Vælg discipliner · {chosen.length} valgt</summary>
        <fieldset disabled={save.isPending} className="grid gap-3 mt-4">
          <input
            type="search"
            aria-label="Søg i discipliner"
            placeholder="Søg i discipliner"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          {!options.length && <p>Ingen discipliner fundet.</p>}
          {distances(items).map(([title, items]) => {
            const matching = items.filter((x) => options.includes(x));
            return matching.length ? (
              <details
                key={title + Boolean(search.trim())}
                open={search.trim() ? true : undefined}
              >
                <summary>
                  {title} ·{" "}
                  {items.filter((x) => chosen.includes(x.code)).length} valgt
                </summary>
                <div className="grid gap-2">
                  {matching.map((x) => (
                    <label key={x.code}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(x.code)}
                        onChange={(e) => {
                          save.reset();
                          set(
                            e.target.checked
                              ? [...chosen, x.code]
                              : chosen.filter((c) => c !== x.code),
                          );
                        }}
                      />{" "}
                      {name(x)}
                    </label>
                  ))}
                </div>
              </details>
            ) : null;
          })}
          <button disabled={!changes} onClick={() => save.mutate(chosen)}>
            Gem discipliner
          </button>
        </fieldset>
      </details>
      {save.isError && <p role="alert">Kunne ikke gemme disciplinerne.</p>}
      {save.isSuccess && <p role="status">Discipliner gemt.</p>}
    </>
  );
}
