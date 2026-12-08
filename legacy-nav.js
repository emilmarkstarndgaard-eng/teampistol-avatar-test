// Optional compatibility helper for existing pages not yet converted to shared.js.
// Add <script type="module" src="legacy-nav.js"></script> before </body>.
const pages=[['Forside','dashboard.html'],['Min profil','index.html'],['Atletaftaler','agreements.html'],['Stævner','events.html'],['Notifikationer','notifications.html']];
if(!document.getElementById('nav')){
 const header=document.querySelector('header')||document.body.insertBefore(document.createElement('header'),document.body.firstChild);
 const nav=document.createElement('nav');nav.id='legacyNav';nav.setAttribute('aria-label','Hovedmenu');nav.style.cssText='display:flex;flex-wrap:wrap;gap:12px;padding:10px;background:#102f4a';
 for(const [name,href] of pages){const a=document.createElement('a');a.href=href;a.textContent=name;a.style.cssText='color:white;text-decoration:none;padding:7px';nav.append(a);}header.append(nav);
}
