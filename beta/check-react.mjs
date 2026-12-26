// Node-only contract and component checks. No browser, storage or network.
import assert from "node:assert/strict";
import { build } from "vite";
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { matches, trend } from "./stats.mjs";
import { moduleLink } from "./modules.mjs";
const source = [
  "Admin",
  "AdminSettings",
  "Manage",
  "Activity",
  "Results",
  "EditPractical",
  "Documents",
  "Registration",
  "Booking",
  "Tools",
  "main",
]
  .map((n) => readFileSync(n + ".jsx", "utf8"))
  .join("\n");
const contracts = new Set();
for (const file of [
  "statistics",
  "event-manage",
  "overnight-admin",
  "event-preregistration",
  "practical-5g",
  "admin-users",
  "group-privacy",
  "group-retention",
  "profile-deletion-requests",
  "group-disciplines",
  "national-admin",
  "club-admin",
]) {
  for (const [, name] of readFileSync("../" + file + ".js", "utf8").matchAll(
    /(?:rpc|athleteLinkRpc|invoke)\('([\w-]+)'/g,
  )) {
    contracts.add(name);
    assert(source.includes('"' + name + '"'), name);
  }
}
console.log(contracts.size, "legacy call names accounted for");
assert(!source.includes("FormPage"));
assert.equal(source.match(/<iframe/g)?.length, 1); // Google Calendar
for (const key of ["analyse", "administrer", "praktisk", "brugere"]) {
  const path = moduleLink(key, { id: "example" }).split("?")[0];
  assert(existsSync("dist" + path + "/index.html"));
  assert(!existsSync("dist/moduler/" + key + ".html"));
}
for (const [time, period] of [
  ["04:59", "evening"],
  ["05:00", "morning"],
  ["11:59", "morning"],
  ["12:00", "afternoon"],
  ["16:59", "afternoon"],
  ["17:00", "evening"],
]) {
  assert(matches({ shot_time: time }, { time: period }));
}
for (const [d, filter] of [
  [49, "short"],
  [50, "medium"],
  [60, "medium"],
  [61, "long"],
])
  assert(matches({ duration_minutes: d }, { duration: filter }));
assert(!matches({ duration_minutes: null }, { duration: "short" }));
assert(!matches({ shot_date: "2026-01-02" }, { to: "2026-01-01" }));
assert.deepEqual(trend([3, 5, 7]), [3, 7]);
const modules = ["Admin", "Activity", "Results", "Agreements"];
const entry =
  modules
    .map((n) => "export {default as " + n + '} from "./' + n + '.jsx"')
    .join("\n") +
  '\nexport * from "../activity-dates.js";export * from "./AdminSettings.jsx";export * from "./Contact.jsx";export * from "./Coach.jsx"';
const temp = "./.test-" + randomUUID() + ".mjs";
let m;
try {
  writeFileSync(temp, entry);
  const out = await build({
    configFile: false,
    logLevel: "error",
    build: { ssr: temp, write: false },
  });
  writeFileSync(temp, out.output[0].code);
  m = await import(temp);
} finally {
  unlinkSync(temp);
}
assert.equal(m.localTravelInstant("2027-03-28", "02:30"), null);
assert.equal(
  m.localTravelInstant("2027-01-02", "12:00", "Europe/Helsinki"),
  Date.parse("2027-01-02T10:00Z"),
);
const event = {
  id: "e",
  group_id: "g",
  title: "Samling",
  starts_at: "2030-01-02T09:00Z",
  ends_at: "2030-01-03T11:00Z",
  event_type: "camp",
};
assert.deepEqual(m.activityDates(event), ["2030-01-02", "2030-01-03"]);
const h = React.createElement,
  client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
const seed = (key, data) => client.setQueryData(key, data);
const render = (type, props = {}) =>
  renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        {},
        h(type, {
          id: "e",
          person: "p",
          sb: { storage: { from: () => ({}) } },
          ...props,
        }),
      ),
    ),
  );
seed(["activity", "p", "e"], { event, coach: false });
for (const view of ["administrer", "praktisk"])
  assert.match(
    render(m.Activity, { view, editInfo: view === "praktisk" }),
    /ikke adgang/,
  );
