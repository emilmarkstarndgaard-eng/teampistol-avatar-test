alter table tp_next.guest_result_grants add column athlete_approved_at timestamptz;
alter table tp_next.guest_result_grants enable row level security;
revoke insert, update, delete on tp_next.guest_result_grants from public, anon, authenticated;

create function tp_next.guest_result_approved(p_athlete uuid, p_guest uuid, p_group uuid)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from tp_next.guest_result_grants r
    join tp_next.people athlete on athlete.id = r.athlete_person_id and athlete.status = 'active'
    join tp_next.people guest on guest.id = r.guest_person_id and guest.status = 'active'
    join tp_next.groups g on g.id = r.group_id and g.active
    join tp_next.group_memberships am on am.person_id = athlete.id and am.group_id = g.id and am.status in ('active','paused')
    join tp_next.group_memberships gm on gm.person_id = guest.id and gm.group_id = g.id and gm.status = 'active'
    join tp_next.group_role_grants role on role.person_id = guest.id and role.group_id = g.id and role.role = 'guest_coach'
    where r.athlete_person_id = p_athlete and r.guest_person_id = p_guest
      and (p_group is null or r.group_id = p_group) and r.athlete_approved_at is not null
  );
$$;

create or replace function tp_next.is_assigned_guest(target_athlete uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select tp_next.guest_result_approved(target_athlete, tp_next.current_person_id(), null);
$$;

create function tp_next.is_group_coach_for_reading(target_athlete uuid, target_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.people athlete
    join tp_next.group_memberships am on am.person_id = athlete.id and am.status in ('active','paused')
    join tp_next.groups g on g.id = am.group_id and g.active
    join tp_next.group_role_grants gr on gr.group_id = g.id and gr.role in ('coach','group_admin')
    join tp_next.people coach on coach.id = gr.person_id and coach.status = 'active'
    join tp_next.group_memberships cm on cm.person_id = coach.id and cm.group_id = g.id and cm.status = 'active'
    where athlete.id = target_athlete and athlete.status = 'active'
      and coach.id = tp_next.current_person_id()
      and (target_group is null or g.id = target_group)
  );
$$;

create or replace function tp_next.can_read_results(target_athlete uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select target_athlete = tp_next.current_person_id()
    or tp_next.is_group_coach_for_reading(target_athlete, null)
    or tp_next.is_assigned_guest(target_athlete);
$$;

create function tp_next.my_guest_result_choices()
returns table(group_id uuid, group_name text, guest_id uuid, guest_name text, approved boolean)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name::text, p.id, p.full_name::text, r.athlete_approved_at is not null
  from tp_next.guest_result_grants r
  join tp_next.groups g on g.id = r.group_id and g.active
  join tp_next.people p on p.id = r.guest_person_id and p.status = 'active'
  join tp_next.group_memberships m on m.person_id = p.id and m.group_id = g.id and m.status = 'active'
  join tp_next.group_memberships a on a.person_id = r.athlete_person_id and a.group_id = g.id and a.status in ('active','paused')
  join tp_next.group_role_grants gr on gr.person_id = p.id and gr.group_id = g.id and gr.role = 'guest_coach'
  where r.athlete_person_id = tp_next.current_person_id()
  order by g.name, p.full_name, p.id;
$$;

create function tp_next.set_my_guest_result_consent(p_group_id uuid, p_guest_id uuid, p_allow boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := tp_next.current_person_id();
begin
  if me is null or p_allow is null then raise exception 'Log ind igen.' using errcode = '42501'; end if;
  if p_allow and not exists (
    select 1 from tp_next.my_guest_result_choices() c where c.group_id = p_group_id and c.guest_id = p_guest_id
  ) then raise exception 'Gæstetræneren er ikke tilknyttet din gruppe.' using errcode = '42501'; end if;

  -- Serialize consent changes with agreement sharing and discard pre-consent shares.
  perform 1 from tp_next.guest_result_grants r
  where r.group_id = p_group_id and r.guest_person_id = p_guest_id and r.athlete_person_id = me
    and r.athlete_approved_at is not null for update;

  if not p_allow or not found then
    delete from tp_next.guest_agreement_grants gg using tp_next.athlete_agreements a
    where a.id = gg.agreement_id and a.group_id = p_group_id
      and a.athlete_person_id = me and gg.guest_person_id = p_guest_id;
  end if;

  update tp_next.guest_result_grants r
  set athlete_approved_at = case when p_allow then coalesce(r.athlete_approved_at, now()) else null end
  where r.group_id = p_group_id and r.guest_person_id = p_guest_id and r.athlete_person_id = me;

end;
$$;

-- Existing sharing records must remain available for review if any appear before deployment.
-- The result grant starts unapproved, so previous records cannot be read in the meantime.


create function tp_next.guard_guest_agreement_consent()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare agreement tp_next.athlete_agreements%rowtype;
begin
  select * into strict agreement from tp_next.athlete_agreements where id = new.agreement_id;
  perform 1 from tp_next.guest_result_grants r where r.group_id = agreement.group_id
    and r.athlete_person_id = agreement.athlete_person_id and r.guest_person_id = new.guest_person_id
    and r.athlete_approved_at is not null for update;
  if not found or new.granted_by_athlete <> agreement.athlete_person_id then
    raise exception 'Godkend gæstetrænerens adgang til resultater først.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger require_guest_result_consent before insert or update on tp_next.guest_agreement_grants
for each row execute function tp_next.guard_guest_agreement_consent();

create or replace function tp_next.can_read_agreement(target_agreement uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.athlete_agreements a where a.id = target_agreement and (
      a.athlete_person_id = tp_next.current_person_id()
      or tp_next.is_group_coach_for_reading(a.athlete_person_id, a.group_id)
      or (a.status <> 'archived' and exists (
        select 1 from tp_next.guest_agreement_grants gg
        where gg.agreement_id = a.id and gg.guest_person_id = tp_next.current_person_id()
          and gg.granted_by_athlete = a.athlete_person_id
          and tp_next.guest_result_approved(a.athlete_person_id, gg.guest_person_id, a.group_id)
      ))
    )
  );
$$;

create function tp_next.can_read_agreement_version(p_version_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from tp_next.agreement_versions selected
    join tp_next.athlete_agreements a on a.id = selected.agreement_id
    where selected.id = p_version_id and (
      a.athlete_person_id = tp_next.current_person_id()
      or tp_next.is_group_coach_for_reading(a.athlete_person_id, a.group_id)
      or (tp_next.can_read_agreement(a.id) and selected.id = (
        select v.id from tp_next.agreement_versions v
        where v.agreement_id = a.id
          and exists (select 1 from tp_next.agreement_approvals ap
            where ap.version_id = v.id and ap.approver_person_id = a.athlete_person_id)
          and exists (
            select 1 from tp_next.agreement_approvals ap
            join tp_next.people p on p.id = ap.approver_person_id and p.status = 'active'
            join tp_next.group_memberships m on m.person_id = p.id and m.group_id = a.group_id and m.status = 'active'
            join tp_next.group_role_grants r on r.person_id = p.id and r.group_id = a.group_id and r.role in ('coach','group_admin')
            where ap.version_id = v.id and ap.approver_person_id <> a.athlete_person_id
          )
        order by v.version_number desc limit 1
      ))
    )
  );
$$;

alter policy agreement_versions_read on tp_next.agreement_versions
  using (tp_next.can_read_agreement_version(id));

-- The existing status RPC runs with elevated rights, so apply the same version gate there.
alter function tp_next.agreement_approval_status(uuid) rename to agreement_approval_status_internal;
revoke all on function tp_next.agreement_approval_status_internal(uuid) from public, anon, authenticated;

create function tp_next.agreement_approval_status(p_version_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not tp_next.can_read_agreement_version(p_version_id) then
    raise exception 'Du kan ikke læse denne aftaleversion.' using errcode = '42501';
  end if;
  if exists (
    select 1 from tp_next.agreement_versions v join tp_next.athlete_agreements a on a.id = v.agreement_id
    where v.id = p_version_id and (a.athlete_person_id = tp_next.current_person_id()
      or tp_next.is_group_coach_for_reading(a.athlete_person_id, a.group_id))
  ) then return tp_next.agreement_approval_status_internal(p_version_id); end if;
  return jsonb_build_object('athlete_approved', true, 'coach_approved', true, 'fully_approved', true, 'is_latest', true);
end;
$$;

create function tp_next.remove_guest_agreement_on_assignment_removal()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from tp_next.guest_agreement_grants gg using tp_next.athlete_agreements a
  where a.id = gg.agreement_id and a.group_id = old.group_id
    and a.athlete_person_id = old.athlete_person_id and gg.guest_person_id = old.guest_person_id;
  return old;
end;
$$;
create trigger remove_guest_agreement_on_assignment_removal after delete on tp_next.guest_result_grants
for each row execute function tp_next.remove_guest_agreement_on_assignment_removal();

create or replace function tp_next.my_agreement_guest_options(p_agreement_id uuid)
returns table(guest_person_id uuid, guest_name text, allowed boolean)
language sql stable security definer set search_path = ''
as $$
  select c.guest_id, c.guest_name, exists (
    select 1 from tp_next.guest_agreement_grants gg
    where gg.agreement_id = a.id and gg.guest_person_id = c.guest_id and gg.granted_by_athlete = a.athlete_person_id
  )
  from tp_next.athlete_agreements a
  join tp_next.my_guest_result_choices() c on c.group_id = a.group_id and c.approved
  where a.id = p_agreement_id and a.athlete_person_id = tp_next.current_person_id()
    and a.status <> 'archived';
$$;

revoke all on function tp_next.is_group_coach_for_reading(uuid, uuid),
  tp_next.remove_guest_agreement_on_assignment_removal() from public, anon, authenticated;
revoke all on function tp_next.guest_result_approved(uuid, uuid, uuid), tp_next.guard_guest_agreement_consent(),
  tp_next.my_guest_result_choices(), tp_next.set_my_guest_result_consent(uuid, uuid, boolean),
  tp_next.can_read_agreement_version(uuid), tp_next.agreement_approval_status(uuid) from public, anon, authenticated;
grant execute on function tp_next.my_guest_result_choices(), tp_next.set_my_guest_result_consent(uuid, uuid, boolean),
  tp_next.can_read_agreement_version(uuid), tp_next.agreement_approval_status(uuid) to authenticated;

create or replace function tp_next.my_access_overview()
returns table(
  viewer_person_id uuid, viewer_name text, group_name text, access_kind text,
  can_see_results boolean, can_see_contact boolean, can_see_agreement boolean
)
language sql stable security definer set search_path = ''
as $$
  select distinct p.id, p.full_name::text, g.name::text, 'group_coach'::text,
    true, a.status = 'active', true
  from tp_next.group_memberships a
  join tp_next.groups g on g.id = a.group_id and g.active
  join tp_next.group_role_grants r on r.group_id = g.id and r.role in ('coach','group_admin')
  join tp_next.group_memberships m on m.person_id = r.person_id and m.group_id = g.id and m.status = 'active'
  join tp_next.people p on p.id = m.person_id and p.status = 'active'
  where a.person_id = tp_next.current_person_id() and a.status in ('active','paused')
  union all
  select c.guest_id, c.guest_name, c.group_name, 'guest_coach'::text, true, false, exists (
    select 1 from tp_next.athlete_agreements a
    join tp_next.guest_agreement_grants gg on gg.agreement_id = a.id and gg.guest_person_id = c.guest_id
    where a.athlete_person_id = tp_next.current_person_id() and a.group_id = c.group_id
      and a.status <> 'archived' and gg.granted_by_athlete = a.athlete_person_id
  )
  from tp_next.my_guest_result_choices() c where c.approved;
$$;

create function tp_next.my_statistics_athletes()
returns table(athlete_id uuid, full_name text)
language sql stable security definer set search_path = ''
as $$
  select distinct p.id, p.full_name::text
  from tp_next.people p
  join tp_next.group_memberships athlete on athlete.person_id = p.id and athlete.status in ('active','paused')
  join tp_next.group_memberships viewer on viewer.group_id = athlete.group_id
    and viewer.person_id = tp_next.current_person_id() and viewer.status = 'active'
  join tp_next.group_role_grants role on role.person_id = viewer.person_id and role.group_id = viewer.group_id
    and role.role in ('coach','group_admin','guest_coach')
  where p.status = 'active' and p.id <> viewer.person_id
    and exists (select 1 from tp_next.group_role_grants r
      where r.person_id = p.id and r.group_id = athlete.group_id and r.role = 'athlete')
    and (tp_next.is_group_coach_for_reading(p.id, athlete.group_id)
      or tp_next.guest_result_approved(p.id, viewer.person_id, athlete.group_id))
  order by 2,1;
$$;
revoke all on function tp_next.my_statistics_athletes() from public, anon, authenticated;
grant execute on function tp_next.my_statistics_athletes() to authenticated;
