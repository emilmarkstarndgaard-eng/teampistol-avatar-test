import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";
import { deliver, testAllowed, verified } from "../_shared/mail.ts";
const env = (k: string) => Deno.env.get(k);
const db = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
).schema("tp_next");
const reply = (status: number) => new Response(null, { status });
Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405);
  if (new URL(req.url).pathname.endsWith("/webhook")) {
    const raw = await req.text();
    if (!verified(raw, req.headers, env("RESEND_WEBHOOK_SECRET") || "")) {
      return reply(401);
    }
    let event;
    try {
      event = JSON.parse(raw);
    } catch {
      return reply(400);
    }
    const state = ({
      "email.delivered": "delivered",
      "email.bounced": "bounced",
      "email.failed": "failed",
      "email.suppressed": "bounced",
    } as Record<string, string>)[event.type];
    if (!state || !event.data?.email_id) return reply(204);
    const { data, error } = await db.rpc("communication_receipt", {
      p_provider: event.data.email_id,
      p_state: state,
    });
    // Ask Resend to retry a receipt that raced the worker's commit. Ignore unrelated SMTP mail.
    if (error) return reply(503);
    if (!data && event.data.tags?.performio === "transactional") {
      return reply(503);
    }
    return reply(204);
  }
  const token = env("COMMUNICATION_JOB_SECRET"),
    key = env("PRIVACY_NOTICE_RESEND_API_KEY");
  if (!token || req.headers.get("x-communication-secret") !== token) {
    return reply(401);
  }
  if (
    !key || env("COMMUNICATION_MODE") !== "test" ||
    !env("COMMUNICATION_TEST_ALLOWLIST")
  ) return reply(503);
  // One recipient per authorized test invocation. No production mode.
  const { data: j, error } = await db.rpc("communication_claim");
  if (error) return reply(503);
  if (!j) return reply(204);
  const result = testAllowed(
      j.address,
      env("COMMUNICATION_MODE"),
      env("COMMUNICATION_TEST_ALLOWLIST"),
    )
    ? await deliver(key, j.address, "notice/" + j.id, j)
    : { code: 403, provider: null };
  const done = await db.rpc("communication_finish", {
    p_id: j.id,
    p_lease: j.lease,
    p_provider: result.provider,
    p_code: result.code,
  });
  return reply(done.error ? 503 : 204);
});
