'use strict';
const { assertFixtureProfiles, configuredVerificationDirectory } = require('./backend/src/database/verification-storage');
const verification = Object.hasOwn(process.env, 'PULSE_VERIFY_TOKEN') || Boolean(process.env.NODE_TEST_CONTEXT);
if (verification) {
  const directory = configuredVerificationDirectory();
  assertFixtureProfiles(directory, JSON.parse(process.env.PULSE_VERIFY_PROFILES ?? 'null'));
} else {
  try{process.loadEnvFile();}catch(e){if(e.code!=='ENOENT')throw e;}
}
/*
  Household Finance App v2 — self-hostable, for a couple with combined finances.
  Build-on-Monarch: import Monarch CSVs. No bank connection, no Plaid.
  Data lives in ./data/pulse.sqlite on the server you host.

  Balance convention:
  - checking / savings / investment / cash accounts: balance = what you HAVE
  - credit accounts: balance = what you OWE (positive number)
  - loans are tracked separately (balance = what you owe)
*/
const express = require('express');
const fs = require('node:fs');
const path = require('path');
const crypto = require('crypto');
const { captureBalances } = require('./backend/src/modules/accounts/overview');
const { Store } = require('./backend/src/database/storage');
const { runStartupMigrations } = require('./backend/src/app/startup');
const { validDate: validMovementDate } = require('./backend/src/modules/movements/money-movements');
const { partnerBalances: netPartnerBalances, registerTransferRoutes } = require('./backend/src/modules/movements/transfer-routes');
const {alreadySeparated}=require('./backend/src/modules/transactions/splits');
const {categoryCatalog,flowKind}=require('./backend/src/modules/categories/categories');
const { registerLoanRoutes, loanProgress } = require('./backend/src/modules/loans/routes');
const { sync: syncLoanLedger } = require('./backend/src/modules/loans/loan-ledger');
const {syncOwnerProfiles}=require('./backend/src/app/profiles');
const { scopedDb, ownerOptions, ownerMatches, recordOwners } = require('./backend/src/app/owner-scope');

const PORT = verification ? 0 : process.env.PORT || 8080;
const HOST = verification ? '127.0.0.1' : process.env.HOST;
const DATA_DIR = process.env.HF_DATA_DIR || path.join(__dirname, 'data');
const SESSION_DAYS = 30;
const requireExisting = process.env.PULSE_REQUIRE_EXISTING_DB === '1';
const providerDelayMs = Number(process.env.PULSE_PROVIDER_STARTUP_DELAY_MS || 0);
if (!Number.isInteger(providerDelayMs) || providerDelayMs < 0 || providerDelayMs > 600000)
  throw Error('PULSE_PROVIDER_STARTUP_DELAY_MS must be an integer from 0 to 600000.');
const providerStartTime = providerDelayMs ? Date.now() + providerDelayMs : 0;
const release = /^[0-9a-f]{40}$/.test(process.env.PULSE_BUILD_REVISION || '') ? process.env.PULSE_BUILD_REVISION : undefined;
const store = new Store(DATA_DIR,{requireExisting});
function loadDb() {
  const loaded = store.load();
  require('./backend/src/modules/investments/ibkr-flex-import').restoreNavEvidence(loaded, DATA_DIR);
  return loaded;
}
let db = loadDb();
function saveDb(confirmedAccountId) {
  try {
    syncOwnerProfiles(db);
    require('./backend/src/modules/transactions/chexy-fee-splits').apply(db,{id:()=>crypto.randomUUID()});
    require('./backend/src/modules/accounts/account-ledger').sync(db, undefined, confirmedAccountId);
    require('./backend/src/modules/accounts/account-ledger').recordHistory(db);
    require('./backend/src/modules/bills/matching').sync(db,new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
    syncLoanLedger(db);
    captureBalances(db);
    store.save(db);
  } catch(e) { db=loadDb(); throw e; }
}
const readDb = req => { require('./backend/src/modules/bills/matching').sync(db,new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'}).format(new Date()));if(syncLoanLedger(db))saveDb();return scopedDb(db,String(req.query.scopeOwner||'')); };
const markContributions = require('./backend/src/modules/budget/budget-repayments').markContributions;
function readFinancialDb(req) {
  const view = readDb(req);
  const classified = markContributions(db);
  return classified === db ? view : scopedDb(classified, String(req.query.scopeOwner || ''));
}

const id = () => crypto.randomUUID();
const { registerSummaryRoutes, summarise: summariseTransactions } = require('./backend/src/modules/reporting/summary-routes');
const nowIso = () => new Date().toISOString();
const round = n => Math.round((Number(n) || 0) * 100) / 100;
const todayStr = () => new Date().toISOString().slice(0, 10);
const summarise = (list, options) => summariseTransactions(db, list, resolvedPerson, round, options);

// ---------- auth ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function verifyPassword(password, salt, expected) {
  const { hash } = hashPassword(password, salt);
  try { return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected)); } catch { return false; }
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i < 0) return;
    try {
      out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    } catch {
      // An unreadable cookie does not establish a session.
    }
  });
  return out;
}
function currentUser(req) {
  const token = parseCookies(req).session; if (!token) return null;
  const h = crypto.createHash('sha256').update(token).digest('hex');
  const s = db.sessions.find(x => x.tokenHash === h);
  if (!s || new Date(s.expiresAt) < new Date() || require('./backend/src/modules/authentication/routes').enabled(db)&&!s.authenticated) return null;
  return db.users.find(u => u.id === s.userId) || null;
}
function requireAuth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Not signed in' });
  req.user = u; next();
}
const publicUser = u => ({ id: u.id, name: u.name, email: u.email });

