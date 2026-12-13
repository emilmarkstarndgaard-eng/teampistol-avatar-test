import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const headers = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply(405, { error: "Metoden understøttes ikke." });

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401, { error: "Log ind igen." });

  const body = await request.json().catch(() => null);
  const personId = body?.personId;
  if (typeof personId !== "string" || !uuid.test(personId)) {
    return reply(400, { error: "Vælg en profil." });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(503, { error: "Funktionen er ikke konfigureret." });

  const auth = { persistSession: false, autoRefreshToken: false };
  const caller = createClient(url, anonKey, { auth, global: { headers: { Authorization: authorization } } });
  const { data: session, error: loginError } = await caller.auth.getUser(authorization.slice(7));
  if (loginError || !session.user) return reply(401, { error: "Log ind igen." });

  const { error } = await caller.schema("tp_next")
    .rpc("execute_verified_profile_deletion", { p_person_id: personId });
  if (error?.code === "42501") return reply(403, { error: "Du kan ikke slette denne profil." });
  if (error?.code === "23503") return reply(409, { error: "Profilen er knyttet til fælles data og skal gennemgås manuelt." });
  if (error) return reply(409, { error: "Sletningen kunne ikke startes. Kontrollér den verificerede anmodning." });

  const admin = createClient(url, serviceKey, { auth });
  const db = admin.schema("tp_next");
  const { data: cleanup, error: readError } = await db.from("profile_deletion_cleanup")
    .select("auth_user_id").eq("person_id", personId).maybeSingle();
  if (readError) return reply(500, { error: "Oprydningen kunne ikke hentes. Prøv igen." });
  if (!cleanup) return reply(200, { completed: true });

  if (cleanup.auth_user_id) {
    const file = await admin.storage.from("tp-avatars-dev").remove([cleanup.auth_user_id + "/avatar.jpg"]);
    if (file.error) return reply(502, { error: "Profilbilledet kunne ikke fjernes. Genoptag oprydningen." });

    const login = await admin.auth.admin.deleteUser(cleanup.auth_user_id);
    if (login.error && login.error.status !== 404 && login.error.code !== "user_not_found") {
      return reply(502, { error: "Login kunne ikke fjernes. Genoptag oprydningen." });
    }
  }

  const { error: clearError } = await db.from("profile_deletion_cleanup").delete().eq("person_id", personId);
  if (clearError) return reply(500, { error: "Oprydningen kunne ikke afsluttes. Prøv igen." });
  return reply(200, { completed: true });
});
