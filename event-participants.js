import {$,rpc,init,eventId,elem,say,coachGroups,eventDetail} from './shared.js';
init('Deltagere','events.html');
async function load(){const rows=await rpc('event_participant_list',{p_event_id:eventId()});$('list').replaceChildren();for(const r of rows){$('list').append(elem('p',`${r.display_name} · ${r.registration_status} · ${(r.selected_disciplines||[]).join(', ')} · ${(r.selected_days||[]).join(', ')}`));}if(!rows.length)$('list').append(elem('p','Ingen synlige deltagere.'));const e=await eventDetail();if((await coachGroups()).has(e.group_id)){$('list').append(elem('h3','Trænerfunktion'));const b=elem('button','Eksportér CSV');b.addEventListener('click',async()=>{try{const data=await rpc('coach_event_export',{p_event_id:e.id});const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';const lines=[['Navn','Status','Discipliner','Dage'],...data.map(r=>[r.full_name,r.registration_status,(r.disciplines||[]).join('; '),(r.days||[]).join('; ')])];const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(a=>a.map(esc).join(',')).join('\r\n')],{type:'text/csv'}));const a=elem('a');a.href=url;a.download='deltagere.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){say(e.message);}});$('list').append(b);}}
load().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
