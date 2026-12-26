import { Action, Field, rpc } from "./Controls";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { read, Feedback } from "./Tools";
const audiences = {
  participants: "Deltagere",
  group: "Gruppen",
  coaches: "Trænere",
};
export default function Documents({
  db,
  sb,
  id,
  person,
  coach,
  practical = false,
}) {
  const storage = sb.storage.from("tp-event-documents-dev");
  const client = useQueryClient();
  const queryKey = ["documents", person, id, practical];
  const q = useQuery({
    queryKey,
    queryFn: () =>
      read(
        db.rpc(practical ? "list_practical_documents" : "event_document_list", {
          p_event_id: id,
        }),
      ),
  });
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState("");
  const upload = useMutation({
    mutationFn: async (form) => {
      const file = form.get("file");
      if (
        !file.size ||
        file.size > 5242880 ||
        file.type !== "application/pdf" ||
        (await file.slice(0, 5).text()) !== "%PDF-"
      )
        throw Error("Vælg en PDF på højst 5 MB.");
      const doc = crypto.randomUUID();
      const path = id + "/" + doc + ".pdf";
      const { error } = await storage.upload(path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (error) throw Error("Filen kunne ikke uploades.");
      try {
        await read(
          db.rpc("register_event_document", {
            p_event_id: id,
            p_document_id: doc,
            p_title: form.get("title").trim(),
            p_visibility: form.get("visibility"),
          }),
        );
        if (practical)
          await rpc(db, "update_event_document_details", {
            p_document_id: doc,
            p_title: form.get("title").trim(),
            p_visibility: "participants",
            p_category: form.get("category"),
            p_description: null,
          });
      } catch {
        throw Error(
          "Filen blev uploadet, men registreringen fejlede. Kontakt administratoren.",
        );
      }
    },
    onSuccess: () => client.invalidateQueries(),
  });
  async function download(row) {
    setMessage("");
    try {
      const blob = await read(storage.download(row.storage_path));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = row.title + ".pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      setMessage("Dokumentet kunne ikke hentes.");
    }
  }
  return (
    <section className="panel grid gap-4">
      <h1>Dokumenter</h1>
      {coach && (
        <details>
          <summary>Tilføj PDF</summary>
          <form
            className="grid gap-3 mt-4 w-full"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              upload.mutate(new FormData(form), {
                onSuccess: () => form.reset(),
              });
            }}
          >
            <label>
              Titel
              <input name="title" required pattern=".*\S.*" />
            </label>
            {practical ? (
              <>
                <input type="hidden" name="visibility" value="participants" />
                <Field
                  label="Kategori"
                  name="category"
                  choices={Object.entries({
                    competition: "Stævneinformation",
                    program: "Program",
                    travel: "Rejse",
                    accommodation: "Overnatning",
                    other: "Andet",
                  })}
                />
              </>
            ) : (
              <label>
                Hvem må se filen?
                <select name="visibility">
                  {Object.entries(audiences).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              PDF · højst 5 MB
              <input
                type="file"
                accept="application/pdf"
                name="file"
                required
              />
            </label>
            <button disabled={upload.isPending}>
              {upload.isPending ? "Uploader…" : "Upload dokument"}
            </button>
          </form>
        </details>
      )}
      {upload.isError && <p role="alert">{upload.error.message}</p>}
      {upload.isSuccess && <p role="status">Dokumentet er uploadet.</p>}
      {message && <p role="alert">{message}</p>}
      {!q.data || q.isError ? (
        <Feedback query={q} />
      ) : !q.data.length ? (
        <p>Ingen dokumenter endnu.</p>
      ) : (
        q.data.map((row) => (
          <div key={row.storage_path} className="event flex-wrap">
            <div>
              <b>{row.title}</b>
              <small>{audiences[row.visibility]}</small>
            </div>
            {practical && coach && (
              <Action
                ask="Fjern dokumentet?"
                label="Fjern"
                run={() =>
                  rpc(db, "remove_event_document", {
                    p_document_id: row.document_id,
                  })
                }
              />
            )}
            {practical && (
              <>
                <button
                  className="outline-action"
                  onClick={async () => {
                    try {
                      const data = await read(
                        storage.createSignedUrl(row.storage_path, 60),
                      );
                      setPreview({
                        path: row.storage_path,
                        url: data.signedUrl,
                      });
                    } catch {
                      setMessage("Filen kunne ikke åbnes.");
                    }
                  }}
                >
                  Åbn PDF
                </button>
                {preview?.path === row.storage_path && (
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    className="more"
                    href={preview.url}
                  >
                    Åbn i ny fane ↗
                  </a>
                )}
              </>
            )}
            <button onClick={() => download(row)}>
              <FileText size={17} />
              Hent PDF
            </button>
          </div>
        ))
      )}
    </section>
  );
}
