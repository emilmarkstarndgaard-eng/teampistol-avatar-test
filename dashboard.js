import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const modules=[
 ['Min profil','index.html','Personoplysninger, discipliner og deling','all'],
 ['Atletaftaler','agreements.html','Mål, evaluering og godkendelse','all'],
 ['Stævner','events.html','Aktiviteter og tilmeldinger','all'],
 ['Transport','transport.html','Samkørsel og transportbehov','all'],
 ['Praktisk information','practical.html','Mødetider, rejse og overnatning','all'],
 ['Stævnedokumenter','documents.html','Private PDF-dokumenter','all'],
 ['Notifikationer','notifications.html','Personlige beskeder','all'],
 ['Træneroversigt','coach.html','Atleter i dine trænergrupper','coach']
];
let sb=null,user=null;
const msg=s=>$('message').textContent=s;
async function query(p){const {data,error}=await p;if(error)throw error;return data;}
async function loadSummary(){const db=sb.schema('tp_next');const [notes]=await Promise.allSettled([query(db.rpc('my_notifications'))]);
 // For a head query, Supabase count is returned as a separate field; fetch it explicitly.
 try{const {count,error}=await db.from('events').select('id',{count:'exact',head:true});if(error)throw error;$('eventCount').textContent=`Synlige stævner: ${count??0}`;}catch(e){$('eventCount').textContent='Stævneoverblik er ikke tilgængeligt.';}
 $('notificationCount').textContent=notes.status==='fulfilled'?`Ulæste beskeder: ${(notes.value||[]).filter(n=>!n.read_at).length}`:'Notifikationer er ikke tilgængelige.';
}
async function display(u){user=u;$('login').hidden=!!u;$('app').hidden=!u;$('logout').hidden=!u;msg('');if(!u)return;
 const db=sb.schema('tp_next');const p=await query(db.from('people').select('id,full_name').eq('auth_user_id',u.id).single());$('name').textContent=p.full_name||u.email;
 const [roles,members]=await Promise.all([query(db.from('group_role_grants').select('group_id,role').eq('person_id',p.id)),query(db.from('group_memberships').select('group_id,status').eq('person_id',p.id))]);const active=new Set(members.filter(m=>m.status==='active').map(m=>m.group_id));const coach=roles.some(r=>active.has(r.group_id)&&['coach','group_admin'].includes(r.role));$('role').textContent=coach?'Aktiv trænerrolle registreret.':'Personlig adgang.';
 $('modules').replaceChildren();for(const [title,url,description,visibility] of modules){if(visibility==='coach'&&!coach)continue;const a=document.createElement('a');a.href=url;a.className='module';const h=document.createElement('h2');h.textContent=title;const text=document.createElement('p');text.textContent=description;a.append(h,text);$('modules').append(a);}await loadSummary();}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display(data.user);}catch(err){msg('Loginfejl: '+err.message);}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();await display(null);});
$('refresh').addEventListener('click',()=>loadSummary().catch(e=>msg(e.message)));
async function start(){if(SUPABASE_URL.includes('DIT_TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){msg('Indsæt testprojektets URL og publishable key i config.js.');return;}sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);const {data:{user:u}}=await sb.auth.getUser();await display(u);}
start().catch(e=>msg('Startfejl: '+e.message));
