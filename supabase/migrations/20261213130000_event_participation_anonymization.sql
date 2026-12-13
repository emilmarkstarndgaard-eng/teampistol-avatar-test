create table tp_next.event_anonymous_participation (
  event_id uuid primary key references tp_next.events(id) on delete cascade,
  participant_count integer not null check (participant_count > 0)
);

alter table tp_next.event_anonymous_participation enable row level security;
revoke all on tp_next.event_anonymous_participation from public, anon, authenticated;

create function tp_next.event_anonymous_participant_count(p_event_id uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is not null and tp_next.can_read_event(p_event_id)
    then coalesce((select participant_count from tp_next.event_anonymous_participation
      where event_id = p_event_id), 0)
    else 0 end;
$$;

create function tp_next.detach_event_participation(p_event_id uuid, p_person_id uuid, p_count_as_history boolean)
returns void language plpgsql set search_path = ''
as $$
begin
    -- Count one person even if they attended as both shooter and coach.
    if p_count_as_history and (exists (
      select 1 from tp_next.event_participants p
      where p.event_id = p_event_id and p.person_id = p_person_id and p.status in ('registered', 'selected')
    ) or exists (
      select 1 from tp_next.event_coach_attendance a
      where a.event_id = p_event_id and a.person_id = p_person_id
    )) then
      insert into tp_next.event_anonymous_participation as a (event_id, participant_count)
      values (p_event_id, 1)
      on conflict (event_id) do update set participant_count = a.participant_count + 1;
    end if;

    delete from tp_next.user_notifications n where n.related_event_id = p_event_id
      and (n.recipient_person_id = p_person_id or n.related_offer_id in (
        select id from tp_next.carpool_offers where event_id = p_event_id and driver_id = p_person_id
      ));
    delete from tp_next.carpool_passengers p using tp_next.carpool_offers c
      where p.offer_id = c.id and c.event_id = p_event_id and p.person_id = p_person_id;
    delete from tp_next.carpool_offers where event_id = p_event_id and driver_id = p_person_id;
    delete from tp_next.cancelled_ride_audit where event_id = p_event_id
      and (driver_id = p_person_id or p_person_id = any(passenger_ids));
    delete from tp_next.transport_needs where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_room_night_assignments where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_room_athletes where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_overnight_overrides where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_overnight_responses where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_overnight_change_log where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_overnight_impact_log where event_id = p_event_id
      and strpos(affected_assignments::text, p_person_id::text) > 0;
    delete from tp_next.activity_session_signups x using tp_next.activity_sessions s
      where x.session_id = s.id and s.event_id = p_event_id and x.person_id = p_person_id;
    delete from tp_next.activity_session_waitlist x using tp_next.activity_sessions s
      where x.session_id = s.id and s.event_id = p_event_id and x.person_id = p_person_id;
    delete from tp_next.activity_notification_outbox
      where event_id = p_event_id and recipient_person_id = p_person_id;
    delete from tp_next.activity_session_change_log where event_id = p_event_id
      and strpos(affected_person_ids::text, p_person_id::text) > 0;
    delete from tp_next.event_preregistrations where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_coach_attendance where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.event_participants where event_id = p_event_id and person_id = p_person_id;
    delete from tp_next.access_audit_log where event_id = p_event_id and person_id = p_person_id
      and target_type in ('event_participant', 'event_participation', 'event_coach_attendance');
end;
$$;

revoke all on function tp_next.detach_event_participation(uuid, uuid, boolean) from public, anon, authenticated;

create function tp_next.anonymize_expired_event_participation()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  target record;
  removed integer := 0;
  cutoff timestamp := (now() at time zone 'Europe/Copenhagen') - interval '2 years';
begin
  perform pg_catalog.pg_advisory_xact_lock(604318493);

  for target in
    select m.person_id, e.id as event_id from tp_next.group_memberships m
    join tp_next.events e on e.group_id = m.group_id
    where m.status = 'left' and e.ends_at at time zone 'Europe/Copenhagen' <= cutoff
      and (exists (select 1 from tp_next.event_participants p where p.event_id = e.id and p.person_id = m.person_id)
        or exists (select 1 from tp_next.event_coach_attendance a where a.event_id = e.id and a.person_id = m.person_id)
        or exists (select 1 from tp_next.event_preregistrations p where p.event_id = e.id and p.person_id = m.person_id))
    order by m.group_id, m.person_id, e.id
    for update of m
  loop
    perform tp_next.detach_event_participation(target.event_id, target.person_id, true);
    removed := removed + 1;
  end loop;
  return removed;
end;
$$;

revoke all on function tp_next.event_anonymous_participant_count(uuid),
  tp_next.anonymize_expired_event_participation() from public, anon, authenticated;
grant execute on function tp_next.event_anonymous_participant_count(uuid) to authenticated;
grant execute on function tp_next.anonymize_expired_event_participation() to service_role;
