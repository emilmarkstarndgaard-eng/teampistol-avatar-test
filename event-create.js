import {$,db,q,rpc,coachGroups,init,say} from './shared.js';
init('Opret stævne','events.html');
async function start(){const groups=await coachGroups();if(!groups.size)throw Error('Kun trænere kan oprette stævner.');const list=await q(db.from('groups').select('id,name'));for(const g of list.filter(g=>groups.has(g.id)))$('group').add(new Option(g.name,g.id));}
$('form').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const start=new Date($('start').value),end=new Date($('end').value);if(!(end>start))throw Error('Slut skal være efter start.');const id=await rpc('create_group_event',{p_group_id:$('group').value,p_title:$('title').value.trim(),p_type:$('type').value,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_deadline:$('deadline').value?new Date($('deadline').value).toISOString():null,p_capacity:$('capacity').value?Number($('capacity').value):null,p_allow_waitlist:$('waitlist').checked});location.href='event-manage.html?id='+encodeURIComponent(id);}catch(err){say(err.message);b.disabled=false;}});
start().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
