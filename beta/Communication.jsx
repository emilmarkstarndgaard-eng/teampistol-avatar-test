import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rpc, Action, Field } from "./Controls";
import { Feedback } from "./Tools";
import Directory from "./Directory";
import { Mark } from "./Marks";
import { formatDateTime } from "../display-dates";

const categories = {
  invites: "Invitationer og udtagelser",
  registrations: "Tilmeldinger og afmeldinger",
  changes: "Ændringer af aktiviteter",
  reminders: "Påmindelser",
  agreements: "Atletaftaler",
  program: "Program",
  transport: "Kørsel",
  overnight: "Overnatning",
};
export function Preferences({ db, id }) {
  const client = useQueryClient();
  const queryKey = ["communication-settings", id];
  const settings = useQuery({
    queryKey,
    queryFn: () => rpc(db, "communication_settings"),
  });
  const save = useMutation({
    mutationFn: (args) => rpc(db, "communication_settings", args),
    onSuccess: (data) => client.setQueryData(queryKey, data),
  });
  return (
    <details>
      <summary>Notifikationer og e-mail</summary>
      <p>
        Vælg, hvad du vil modtage på e-mail. Beskeder i Performio og nødvendige
        mails om din konto, sikkerhed og persondata fortsætter.
      </p>
      <small>
        Testtilstand · Nye aktivitets- og aftalemails er blokeret for
        almindelige brugere.
      </small>
      {settings.data && !settings.isError ? (
        Object.entries(categories).map(([k, label]) => (
          <div key={k}>
            <label className="mail-switch">
              {label}
              <input
                role="switch"
                type="checkbox"
                checked={!!settings.data[k]}
                disabled={save.isPending}
                onChange={(e) =>
                  save.mutate({ p_category: k, p_enabled: e.target.checked })
                }
              />
            </label>
            {["program", "transport", "overnight"].includes(k) &&
              !settings.data[k] &&
              (settings.data.explicit?.[k] === false ? (
                <small>Også vigtige ændringer er fravalgt.</small>
              ) : (
                <button
                  type="button"
                  className="outline-action"
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate({ p_category: k, p_enabled: false })
                  }
                >
                  Fravælg også vigtige ændringer af {label.toLowerCase()}
                </button>
              ))}
          </div>
        ))
      ) : (
        <Feedback query={settings} />
      )}
      <small>
        Program, kørsel og overnatning har som standard kun beskeder i
        Performio. En træner kan anmode om mail ved en vigtig ændring. Slår du
        selv mail fra, respekteres det også ved vigtige ændringer.
      </small>
      <p role="status">
        {save.isError
          ? "Valget kunne ikke gemmes. Prøv igen."
          : save.isSuccess
            ? "Gemt."
            : ""}
      </p>
    </details>
  );
}
export function DeletionContact({ db, id }) {
  const q = useQuery({
    queryKey: ["privacy-contact", id],
    queryFn: () => rpc(db, "privacy_contact"),
  });
  return q.data && !q.isError ? (
    <a
      className="more"
      href={
        "mailto:" +
        encodeURIComponent(q.data).replace("%40", "@") +
        "?subject=Anmodning%20om%20sletning%20af%20Performio-profil"
      }
    >
      Skriv til Emil
    </a>
  ) : q.isPending ? (
    <small>Henter kontakt…</small>
  ) : (
    <a href="https://performio.dk/privacy.html">
      Kontakt via privatlivspolitikken
    </a>
  );
}
const states = {
  pending: "Afventer",
  accepted: "Accepteret",
  delivered: "Leveret",
  failed: "Fejlet",
  bounced: "Afvist",
  blocked: "Blokeret",
};
const types = {
  event_preregistered: "Forhåndstilmelding",
  reminder: "Påmindelse",
  registered: "Tilmelding",
  withdrawn: "Afmelding",
  coach_registered: "Trænertilmelding",
  coach_withdrawn: "Trænerafmelding",
  selected: "Udtagelse",
  cancelled: "Aflysning",
  place: "Sted",
  dates: "Dato",
  session_updated: "Skydetid",
  session_cancelled: "Aflyst tid",
  ride: "Samkørsel",
  ride_cancelled: "Aflyst kørsel",
  agreement_new: "Ny aftale",
  agreement_changed: "Ændret aftale",
  agreement_approved: "Godkendelse",
  retention: "Sletningskontrol",
  ...categories,
};
export function Communication({ db, person }) {
  const [query, search] = useState(""),
    [state, filter] = useState(""),
    [offset, page] = useState(0);
  const q = useQuery({
    queryKey: ["communication-log", person, query, state, offset],
    queryFn: () =>
      rpc(db, "communication_log", {
        p_query: query,
        p_state: state,
        p_offset: offset,
      }),
    retry: false,
    gcTime: 0,
  });
  return (
    <>
      <p>
        Testtilstand · Accepteret betyder, at Resend har modtaget mailen.
        Levering kræver en bekræftet kvittering. Auth-mails og mails fra
        brugerens eget mailprogram indgår ikke.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          search(e.currentTarget.elements.term.value.trim());
          page(0);
        }}
        className="grid gap-3 sm:grid-cols-2"
      >
        <Field
          label="Søg efter modtager, emne eller aktivitet"
          type="search"
          name="term"
          optional
          maxLength={100}
        />
        <Field
          label="Status"
          optional
          choices={[["", "Alle"], ...Object.entries(states)]}
          onChange={(e) => {
            filter(e.target.value);
            page(0);
          }}
        />
        <button>Søg</button>
        <button
          type="button"
          className="outline-action"
          onClick={() => q.refetch()}
        >
          Opdatér
        </button>
      </form>
      {q.isError || !q.data ? (
        <Feedback query={q} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(states).map(([k, label]) => (
              <div key={k} className="metric">
                {label}
                <strong>{q.data.counts[k] || 0}</strong>
              </div>
            ))}
          </div>
          {q.data.rows.length ? (
            <Directory
              identify={(r) => r.id}
              columns={[
                "Tidspunkt",
                "Type",
                "Emne",
                "Modtager",
                "Vedrører",
                "Status",
              ]}
              rows={q.data.rows.slice(0, 50)}
              cells={(r) => [
                formatDateTime(r.created),
                types[r.kind],
                r.subject,
                r.recipient,
                r.related,
                <>
                  <Mark
                    status={
                      {
                        pending: "pending",
                        sending: "pending",
                        delivered: "confirmed",
                        failed: "rejected",
                        bounced: "rejected",
                      }[r.state]
                    }
                  >
                    {states[r.state] || "Behandles"}
                  </Mark>
                  {r.issue && (
                    <small>
                      {r.issue} · {r.attempts} forsøg
                    </small>
                  )}
                </>,
              ]}
            />
          ) : (
            <p>Ingen mails at vise.</p>
          )}
          <div className="flex gap-2">
            {offset > 0 && (
              <button onClick={() => page(offset - 50)}>Forrige</button>
            )}
            {q.data.rows.length > 50 && (
              <button onClick={() => page(offset + 50)}>Næste</button>
            )}
          </div>
        </>
      )}
    </>
  );
}
export function ActivityCommunication({ call }) {
  return (
    <details>
      <summary>Besked om vigtig ændring</summary>
      <p>
        Gælder dine gemte ændringer de sidste 30 minutter. Kun berørte deltagere
        uden aktivt fravalg kan få en mail. Testtilstand blokerer almindelig
        udsendelse.
      </p>
      <Action
        label="Anmod om e-mail"
        ask="Anmod om mail om den vigtige ændring?"
        done={(n) =>
          n
            ? "Ændringen er markeret som vigtig. Se leveringsstatus i kommunikationsloggen."
            : "Ingen nye relevante ændringer."
        }
        run={({ values }) =>
          call("communication_important", { p_category: values.category })
        }
      >
        <Field
          label="Ændring"
          name="category"
          choices={["program", "transport", "overnight"].map((k) => [
            k,
            categories[k],
          ])}
        />
      </Action>
    </details>
  );
}
