import { byPerson } from "./acceptance.mjs";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { read, Feedback } from "./Tools";
const fields = [
  ["email", "E-mail", "email"],
  ["phone", "Telefon", "tel"],
  ["address_line1", "Adresse"],
  ["postal_code", "Postnummer"],
  ["city", "By"],
];
const sharing = [
  ["share_email", "Del e-mail"],
  ["share_phone", "Del telefon"],
  ["share_clubs", "Del klubber"],
];
function Settings({ db, id, share }) {
  const table = share ? "contact_sharing" : "person_contacts";
  const options = share ? sharing : fields;
  const queryKey = ["settings", id, table];
  const client = useQueryClient();
  const q = useQuery({
    queryKey,
    queryFn: async () =>
      (await read(
        db
          .from(table)
          .select(options.map(([key]) => key).join(","))
          .eq("person_id", id)
          .maybeSingle(),
      )) || {},
  });
  const save = useMutation({
    mutationFn: (payload) =>
      read(
        db
          .from(table)
          .upsert({ person_id: id, ...payload }, { onConflict: "person_id" }),
      ),
    onSuccess: (_, payload) => {
      client.setQueryData(queryKey, payload);
      client.invalidateQueries({ queryKey: ["access", id] });
    },
  });
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    save.mutate(
      Object.fromEntries(
        options.map(([key]) => [
          key,
          share ? form.has(key) : form.get(key).trim() || null,
        ]),
      ),
    );
  }
  if (!q.data || q.isError) return <Feedback query={q} />;
  return (
    <form
      className="w-full"
      onSubmit={submit}
      onChange={() => {
        if (!save.isPending) save.reset();
      }}
    >
      <fieldset disabled={save.isPending} className="grid gap-3 mt-4">
        {options.map(([key, label, type]) => (
          <label key={key}>
            {share ? (
              <>
                <input
                  type="checkbox"
                  name={key}
                  defaultChecked={!!q.data[key]}
                />{" "}
                {label}
              </>
            ) : (
              <>
                {label}
                <input
                  type={type || "text"}
                  name={key}
                  defaultValue={q.data[key] || ""}
                />
              </>
            )}
          </label>
        ))}
        <button>
          {save.isPending
            ? "Gemmer…"
            : share
              ? "Gem deling"
              : "Gem kontaktoplysninger"}
        </button>
        {save.isSuccess && <p role="status">Ændringerne er gemt.</p>}
        {save.isError && (
          <p role="alert">
            Kunne ikke gemme. Kontrollér oplysningerne og prøv igen.
          </p>
        )}
      </fieldset>
    </form>
  );
}
export default function Contact({ db, id, share = false }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{share ? "Deling" : "Kontaktoplysninger"}</summary>
      {open && <Settings {...{ db, id, share }} />}
    </details>
  );
}
export function Access({ db, id }) {
  const [open, toggle] = useState(false);
  const q = useQuery({
    queryKey: ["access", id],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const [rows, guests] = await Promise.all(
        ["my_access_overview", "my_guest_result_choices"].map((name) =>
          read(db.rpc(name)),
        ),
      );
      return { rows, guests };
    },
  });
  const change = useMutation({
    mutationFn: (guest) =>
      read(
        db.rpc("set_my_guest_result_consent", {
          p_group_id: guest.group_id,
          p_guest_id: guest.guest_id,
          p_allow: !guest.approved,
        }),
      ),
    onSuccess: () => q.refetch(),
  });
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Hvem har adgang?</summary>
      {open &&
        (!q.data || q.isError ? (
          <Feedback query={q} />
        ) : (
          <>
            <p>Trænere og gæstetrænere med adgang via dine grupper</p>
            {!q.data.rows.length && <p>Ingen registrerede træneradgange.</p>}
            {byPerson(q.data.rows, "viewer_person_id").map((group) => (
              <div className="person" key={group[0].viewer_person_id}>
                <div>
                  <b>{group[0].viewer_name}</b>
                  {group.map((r, i) => (
                    <div key={i}>
                      <small>
                        {r.group_name} ·{" "}
                        {{ group_coach: "Træner", guest_coach: "Gæstetræner" }[
                          r.access_kind
                        ] || "Anden rolle"}
                      </small>
                      <small>
                        {[
                          r.can_see_results && "Resultater",
                          r.can_see_contact && "Kontaktoplysninger",
                          r.can_see_agreement && "Atletaftale",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Ingen delte oplysninger"}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <h2 className="mt-4">Gæstetrænere</h2>
            {!q.data.guests.length && <p>Ingen tilknyttede gæstetrænere.</p>}
            {q.data.guests.length > 0 && (
              <p>
                Den senest godkendte atletaftale kan deles særskilt under
                Atletaftaler.
              </p>
            )}
            {q.data.guests.map((g) => (
              <div key={g.group_id + g.guest_id} className="person">
                <div>
                  <b>{g.guest_name}</b>
                  <small>{g.group_name}</small>
                </div>
                <button
                  disabled={q.isFetching || change.isPending}
                  onClick={() => change.mutate(g)}
                >
                  {g.approved
                    ? "Fjern adgang"
                    : "Godkend adgang til resultater"}
                </button>
              </div>
            ))}
            {change.isError && <p role="alert">Adgangen kunne ikke ændres.</p>}
            {change.isSuccess && <p role="status">Adgangen er opdateret.</p>}
          </>
        ))}
    </details>
  );
}

export function Contacts({ db, id }) {
  const [search, set] = useState("");
  const q = useQuery({
    queryKey: ["contacts", id],
    queryFn: () => read(db.rpc("shared_contact_book")),
    staleTime: 0,
    gcTime: 0,
  });
  if (!q.data || q.isError) return <Feedback query={q} />;
  const rows = byPerson(q.data, "person_id")
    .map(([r]) => r)
    .filter(
      (r) =>
        r.person_id !== id &&
        [r.display_name, r.email, r.phone, ...(r.clubs || [])]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => a.display_name.localeCompare(b.display_name, "da"));
  return (
    <section className="panel">
      <h1>Kontakter</h1>
      <label>
        Søg i dine grupper
        <input
          type="search"
          value={search}
          onChange={(e) => set(e.target.value)}
          placeholder="Navn, klub, telefon eller e-mail"
        />
      </label>
      {!rows.length && (
        <p>
          {search
            ? "Ingen kontakter matcher søgningen."
            : "Ingen delte kontakter i dine grupper."}
        </p>
      )}
      <ul>
        {rows.map((r) => (
          <li className="compact-row" key={r.person_id}>
            <div>
              <b>{r.display_name}</b>
              <small>{r.clubs?.join(" · ")}</small>
            </div>
            <div>
              {r.email && (
                <a className="block more" href={"mailto:" + r.email}>
                  {r.email}
                </a>
              )}
              {r.phone && (
                <a className="block more" href={"tel:" + r.phone}>
                  {r.phone}
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
