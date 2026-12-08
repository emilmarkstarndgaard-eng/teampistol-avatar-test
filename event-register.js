import {$,db,q,rpc,init,eventDetail,checkboxGroup,chosen,say} from './shared.js';
init('Tilmelding','events.html');let e;
async function load(){e=await eventDetail();const [disc,days,mine]=await Promise.all([q(db.from('event_disciplines').select('discipline_code').eq('event_id',e.id)),q(db.from('event_days').select('event_day').eq('event_id',e.id)),rpc('my_event_registration',{p_event_id:e.id})]);$('summary').textContent=`${e.title} · ${mine?'Min status: '+mine.status:'Ikke tilmeldt'}`;checkboxGroup($('disciplines'),disc.map(d=>[d.discipline_code,d.discipline_code]),mine?.disciplines||[]);checkboxGroup($('days'),days.map(d=>[d.event_day,d.event_day]),mine?.days||[]);const open=e.visibility==='open'&&(!e.registration_deadline||Date.now()<=new Date(e.registration_deadline));$('register').hidden=!open||!!mine;$('change').hidden=!open||!['registered','waitlisted'].includes(mine?.status);$('cancel').hidden=$('change').hidden;}
async function save(fn){const d=chosen($('disciplines')),days=chosen($('days'));if(!d.length||!days.length)throw Error('Vælg mindst én disciplin og dag.');await rpc(fn,{p_event_id:e.id,p_disciplines:d,p_days:days});await load();say('Tilmelding opdateret.');}
$('register').addEventListener('click',()=>save('register_for_group_event').catch(e=>say(e.message)));$('change').addEventListener('click',()=>save('change_my_event_registration').catch(e=>say(e.message)));
$('cancel').addEventListener('click',async()=>{if(!confirm('Afmeld dig?'))return;try{await rpc('cancel_my_event_registration',{p_event_id:e.id});await load();say('Afmeldt.');}catch(e){say(e.message);}});load().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
