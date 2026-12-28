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
  '\nexport * from "../activity-dates.js";export * from "./AdminSettings.jsx";export * from "./Contact.jsx";export * from "./Coach.jsx";export * from "./Communication.jsx"';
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
const render = (type, props = {}, route = "/") =>
  renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        { initialEntries: [route] },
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
const admin = (params) => render(m.Admin, {}, "/mere?vis=brugere&" + params);
assert.doesNotMatch(
  coach,
  /Gruppeadministration|Systemadministration|Organisationsadministration/,
);
assert.match(admin("niveau=coach&valg=g"), /Tilføj skytte/);
assert.doesNotMatch(admin("niveau=system"), /Personregister/);
assert.doesNotMatch(admin("niveau=group&valg=g"), /Medlemmer/);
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
const menu = render(m.Admin);
for (const label of [
  "Systemadministration",
  "Organisationsadministration",
  "Gruppeadministration",
])
  assert(menu.includes(label));
seed(
  ["orgs", "p"],
  [
    {
      organization_id: "o",
      organization_name: "Forbund A",
      is_active: true,
      organization_type: "federation",
    },
  ],
);
seed(["admin-targets", "p"], [{ group_id: "g" }]);
seed(
  ["link-targets", "p"],
  [
    { target_id: "g", target_type: "group", target_name: "Test" },
    { target_id: "foreign", target_type: "group", target_name: "Secret" },
  ],
);
seed(["admin-capabilities", "p"], {
  can_manage_organizations: true,
  can_manage_groups: true,
  can_manage_coaches: true,
});
assert.match(admin("niveau=system"), /Personregister/);
assert.doesNotMatch(admin("niveau=org"), /Ny gruppe/);
seed(
  ["org-directory", "o"],
  [
    [{ group_id: "g", group_name: "Test", is_active: true }],
    [
      {
        group_id: "g",
        person_id: "p",
        full_name: "Demo",
        is_group_admin: true,
      },
    ],
  ],
);
const org = admin("niveau=org&valg=o");
assert.match(org, /Ny gruppe/);
assert.match(org, /Fjern rolle · Demo/);
assert.doesNotMatch(org, /Tilføj person|Systemroller/);
assert.doesNotMatch(admin("niveau=group&valg=foreign"), /Medlemmer/);
const groupPage = admin("niveau=group&valg=g");
for (const label of [
  "Gruppens discipliner",
  "Tilføj person",
  "Send invitation",
  "Gruppens udtagelseskrav",
  "Kontakt og privatliv",
  "Tilknyt med Performio-id",
  "Træner",
])
  assert(groupPage.includes(label), label);
