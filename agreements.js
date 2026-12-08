import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY),db=sb.schema('tp_next');
let agreements=[],selected=null,latest=null;
const msg=s=>$('message').textContent=s;
const fields={long_term_goals:'long',short_term_goals:'short',technical_focus:'technical',training_volume:'volume',agreements:'actions',evaluation:'evaluation',goal_status:'goalStatus',review_date:'review'};
function fill(content={}){for(const [key,id] of Object.entries(fields))$(id).value=content[key]??(key==='goal_status'?'not_started':'');}
function collect(){const obj={};for(const [key,id] of Object.entries(fields))obj[key]=$(id).value;return obj;}
async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw error;return data;}
async function loadList(preserve=true){const old=preserve?$('agreement').value:null;const {data,error}=await db.from('agreement_latest').select('agreement_id,athlete_person_id,group_id,status,version_id,version_number,content,changed_at').order('agreement_id');if(error)throw error;agreements=data||[];
 $('agreement').replaceChildren();for(const a of agreements){const opt=new Option(`Atlet ${a.athlete_person_id.slice(0,8)} · Gruppe ${a.group_id.slice(0,8)} · ${a.status}`,a.agreement_id);$('agreement').add(opt);}
 if(old&&agreements.some(a=>a.agreement_id===old))$('agreement').value=old;
 await loadSelected();}
async function loadSelected(){selected=agreements.find(a=>a.agreement_id===$('agreement').value)||null;latest=null;
 $('editor').hidden=!selected;$('historyCard').hidden=!selected;
 if(!selected){$('agreementInfo').textContent='Ingen tilgængelige aftaler. Testkonti skal være knyttet til en atlet eller trænergruppe.';return;}
 $('agreementInfo').textContent=`Aftale ${selected.agreement_id} · Status: ${selected.status}`;
 latest=selected.version_id;fill(selected.content||{});
 $('approve').disabled=!latest||selected.status==='archived';$('save').disabled=selected.status==='archived';
 if(latest){try{const status=await rpc('agreement_approval_status',{p_version_id:latest});$('approval').textContent=`Version ${selected.version_number} · Atlet: ${status.athlete_approved?'Godkendt':'Afventer'} · Træner: ${status.coach_approved?'Godkendt':'Afventer'} · ${status.fully_approved?'Fuldt godkendt':'Afventer dobbeltgodkendelse'}`;}catch(e){$('approval').textContent='Kunne ikke hente godkendelsesstatus: '+e.message;}}
 else $('approval').textContent='Ingen version endnu. Gem den første version.';
 await loadHistory();}
async function loadHistory(){const {data,error}=await db.from('agreement_versions').select('id,version_number,content,changed_at').eq('agreement_id',selected.agreement_id).order('version_number',{ascending:false}).limit(50);if(error)throw error;
 $('history').replaceChildren();for(const v of data||[]){const details=document.createElement('details');details.className='historyItem';const summary=document.createElement('summary');summary.textContent=`Version ${v.version_number} · ${new Date(v.changed_at).toLocaleString('da-DK')}`;const pre=document.createElement('pre');pre.textContent=Object.entries(v.content||{}).map(([k,val])=>`${k}: ${String(val)}`).join('\n');details.append(summary,pre);$('history').append(details);}}
async function guarded(button,action){button.disabled=true;msg('');try{await action();}catch(e){msg('Fejl: '+e.message);}finally{button.disabled=false;}}
$('form').addEventListener('submit',async e=>{e.preventDefault();const button=$('save');await guarded(button,async()=>{if(!selected)return;const content=collect();if(!content.long_term_goals.trim()||!content.short_term_goals.trim()||!content.agreements.trim()||!content.review_date)throw Error('Udfyld obligatoriske felter.');await rpc('save_agreement_version',{p_agreement_id:selected.agreement_id,p_content:content});await loadList();msg('Ny version gemt. Godkendelser af den tidligere version gælder ikke for den nye.');});});
$('approve').addEventListener('click',async()=>{await guarded($('approve'),async()=>{if(!latest)throw Error('Gem en version først.');await rpc('approve_agreement_version',{p_version_id:latest});await loadList();msg('Din godkendelse er registreret for den seneste version.');});});
$('agreement').addEventListener('change',()=>loadSelected().catch(e=>msg(e.message)));
$('reload').addEventListener('click',()=>loadList().catch(e=>msg(e.message)));
async function display(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('workspace').hidden=!user;$('logout').hidden=!user;if(user)await loadList(false);}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display();}catch(e){msg('Login mislykkedes: '+e.message);}finally{b.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();agreements=[];selected=null;latest=null;await display();msg('Logget ud.');});
if(SUPABASE_URL.includes('DIT_TESTPROJEKT'))msg('Konfigurer testprojektets URL i config.js.');else display().catch(e=>msg('Kunne ikke indlæse aftaler: '+e.message));
