-- Keep only the identifiers needed to finish Storage and Auth after the database transaction.
create table tp_next.profile_deletion_cleanup (
  person_id uuid primary key,
  auth_user_id uuid
);
alter table tp_next.profile_deletion_cleanup enable row level security;
revoke all on tp_next.profile_deletion_cleanup from public, anon, authenticated;
grant select, delete on tp_next.profile_deletion_cleanup to service_role;

create or replace function tp_next.list_verified_profile_deletion_requests()
returns table(person_id uuid, full_name text, verified_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name::text, r.verified_at
  from tp_next.profile_deletion_requests r join tp_next.people p on p.id = r.person_id
  where tp_next.can_review_group_retention() is true
  union all
  select c.person_id, 'Afventer oprydning i login og filer'::text, null::timestamptz
  from tp_next.profile_deletion_cleanup c
  where tp_next.can_review_group_retention() is true
  order by 3 nulls last, 1;
$$;

create function tp_next.execute_verified_profile_deletion(p_person_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  login_id uuid;
  activity record;
begin
  if tp_next.can_review_group_retention() is distinct from true or p_person_id = tp_next.current_person_id() then
    raise exception 'Du kan ikke slette denne profil.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(604318493);
  if exists (select 1 from tp_next.profile_deletion_cleanup c where c.person_id = p_person_id) then return; end if;
  perform 1 from tp_next.profile_deletion_requests where person_id = p_person_id for update;
  if not found then raise exception 'Der er ingen verificeret anmodning for profilen.'; end if;
  select auth_user_id into strict login_id from tp_next.people where id = p_person_id for update;

  if login_id is not null and exists (
    select 1 from tp_next.people p where p.auth_user_id = login_id and p.id <> p_person_id
  ) then
    raise exception 'Login bruges af flere profiler og skal gennemgås manuelt.' using errcode = '23503';
  end if;

  -- Avoid deleting profiles that still own shared records or a privileged role.
  if exists (select 1 from tp_next.system_role_grants where person_id = p_person_id) then
    raise exception 'En systemadministratorprofil skal gennemgås manuelt.';
  end if;

  for activity in
    select e.id, coalesce(e.ends_at <= now(), false) as ended from tp_next.events e
    where e.id in (
      select event_id from tp_next.event_participants where person_id = p_person_id
      union select event_id from tp_next.event_coach_attendance where person_id = p_person_id
      union select event_id from tp_next.event_preregistrations where person_id = p_person_id
      union select event_id from tp_next.event_room_night_assignments where person_id = p_person_id
      union select event_id from tp_next.event_room_athletes where person_id = p_person_id
      union select event_id from tp_next.event_overnight_overrides where person_id = p_person_id
      union select event_id from tp_next.event_overnight_responses where person_id = p_person_id
      union select event_id from tp_next.carpool_offers where driver_id = p_person_id
      union select c.event_id from tp_next.carpool_passengers p join tp_next.carpool_offers c on c.id = p.offer_id
        where p.person_id = p_person_id
      union select s.event_id from tp_next.activity_session_signups p join tp_next.activity_sessions s on s.id = p.session_id
        where p.person_id = p_person_id
      union select s.event_id from tp_next.activity_session_waitlist p join tp_next.activity_sessions s on s.id = p.session_id
        where p.person_id = p_person_id
    )
    order by e.id
  loop
    perform tp_next.detach_event_participation(activity.id, p_person_id, activity.ended);
  end loop;

  delete from tp_next.user_notifications where recipient_person_id = p_person_id;
  delete from tp_next.activity_notification_outbox where recipient_person_id = p_person_id;
  delete from tp_next.profile_change_audit where person_id = p_person_id;
  delete from tp_next.access_audit_log where person_id = p_person_id;
  delete from tp_next.coach_interactions where athlete_id = p_person_id;
  delete from tp_next.guest_agreement_grants g where g.guest_person_id = p_person_id or exists (
    select 1 from tp_next.athlete_agreements a where a.id = g.agreement_id and a.athlete_person_id = p_person_id
  );
  delete from tp_next.agreement_approvals p using tp_next.agreement_versions v, tp_next.athlete_agreements a
    where p.version_id = v.id and v.agreement_id = a.id and a.athlete_person_id = p_person_id;
  delete from tp_next.agreement_versions v using tp_next.athlete_agreements a
    where v.agreement_id = a.id and a.athlete_person_id = p_person_id;
  delete from tp_next.athlete_agreements where athlete_person_id = p_person_id;

  delete from tp_next.result_audit a using tp_next.results r where a.result_id = r.id and r.athlete_person_id = p_person_id;
  delete from tp_next.result_revisions v using tp_next.results r
    where r.athlete_person_id = p_person_id and r.id in (v.original_result_id, v.replacement_result_id);
  delete from tp_migration.result_map m using tp_next.results r where m.result_id = r.id and r.athlete_person_id = p_person_id;
  delete from tp_next.results where athlete_person_id = p_person_id;
  delete from tp_migration.person_map where person_id = p_person_id;

  insert into tp_next.profile_deletion_cleanup(person_id, auth_user_id) values (p_person_id, login_id);
  delete from tp_next.people where id = p_person_id;
exception when foreign_key_violation then
  raise exception 'Profilen er knyttet til fælles data og skal gennemgås manuelt. Ingen ændringer er gemt.'
    using errcode = '23503';
end;
$$;

revoke all on function tp_next.execute_verified_profile_deletion(uuid) from public, anon, authenticated;
grant execute on function tp_next.execute_verified_profile_deletion(uuid) to authenticated;
