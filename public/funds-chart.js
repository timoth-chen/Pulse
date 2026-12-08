/* Cash Outlook presentation. All balances and event ordering come from the forecast API. */
function fundsChartData(forecast,compare){
 const original=new Map((compare?forecast.baseline.timeline:forecast.timeline).map(row=>[row.date,row]));
 const rows=[...forecast.timeline].sort((a,b)=>a.date.localeCompare(b.date));
 if(original.size!==rows.length||new Set(rows.map(row=>row.date)).size!==rows.length||
    rows.some(row=>!original.has(row.date)))throw Error('Forecast timelines do not cover the same dates.');
 const impacts=new Map();
 if(compare)for(const purchase of forecast.purchaseImpacts||[]){
  for(const flow of purchase.cashFlows||(purchase.date?[{date:purchase.date,amount:purchase.cashAmount??purchase.amount}]:[])){
   if(!flow.amount)continue;
   if(!impacts.has(flow.date))impacts.set(flow.date,[]);
   impacts.get(flow.date).push({...purchase,amount:flow.amount});
  }
 }
 return rows.map(row=>{
  const baseline=original.get(row.date).balance;
  return {...row,baseline,time:Date.parse(row.date+'T00:00:00Z'),
   difference:(Math.round(row.balance*100)-Math.round(baseline*100))/100,
   impacts:impacts.get(row.date)||[]};
 });
}
if(typeof module==='object')module.exports={fundsChartData};

let cashOutlookLibrary;
function loadCashOutlookLibrary(){
 if(!cashOutlookLibrary)cashOutlookLibrary=import('/dashboard-assets/charts.js').catch(error=>{
  cashOutlookLibrary=null;
  throw error;
 });
 return cashOutlookLibrary;
}

const forecastDateFormat=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const forecastDateLabel=date=>date?forecastDateFormat.format(new Date(date+'T00:00:00Z')):'';
function fundsChart(forecast){
 return '<div class="cash-outlook-chart" tabindex="0" role="slider" aria-label="Forecast date. Use arrow keys for days or Page Up and Page Down for purchases" aria-valuemin="1" aria-valuenow="1" aria-valuemax="'+forecast.timeline.length+'"></div>';
}

function fundsTooltip(row,compare){
 const item=(label,amount)=>`<div><span>${esc(label)}</span><strong>${money(amount)}</strong></div>`;
 return `<div class="cash-outlook-tooltip" role="tooltip"><b>${esc(forecastDateLabel(row.date))}</b>
  ${item('Current plan',row.baseline)}
  ${compare?item('With purchases',row.balance)+item('Difference',row.difference):''}
  ${row.impacts.length?`<section>${row.impacts.map(impact=>item((impact.account||'Purchase')+' · purchase impact',-impact.amount)).join('')}</section>`:''}
  ${row.events.length?`<section>${row.events.map(event=>item(event.kind==='Card payment'?event.label.replace(' · full statement payment','')+' · estimated statement payment':event.label,event.amount)).join('')}</section>`:''}
 </div>`;
}

