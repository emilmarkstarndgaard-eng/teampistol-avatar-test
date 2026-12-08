import {$,db,q,rpc,init,eventDetail,coachGroups,checkboxGroup,chosen,say} from './shared.js';
init('Administrér stævne','events.html');
let e;async function start(){e=await eventDetail();if(!(await coachGroups()).has(e.group_id))throw Error('Kun gruppetrænere.');const [ds,days,selected]=await Promise.all([q(db.from('disciplines').select('code,name').eq('active',true)),q(db.from('event_days').select('event_day').eq('event_id',e.id)),q(db.from('event_disciplines').select('discipline_code').eq('event_id',e.id))]);checkboxGroup($('disciplines'),ds.map(d=>[d.code,d.name]),selected.map(d=>d.discipline_code));$('days').value=days.map(d=>d.event_day).join('\n');}
async function configure(open){const days=[...new Set($('days').value.split(/\r?\n|,/).map(s=>s.trim()).filter(Boolean))];if(!days.length||days.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d)))throw Error('Angiv gyldige datoer.');await rpc('configure_group_event',{p_event_id:e.id,p_disciplines:chosen($('disciplines')),p_days:days,p_make_open:open});say(open?'Åbnet for tilmelding.':'Muligheder gemt.');}
for(const [id,open] of [['save',false],['open',true]])$(id).addEventListener('click',()=>configure(open).catch(e=>say(e.message)));
$('select').addEventListener('click',async()=>{try{await rpc('coach_select_athlete',{p_event_id:e.id,p_athlete_id:$('athlete').value.trim()});say('Udtaget, endnu ikke offentliggjort.');}catch(e){say(e.message);}});
$('publish').addEventListener('click',async()=>{if(!confirm('Offentliggør udtagelsen?'))return;try{await rpc('publish_event_selection',{p_event_id:e.id});say('Udtagelsen offentliggjort.');}catch(e){say(e.message);}});
start().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
