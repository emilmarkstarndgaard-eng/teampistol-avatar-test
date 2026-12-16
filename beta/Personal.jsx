import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { read, Feedback } from "./Tools";
export function Avatar({ sb, user, name, edit = false }) {
  const [url, setUrl] = useState("");
  const client = useQueryClient();
  const storage = sb.storage.from("tp-avatars-dev");
  const path = user + "/avatar.jpg";
  const queryKey = ["photo", user];
  const q = useQuery({
    queryKey,
    queryFn: async () => {
      const { data } = await storage.download(path);
      return data || null;
    },
    staleTime: 300000,
  });
  useEffect(() => {
    if (!q.data) {
      setUrl("");
      return;
    }
    const src = URL.createObjectURL(q.data);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [q.data]);
  const upload = useMutation({
    mutationFn: async (file) => {
      if (
        !file ||
        file.type !== "image/jpeg" ||
        file.size > 2097152 ||
        new Uint8Array(await file.slice(0, 3).arrayBuffer()).join() !==
          "255,216,255"
      )
        throw Error("Vælg et JPEG-billede på højst 2 MB.");
      const { error } = await storage.upload(path, file, {
        upsert: true,
        contentType: "image/jpeg",
        cacheControl: "0",
      });
      if (error) throw Error("Billedet kunne ikke gemmes.");
      return file;
    },
    onSuccess: (file) => client.setQueryData(queryKey, file),
  });
  return (
    <div className="flex items-center gap-4 flex-wrap">
      <div className="portrait">
        {url ? (
          <img alt="Profilbillede" src={url} />
        ) : (
          name
            ?.split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((s) => s[0])
            .join("")
        )}
      </div>
      {edit && (
        <details className="min-w-0">
          <summary>Skift profilbillede</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              upload.mutate(e.target.elements.photo.files[0]);
            }}
          >
            <label>
              JPEG · højst 2 MB
              <input
                type="file"
                name="photo"
                accept="image/jpeg"
                required
                onChange={() => upload.reset()}
              />
            </label>
            <button className="mt-3" disabled={upload.isPending}>
              Gem billede
            </button>
            {upload.isError && <p role="alert">{upload.error.message}</p>}
            {upload.isSuccess && <p role="status">Billede gemt.</p>}
          </form>
        </details>
      )}
    </div>
  );
}
export function Clubs({ db, person }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [text, setText] = useState("");
  const [query, update] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => update(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const q = useQuery({
    queryKey: ["clubSearch", query],
    enabled: query.length >= 2,
    queryFn: () => read(db.rpc("search_club_directory", { p_query: query })),
  });
  const save = useMutation({
    mutationFn: ({ clubs, primary }) =>
      read(
        db.rpc("set_my_clubs", {
          p_club_ids: clubs.map((c) => c.id),
          p_primary: primary || null,
        }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["profile"] });
      setDraft(null);
      setText("");
    },
  });
  const { clubs, primary } = draft || person;
  function change(clubs, primaryId = primary) {
    save.reset();
    setDraft({
      clubs,
      primary: clubs.some((c) => c.id === primaryId) ? primaryId : "",
    });
  }
  const matches =
    q.data?.filter((c) => !clubs.some((item) => item.id === c.id)) || [];
  return (
    <details>
      <summary>Vælg klubber · {clubs.length} valgt</summary>
      <fieldset className="grid gap-3 mt-4" disabled={save.isPending}>
        {clubs.map((c) => (
          <div key={c.id} className="person">
            <b>{c.name}</b>
            <button
              className="outline-action"
              aria-label={"Fjern " + c.name}
              onClick={() => change(clubs.filter((item) => item.id !== c.id))}
            >
              Fjern
            </button>
          </div>
        ))}
        <label>
          Søg i klubkataloget
          <input
            type="search"
            value={text}
            placeholder="Skriv mindst to tegn"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {query.length >= 2 &&
          query === text.trim() &&
          (!q.data || q.isError ? (
            <Feedback query={q} />
          ) : matches.length ? (
            matches.slice(0, 8).map((c) => (
              <div className="person" key={c.id}>
                {c.name} · {c.country_code}
                <button onClick={() => change([...clubs, c])}>Tilføj</button>
              </div>
            ))
          ) : (
            <p>Ingen flere klubber fundet.</p>
          ))}
        <label>
          Primær klub
          <select
            value={primary}
            onChange={(e) => change(clubs, e.target.value)}
          >
            <option value="">Ingen primær klub</option>
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <small>
          Din primære klub afgør, hvilke nationale udtagelseskrav du ser.
        </small>
        <button disabled={!draft} onClick={() => save.mutate(draft)}>
          Gem klubber
        </button>
        {save.isError && <p role="alert">Klubberne kunne ikke gemmes.</p>}
        {save.isSuccess && <p role="status">Klubberne er gemt.</p>}
      </fieldset>
      <details className="mt-4">
        <summary>Mangler din klub?</summary>
        <ClubRequest db={db} id={person.id} />
      </details>
    </details>
  );
}
function ClubRequest({ db, id }) {
  const q = useQuery({
    queryKey: ["clubRequests", id],
    queryFn: () => read(db.rpc("my_catalog_club_requests")),
  });
  const request = useMutation({
    mutationFn: (args) => read(db.rpc("request_catalog_club", args)),
    onSuccess: () => q.refetch(),
  });
  return (
    <form
      className="grid gap-3 mt-3 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const f = e.currentTarget;
        request.mutate(
          {
            p_name: f.elements.club.value.trim(),
            p_country: f.elements.country.value.toUpperCase(),
          },
          { onSuccess: () => f.reset() },
        );
      }}
    >
      <label>
        Klubnavn
        <input name="club" required />
      </label>
      <label>
        Landekode
        <input
          name="country"
          required
          pattern="[a-zA-Z]{2}"
          defaultValue="DK"
        />
      </label>
      <button disabled={request.isPending}>Anmod om oprettelse</button>
      {request.isSuccess && (
        <p role="status">Anmodning sendt til godkendelse.</p>
      )}
      {request.isError && <p role="alert">Anmodningen kunne ikke sendes.</p>}
      {q.data?.map((row, i) => (
        <small key={i}>
          {row.club_name || row.name} ·{" "}
          {
            {
              pending: "Afventer godkendelse",
              approved: "Godkendt",
              rejected: "Afvist",
            }[row.status]
          }
        </small>
      ))}
    </form>
  );
}
