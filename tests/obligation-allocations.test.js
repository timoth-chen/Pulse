'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {emptyDb}=require('../backend/src/database/storage');
const {view}=require('../backend/src/modules/budget/budget-shares');
const {workspace,ledger}=require('../backend/src/modules/budget/budget-workspace');
const {filterTransactions,tagCatalog}=require('../backend/src/modules/transactions/query');
const {financialSummary}=require('../backend/src/modules/categories/categories');

const month='2026-12',today=month+'-29';
function fixture(){
 const db=emptyDb();
 db.users=[{name:'Avery'},{name:'Morgan'}];
 db.accounts=[{id:'bank',type:'checking',name:'Bank',person:'Avery',balance:1000,balanceAsOf:month+'-01'}];
 db.bills=[{id:'bill',name:'Power',person:'Avery',amount:100,category:'Utilities',kind:'variable',
  frequency:'monthly',nextDueDate:month+'-10',payFromAccountId:'bank',budgetShares:{Avery:50,Morgan:50}}];
 db.budgets=[{id:'limit',category:'Utilities',person:'Avery',group:'Fixed',monthlyLimit:100,startMonth:month}];
 return db;
}
test('a posted shared charge is allocated before a contribution, with explicit bank evidence and no second expense',()=>{
 for(const amount of [80,120.01]){
  const db=fixture();
  db.transactions=[{id:'charge',date:month+'-10',person:'Avery',amount:-amount,merchant:'Power',
   accountId:'bank',category:'Utilities',tags:'Home'},{id:'pending',date:month+'-10',amount:-650,
   category:'Utilities',person:'Avery',pending:true}];
  db.billPayments=[{id:'payment',transactionId:'charge',billId:'bill',source:'transaction-match',dueDate:month+'-10',date:month+'-10',amount}];
  const original=structuredClone(db);
  for(const [owner,actual,planned] of [['Avery',amount===80?40:60.01,50],['Morgan',amount===80?40:60,50],['',amount,100]]){
   const data=view(db,owner,today);
   const model=workspace(data,month,today);
   const rows=ledger(data,{month,category:'Utilities',level:'category',planSection:'Fixed'},today);
   assert.equal(rows.actual,actual);
   assert.equal(model.groups.Fixed.actual,actual);
   assert.equal(model.groups.Fixed.planned,planned);
   assert.equal(rows.rows.length,1);
   assert.equal(rows.rows[0].tags,'Home');
   assert.equal(rows.rows[0].amount,-actual);
   assert.equal(data.postedShares[0].received,0);
   assert.equal(data.postedShares[0].outstanding,amount===80?40:60);
  }
  assert.deepEqual(db,original);
  db.bills[0].budgetRepayments=[{transactionId:'receive',person:'Morgan',month}];
  db.transactions.push({id:'receive',date:month+'-11',person:'Avery',category:'Utilities',amount:25});
  const after=view(db,'Avery',today);
  assert.equal(after.postedShares[0].received,25);
  assert.equal(after.postedShares[0].outstanding,amount===80?15:35);
  assert.equal(workspace(after,month,today).groups.Fixed.actual,amount===80?40:60.01);
 }
});
test('a tag on one allocation projects only that part, with refund credits and transfer exclusions intact',()=>{
 const tag='Taiwan & Japan 2026';
 const tx={id:'bank',amount:25,category:'Transfer',splits:[{amount:125,category:'Rent'},
  {amount:-100,category:'Travel & Vacation',tags:tag}]};
 const rows=[tx,{id:'credit',category:'Travel & Vacation',amount:12.50,tags:tag},
  {id:'advance',category:'Transfer',amount:-900,tags:tag},{id:'waiting',category:'Travel & Vacation',pending:true,amount:-200,tags:tag}];
 const scoped=filterTransactions(rows,{facets:JSON.stringify({tags:[tag]}),status:'posted'});
 assert.deepEqual(tagCatalog(rows),[tag]);
 assert.equal(scoped[0].amount,-100);
 assert.equal(scoped[0].bankAmount,25);
 assert.equal(scoped[0].scopePartial,true);
 assert.equal(financialSummary(scoped).spending,87.50);
 assert.equal(tx.amount,25);
});
test('an outside travel purchase counts once at its documented date. A recorded purchase and an advance do not repeat it',()=>{
 const db=fixture();
 const claim={id:'travel',source:'outside-account',amount:90,date:month+'-15',merchant:'Ticket',category:'Travel & Vacation',debtor:'Avery',creditor:'Morgan'};
 const tx={id:'settle',date:month+'-12',person:'Avery',amount:-90,category:'Transfer',
  splits:[{amount:-90,category:'Travel & Vacation',person:'Avery',settlement:{type:'claim',claimId:'travel'}}]};
 db.reimbursements=[claim];db.transactions=[tx];
 const total=(owner,date)=>workspace(view(db,owner,date),month,date).totals.actualExpenses;
 assert.equal(total('Avery',month+'-12'),0);
 assert.equal(total('Avery',today),90);
 assert.equal(total('Morgan',today),0);
 assert.equal(total('',today),90);
 claim.source='shared';claim.transactionId='purchase';
 db.transactions.push({id:'purchase',amount:-90,category:claim.category,date:month+'-10',person:'Avery'});
 assert.equal(total('Avery',today),90);
 assert.equal(total('',today),90);
 assert.equal(tx.amount,-90);
});
