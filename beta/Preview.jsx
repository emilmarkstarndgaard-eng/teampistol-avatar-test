import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { read } from "./Tools";
import { SUPABASE_URL } from "../config";
const roles = {
  athlete: "Atlet",
  coach: "Træner",
  guest_coach: "Gæstetræner",
  group_admin: "Gruppeadministrator",
  organization_admin: "Organisationsadministrator",
};
export default function Preview({ db, id }) {
  const [role, set] = useState("athlete");
  const kind = role === "organization_admin" ? "organization" : "group";
  const q = useQuery({
    queryKey: ["scopes", id],
    enabled: SUPABASE_URL === "https://jclhpdsfyfdojeeptbfr.supabase.co",
    queryFn: () => read(db.rpc("role_preview_scopes")),
    retry: false,
  });
  const run = useMutation({
    mutationFn: (args) => read(db.rpc("read_role_preview", args)),
  });
  if (!q.data?.length) return null;
  const data = run.data;
  return (
    <details className="mt-4">
      <summary>Vis som</summary>
      <p>Skrivebeskyttet oversigt over testrollens adgang.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate({
            p_role: role,
            p_scope: e.currentTarget.elements.scope.value,
          });
        }}
      >
        <fieldset className="grid gap-3 mt-4" disabled={run.isPending}>
          <label>
            Rolle
            <select
              value={role}
              onChange={(e) => {
                run.reset();
                set(e.target.value);
              }}
            >
              {Object.entries(roles).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kind === "group" ? "Gruppe" : "Organisation"}
            <select
              key={kind}
              name="scope"
              required
              onChange={() => run.reset()}
            >
              {q.data
                .filter((x) => x.kind === kind)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
          <button>Vis adgang</button>
        </fieldset>
      </form>
      {run.isError && <p role="alert">Adgangen kunne ikke vises.</p>}
      {data && (
        <dl>
          {[
            [
              "Brugeradministration",
              Object.values(data.capabilities || {}).some(Boolean)
                ? "Tilgængelig"
                : "Skjult",
            ],
            [
              "Medlems- og rolleadministration",
              data.managed_groups.join(", ") || "Ingen",
            ],
            [
              "Redigering af udtagelseskrav",
              data.qualification_groups.join(", ") || "Ingen",
            ],
            ["Atleter i træneroversigten", data.coach_roster_count],
            ["Synlige aktiviteter", data.visible_activities],
            ["Synlige resultater", data.visible_results],
          ].map(([label, value]) => (
            <div key={label} className="person">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}