const { addDays, addMonths } = require('./backend/src/modules/dashboard/period.cts');

// Account identity and transaction classification shared by route registrations.
const isTransferTx=tx=>tx.splits?.length?tx.splits.every(s=>flowKind({...tx,...s,splits:undefined},db.categories)==='transfer'):flowKind(tx,db.categories)==='transfer';
function accountByName(name) { return require('./backend/src/modules/accounts/account-names').find(db,name); }
function resolvedPerson(tx) {
  if (tx.person) return tx.person;
  const acc = accountByName(tx.account);
  return (acc && acc.person) || 'Unassigned';
}
function ensureAccount(name, person) {
  if (!name) return;
  if (!accountByName(name)) db.accounts.push({ id: id(), name, type: 'other', person: person || '', institution: '', balance: 0, source: 'import', createdAt: nowIso() });
}

const assetOwnership = require('./backend/src/modules/accounts/asset-ownership.cts');
function validAccount(a, res) {
  if(a.owners!==undefined&&(!Array.isArray(a.owners)||new Set(a.owners).size!==a.owners.length||a.owners.some(name=>typeof name!=='string'||!db.users.some(u=>u.name===name)))){res.status(400).json({error:'Choose owners from the existing household profiles.'});return false;}
  if (typeof a.name !== 'string' || !a.name.trim() || !['checking','savings','credit','investment','cash','other'].includes(a.type) ||
      !Number.isFinite(Number(a.balance)) || (a.minimumPayment !== undefined && (!Number.isFinite(Number(a.minimumPayment)) || Number(a.minimumPayment) < 0))) {
    res.status(400).json({ error: 'Enter an account name, valid type, balance, and nonnegative minimum payment.' }); return false;
  }
  const offer=a.welcomeOffer;
  if(offer!==undefined&&(a.type!=='credit'||!offer||typeof offer.terms!=='string'||offer.terms.length>1500||
    !['unverified','in-progress','completed','expired'].includes(offer.status)||
    (offer.deadline!==''&&!validMovementDate(offer.deadline)))){
    res.status(400).json({error:'Check the welcome offer terms, date and status.'});return false;
  }
  try{assetOwnership.validateAccount(db,a);require('./backend/src/modules/forecast/card-cash-plan').validate(a);}catch(error){res.status(400).json({error:error.message});return false;}
  return true;
}

