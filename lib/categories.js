'use strict';
const {existsSync}=require('node:fs');
const compiledIdentity=require('node:path').join(__dirname,'../backend/dist/modules/categories/identity.cjs');
const {categoryIdentity,defaultCategoryKey,parentIdentity,colourEmoji}=existsSync(compiledIdentity)
  ? require(compiledIdentity)
  : require('../backend/src/modules/categories/identity.cts');
const income=new Set(['Paychecks','Other Income','Tax Return','Interest','Cashback','Income','Salary']);
const groups={
 'Food & drink':['Groceries','Restaurants & Eating out','Coffee Shops','Drinks','Desserts'],
 'Home':['Rent','Utilities','Home Improvement','Furniture & Housewares','Internet & Streaming','Phone'],
 'Transport':['Auto Payment','Auto Maintenance','Gas','Parking & Tolls','Public Transit','Taxi & Ride Shares','Biking'],
 'Shopping':['Shopping','Clothing','Electronics'],
 'Health & wellbeing':['Healthcare','Medical','Fitness','Personal Care'],
 'Lifestyle':['Entertainment & Recreation','Subscriptions','Travel & Vacation','Activaties','Personal','Pets','Gifts','Lottery'],
 'Financial':['Financial Fees','Financial & Legal Services','Insurance','Taxes','Government & Legal','Loan Repayment','Student Loans'],
 'Learning & work':['Education','Personal Development','Work Expenses'],
 'Other':['Uncategorized','Miscellaneous','Cash & ATM']
};
const categorySymbols={'Coffee Shops':'☕','Groceries':'🥑','Restaurants & Eating out':'🍽','Drinks':'🥤','Desserts':'🍰','Rent':'🏠','Utilities':'💡','Auto Payment':'🚗','Auto Maintenance':'🔧','Gas':'⛽','Public Transit':'🚇','Taxi & Ride Shares':'🚕','Parking & Tolls':'🅿','Shopping':'🛍','Clothing':'👕','Electronics':'💻','Healthcare':'🩺','Medical':'💊','Fitness':'🏋','Personal Care':'🧴','Subscriptions':'🔁','Travel & Vacation':'✈','Financial Fees':'％','Student Loans':'🎓','Loan Repayment':'🏦','Paychecks':'💼','Other Income':'↗','Tax Return':'🧾','Taxes':'🧾','Credit Card Payment':'💳','Transfer':'↔','Reimbursement':'🤝','Interest':'％','Cashback':'🪙','Pets':'🐾','Gifts':'🎁','Phone':'📱','Internet & Streaming':'📡','Education':'📚','Entertainment & Recreation':'🎟','Balance Adjustments':'⚖','Uncategorized':'◇','Furniture & Housewares':'🛋','Home Improvement':'🛠'};
const categorySymbolKeys = new Map(Object.entries(categorySymbols).map(([name, icon]) => [defaultCategoryKey(name), icon]));
function categoryVisual(name){let hash=2166136261;for(const c of name||'')hash=Math.imul(hash^c.charCodeAt(0),16777619);return {icon:categorySymbols[name]||'◈',hue:Math.abs(hash)%360};}
const defaultGroups = new Map(Object.entries(groups).flatMap(([group, items]) => items.map(name => [name.toLowerCase(), group])));
function categoryType(name, settings) {
  return settings.find(category => category.name === name)?.type || (income.has(name) ? 'income' : /transfer|credit card payment|balance adjustment|^reimbursement$|^partner repayment$/i.test(name) ||
    name?.toLowerCase() === 'payment' ? 'transfer' : 'expense');
}
function categoryInfo(name, settings = []) {
  const saved = settings.find(category => category.name === name);
  const type = categoryType(name, settings);
  const group = saved?.group || (type === 'income' ? 'Income' : type === 'transfer' ? 'Transfers' : defaultGroups.get(String(name).toLowerCase()) || 'Other');
  const visual = categoryVisual(name);
  const bare = icon => icon.trim().replace(/[\uFE0E\uFE0F]/g, '');
  const legacyIcon = typeof saved?.icon === 'string' ? bare(saved.icon) : '';
  const defaultSymbols = [name, ...(saved?.previousNames || [])].map(label =>
    categorySymbolKeys.get(defaultCategoryKey(String(label))));
  const legacyCustom = legacyIcon && ![bare(visual.icon), '◈', '◇', ...defaultSymbols].includes(legacyIcon) ? saved.icon : undefined;
  const customIcon = saved?.lucideIcon ? `lucide:${saved.lucideIcon}` : legacyCustom;
  const identity = categoryIdentity(name || 'Uncategorized', group, settings, saved, legacyCustom);
  return { ...visual, ...saved, ...identity, name, type, group, color: identity.groupColor, customIcon };
}
function categoryDisplay(info, parent = false) {
  if (parent) return {
    id: info.groupId,
    name: info.group,
    resolvedEmoji: info.groupEmoji,
    defaultEmoji: info.defaultGroupEmoji,
    identityColor: info.groupColor,
    iconName: info.groupIcon,
    defaultIconName: info.defaultGroupIcon,
  };
  const { id, name, identityColor, customIcon, iconName, defaultIconName, groupIcon, defaultGroupIcon } = info;
  return { id, name, identityColor, customIcon, iconName, defaultIconName, groupIcon, defaultGroupIcon,
    resolvedEmoji: info.resolvedEmoji, defaultEmoji: info.defaultEmoji };
}
function categoryCatalog(db){const names=new Set([...Object.values(groups).flat(),...income,...(db.categories||[]).map(c=>c.name),...db.transactions.flatMap(t=>[t.category,...(t.splits||[]).map(s=>s.category)]).filter(Boolean)]);const retired=new Set((db.categories||[]).flatMap(c=>c.previousNames||[]));return [...names].filter(n=>!retired.has(n)&&!(db.categories||[]).some(c=>c.name===n&&(c.deleted||c.isParent))).map(n=>categoryInfo(n,db.categories)).sort((a,b)=>a.group.localeCompare(b.group)||a.name.localeCompare(b.name));}
function flowKind(t,settings=[]){if(t.scopeReimbursement||t.sharedContribution||t.settlement&&!t.settlement.recognizeExpense)return 'transfer';if(t.manualTransfer===true)return 'transfer';const type=categoryType(t.category||'Uncategorized',settings);if(t.manualTransfer===false&&type==='transfer')return t.amount>=0?'income':'expense';return type;}
function expand(list){return list.flatMap(t=>t.splits?.length?t.splits.map(s=>({...t,...s,...(s.merchant?{displayName:s.merchant}:{}),splits:undefined})):t);}
function financialSummary(list,settings=[],{includePending=false}={}){
 const cents=n=>Math.round(Number(n||0)*100),sum=rows=>rows.reduce((n,t)=>n+cents(t.amount),0),eligible=expand(list.filter(t=>!t.hidden&&(includePending||!t.pending))),inc=eligible.filter(t=>flowKind(t,settings)==='income'),exp=eligible.filter(t=>flowKind(t,settings)==='expense');
 const incomeCents=sum(inc),spendingCents=-sum(exp),refunds=exp.filter(t=>t.amount>0).reduce((n,t)=>n+cents(t.amount),0);const group=(rows,key,sign)=>{const m=new Map();for(const t of rows){const label=t[key]||'Uncategorized';m.set(label,(m.get(label)||0)+sign*cents(t.amount));}return [...m].map(([label,n])=>({label,total:n/100})).sort((a,b)=>b.total-a.total);};
 return {income:incomeCents/100,spending:(spendingCents||0)/100,net:(incomeCents-spendingCents)/100,expenseRefunds:refunds/100,byCategory:group(exp,'category',-1),incomeByPerson:group(inc,'person',1),spendingByPerson:group(exp,'person',-1),transfersExcluded:expand(list).filter(t=>flowKind(t,settings)==='transfer').length,pendingExcluded:includePending?0:list.filter(t=>t.pending).length,hiddenExcluded:list.filter(t=>t.hidden).length,savingsRate:incomeCents>0?Math.round((incomeCents-spendingCents)/incomeCents*100):0};
}
module.exports={categoryInfo,categoryCatalog,categoryDisplay,financialSummary,flowKind,expand,parentIdentity,colourEmoji};
