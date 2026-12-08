import {$,db,q,rpc,init,eventDetail,coachGroups,elem,button,say} from './shared.js';
init('Praktisk information','events.html');let e,coach=false;
async function load(){e=await eventDetail();coach=(await coachGroups()).has(e.group_id);$('editor').hidden=!coach;await list();}
async function list(){const rows=await q(db.from('event_information').select('id,title,details,category,visible_to').eq('event_id',e.id));$('items').replaceChildren();for(const r of rows){const box=elem('article',null,'item');box.append(elem('h3',r.title),elem('p',r.details||''),elem('small',r.category+' · '+r.visible_to));if(coach)box.append(button('Slet',async()=>{if(!confirm('Slet informationen?'))return;await rpc('delete_event_information',{p_information_id:r.id});await list();}));$('items').append(box);}if(!rows.length)$('items').append(elem('p','Ingen information.'));}
$('form').addEventListener('submit',async ev=>{ev.preventDefault();try{await rpc('save_event_information',{p_event_id:e.id,p_category:$('category').value,p_title:$('title').value.trim(),p_details:$('details').value.trim()||null,p_visible_to:$('visibility').value});$('form').reset();await list();say('Gemt.');}catch(err){say(err.message);}});load().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