function validLoan(loan,res){
  const numeric=['originalAmount','apr','monthlyPayment'];
  if(typeof loan.name!=='string'||!loan.name.trim()||!Number.isFinite(Number(loan.balance))||numeric.some(k=>loan[k]!==undefined&&loan[k]!==null&&loan[k]!==''&&(!Number.isFinite(Number(loan[k]))||Number(loan[k])<0))){res.status(400).json({error:'Enter a loan name, finite balance, and nonnegative APR, payment and original principal when known.'});return false;}
  if(['balanceAsOf','startDate','repaymentStartDate','maturityDate','nextDueDate'].some(k=>loan[k]&&!require('./backend/src/modules/payroll/payroll').validDate(loan[k]))){res.status(400).json({error:'Enter valid loan dates.'});return false;}
  try{assetOwnership.validateLoan(db,loan);}catch(error){res.status(400).json({error:error.message});return false;}
  if(loan.includeInOverview!==undefined&&typeof loan.includeInOverview!=='boolean'){res.status(400).json({error:'Overview visibility must be on or off.'});return false;}
  return true;
}
function validPlanning(key,b,res){
 const positive=(v,zero=true)=>v!==''&&v!==null&&Number.isFinite(Number(v))&&(zero?Number(v)>=0:Number(v)>0);
 const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 let error='';
 if(key==='budgets'&&(!String(b.category||'').trim()||!positive(b.monthlyLimit)||b.startMonth&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.startMonth)||b.group&&!['Fixed','Flexible','Non-monthly'].includes(b.group)||b.overrides&&Object.entries(b.overrides).some(([m,v])=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||!positive(v))))error='Enter a category, nonnegative budget and valid month/group.';
 if(key==='buckets'){try{assetOwnership.validatePurchasePlan(b);}catch(e){error=e.message;}}
 if(key==='buckets'&&(!String(b.name||'').trim()||!positive(b.targetAmount,false)||!positive(b.currentAmount)||b.targetDate&&!date(b.targetDate)||b.monthlyContribution!==undefined&&!positive(b.monthlyContribution)))error='Enter a goal name, positive target, nonnegative balance/contribution and valid target date.';
 if(key==='bills'&&((b.status&&!['active','paused','cancelled'].includes(b.status))||(b.direction!==undefined&&!['incoming','outgoing'].includes(b.direction))||(b.billGroup&&!['household','personal'].includes(b.billGroup))||(b.startDate&&!date(b.startDate))||(b.endDate&&!date(b.endDate))||(b.startDate&&b.endDate&&b.startDate>b.endDate)))error='Review bill status and start/end dates.';
 if(key==='bills'){try{assetOwnership.validateLease(db,b);require('./backend/src/modules/budget/budget-shares').validate(db,b);}catch(e){error=e.message;}}
 if(key==='bills'&&['statementDate','amountReviewedStatementDate'].some(k=>b[k]&&!date(b[k])))error='Choose a valid statement date.';
 if(key==='bills'&&(b.providerDueDate&&!date(b.providerDueDate)||b.matchMerchant!==undefined&&(typeof b.matchMerchant!=='string'||b.matchMerchant.length>200)))error='Check the merchant match and provider payment date.';
 if(key==='bills'&&(b.paymentMethod&&!['direct','chexy'].includes(b.paymentMethod)||b.paymentMethod==='chexy'&&(!date(b.providerDueDate)||b.chargeLeadBusinessDays!==undefined&&(!Number.isInteger(Number(b.chargeLeadBusinessDays))||Number(b.chargeLeadBusinessDays)<1||Number(b.chargeLeadBusinessDays)>15))||b.providerScheduleAnchorDate&&!date(b.providerScheduleAnchorDate)||b.providerDueDayRule&&!['calendar','next-business-day'].includes(b.providerDueDayRule)))error='Check the payment method, provider date and business-day lead time.';
 if(key==='bills'&&b.reimbursementId){
   const row=db.scheduledTransfers.find(r=>r.id===b.reimbursementId);
   if(!b.linkedLoanId||!date(b.coveredFrom)||!row?.contact||row.toPerson!==b.person||row.amount!==b.amount||row.frequency!=='monthly')error='Choose a matching external monthly loan reimbursement and its start date.';
 }
 if(key==='bills'&&b.linkedLoanId&&(!db.loans.some(loan=>loan.id===b.linkedLoanId)||db.bills.some(bill=>bill.id!==b.id&&bill.linkedLoanId===b.linkedLoanId&&(!bill.endDate||!b.startDate||bill.endDate>=b.startDate)&&(!b.endDate||!bill.startDate||b.endDate>=bill.startDate)&&!['paused','cancelled'].includes(bill.status)&&!['paused','cancelled'].includes(b.status))))error='Choose one active payment schedule per linked loan.';
 if(key==='bills'&&b.settlementCounterparty&&(!b.nextDueDate||b.paymentMethod==='chexy'||!b.payFromAccountId||!b.category||b.person===b.settlementCounterparty||![b.person,b.settlementCounterparty].every(name=>db.users.some(user=>user.name===name))))error='Choose two household people, a category, due date and funding account for a shared settlement.';
 if(key==='bills'&&b.processingFeePercent!==undefined&&(!Number.isFinite(Number(b.processingFeePercent))||Number(b.processingFeePercent)<0||Number(b.processingFeePercent)>100))error='Enter a processing fee from 0 to 100%.';
 if(key==='bills'&&(!String(b.name||'').trim()||!positive(b.amount)||!['weekly','biweekly','monthly','quarterly','semiannual','yearly','one-time'].includes(b.frequency||'monthly')||(!date(b.nextDueDate)&&!(b.paymentMethod!=='chexy'&&!b.nextDueDate))))error='Enter a bill name, nonnegative amount, frequency and valid due date.';
 if(key==='holdings'&&(!String(b.name||'').trim()||!positive(b.currentValue)||!positive(b.costBasis??0)))error='Enter a holding name and nonnegative value and cost.';
 if(key==='scenarios'&&(!String(b.name||'').trim()||!positive(b.start)||!positive(b.monthly)||!positive(b.rate)||Number(b.rate)>50||![1,5,10,20,30].includes(Number(b.years))))error='Enter a name, nonnegative assumptions, growth up to 50% and a supported duration.';
 if(error){res.status(400).json({error});return false;}return true;
}
function hasBillAllocations(billId) {
  const bill = db.bills.find(record => record.id === billId);
  return Object.keys(bill?.settlementOccurrences || {}).length > 0 ||
    require('./backend/src/modules/movements/claim-offsets').hasPendingOffset(db, id => id.slice(0,-11) === billId) ||
    db.transactions.some(transaction=>transaction.splits?.some(part=>part.settlement?.type==='bill'&&part.settlement.billId===billId));
}
// ---------- generic CRUD helper ----------
function crud(app, route, key, fields) {
  const available = (item, scope) =>
    !scope || !['accounts','loans','bills','buckets','scenarios'].includes(key) || ownerMatches(recordOwners(item, db), scope) ||
    (key === 'bills' && (
      (item.lease&&ownerMatches(item.lease.lessees,scope)) ||
      Object.entries(item.budgetShares || {}).some(([person, amount]) => amount > 0 && ownerMatches(person, scope)) ||
      (item.budgetFeePerson && ownerMatches(item.budgetFeePerson, scope))));
  app.get(route, requireAuth, (req, res) => res.json({ items: key==='accounts'?readDb(req)[key].map(a=>require('./backend/src/modules/accounts/account-names').identity(a)):readDb(req)[key] }));
  app.post(route, requireAuth, (req, res) => {
    if(key==='accounts'&&req.body.displayName!==undefined)req.body.name=req.body.displayName;
    if (key === 'accounts' && !validAccount(req.body, res)) return;
    if(key==='accounts'){try{require('./backend/src/modules/accounts/account-names').validate(db,null,req.body.name);}catch(e){return res.status(400).json({error:e.message});}}
    if(key==='loans'&&!validLoan(req.body,res))return;
    if(!validPlanning(key,req.body,res))return;
    if(key==='accounts'&&req.body.owners!==undefined)req.body.person=req.body.owners.length>1?'Household / Joint':req.body.owners[0]||'';
    const item = { id: id(), createdAt: nowIso(), source: 'manual' };
    for (const f of fields) if (req.body && req.body[f] !== undefined) item[f] = req.body[f];
    if(key==='budgets'&&db.budgets.some(b=>b.category.toLowerCase()===String(item.category).toLowerCase()&&(b.person||'').toLowerCase()===(item.person||'').toLowerCase()))return res.status(409).json({error:'This owner already has a budget for that category. Edit its template or monthly plan.'});
    if(key==='accounts'){item.sourceName=item.name;item.displayName=item.name;}
    if(key==='bills'){if(item.paymentMethod==='chexy')item.nextDueDate=require('./backend/src/financial/canadian-business-days').shift(item.providerDueDate,-Number(item.chargeLeadBusinessDays??3));item.scheduleAnchorDate=item.nextDueDate;if(item.paymentMethod==='chexy')item.providerScheduleAnchorDate||=item.providerDueDate;}
    db[key].push(item); saveDb(); res.json({ item });
  });
  app.put(route + '/:id', requireAuth, (req, res) => {
    const item = db[key].find(x => x.id === req.params.id);
    if (!item || !available(item, String(req.query.scopeOwner || ''))) return res.status(404).json({ error: 'Not found' });
    if(key==='accounts'&&req.body.sourceName!==undefined&&req.body.sourceName!==require('./backend/src/modules/accounts/account-names').identity(item).sourceName)return res.status(400).json({error:'Imported names stay unchanged. Edit the display name.'});
    if(key==='accounts'&&req.body.displayName!==undefined)req.body.name=req.body.displayName;
    if (key === 'accounts' && !validAccount({ ...item, ...req.body }, res)) return;
    const confirmBalance=key==='accounts'&&req.body.confirmBalance===true;
    if(confirmBalance&&(typeof req.body.balance!=='number'||!Number.isFinite(req.body.balance)||
      !validMovementDate(req.body.balanceAsOf)||req.body.balanceAsOf>torontoDay.format(new Date())))
      return res.status(400).json({error:'Enter the observed balance and a date no later than today.'});
    if(key==='loans'&&!validLoan({...item,...req.body},res))return;
    if(!validPlanning(key,{...item,...req.body},res))return;
    if(key==='bills'&&['direction','person','category','payFromAccountId','settlementCounterparty'].some(field=>req.body[field]!==undefined&&(req.body[field]||(field==='direction'?'outgoing':''))!==(item[field]||(field==='direction'?'outgoing':'')))&&hasBillAllocations(item.id))return res.status(409).json({error:'Remove the linked allocations before changing the direction, owner, category, counterparty or funding account.'});
    if(key==='accounts'&&req.body.owners!==undefined)req.body.person=req.body.owners.length>1?'Household / Joint':req.body.owners[0]||'';
    if(key==='bills'&&req.body.providerDueDate&&req.body.providerDueDate!==item.providerDueDate)req.body.providerScheduleAnchorDate=req.body.providerDueDate;
    if(key==='bills'&&['status','frequency','nextDueDate','providerDueDate','startDate','endDate'].some(field=>req.body[field]!==undefined&&req.body[field]!==item[field])){
      item.scheduleEditedAt=nowIso();
      delete item.paymentClosureId;
    }
    if(key==='bills'&&req.body.nextDueDate!==undefined&&req.body.nextDueDate!==item.nextDueDate)item.scheduleAnchorDate=req.body.nextDueDate;
    if(key==='loans'&&req.body.balance!==undefined&&(Number(req.body.balance)!==Number(item.balance)||req.body.balanceAsOf&&req.body.balanceAsOf!==item.balanceAsOf)){delete item.paymentBalanceAnchor;item.balanceAsOf=req.body.balanceAsOf||todayStr();}
    if(key==='loans'&&item.paymentBalanceAnchor&&req.body.nextDueDate&&req.body.nextDueDate!==item.nextDueDate)item.paymentBalanceAnchor.nextDueDate=req.body.nextDueDate;
    const previousGoalAmount=key==='buckets'?Number(item.currentAmount):null;const previousLoanBalance=key==='loans'?Number(item.balance):null;
    if(key==='accounts'&&req.body.name!==undefined){try{req.body.name=req.body.name.trim();require('./backend/src/modules/accounts/account-names').rename(db,item,req.body.name,{actor:req.user.name,id});}catch(e){return res.status(400).json({error:e.message});}}
    for (const f of fields) if (req.body && req.body[f] !== undefined) item[f] = req.body[f];
    if(key==='bills'&&item.paymentMethod==='chexy')item.nextDueDate=require('./backend/src/financial/canadian-business-days').shift(item.providerDueDate,-Number(item.chargeLeadBusinessDays??3));
    if(key==='loans'&&req.body.balanceAsOf&&Number(item.balance)!==previousLoanBalance){db.balanceHistory.push({id:id(),key:'loan:'+item.id,at:item.balanceAsOf+'T12:00:00.000Z',balanceCents:Math.round(Number(item.balance)*100),...assetOwnership.identityAt(db.balanceHistory,item,'loan:'+item.id,item.balanceAsOf+'T12:00:00.000Z'),group:'loans',deleted:false,source:'loan-document-update'});}
    if(key==='buckets'&&Number(item.currentAmount)!==previousGoalAmount)db.goalEvents.push({id:id(),goalId:item.id,person:item.person||'',date:todayStr(),amount:round(Number(item.currentAmount)-previousGoalAmount),kind:'balance-adjustment',note:'Goal balance edited'});
    saveDb(confirmBalance?item.id:undefined); res.json({ item });
  });
  app.delete(route + '/:id', requireAuth, (req, res) => {
    const item = db[key].find(x => x.id === req.params.id);
    if (!item || !available(item, String(req.query.scopeOwner || ''))) return res.status(404).json({ error: 'Not found' });
    if(key==='accounts'&&db.loans.some(loan=>loan.assetAccountId===item.id))return res.status(409).json({error:'Unlink financing before deleting the owned asset.'});
    if(key==='bills'&&(hasBillAllocations(item.id)||item.paymentCorrections?.length))return res.status(409).json({error:'Pause this bill to retain its linked payment history.'});
    const before = db[key].length;
    db[key] = db[key].filter(x => x.id !== req.params.id);
    if (db[key].length === before) return res.status(404).json({ error: 'Not found' });
    saveDb(); res.json({ ok: true });
  });
}

