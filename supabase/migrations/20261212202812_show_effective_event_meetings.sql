CREATE OR REPLACE FUNCTION tp_next.my_upcoming_activities()
 RETURNS TABLE(event_id uuid, title text, starts_at timestamp with time zone, ends_at timestamp with time zone, meeting_details text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT
        e.id,
        e.title,
        e.starts_at,
        e.ends_at,
        concat_ws(E'\n',
            coalesce(
                (
                    select string_agg(
                        concat_ws(' · ',
                            'Møde: ' || (i.details->>'date') || ' kl. ' || (i.details->>'time'),
                            coalesce(nullif(btrim(i.details->>'place'), ''), nullif(e.location, ''), 'Sted ikke angivet'),
                            nullif(btrim(i.details->>'address'), '')
                        ),
                        E'\n' order by i.details->>'date', i.details->>'time', i.id
                    )
                    from tp_next.list_structured_practical_info(e.id) i
                    where i.category = 'meeting'
                ),
                concat_ws(' · ',
                    'Møde: ' || to_char(e.starts_at at time zone 'Europe/Copenhagen', 'YYYY-MM-DD "kl." HH24:MI'),
                    coalesce(nullif(e.location, ''), 'Sted ikke angivet')
                )
            ),
            (
            SELECT string_agg(
                concat_ws(': ', i.title, i.details),
                E'\n'
                ORDER BY i.created_at
            )
            FROM tp_next.event_information i
            WHERE i.event_id = e.id
              AND i.category = 'meeting'
              AND (
                  i.visible_to IN ('group', 'participants')
                  OR tp_next.is_event_group_coach(e.group_id)
              )
            )
        )
    FROM tp_next.event_participants ep
    JOIN tp_next.events e
        ON e.id = ep.event_id
    WHERE ep.person_id = tp_next.current_person_id()
      AND ep.status IN ('registered', 'selected')
      AND (
          ep.status = 'registered'
          OR ep.selection_published
      )
      AND e.ends_at >= now()
      AND tp_next.can_read_event(e.id)
    ORDER BY e.starts_at, e.id
    LIMIT 30;
$function$;

create or replace function tp_next.update_structured_meeting(
    p_event_id uuid,
    p_id uuid,
    p_date date,
    p_time text,
    p_place text,
    p_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if not exists (
        select 1 from tp_next.events e
        where e.id = p_event_id and tp_next.is_event_group_coach(e.group_id)
    ) then
        raise exception 'Coach access required' using errcode = '42501';
    end if;

    if p_date is null or p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(length(p_place), 0) > 500 or coalesce(length(p_description), 0) > 5000 then
        raise exception 'Angiv en dato og et klokkeslæt i formatet HH:mm.';
    end if;

    update tp_next.structured_practical_info
    set details = details || jsonb_build_object(
        'date', p_date, 'time', p_time, 'place', nullif(btrim(p_place), '')
    ),
    description = nullif(btrim(p_description), '')
    where id = p_id and event_id = p_event_id and category = 'meeting';

    if not found then
        raise exception 'Mødetiden blev ikke fundet.';
    end if;
end;
$function$;

revoke all on function tp_next.update_structured_meeting(uuid, uuid, date, text, text, text) from public, anon, authenticated;
grant execute on function tp_next.update_structured_meeting(uuid, uuid, date, text, text, text) to authenticated;
