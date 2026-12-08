import {$,init,eventDetail,coachGroups,elem,date,say,setupAccount} from './shared.js';
init('Aktivitetsdetaljer','events.html');
setupAccount();
const formatDay=new Intl.DateTimeFormat('da-DK',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'});
const formatTime=new Intl.DateTimeFormat('da-DK',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Europe/Copenhagen'});
async function load(){
 const e=await eventDetail();
 $('detail').replaceChildren();
 $('detail').append(elem('h2',e.title));
 if(e.starts_at&&e.ends_at){
  const start=new Date(e.starts_at),end=new Date(e.ends_at);
  const sameDay=formatDay.format(start)===formatDay.format(end);
  $('detail').append(elem('p',sameDay?`${formatDay.format(start)} · kl. ${formatTime.format(start)}–${formatTime.format(end)}`:`${formatDay.format(start)} kl. ${formatTime.format(start)} til ${formatDay.format(end)} kl. ${formatTime.format(end)}`));
 }
 if(e.description?.trim())$('detail').append(elem('p',e.description.trim()));
 if(e.registration_deadline)$('detail').append(elem('p','Tilmeldingsfrist: '+date(e.registration_deadline)));
 const id=encodeURIComponent(e.id);
 const links=[
  ['Tilmelding','registration.html'],
  ['Deltagere','event-participants.html'],
  ['Transport','event-transport.html'],
  ['Praktisk information','event-practical.html']
 ];
 const root=$('links');root.replaceChildren();
 for(const [title,path] of links){
  const a=elem('a',null,'tile');a.href=`${path}?id=${id}`;a.append(elem('h2',title));root.append(a);
 }
 const coach=(await coachGroups()).has(e.group_id);
 $('coach').hidden=!coach;
 $('manage').href=`event-manage.html?id=${id}`;
}
load().catch(err=>say('Aktiviteten kunne ikke indlæses: '+err.message));
