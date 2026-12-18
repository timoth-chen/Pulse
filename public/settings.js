let settingsModule,updateSettings,settingsRevision=0;
function clearSettings(){
 settingsRevision++;
 updateSettings?.(null);
}
async function loadSettings(){
 const request=settingsRevision,profile=signedInUser?.id;
 if(!profile)return;
 const current=()=>request===settingsRevision&&profile===signedInUser?.id&&activePulseView==='settings';
 const checked=()=>{if(!current())throw Error('The signed-in profile or Settings view changed.');};
 try{
  settingsModule||=import('/dashboard-assets/settings.js').catch(error=>{settingsModule=null;throw error;});
  const {mountSettings}=await settingsModule;
  if(!current())return;
  updateSettings||=mountSettings($('settingsWorkspace'));
  updateSettings({
   profile,defaultView:defaultOwnerView,owner:ownerScopeLabel(),exportUrl:$('scopedExport').href,
   async read(signal){checked();const data=await api('/api/auth/security',{signal});checked();return data;},
   async saveDefault(value){
    checked();const saved=await put('/api/preferences',{defaultView:value});
    if(!current())return;
    defaultOwnerView=saved.defaultView;
    await setOwnerScope(defaultOwnerView==='everyone'?'':signedInUser.name);
   },
   async credentials(body){checked();await put('/api/auth/credentials',body);},
   async pin(body){checked();await put('/api/auth/pin',body);},
   async invite(id){checked();const result=await post('/api/auth/invitations',{userId:id});checked();return result;},
   signOut:()=>$('logoutBtn').click(),
   sidebar:requestSidebarEditor,
   dashboard:()=>window.openModernDashboardLayout(),
  });
  $('settingsStatus').textContent='';
 }catch(error){if(current())$('settingsStatus').textContent=error.message;}
}
