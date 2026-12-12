create function tp_next.publish_group_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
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

    update tp_next.events
    set visibility = 'open', registration_status = 'closed'
    where id = p_event_id;
end;
$function$;

revoke all on function tp_next.publish_group_event(uuid) from public, anon, authenticated;
grant execute on function tp_next.publish_group_event(uuid) to authenticated;
