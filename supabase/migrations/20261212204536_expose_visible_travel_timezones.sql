create function tp_next.list_event_travel_legs_with_timezones(p_event_id uuid)
returns table(
  id uuid, transport_mode text, departure_date date, departure_time time,
  arrival_date date, arrival_time time, origin text, destination text,
  reference text, notes text, visibility text,
  departure_timezone text, arrival_timezone text
)
language sql
stable security definer
set search_path = ''
as $function$
  select leg.*, stored.departure_timezone, stored.arrival_timezone
  from tp_next.list_event_travel_legs(p_event_id) as leg
  join tp_next.event_travel_legs as stored on stored.id = leg.id
  order by leg.departure_date, leg.departure_time, leg.id;
$function$;

revoke all on function tp_next.list_event_travel_legs_with_timezones(uuid) from public, anon, authenticated;
grant execute on function tp_next.list_event_travel_legs_with_timezones(uuid) to authenticated;
