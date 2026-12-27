import React, { useState } from "react";
import { Action, Field, Load, rpc, options, Search } from "./Controls";
import { read } from "./Tools";
function policyDraft(groupName, contact = {}) {
  return [
    "Privatlivspolitik for " + groupName,
    "Hvem har ansvaret for dine oplysninger?",
    (contact.controller_name || "[Dataansvarliges fulde navn]") +
      " er dataansvarlig for gruppens behandling af dine oplysninger.",
    contact.postal_address || "[Postadresse]",
    "Kontakt: " + (contact.contact_email || "[Gruppens e-mailadresse]"),
    "Hvilke oplysninger bruger vi, og hvorfor?",
    "Vi bruger Performio til [beskriv gruppens formål, fx medlemsadministration, træning og aktiviteter]. Vi registrerer [angiv de relevante oplysninger], som vi får fra [angiv kilderne]. Vores behandlingsgrundlag er [angiv grundlaget for hvert formål].",
    "Hvem har adgang til oplysningerne?",
    "Vi giver adgang til [angiv roller og modtagere] i det omfang, det er nødvendigt for deres opgaver. [Beskriv eventuelle databehandlere, videregivelser og overførsler uden for EU/EØS.]",
    "Hvor længe gemmer vi oplysningerne?",
    "Vi opbevarer oplysningerne i [angiv slettefrister eller kriterier for opbevaring].",
    "Dine rettigheder",
    "Skriv til os, hvis du vil bede om indsigt eller rettelse. Afhængigt af vores behandling kan du også bede om sletning eller begrænsning, gøre indsigelse, trække et eventuelt samtykke tilbage eller bede om at få oplysninger udleveret. Du kan klage til Datatilsynet på https://www.datatilsynet.dk/.",
    "Du kan læse om Performios egen behandling på https://performio.dk/privacy.html.",
  ].join("\n\n");
}
const fields = [
  ["name", "Afsnittets navn", { type: "text", maxLength: 100 }],
  [
    "series_count",
    "Antal serier",
    { type: "number", min: 1, max: 50, step: 1 },
  ],
  [
    "shots_per_series",
    "Skud pr. serie",
    { type: "number", min: 1, max: 100, step: 1 },
  ],
  [
    "max_series_score",
    "Maks. point pr. serie",
    { type: "number", min: 0.1, max: 9999, step: 0.1 },
  ],
];
const blank = {
  name: "",
  series_count: "",
  shots_per_series: "",
  max_series_score: "",
  score_step: 1,
};
function Privacy({ db, groupId, name, contact }) {
  const [message, set] = useState("");
  const draft = policyDraft(name, contact);
  return (
    <>
      <p>
        Gemte oplysninger er offentligt tilgængelige via gruppens kontaktlink.
      </p>
      {contact?.controller_name && (
        <a
          href={
            "https://performio.dk/privacy.html?group=" +
            encodeURIComponent(groupId)
          }
          target="_blank"
          rel="noopener noreferrer"
          className="more"
        >
          Se gruppens kontaktoplysninger ↗
        </a>
      )}
      <Action
        ask="Offentliggør kontaktoplysningerne?"
        label="Gem kontakt"
        run={({ values: v }) =>
          rpc(db, "save_group_privacy_contact", {
            p_group_id: groupId,
            p_controller_name: v.controller.trim(),
            p_postal_address: v.address.trim(),
            p_contact_email: v.email.trim(),
          })
        }
      >
        <Field
          label="Dataansvarlig"
          name="controller"
          value={contact?.controller_name || name}
        />
        <Field
          label="Postadresse"
          name="address"
          value={contact?.postal_address}
        />
        <Field
          label="Gruppens e-mail"
          name="email"
          type="email"
          value={contact?.contact_email}
        />
      </Action>
      <details>
        <summary>Udkast til privatlivspolitik</summary>
        <p>
          Gem kontaktoplysningerne først. Tilpas udkastet, inden du selv sender
          det.
        </p>
        <textarea aria-label="Udkast" readOnly rows={10} value={draft} />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft);
              set("Kopieret.");
            } catch {
              set("Markér og kopiér teksten ovenfor.");
            }
          }}
        >
          Kopiér udkast
        </button>
        <p role="status">{message}</p>
      </details>
    </>
  );
}
function Segments({ db, groupId, source, rows, after }) {
  const [parts, set] = useState(() =>
    (rows.length ? rows : [blank]).map((r, i) => ({
      ...r,
      key: i,
      max_series_score: r.max_series_score ?? r.shots_per_series * 10,
      score_step: r.score_step ?? 0.1,
    })),
  );
  const previous = source?.group_id ? source.code : null;
  return (
    <Action
      label={previous ? "Udgiv ny version" : "Udgiv disciplin"}
      ask={
        previous
          ? "Udgiv ny version? Tidligere resultater bliver på den gamle version."
          : "Udgiv disciplinen for gruppen?"
      }
      after={after}
      run={({ values: v }) =>
        rpc(db, "admin_publish_group_discipline", {
          p_group_id: groupId,
          p_name: v.title.trim(),
          p_previous_code: previous,
          p_segments: parts.map((_, i) =>
            Object.fromEntries(
              [...fields, ["score_step"]].map(([key]) => [
                key,
                key === "name" ? v[key + i].trim() : +v[key + i],
              ]),
            ),
          ),
        })
      }
    >
      <Field label="Disciplinens navn" name="title" value={source?.name} />
      {parts.map((p, i) => (
        <fieldset key={p.key} className="grid gap-3 sm:grid-cols-2 min-w-0">
          <legend>Afsnit {i + 1}</legend>
          {fields.map(([name, label, props]) => (
            <Field
              key={name}
              name={name + i}
              label={label}
              {...props}
              value={p[name]}
              onChange={(e) =>
                set(
                  parts.map((r) =>
                    r === p ? { ...p, [name]: e.target.value } : r,
                  ),
                )
              }
            />
          ))}
          <Field
            label="Pointtrin"
            name={"score_step" + i}
            choices={[
              [1, "Hele point"],
              [0.1, "Tiendedele"],
            ]}
            value={p.score_step}
          />
          <button
            type="button"
            className="outline-action"
            disabled={parts.length === 1}
            onClick={() => set(parts.filter((x) => x !== p))}
          >
            Fjern afsnit
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="outline-action"
        disabled={parts.length >= 12}
        onClick={() => set([...parts, { ...blank, key: crypto.randomUUID() }])}
      >
        Tilføj afsnit
      </button>
      <details>
        <summary>Vis resultatfelter</summary>
        {parts.map((r) => (
          <div key={r.key}>
            <b>{r.name}</b>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: Math.min(50, +r.series_count) }, (_, i) => (
                <label key={i}>
                  Serie {i + 1}
                  <input disabled />
                </label>
              ))}
            </div>
          </div>
        ))}
      </details>
    </Action>
  );
}
export function GroupSettings({ db, groupId, name }) {
  const [code, set] = useState(""),
    [notice, say] = useState("");
  return (
    <>
      <details>
        <summary>Gruppens discipliner</summary>
        <Load
          keys={["formats", groupId]}
          load={() => rpc(db, "discipline_catalog")}
        >
          {(catalog) => {
            const items = catalog.filter(
                (d) => d.active && (!d.group_id || d.group_id === groupId),
              ),
              source = items.find((d) => d.code === code);
            return (
              <>
                <Field
                  label="Udgangspunkt"
                  optional
                  value={source?.code || ""}
                  key={code}
                  choices={[
                    ["", "Ny disciplin"],
                    ...options(
                      items,
                      "code",
                      (d) =>
                        d.name + (d.group_id ? " · v" + d.format_version : ""),
                    ),
                  ]}
                  onChange={(e) => {
                    set(e.target.value);
                    say("");
                  }}
                />
                <Load
                  key={code}
                  keys={["format", code]}
                  load={() =>
                    source
                      ? read(
                          db
                            .from("discipline_segments")
                            .select(
                              "name,series_count,shots_per_series,max_series_score,score_step",
                            )
                            .eq("discipline_code", code)
                            .order("segment_order"),
                        )
                      : []
                  }
                >
                  {(rows) => (
                    <Segments
                      {...{ db, groupId, source, rows }}
                      after={(v) => {
                        set(v);
                        say("Disciplinen er udgivet.");
                      }}
                    />
                  )}
                </Load>
                <p role="status">{notice}</p>
              </>
            );
          }}
        </Load>
      </details>
      <details>
        <summary>Kontakt og privatliv</summary>
        <Load
          keys={["privacy", groupId]}
          load={() =>
            rpc(db, "admin_group_privacy_contact", { p_group_id: groupId })
          }
        >
          {(rows) => <Privacy {...{ db, groupId, name }} contact={rows[0]} />}
        </Load>
      </details>
    </>
  );
}
const country = (
  <Field
    label="Landekode"
    name="country"
    minLength={2}
    maxLength={2}
    pattern="[a-zA-Z]{2}"
  />
);
function Clubs({ db, orgs, auth }) {
  const [choice, set] = useState(""),
    [club, pick] = useState("");
  const id = choice || orgs[0].organization_id,
    code = auth.find((a) => a.organization_id === id)?.country_code;
  return (
    <details>
      <summary>Klubber og lande</summary>
      <Field
        label="Organisation"
        choices={options(orgs, "organization_id", "organization_name")}
        onChange={(e) => {
          set(e.target.value);
          pick("");
        }}
      />
      <Load
        keys={["clubs", id]}
        load={() =>
          rpc(db, "admin_clubs_for_organization", { p_organization_id: id })
        }
      >
        {(rows) => {
          const row = rows.find((c) => c.id === club) || (!code && rows[0]);
          return !code && !rows.length ? (
            <p>Ingen tilknyttede klubber.</p>
          ) : (
            <>
              <Field
                key={id + club}
                label="Klub"
                optional
                choices={[
                  ...(code ? [["", "Ny katalogklub"]] : []),
                  ...options(rows, "id", "name"),
                ]}
                value={row?.id || ""}
                onChange={(e) => pick(e.target.value)}
              />
              <Action
                key={id + club + code}
                label="Gem klub"
                after={pick}
                run={({ values: v }) =>
                  rpc(db, "admin_save_club_country", {
                    p_organization_id: id,
                    p_club_id: row?.id || null,
                    p_name: v.title.trim(),
                    p_country: v.country.toUpperCase(),
                  })
                }
              >
                <Field name="title" label="Navn" value={row?.name} />
                <Field
                  label="Landekode"
                  name="country"
                  pattern="[a-zA-Z]{2}"
                  value={code || row?.country_code}
                  readOnly={!!code}
                />
              </Action>
            </>
          );
        }}
      </Load>
    </details>
  );
}
function FindClub({ db, row, orgs }) {
  const [query, set] = useState(row?.name || "");
  return (
    <>
      <form
        className="w-full"
        onSubmit={(e) => {
          e.preventDefault();
          set(e.currentTarget.elements.query.value);
        }}
      >
        <Field
          name="query"
          type="search"
          label="Søg i klubkataloget"
          value={query}
          optional
        />
        <button className="outline-action" type="submit">
          Søg
        </button>
      </form>
      <Load
        keys={["findClub", query, row?.country_code]}
        load={() =>
          rpc(db, "search_club_directory", {
            p_query: query,
            p_country: row?.country_code,
          })
        }
      >
        {(list) => {
          const choices = options(
            list.filter((c) => row || !c.organization_id),
            "id",
            (c) => c.name + " · " + c.country_code,
          );
          return (
            <Action
              key={query}
              label={row ? "Afgør anmodning" : "Tilknyt organisation"}
              run={({ values: v }) => {
                if (!confirm("Bekræft den valgte handling?")) return false;
                if (!row)
                  return rpc(db, "admin_link_club_organization", {
                    p_club_id: v.club,
                    p_organization_id: v.org,
                  });
                if (v.action === "existing" && !v.club)
                  throw Error("Vælg en eksisterende klub.");
                return rpc(db, "admin_decide_catalog_club", {
                  p_request_id: row.id,
                  p_decision: v.action,
                  p_club_id: v.action === "existing" ? v.club : null,
                  p_name: v.title.trim(),
                });
              }}
            >
              {row ? (
                <>
                  <Field label="Klubnavn" name="title" value={row.name} />
                  <Field
                    label="Beslutning"
                    name="action"
                    choices={Object.entries({
                      existing: "Brug eksisterende klub",
                      create: "Opret klub",
                      reject: "Afvis",
                    })}
                  />
                </>
              ) : (
                <Field
                  name="org"
                  label="Forening"
                  choices={options(
                    orgs,
                    "organization_id",
                    "organization_name",
                  )}
                />
              )}
              <Field
                label="Klubpost"
                optional={!!row}
                name="club"
                choices={[["", "Vælg klub"], ...choices]}
              />
            </Action>
          );
        }}
      </Load>
    </>
  );
}
function Points({ db, args, rows }) {
  const [copy, set] = useState(null);
  return (
    <>
      <Action
        label="Hent forrige sæson"
        ask="Erstat felterne med sidste sæsons krav?"
        done="Kontrollér og gem for at udgive."
        run={async () => {
          const old = await rpc(db, "admin_national_qualification_rows", {
            ...args,
            p_season: args.p_season - 1,
          });
          if (!old.length) throw Error("Ingen krav i forrige sæson.");
          set(old);
        }}
      />
      <Action
        key={copy ? "copy" : "current"}
        label="Gem nationale krav"
        ask="Udgiv kravene for denne sæson?"
        run={({ values: v }) =>
          rpc(db, "admin_save_national_qualification_rows", {
            ...args,
            p_top8: +v.top8,
            p_top15: +v.top15,
            p_top30: +v.top30,
            p_expected_at:
              rows
                .map((r) => r.updated_at)
                .sort()
                .at(-1) ?? null,
          })
        }
      >
        {[8, 15, 30].map((n) => (
          <Field
            key={n}
            name={"top" + n}
            type="number"
            step="0.1"
            min="0"
            label={"Top " + n}
            value={(copy || rows).find((r) => r.rank === n)?.points}
          />
        ))}
      </Action>
    </>
  );
}
function Targets({ db, auth, disc }) {
  const [scope, set] = useState({});
  const menus = {
    country: [
      "Land",
      options(
        auth,
        "country_code",
        (a) => a.country_code + " · " + a.organization_name,
      ),
    ],
    code: ["Disciplin", options(disc, "code", "name")],
    class: [
      "Klasse",
      Object.entries({
        dame: "Dame",
        herre: "Herre",
        dame_junior: "Dame junior",
        herre_junior: "Herre junior",
      }),
    ],
    season: [
      "Sæson",
      Array.from({ length: 101 }, (_, i) => [
        2000 + i,
        2000 + i + "/" + (2001 + i),
      ]),
    ],
    competition: [
      "Konkurrence",
      [
        ["EM", "EM"],
        ["VM", "VM"],
      ],
    ],
  };
  const args = {
    p_country: auth[0].country_code,
    p_class: "dame",
    p_code: disc.find((d) => d.code === "AIR10")?.code || disc[0]?.code,
    p_season: new Date().getFullYear(),
    p_competition: "EM",
    ...scope,
  };
  return (
    <details>
      <summary>Nationale krav</summary>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(menus).map(([k, [label, choices]]) => (
          <Field
            key={k}
            {...{ label, choices }}
            value={args["p_" + k]}
            onChange={(e) =>
              set({
                ...scope,
                ["p_" + k]: k === "season" ? +e.target.value : e.target.value,
              })
            }
          />
        ))}
      </div>
      {args.p_code && (
        <Load
          key={JSON.stringify(args)}
          keys={["national", args]}
          load={() => rpc(db, "admin_national_qualification_rows", args)}
        >
          {(rows) => <Points {...{ db, args, rows }} />}
        </Load>
      )}
    </details>
  );
}
export function National({ db, system, person, organization }) {
  return (
    <Load
      keys={["national-options", person, !!system]}
      load={() =>
        Promise.all(
          [
            "club_management_organizations",
            "admin_national_qualification_authorities",
            "can_review_club_requests",
            "discipline_catalog",
            ...(system ? ["admin_organizations"] : []),
          ].map((n) => rpc(db, n)),
        )
      }
    >
      {([available, authorities, review, catalog, all = []]) => {
        const orgs = available.filter(
          (x) => organization && x.organization_id === organization,
        );
        const auth = organization
          ? authorities.filter((x) => x.organization_id === organization)
          : authorities;
        if (organization) all = [];

        const eligible = all.filter(
            (o) =>
              o.is_active &&
              o.organization_type === "federation" &&
              !auth.some((a) => a.organization_id === o.organization_id),
          ),
          associations = all.filter(
            (o) =>
              o.is_active && o.organization_type === "shooting_association",
          );
        return (
          <>
            {orgs.length > 0 && <Clubs {...{ db, orgs, auth }} />}
            {review && (!organization || (!system && auth.length > 0)) && (
              <details>
                <summary>Klubanmodninger</summary>
                <Load
                  keys={["club-requests", person]}
                  load={() => rpc(db, "admin_catalog_club_requests")}
                >
                  {(rows) => (
                    <Search rows={rows}>
                      {(list) =>
                        list.map((row) => (
                          <details key={row.id}>
                            <summary>
                              {row.name} · {row.country_code}
                            </summary>
                            <FindClub {...{ db, row }} />
                          </details>
                        ))
                      }
                    </Search>
                  )}
                </Load>
              </details>
            )}
            {associations.length > 0 && (
              <details>
                <summary>Tilknyt katalogklub</summary>
                <FindClub db={db} orgs={associations} />
              </details>
            )}
            {eligible.length > 0 && (
              <details>
                <summary>Ny national udgiver</summary>
                <Action
                  label="Registrér udgiver"
                  ask="Giv forbundet adgang til at udgive nationale krav?"
                  run={({ values: v }) =>
                    rpc(db, "admin_register_national_qualification_authority", {
                      p_country: v.country.toUpperCase(),
                      p_organization_id: v.org,
                    })
                  }
                >
                  {country}
                  <Field
                    label="Forbund"
                    name="org"
                    choices={options(
                      eligible,
                      "organization_id",
                      "organization_name",
                    )}
                  />
                </Action>
              </details>
            )}
            {organization && auth.length > 0 && (
              <Targets
                {...{ db, auth }}
                disc={catalog.filter((d) => d.active && !d.group_id)}
              />
            )}
          </>
        );
      }}
    </Load>
  );
}
