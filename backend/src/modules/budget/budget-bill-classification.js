'use strict';
// Budget-only labels: bank amounts, categories and ownership remain untouched.
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function classify(db){const bills=(db.bills||[]).filter(b=>!['paused','cancelled'].includes(b.status)&&b.category),categories=new Set(bills.map(b=>b.category));return {...db,budgetBillCategories:[...categories],transactions:(db.transactions||[]).map(t=>{if(t.pending||t.hidden||!(t.amount<0))return t;const confirmed=(db.billPayments||[]).filter(p=>p.transactionId===t.id&&p.source==='transaction-match').map(p=>p.billId),names=[t.merchant,t.displayName,t.originalName,t.originalStatement].map(norm);const candidates=bills.filter(b=>{if(confirmed.includes(b.id))return true;if(b.person&&b.person!==t.person)return false;
 if(b.kind==='variable'&&b.paymentMethod==='chexy'&&t.splits?.length===2&&
    require('../accounts/account-ledger').belongsToAccount(t,db.accounts.find(a=>a.id===b.payFromAccountId)||{})&&
    names.some(n=>n.includes('chexy'))&&t.splits[0].category===b.category&&t.splits[0].person===b.person&&
    t.splits[1].category==='Financial Fees'&&t.splits[1].person===b.person&&
    Math.round(-t.splits[0].amount*b.processingFeePercent)===Math.round(-t.splits[1].amount*100)&&
    require('../bills/settlements').isOccurrence(b,t.date))return true;const expected=require('../bills/cost')(b);if(Math.abs(Math.round(expected*100)+Math.round(t.amount*100))>1)return false;const target=norm(b.matchMerchant||b.detectionKey?.split('|')[0]||b.name);return names.some(n=>target.length>=3&&(n.includes(target)||target.includes(n)&&n.length>=6))||b.paymentMethod==='chexy'&&names.some(n=>n.includes('chexy'));});const bill=candidates.length===1?candidates[0]:null;const kind=bill?(!['monthly','weekly','biweekly'].includes(bill.frequency||'monthly')?'Non-monthly':'Fixed'):'Flexible';return {...t,budgetPlanGroup:kind,...(bill?{budgetBillId:bill.id,verifiedBill:confirmed.includes(bill.id)||bill.kind==='variable'&&bill.paymentMethod==='chexy'&&!!t.splits?.length}:{})};})};}
module.exports={classify};
