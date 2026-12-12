-- Exclude inactive profiles from current participation and waitlist views.

CREATE OR REPLACE FUNCTION tp_next.coach_event_all_participants(p_event_id uuid)
 RETURNS TABLE(person_id uuid, display_name text, participates_as_shooter boolean, participates_as_coach boolean, shooter_registration_status text, shooter_days date[], coach_days date[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group_id uuid;
begin
  -- Find eventets gruppe.
  select e.group_id
  into v_group_id
  from tp_next.events as e
  where e.id = p_event_id;

  -- Gruppetræner eller hjælper med specifik deltagerlæseadgang.
  if v_group_id is null
     or not (
       tp_next.is_event_group_coach(v_group_id)
       or tp_next.has_active_event_helper_permission(
         p_event_id, 'view_participants'
       )
     )
  then
    raise exception 'Coach or event participant-view access required'
      using errcode = '42501';
  end if;

  return query
  with all_people as (
    -- Aktive skytte- og ventelistetilmeldinger.
    select ep.person_id
    from tp_next.event_participants as ep
    where ep.event_id = p_event_id
      and ep.status in (
        'registered',
        'selected',
        'waitlisted'
      )

    union

    -- Trænerdeltagelser.
    select a.person_id
    from tp_next.event_coach_attendance as a
    where a.event_id = p_event_id
  )
  select
    ap.person_id,
    p.full_name as display_name,
    coalesce(ep.participates_as_shooter, false)
      as participates_as_shooter,
    (a.person_id is not null) as participates_as_coach,
    case
      when ep.participates_as_shooter = true then ep.status
      else null
    end as shooter_registration_status,
    array(
      select d.event_day
      from tp_next.event_participant_days as d
      where d.event_id = p_event_id
        and d.person_id = ap.person_id
      order by d.event_day
    ) as shooter_days,
    array(
      select d.attendance_date
      from tp_next.event_coach_attendance_days as d
      where d.event_id = p_event_id
        and d.person_id = ap.person_id
      order by d.attendance_date
    ) as coach_days
  from all_people as ap
  join tp_next.people as p
    on p.id = ap.person_id
   and p.status = 'active'
  left join tp_next.event_participants as ep
    on ep.event_id = p_event_id
   and ep.person_id = ap.person_id
   and ep.status in (
     'registered',
     'selected',
     'waitlisted'
   )
  left join tp_next.event_coach_attendance as a
    on a.event_id = p_event_id
   and a.person_id = ap.person_id
  order by p.full_name, ap.person_id;
end;
$function$;

CREATE OR REPLACE FUNCTION tp_next.coach_shooting_waitlist(p_event_id uuid)
 RETURNS TABLE(session_id uuid, session_date date, starts_at time without time zone, discipline_name text, distance_m integer, athlete_name text, queue_position bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group_id uuid;
begin
  select e.group_id
  into v_group_id
  from tp_next.events as e
  where e.id = p_event_id;

  if v_group_id is null
     or tp_next.current_person_id() is null
     or not (
       tp_next.is_event_group_coach(v_group_id)
       or tp_next.has_active_event_helper_permission(
         p_event_id, 'manage_activities'
       )
     )
  then
    raise exception 'Activity management access required'
      using errcode = '42501';
  end if;

  return query
  select
    s.id,
    s.session_date,
    s.starts_at,
    d.name,
    s.distance_m,
    p.full_name,
    row_number() over (
      partition by s.id
      order by w.requested_at, w.person_id
    ) as queue_position
  from tp_next.activity_session_waitlist as w
  join tp_next.activity_sessions as s
    on s.id = w.session_id
  join tp_next.people as p
    on p.id = w.person_id
   and p.status = 'active'
  left join tp_next.disciplines as d
    on d.code = s.discipline_code
  where s.event_id = p_event_id
  order by 2, 3, 1, 7;
end;
$function$;
