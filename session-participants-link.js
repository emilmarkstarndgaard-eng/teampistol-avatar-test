// Optional link on event.html. Does not alter the original participant page.
const id=new URLSearchParams(location.search).get('id');
const root=document.getElementById('links');
if(id&&root){const a=document.createElement('a');a.className='tile';a.href='session-participants.html?id='+encodeURIComponent(id);const h=document.createElement('h2');h.textContent='Pasdeltagere';a.append(h);root.append(a);}
