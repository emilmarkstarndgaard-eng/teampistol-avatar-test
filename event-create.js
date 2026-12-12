import {readDateTime} from './activity-dates.js';
import {$,db,q,rpc,coachGroups,init,say} from './shared.js';
init('Opret stævne','events.html');
async function start(){const groups=await coachGroups();if(!groups.size)throw Error('Kun trænere kan oprette stævner.');const list=await q(db.from('groups').select('id,name'));for(const g of list.filter(g=>groups.has(g.id)))$('group').add(new Option(g.name,g.id));}
$('form').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const start=readDateTime($('start'),$('startTime')),end=readDateTime($('end'),$('endTime'));if(!start||!end||end<=start)throw Error('Slut skal være efter start.');const id=await rpc('create_group_event',{p_group_id:$('group').value,p_title:$('title').value.trim(),p_type:$('type').value,p_starts_at:start,p_ends_at:end,p_deadline:readDateTime($('deadline'),$('deadlineTime')),p_capacity:$('capacity').value?Number($('capacity').value):null,p_allow_waitlist:$('waitlist').checked});location.href='event-manage.html?id='+encodeURIComponent(id);}catch(err){say(err.message);b.disabled=false;}});
start().catch(e=>say(e.message));