seed(["activity", "p", "e"], { event, coach: true });
const manage = (k, v) => seed(["manage", "e", "p", k], v);
manage("location", "Sted");
manage("sessions", [[], []]);
manage("nights", {});
manage("selection", [[], []]);
manage("state", { visibility: "draft" });
const draft = render(m.Activity, { view: "administrer" });
assert.match(draft, /Offentliggør aktivitet/);
assert(!draft.includes("Åbn tilmelding"));
manage("selection", [
  [{ person_id: "a", full_name: "Demo", published: false }],
  [],
]);
const pending = render(m.Activity, { view: "administrer" });
assert(!pending.includes("Offentliggør aktivitet"));
assert.match(pending, /Offentliggør udtagelser/);
manage("state", { visibility: "open", registration_status: "closed" });
assert.match(render(m.Activity, { view: "administrer" }), /Åbn tilmelding/);
for (const [k, v] of Object.entries({
  Mødetider: [[]],
  Overnatning: [[], []],
  Rejse: [[]],
  Program: [[], []],
  choices: [],
}))
  seed(["practicalEdit", "p", "e", k], v);
const practical = render(m.Activity, { view: "praktisk", editInfo: true });
for (const label of [
  "Gem mødetid",
  "Gem sted",
  "Tilføj rejseetape",
  "Gem programpunkt",
])
  assert(practical.includes(label), label);
seed(["admin-capabilities", "p"], {});
assert.match(render(m.Admin), /ikke adgang/);
seed(["admin-capabilities", "p"], {
  can_create_athletes: true,
  can_manage_organizations: false,
});
seed(["admin-members", "p", false], {
  rows: [],
  coaches: [{ group_id: "g", group_name: "Test" }],
  people: null,
});
const coach = render(m.Admin);
assert.match(coach, /Skytteadministration/);
assert(!coach.includes("Organisationer og grupper"));
seed(["admin-capabilities", "p"], { can_manage_organizations: true });
seed(["admin-members", "p", true], {
  rows: [
    {
      group_id: "g",
      group_name: "Test",
      person_id: "p",
      membership_status: "active",
      person_status: "active",
      roles: ["coach"],
      full_name: "Test",
    },
  ],
  coaches: [],
  people: [],
});
seed(["formats", "g"], []);
seed(["format", ""], []);
seed(["privacy", "g"], []);
assert.match(render(m.Admin), /Organisationer og grupper/);
seed(["national-options", "p"], [[], [], false, [], []]);
render(m.National, { system: true });
seed(["roster", "p", false], []);
seed(
  ["disciplines", "p"],
  [{ code: "STD15", name: "Test", can_record: false }],
);
seed(["seasons", "p", "STD15"], [{ season: 2026 }]);
seed(["national-context", "p"], [{ season: 2026, country_code: "DK" }]);
seed(
  ["lines", "p", "STD15", 2026],
  [[{ reference_competition: "VM", points: 550 }], "herre", []],
);
seed(
  ["history", "p", "STD15"],
  [
    {
      id: "test",
      shot_date: "2026-01-01",
      result_series: [1, 2, 3].map((series_number) => ({
        series_number,
        segment_id: 1,
        score: 45,
      })),
    },
  ],
);
const stats = render(m.Results, {
  person: { id: "p", full_name: "Test" },
  report: false,
});
assert.match(stats, /270/);
assert.match(stats, /VM/);
assert(!stats.includes("Indberet resultat"));
assert.match(stats, /Serie 3/);
assert(!stats.includes("Serie 4"));
import { byPerson, distances, requirementRows } from "./acceptance.mjs";
assert.deepEqual(
  distances([
    { name: "25 m Test", selectable: true },
    { name: "Test", distance_m: 10, selectable: true },
    { name: "15 m" },
  ]).map((x) => x[0]),
  ["10 m", "25 m"],
);
assert.deepEqual(
  byPerson([{ id: 1 }, { id: 2 }, { id: 1 }], "id").map((x) => x.length),
  [2, 1],
);
const rows = requirementRows([
  { id: 1, name: "EM", group_name: "A", reference_rank: 15 },
  { id: 2, name: "EM", group_name: "B", reference_rank: 8 },
]);
assert.deepEqual(
  rows.map((x) => [x.detail, x.color]),
  [
    ["A", "#259b63"],
    ["B", "#c83d42"],
  ],
);
seed(["seasons", "p", "STD15"], []);
assert.match(
  render(m.Results, { person: { id: "p" } }),
  /Ingen tilgængelige krav/,
);
seed(["agreements", "p"], []);
seed(
  ["coachRoster", "p"],
  [{ group_id: "g", athlete_id: "a", full_name: "Demo", group_name: "Test" }],
);
assert.match(render(m.Agreements), /Ny atletaftale/);
assert.match(render(m.Roster), /roster-line/);
seed(["coachRoster", "p"], []);
assert(!render(m.Agreements).includes("Ny atletaftale"));
const contact = { person_id: "a", display_name: "Demo" };
seed(["contacts", "e"], [contact, contact]);
assert.equal(render(m.Contacts).match(/Demo/g).length, 1);
client.clear();
console.log("Node checks passed");