// ---------- app ----------
try {
  runStartupMigrations(db,id,saveDb,requireExisting);
} catch (error) {
  store.close();
  throw error;
}
const app = express();
app.use(express.json({ limit: '25mb' }));
// A command-line import or another server may have committed new records.
app.use('/api', (_req,_res,next)=>{try{if(store.getRevision()!==store.revision)db=loadDb();next();}catch(e){next(e);}});
app.use(express.static(path.join(__dirname, 'frontend/public'), { index: false }));
app.use(express.static(path.join(__dirname, 'public'),{setHeaders:(res,file)=>{if(/\.(?:js|css|html)$/.test(file))res.setHeader('Cache-Control','no-cache');}}));

require('./backend/src/modules/authentication/routes').install(app,{getDb:()=>db,saveDb,requireAuth,currentUser,hashPassword,verifyPassword,publicUser});

app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 8)
    return res.status(400).json({ error: 'Name, email, and a password of 8+ characters are required.' });
  if (db.users.some(u => u.email.toLowerCase() === email.toLowerCase()))
    return res.status(409).json({ error: 'That email is already registered on this instance.' });
  const { salt, hash } = hashPassword(password);
  const user = { id: id(), name, email, salt, passwordHash: hash, createdAt: nowIso() };
  db.users.push(user); saveDb();
  res.json({ user: publicUser(user), householdUsers: db.users.length });
});
app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.users.find(u => u.email.toLowerCase() === String(email || '').toLowerCase());
  if (!user || !user.passwordHash || !verifyPassword(password || '', user.salt, user.passwordHash))
    return res.status(401).json({ error: 'Wrong email or password.' });
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({ tokenHash: crypto.createHash('sha256').update(token).digest('hex'), userId: user.id,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
  saveDb();
  res.setHeader('Set-Cookie', `session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
  res.json({ user: publicUser(user) });
});
// ---------- profiles: tap-to-sign-in, no password (owner's choice, v3.3) ----------
// WARNING: /api/profiles lists names and /api/profiles/select signs in as any
// profile with no credential check. That is deliberate for a private,
// two-person household app, and it is why the README says: keep this app on
// a private network and do NOT expose it to the public internet without
// proxy-level authentication in front of it.
app.get('/api/profiles', (_req, res) => {
  if(syncOwnerProfiles(db))saveDb();
  res.json({ profiles: db.users.map(u => ({ id: u.id, name: u.name, pinEnabled: !!u.pinHash && !!u.passwordHash })) });
});
app.post('/api/profiles', (req, res) => {
  const name = String((req.body && req.body.name) || '').trim();
  if (!name||['unassigned','joint','household'].includes(name.toLowerCase())) return res.status(400).json({ error: 'Use a real owner name for a profile.' });
  const existing=db.users.find(u=>u.name.toLowerCase()===name.toLowerCase());if(existing)return res.json({user:publicUser(existing)});
  if(db.users.length&&!ownerOptions(db).some(o=>o.value.toLowerCase()===name.toLowerCase()))return res.status(400).json({error:'Assign an account to this owner first; their profile will be available automatically.'});
  const user = { id: id(), name, email: '', salt: '', passwordHash: null, createdAt: nowIso() };
  db.users.push(user); saveDb();
  res.json({ user: publicUser(user) });
});
app.post('/api/profiles/select', (req, res) => {
  const user = db.users.find(u => u.id === (req.body && req.body.userId));
  if (!user) return res.status(404).json({ error: 'That profile does not exist.' });
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({ tokenHash: crypto.createHash('sha256').update(token).digest('hex'), userId: user.id,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
  saveDb();
  res.setHeader('Set-Cookie', `session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
  res.json({ user: publicUser(user) });
});
app.post('/api/logout', (req, res) => {
  const token = parseCookies(req).session;
  if (token) { const h = crypto.createHash('sha256').update(token).digest('hex'); db.sessions = db.sessions.filter(s => s.tokenHash !== h); saveDb(); }
  res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user), householdUsers: db.users.map(publicUser) }));

