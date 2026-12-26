-- Only synthetic IDs, no addresses or credentials, no notifications. Always roll back.
begin;
do $$
declare
 org uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
 coach uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid(); athlete uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 item uuid:=gen_random_uuid(); aid uuid; club uuid:=gen_random_uuid();
 content jsonb:='{"long_term_goals":"A","short_term_goals":"B","agreements":"C","review_date":"2030-01-01"}';
begin
 insert into auth.users(id) values(coach),(peer),(athlete),(outsider);
 insert into tp_next.organizations(id,name,organization_type) values(org,org::text,'other');
 insert into tp_next.groups(id,name,organization_id) values(g,g::text,org),(g2,g2::text,org);
 insert into tp_next.people(id,auth_user_id,full_name) select i,i,i::text from unnest(array[coach,peer,athlete,outsider]) i;
 insert into tp_next.group_memberships(person_id,group_id) values(coach,g),(peer,g),(athlete,g),(peer,g2),(athlete,g2);
 insert into tp_next.group_role_grants(person_id,group_id,role) values(coach,g,'coach'),(peer,g,'athlete'),(athlete,g,'athlete'),(peer,g2,'athlete'),(athlete,g2,'athlete');
 insert into tp_next.clubs(id,name) values(club,club::text);
 insert into tp_next.person_clubs(person_id,club_id) values(athlete,club);
 insert into tp_next.person_contacts(person_id,email,phone) values(athlete,'synthetic@example.invalid','00000000');
 insert into tp_next.contact_sharing(person_id,share_email,share_phone,share_clubs) values(athlete,true,false,false);
 insert into tp_next.coach_interactions(id,group_id,author_id,athlete_id,kind,interaction_date,description)
 values(item,g,coach,athlete,'conversation',current_date,'synthetic');
 perform set_config('request.jwt.claim.sub',peer::text,true);
 set local role authenticated;
 if (select count(*) from tp_next.shared_contact_book() where person_id=athlete and email is not null and phone is null and clubs is null)<>1
 or exists(select from tp_next.person_contacts where person_id=athlete)
 or exists(select from tp_next.person_clubs where person_id=athlete)
 or exists(select from tp_next.my_coach_roster() where athlete_id=athlete) then raise exception 'Contact scope'; end if;
 begin perform tp_next.create_athlete_agreement(g,athlete,content);raise exception 'Peer create';exception when insufficient_privilege then null;end;
 begin perform tp_next.delete_coach_interaction(g,athlete,item);raise exception 'Peer delete';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 if exists(select from tp_next.shared_contact_book() where person_id=athlete) then raise exception 'Outsider';end if;
 perform set_config('request.jwt.claim.sub',coach::text,true);
 if not exists(select from tp_next.person_contacts where person_id=athlete and phone is not null) then raise exception 'Coach access';end if;
 begin perform tp_next.create_athlete_agreement(g2,athlete,content);raise exception 'Wrong group';exception when insufficient_privilege then null;end;
 aid:=tp_next.create_athlete_agreement(g,athlete,content);
 if not exists(select from tp_next.agreement_latest where agreement_id=aid and version_number=1) then raise exception 'Version';end if;
 perform tp_next.save_agreement_version(aid,content);
 if not exists(select from tp_next.agreement_latest where agreement_id=aid and version_number=2) then raise exception 'Second version';end if;
 perform tp_next.available_qualification_seasons(athlete,'AIR10');
 reset role;
 insert into tp_next.group_role_grants(person_id,group_id,role) values(peer,g,'coach');
 perform set_config('request.jwt.claim.sub',peer::text,true);
 set local role authenticated;
 begin perform tp_next.delete_coach_interaction(g,athlete,item);raise exception 'Other author';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',coach::text,true);
 perform tp_next.delete_coach_interaction(g,athlete,item);
 reset role;
 if exists(select from tp_next.coach_interactions where id=item) or not exists(select from tp_next.access_audit_log where target_id=item and actor_person_id=coach) then raise exception 'Audit';end if;
end $$;
select 'ok' as checks;
rollback;
