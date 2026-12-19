'use strict';
const {expand,flowKind,categoryInfo,categoryDisplay}=require('../../../../lib/categories');
const round=n=>Math.round(n*100)/100;
function periodKey(date,period){return period==='yearly'?date.slice(0,4):period==='quarterly'?date.slice(0,4)+'-Q'+Math.ceil(Number(date.slice(5,7))/3):date.slice(0,7);}
function cashFlow(db,{period='monthly',selected='',grouping='category',from='',to='',account=''}={}){if(!['monthly','quarterly','yearly'].includes(period)||!['category','group','merchant'].includes(grouping))throw Error('Choose a valid period and grouping.');const rows=expand(db.transactions.filter(t=>!t.pending&&!t.hidden&&(!from||t.date>=from)&&(!to||t.date<=to)&&(!account||t.account===account))).filter(t=>flowKind(t,db.categories)!=='transfer'),map=new Map();for(const t of rows){const key=periodKey(t.date,period),p=map.get(key)||{key,incomeCents:0,spendingCents:0,count:0};if(flowKind(t,db.categories)==='income')p.incomeCents+=Math.round(t.amount*100);else p.spendingCents-=Math.round(t.amount*100);p.count++;map.set(key,p);}if(map.size){const keys=[...map.keys()].sort(),first=rows.map(t=>t.date).sort()[0],last=rows.map(t=>t.date).sort().at(-1);let d=first.slice(0,7)+'-01';for(let n=0;d<=last&&n<1200;n++){const key=periodKey(d,period);if(!map.has(key))map.set(key,{key,incomeCents:0,spendingCents:0,count:0});const next=new Date(d+'T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);d=next.toISOString().slice(0,10);}}const timeline=[...map.values()].sort((a,b)=>a.key.localeCompare(b.key)).map(p=>({key:p.key,income:p.incomeCents/100,spending:p.spendingCents/100,net:(p.incomeCents-p.spendingCents)/100,count:p.count}));const current=timeline.find(p=>p.key===selected)||timeline.at(-1)||{key:'',income:0,spending:0,net:0,count:0},income=new Map(),expense=new Map();for(const t of rows.filter(t=>periodKey(t.date,period)===current.key)){const kind=flowKind(t,db.categories),info=categoryInfo(t.category,db.categories),label=grouping==='group'?info.group:grouping==='merchant'?(t.displayName||t.merchant):t.category,m=kind==='income'?income:expense,prior=m.get(label)||{label,color:grouping==='group'?info.groupColor:grouping==='category'?info.identityColor:undefined,icon:grouping==='category'?info.icon:'',identity:grouping!=='merchant'?categoryDisplay(info,grouping==='group'):undefined};addBreakdownAmount(prior,t.amount,kind);m.set(label,prior);}return {period,grouping,timeline,selected:{...current,savingsRate:current.income>0?round(current.net/current.income*100):null},income:breakdownRows(income),expense:breakdownRows(expense),accounts:db.accounts.map(a=>({id:a.id,name:a.name})),coverage:'Based on imported posted transactions only. Empty periods mean no imported activity, not verified zero spending.'};}
function addBreakdownAmount(row, amount, kind) {
  const cents = Math.round(amount * 100) * (kind === 'income' ? 1 : -1);
  row.grossCents = (row.grossCents || 0) + Math.max(cents, 0);
  row.creditCents = (row.creditCents || 0) + Math.max(-cents, 0);
}
function breakdownRows(map) {
  return [...map.values()].map(({grossCents, creditCents, ...row}) => ({
    ...row,
    gross: grossCents / 100,
    adjustments: creditCents / 100,
    total: (grossCents - creditCents) / 100,
  })).sort((a,b) => b.total - a.total);
}
module.exports={cashFlow,periodKey,addBreakdownAmount,breakdownRows};
