CREATE OR REPLACE FUNCTION tp_next.coach_overnight_booking_details(p_event_id uuid)
 RETURNS TABLE(night_date date, person_id uuid, athlete_name text, effective_response text, response_source text, room_number text, assigned_room_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group uuid;
begin
  select e.group_id
  into v_group
  from tp_next.events as e
  where e.id = p_event_id;

  if v_group is null
     or not (
       tp_next.is_event_group_coach(v_group)
       or tp_next.has_active_event_helper_permission(
         p_event_id, 'manage_overnight'
       )
     )
  then
    raise exception 'Overnatningsoversigt kraever gruppetraener eller tildelt overnatningshjaelper'
      using errcode = '42501';
  end if;

  return query
  with participants as (
    select ep.person_id
    from tp_next.event_participants as ep
    where ep.event_id = p_event_id
      and (
        ep.status = 'registered'
        or (
          ep.status = 'selected'
          and ep.selection_published
        )
      )
    union
    select ca.person_id
    from tp_next.event_coach_attendance as ca
    where ca.event_id = p_event_id
  )
  select
    n.night_date,
    participants.person_id,
    p.full_name,
    case
      when o.override_response is not null then o.override_response
      when s.accommodation_mode = 'required' then 'yes'::text
      when s.accommodation_mode = 'optional' then r.response
      else null::text
    end,
    case
      when o.override_response is not null then 'coach_override'::text
      when s.accommodation_mode = 'required' then 'required'::text
      when r.response is not null then 'athlete'::text
      else 'unanswered'::text
    end,
    room.room_number,
    assignment.room_id
  from tp_next.event_overnight_nights as n
  join tp_next.event_overnight_settings as s
    on s.event_id = n.event_id
  cross join participants
  join tp_next.people as p
    on p.id = participants.person_id
  left join tp_next.event_overnight_responses as r
    on r.event_id = n.event_id
   and r.night_date = n.night_date
   and r.person_id = participants.person_id
  left join tp_next.event_overnight_overrides as o
    on o.event_id = n.event_id
   and o.night_date = n.night_date
   and o.person_id = participants.person_id
  left join tp_next.event_room_night_assignments as assignment
    on assignment.event_id = n.event_id
   and assignment.night_date = n.night_date
   and assignment.person_id = participants.person_id
  left join tp_next.event_rooms as room
    on room.id = assignment.room_id
   and room.event_id = n.event_id
  where n.event_id = p_event_id
    and n.active = true
    and s.accommodation_mode <> 'none'
    and tp_next.is_overnight_participant(p_event_id, participants.person_id)
  order by n.night_date, p.full_name, participants.person_id;
end;
$function$
;

create or replace function tp_next.coach_overnight_booking_overview(p_event_id uuid)
returns table(night_date date, accommodation_mode text, total_athletes bigint,
  staying_together bigint, staying_independently bigint, unanswered bigint)
language plpgsql stable security definer set search_path=''
as $$
declare v_group uuid;
begin
  select e.group_id into v_group from tp_next.events e where e.id=p_event_id;
  if v_group is null or not (
    tp_next.is_event_group_coach(v_group) or
    tp_next.has_active_event_helper_permission(p_event_id,'manage_overnight')
  ) then
    raise exception 'Overnatningsoversigten kræver adgang til aktiviteten.' using errcode='42501';
  end if;

  return query
  select n.night_date,s.accommodation_mode,count(d.person_id),
    count(d.person_id) filter (where d.effective_response='yes'),
    count(d.person_id) filter (where d.effective_response='no'),
    count(d.person_id) filter (where d.effective_response is null)
  from tp_next.event_overnight_nights n
  join tp_next.event_overnight_settings s on s.event_id=n.event_id
  left join tp_next.coach_overnight_booking_details(p_event_id) d on d.night_date=n.night_date
  where n.event_id=p_event_id and n.active and s.accommodation_mode<>'none'
  group by n.night_date,s.accommodation_mode
  order by n.night_date;
end;
$$;
