import {$,sb,person,coachGroups,init,elem,say,setupAccount,q,db} from './shared.js';
init('Forside','dashboard.html');

const loginForm = $('login');
const forgotForm = $('forgotForm');

$('showForgot').addEventListener('click', () => {
  loginForm.hidden = true;
  forgotForm.hidden = false;
  $('forgotEmail').value = $('email').value.trim();
  $('status').textContent = '';
});
$('cancelForgot').addEventListener('click', () => {
  forgotForm.hidden = true;
  loginForm.hidden = false;
  $('status').textContent = '';
});

forgotForm.addEventListener('submit', async e => {
  e.preventDefault();
  const button = $('sendReset');
  button.disabled = true;
  $('status').textContent = '';
  try {
    const email = $('forgotEmail').value.trim();
    const redirectTo = new URL('reset.html', location.href).href;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
    $('status').textContent = 'Hvis e-mailadressen findes, er der sendt et nulstillingslink. Kontrollér også spam-mappen.';
  } catch (err) {
    $('status').textContent = 'Kunne ikke sende nulstillingslink. Prøv igen senere.';
  } finally {
    button.disabled = false;
  }
});

async function show(){
  const {data:{user}}=await sb.auth.getUser();
  loginForm.hidden=!!user;
  forgotForm.hidden=true;
  $('logged').hidden=!user;
  $('tiles').hidden=!user;
  if(!user)return;
  const p=await person();
  $('greeting').textContent='Velkommen tilbage, '+p.full_name+'!';
  setupAccount(user);
  const coach=(await coachGroups()).size>0;
  await showUpcoming();
  await showAvatar(user);
  const tiles=[['Min profil','index.html'],['Atletaftaler','agreements.html'],['Aktiviteter','events.html'],['Notifikationer','notifications.html']];
  if(coach)tiles.push(['Atletoversigt','coach.html'],['+ Opret aktivitet','event-create.html']);
  const groupIds=[...new Set((await q(db.from('group_memberships').select('group_id,status').eq('person_id',p.id))).filter(m=>m.status==='active').map(m=>m.group_id))];
  try{
    const groups=await q(db.from('groups').select('id,name').in('id',groupIds.length?groupIds:['00000000-0000-0000-0000-000000000000']));
    $('groups').textContent='Grupper: '+(groups.map(g=>g.name).join(', ')||'Ingen registreret');
  }catch{$('groups').textContent='';}
  try{
    const clubs=await q(db.from('person_clubs').select('club_id').eq('person_id',p.id));
    $('clubs').textContent=clubs.length?'Foreningstilknytninger: '+clubs.length:'';
  }catch{$('clubs').textContent='';}
  $('tiles').replaceChildren();
  for(const [name,href] of tiles){
    const a=elem('a',null,'tile');a.href=href;a.append(elem('h2',name));$('tiles').append(a);
  }
}
loginForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const button=loginForm.querySelector('button[type="submit"]');
  button.disabled=true;
  try{
    const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
    if(error)throw error;
    $('password').value='';
    await show();
  }catch(err){say('Login mislykkedes. Kontrollér dine oplysninger.');}
  finally{button.disabled=false;}
});
show().catch(e=>say(e.message));

async function showUpcoming(){
  const root=$('upcomingList');root.replaceChildren();
  try{
    const rows=await q(db.rpc('my_upcoming_activities'));
    $('upcoming').hidden=false;
    if(!rows.length){root.append(elem('p','Du har ingen kommende aktiviteter.'));return;}
    for(const [index,a] of rows.entries()){
      const item=elem('article',null,'item'),title=elem('a',a.title);
      title.href='event.html?id='+encodeURIComponent(a.event_id);
      item.append(title,elem('p',new Intl.DateTimeFormat('da-DK',{dateStyle:'long',timeZone:'Europe/Copenhagen'}).format(new Date(a.starts_at))));
      if(index===0&&a.meeting_details)item.append(elem('p',a.meeting_details));
      root.append(item);
    }
  }catch(e){$('upcoming').hidden=true;say('Kommende aktiviteter kunne ikke hentes: '+e.message);}
}
async function showAvatar(user){
  try{
    const {data,error}=await sb.storage.from('tp-avatars-dev').download(user.id+'/avatar.jpg');
    if(error)return;
    const url=URL.createObjectURL(data),image=elem('img');
    image.src=url;image.alt='Mit profilbillede';$('portrait').replaceChildren(image);
    const navAvatar=document.querySelector('.account .avatar');
    if(navAvatar){const small=elem('img');small.src=url;small.alt='Min profil';navAvatar.replaceChildren(small);}
    window.addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});
  }catch{}
}
