import {$,init,eventDetail,coachGroups,elem,link,date,say} from './shared.js';
init('Stævnedetaljer','events.html');
$('back').href='events.html';
async function load(){const e=await eventDetail();$('detail').append(elem('h2',e.title),elem('p',`${date(e.starts_at)} til ${date(e.ends_at)}`),elem('p',e.location||'Sted ikke angivet'),elem('p',e.description||''),elem('p','Tilmeldingsfrist: '+date(e.registration_deadline)));const links=[['Tilmelding','event-register.html'],['Deltagere','event-participants.html'],['Transport','event-transport.html'],['Praktisk information','event-practical.html'],['Dokumenter','event-documents.html']];for(const [name,path] of links){const a=elem('a',null,'tile');a.href=path+'?id='+encodeURIComponent(e.id);a.append(elem('h2',name),elem('p','Åbn '+name.toLowerCase()));$('links').append(a);}const coach=(await coachGroups()).has(e.group_id);$('coach').hidden=!coach;$('manage').href='event-manage.html?id='+encodeURIComponent(e.id);}
load().catch(e=>say(e.message));

(async()=>{try{const event=await eventDetail();if((await coachGroups()).has(event.group_id)){const tile=$('bookingTile');tile.hidden=false;tile.href='event-overnight.html?id='+encodeURIComponent(event.id);}}catch(e){console.warn('Booking tile',e);}})();
