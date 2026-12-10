// Team Pistol – DEL15
// Edge Function: tp-admin-invite
// Invite an Auth user and link the account to a tp_next person + group role.
// The service-role key is used only inside this server-side function.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type InviteBody = {
  email: string;
  fullName: string;
  groupId: string;
  groupRole: "athlete" | "coach" | "guest_coach" | "group_admin";
  existingPersonId?: string;
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return response(405, { error: "Method not allowed" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return response(500, { error: "Server configuration is incomplete" });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return response(401, { error: "Login required" });
  }
  const accessToken = authHeader.slice("Bearer ".length);

  // Validate caller's JWT with the public/anon client.
  const callerClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(accessToken);
  if (callerError || !callerData.user) {
    return response(401, { error: "Invalid login session" });
  }

  // Elevated client is confined to this Edge Function.
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = admin.schema("tp_next");

  // Resolve caller -> active person -> system_admin.
  const { data: actor, error: actorError } = await db
    .from("people")
    .select("id")
    .eq("auth_user_id", callerData.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (actorError || !actor) {
    return response(403, { error: "Active Team Pistol person not found for caller" });
  }

  const { data: systemGrant, error: grantError } = await db
    .from("system_role_grants")
    .select("role")
    .eq("person_id", actor.id)
    .eq("role", "system_admin")
    .maybeSingle();

  if (grantError) {
    return response(403, { error: "System administrator access required" });
  }

  let body: InviteBody;
  try {
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return response(400, {error:"Invalid request body"});
  } catch {
    return response(400, { error: "Request body must be valid JSON" });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.fullName ?? "").trim();
  const groupId = String(body.groupId ?? "").trim();
  const groupRole = body.groupRole;
  const existingPersonId = typeof body.existingPersonId === "string" ? body.existingPersonId.trim() : undefined;

  if (
    !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    fullName.length < 2 || fullName.length > 160 ||
    !isUuid(groupId) ||
    (body.existingPersonId !== undefined &&
      (typeof body.existingPersonId !== "string" || !existingPersonId || !isUuid(existingPersonId))) ||
    !["athlete", "coach", "guest_coach", "group_admin"].includes(groupRole)
  ) {
    return response(400, { error: "Invalid email, name, group, person or group role" });
  }

  const { data: group, error: groupError } = await db
    .from("groups")
    .select("id, active, organization_id")
    .eq("id", groupId)
    .eq("active", true)
    .maybeSingle();

  if (groupError || !group) {
    return response(400, { error: "Active group not found" });
  }

  const {data: organization, error: organizationError} = await db.from("organizations").select("id").eq("id",group.organization_id).eq("active",true).maybeSingle();
  if (organizationError || !organization) return response(403,{error:"Active organization required"});

  // Coaches may invite athletes in their own active groups.
  if (!systemGrant) {
    const { data: membership, error: membershipError } = await db.from("group_memberships")
      .select("person_id").eq("person_id", actor.id).eq("group_id", groupId).eq("status", "active").maybeSingle();
    const allowedRoles = groupRole === "athlete" ? ["group_admin", "coach"] : ["group_admin"];
    const { data: grants, error: roleError } = await db.from("group_role_grants")
      .select("role").eq("person_id", actor.id).eq("group_id", groupId).in("role", allowedRoles);
    if (membershipError || roleError || !membership || !grants?.length) {
      return response(403, { error: "Du har ikke adgang til at invitere med den valgte rolle i gruppen." });
    }
    // Linking a global identity can grant access outside the selected group.
    if (existingPersonId) return response(403, {error:"Existing person account linking requires a system administrator"});
  }

  let personId: string | null = null;
  let createdPerson = false;
  let linkedExistingPerson = false;
  let invitedAuthUserId: string | null = null;
  let previousMembership: Record<string, unknown> | null = null;
  let previousRoleExisted = false;
  let membershipWasTouched = false;
  let roleWasTouched = false;

  // If supplied, only link an existing person that has no Auth account yet.
  if (existingPersonId) {
    const { data: existingPerson, error: personLookupError } = await db
      .from("people")
      .select("id, auth_user_id, status")
      .eq("id", existingPersonId)
      .maybeSingle();

    if (personLookupError || !existingPerson) {
      return response(404, { error: "Existing person not found" });
    }
    if (existingPerson.auth_user_id) {
      return response(409, { error: "Person already has an Auth account" });
    }
    if (existingPerson.status !== "active") {
      return response(409, { error: "Only active persons can be invited" });
    }
    personId = existingPerson.id;

    const { data: oldMembership, error: oldMembershipError } = await db
      .from("group_memberships")
      .select("person_id, group_id, status, joined_on, left_on")
      .eq("person_id", personId)
      .eq("group_id", groupId)
      .maybeSingle();
    if (oldMembershipError) {
      return response(500, { error: oldMembershipError.message });
    }
    previousMembership = oldMembership;

    const { data: oldRole, error: oldRoleError } = await db
      .from("group_role_grants")
      .select("person_id")
      .eq("person_id", personId)
      .eq("group_id", groupId)
      .eq("role", groupRole)
      .maybeSingle();
    if (oldRoleError) {
      return response(500, { error: oldRoleError.message });
    }
    previousRoleExisted = Boolean(oldRole);
  }

  // Invite first; if later DB work fails, the invited Auth account is compensated/deleted.
  const redirectTo = Deno.env.get("INVITE_REDIRECT_URL");
  const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
    email,
    {
      data: { full_name: fullName },
      ...(redirectTo ? { redirectTo } : {}),
    },
  );

  if (inviteError || !inviteData.user) {
    return response(400, {
      error: inviteError?.message ?? "Could not create invitation",
    });
  }
  invitedAuthUserId = inviteData.user.id;

  try {
    if (personId) {
      const { data: linked, error: linkError } = await db
        .from("people")
        .update({ auth_user_id: invitedAuthUserId })
        .eq("id", personId)
        .is("auth_user_id", null)
        .eq("status", "active")
        .select("id")
        .maybeSingle();

      if (linkError || !linked) {
        throw new Error(linkError?.message ?? "Person was linked by another process");
      }
      linkedExistingPerson = true;
    } else {
      const { data: created, error: createPersonError } = await db
        .from("people")
        .insert({
          auth_user_id: invitedAuthUserId,
          full_name: fullName,
          status: "active",
        })
        .select("id")
        .single();

      if (createPersonError || !created) {
        throw new Error(createPersonError?.message ?? "Could not create person");
      }
      personId = created.id;
      createdPerson = true;
    }

    membershipWasTouched = true;
    const { error: membershipError } = await db
      .from("group_memberships")
      .upsert(
        {
          person_id: personId,
          group_id: groupId,
          status: "active",
          joined_on: new Date().toISOString().slice(0, 10),
          left_on: null,
        },
        { onConflict: "person_id,group_id" },
      );

    if (membershipError) throw new Error(membershipError.message);

    roleWasTouched = true;
    const { error: roleError } = await db
      .from("group_role_grants")
      .upsert(
        { person_id: personId, group_id: groupId, role: groupRole },
        { onConflict: "person_id,group_id,role" },
      );

    if (roleError) throw new Error(roleError.message);

    const { error: auditError } = await db.from("access_audit_log").insert({
      actor_person_id: actor.id,
      action: "person_invited_and_group_access_granted",
      target_type: "person",
      target_id: personId,
      person_id: personId,
      group_id: groupId,
      details: {
        email,
        group_role: groupRole,
        auth_user_id: invitedAuthUserId,
        linked_existing_person: linkedExistingPerson,
      },
    });

    if (auditError) throw new Error(auditError.message);

    return response(200, {
      ok: true,
      personId,
      authUserId: invitedAuthUserId,
      invited: true,
      linkedExistingPerson,
      groupId,
      groupRole,
    });
  } catch (error) {
    // Best-effort compensation. Report if cleanup itself fails.
    let cleanupError: string | null = null;

    if (createdPerson && personId) {
      // New person's dependent membership/role rows are removed by FK cascade.
      const { error } = await db.from("people").delete().eq("id", personId);
      if (error) cleanupError = `Person cleanup failed: ${error.message}`;
    } else if (linkedExistingPerson && personId) {
      // Restore only the rows this request may have changed; preserve prior state.
      if (roleWasTouched && !previousRoleExisted) {
        const { error } = await db.from("group_role_grants")
          .delete().eq("person_id", personId).eq("group_id", groupId).eq("role", groupRole);
        if (error) cleanupError = `Role cleanup failed: ${error.message}`;
      }
      if (membershipWasTouched) {
        if (previousMembership) {
          const { error } = await db.from("group_memberships")
            .upsert(previousMembership, { onConflict: "person_id,group_id" });
          if (error) cleanupError = [cleanupError, `Membership restore failed: ${error.message}`]
            .filter(Boolean).join("; ");
        } else {
          const { error } = await db.from("group_memberships")
            .delete().eq("person_id", personId).eq("group_id", groupId);
          if (error) cleanupError = [cleanupError, `Membership cleanup failed: ${error.message}`]
            .filter(Boolean).join("; ");
        }
      }
      const { error } = await db
        .from("people")
        .update({ auth_user_id: null })
        .eq("id", personId)
        .eq("auth_user_id", invitedAuthUserId);
      if (error) cleanupError = [cleanupError, `Person unlink failed: ${error.message}`]
        .filter(Boolean).join("; ");
    }

    if (invitedAuthUserId) {
      const { error } = await admin.auth.admin.deleteUser(invitedAuthUserId);
      if (error) {
        cleanupError = [cleanupError, `Auth cleanup failed: ${error.message}`]
          .filter(Boolean).join("; ");
      }
    }

    return response(500, {
      error: error instanceof Error ? error.message : "Invitation setup failed",
      cleanupError,
    });
  }
});
