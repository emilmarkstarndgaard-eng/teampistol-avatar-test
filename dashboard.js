import {formatDate} from './display-dates.js';
import {$,sb,person,coachGroups,init,elem,say,q,db} from './shared.js';
init('Forside','dashboard.html');
const homeTiles = [
 ['Indberet resultat','statistics.html?report=1'],['Statistik','statistics.html'],
 ['Atletaftaler','agreements.html'],['Aktiviteter','events.html'],['Stævnekalender','calendar.html']
];

function tile([name,href]) {
 const link = elem('a',null,'tile');
 link.href = href;
 link.append(elem('h2',name));
 return link;
}

async function show() {
 const {data:{user}, error} = await sb.auth.getUser();
 $('dashboardLoading').hidden = true;
 if (error && error.name !== 'AuthSessionMissingError' && error.status !== 401 && error.status !== 403) throw error;
 $('login').hidden = Boolean(user);
 $('logged').hidden = !user;
 $('tiles').hidden = !user;
 if (!user) return;
 $('greeting').textContent = 'Velkommen tilbage';
 $('tiles').replaceChildren(...homeTiles.map(tile));
 const upcoming = showUpcoming();
 const avatar = showAvatar(user);
 try {
  const profile = await person(user);
  $('greeting').textContent = 'Velkommen tilbage, '+profile.full_name+'!';
  await Promise.all([showGroups(profile.id),showClubs(profile.id),showRoleTiles(profile)]);
 } catch (error) {
  say('Profilen kunne ikke indlæses: '+error.message);
 }
 await Promise.all([upcoming,avatar]);
}

async function showRoleTiles(profile) {
 const [groups,admin] = await Promise.allSettled([
  coachGroups(profile),q(db.rpc('my_admin_capabilities'))
 ]);
 if (groups.status==='fulfilled' && groups.value.size) {
  $('tiles').append(tile(['Atletoversigt','coach.html']),tile(['+ Opret aktivitet','event-create.html']));
 }
 if (admin.status==='fulfilled') {
  const caps = Array.isArray(admin.value) ? admin.value[0] : admin.value;
  if (caps && Object.values(caps).some(Boolean)) {
   const title = caps.can_manage_groups||caps.can_manage_coaches?'Brugeradministration':'Skytteadministration';
   $('tiles').append(tile([title,'admin-users.html']));
  }
 }
}
$('login').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;if(new URLSearchParams(location.search).get('retention')==='1'){location.replace('admin-users.html#retentionPanel');return;}await show();}catch(err){say(err.message);}});
$('showForgot').addEventListener('click', () => {
 $('forgotEmail').value = $('email').value.trim();
 $('login').hidden = true;
 $('forgotForm').hidden = false;
 say('');
 $('forgotEmail').focus();
});
$('cancelForgot').addEventListener('click', () => {
 $('forgotForm').hidden = true;
 $('login').hidden = false;
 say('');
 $('email').focus();
});
$('forgotForm').addEventListener('submit', async event => {
 event.preventDefault();
 const button = $('sendReset');
 if (button.disabled) return;
 button.disabled = $('cancelForgot').disabled = true;
 say('Anmoder om nulstillingslink…');
 try {
  const {error} = await sb.auth.resetPasswordForEmail($('forgotEmail').value.trim(), {
   redirectTo: 'https://performio.dk/reset.html'
  });
  if (error) throw error;
  say('Hvis kontoen findes, modtager du en mail med et link til at nulstille adgangskoden.');
 } catch {
  say('Nulstillingslinket kunne ikke anmodes. Prøv igen senere.');
 } finally {
  button.disabled = $('cancelForgot').disabled = false;
 }
});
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

async function showUpcoming(){const root=$('upcomingList');root.replaceChildren();try{const rows=await q(db.rpc('my_upcoming_activities'));$('upcoming').hidden=false;if(!rows.length){root.append(elem('p','Du har ingen kommende aktiviteter.'));return;}for(const a of rows){const item=elem('article',null,'item'),title=elem('a',a.title);title.href='event.html?id='+encodeURIComponent(a.event_id);item.append(title,elem('p',formatDate(a.starts_at)));if(a.meeting_details)for(const line of a.meeting_details.split('\n'))item.append(elem('p',line.replace(/^Møde: (\d{4}-\d{2}-\d{2})(?= kl\.)/,(_,value)=>'Møde: '+formatDate(value))));root.append(item);}}catch(e){$('upcoming').hidden=false;root.append(elem('p','Kommende aktiviteter kunne ikke hentes.'));console.warn(e.message);}}
async function showAvatar(user){try{const {data,error}=await sb.storage.from('tp-avatars-dev').download(user.id+'/avatar.jpg');if(error)return;const url=URL.createObjectURL(data);const image=elem('img');image.src=url;image.alt='Mit profilbillede';$('portrait').replaceChildren(image);const navAvatar=document.querySelector('.site-header .site-avatar');if(navAvatar){const small=elem('img');small.src=url;small.alt='';navAvatar.replaceChildren(small);}window.addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});}catch{}}
