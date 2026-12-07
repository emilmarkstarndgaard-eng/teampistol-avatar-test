import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
const $=id=>document.getElementById(id);
const BUCKET='tp-avatars-dev';
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let sb=null,current=null,objectUrl=null;
const msg=text=>{$('result').textContent=text;};
function clearPreview(){if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}$('picture').removeAttribute('src');$('preview').hidden=true;}
function display(user){current=user;$('loginArea').hidden=!!user;$('signedIn').hidden=!user;$('tests').hidden=!user;$('who').textContent=user?.email||'';$('uid').textContent=user?.id||'';clearPreview();msg('');}
async function start(){if(SUPABASE_URL.includes('DIT-TESTPROJEKT')||SUPABASE_ANON_KEY.includes('DIN_PUBLISHABLE')){$('setup').hidden=false;return;}
 sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);const {data:{user},error}=await sb.auth.getUser();if(error)console.warn('Session check:',error.message);display(user);
 sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')display(null);});}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;display(data.user);$('password').value='';}catch(err){$('result').textContent='';alert('Login mislykkedes: '+err.message);}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await sb.auth.signOut();display(null);});
$('self').addEventListener('click',()=>{$('target').value=current?.id||'';});
$('upload').addEventListener('click',async()=>{if(!current)return;const file=$('file').files?.[0];if(!file){msg('Vælg et JPEG-billede først.');return;}
 if(file.type!=='image/jpeg'||file.size>2*1024*1024||file.size===0){msg('Kun JPEG mellem 1 byte og 2 MB er tilladt.');return;}
 const header=new Uint8Array(await file.slice(0,3).arrayBuffer());if(header[0]!==0xff||header[1]!==0xd8||header[2]!==0xff){msg('Filen har ikke et gyldigt JPEG-filheader.');return;}
 $('upload').disabled=true;clearPreview();msg('Uploader ...');try{const {error}=await sb.storage.from(BUCKET).upload(`${current.id}/avatar.jpg`,file,{upsert:true,contentType:'image/jpeg',cacheControl:'0'});if(error)throw error;msg('Upload gennemført. Test nu læseadgang med dit eget UUID.');}catch(err){msg('Upload afvist: '+err.message);}finally{$('upload').disabled=false;}});
$('read').addEventListener('click',async()=>{if(!current)return;const target=$('target').value.trim();if(!uuidPattern.test(target)){msg('Indtast et gyldigt Auth User UUID.');return;}
 $('read').disabled=true;clearPreview();msg('Henter fra privat bucket ...');try{const {data,error}=await sb.storage.from(BUCKET).download(`${target}/avatar.jpg`);if(error)throw error;if(!data||!data.size)throw Error('Ingen billeddata modtaget.');objectUrl=URL.createObjectURL(data);$('picture').src=objectUrl;$('preview').hidden=false;msg('Billedet blev hentet med den aktuelle brugers session.');}catch(err){msg('Ingen billedadgang eller billedet findes ikke: '+err.message);}finally{$('read').disabled=false;}});
start().catch(err=>{$('setup').hidden=false;$('setup').textContent='Kunne ikke starte testside: '+err.message;});