assert.doesNotMatch(groupPage, /Secret|Ny gruppe|Systemroller/);
seed(["national-options", "p", true], [[], [], false, [], []]);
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
import {
  participants,
  rosterRows,
  programDays,
  zoneLabel,
  byPerson,
  distances,
  requirementRows,
} from "./acceptance.mjs";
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
    ["A", "#00B050"],
    ["B", "#EF0000"],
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
assert.match(render(m.Roster), /class="directory"/);
seed(["coachRoster", "p"], []);
assert(!render(m.Agreements).includes("Ny atletaftale"));
const contact = { person_id: "a", display_name: "Demo" };
seed(["contacts", "e"], [contact, contact]);
assert.equal(render(m.Contacts).match(/Demo/g).length, 1);
const fixtures = [
  {
    id: "a",
    name: "Anna",
    shooter: true,
    status: "registered",
    days: [],
    times: [],
  },
];
const invites = ["confirmed", "pending", "declined", "expired"].map(
  (status, i) => ({
    status,
    person_id: "abcd"[i],
    full_name: ["Anna", "Bo", "Carl", "Ditte"][i],
  }),
);
const result = participants([...fixtures, ...fixtures], invites);
assert.equal(result.active.length, 1);
assert.deepEqual(result.ordinary, fixtures);
assert.deepEqual(
  result.unresolved.map((r) => r.status),
  ["pending", "declined"],
);
assert.equal(participants([], invites).active.length, 0);
assert.equal(
  participants(
    [{ ...fixtures[0], status: "cancelled" }],
    [{ ...invites[0], status: "declined" }],
  ).ordinary.length,
  0,
);
seed(["participants", "p", "e", true], {
  rows: fixtures,
  anonymous: 0,
  pre: invites,
});
const page = render(m.Activity, { view: "deltagere", list: true });
assert.match(page, /1 deltager/);
assert.equal(page.match(/Anna/g)?.length, 1);
assert.match(page, /tone-amber.*Bo|Bo.*tone-amber/);
assert.match(page, /tone-red/);
assert.match(page, /tone-green/);
assert.doesNotMatch(page, /Ditte/);
const athlete = {
  athlete_id: "one",
  full_name: "Navn",
  group_id: "g",
  group_name: "A",
  email: "private",
  phone: "private",
};
const roster = [
  athlete,
  { ...athlete, group_id: "h", group_name: "B", contact_phone: "1234" },
  { ...athlete, athlete_id: "two" },
];
assert.equal(rosterRows(roster).length, 2);
seed(["coachRoster", "p"], roster);
const table = render(m.Roster);
assert.match(table, /A, B/);
assert.match(table, /tel:1234/);
assert.doesNotMatch(table, /private|mailto:/);
assert.equal(table.match(/type="checkbox"/g).length, 2);
const program = [
  { program_date: "2027-01-02", starts_at: "08:00" },
  { program_date: "2027-01-01", starts_at: "13:00" },
  { program_date: "2027-01-01", starts_at: "09:00" },
];
assert.deepEqual(
  programDays(program).map(([d, items]) => [d, items.map((r) => r.starts_at)]),
  [
    ["2027-01-01", ["09:00", "13:00"]],
    ["2027-01-02", ["08:00"]],
  ],
);
const dk = "Europe/Copenhagen";
assert.equal(zoneLabel(dk, dk), "");
assert.equal(zoneLabel("Europe/London", dk), "Europe/London");
assert.equal(zoneLabel("Europe/Paris", dk), "Europe/Paris");
assert.equal(
  m.localTravelInstant("2027-07-01", "12:00", dk),
  Date.parse("2027-07-01T10:00Z"),
);
assert.equal(
  m.localTravelInstant("2027-01-01", "12:00", dk),
  Date.parse("2027-01-01T11:00Z"),
);
assert.equal(
  m.localTravelInstant("2027-10-31", "02:30", dk),
  Date.parse("2027-10-31T01:30Z"),
);
const travel = {
  id: "t",
  origin: "A",
  destination: "B",
  departure_date: "2027-01-01",
  departure_time: "10:00",
  arrival_date: "2027-01-01",
  arrival_time: "12:00",
  departure_timezone: dk,
  arrival_timezone: dk,
};
const practicalRows = (key, values) =>
  seed(["practical", "e", "p", key], values);
practicalRows(
  "list_event_program_combined",
  program.map((r, i) => ({ ...r, title: "Punkt " + i })),
);
practicalRows("list_event_travel_legs_with_timezones", [travel]);
const local = render(m.Activity, { view: "praktisk" });
assert.doesNotMatch(local, /Europe\/Copenhagen|Dansk ankomsttid/);
assert.equal(local.match(/class="agenda"/g).length, 2);
assert(local.indexOf("Punkt 2") < local.indexOf("Punkt 1"));
practicalRows("list_event_travel_legs_with_timezones", [
  { ...travel, arrival_timezone: "Europe/Helsinki" },
]);
assert.match(
  render(m.Activity, { view: "praktisk" }),
  /Europe\/Helsinki.*Dansk ankomsttid/,
);
assert.match(page, /Eksportér CSV \(1\)/);
assert.deepEqual(
  requirementRows([
    { name: "VM · Top 30" },
    { reference_rank: "8" },
    { reference_rank: 15 },
    { name: "A", color: "#123456" },
  ]).map((x) => x.color),
  ["#000000", "#EF0000", "#00B050", "#123456"],
);
seed(["communication-settings", "e"], {
  invites: true,
  registrations: true,
  changes: true,
  reminders: true,
  agreements: true,
  program: false,
  overnight: false,
  transport: false,
});
const prefs = render(m.Preferences);
assert.equal(prefs.match(/role="switch"/g).length, 8);
assert.equal(prefs.match(/checked=""/g).length, 5);
assert.doesNotMatch(coach, /Kommunikation/);
assert.match(admin("niveau=system"), /Kommunikation/);
seed(["communication-log", "p", "", "", 0], {
  counts: { accepted: 1 },
  rows: [
    {
      id: "sample",
      created: "2027-01-01",
      kind: "selected",
      state: "accepted",
      subject: "<script>",
      recipient: "Test",
    },
  ],
});
const log = render(m.Communication);
assert.match(log, /&lt;script&gt;/);
assert.match(log, /Accepteret/);
assert.match(log, /Leveret/);
assert.match(
  render(m.Activity, { view: "administrer" }),
  /Besked om vigtig ændring/,
);
client.clear();
console.log("Node checks passed");
