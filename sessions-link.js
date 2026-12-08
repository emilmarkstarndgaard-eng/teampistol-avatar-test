// Include in event.html after its current module script.
const id=new URLSearchParams(location.search).get('id');
if(id){const root=document.getElementById('links');if(root){const a=document.createElement('a');a.className='tile';a.href='sessions.html?id='+encodeURIComponent(id);const h=document.createElement('h2');h.textContent='Skydetider og træningspas';a.append(h);root.append(a);}}
