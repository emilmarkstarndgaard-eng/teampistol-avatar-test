// Optional: add a test link to the activity detail page without removing the old flow.
const id=new URLSearchParams(location.search).get('id');
const root=document.getElementById('links');
if(id&&root){const a=document.createElement('a');a.className='tile';a.href='registration.html?id='+encodeURIComponent(id);const h=document.createElement('h2');h.textContent='Samlet tilmelding';const p=document.createElement('p');p.textContent='Vælg skydetider eller træningspas';a.append(h,p);root.append(a);}
