import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const db=sb.schema('tp_next');
let roster=[],photoUrl=null;
const message=text=>$('message').textContent=text;
function td(row,text){const cell=document.createElement('td');cell.textContent=text??'–';row.append(cell);}
function render(){const filter=$('statusFilter').value,group=$('groupFilter').value,q=$('search').value.trim().toLocaleLowerCase('da-DK');
 const filtered=roster.filter(a=>(filter==='all'||(filter==='junior'?a.is_junior===true:a.is_junior===false))&&(group==='all'||a.group_id===group)&&(!q||`${a.full_name} ${a.group_name}`.toLocaleLowerCase('da-DK').includes(q)));
 $('rows').replaceChildren();for(const a of filtered){const tr=document.createElement('tr');const nameCell=document.createElement('td');const link=document.createElement('button');link.type='button';link.textContent=a.full_name;link.className='nameLink';link.addEventListener('click',()=>openDetail(a.athlete_id));nameCell.append(link);tr.append(nameCell);for(const v of [a.group_name,a.is_junior==null?'Ukendt':a.is_junior?'Junior':'Senior',a.first_senior_year,a.years_until_senior,a.contact_email,a.contact_phone])td(tr,v);$('rows').append(tr);}
 $('count').textContent=`Viser ${filtered.length} af ${roster.length} gruppetilknytninger.`;
}
function addDetail(label,value){const line=document.createElement('p');const strong=document.createElement('strong');strong.textContent=label+': ';line.append(strong,document.createTextNode(value??'Ikke registreret'));$('detailFields').append(line);}
async function openDetail(id){message('');$('detail').hidden=true;
 try{const {data,error}=await db.rpc('coach_athlete_detail',{p_athlete_id:id});if(error)throw error;if(!data)throw Error('Ingen atletdata.');
 $('detailName').textContent=data.full_name;$('detailStatus').textContent=data.is_junior==null?'Ukendt klasse':data.is_junior?`Junior · første seniorår ${data.first_senior_year}`:'Senior';$('detailFields').replaceChildren();
 for(const [label,value] of [['Fødselsdato',data.date_of_birth],['E-mail',data.email],['Telefon',data.phone],['Adresse',[data.address_line1,data.address_line2,data.postal_code,data.city,data.country_code].filter(Boolean).join(', ')],['Klubber',(data.clubs||[]).map(c=>c.name+(c.primary?' (primær)':'')).join(', ')],['Discipliner',(data.disciplines||[]).join(', ')]])addDetail(label,value||'Ikke registreret');
 if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl=null;}$('detailAvatar').hidden=true;
 if(data.avatar_auth_user_id){const {data:blob,error:photoError}=await sb.storage.from('tp-avatars-dev').download(`${data.avatar_auth_user_id}/avatar.jpg`);if(!photoError&&blob){photoUrl=URL.createObjectURL(blob);$('detailAvatar').src=photoUrl;$('detailAvatar').hidden=false;}}
 $('dashboard').hidden=true;$('detail').hidden=false;
 }catch(e){message('Kunne ikke åbne atletprofil: '+e.message);}}
$('closeDetail').addEventListener('click',()=>{$('detail').hidden=true;$('dashboard').hidden=false;});
async function refresh(){message('');const {data,error}=await db.rpc('my_coach_roster');if(error)throw error;roster=data||[];
 const groups=[...new Map(roster.map(a=>[a.group_id,a.group_name])).entries()];const previous=$('groupFilter').value;$('groupFilter').replaceChildren(new Option('Alle mine grupper','all'));for(const [id,name] of groups)$('groupFilter').add(new Option(name,id));$('groupFilter').value=groups.some(([id])=>id===previous)?previous:'all';render();}
async function display(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('dashboard').hidden=!user;$('detail').hidden=true;if(user)await refresh();}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;$('password').value='';await display();}catch(err){message('Login fejlede: '+err.message);}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();roster=[];await display();});
for(const id of ['statusFilter','groupFilter','search'])$(id).addEventListener(id==='search'?'input':'change',render);
$('refresh').addEventListener('click',()=>refresh().catch(e=>message('Kunne ikke hente oversigt: '+e.message)));
display().catch(e=>message('Kunne ikke hente oversigt: '+e.message));
