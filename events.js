import {$,db,q,coachGroups,init,elem,link,date,say,session} from './shared.js';
init('Aktiviteter','events.html');
async function load(){await session();const [events,coaches]=await Promise.all([q(db.from('events').select('id,title,starts_at,ends_at,location,visibility').order('starts_at')),coachGroups()]);$('coach').hidden=coaches.size===0;const root=$('events');root.replaceChildren();if(!events.length)root.append(elem('p','Ingen synlige stævner.'));for(const e of events){const div=elem('article',null,'item');div.append(elem('h2',e.title),elem('p',date(e.starts_at)+' · '+(e.location||'Sted ikke angivet')),elem('small','Status: '+e.visibility),elem('br'),link('Se aktivitet','event.html?id='+encodeURIComponent(e.id)));root.append(div);}}
load().catch(e=>say(e.message));

import {setupAccount} from './shared.js';
setupAccount();
