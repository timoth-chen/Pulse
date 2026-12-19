let cashCalendarData=null,cashCalendarRequest=0,cashCalendarScope=null,cashCalendarLoadedMonth=null;
let calendarModule,calendarWorkspace,calendarTransferEditor,calendarEditorRequest=0;
let selectedCalendarDate='';
const calendarMonth=$('cashCalendarMonth'),calendarStatus=$('cashCalendarStatus'),calendarDays=$('cashCalendarDays');
const calendarNavigation=$('cashCalendarNavigation'),exportCashCalendar=$('exportCashCalendar');
const calendarAccess=()=>JSON.stringify([signedInUser?.id,selectedOwner]);

function loadCalendarModule(){
 return calendarModule||=import('/dashboard-assets/calendar.js').catch(error=>{calendarModule=null;throw error;});
}
function calendarContext(){
 const scope=calendarAccess(),current=()=>scope===calendarAccess();
 const write=async(url,changes)=>{
  if(!current())throw Error('The owner view changed. Reopen Calendar to edit.');
  await put(url,changes);
  if(current())await refreshAfterCalendarTransfer();
 };
 return {
  profile:signedInUser?.id||'',owner:selectedOwner,month:calendarMonth.value,today:localToday(),selectedDate:selectedCalendarDate,nav:calendarNavigation,
  onMonth(month,date=''){calendarMonth.value=month;selectedCalendarDate=date;void loadCashCalendar();},
  onDate(date){selectedCalendarDate=date;calendarWorkspace.render(calendarContext(),cashCalendarData);},
  async onBill(id,dueDate,date,amount){
   if(!current())throw Error('The owner view changed. Reopen this bill.');
   await post('/api/bills/'+encodeURIComponent(id)+'/pay',{dueDate,date,amount});
   if(!current())return;
   await refreshAfterCalendarTransfer();
   calendarStatus.textContent='Payment confirmed. See Completed payments in Bills.';
  },
  onBillAmount(id,dueDate,amount,applyTo){
   return write('/api/bills/'+encodeURIComponent(id)+'/occurrence-amount',{dueDate,amount,applyTo});
  },
  onTransfer(id,setDate){
   const row=[...(cashCalendarData?.transfers||[]),...(cashCalendarData?.unscheduled||[])].find(item=>item.id===id);
   if(row)void openCalendarTransfer(row,setDate);
  },
  onInline(id,field,value){return write('/api/cash-calendar/transfers/'+encodeURIComponent(id),{[field]:value});},
  async onTransferPayment(id,date,paid){
   try{await write('/api/cash-calendar/transfers/'+encodeURIComponent(id)+'/occurrence',{date,paid});}
   catch(error){if(current())calendarStatus.textContent=error.message;}
  },
 };
}
async function refreshAfterCalendarTransfer(){
 await loadCashCalendar();
 document.dispatchEvent(new Event('pulse:financial-records-changed'));
 if(activePulseView==='bills')await billsLifecycle.enter();
}
async function loadCashCalendar(){
 const request=++cashCalendarRequest,scope=calendarAccess();
 if(cashCalendarScope!==scope){calendarTransferEditor?.close();cashCalendarScope=scope;cashCalendarData=null;selectedCalendarDate='';}
 if(!calendarMonth.value)calendarMonth.value=localToday().slice(0,7);
 const context=calendarContext(),current=()=>request===cashCalendarRequest&&scope===calendarAccess();
 exportCashCalendar.disabled=true;
 try{
  const {mountCalendarWorkspace}=await loadCalendarModule();
  if(!current())return;
  calendarWorkspace||=mountCalendarWorkspace(calendarDays);
  calendarWorkspace.render(context,cashCalendarLoadedMonth===context.month?cashCalendarData:undefined);
  calendarStatus.textContent='Loading calendar…';
  const data=await calendarWorkspace.read(context,api);
  if(!current())return;
  cashCalendarData=data;cashCalendarLoadedMonth=context.month;
  exportCashCalendar.disabled=!data.events.length;
  calendarStatus.textContent='';
  calendarWorkspace.render(calendarContext(),data);
 }catch(error){if(current())calendarStatus.textContent=error.message;}
}
$('addCalendarTransfer').onclick=()=>openCalendarTransfer();
document.addEventListener('pulse-bill-saved',()=>{
 if(activePulseView==='calendar')void loadCashCalendar();
 else cashCalendarData=null;
});

async function openCalendarTransfer(existing,setDate=false){
 const request=++calendarEditorRequest,scope=calendarAccess(),view=activePulseView;
 const current=()=>request===calendarEditorRequest&&scope===calendarAccess()&&view===activePulseView;
 try{
  if(!cashCalendarData||cashCalendarScope!==scope)await loadCashCalendar();
  if(!cashCalendarData||!current())return;
  const {mountTransferEditor}=await loadCalendarModule();
  if(!current())return;
  calendarTransferEditor||=mountTransferEditor($('cashCalendarTransferDialog'));
  const today=localToday();
  const date=view==='calendar'?(selectedCalendarDate||(calendarMonth.value===today.slice(0,7)?today:calendarMonth.value+'-01')):today;
  const endpoint='/api/cash-calendar/transfers'+(existing?'/'+encodeURIComponent(existing.id):'');
  const authorize=()=>{if(!current())throw Error('The owner view changed. Reopen the transfer to continue.');};
  calendarTransferEditor.open({
   existing,setDate,date,profile:signedInUser.name,owner:activeOwnerName()||signedInUser.name,options:cashCalendarData,
   close:()=>calendarTransferEditor.close(),
   async save(payload){
    authorize();
    if(existing)await put(endpoint,payload);
    else await post(endpoint,payload);
    if(!current())return;
    if(payload.date){calendarMonth.value=payload.date.slice(0,7);selectedCalendarDate=payload.date;}
    await refreshAfterCalendarTransfer();
   },
   async cancel(){
    authorize();
    await post(endpoint+'/cancel',{});
    if(current())await refreshAfterCalendarTransfer();
   },
  });
 }catch(error){if(current())calendarStatus.textContent=error.message;}
}
const calendarText=value=>String(value).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[;,]/g,'\\$&');
function foldCalendarLine(line){
 const encoder=new TextEncoder();
 let result='',bytes=0;
 for(const character of line){
  const size=encoder.encode(character).length;
  if(bytes+size>75){result+='\r\n ';bytes=1;}
  result+=character;
  bytes+=size;
 }
 return result;
}
exportCashCalendar.onclick=()=>{
 if(!cashCalendarData?.events.length)return;
 const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Pulse//Cash Calendar//EN','CALSCALE:GREGORIAN'];
 for(const [index,event] of cashCalendarData.events.entries()){
  const date=event.date.replace(/-/g,'');
  lines.push('BEGIN:VEVENT',
   `UID:${calendarMonth.value}-${index}-${stamp}@pulse-calendar`,
   'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+date,
   'SUMMARY:'+calendarText(event.label),
   'DESCRIPTION:'+calendarText(event.kind),
   'END:VEVENT');
 }
 lines.push('END:VCALENDAR','');
 const url=URL.createObjectURL(new Blob([lines.map(foldCalendarLine).join('\r\n')],{type:'text/calendar;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=url;
 link.download=`pulse-calendar-${calendarMonth.value}.ics`;
 document.body.append(link);
 link.click();
 link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
};
