import {formatDateTime} from './display-dates.js';
import {sb} from './shared.js';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
let user=null,notifications=[];
let eventLinks = new Map();
const status=s=>$('status').textContent=s;
async function rpc(fn,args={}){const {data,error}=await sb.schema('tp_next').rpc(fn,args);if(error)throw error;return data;}
function render(){const unread=notifications.filter(n=>!n.read_at).length;$('unread').textContent=unread?`(${unread} ulæste)`:'(ingen ulæste)';const root=$('items');root.replaceChildren();const list=notifications.filter(n=>!$('onlyUnread').checked||!n.read_at);if(!list.length){const p=document.createElement('p');p.textContent='Ingen beskeder at vise.';root.append(p);return;}
for(const n of list){const box=document.createElement('article');box.className='notification'+(n.read_at?'':' unread');const h=document.createElement('h3');h.textContent=n.title;const p=document.createElement('p');p.textContent=n.body;const date=document.createElement('small');date.textContent=formatDateTime(n.created_at);box.append(h,p,date);
const eventId = eventLinks.get(n.id);
if(eventId){const link=document.createElement('a');link.className='button';link.href='registration.html?id='+encodeURIComponent(eventId);link.textContent='Gå til tilmeldingen';box.append(link);}
if(!n.read_at){const button=document.createElement('button');button.type='button';button.textContent='Markér som læst';button.addEventListener('click',async()=>{button.disabled=true;try{await rpc('mark_my_notification_read',{p_notification_id:n.id});await refresh();status('Beskeden er markeret som læst.');}catch(e){status('Kunne ikke opdatere: '+e.message);button.disabled=false;}});box.append(button);}root.append(box);}}
async function refresh(){const [rows,links] = await Promise.all([rpc('my_notifications'),rpc('my_preregistration_notification_links').catch(error=>{
  console.warn('Aktivitetslinks kunne ikke indlæses:',error.message);
  return [];
 })]);
 notifications=rows;
 eventLinks = new Map(links.map(row=>[row.id,row.event_id]));
 render();}
async function display(u){user=u;$('login').hidden=!!u;$('inbox').hidden=!u;notifications=[];status('');if(u)await refresh();}
$('onlyUnread').addEventListener('change',render);
$('refresh').addEventListener('click',async()=>{try{await refresh();status('Beskeder opdateret.');}catch(e){status('Fejl: '+e.message);}});
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display(data.user);}catch(err){status('Login fejlede: '+err.message);}finally{button.disabled=false;}});
async function start(){if(SUPABASE_URL.includes('DIT_TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){status('Indsæt testprojektets URL og publishable key i config.js.');return;}const {data:{user:u}}=await sb.auth.getUser();await display(u);}
start().catch(e=>status('Startfejl: '+e.message));
