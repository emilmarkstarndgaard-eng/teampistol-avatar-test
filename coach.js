import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const db=sb.schema('tp_next');
let roster=[];
const message=text=>$('message').textContent=text;
function td(row,text){const cell=document.createElement('td');cell.textContent=text??'–';row.append(cell);}
function render(){const filter=$('statusFilter').value,group=$('groupFilter').value,q=$('search').value.trim().toLocaleLowerCase('da-DK');
 const filtered=roster.filter(a=>(filter==='all'||(filter==='junior'?a.is_junior===true:a.is_junior===false))&&(group==='all'||a.group_id===group)&&(!q||`${a.full_name} ${a.group_name}`.toLocaleLowerCase('da-DK').includes(q)));
 $('rows').replaceChildren();for(const a of filtered){const tr=document.createElement('tr');for(const v of [a.full_name,a.group_name,a.is_junior==null?'Ukendt':a.is_junior?'Junior':'Senior',a.first_senior_year,a.years_until_senior,a.contact_email,a.contact_phone])td(tr,v);$('rows').append(tr);}
 $('count').textContent=`Viser ${filtered.length} af ${roster.length} gruppetilknytninger.`;
}
async function refresh(){message('');const {data,error}=await db.rpc('my_coach_roster');if(error)throw error;roster=data||[];
 const groups=[...new Map(roster.map(a=>[a.group_id,a.group_name])).entries()];const previous=$('groupFilter').value;$('groupFilter').replaceChildren(new Option('Alle mine grupper','all'));for(const [id,name] of groups)$('groupFilter').add(new Option(name,id));$('groupFilter').value=groups.some(([id])=>id===previous)?previous:'all';render();}
async function display(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('dashboard').hidden=!user;if(user)await refresh();}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display();}catch(err){message('Login fejlede: '+err.message);}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();roster=[];await display();});
for(const id of ['statusFilter','groupFilter','search'])$(id).addEventListener(id==='search'?'input':'change',render);
$('refresh').addEventListener('click',()=>refresh().catch(e=>message('Kunne ikke hente oversigt: '+e.message)));
display().catch(e=>message('Kunne ikke hente oversigt: '+e.message));
