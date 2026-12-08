import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY),db=sb.schema('tp_next');
let user=null,events=[],current=null;
const msg=s=>$('message').textContent=s;
async function query(p){const {data,error}=await p;if(error)throw error;return data;}
async function rpc(fn,args){return query(db.rpc(fn,args));}
async function act(button,work){button.disabled=true;msg('');try{await work();}catch(e){msg('Fejl: '+e.message);}finally{button.disabled=false;}}
function item(parent,text){const p=document.createElement('p');p.textContent=text;parent.append(p);}
async function loadEvents(){events=await query(db.from('events').select('id,title,starts_at').order('starts_at'));$('event').replaceChildren();for(const e of events)$('event').add(new Option(`${e.title} · ${new Date(e.starts_at).toLocaleDateString('da-DK')}`,e.id));await refresh();}
async function refresh(){current=events.find(x=>x.id===$('event').value)||null;$('needs').replaceChildren();$('rides').replaceChildren();if(!current){msg('Ingen synlige stævner.');return;}
 const [needs,rides,status]=await Promise.all([rpc('event_transport_needs',{p_event_id:current.id}),rpc('event_rides',{p_event_id:current.id}),rpc('my_event_ride_status',{p_event_id:current.id})]);
 for(const n of needs||[])item($('needs'),`${n.display_name}: ${n.notes||'Ingen bemærkning'}`);if(!needs?.length)item($('needs'),'Ingen registrerede transportbehov.');
 const states=new Map((status||[]).map(s=>[s.offer_id,s]));for(const r of rides||[]){const div=document.createElement('div');div.className='ride';item(div,`${r.driver_name} · ${r.departure_place} · ${new Date(r.departure_at).toLocaleString('da-DK')}`);item(div,`${r.booked}/${r.seats} pladser reserveret`);const mine=states.get(r.offer_id);if(mine?.is_driver)item(div,'Du er chauffør.');if(mine?.is_passenger)item(div,'Du har reserveret en plads.');const reserve=document.createElement('button');reserve.textContent='Reservér';reserve.disabled=!!mine?.is_driver||!!mine?.is_passenger||Number(r.booked)>=Number(r.seats);reserve.addEventListener('click',()=>act(reserve,async()=>{await rpc('reserve_event_ride',{p_offer_id:r.offer_id});await refresh();msg('Reservation gemt.');}));const leave=document.createElement('button');leave.textContent='Afmeld plads';leave.hidden=!mine?.is_passenger;leave.addEventListener('click',()=>act(leave,async()=>{await rpc('leave_event_ride',{p_offer_id:r.offer_id});await refresh();msg('Reservation fjernet.');}));div.append(reserve,leave);$('rides').append(div);}if(!rides?.length)item($('rides'),'Ingen biler endnu.');
 const myNeed=(needs||[]).find(n=>n.person_id===user.personId);$('need').checked=!!myNeed;$('note').value=myNeed?.notes||'';
}
$('saveNeed').addEventListener('click',()=>act($('saveNeed'),async()=>{if(!current)throw Error('Vælg et stævne.');await rpc('set_my_transport_need',{p_event_id:current.id,p_needed:$('need').checked,p_notes:$('note').value.trim()||null});await refresh();msg('Transportbehov gemt.');}));
$('event').addEventListener('change',()=>refresh().catch(e=>msg(e.message)));
$('reload').addEventListener('click',()=>act($('reload'),refresh));
async function display(u){user=u;$('login').hidden=!!u;$('app').hidden=!u;if(!u)return;const p=await query(db.from('people').select('id').eq('auth_user_id',u.id).single());u.personId=p.id;await loadEvents();}
$('loginForm').addEventListener('submit',e=>{e.preventDefault();act(e.submitter,async()=>{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await display(data.user);$('password').value='';});});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();await display(null);});
(async()=>{try{const {data:{user:u}}=await sb.auth.getUser();await display(u);}catch(e){msg('Startfejl: '+e.message);}})();
