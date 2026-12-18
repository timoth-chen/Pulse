window.pulseInviteToken=new URLSearchParams(location.search).get('invite');
let authEntryModule,updateAuthEntry;
const authModule=()=>authEntryModule||=import('/dashboard-assets/auth-entry.js').catch(error=>{authEntryModule=null;throw error;});
async function completeSignIn(result){
 const me=await api('/api/me');
 await showApp(result.user,me.householdUsers);
}
async function renderSignInEntry(profiles,enabled){
 const token=window.pulseInviteToken;
 let invitation;
 if(token){
  $('authView').querySelector('h2').textContent='Set up your sign-in';
  try{invitation=await api('/api/auth/invitation?token='+encodeURIComponent(token));}
  catch(error){invitation={error:error.message};}
 }
 const {mountAuthEntry}=await authModule();
 updateAuthEntry||=mountAuthEntry($('authEntry'));
 updateAuthEntry({
  profiles,enabled,invitation,
  choose:(button,profile)=>enabled?openProfilePassword(button,profile):signInWithProfileAnimation(button,profile),
  login:async body=>completeSignIn(await post('/api/login',body)),
  async accept(body){
   const result=await post('/api/auth/invitation',{token,...body});
   window.pulseInviteToken=null;
   history.replaceState({},'','/dashboard');
   await completeSignIn(result);
  },
  async add(name){
   await post('/api/profiles',{name});
   await loadProfiles();
  },
 });
}
async function openProfilePassword(button,profile,error='',method='password'){
 try{
  const {openProfileCredential}=await authModule();
  openProfileCredential({profile,error,method,async authenticate(value,next){
   const ok=await signInWithProfileAnimation(button,profile,value,next);
   if(!ok)void openProfilePassword(button,profile,$('authMsg').textContent,next);
  }});
 }catch(failure){$('authMsg').textContent=failure.message;}
}