require('./backend/src/modules/accounts/routes').registerAccountRoutes(app, {
  requireAuth, getDb: () => db, readDb, saveDb, today: todayStr, loanProgress: (loan) => loanProgress(loan, todayStr()), assetOwnership,
  saveObservation: () => store.save(db),
  reload: () => { db = loadDb(); },
});

require('./backend/src/app/preferences-routes').registerPreferenceRoutes(app, { requireAuth, getDb: () => db, saveDb });


require('./backend/src/modules/imports/balance-routes')(app, {
  requireAuth,
  getDb:()=>db,
  save:()=>store.save(db),
  restore:()=>{db=loadDb();},
});

// accounts / budgets / buckets / bills / holdings / loans
crud(app, '/api/accounts', 'accounts', ['name','type','person','owners','institution','balance','creditLimit','creditLimitType','minimumPayment','dueDay','payFromAccountId','statementCloseDate','statementIssueDate','paymentDueDate','statementBalance','statementBalanceAsOf','balanceAsOf','includeInOverview','note','welcomeOffer','assetDetails','ownershipShares']);

crud(app, '/api/budgets', 'budgets', ['category','monthlyLimit','note','person','group','rollover','startMonth','overrides']);
require('./backend/src/modules/savings/routes')(app,{crud,requireAuth,getDb:()=>db,readDb,saveDb,id,nowIso});
crud(app, '/api/holdings', 'holdings', ['name','symbol','assetType','account','shares','currentValue','costBasis','person']);
crud(app, '/api/loans', 'loans', ['name','lender','type','originalAmount','balance','apr','monthlyPayment','nextDueDate','payFromAccountId','person','note','includeInOverview','balanceAsOf','startDate','repaymentStartDate','maturityDate','remainingTermMonths','sourceDocument','paymentEndOfMonth','owners','reportingShares','assetAccountId','amortizationMonths','mortgageTermMonths','renewalDate']);

