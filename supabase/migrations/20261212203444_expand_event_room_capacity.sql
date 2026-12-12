alter table tp_next.event_rooms drop constraint event_rooms_capacity_check,
  add constraint event_rooms_capacity_check check (capacity between 1 and 20);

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
    raise exception 'Værelseskapacitet skal være mellem 1 og 5';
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

  if v_occupied > p_capacity then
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

CREATE OR REPLACE FUNCTION tp_next.create_event_room(p_event_id uuid, p_capacity integer, p_room_number text DEFAULT NULL::text, p_access_code text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group uuid;
  v_id uuid;
begin
  select e.group_id
  into v_group
  from tp_next.events as e
  where e.id = p_event_id
  for update;

  if v_group is null
     or not (
       tp_next.is_event_group_coach(v_group)
       or tp_next.has_active_event_helper_permission(
         p_event_id, 'manage_accommodation'
       )
     )
  then
    raise exception 'Kun gruppetraenere eller tildelte indkvarteringshjaelpere kan oprette vaerelser'
      using errcode = '42501';
  end if;

  if p_capacity is null
     or p_capacity not between 1 and 20
     or length(coalesce(p_room_number, '')) > 40
     or length(coalesce(p_access_code, '')) > 100
  then
    raise exception 'Ugyldige vaerelsesoplysninger';
  end if;

  insert into tp_next.event_rooms (
    event_id,
    capacity,
    room_number,
    access_code
  )
  values (
    p_event_id,
    p_capacity,
    nullif(btrim(p_room_number), ''),
    nullif(p_access_code, '')
  )
  returning id into v_id;

  return v_id;
end;
$function$;

create function tp_next.create_event_accommodation_room(
    p_event_id uuid, p_accommodation_id uuid, p_capacity integer,
    p_room_number text, p_access_code text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
    room_id uuid;
begin
    if p_accommodation_id is null then
        raise exception 'Vælg et overnatningssted.';
    end if;
    room_id := tp_next.create_event_room(p_event_id, p_capacity, p_room_number, p_access_code);
    perform tp_next.assign_room_to_accommodation(room_id, p_accommodation_id);
    return room_id;
end;
$function$;

revoke all on function tp_next.create_event_accommodation_room(uuid, uuid, integer, text, text) from public, anon, authenticated;
grant execute on function tp_next.create_event_accommodation_room(uuid, uuid, integer, text, text) to authenticated;
