import { $, db, q, coachGroups, init, elem, link, say, session } from './shared.js';

init('Aktiviteter','dashboard.html');

const activityStatus = {
  draft:'Kladde', open:'Offentliggjort', selected:'Udtagelser offentliggjort',
  closed:'Lukket', completed:'Afsluttet'
};
const dateFormat = new Intl.DateTimeFormat('da-DK',{
  dateStyle:'medium',timeStyle:'short',hourCycle:'h23',timeZone:'Europe/Copenhagen'
});

async function load() {
  await session();
  const roleCheck = coachGroups().then(groups=>{
    $('coach').hidden = groups.size===0;
  }).catch(error=>console.warn('Trænergenvejen kunne ikke indlæses:',error.message));
  const events = await q(db.from('events')
    .select('id,title,starts_at,ends_at,location,visibility,registration_status,registration_deadline')
    .order('starts_at'));
  const root = $('events');
  root.replaceChildren();
  if (!events.length) root.append(elem('p','Der er ingen aktiviteter at vise.'));
  for (const event of events) {
    const card = elem('article',null,'item');
    const start = new Date(event.starts_at);
    const end = new Date(event.ends_at);
    const dates = dateFormat.formatRange(start,end);
    const registrationOpen = event.registration_status==='open' &&
      (!event.registration_deadline || Date.parse(event.registration_deadline)>=Date.now());
    const status = event.visibility==='open'
      ? (registrationOpen?'Åben for tilmelding':'Lukket for tilmelding')
      : activityStatus[event.visibility];
    card.append(elem('h2',event.title),elem('p',[dates,event.location].filter(Boolean).join(' · ')));
    if (status) card.append(elem('p',status,'muted'));
    card.append(link('Se aktivitet','event.html?id='+encodeURIComponent(event.id)));
    root.append(card);
  }
  await roleCheck;
}

load().catch(error=>say('Aktiviteterne kunne ikke indlæses: '+error.message));
