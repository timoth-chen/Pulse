'use strict';

const { categoryInfo, financialSummary, flowKind } = require('../categories/categories');

function summarise(db, list, resolvedPerson, round, options = {}){
 const normalized=list.map(t=>({...t,person:resolvedPerson(t),splits:t.splits?.map(s=>({...s,person:s.person||resolvedPerson(t)}))}));const summary=financialSummary(normalized,db.categories,options);
 const byAccount=new Map();for(const t of list)if(!t.hidden&&!t.pending&&flowKind(t,db.categories)!=='transfer')byAccount.set(t.account||'No account',(byAccount.get(t.account||'No account')||0)+Math.abs(t.amount));
 return {...summary,byCategory:summary.byCategory.map(c=>({...c,color:categoryInfo(c.label,db.categories).color})),count:list.length,byAccount:[...byAccount].map(([label,total])=>({label,total:round(total)})).sort((a,b)=>b.total-a.total),largest:list.filter(t=>!t.pending&&!t.hidden&&flowKind(t,db.categories)==='expense').sort((a,b)=>a.amount-b.amount).slice(0,5)};
}

function registerSummaryRoutes(app, { requireAuth, getDb, readDb, readFinancialDb, summarise, isTransferTx, round, todayStr }) {
  app.get('/api/summary-reconciliation',requireAuth,(req,res)=>{
    const view=readDb(req),db=getDb(),included=summarise(view.transactions,{includePending:true});const imports=db.transactionImports.filter(i=>i.status==='committed'),source=[...imports].reverse().find(i=>i.format==='monarch'||!i.format&&/transactions.*csv$/i.test(i.filename))||imports.at(-1);const rows=(source?.rows||[]).filter(r=>!r.error&&(!req.query.scopeOwner||r.transaction.person===req.query.scopeOwner)).map(r=>({...r.original,person:r.transaction.person}));const excluded=(source?.rows||[]).filter(r=>r.excluded&&(!req.query.scopeOwner||r.transaction.person===req.query.scopeOwner));res.json({current:{count:view.transactions.length,posted:summarise(view.transactions),includingPending:included},source:{filename:source?.filename||'',count:rows.length,summary:summarise(rows,{includePending:true}),excludedRows:excluded.length,lastDate:rows.reduce((d,t)=>t.date>d?t.date:d,'')},explanation:'Expense-category refunds reduce spending. Income-category reversals reduce income. Transfers are excluded. Pending entries are optional. Account exclusions remain in force.'});
  });

  // Backwards-compatible monthly summary (v1)
  app.get('/api/summary', requireAuth, (req, res) => {
    const view=readFinancialDb(req);
    const months = [...new Set(view.transactions.map(t => t.date.slice(0, 7)))].sort();
    const month = req.query.month || months[months.length - 1] || todayStr().slice(0, 7);
    const s = summarise(view.transactions.filter(t => t.date.startsWith(month)));
    res.json({ month, availableMonths: months, ...s,
      byCategory: s.byCategory.map(c => ({ category: c.label, total: c.total })),
      topMerchants: (() => { const m = {}; view.transactions.filter(t => t.date.startsWith(month) && !isTransferTx(t)&&!t.pending&&!t.hidden && t.amount < 0)
        .forEach(t => { m[t.merchant] = (m[t.merchant] || 0) + Math.abs(t.amount); });
        return Object.entries(m).map(([merchant, total]) => ({ merchant, total: round(total) })).sort((a, b) => b.total - a.total).slice(0, 8); })() });
  });
}

module.exports = { registerSummaryRoutes, summarise };
