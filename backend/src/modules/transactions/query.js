'use strict';
function projectCategories(rows,values){return rows.flatMap(t=>{if(!t.splits?.length)return values.includes(t.category)?[t]:[];const splits=t.splits.filter(s=>values.includes(s.category));return splits.length?[{...t,bankAmount:t.bankAmount??t.amount,amount:Math.round(splits.reduce((n,s)=>n+s.amount,0)*100)/100,splits,scopePartial:t.scopePartial||splits.length!==t.splits.length}]:[];});}
function tagsOf(row) {
 return String(row.tags||'').split(/[,;]/).map(value=>value.trim()).filter(Boolean);
}
function tagCatalog(rows) {
 return [...new Set(rows.flatMap(row=>[row,...(row.splits||[])].flatMap(tagsOf)))].sort((a,b)=>a.localeCompare(b));
}
function projectTags(rows,values) {
 const keys=new Set(values.map(value=>value.toLocaleLowerCase('en-CA')));
 const has=row=>tagsOf(row).some(value=>keys.has(value.toLocaleLowerCase('en-CA')));
 return rows.flatMap(row=>{
  if(has(row))return [row];
  const splits=(row.splits||[]).filter(has);
  if(!splits.length)return [];
  const amount=splits.reduce((sum,part)=>sum+Math.round(part.amount*100),0)/100;
  return [{...row,bankAmount:row.bankAmount??row.amount,amount,splits,scopePartial:row.scopePartial||splits.length!==row.splits.length}];
 });
}
function filterTransactions(rows,q={},catalog=[]){let list=rows;if(q.status==='pending')list=list.filter(t=>t.pending);if(q.status==='posted')list=list.filter(t=>!t.pending);if(q.status==='hidden')list=list.filter(t=>t.hidden);if(q.chartFrom)list=list.filter(t=>t.date>=q.chartFrom);if(q.chartTo)list=list.filter(t=>t.date<=q.chartTo);if(q.from)list=list.filter(t=>t.date>=q.from);if(q.to)list=list.filter(t=>t.date<=q.to);if(q.month)list=list.filter(t=>t.date.startsWith(q.month));if(q.categoryGroup)list=projectCategories(list,catalog.filter(c=>c.group===q.categoryGroup&&c.type==='expense').map(c=>c.name));if(q.category)list=projectCategories(list,[q.category]);if(q.merchant)list=list.filter(t=>(t.displayName||t.merchant)===q.merchant);if(q.account)list=list.filter(t=>t.account===q.account);if(q.person)list=projectOwners(list,[q.person]);if(q.q)list=list.filter(t=>[t.displayName,t.merchant,t.notes,t.account,t.category,t.originalStatement,t.tags].join(' ').toLowerCase().includes(String(q.q).toLowerCase()));for(const [key,compare]of [['minAmount',(a,b)=>a>=b],['maxAmount',(a,b)=>a<=b]])if(q[key]!==undefined&&q[key]!==''&&Number.isFinite(Number(q[key])))list=list.filter(t=>compare(Math.abs(t.amount),Number(q[key])));if(q.review==='needs-review')list=list.filter(t=>!t.reviewed&&(t.reviewRequired||t.reviewAssignee));if(q.review==='reviewed')list=list.filter(t=>t.reviewed===true);if(q.facets){let f;try{f=JSON.parse(q.facets);}catch{throw Error('Invalid transaction filters.');}const keys=['categories','merchants','accounts','owners','tags','goals'];if(!f||Array.isArray(f)||Object.keys(f).some(k=>!keys.includes(k))||Object.values(f).some(v=>!Array.isArray(v)||v.length>200||v.some(x=>typeof x!=='string')))throw Error('Invalid transaction filters.');for(const key of keys){const values=f[key]||[];if(!values.length)continue;if(key==='categories')list=projectCategories(list,values);else if(key==='owners')list=projectOwners(list,values);else if(key==='tags')list=projectTags(list,values);else list=list.filter(t=>key==='merchants'?values.includes(t.displayName||t.merchant):key==='accounts'?values.includes(t.account):values.includes(t.goalId));}}return list;}
module.exports={filterTransactions,projectCategories,tagCatalog};

function projectOwners(rows,values){return rows.flatMap(t=>{if(!t.splits?.length)return values.includes(t.personResolved||t.person)?[t]:[];const splits=t.splits.filter(s=>values.includes(s.person||t.personResolved||t.person));return splits.length?[{...t,bankAmount:t.bankAmount??t.amount,amount:Math.round(splits.reduce((n,s)=>n+s.amount,0)*100)/100,splits,personResolved:[...new Set(splits.map(s=>s.person||t.personResolved||t.person))].join(', '),scopePartial:t.scopePartial||splits.length!==t.splits.length}]:[];});}
