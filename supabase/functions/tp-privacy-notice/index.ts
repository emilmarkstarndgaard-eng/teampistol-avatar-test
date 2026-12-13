import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const headers = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const email = /^[^\s@<>,;]+@[^\s@<>,;]+$/;

type NoticeContact = {
  athlete_name: string;
  recipient_email: string | null;
  group_name: string;
  reply_email: string | null;
  sent_at: string | null;
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return respond({ error: "Metoden understøttes ikke." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return respond({ error: "Log ind igen." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond({ error: "Funktionen er ikke konfigureret." }, 503);

  const body = await request.json().catch(() => null);
  const { action, groupId, athleteId } = body ?? {};
  if (!["preview", "send"].includes(action) || typeof groupId !== "string" ||
      typeof athleteId !== "string" || !uuid.test(groupId) || !uuid.test(athleteId)) {
    return respond({ error: "Vælg en skytte og en gruppe." }, 400);
  }

  const auth = { persistSession: false, autoRefreshToken: false };
  const caller = createClient(url, anonKey, { auth, global: { headers: { Authorization: authorization } } });
  const { data: session, error: loginError } = await caller.auth.getUser(authorization.slice(7));
  if (loginError || !session.user) return respond({ error: "Log ind igen." }, 401);

  const { data: contact, error: lookupError } = await caller.schema("tp_next")
    .rpc("coach_privacy_notice_context", { p_group: groupId, p_athlete: athleteId }).maybeSingle().overrideTypes<NoticeContact | null, { merge: false }>();
  if (lookupError) return respond({ error: "Kontaktoplysningerne kunne ikke hentes." }, 500);
  if (!contact) return respond({ error: "Du har ikke adgang til skytten i gruppen." }, 403);

  const base = Deno.env.get("PRIVACY_NOTICE_SITE_URL") ?? "https://emilmarkstarndgaard-eng.github.io/teampistol-avatar-test/";
  const from = Deno.env.get("PRIVACY_NOTICE_FROM");
  const apiKey = Deno.env.get("PRIVACY_NOTICE_RESEND_API_KEY");
  let policyUrl: URL | undefined;
  if (base) {
    try {
      const site = new URL(base.endsWith("/") ? base : base + "/");
      if (site.protocol === "https:") {
        policyUrl = new URL("privacy.html", site);
        policyUrl.searchParams.set("group", groupId);
      }
    } catch { /* An invalid site configuration keeps sending disabled. */ }
  }

  const groupName = contact.group_name.replace(/[\r\n]/g, " ").trim();
  const firstName = contact.athlete_name.trim().split(/\s+/)[0];
  const subject = "Oplysninger om din profil hos " + groupName;
  const message = [
    "Hej " + firstName,
    groupName + " har oprettet en profil til dig i Performio til administration af medlemskab, træning og aktiviteter. Kontaktoplysninger kan være overført fra vores eksisterende medlemsliste.",
    "I gruppens privatlivspolitik kan du læse, hvordan vi bruger oplysningerne, og hvilke rettigheder du har. Du kan læse den uden login.\n" + (policyUrl ?? "[Gruppens privatlivspolitik]"),
    "Hvis du har spørgsmål om gruppens behandling af dine oplysninger, kan du svare på denne mail eller skrive til " + (contact.reply_email ?? "[gruppe-e-mail]") + ".",
    "Venlig hilsen\n" + groupName,
  ].join("\n\n");
  const problem = !email.test(contact.reply_email ?? "")
    ? "En gruppeadministrator skal angive en gruppe-e-mail."
    : !policyUrl || !from || !apiKey ? "Mailafsendelse er endnu ikke aktiveret i Performio." : "";
  const preview = {
    recipient: contact.recipient_email,
    replyEmail: contact.reply_email,
    sentAt: contact.sent_at,
    subject, message, problem,
    canCopy: !!policyUrl && email.test(contact.reply_email ?? ""),
    canSend: !problem && email.test(contact.recipient_email ?? "") && !contact.sent_at,
  };
  if (action === "preview") return respond(preview);
  if (contact.sent_at) return respond({ sentAt: contact.sent_at });
  if (!preview.canSend) return respond({ error: problem || "Skytten mangler en gyldig e-mailadresse." }, 409);

  if (body.recipient !== preview.recipient || body.replyEmail !== preview.replyEmail ||
      body.subject !== subject || body.message !== message) {
    return respond({ error: "Oplysningerne har ændret sig. Åbn forhåndsvisningen igen." }, 409);
  }

  try {
    const delivery = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "privacy-notice/" + groupId.toLowerCase() + "/" + athleteId.toLowerCase(),
      },
      body: JSON.stringify({ from, to: [preview.recipient], reply_to: preview.replyEmail, subject, text: message }),
      signal: AbortSignal.timeout(10000),
    });
    if (!delivery.ok) return respond({ error: "Mailen kunne ikke sendes. Prøv igen senere." }, 502);
  } catch {
    return respond({ error: "Mailafsendelsen kunne ikke bekræftes. Prøv igen senere." }, 502);
  }

  const admin = createClient(url, serviceKey, { auth }).schema("tp_next");
  const { error: logError } = await admin.from("group_privacy_notices")
    .upsert({ group_id: groupId, athlete_id: athleteId }, { onConflict: "group_id,athlete_id", ignoreDuplicates: true });
  if (logError) return respond({ error: "Mailen blev accepteret af mailtjenesten, men afsendelsen blev ikke registreret. Prøv igen snarest." }, 500);

  const { data: log } = await admin.from("group_privacy_notices").select("sent_at")
    .eq("group_id", groupId).eq("athlete_id", athleteId).single();
  return respond({ sentAt: log?.sent_at ?? new Date().toISOString() });
});
