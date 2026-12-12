create function tp_next.coach_event_selections(p_event_id uuid)
returns table(person_id uuid, full_name text, published boolean)
language plpgsql
stable security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from tp_next.events e
    where e.id = p_event_id and tp_next.is_event_group_coach(e.group_id)
  ) then
    raise exception 'Kun gruppetrænere kan se udtagelserne.' using errcode = '42501';
  end if;

  return query
  select ep.person_id, p.full_name::text, ep.selection_published
  from tp_next.event_participants ep
  join tp_next.people p on p.id = ep.person_id
  where ep.event_id = p_event_id and ep.status = 'selected'
  order by p.full_name, ep.person_id;
end;
$function$;

create function tp_next.coach_remove_pending_selection(p_event_id uuid, p_athlete_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  activity tp_next.events%rowtype;
begin
  select * into activity from tp_next.events where id = p_event_id for update;
  if not found or not tp_next.is_event_group_coach(activity.group_id) then
    raise exception 'Kun gruppetrænere kan ændre udtagelserne.' using errcode = '42501';
  end if;
  if activity.visibility not in ('draft','selected') then
    raise exception 'Udtagelsen er lukket for ændringer.';
  end if;

  update tp_next.event_participants
  set status = 'cancelled'
  where event_id = p_event_id and person_id = p_athlete_id
    and status = 'selected' and selection_published = false;
  if not found then
    raise exception 'Der er ingen kladdeudtagelse at fjerne for denne skytte.';
  end if;
end;
$function$;

revoke all on function tp_next.coach_event_selections(uuid) from public, anon, authenticated;
revoke all on function tp_next.coach_remove_pending_selection(uuid,uuid) from public, anon, authenticated;
grant execute on function tp_next.coach_event_selections(uuid) to authenticated;
grant execute on function tp_next.coach_remove_pending_selection(uuid,uuid) to authenticated;

CREATE OR REPLACE FUNCTION tp_next.coach_select_athlete(p_event_id uuid, p_athlete_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    e tp_next.events%ROWTYPE;
BEGIN
    SELECT * INTO e
    FROM tp_next.events
    WHERE id = p_event_id
    FOR UPDATE;

    IF NOT FOUND
       OR NOT tp_next.is_event_group_coach(e.group_id)
    THEN
        RAISE EXCEPTION 'Coach access required'
        USING ERRCODE = '42501';
    END IF;

    IF e.visibility NOT IN ('draft', 'selected') THEN
        RAISE EXCEPTION 'Selection is closed';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM tp_next.people p
        JOIN tp_next.group_memberships gm
            ON gm.person_id = p.id
            AND gm.group_id = e.group_id
            AND gm.status = 'active'
        JOIN tp_next.group_role_grants gr
            ON gr.person_id = p.id
            AND gr.group_id = e.group_id
            AND gr.role = 'athlete'
        WHERE p.id = p_athlete_id
          AND p.status = 'active'
    ) THEN
        RAISE EXCEPTION 'Athlete not active in event group'
        USING ERRCODE = '42501';
    END IF;

    INSERT INTO tp_next.event_participants (
        event_id,
        person_id,
        status,
        selection_published
    )
    VALUES (
        e.id,
        p_athlete_id,
        'selected',
        false
    )
    ON CONFLICT (event_id, person_id)
    DO UPDATE SET
        status = 'selected',
        selection_published = false
    WHERE event_participants.status <> 'selected';
END;
$function$;

CREATE OR REPLACE FUNCTION tp_next.publish_group_event(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    activity tp_next.events%rowtype;
begin
    select * into activity
    from tp_next.events
    where id = p_event_id
    for update;

    if not found or tp_next.current_person_id() is null
       or not tp_next.is_event_group_coach(activity.group_id) then
        raise exception 'Kun gruppetrænere kan offentliggøre aktiviteten.' using errcode = '42501';
    end if;

    if activity.visibility = 'open' then
        return;
    end if;
    if activity.visibility <> 'draft' then
        raise exception 'Kun kladder kan offentliggøres.';
    end if;

    if exists (
        select 1 from tp_next.event_participants ep
        where ep.event_id = p_event_id and ep.status = 'selected' and not ep.selection_published
    ) then
        raise exception 'Brug Offentliggør udtagelser for at offentliggøre aktiviteten for de udtagne skytter.';
    end if;

    update tp_next.events
    set visibility = 'open', registration_status = 'closed'
    where id = p_event_id;
end;
$function$;
