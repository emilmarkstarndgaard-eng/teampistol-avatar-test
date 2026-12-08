import {sb,db,q,setupAccount} from './shared.js';
const $=id=>document.getElementById(id);
async function init(){const {data:{user}}=await sb.auth.getUser();if(!user)return;setupAccount(user);
 const p=await q(db.from('people').select('id').eq('auth_user_id',user.id).single());
 const [roles,members]=await Promise.all([q(db.from('group_role_grants').select('group_id,role').eq('person_id',p.id)),q(db.from('group_memberships').select('group_id,status').eq('person_id',p.id))]);
 const active=new Set(members.filter(m=>m.status==='active').map(m=>m.group_id));
 const coach=roles.some(r=>active.has(r.group_id)&&['coach','group_admin'].includes(r.role));
 $('profileHeading').textContent=coach?'Min trænerprofil':'Min atletprofil';
 const nav=$('mainNav');for(const [label,url] of [['Forside','dashboard.html'],['Min profil','index.html'],['Atletaftaler','agreements.html'],['Aktiviteter','events.html'],['Notifikationer','notifications.html']]){const a=document.createElement('a');a.href=url;a.textContent=label;if(url==='index.html')a.setAttribute('aria-current','page');nav.append(a);}
 const table=$('accessTable');if(table){const update=()=>{const rows=$('accessRows');table.hidden=!rows||rows.children.length===0;};new MutationObserver(update).observe($('accessRows'),{childList:true});update();}
}
init().catch(console.error);
