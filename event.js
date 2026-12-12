import {$,init,eventDetail,coachGroups,elem,date,say} from './shared.js';
init('Stævnedetaljer','events.html');
$('back').href='events.html';
async function load(){const e=await eventDetail();$('detail').append(elem('h2',e.title),elem('p',`${date(e.starts_at)} til ${date(e.ends_at)}`),elem('p',e.location||'Sted ikke angivet'),elem('p',e.description||''),elem('p','Tilmeldingsfrist: '+date(e.registration_deadline)));const links=[['Tilmelding','registration.html'],['Deltagere','event-participants.html'],['Transport','event-transport.html'],['Praktisk information','event-practical.html'],['Dokumenter','event-documents.html']];for(const [name,path] of links){const a=elem('a',null,'tile');a.href=path+'?id='+encodeURIComponent(e.id);a.append(elem('h2',name),elem('p','Åbn '+name.toLowerCase()));$('links').append(a);}const bookingTile=$('bookingTile');
 $('links').append(bookingTile);
 const coach=(await coachGroups()).has(e.group_id);
 bookingTile.href='event-overnight.html?id='+encodeURIComponent(e.id);
 bookingTile.hidden=!coach;
 $('coach').hidden=!coach;
 $('manage').href='event-manage.html?id='+encodeURIComponent(e.id);
}
load().catch(e=>say(e.message));
