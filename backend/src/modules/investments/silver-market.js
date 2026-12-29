'use strict';
const model=require('./other-investments');const URL='https://www.kitco.com/price/silver-price-cad';
function parseQuote(html,{now=new Date()}={}){const m=String(html).match(/current price of silver in Canada is C\$([\d,]+(?:\.\d+)?) per ounce,\s*as of\s*<time\s+dateTime="([^"]+)"/i);if(!m)throw Error('The CAD silver spot quote could not be read.');const priceCADPerOz=Number(m[1].replace(/,/g,'')),time=Date.parse(m[2]);if(!Number.isFinite(priceCADPerOz)||priceCADPerOz<=0||priceCADPerOz>1000000||!Number.isFinite(time)||time>now.getTime()+300000||now.getTime()-time>7*86400000)throw Error('The silver quote is invalid or out of date.');return {priceCADPerOz,quotedAt:new Date(time).toISOString(),source:'Kitco · CAD silver spot bid',url:URL};}
const localDay = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'});
function matchesCapture(asset, capture, point) {
 const {quote,checkedDate,quantity,weightTroyOzPerUnit,valuationDate}=capture;
 if (!quote || !Number.isFinite(Date.parse(quote.quotedAt)) || !Number.isFinite(quote.priceCADPerOz) ||
     quote.priceCADPerOz<=0 || quote.source!=='Kitco · CAD silver spot bid' ||
     !Number.isInteger(quantity) || quantity<=0 || !Number.isFinite(weightTroyOzPerUnit) || weightTroyOzPerUnit<=0 ||
     checkedDate!==point.date || localDay.format(new Date(quote.quotedAt))!==valuationDate ||
     Date.parse(checkedDate)-Date.parse(valuationDate)!==86400000 ||
     model.round(quantity*weightTroyOzPerUnit*quote.priceCADPerOz)!==point.amount ||
     asset.valuations?.some(row=>row.date===checkedDate)) return false;
 const values=asset.valuations?.filter(row=>row.date===valuationDate);
 return values?.length===1 && values[0].source===quote.source && values[0].valueCAD===point.amount;
}
function remember(asset, db, capture) {
 const {checkedDate, valuationDate, quote, quantity, weightTroyOzPerUnit}=capture;
 const account=db.accounts.find(a=>a.id===asset.accountId);
 if(!account || account.source!=='other-investment' || account.person!==asset.person ||
    quantity!==asset.quantity || weightTroyOzPerUnit!==asset.weightTroyOzPerUnit ||
    quote?.url!==URL || checkedDate>=account.balanceAsOf) return false;
 const {historyDate}=require('../accounts/overview');
 const points=(db.balanceHistory||[]).filter(h=>h.key==='account:'+account.id&&!h.deleted&&historyDate(h)===checkedDate);
 if(points.length!==1 || points[0].person!==asset.person ||
    !matchesCapture(asset,capture,{date:checkedDate,amount:points[0].balanceCents/100}) ||
    Date.parse(quote.quotedAt)>Date.parse(points[0].at)) return false;
 const saved=asset.spotCaptures||=[];
 const previous=saved.find(entry=>entry.checkedDate===checkedDate);
 if(previous) return previous.quote.quotedAt===quote.quotedAt && previous.quote.priceCADPerOz===quote.priceCADPerOz;
 saved.push({checkedDate,valuationDate,quantity,weightTroyOzPerUnit,
  quote:{source:quote.source,url:URL,quotedAt:quote.quotedAt,priceCADPerOz:quote.priceCADPerOz}});
 return true;
}
async function refresh(db,{id,now=new Date(),force=false,fetchText=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{Accept:'text/html'}});if(!r.ok)throw Error('Silver price source returned '+r.status);return r.text();}}={}){const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),records=(db.otherInvestments||[]).filter(r=>r.kind==='silver'&&r.autoSpot),messages=[];if(!records.length)return {updated:0,messages};let quote=null,updated=0;for(const r of records){if(!Number.isFinite(r.weightTroyOzPerUnit)||r.weightTroyOzPerUnit<=0){messages.push(r.name+': Fine silver weight per coin is needed.');continue;}if(!force&&r.spotCheckedDate===today)continue;try{if(!quote)quote=parseQuote(await fetchText(URL),{now});const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(quote.quotedAt)),value=model.round(r.quantity*r.weightTroyOzPerUnit*quote.priceCADPerOz);const prior={quote:r.spotQuote,checkedDate:r.spotCheckedDate,valuationDate:r.valuationDate,quantity:r.quantity,weightTroyOzPerUnit:r.weightTroyOzPerUnit};
model.upsert(db,{marketValueCAD:value,valuationDate:date,valuationSource:quote.source,autoSpot:true},{existing:r,id});if(prior.quote)remember(r,db,prior);r.spotQuote=quote;r.spotCheckedDate=today;updated++;}catch(e){messages.push(r.name+': '+e.message+' Previous value retained.');}}return {updated,messages};}
module.exports={parseQuote,refresh,remember,matchesCapture};
