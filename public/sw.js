const CACHE='household-finance-v321';
const ASSETS='/dashboard-assets/';
const SHELL=['/','/manifest.webmanifest','/assets/pulse-logo-light.svg','/assets/pulse-logo-dark.svg','/assets/pulse-icon.svg'];
async function precache(){
 const response=await fetch(ASSETS+'precache-manifest.json',{cache:'no-store'});
 if(!response.ok)throw Error('Pulse asset manifest is unavailable.');
 const manifest=await response.json();
 const files=new Set();
 function include(entry){
  const chunk=manifest[entry];
  if(files.has(chunk.file))return;
  files.add(chunk.file);
  for(const file of [...(chunk.css||[]),...(chunk.assets||[])])files.add(file);
  for(const imported of chunk.imports||[])include(imported);
 }
 include('style.css');
 for(const entry of Object.keys(manifest))if(manifest[entry].isEntry)include(entry);
 const cache=await caches.open(CACHE);
 await cache.addAll([...SHELL,...Array.from(files,file=>ASSETS+file)]);
 await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(precache()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('household-finance-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 event.respondWith((async()=>{
  try{
   const response=await fetch(request);
   if(response.ok&&url.pathname.startsWith('/dashboard-assets/')){
    const cache=await caches.open(CACHE);
    await cache.put(request,response.clone());
   }
   return response;
  }catch{
   return await caches.match(request,{ignoreSearch:true,cacheName:CACHE})||(request.mode==='navigate'?await caches.match('/',{cacheName:CACHE}):Response.error());
  }
 })());
});
