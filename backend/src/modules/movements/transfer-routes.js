'use strict';

const { claimBalance, linkTransfer, validDate: validMovementDate } = require('./money-movements');

// ---------- transfers: between accounts, and between partners ----------
// A transfer is NOT income or spending — it never touches dashboard totals.
// kind 'account': money moved between your accounts (optionally updates both balances)
// kind 'lend':    fromPerson lent/covered toPerson -> toPerson owes fromPerson
// kind 'repay':   fromPerson paid back toPerson    -> reduces what fromPerson owes toPerson
function balanceDelta(account, isFrom, amount) {
  // asset accounts: out = -, in = +. credit accounts track OWED: using it = +, paying it = -.
  if (account.type === 'credit') return isFrom ? amount : -amount;
  return isFrom ? -amount : amount;
}
function applyTransferToBalances(db, t, direction) { // direction: +1 apply, -1 reverse
  if (!t.updateBalances) return;
  const from = db.accounts.find(a => a.id === t.fromAccountId);
  const to = db.accounts.find(a => a.id === t.toAccountId);
  if (from) from.balance = round((Number(from.balance) || 0) + direction * balanceDelta(from, true, Number(t.amount) || 0));
  if (to) to.balance = round((Number(to.balance) || 0) + direction * balanceDelta(to, false, Number(t.amount) || 0));
}

function partnerBalances(db, transfers, round) {
  const owed = {}; // owed[debtor][creditor] = amount
  const add = (debtor, creditor, amt) => {
    if (!debtor || !creditor || debtor === creditor || !amt) return;
    owed[debtor] = owed[debtor] || {}; owed[debtor][creditor] = (owed[debtor][creditor] || 0) + amt;
  };
  for (const t of transfers) {
    if (t.kind === 'lend') add(t.toPerson, t.fromPerson, Number(t.amount) || 0);
    if (t.kind === 'repay') add(t.fromPerson, t.toPerson, -(Number(t.amount) || 0));
  }
  for(const c of db.reimbursements||[])add(c.debtor,c.creditor,claimBalance(db,c));
  const pairs = new Set();
  Object.entries(owed).forEach(([d, cs]) => Object.keys(cs).forEach(c => pairs.add([d, c].sort().join('|'))));
  const out = [];
  for (const key of pairs) {
    const [a, b] = key.split('|');
    const net = round(((owed[a] && owed[a][b]) || 0) - ((owed[b] && owed[b][a]) || 0));
    if (net > 0) out.push({ debtor: a, creditor: b, amount: net });
    else if (net < 0) out.push({ debtor: b, creditor: a, amount: -net });
  }
  return out;
}