require('./backend/src/modules/accounts/vehicle-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,schedulerNotBefore:providerStartTime});
require('./backend/src/modules/investments/investment-history-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb});
require('./backend/src/modules/investments/investment-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,directory:DATA_DIR,round});
require('./backend/src/modules/investments/other-investment-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});
const ibkrFlex=require('./backend/src/modules/investments/ibkr-flex-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,directory:DATA_DIR,schedulerNotBefore:providerStartTime});
require('./backend/src/modules/bills/calendar-routes').install(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});
const FREQ_STEP = { weekly: d => addDays(d, 7), biweekly: d => addDays(d, 14), monthly: d => addMonths(d, 1),
  quarterly: d => addMonths(d, 3), semiannual: d => addMonths(d, 6), yearly: d => addMonths(d, 12), 'one-time': null };
require('./backend/src/modules/bills/routes')(app,{
  crud,requireAuth,getDb:()=>db,readDb,saveDb,id,todayStr:()=>torontoDay.format(new Date()),addDays,round,steps:FREQ_STEP,
});
require('./backend/src/modules/bills/document-routes')(app,{
  requireAuth,currentUser,getDb:()=>db,readDb,saveDb,id,directory:DATA_DIR,todayStr:()=>torontoDay.format(new Date()),
});
require('./backend/src/modules/forecast/funds-setup-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});
require('./backend/src/modules/imports/upload-routes')(app,{requireAuth,getDb:()=>db,readDb});
require('./backend/src/modules/transactions/capture-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,directory:DATA_DIR});
require('./backend/src/modules/payroll/payroll-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,directory:DATA_DIR});
require('./backend/src/modules/budget/budget-workspace-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});
require('./backend/src/modules/planning/planning-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});

require('./backend/src/modules/movements/movement-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id});
require('./backend/src/modules/imports/ai-routes')(app,{requireAuth,getDb:()=>db,saveDb,id,directory:DATA_DIR});
require('./backend/src/modules/transactions/attachment-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,directory:DATA_DIR});

require('./backend/src/modules/reporting/tax-document-routes')(app,{requireAuth,getDb:()=>db,id,dataDir:DATA_DIR});

// ---------- transactions ----------
require('./backend/src/modules/transactions/rule-routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,isTransferTx});
require('./backend/src/modules/imports/routes')(app,{requireAuth,getDb:()=>db,readDb,saveDb,id,ensureAccount,isTransferTx});
// The legacy import URL now stages rows; it never commits purchases automatically.
app.post('/api/import',requireAuth,(req,res)=>res.status(409).json({error:'Use /api/transaction-imports to preview and explicitly commit this CSV.'}));
function configuredChexyRate(t) {
  if (!/chexy/i.test([t.merchant,t.displayName,t.originalName,t.originalStatement].join(' '))) return undefined;
  const candidates=db.bills.filter(b=>b.paymentMethod==='chexy'&&b.category===t.category&&b.person===resolvedPerson(t)&&
    Number(b.processingFeePercent)>0&&Math.abs(Math.round(require('./backend/src/modules/bills/cost')(b)*100)-Math.round(Math.abs(t.amount)*100))<=1);
  return candidates.length===1?candidates[0].processingFeePercent:undefined;
}
function decorateTransaction(t, visibleAccounts) {
 const link=db.transferLinks.find(row=>row.id===t.transferLinkId);
 const source=db.accounts.find(row=>require('./backend/src/modules/accounts/account-ledger').belongsToAccount(t,row));
 const account=source && (!visibleAccounts || visibleAccounts.has(source.id)) ? source : null;
 const relatedAccounts=link?[link.fromAccountId,link.toAccountId].flatMap(id=>{
  if(visibleAccounts && !visibleAccounts.has(id))return [];
  const record=db.accounts.find(row=>row.id===id);
  return record?[{id,name:record.name,type:record.type}]:[];
 }):[];
 return {...t,chexyFeePercent:configuredChexyRate(t),sharedClaimId:db.reimbursements.find(c=>c.transactionId===t.id)?.id||'',
  accountId:account?.id||'',accountOwners:account?.owners?.length?account.owners:account?.person?[account.person]:[],
  displayName:t.displayName||t.merchant||t.originalStatement||'Unknown',bankStatus:t.bankStatus||'',
  originalName:t.originalName||t.originalStatement||t.merchant,reviewRequired:!t.reviewed&&!!(t.reviewRequired||t.reviewAssignee),
  relatedAccounts,transferLink:link?{id:link.id,kind:link.kind,
   ...(relatedAccounts.some(row=>row.id===link.fromAccountId)&&{fromAccountId:link.fromAccountId}),
   ...(relatedAccounts.some(row=>row.id===link.toAccountId)&&{toAccountId:link.toAccountId})}:null};
}

require('./backend/src/modules/transactions/read-routes')(app,{
  requireAuth,getDb:()=>db,readDb:readFinancialDb,decorateTransaction,resolvedPerson,isTransferTx,alreadySeparated,categoryCatalog,summarise,flowKind,round,
});
require('./backend/src/modules/categories/routes')(app,{requireAuth,getDb:()=>db,saveDb,id});

app.get('/api/transaction-options',requireAuth,(req,res)=>{const view=readDb(req);res.json({categories:categoryCatalog(db),merchants:[...new Set(view.transactions.map(t=>t.displayName||t.merchant).filter(Boolean))].sort(),accounts:view.accounts.map(a=>({id:a.id,name:a.name})),owners:[...new Set(view.transactions.flatMap(t=>[resolvedPerson(t),...(t.splits||[]).map(s=>s.person)]).filter(Boolean))].sort(),tags:[...new Set(view.transactions.flatMap(t=>String(t.tags||'').split(/[,;]/).map(x=>x.trim()).filter(Boolean)))].sort(),goals:view.buckets.map(g=>({id:g.id,name:g.name}))});});
app.get('/api/transactions/:id',requireAuth,(req,res)=>{const view=readFinancialDb(req);const t=view.transactions.find(t=>t.id===req.params.id);if(!t)return res.status(404).json({error:'Transaction not found in this owner view.'});res.json({transaction:{...decorateTransaction(t,new Set(view.accounts.map(account=>account.id))),flow:flowKind(t,db.categories),splitRevision:require('./backend/src/modules/transactions/split-validation').revision(t),personResolved:resolvedPerson(t),isTransfer:isTransferTx(t),alreadySeparated:alreadySeparated(t,db.transactions)}});});
require('./backend/src/modules/transactions/write-routes')(app,{
  requireAuth,getDb:()=>db,readDb,saveDb,id,nowIso,resolvedPerson,isTransferTx,round,
});

// ---------- dashboard ----------

require('./backend/src/modules/dashboard/routes').registerDashboardRoutes(app, {
  requireAuth, getDb: () => db, readFinancialDb, summarise, round, isTransferTx, partnerBalances: (transfers = db.transfers) => netPartnerBalances(db, transfers, round),
  alertStates: (viewer, scope) => store.dashboardAlertStates(viewer, scope),
  investmentIssues: ibkrFlex.issues,
  saveAlertState: (viewer, scope, key, condition, state) => store.setDashboardAlertState(viewer, scope, key, condition, state),
});
const { torontoDay } = require('./backend/src/modules/dashboard/report');
require('./backend/src/modules/reporting/routes')(app,{requireAuth,readFinancialDb,getDb:()=>db,saveDb,id});
registerSummaryRoutes(app, { requireAuth, getDb: () => db, readDb, readFinancialDb, summarise, isTransferTx, round, todayStr });

registerLoanRoutes(app, { requireAuth, readDb, today: todayStr, round });

require('./backend/src/modules/forecast/coverage-routes').registerCoverageRoutes(app, { requireAuth, getDb: () => db, readDb, todayStr, round, steps: FREQ_STEP });

registerTransferRoutes(app, { requireAuth, getDb: () => db, readDb, saveDb, id, nowIso, round });

if (verification) require('./scripts/dashboard-sample-routes').registerSampleRoutes(app, { requireAuth, getDb: () => db, saveDb, id, todayStr, nowIso, isTransferTx });
app.get('/api/export', requireAuth, (req, res) => {
  const { billDocuments, ...view }=readDb(req);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="pulse-backup.json"');
  res.send(JSON.stringify({ exportedAt: nowIso(), viewOwner:String(req.query.scopeOwner||''), ...view, scheduledTransfers:view.scheduledTransfers?.filter(row=>require('./backend/src/modules/bills/scheduled-transfers').canSeeTransfer(row,req.user.name)), transactionImports:undefined,payrollImports:undefined,payrollRecords:view.payrollRecords?.filter(r=>!req.query.scopeOwner||r.person===req.query.scopeOwner).map(({sourceText,...r})=>r),savedViews:undefined,transactionEvents:undefined, users: undefined, sessions: undefined }, null, 2));
});
app.get('/health', (_req, res) => res.json({ ok: true, version: 3, storage: 'sqlite', ...(release && { release }) }));

app.get(['/signin','/dashboard','/accounts','/accounts/:id','/accounts/loans/:id','/transactions','/transactions/:tabOrId','/transactions/categories/:name','/transactions/groups/:name','/transactions/merchants/:name','/cash-flow','/reports','/forecast','/payroll','/tools','/funds-check','/calendar','/budget','/savings','/goals','/recurring','/payoff','/investments','/import','/settings'],(_req,res)=>res.sendFile(path.join(__dirname,'public/index.html')));

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request contains invalid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
  console.error(err.message);
  res.status(500).json({ error: 'The change could not be saved. Reload and try again.' });
});
const server=app.listen(PORT, HOST, () => console.log(`Pulse listening on http://${HOST || 'localhost'}:${server.address().port} · SQLite storage`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{store.close();process.exit(0);}));
