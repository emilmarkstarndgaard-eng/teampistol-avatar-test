-- Use the same scope as editing and never copy interaction text into the audit log.
create function tp_next.delete_coach_interaction(p_group uuid,p_athlete uuid,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := tp_next.current_person_id();
begin
  if actor is null or tp_next.coach_interaction_access(p_group,p_athlete) is not true then
    raise exception 'Ingen adgang til interaktionen.' using errcode='42501';
  end if;
  delete from tp_next.coach_interactions
  where id=p_id and group_id=p_group and athlete_id=p_athlete and author_id=actor;
  if not found then
    raise exception 'Du kan kun slette dine egne interaktioner.' using errcode='42501';
  end if;
  insert into tp_next.access_audit_log(actor_person_id,person_id,group_id,target_type,target_id,action)
  values(actor,p_athlete,p_group,'coach_interaction',p_id,'delete_coach_interaction');
end;
$$;

create function tp_next.create_athlete_agreement(p_group uuid,p_athlete uuid,p_content jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare agreement uuid;
begin
  if tp_next.is_active_group_coach(p_athlete,p_group) is not true
     or not exists(select 1 from tp_next.my_coach_roster() where group_id=p_group and athlete_id=p_athlete) then
    raise exception 'Du kan kun oprette aftaler med skytter på dit hold.' using errcode='42501';
  end if;
  if exists(select from unnest(array['long_term_goals','short_term_goals','agreements','review_date']) k
      where jsonb_typeof(p_content->k) is distinct from 'string' or btrim(p_content->>k)='') then
    raise exception 'Udfyld mål, aftaler og evalueringsdato.';
  end if;
  perform (p_content->>'review_date')::date;
  insert into tp_next.athlete_agreements(athlete_person_id,group_id)
  values(p_athlete,p_group) on conflict (athlete_person_id,group_id) do nothing returning id into agreement;
  if agreement is null then raise exception 'Der findes allerede en aftale for denne skytte i gruppen.'; end if;
  perform tp_next.save_agreement_version(agreement,p_content);
  insert into tp_next.access_audit_log(actor_person_id,person_id,group_id,target_type,target_id,action)
  values(tp_next.current_person_id(),p_athlete,p_group,'athlete_agreement',agreement,'create_athlete_agreement');
  return agreement;
end;
$$;

-- Candidate years never leave the server without an accessible matching target.
create function tp_next.available_qualification_seasons(p_person_id uuid,p_code text)
returns table(season integer) language sql stable security definer set search_path = '' as $$
  select y.season from (select distinct t.season from tp_next.qualification_targets t
    where t.discipline_code=p_code) y
  where exists (select from tp_next.statistics_qualification_targets(p_person_id,p_code,y.season))
  order by y.season desc;
$$;

revoke all on function tp_next.delete_coach_interaction(uuid,uuid,uuid),tp_next.create_athlete_agreement(uuid,uuid,jsonb),tp_next.available_qualification_seasons(uuid,text) from public,anon;
grant execute on function tp_next.delete_coach_interaction(uuid,uuid,uuid),tp_next.create_athlete_agreement(uuid,uuid,jsonb),tp_next.available_qualification_seasons(uuid,text) to authenticated;
