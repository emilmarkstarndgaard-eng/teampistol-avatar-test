import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Feedback, read } from "./Tools";
export const rpc = (db, name, args = {}) => read(db.rpc(name, args));
export const options = (rows, key, label) =>
  rows.map((r) => [r[key], typeof label === "function" ? label(r) : r[label]]);
export function Field({
  label,
  name,
  type = "text",
  value,
  choices,
  optional = false,
  onChange,
  ...props
}) {
  const attrs = {
    name,
    required: !optional,
    defaultValue: value ?? "",
    onChange,
    ...props,
  };
  return (
    <label>
      {label}
      {choices ? (
        <select {...attrs}>
          {choices.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea {...attrs} />
      ) : (
        <input
          type={type === "clock" ? "text" : type}
          {...(type === "clock"
            ? { pattern: "([01][0-9]|2[0-3]):[0-5][0-9]", placeholder: "HH:mm" }
            : {})}
          {...attrs}
        />
      )}
    </label>
  );
}
export function Load({ keys, load, children }) {
  const q = useQuery({
    queryKey: keys,
    queryFn: load,
    retry: false,
    staleTime: 0,
  });
  return q.isError || q.isPending ? <Feedback query={q} /> : children(q.data);
}
export function Action({
  children,
  label,
  ask,
  run,
  disabled = false,
  done = "Gemt.",
  after,
  reset = false,
}) {
  const client = useQueryClient();
  const m = useMutation({
    mutationFn: run,
    onSuccess: async (result, { form }) => {
      if (result === false) return;
      if (reset) form.reset();
      await client.invalidateQueries();
      after?.(result);
    },
  });
  return (
    <form
      className="grid gap-2 min-w-0 my-2 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        if (!m.isPending && (!ask || confirm(ask)))
          m.mutate({
            values: Object.fromEntries(new FormData(e.currentTarget)),
            form: e.currentTarget,
          });
      }}
    >
      <fieldset
        disabled={disabled || m.isPending}
        className="grid gap-3 min-w-0"
        onChange={() => m.reset()}
      >
        {children}
        <button>{m.isPending ? "Gemmer…" : label}</button>
      </fieldset>
      {m.isError && (
        <p role="alert">Handlingen kunne ikke bekræftes. {m.error.message}</p>
      )}
      {m.isSuccess && m.data !== false && (
        <p role="status">{typeof done === "function" ? done(m.data) : done}</p>
      )}
    </form>
  );
}
export function Search({ rows, children }) {
  const [term, set] = useState("");
  const list =
    rows.length <= 6
      ? rows
      : rows.filter(
          (r) =>
            !term ||
            Object.values(r).some(
              (v) =>
                typeof v === "string" &&
                v.toLowerCase().includes(term.toLowerCase()),
            ),
        );
  return (
    <>
      {rows.length > 6 && (
        <Field
          type="search"
          optional
          label="Søg"
          onChange={(e) => set(e.target.value)}
        />
      )}
      {list.length ? children(list) : <p>Ingen at vise.</p>}
    </>
  );
}
