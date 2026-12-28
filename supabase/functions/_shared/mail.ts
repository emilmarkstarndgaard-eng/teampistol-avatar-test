import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

export type Notice = {
  first: string;
  subject: string;
  body: string;
  kind: string;
  category?: string;
  event?: string;
  agreement?: string;
  title?: string;
  start?: string;
  end?: string;
  location?: string;
  deadline?: string;
};
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const date = new Intl.DateTimeFormat("da-DK", {
  timeZone: "Europe/Copenhagen",
  dateStyle: "long",
  timeStyle: "short",
  hourCycle: "h23",
});
const when = (d: string) =>
  date.format(new Date(d)).replace(/(\d{2})\.(\d{2})$/, "$1:$2");
export function template(n: Notice) {
  const base = "https://performio.dk/beta/";
  const view = ({
    invites: "tilmelding",
    reminders: "tilmelding",
    registrations: "tilmelding",
    program: "praktisk",
    transport: n.kind === "transport" ? "praktisk" : "transport",
    overnight: "praktisk",
  } as Record<string, string>)[n.category || ""];
  const path = n.kind === "retention"
    ? "mere?vis=brugere&niveau=system#retentionPanel"
    : n.agreement
    ? "mere?vis=aftaler&aftale=" + encodeURIComponent(n.agreement)
    : n.kind === "cancelled"
    ? "notifikationer"
    : "aktiviteter?id=" + encodeURIComponent(n.event || "") +
      (view ? "&vis=" + view : "");
  const url = base + path;
  const label = n.agreement
    ? "Se atletaftalen"
    : n.kind === "retention"
    ? "Gennemgå sager"
    : n.kind === "cancelled"
    ? "Se notifikationer"
    : n.deadline
    ? "Svar på tilmeldingen"
    : "Se aktiviteten";
  const lines = [
    "Hej " + (n.first || "med dig") + ",",
    n.body,
    n.title,
    n.start &&
    ("Tidspunkt · " + when(n.start) + (n.end ? " – " + when(n.end) : "")),
    n.location && ("Sted · " + n.location),
    n.deadline && ("Svar senest " + when(n.deadline)),
  ].filter(Boolean) as string[];
  const subject = n.subject.replace(/[\r\n]/g, " ");
  return {
    subject,
    text: [subject, ...lines, label + " · " + url, "Venlig hilsen Performio"]
      .join("\n\n"),
    html:
      '<!doctype html><html lang="da"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="background:#f2f6f8;margin:0;padding:16px;font:16px/1.5 Arial,sans-serif;color:#103047"><div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#103047;color:white;font-size:24px;padding:20px 24px"><strong>Performio</strong></div><div style="padding:24px;overflow-wrap:anywhere"><h1 style="font-size:23px;margin:0">' +
      escape(subject) + "</h1>" +
      lines.map((s) => "<p>" + escape(s) + "</p>").join("") + '<a href="' +
      escape(url) +
      '" style="display:inline-block;background:#087779;color:white;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold">' +
      label + "</a><p>Venlig hilsen<br>Performio</p></div></div></body></html>",
  };
}
export async function deliver(
  key: string,
  to: string,
  id: string,
  n: Notice,
  send: typeof fetch = fetch,
) {
  try {
    const res = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": id,
      },
      body: JSON.stringify({
        from: "Performio <besked@mail.performio.dk>",
        to: [to],
        tags: [{ name: "performio", value: "transactional" }],
        ...template(n),
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { code: res.status, provider: null };
    const body = await res.json();
    return {
      code: typeof body.id === "string" ? 200 : 0,
      provider: typeof body.id === "string" ? body.id : null,
    };
  } catch {
    return { code: 0, provider: null };
  }
}
export function verified(
  raw: string,
  headers: Headers,
  secret: string,
  now = Date.now(),
) {
  const id = headers.get("svix-id"), ts = headers.get("svix-timestamp");
  if (
    !secret.startsWith("whsec_") || !id || !ts || !/^\d+$/.test(ts) ||
    Math.abs(now / 1000 - Number(ts)) > 300
  ) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  if (key.length < 16) return false;
  const digest = createHmac("sha256", key).update(id + "." + ts + "." + raw)
    .digest();
  return (headers.get("svix-signature") || "").split(" ").some((s) => {
    if (!s.startsWith("v1,")) return false;
    const signature = Buffer.from(s.slice(3), "base64");
    return signature.length === digest.length &&
      timingSafeEqual(digest, signature);
  });
}
export function testAllowed(
  address: string,
  mode: string | undefined,
  allow: string | undefined,
) {
  return mode === "test" && !!address && !!allow &&
    allow.split(",").some((s) =>
      s.trim().toLowerCase() === address.toLowerCase()
    );
}
