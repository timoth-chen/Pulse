'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {balanceChanges,linkTransfer,createClaim,allocateRepayment,claimBalance,rebuildRepayment}=require('../backend/src/modules/movements/money-movements');
const {financialSummary}=require('../backend/src/modules/categories/categories');
function fixture(){return {users:[{name:'Timothy'},{name:'Rebekah'}],accounts:[{id:'cash',name:'Checking',type:'checking',person:'Timothy',balance:1000},{id:'card',name:'Card',type:'credit',person:'Timothy',balance:100}],categories:[],transactions:[],transferLinks:[],reimbursements:[],repaymentAllocations:[]};}
const expense=()=>({id:'purchase',date:'2026-11-05',merchant:'Dinner',category:'Restaurants & Eating Out',person:'Timothy',account:'Card',amount:-100});
test('cash-to-card payment reduces cash and debt equally; linking imported legs never rewrites balances',()=>{const db=fixture(),delta=balanceChanges(db.accounts[0],db.accounts[1],100);assert.deepEqual(delta,{from:-100,to:-100});assert.equal(1000+delta.from-(100+delta.to),900);db.transactions=[{id:'out',date:'2026-11-05',account:'Checking',amount:-100,category:'Other Income'},{id:'in',date:'2026-11-05',account:'Card',amount:100,category:'Other Income'}];const before=structuredClone(db.accounts);linkTransfer(db,'out','in','Timothy');assert.deepEqual(db.accounts,before);const summary=financialSummary(db.transactions,db.categories);assert.equal(summary.income,0);assert.equal(summary.spending,0);assert.throws(()=>linkTransfer(db,'out','in','Timothy'));});
test('shared purchase preserves total spending, assigns portions, and repayment is not income',()=>{const db=fixture(),t=expense();db.transactions.push(t);const c=createClaim(db,{transactionId:t.id,creditor:'Timothy',debtor:'Rebekah',amount:40},'Timothy');assert.deepEqual(t.splits.map(s=>[s.person,s.amount]),[['Timothy',-60],['Rebekah',-40]]);db.transactions.push({id:'repay',date:t.date,account:'Checking',person:'Timothy',amount:40,category:'Other Income'});allocateRepayment(db,{claimId:c.id,transactionId:'repay',amount:40},'Timothy');assert.equal(claimBalance(db,c),0);const s=financialSummary(db.transactions,db.categories);assert.equal(s.income,0);assert.equal(s.spending,100);assert.throws(()=>allocateRepayment(db,{claimId:c.id,transactionId:'repay',amount:1},'Timothy'));assert.equal(db.repaymentAllocations.length,1);db.repaymentAllocations=[];rebuildRepayment(db,db.transactions[1]);assert.equal(db.transactions[1].category,'Other Income');assert.equal(db.transactions[1].splits.length,0);});
test('only allocated repayment is a transfer; remainder keeps original income classification',()=>{const db=fixture();db.transactions.push(expense(),{id:'repay',account:'Checking',person:'Timothy',amount:50,category:'Other Income'});const c=createClaim(db,{transactionId:'purchase',creditor:'Timothy',debtor:'Rebekah',amount:40},'Timothy');allocateRepayment(db,{claimId:c.id,transactionId:'repay',amount:40},'Timothy');assert.equal(financialSummary(db.transactions,[]).income,10);});
test('a self-funded card payment cannot settle another person’s debt',()=>{const db=fixture();db.transactions.push(expense(),{id:'out',account:'Checking',amount:-40},{id:'in',account:'Card',amount:40});const c=createClaim(db,{transactionId:'purchase',creditor:'Timothy',debtor:'Rebekah',amount:40},'Timothy');linkTransfer(db,'out','in','Timothy');const before=structuredClone(db);assert.throws(()=>allocateRepayment(db,{claimId:c.id,transactionId:'in',amount:40},'Timothy'));assert.deepEqual(db,before);});

test('a shared purchase uses the debtor’s net economic share when an existing split includes a refund', () => {
  const db = fixture();
  const row = expense();
  row.splits = [
    { person: 'Timothy', category: row.category, amount: -50 },
    { person: 'Rebekah', category: row.category, amount: -75 },
    { person: 'Rebekah', category: row.category, amount: 25 },
  ];
  db.transactions.push(row);
  const input = { transactionId: row.id, creditor: 'Timothy', debtor: 'Rebekah' };
  assert.throws(() => createClaim(db, { ...input, amount: 100 }, 'Timothy'), /exact net expense/);
  const claim = createClaim(db, { ...input, amount: 50 }, 'Timothy');
  assert.equal(claim.amount, 50);
  assert.equal(claim.originalAmount, 100);
  assert.equal(row.amount, -100);
  assert.equal(financialSummary(db.transactions, db.categories).spending, 100);
});