function fundsChartOptions(element,forecast,rows,compare){
 const styles=getComputedStyle(element),token=name=>styles.getPropertyValue(name).trim();
 const indigo=token('--accent'),amber=token('--cash-outlook-amber'),muted=token('--text-2'),surface=token('--surface-elevated');
 const narrow=element.clientWidth<540;
 const formatDate=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
 const compact=new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',currencyDisplay:'narrowSymbol',notation:'compact',maximumFractionDigits:1});
 const byTime=new Map(rows.map(row=>[row.time,row]));
 const markerRows=rows.filter(row=>row.impacts.length);
 const baseline='Current plan',scenario='With purchases',impact='Purchase impact';
 const firstDifference=rows.findIndex(row=>row.difference!==0);
 const reference=(value,name,color)=>({name,yAxis:value,lineStyle:{color},label:{show:false}});
 const line=(name,color,data,type='solid')=>({name,type:'line',step:'end',showSymbol:false,symbol:'none',
  emphasis:{disabled:true},lineStyle:{color,width:2.5,type},itemStyle:{color},data});
 const zero='Zero balance';
 const series=[{
  ...line(baseline,indigo,rows.map(row=>[row.time,row.baseline])),
  markLine:{silent:true,symbol:'none',lineStyle:{type:'dashed',width:1},
   data:forecast.buffer>0?[{...reference(forecast.buffer,'Cash buffer',token('--close')),label:{show:!narrow,formatter:'Cash buffer',position:'insideEndTop',color:muted,fontSize:10}}]:[]}
 },{...line(zero,token('--danger'),[[rows[0].time,0],[rows.at(-1).time,0]],'dashed'),lineStyle:{color:token('--danger'),type:'dashed',width:1},silent:true,tooltip:{show:false}}];
 if(compare&&firstDifference>=0){
  const shading={type:'line',step:'end',showSymbol:false,silent:true,stack:'purchase-gap',stackStrategy:'all',
   lineStyle:{opacity:0},tooltip:{show:false},emphasis:{disabled:true},z:1};
  series.push(
   {...shading,data:rows.map(row=>[row.time,row.balance])},
   {...shading,areaStyle:{color:amber,opacity:.10},data:rows.map(row=>[row.time,-row.difference])}
  );
  series.push(line(scenario,amber,rows.map((row,index)=>[row.time,index>=firstDifference-1?row.balance:null]),'dashed'));
 }
 if(markerRows.length)series.push({name:impact,type:'scatter',symbol:'diamond',symbolSize:15,z:12,
  itemStyle:{color:amber,opacity:1,borderColor:surface,borderWidth:1.5},
  markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:amber,type:'dashed',width:1},
   data:markerRows.map(row=>[{coord:[row.time,0]},{coord:[row.time,row.balance]}])},
  data:markerRows.map(row=>[row.time,row.balance])});

 return {
  useUTC:true,animation:false,textStyle:{fontFamily:styles.fontFamily,color:muted},
  aria:{enabled:false},
  grid:{left:narrow?58:72,right:narrow?18:32,top:narrow?58:44,bottom:30},
  legend:{top:3,left:12,selectedMode:false,textStyle:{color:muted,fontSize:12},
   data:[{name:baseline,icon:'path://M0 0h24v2H0z',symbolKeepAspect:true},
    ...(series.some(row=>row.name===scenario)?[{name:scenario,icon:'path://M0 0h6v2H0zM9 0h6v2H9zM18 0h6v2h-6z',symbolKeepAspect:true}]:[]),
    ...(markerRows.length?[{name:impact,icon:'diamond'}]:[]),
    {name:zero,icon:'path://M0 0h5v1H0zM9 0h5v1H9zM18 0h5v1h-5z',symbolKeepAspect:true}]},
  xAxis:{type:'time',min:rows[0].time,max:rows.at(-1).time,splitNumber:narrow?3:7,
   axisLabel:{hideOverlap:true,color:muted,formatter:value=>formatDate.format(value)},
   axisLine:{lineStyle:{color:token('--border-strong')}},axisTick:{show:false}},
  yAxis:{type:'value',scale:false,max:(forecast.buffer||0)>Math.max(0,...rows.flatMap(row=>[row.balance,row.baseline]))?forecast.buffer:undefined,splitNumber:4,
   axisLabel:{color:muted,formatter:value=>Math.abs(value)>=1000?compact.format(value):money(value)},
   splitLine:{lineStyle:{color:token('--border')}}},
  tooltip:{trigger:'axis',triggerOn:'mousemove|click',confine:true,transitionDuration:0,
   extraCssText:'box-shadow:0 4px 14px #0003',
   backgroundColor:surface,borderColor:token('--border'),textStyle:{color:token('--text-1'),fontSize:12},
   axisPointer:{type:'line',snap:true,lineStyle:{color:token('--text-3'),type:'dashed'}},
   formatter:params=>{const row=byTime.get(Number(params[0]?.value?.[0]));return row?fundsTooltip(row,compare):'';}},
  series
 };
}

async function bindFundsChart(host,forecast,compare=false){
 const element=host.querySelector('.cash-outlook-chart');
 if(!element)return;
 try{
  const rows=fundsChartData(forecast,compare);
  const library=await loadCashOutlookLibrary();
  if(!element.isConnected)return;
  const chart=library.init(element,null,{renderer:'svg'});
  const impactDays=rows.flatMap((row,index)=>row.impacts.length?[index]:[]);
  let narrow,selected=0;
  const render=()=>{
   narrow=element.clientWidth<540;
   chart.setOption(fundsChartOptions(element,forecast,rows,compare),true);
   element.setAttribute('role','slider');
  };
  const resize=new ResizeObserver(()=>{
   chart.resize();
   if(narrow!==(element.clientWidth<540))render();
  });
  const theme=new MutationObserver(render);
  const removal=new MutationObserver(()=>{
   if(element.isConnected)return;
   removal.disconnect();resize.disconnect();theme.disconnect();chart.dispose();
  });
  render();
  resize.observe(element);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  removal.observe(host,{childList:true,subtree:true});
  const select=index=>{
   selected=Math.max(0,Math.min(rows.length-1,index));
   const row=rows[selected],point=chart.convertToPixel({gridIndex:0},[row.time,row.baseline]);
   element.setAttribute('aria-valuenow',String(selected+1));
   element.setAttribute('aria-valuetext',forecastDateLabel(row.date)+', current plan '+money(row.baseline)+
    (compare?', with purchases '+money(row.balance)+', difference '+money(row.difference):'')+
    (row.impacts.length?', '+row.impacts.map(impact=>(impact.account||'Purchase')+' '+money(-impact.amount)).join(', '):''));
   chart.dispatchAction({type:'updateAxisPointer',x:point[0],y:point[1]});
   chart.dispatchAction({type:'showTip',seriesIndex:0,dataIndex:selected});
  };
  element.onfocus=()=>{if(element.matches(':focus-visible'))select(selected);};
  element.onblur=()=>chart.dispatchAction({type:'hideTip'});
  chart.on('click',{seriesName:'Purchase impact'},event=>{
   const index=rows.findIndex(row=>row.time===event.value[0]);
   if(index>=0)select(index);
  });
  element.onkeydown=event=>{
   if(event.key==='Escape'){chart.dispatchAction({type:'hideTip'});return;}
   const index={
    ArrowLeft:selected-1,ArrowDown:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,
    Home:0,End:rows.length-1,
    PageUp:impactDays.findLast(day=>day<selected),
    PageDown:impactDays.find(day=>day>selected),
   }[event.key];
   if(index===undefined)return;
   event.preventDefault();select(index);
  };
 }catch(error){
  element.removeAttribute('role');element.removeAttribute('tabindex');element.textContent=error.message;
 }
}