function registerTransferRoutes(app, { requireAuth, getDb, readDb, saveDb, id, nowIso, round }) {
  app.get('/api/transfers', requireAuth, (req, res) => {
    const db = getDb();
    const view=readDb(req), visible=new Set(view.accounts.map(account=>account.id));
    const items=view.transfers.map(transfer=>{
      if(transfer.kind!=='account')return transfer;
      const from=visible.has(transfer.fromAccountId),to=visible.has(transfer.toAccountId);
      if(from&&to)return transfer;
      return {id:transfer.id,kind:transfer.kind,date:transfer.date,amount:transfer.amount,scopePartial:true,
        ...(from&&{fromAccountName:transfer.fromAccountName}),...(to&&{toAccountName:transfer.toAccountName})};
    });
    res.json({items:items.sort((a,b)=>b.date.localeCompare(a.date)),partnerBalances:partnerBalances(db, view.transfers, round)});
  });
  app.post('/api/transfers', requireAuth, (req, res) => {
    const db = getDb();
    const { date, amount, fromAccountId, toAccountId, fromPerson, toPerson, kind, note, updateBalances } = req.body || {};
    const amt = Number(amount);
    if (!validMovementDate(date) || !Number.isFinite(amt) || amt <= 0||!Number.isSafeInteger(Math.round(amt*100))) return res.status(400).json({ error: 'Date and a positive amount are required.' });
    if (!['account', 'lend', 'repay'].includes(kind)) return res.status(400).json({ error: 'Pick a transfer type: account, lend, or repay.' });
    if (kind === 'account' && (!fromAccountId || !toAccountId || fromAccountId === toAccountId))
      return res.status(400).json({ error: 'An account transfer needs two different accounts.' });
    if (kind !== 'account' && (!fromPerson || !toPerson || fromPerson === toPerson))
      return res.status(400).json({ error: 'A transfer between people needs two different people.' });
    const accounts=kind==='account'?readDb(req).accounts:db.accounts;
    const fromAcc=accounts.find(a=>a.id===fromAccountId),toAcc=accounts.find(a=>a.id===toAccountId);
    if(kind==='account'&&(!fromAcc||!toAcc||fromAcc.archived||toAcc.archived))return res.status(400).json({error:'Choose two active accounts in this owner view.'});
    if(kind==='account'&&updateBalances===true){const dates=[fromAcc,toAcc].map(a=>a.balanceAsOf||db.balanceHistory.filter(h=>h.key==='account:'+a.id).at(-1)?.at.slice(0,10)||'');if(dates.some(d=>d>date))return res.status(400).json({error:'Newer balance snapshots already exist. Record this transfer without applying it to balances.'});}
    const t = { id: id(), date, amount: round(amt), kind,
      fromAccountId: fromAccountId || '', toAccountId: toAccountId || '',
      fromAccountName: fromAcc ? fromAcc.name : '', toAccountName: toAcc ? toAcc.name : '',
      fromPerson: fromPerson || '', toPerson: toPerson || '', note: note || '',
      updateBalances: kind === 'account' ? updateBalances === true : false,
      source: 'manual', addedBy: req.user.name, createdAt: nowIso() };
    if(kind==='account'){const before={from:Number(fromAcc.balance)||0,to:Number(toAcc.balance)||0},category=toAcc.type==='credit'?'Credit Card Payment':'Transfer';const make=(a,amount)=>({id:id(),date,merchant:toAcc.type==='credit'?'Card payment':'Account transfer',displayName:toAcc.type==='credit'?'Card payment':'Account transfer',originalName:'Manual account transfer',originalStatement:'Manual account transfer',account:a.name,accountId:a.id,person:a.person||'',amount,category,source:'manual-transfer',manualTransferId:t.id,dedupeKey:id(),createdAt:nowIso()});const outgoing=make(fromAcc,-round(amt)),incoming=make(toAcc,round(amt));db.transactions.push(outgoing,incoming);const link=linkTransfer(db,outgoing.id,incoming.id,req.user.name);t.transactionIds=[outgoing.id,incoming.id];t.transferLinkId=link.id;applyTransferToBalances(db, t,+1);t.balanceBefore=before;t.balanceAfter={from:fromAcc.balance,to:toAcc.balance};}
    db.transfers.push(t); saveDb();
    res.json({ item: t, partnerBalances: partnerBalances(db, db.transfers, round) });
  });
  app.delete('/api/transfers/:id', requireAuth, (req, res) => {
    const db = getDb();
    const t = db.transfers.find(x => x.id === req.params.id);
    if (!t) return res.status(404).json({ error: 'Not found' });
    if(t.kind==='account'&&req.query.scopeOwner){const visible=new Set(readDb(req).accounts.map(account=>account.id));if(!visible.has(t.fromAccountId)||!visible.has(t.toAccountId))return res.status(404).json({error:'Choose Everyone to manage both accounts.'});}
    if(t.updateBalances&&t.balanceAfter){const from=db.accounts.find(a=>a.id===t.fromAccountId),to=db.accounts.find(a=>a.id===t.toAccountId);if(from?.balance!==t.balanceAfter.from||to?.balance!==t.balanceAfter.to)return res.status(400).json({error:'Account balances changed after this transfer. Correct current balances rather than undoing an older snapshot.'});}
    if(t.transactionIds?.some(id=>db.transactions.find(tx=>tx.id===id)?.repaymentOriginal))return res.status(400).json({error:'Unlink repayments before deleting this transfer.'});
    if(t.transactionIds){db.transactions=db.transactions.filter(tx=>!t.transactionIds.includes(tx.id));db.transferLinks=db.transferLinks.filter(l=>l.id!==t.transferLinkId);}
    applyTransferToBalances(db, t, -1); // undo the balance move, if it made one
    db.transfers = db.transfers.filter(x => x.id !== req.params.id);
    saveDb(); res.json({ ok: true, partnerBalances: partnerBalances(db, db.transfers, round) });
  });
}

module.exports = { partnerBalances, registerTransferRoutes };
