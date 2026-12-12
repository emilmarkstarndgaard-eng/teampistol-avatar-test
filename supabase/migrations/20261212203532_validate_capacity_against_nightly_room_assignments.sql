CREATE OR REPLACE FUNCTION tp_next.update_event_room(p_room_id uuid, p_capacity integer, p_room_number text, p_access_code text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_room tp_next.event_rooms%rowtype;
  v_group_id uuid;
  v_occupied bigint;
begin
  select r.*
  into v_room
  from tp_next.event_rooms as r
  where r.id = p_room_id;

  if not found then
    raise exception 'Værelset findes ikke';
  end if;

  select e.group_id
  into v_group_id
  from tp_next.events as e
  where e.id = v_room.event_id
  for update;

  if v_group_id is null
     or not (
       tp_next.is_event_group_coach(v_group_id)
       or tp_next.has_active_event_helper_permission(
         v_room.event_id, 'manage_accommodation'
       )
     )
  then
    raise exception 'Kun gruppetraenere eller tildelte indkvarteringshjaelpere kan redigere vaerelser'
      using errcode = '42501';
  end if;

  select r.*
  into v_room
  from tp_next.event_rooms as r
  where r.id = p_room_id
  for update;

  if not found then
    raise exception 'Værelset findes ikke længere';
  end if;

  if p_capacity is null
     or p_capacity not between 1 and 20
  then
    raise exception 'Værelseskapacitet skal være mellem 1 og 20';
  end if;

  if length(coalesce(p_room_number, '')) > 40
     or length(coalesce(p_access_code, '')) > 100
  then
    raise exception 'Værelsesnummer eller kode er for lang';
  end if;

  select count(*)
  into v_occupied
  from tp_next.event_room_athletes as a
  where a.room_id = p_room_id;

  if v_occupied > p_capacity or exists (
    select 1
    from tp_next.event_room_night_assignments as a
    where a.room_id = p_room_id
    group by a.night_date
    having count(*) > p_capacity
  ) then
    raise exception 'Kapaciteten er mindre end antallet af tilknyttede atleter';
  end if;

  update tp_next.event_rooms
  set
    capacity = p_capacity,
    room_number = nullif(btrim(p_room_number), ''),
    access_code = nullif(p_access_code, '')
  where id = p_room_id;
end;
$function$;
