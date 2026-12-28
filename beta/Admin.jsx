import { Communication } from "./Communication";
import React, { useState } from "react";
import Directory from "./Directory";
import { Link, useSearchParams } from "react-router-dom";
import { Field, Load, Action, rpc, options, Search } from "./Controls";
import { formatDate } from "../display-dates";
import { National, GroupSettings } from "./AdminSettings";
const membershipLabels = {
  active: "Aktiv",
  paused: "På pause",
  left: "Udmeldt",
};
const roleLabels = {
  group_admin: "Gruppeadministrator",
  coach: "Træner",
  guest_coach: "Gæstetræner",
  athlete: "Skytte",
};
async function inviteAthlete(sb, body) {
  const { data, error } = await sb.functions.invoke("tp-admin-invite", {
    body,
  });
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    const message = details?.error || error.message;
    if (
      /error sending (?:invite|invitation)|authentication credentials invalid/i.test(
        message,
      )
    ) {
      throw new Error(
        "Invitationen kunne ikke sendes. Bed systemadministratoren kontrollere mailopsætningen.",
      );
    }
    throw new Error(message);
  }
  if (!data?.ok)
    throw new Error(data?.error || "Invitationen kunne ikke sendes.");
}
function Panel({ title, children, initial = false }) {
  const [open, set] = useState(initial);
  return (
    <details
      className="panel"
      open={open}
      onToggle={(e) => set(e.currentTarget.open)}
    >
      <summary>{title}</summary>
      {open && <div className="grid gap-3 mt-4">{children}</div>}
    </details>
  );
}
function Picker({ rows, label = "Person", name = "person" }) {
  const [q, set] = useState("");
  return (
    <>
      {rows.length > 8 && (
        <Field
          label="Søg efter navn"
          optional
          type="search"
          onChange={(e) => set(e.target.value)}
        />
      )}
      <Field
        {...{ name, label }}
        choices={[
          ["", "Vælg person"],
          ...rows.filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())),
        ]}
      />
    </>
  );
}
function Add({ groupId, db, sb, people, coach }) {
  const [existing, choose] = useState(false),
    [invite, set] = useState(false);
  const args = { p_group_id: groupId };
  const directory = () => rpc(db, "coach_athlete_directory", args);
  return (
    <details>
      <summary>Tilføj {coach ? "skytte" : "person"}</summary>
      <Field
        label="Profil"
        choices={[
          ["new", "Ny person"],
          ["existing", "Eksisterende person"],
        ]}
        onChange={(e) => {
          choose(e.target.value === "existing");
          set(false);
        }}
      />
      {(!existing || people) && (
        <label className="choice-row">
          <input
            type="checkbox"
            checked={invite}
            onChange={(e) => set(e.target.checked)}
          />
          Send invitation til login
        </label>
      )}
      <Action
        key={String(existing) + invite}
        label={
          invite
            ? "Send invitation"
            : existing
              ? "Tilføj til gruppen"
              : "Opret uden login"
        }
        reset
        done={invite ? "Invitation sendt." : "Personen er tilføjet."}
        run={async ({ values: v }) => {
          const groupRole = coach ? "athlete" : v.role;
          const fullName = existing
            ? people?.find(([k]) => k === v.person)?.[1]
            : v.fullName.trim();
          if (!existing) {
            const norm = (n) => n.trim().replace(/\s+/g, " ").toLowerCase();
            const duplicates = coach
              ? (await directory()).some(
                  (r) => norm(r.full_name) === norm(fullName),
                )
              : (
                  await rpc(db, "admin_group_person_name_matches", {
                    ...args,
                    p_full_name: fullName,
                  })
                ).length;
            if (
              duplicates &&
              !confirm(
                "Navnet findes allerede. Fortsæt kun for en anden person.",
              )
            )
              return false;
          }
          if (invite) {
            if (
              !fullName ||
              !confirm(
                "Kontrollér identiteten. Send invitation til " +
                  fullName +
                  " på " +
                  v.email +
                  "?",
              )
            )
              return false;
            return inviteAthlete(sb, {
              groupId,
              groupRole,
              fullName,
              email: v.email.trim(),
              ...(existing ? { existingPersonId: v.person } : {}),
            });
          }
          if (
            !confirm(
              existing
                ? "Tilføj den valgte person til gruppen?"
                : "Opret " + fullName + " uden login?",
            )
          )
            return false;
          if (!existing)
            return rpc(db, "admin_create_group_person", {
              ...args,
              p_full_name: fullName,
              p_role: groupRole,
            });
          return coach
            ? rpc(db, "coach_attach_athlete", {
                ...args,
                p_person_id: v.person,
              })
            : rpc(db, "admin_attach_group_person", {
                ...args,
                p_person_id: v.person,
                p_role: groupRole,
              });
        }}
      >
        {existing ? (
          people ? (
            <Picker rows={people} />
          ) : (
            <Load
              keys={["candidates", groupId, coach]}
              load={() =>
                coach
                  ? directory()
                  : rpc(db, "admin_group_person_candidates", args)
              }
            >
              {(rows) => (
                <Picker
                  rows={options(
                    rows.filter((x) => !coach || x.can_attach),
                    "person_id",
                    "full_name",
                  )}
                />
              )}
            </Load>
          )
        ) : (
          <Field
            name="fullName"
            label="Fulde navn"
            minLength={2}
            maxLength={160}
          />
        )}
        {!coach && (
          <Field
            label="Rolle"
            name="role"
            choices={Object.entries(roleLabels)}
            value="athlete"
          />
        )}
        {invite && (
          <Field label="E-mail til invitation" name="email" type="email" />
        )}
      </Action>
    </details>
  );
}
function Members({ db, sb, person, people, rows, groupId, coach, name }) {
  const list = rows.filter((x) => x.group_id === groupId && x.person_id);
  return (
    <section className="panel grid gap-3">
      <div className="grid gap-4" key={groupId + coach}>
        <Add {...{ db, sb, groupId, coach }} people={coach ? null : people} />
        {!coach && (
          <>
            <h2>Medlemmer ({list.length})</h2>
            <Search rows={list}>
              {(filtered) => (
                <Directory
                  rows={filtered}
                  identify={(r) => r.person_id}
                  columns={["Navn", "Status", "Roller"]}
                  cells={(r) => [
                    <b>{r.full_name}</b>,
                    membershipLabels[r.membership_status],
                    (r.roles || []).map((k) => roleLabels[k]).join(" · ") ||
                      "Ingen roller",
                  ]}
                  details={(r) => {
                    const args = {
                      p_person_id: r.person_id,
                      p_group_id: groupId,
                    };
                    const active = r.person_status === "active";
                    return (
                      <>
                        {active ? (
                          <>
                            <Action
                              label="Gem medlemsstatus"
                              ask={
                                "Ændr medlemsstatus for " + r.full_name + "?"
                              }
                              run={({ values: v }) =>
                                rpc(db, "admin_set_group_membership", {
                                  ...args,
                                  p_status: v.status,
                                })
                              }
                            >
                              <Field
                                name="status"
                                label="Medlemsstatus"
                                choices={Object.entries(membershipLabels)}
                                value={r.membership_status}
                              />
                            </Action>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {Object.entries(roleLabels).map(
                                ([role, label]) => {
                                  const has = r.roles?.includes(role),
                                    title =
                                      (has ? "Fjern " : "Tilføj ") +
                                      label.toLowerCase();
                                  return (
                                    <Action
                                      key={title}
                                      label={title}
                                      disabled={
                                        !has && r.membership_status !== "active"
                                      }
                                      ask={
                                        title +
                                        " for " +
                                        r.full_name +
                                        "?" +
                                        (has && person === r.person_id
                                          ? " Du kan miste din egen adgang."
                                          : "")
                                      }
                                      run={() =>
                                        rpc(db, "admin_set_group_role", {
                                          ...args,
                                          p_role: role,
                                          p_allow: !has,
                                        })
                                      }
                                    />
                                  );
                                },
                              )}
                            </div>
                          </>
                        ) : (
                          <p>Profilen er inaktiv.</p>
                        )}
                      </>
                    );
                  }}
                />
              )}
            </Search>
            <Load
              keys={["admin-targets", person]}
              load={() => rpc(db, "qualification_coach_groups")}
            >
              {(allowed) =>
                allowed.some((x) => x.group_id === groupId) && (
                  <Link
                    className="more"
                    to={
                      "/mere?vis=atleter&fra=gruppe&qualificationGroup=" +
                      groupId
                    }
                  >
                    Gruppens udtagelseskrav →
                  </Link>
                )
              }
            </Load>
            <GroupSettings {...{ db, groupId }} name={name} />
          </>
        )}
      </div>
    </section>
  );
}
function Organizations({ db, people, id, person }) {
  const args = { p_organization_id: id };
  return (
    <>
      {people && !id && (
        <details>
          <summary>Ny organisation</summary>
          <Action
            label="Opret organisation"
            reset
            ask="Opret organisationen?"
            run={({ values: v }) =>
              rpc(db, "admin_create_organization", {
                p_name: v.title.trim(),
                p_organization_type: v.type,
              })
            }
          >
            <Field label="Navn" name="title" />
            <Field
              label="Type"
              name="type"
              choices={Object.entries({
                federation: "Forbund",
                shooting_association: "Skytteforening",
                other: "Andet",
              })}
            />
          </Action>
        </details>
      )}
      {id && (
        <>
          <div className="grid gap-3" key={id}>
            {people && (
              <details>
                <summary>Organisationsadministratorer</summary>
                <Load
                  keys={["admins", id]}
                  load={() => rpc(db, "admin_organization_members", args)}
                >
                  {(rows) =>
                    rows
                      .filter((r) => r.is_organization_admin)
                      .map((r) => (
                        <div key={r.person_id}>
                          {r.full_name} ·{" "}
                          {membershipLabels[r.membership_status] ||
                            r.membership_status}
                          <Action
                            label="Fjern administratorrolle"
                            ask={"Fjern rollen for " + r.full_name + "?"}
                            run={() =>
                              rpc(db, "admin_set_organization_role", {
                                ...args,
                                p_person_id: r.person_id,
                                p_role: "organization_admin",
                                p_allow: false,
                              })
                            }
                          />
                        </div>
                      ))
                  }
                </Load>
                <Action
                  label="Tilføj administrator"
                  ask="Aktivér medlemskabet og giv organisationsadministratoradgang?"
                  reset
                  run={async ({ values: v }) => {
                    await rpc(db, "admin_set_organization_membership", {
                      ...args,
                      p_person_id: v.person,
                      p_status: "active",
                    });
                    return rpc(db, "admin_set_organization_role", {
                      ...args,
                      p_person_id: v.person,
                      p_role: "organization_admin",
                      p_allow: true,
                    });
                  }}
                >
                  <Picker rows={people} />
                </Action>
              </details>
            )}
            <details>
              <summary>Ny gruppe</summary>
              <Action
                label="Opret gruppe"
                reset
                run={({ values: v }) =>
                  rpc(db, "admin_create_group", {
                    ...args,
                    p_name: v.title.trim(),
                  })
                }
              >
                <Field label="Gruppenavn" name="title" />
              </Action>
            </details>
            <Load
              keys={["org-directory", id]}
              load={() =>
                Promise.all(
                  [
                    "admin_organization_groups",
                    "admin_org_group_directory",
                  ].map((n) => rpc(db, n, args)),
                )
              }
            >
              {([groups, dir]) => (
                <Search rows={groups}>
                  {(list) =>
                    list.map((g) => {
                      const grant = (p, allow) =>
                        rpc(db, "admin_set_group_admin", {
                          p_group_id: g.group_id,
                          p_person_id: p,
                          p_allow: allow,
                        });
                      return (
                        <details key={g.group_id}>
                          <summary>
                            {g.group_name}
                            {!g.is_active && " · Inaktiv"}
                          </summary>
                          <p>
                            {g.group_admin_names?.join(", ") ||
                              "Ingen administratorer"}
                          </p>
                          {g.is_active && (
                            <>
                              {dir
                                .filter(
                                  (r) =>
                                    r.group_id === g.group_id &&
                                    r.is_group_admin,
                                )
                                .map((r) => (
                                  <Action
                                    key={r.person_id}
                                    label={"Fjern rolle · " + r.full_name}
                                    ask={
                                      r.person_id === person
                                        ? "Fjern din egen administratoradgang?"
                                        : "Fjern denne administrator?"
                                    }
                                    run={() => grant(r.person_id, false)}
                                  />
                                ))}
                              <Action
                                label="Giv gruppeadministratoradgang"
                                reset
                                ask="Tildel administratorrollen?"
                                run={({ values: v }) => grant(v.person, true)}
                              >
                                <Picker
                                  rows={
                                    people || [
                                      ...new Map(
                                        options(
                                          dir.filter((r) => !r.is_group_admin),
                                          "person_id",
                                          "full_name",
                                        ),
                                      ),
                                    ]
                                  }
                                />
                              </Action>
                            </>
                          )}
                        </details>
                      );
                    })
                  }
                </Search>
              )}
            </Load>
          </div>
        </>
      )}
    </>
  );
}
function Links({ db, targets }) {
  if (!targets.length) return null;
  return (
    <Panel title="Tilknyt med Performio-id">
      <Action
        label="Kontrollér tilknytning"
        reset
        done={(x) => x}
        run={async ({ values: v }) => {
          const t = targets[v.target],
            args = {
              p_target_type: t.target_type,
              p_target_id: t.target_id,
              p_person_id: v.id.trim(),
            };
          const link = async (p_confirm) =>
            (
              await rpc(db, "admin_link_athlete_by_id", { ...args, p_confirm })
            )[0];
          const preview = await link(false);
          if (preview.outcome === "already_linked")
            return "Allerede tilknyttet.";
          if (
            !confirm(
              (preview.outcome === "approval_required"
                ? "Anmod om at tilknytte "
                : "Tilknyt ") +
                preview.full_name +
                " til " +
                t.target_name +
                "?",
            )
          )
            return false;
          return {
            linked: "Tilknyttet.",
            already_linked: "Allerede tilknyttet.",
            requested: "Anmodning sendt.",
            already_requested: "Anmodning findes allerede.",
          }[(await link(true)).outcome];
        }}
      >
        <Field
          name="target"
          label="Tilknytning"
          choices={targets.map((t, i) => [
            i,
            (t.target_type === "organization" ? "Organisation" : "Gruppe") +
              " · " +
              t.target_name,
          ])}
        />
        <Field
          name="id"
          label="Performio-id"
          pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
        />
      </Action>
      {targets
        .filter((t) => t.target_type === "organization")
        .map((t) => (
          <Load
            key={t.target_id}
            keys={["requests", t.target_id]}
            load={() =>
              rpc(db, "admin_athlete_link_requests", {
                p_organization_id: t.target_id,
              })
            }
          >
            {(rows) =>
              rows.map((r) => (
                <div key={r.request_id}>
                  {r.full_name} · {t.target_name} · {r.group_name}
                  {[true, false].map((b) => (
                    <Action
                      key={String(b)}
                      label={b ? "Godkend" : "Afvis"}
                      ask="Bekræft beslutningen?"
                      run={() =>
                        rpc(db, "admin_decide_athlete_link", {
                          p_request_id: r.request_id,
                          p_approve: b,
                        })
                      }
                    />
                  ))}
                </div>
              ))
            }
          </Load>
        ))}
    </Panel>
  );
}
export default function Admin({ db, sb, person }) {
  return (
    <div className="grid gap-4">
      <Load
        keys={["admin-capabilities", person]}
        load={() => rpc(db, "my_admin_capabilities")}
      >
        {(result) => {
          const c = Array.isArray(result) ? result[0] : result;
          if (!c || !Object.values(c).some(Boolean))
            return <p>Du har ikke adgang til administration.</p>;
          const system = c.can_manage_organizations,
            org = system || c.can_manage_groups;
          return (
            <>
              <h1>
                {org || c.can_manage_coaches
                  ? "Brugeradministration"
                  : "Skytteadministration"}
              </h1>
              <Load
                keys={["admin-members", person, system]}
                load={async () => {
                  const [rows, coaches] = await Promise.all([
                    rpc(db, "admin_group_roster"),
                    rpc(db, "coach_athlete_groups"),
                  ]);
                  let people = null,
                    register = [];
                  if (system) {
                    const { data, error } = await sb.functions.invoke(
                      "tp-admin-overview",
                      { body: { mode: "overview" } },
                    );
                    if (error || !data?.ok)
                      throw Error("Kunne ikke hente profiler.");
                    register = data.people.map(({ id, fullName, status }) => ({
                      id,
                      fullName,
                      status,
                    }));
                    people = options(
                      data.people.filter((r) => r.status === "active"),
                      "id",
                      "fullName",
                    );
                  }
                  return { rows, coaches, people, register };
                }}
              >
                {(props) => (
                  <Administration
                    {...props}
                    {...{ db, sb, person, c, system, org }}
                  />
                )}
              </Load>
            </>
          );
        }}
      </Load>
    </div>
  );
}
function Administration({
  db,
  sb,
  person,
  c,
  system,
  org,
  rows,
  coaches,
  people,
  register = [],
}) {
  const [params, setParams] = useSearchParams();
  const groups = new Map(rows.map((r) => [r.group_id, r.group_name]));
  const training = new Map(
    coaches
      .filter((r) => !groups.has(r.group_id))
      .map((r) => [r.group_id, r.group_name]),
  );
  const levels = new Map();
  if (system) levels.set("system", "Systemadministration");
  if (org) levels.set("org", "Organisationsadministration");
  if (groups.size) levels.set("group", "Gruppeadministration");
  if (training.size) levels.set("coach", "Skytteadministration");
  const requested =
    params.get("niveau") ||
    (globalThis.location?.hash === "#retentionPanel" ? "system" : "");
  const level = levels.has(requested) ? requested : "";
  const selected = params.get("valg");
  function go(next, id) {
    const url = new URLSearchParams(params);
    if (next) url.set("niveau", next);
    else url.delete("niveau");
    if (id) url.set("valg", id);
    else url.delete("valg");
    setParams(url);
  }
  if (!level)
    return (
      <section className="panel grid gap-3">
        {[...levels].map(([key, label]) => (
          <button key={key} className="outline-action" onClick={() => go(key)}>
            {label} →
          </button>
        ))}
        {!levels.size && <p>Ingen tilgængelige administrative områder.</p>}
      </section>
    );
  const hierarchy = (name) => (
    <div className="grid gap-2 justify-items-start">
      <button
        className="outline-action"
        onClick={() => go(name ? level : null)}
      >
        ←{" "}
        {name
          ? "Vælg en anden " + (level === "org" ? "organisation" : "gruppe")
          : "Alle niveauer"}
      </button>
      <small>Administration / {levels.get(level)}</small>
      <h2>{name || levels.get(level)}</h2>
    </div>
  );
  if (level === "system")
    return (
      <>
        {hierarchy()}
        <Panel title="Kommunikation">
          <Communication {...{ db, person }} />
        </Panel>
        <Panel title="Personregister">
          <Search rows={register}>
            {(list) => (
              <Directory
                columns={["Navn", "Profilstatus"]}
                rows={list}
                identify={(r) => r.id}
                cells={(r) => [
                  r.fullName,
                  membershipLabels[r.status] || "Inaktiv",
                ]}
              />
            )}
          </Search>
        </Panel>
        <Panel title="Systemroller">
          <p>Din systemrolle er systemadministrator.</p>
        </Panel>
        <Panel title="Organisationer">
          <Organizations db={db} people={people} />
          <button className="outline-action" onClick={() => go("org")}>
            Administrér organisationer →
          </button>
        </Panel>
        <Panel title="Fælles kataloger og udgivere">
          <National {...{ db, system, person }} />
        </Panel>
        <Load
          keys={["retention", person]}
          load={() => rpc(db, "can_review_group_retention")}
        >
          {(yes) =>
            yes === true && (
              <Panel
                initial={globalThis.location?.hash === "#retentionPanel"}
                title="Medlemskaber til gennemgang"
              >
                <Deletion {...{ db, sb, person }} />
                <Load
                  keys={["cases", person]}
                  load={() => rpc(db, "list_group_retention_cases")}
                >
                  {(rows) => (
                    <Search rows={rows}>
                      {(list) =>
                        list.map((r) => (
                          <div key={r.id}>
                            {r.full_name} · {r.group_name} · På pause siden{" "}
                            {formatDate(r.paused_since)}
                            <Action
                              label="Afslut medlemskab"
                              ask={
                                "Afslut medlemskabet for " +
                                r.full_name +
                                " i " +
                                r.group_name +
                                " og slet gruppens atletaftale og interne noter?"
                              }
                              run={async () => {
                                if (
                                  !(await rpc(
                                    db,
                                    "approve_group_retention_case",
                                    { p_case_id: r.id },
                                  ))
                                )
                                  throw Error("Sagen er ikke længere aktuel.");
                              }}
                            />
                          </div>
                        ))
                      }
                    </Search>
                  )}
                </Load>
              </Panel>
            )
          }
        </Load>
      </>
    );
  const organization = level === "org";
  function scope(choices, record) {
    if (!choices.has(selected))
      return (
        <>
          {hierarchy()}
          <section className="panel">
            {choices.size ? (
              <Field
                key={level}
                label={organization ? "Organisation" : "Gruppe"}
                choices={[["", "Vælg …"], ...choices]}
                onChange={(e) => go(level, e.target.value)}
              />
            ) : (
              <p>Ingen tilgængelige valg.</p>
            )}
          </section>
        </>
      );
    const name = choices.get(selected);
    return (
      <React.Fragment key={level + selected}>
        {hierarchy(name)}
        {organization ? (
          <>
            <section className="panel grid gap-3">
              <p>
                {
                  {
                    federation: "Forbund",
                    shooting_association: "Skytteforening",
                    other: "Andet",
                  }[record.organization_type]
                }{" "}
                · {record.is_active ? "Aktiv" : "Inaktiv"}
              </p>
              <Organizations {...{ db, people, person }} id={selected} />
            </section>
            <National {...{ db, system, person }} organization={selected} />
          </>
        ) : (
          <Members
            {...{ db, sb, person, people, rows, name }}
            groupId={selected}
            coach={level === "coach"}
          />
        )}
        {level !== "coach" && (c.can_manage_groups || c.can_manage_coaches) && (
          <Load
            keys={["link-targets", person]}
            load={() => rpc(db, "admin_athlete_link_targets")}
          >
            {(targets) => (
              <Links
                db={db}
                targets={targets.filter(
                  (t) =>
                    t.target_type ===
                      (organization ? "organization" : "group") &&
                    t.target_id === selected,
                )}
              />
            )}
          </Load>
        )}
      </React.Fragment>
    );
  }
  return organization ? (
    <Load keys={["orgs", person]} load={() => rpc(db, "admin_organizations")}>
      {(orgs) =>
        scope(
          new Map(options(orgs, "organization_id", "organization_name")),
          orgs.find((r) => r.organization_id === selected),
        )
      }
    </Load>
  ) : (
    scope(level === "coach" ? training : groups)
  );
}
function Deletion({ db, sb, person }) {
  const [selected, set] = useState(null),
    [revision, reload] = useState(0);
  return (
    <details>
      <summary>Verificerede anmodninger om profilsletning</summary>
      <Action
        label="Find profil"
        done=""
        run={async ({ values: v }) => {
          set(null);
          const [row] = await rpc(db, "preview_profile_deletion_request", {
            p_person_id: v.id.trim().toLowerCase(),
          });
          if (!row || row.verified_at)
            throw Error(row ? "Allerede registreret." : "Ingen profil fundet.");
          set(row);
          return false;
        }}
      >
        <Field
          label="Performio-id"
          name="id"
          pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
          onChange={() => set(null)}
        />
      </Action>
      {selected && (
        <Action
          key={selected.person_id}
          label="Registrér anmodning"
          ask={"Registrér verificeret ønske for " + selected.full_name + "?"}
          after={() => set(null)}
          run={() =>
            rpc(db, "record_verified_profile_deletion_request", {
              p_person_id: selected.person_id,
            })
          }
        >
          <label className="choice-row">
            <input required type="checkbox" />
            Jeg har bekræftet sletningsønsket direkte med {selected.full_name}
          </label>
        </Action>
      )}
      <button onClick={() => reload(revision + 1)}>Opdatér anmodninger</button>
      <Load
        keys={["deletions", person, revision]}
        load={() => rpc(db, "list_verified_profile_deletion_requests")}
      >
        {(rows) => (
          <Search rows={rows}>
            {(list) =>
              list.map((r) => (
                <details key={r.person_id}>
                  <summary>
                    {r.full_name} ·{" "}
                    {r.verified_at ? formatDate(r.verified_at) : r.person_id}
                  </summary>
                  <Action
                    label={
                      r.verified_at
                        ? "Slet profil permanent"
                        : "Genoptag oprydning"
                    }
                    ask={
                      "Slet hele profilen og login for " +
                      r.full_name +
                      " permanent?"
                    }
                    run={async () => {
                      const { data, error } = await sb.functions.invoke(
                        "tp-profile-deletion",
                        { body: { personId: r.person_id } },
                      );
                      if (error || !data?.completed)
                        throw Error(
                          "Sletning ikke bekræftet. Opdatér listen, før du fortsætter.",
                        );
                    }}
                  />
                  {r.verified_at && (
                    <Action
                      label="Fjern anmodning"
                      ask={"Træk anmodningen for " + r.full_name + " tilbage?"}
                      run={() =>
                        rpc(db, "withdraw_profile_deletion_request", {
                          p_person_id: r.person_id,
                        })
                      }
                    />
                  )}
                </details>
              ))
            }
          </Search>
        )}
      </Load>
    </details>
  );
}
