import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
  const secret = Deno.env.get("RETENTION_JOB_SECRET");
  if (!secret || request.headers.get("x-retention-job-secret") !== secret) {
    return reply(401, { error: "Unauthorized" });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply(503, { error: "Database configuration is incomplete" });
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).schema("tp_next");

  const { error: anonymizationError } = await db.rpc("anonymize_expired_event_participation");
  if (anonymizationError) return reply(500, { error: "Event participation could not be anonymized" });

  const site = Deno.env.get("RETENTION_REVIEW_SITE_URL") ?? "https://performio.dk/";
  const from = Deno.env.get("PRIVACY_NOTICE_FROM");
  const resendKey = Deno.env.get("PRIVACY_NOTICE_RESEND_API_KEY");
  const base = site && URL.canParse(site) ? new URL(site) : null;
  if (!base || base.protocol !== "https:" || !from || !resendKey) {
    return reply(503, { error: "Retention job mail configuration is incomplete" });
  }

  const link = new URL("admin-users.html#retentionPanel", base.href.replace(/\/?$/, "/"));
  const { data: digest, error } = await db.rpc("prepare_retention_digest")
    .maybeSingle().overrideTypes<{ id: string; case_count: number } | null, { merge: false }>();
  if (error) return reply(500, { error: "Retention cases could not be checked" });
  if (!digest) return reply(200, { sent: false, caseCount: 0 });

  const text = [
    "Der er " + digest.case_count + " nye sletningssager til gennemgang.",
    "Log ind i Performio, og åbn Brugeradministration → Sletningssager.",
    link.href,
  ].join("\n\n");
  try {
    const delivery = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + resendKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "retention-digest/" + digest.id,
      },
      body: JSON.stringify({ from, to: ["emstrander@gmail.com"], subject: "Nye sletningssager i Performio", text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!delivery.ok) return reply(502, { error: "Digest delivery failed" });
  } catch {
    return reply(502, { error: "Digest delivery could not be confirmed" });
  }

  const { error: confirmError } = await db.rpc("confirm_retention_digest", { p_digest_id: digest.id });
  if (confirmError) return reply(500, { error: "Digest delivery could not be recorded" });
  return reply(200, { sent: true, caseCount: digest.case_count });
});
