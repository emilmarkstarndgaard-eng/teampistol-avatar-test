begin;
-- Only synthetic IDs, no addresses or credentials, no external dispatch. Always roll back.
do $$
declare
 ev uuid:=gen_random_uuid(); job jsonb; firstjob jsonb; org uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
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

 perform set_config('request.jwt.claim.sub',coach::text,true);
 insert into tp_next.events(id,group_id,title,event_type,visibility,starts_at,ends_at,created_by,registration_status)
 values(ev,g,'Syntetisk kontrol','camp','draft',now()+interval '10 days',now()+interval '11 days',coach,'closed');
 insert into tp_next.event_participants(event_id,person_id,status,selection_published,participates_as_shooter) values(ev,athlete,'selected',false,true);
 update tp_next.events set location='Sal A' where id=ev;
 if exists(select from performio_mail.jobs where event=ev) then raise exception 'draft leak';end if;
 perform tp_next.publish_event_selection(ev);
 if (select count(*) from performio_mail.jobs where event=ev and kind='selected' and state='blocked')<>1 then raise exception 'selection';end if;
 update tp_next.events set visibility='open',registration_status='open' where id=ev;
 update tp_next.events set starts_at=starts_at+interval '1 hour',location='Sal B' where id=ev;
 if (select count(*) from performio_mail.jobs where event=ev and kind='dates')<>1 then raise exception 'outbox dedup';end if;
 insert into tp_next.event_program_items(event_id,program_date,starts_at,ends_at,title,visibility,created_by)
 select ev,current_date+10,'10:00','11:00','Punkt '||x,'group',coach from generate_series(1,3)x;
 if (select count(*) from performio_mail.jobs where event=ev and kind='program' and state='internal')<>1 then raise exception 'batch';end if;
 if tp_next.communication_important(ev,'program')<>1 or tp_next.communication_important(ev,'program')<>0 then raise exception 'importance';end if;
 insert into tp_next.event_preregistrations(event_id,person_id,invited_by,reply_by) values(ev,peer,coach,now()+interval '6 hours');
 insert into tp_next.user_notifications(recipient_person_id,kind,title,body,related_event_id) values(peer,'event_preregistered','Inviteret','Svar',ev);
 update performio_mail.jobs set created=now()-interval '2 hours' where event=ev and person=peer;
 perform performio_mail.remind();perform performio_mail.remind();
 if (select count(*) from performio_mail.jobs where event=ev and kind='reminder')<>1 then raise exception 'reminder';end if;
 perform set_config('request.jwt.claim.sub',peer::text,true);
 perform tp_next.reply_to_event_preregistration(ev,true);
 if exists(select from performio_mail.jobs where event=ev and kind='reminder' and performio_mail.access(person,event,null,kind,deadline)) then raise exception 'answered';end if;
 if not exists(select from performio_mail.jobs where event=ev and kind='registered' and person=peer) then raise exception 'confirmed';end if;
 set local role authenticated;
 if (tp_next.communication_settings()->>'program')::boolean or not (tp_next.communication_settings()->>'invites')::boolean then raise exception 'default';end if;
 perform tp_next.communication_settings('overnight',false);
 begin perform tp_next.communication_log();raise exception 'log';exception when insufficient_privilege then null;end;
 begin perform tp_next.communication_cancel(ev);raise exception 'cancel';exception when insufficient_privilege then null;end;
 begin perform tp_next.communication_claim();raise exception 'worker';exception when insufficient_privilege then null;end;
 begin perform 1 from performio_mail.jobs;raise exception 'table';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claim.sub',coach::text,true);
 insert into tp_next.event_overnight_settings(event_id,accommodation_mode) values(ev,'optional');
 if tp_next.communication_important(ev,'overnight')<>1 then raise exception 'optout';end if;
 update tp_next.event_participants set status='cancelled' where event_id=ev and person_id=peer;
 if not exists(select from performio_mail.jobs where event=ev and person=peer and kind='withdrawn') then raise exception 'withdrawal';end if;
 aid:=tp_next.create_athlete_agreement(g,athlete,content);
 perform tp_next.save_agreement_version(aid,content);
 perform tp_next.approve_agreement_version((select id from tp_next.agreement_versions where agreement_id=aid and version_number=2));
 if (select count(*) from performio_mail.jobs where agreement=aid and person=athlete)<>3 or exists(select from performio_mail.jobs where agreement=aid and person<>athlete) then raise exception 'agreement';end if;
 if exists(select from performio_mail.jobs where event=ev and person=outsider) then raise exception 'outsider';end if;
 -- Temporary synthetic destination, never committed or sent.
 update auth.users set email=athlete::text||'@example.invalid',email_confirmed_at=now() where id=athlete;
 insert into performio_mail.test_recipients values(athlete,athlete::text||'@example.invalid');
 update performio_mail.jobs set due=now(),state='pending' where agreement=aid and kind='agreement_approved';
 firstjob:=tp_next.communication_claim();
 if firstjob is null or tp_next.communication_claim() is not null then raise exception 'lease';end if;
 perform tp_next.communication_finish((firstjob->>'id')::uuid,(firstjob->>'lease')::uuid,null,429);
 update performio_mail.jobs set due=now() where agreement=aid;
 job:=tp_next.communication_claim();
 if job is null or job->>'id'<>firstjob->>'id' or job->>'lease'=firstjob->>'lease' then raise exception 'retry';end if;
 perform tp_next.communication_finish((job->>'id')::uuid,(job->>'lease')::uuid,ev::text,200);
 if not exists(select from performio_mail.jobs where provider=ev::text and state='accepted') then raise exception 'accept';end if;
 perform tp_next.communication_receipt(ev::text,'delivered');
 perform tp_next.communication_receipt(ev::text,'bounced');
 perform tp_next.communication_receipt(ev::text,'delivered');
 if not exists(select from performio_mail.jobs where provider=ev::text and state='bounced') then raise exception 'receipt';end if;
insert into tp_next.carpool_offers(event_id,driver_id,departure_place,departure_at,seats) values(ev,coach,'Syntetisk',now()+interval '10 days',3);
 insert into tp_next.carpool_passengers(offer_id,person_id,added_by) select id,athlete,coach from tp_next.carpool_offers where event_id=ev;
 if not exists(select from performio_mail.jobs where event=ev and kind='ride' and state='internal' and person=athlete) then raise exception 'car';end if;
 insert into tp_next.system_role_grants(person_id,role) values(coach,'system_admin');
 set local role authenticated;
 if (tp_next.communication_log()->'counts') is null then raise exception 'admin';end if;
 reset role;
 perform tp_next.communication_cancel(ev);
 if (select count(*) from performio_mail.jobs where event=ev and kind='cancelled')<>1 then raise exception 'cancellation';end if;
end $$;
select 'ok' as result;
rollback;
