import { openPrivacyNotice } from './coach-privacy-notice.js';
import { setupQualifications } from './qualification-coach.js';
import {$,sb,db,q,init,elem,say} from './shared.js';
init('Atletoversigt','coach.html');
let roster=[],selected=new Set(),visible=[];
const key=a=>a.person_id||a.athlete_id||a.id;
function filtered(){const status=$('statusFilter').value,group=$('groupFilter').value,search=$('search').value.toLocaleLowerCase('da-DK').trim();return roster.filter(a=>(status==='all'||(status==='junior'?a.is_junior===true:a.is_junior===false))&&(group==='all'||a.group_id===group)&&(!search||`${a.full_name} ${a.group_name}`.toLocaleLowerCase('da-DK').includes(search)));}
function render(){visible=filtered();const tbody=$('rows');tbody.replaceChildren();for(const a of visible){const tr=elem('tr');tr.setAttribute('role','row');const td=elem('td');td.className='roster-select';const cb=elem('input');cb.type='checkbox';cb.checked=selected.has(key(a));cb.setAttribute('aria-label','Vælg '+a.full_name);cb.addEventListener('change',()=>{if(cb.checked)selected.add(key(a));else selected.delete(key(a));render();});td.append(cb);tr.append(td);for(const [label,value] of [
 ['Atlet',a.full_name],['Gruppe',a.group_name],['Status',a.is_junior==null?'Ukendt':a.is_junior?'Junior':'Senior'],
 ['Første seniorår',a.first_senior_year],['År til senior',a.years_until_senior],['E-mail',a.contact_email],['Telefon',a.contact_phone]
]){
 const cell=elem('td',value??'–');
 cell.dataset.label=label;
 if(label==='Atlet') cell.className='roster-name';
 tr.append(cell);
}const idCell=elem('td');idCell.dataset.label='Performio-id';const id=key(a);idCell.append(elem('small',id||'–'));if(id){const copy=elem('button','Kopiér Performio-id');copy.type='button';copy.addEventListener('click',async()=>{await navigator.clipboard.writeText(id);say('Performio-id kopieret.');});idCell.append(copy);}tr.append(idCell);
const interactions=elem('td');interactions.dataset.label='Trænerinteraktioner';
const link=elem('a','Vis');
link.href='coach-interactions.html?'+new URLSearchParams({group:a.group_id,athlete:id});
link.setAttribute('aria-label','Vis trænerinteraktioner for '+a.full_name+' i '+a.group_name);
interactions.append(link);tr.append(interactions);
const privacy=elem('td');privacy.dataset.label='Privatliv';
const preview=elem('button','Privatlivsbesked');preview.type='button';
preview.setAttribute('aria-label','Privatlivsbesked til '+a.full_name+' i '+a.group_name);
preview.addEventListener('click',()=>openPrivacyNotice(a.group_id,id));
privacy.append(preview);tr.append(privacy);for(const cell of tr.children)cell.setAttribute('role','cell');tbody.append(tr);}
$('count').textContent=`Viser ${visible.length} af ${roster.length} gruppetilknytninger.`;$('selectedCount').textContent=`${selected.size} atleter valgt`;$('allVisible').checked=visible.length>0&&visible.every(a=>selected.has(key(a)));$('allVisible').indeterminate=visible.some(a=>selected.has(key(a)))&&!$('allVisible').checked;}
function exportRows(){return selected.size?roster.filter(a=>selected.has(key(a))):visible;}
async function refresh(){roster=await q(db.rpc('my_coach_roster'));roster=roster||[];const ids=new Set(roster.map(key));selected=new Set([...selected].filter(id=>ids.has(id)));const old=$('groupFilter').value;$('groupFilter').replaceChildren(new Option('Alle grupper','all'));for(const [id,name] of new Map(roster.map(a=>[a.group_id,a.group_name])))$('groupFilter').add(new Option(name,id));$('groupFilter').value=[...$('groupFilter').options].some(o=>o.value===old)?old:'all';render();}
function uniquePeople(){return [...new Map(exportRows().map(a=>[key(a),a])).values()];}
$('copy').addEventListener('click',async()=>{try{const emails=[...new Set(uniquePeople().map(a=>String(a.contact_email||'').trim()).filter(Boolean))];if(!emails.length)throw Error('Ingen e-mailadresser at kopiere.');await navigator.clipboard.writeText(emails.join('; '));say(`${emails.length} e-mailadresser kopieret.`);}catch(e){say(e.message);}});
$('csv').addEventListener('click',()=>{const rows=exportRows();if(!rows.length){say('Ingen atleter at eksportere.');return;}const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';const fields=['full_name','group_name','is_junior','first_senior_year','years_until_senior','contact_email','contact_phone'];const lines=[['Navn','Gruppe','Junior','Første seniorår','År til senior','E-mail','Telefon'].map(esc).join(','),...rows.map(a=>fields.map(f=>esc(a[f])).join(','))];const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=elem('a');a.href=url;a.download='atletoversigt.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('allVisible').addEventListener('change',()=>{for(const a of visible){if($('allVisible').checked)selected.add(key(a));else selected.delete(key(a));}render();});$('clear').addEventListener('click',()=>{selected.clear();render();});for(const id of ['statusFilter','groupFilter','search'])$(id).addEventListener(id==='search'?'input':'change',render);$('refresh').addEventListener('click',()=>refresh().catch(e=>say(e.message)));
async function start(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('dashboard').hidden=!user;if(user){await Promise.all([refresh(),setupQualifications()]);}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await start();}catch(e){say(e.message);}});start().catch(e=>say(e.message));
