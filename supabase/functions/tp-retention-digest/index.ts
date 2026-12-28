import { deliver } from "../_shared/mail.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return reply(405, { error: "Method not allowed" });
  }
  const secret = Deno.env.get("RETENTION_JOB_SECRET");
  if (!secret || request.headers.get("x-retention-job-secret") !== secret) {
    return reply(401, { error: "Unauthorized" });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    return reply(503, { error: "Database configuration is incomplete" });
  }
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).schema("tp_next");

  const { error: anonymizationError } = await db.rpc(
    "anonymize_expired_event_participation",
  );
  if (anonymizationError) {
    return reply(500, { error: "Event participation could not be anonymized" });
  }

  const resendKey = Deno.env.get("PRIVACY_NOTICE_RESEND_API_KEY");
  const { data: address, error: configError } = await db.rpc(
    "communication_digest",
  );
  if (configError || !address || !resendKey) {
    return reply(503, { error: "Retention mail configuration is incomplete" });
  }
  const { data: digest, error } = await db.rpc("prepare_retention_digest")
    .maybeSingle().overrideTypes<
    { id: string; case_count: number } | null,
    { merge: false }
  >();
  if (error) {
    return reply(500, { error: "Retention cases could not be checked" });
  }
  if (!digest) return reply(200, { sent: false, caseCount: 0 });

  const delivery = await deliver(
    resendKey,
    address,
    "retention-digest/" + digest.id,
    {
      first: "Emil",
      subject: "Nye sletningssager i Performio",
      kind: "retention",
      body: "Du har " + digest.case_count +
        " nye sletningssager til gennemgang. Log ind for at behandle dem.",
    },
  );
  const logged = await db.rpc("communication_digest", {
    p_digest: digest.id,
    p_provider: delivery.provider,
  });
  if (!delivery.provider || logged.error) {
    return reply(502, { error: "Digest delivery could not be confirmed" });
  }
  const { error: confirmError } = await db.rpc("confirm_retention_digest", {
    p_digest_id: digest.id,
  });
  if (confirmError) {
    return reply(500, { error: "Digest delivery could not be recorded" });
  }
  return reply(200, { sent: true, caseCount: digest.case_count });
});
