import {$,sb,person,coachGroups,init,elem,say,q,db} from './shared.js';
init('Forside','dashboard.html');
async function show(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('logged').hidden=!user;$('tiles').hidden=!user;if(!user)return;const p=await person();$('greeting').textContent='Velkommen tilbage, '+p.full_name+'!';const coach=(await coachGroups()).size>0;await showUpcoming();await showAvatar(user);const tiles=[['Indberet resultat','statistics.html?report=1'],['Statistik','statistics.html'],['Atletaftaler','agreements.html'],['Aktiviteter','events.html'],['Stævnekalender','events.html#staevnekalender']];if(coach)tiles.push(['Atletoversigt','coach.html'],['+ Opret aktivitet','event-create.html']);try{const caps=await q(db.rpc('my_admin_capabilities'));const c=Array.isArray(caps)?caps[0]:caps;if(c&&Object.values(c).some(Boolean))tiles.push([c.can_manage_groups||c.can_manage_coaches?'Brugeradministration':'Skytteadministration','admin-users.html']);}catch(e){console.warn('Administrative genveje kunne ikke indlæses:',e.message);}await Promise.all([showGroups(p.id),showClubs(p.id)]);$('tiles').replaceChildren();for(const [name,href] of tiles){const a=elem('a',null,'tile');a.href=href;a.append(elem('h2',name));$('tiles').append(a);}}
$('login').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await show();}catch(err){say(err.message);}});
show().catch(e=>say(e.message));

async function showGroups(personId) {
 const line = $('groups');
 line.hidden = true;
 try {
  const memberships = await q(db.from('group_memberships').select('group_id,status').eq('person_id',personId));
  const ids = [...new Set(memberships.filter(row=>row.status==='active').map(row=>row.group_id))];
  if (!ids.length) return;
  const groups = await q(db.from('groups').select('id,name').in('id',ids));
  line.textContent = groups.map(group=>group.name).join(' · ');
  line.hidden = !line.textContent;
 } catch (error) {
  console.warn('Gruppenavnene kunne ikke indlæses:',error.message);
 }
}

async function showClubs(personId) {
 const line = $('clubs');
 line.hidden = true;
 try {
  const memberships = await q(db.from('person_clubs').select('club_id,is_primary').eq('person_id',personId));
  const ids = memberships.map(row=>row.club_id);
  if (!ids.length) return;
  const clubs = await q(db.from('clubs').select('id,name').eq('active',true).in('id',ids));
  const primary = memberships.find(row=>row.is_primary)?.club_id;
  clubs.sort((a,b)=>Number(b.id===primary)-Number(a.id===primary)||a.name.localeCompare(b.name,'da'));
  line.textContent = clubs.map(club=>club.name).join(' · ');
  line.hidden = !line.textContent;
 } catch (error) {
  console.warn('Foreningsnavnene kunne ikke indlæses:',error.message);
 }
}

async function showUpcoming(){const root=$('upcomingList');root.replaceChildren();try{const rows=await q(db.rpc('my_upcoming_activities'));$('upcoming').hidden=false;if(!rows.length){root.append(elem('p','Du har ingen kommende aktiviteter.'));return;}for(const a of rows){const item=elem('article',null,'item'),title=elem('a',a.title);title.href='event.html?id='+encodeURIComponent(a.event_id);item.append(title,elem('p',new Intl.DateTimeFormat('da-DK',{dateStyle:'long',timeZone:'Europe/Copenhagen'}).format(new Date(a.starts_at))));if(a.meeting_details)for(const line of a.meeting_details.split('\n'))item.append(elem('p',line));root.append(item);}}catch(e){$('upcoming').hidden=true;say('Kommende aktiviteter kunne ikke hentes: '+e.message);}}
async function showAvatar(user){try{const {data,error}=await sb.storage.from('tp-avatars-dev').download(user.id+'/avatar.jpg');if(error)return;const url=URL.createObjectURL(data);const image=elem('img');image.src=url;image.alt='Mit profilbillede';$('portrait').replaceChildren(image);const navAvatar=document.querySelector('.account .avatar');if(navAvatar){const small=elem('img');small.src=url;small.alt='Min profil';navAvatar.replaceChildren(small);}window.addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});}catch{}}
