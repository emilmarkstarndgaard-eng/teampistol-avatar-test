export const modules = {
  tilmelding: ["registration", "Tilmelding"],
  transport: ["event-transport", "Transport"],
  praktisk: ["event-practical", "Praktisk information"],
  administrer: ["event-manage", "Administrér aktivitet"],
  bestilling: ["event-overnight", "Bestillingsoversigt"],
  deltagerliste: ["event-participants", "Fuld deltagerliste"],
  opret: ["event-create", "Opret aktivitet"],
  aftaler: ["agreements", "Atletaftaler"],
  atleter: ["coach", "Atletoversigt"],
  interaktioner: ["coach-interactions", "Trænerinteraktioner"],
  brugere: ["admin-users", "Brugeradministration"],
  analyse: ["statistics", "Fuld statistik"],
  profilvalg: ["index", "Profilindstillinger"],
  hjaelpere: ["event-helpers", "Hjælpere"],
  hold: ["session-participants", "Holddeltagere"],
};
export const eventTools = [
  "tilmelding",
  "transport",
  "praktisk",
  "administrer",
  "bestilling",
  "deltagerliste",
  "hjaelpere",
  "hold",
];
export function moduleLink(key, query = "") {
  const params = new URLSearchParams(query);
  params.set("vis", key);
  const page =
    eventTools.includes(key) || key === "opret"
      ? "/aktiviteter"
      : key === "analyse"
        ? "/statistik"
        : key === "profilvalg"
          ? "/min-profil"
          : "/mere";
  return page + "?" + params;
}
