'use strict';
const {reportingMatch,reportingCents,observationIdentity}=require('./asset-ownership.cts');
const { validDate } = require('../payroll/payroll');
const cents = value => Math.round((Number(value) || 0) * 100);
const GROUPS = [
  { id: 'investments', label: 'Investments' },
  { id: 'credit', label: 'Credit cards' },
  { id: 'cash', label: 'Cash & savings' },
  { id: 'loans', label: 'Loans' },
  { id: 'other', label: 'Other assets' }
];
function records(db) {
  return [...db.accounts.map(a => ({ ...a, key: 'account:' + a.id, kind: 'account',
    group: a.type === 'credit' ? 'credit' : a.type === 'investment' ? 'investments' : ['checking', 'savings', 'cash'].includes(a.type) ? 'cash' : 'other' })),
  ...db.loans.map(l => ({ ...l, key: 'loan:' + l.id, kind: 'loan', type: 'loan', institution: l.lender || '', group: 'loans' }))];
}
function captureBalances(db, at = new Date().toISOString()) {
  db.balanceHistory ||= [];
  const latest = new Map(db.balanceHistory.map(h => [h.key, h]));
  const live = records(db);
  const keys = new Set(live.map(a => a.key));
  let changed = false;
  for (const a of live) {
    const balanceCents = cents(a.balance);
    const last = latest.get(a.key);
    if (last && !last.deleted && last.balanceCents === balanceCents && last.person === (a.person || '') && last.group === a.group&&JSON.stringify(observationIdentity(last))===JSON.stringify(observationIdentity(a))) continue;
    db.balanceHistory.push({ key: a.key, at, balanceCents, ...observationIdentity(a),group: a.group, deleted: false });
    changed = true;
  }
  for (const [key, last] of latest) {
    if (!keys.has(key) && !last.deleted) {
      db.balanceHistory.push({ ...last, at, balanceCents: 0, deleted: true });
      changed = true;
    }
  }
  return changed;
}
const torontoDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'});
function historyDate(point){
  // Imported and ledger dates are bank calendar dates. Live captures are timestamps.
  if(point.source||point.at.endsWith('T00:00:00Z'))return point.at.slice(0,10);
  const observed=new Date(point.at);
  return Number.isFinite(observed.getTime())?torontoDate.format(observed):point.at.slice(0,10);
}
function withStatementObservations(db, history, today) {
  const approved = new Map((db.investmentImports || [])
    .filter(stage => (stage.kind === 'snapshot' || stage.brokerVerified) &&
      (stage.status === 'saved' || stage.flex?.valuationApplied))
    .map(stage => [stage.id, stage]));
  if (!approved.size) return history;
  const accounts = new Set(db.accounts.filter(account => account.type === 'investment')
    .map(account => 'account:' + account.id));
  const existing = new Set(history.filter(point => accounts.has(point.key))
    .map(point => JSON.stringify([point.key, historyDate(point)])));
  const statements = new Map();
  const flexClosings = new Map();
  for (const snapshot of db.investmentSnapshots || []) {
    const source = approved.get(snapshot.importId);
    if (snapshot.kind !== 'account' || !source || source.accountId !== snapshot.accountId ||
        source.valueDate !== snapshot.date || !snapshot.person ||
        !validDate(snapshot.date) || snapshot.date > today ||
        !Number.isFinite(snapshot.valueCAD) || snapshot.valueCAD < 0) continue;
    const key = 'account:' + snapshot.accountId;
    const dateKey = JSON.stringify([key, snapshot.date]);
    const flex = source.kind === 'flex' && source.flex?.valuationApplied;
    if (!accounts.has(key) || existing.has(dateKey) && !flex) continue;
    const value = cents(snapshot.valueCAD);
    if (!Number.isSafeInteger(value)) continue;
    if (flex) {
      const previous = flexClosings.get(dateKey);
      if (!previous || previous.createdAt <= source.createdAt) flexClosings.set(dateKey, {
        key, at:snapshot.date+'T23:59:59.999Z', balanceCents:value, createdAt:source.createdAt,
        ...observationIdentity(snapshot), group:'investments', deleted:false, source:'IBKR Flex closing statement',
      });
      continue;
    }
    const previous = statements.get(dateKey);
    if (previous === null || previous &&
        (previous.balanceCents !== value || previous.person !== snapshot.person)) {
      statements.set(dateKey, null);
    } else if (!previous) {
      statements.set(dateKey, {
        key, at: snapshot.date + 'T00:00:00.000Z', balanceCents: value,
        ...observationIdentity(snapshot), group: 'investments', deleted: false,
        source: 'Verified investment statement',
      });
    }
  }
  const effective = history.filter(point => point.deleted || !flexClosings.has(JSON.stringify([point.key, historyDate(point)])));
  for (const [key, point] of flexClosings) statements.set(key, point);
  return [...effective, ...[...statements.values()].filter(Boolean)]
    .sort((left, right) => left.at.localeCompare(right.at));
}
function signed(h, owner) { return (h.group === 'credit' || h.group === 'loans' ? -1 : 1) * reportingCents(h,h.balanceCents,owner); }
function overview(db, { owner = '', group = '', account = '', query = '', minAmount, maxAmount, period, range, frequency='monthly', days = 30, includeAttribution = false, today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()) } = {}) {
  const all = records(db);
  const validMin=minAmount!==undefined&&minAmount!==''&&Number.isFinite(Number(minAmount));
  const validMax=maxAmount!==undefined&&maxAmount!==''&&Number.isFinite(Number(maxAmount));
  const cohort=all.filter(a=>(!query||`${a.name} ${a.person||''} ${a.institution||''}`.toLowerCase().includes(query.toLowerCase()))&&(!account||a.key===account)&&(!validMin||Math.abs(cents(a.balance))>=Math.round(Number(minAmount)*100))&&(!validMax||Math.abs(cents(a.balance))<=Math.round(Number(maxAmount)*100)));
  const keys=new Set(cohort.map(a=>a.key));
  const match = a => reportingMatch(a,owner) && (!group || a.group === group) && ((!account&&!query&&!validMin&&!validMax)||keys.has(a.key));
  const hiddenKeys=new Set(all.filter(a=>a.includeInOverview===false).map(a=>a.key));
  const graphMatch=a=>match(a)&&(!hiddenKeys.has(a.key)||!!account);
  const history = withStatementObservations(db, require('./account-ledger').history(db,today), today);
  const latest = new Map(history.map(h => [h.key, h]));
  const items = all.filter(a=>!a.archived&&match(a)).map(a => ({ ...a, balance: cents(a.balance) / 100, reportingBalance: reportingCents(a,cents(a.balance),owner)/100,
    balanceRecordedAt: latest.get(a.key)?.at || null,
    history: history.filter(h => h.key === a.key && !h.deleted && reportingMatch(h,owner)).map(h => ({ date: historyDate(h), balance: reportingCents(h,h.balanceCents,owner) / 100 })) }));
  let assetsCents = 0, liabilitiesCents = 0;
  const assets = [], liabilities = [];
  const groups = GROUPS.map(g => {
    const members = items.filter(a => a.group === g.id);
    let asset = 0, liability = 0;
    for (const a of members.filter(a=>account||a.includeInOverview!==false)) {
      const value = signed({ ...a, balanceCents: cents(a.balance) },owner);
      asset += Math.max(0, value); liability += Math.max(0, -value);
    }
    assetsCents += asset; liabilitiesCents += liability;
    if (asset) assets.push({ ...g, total: asset / 100 });
    if (liability) liabilities.push({ ...g, total: liability / 100 });
    return { ...g, items: members, total: members.reduce((sum, a) => sum + cents(a.reportingBalance), 0) / 100 };
  }).filter(g => g.items.length);
  // Last recorded balances are carried forward; nothing is inferred before the first observation.
  const byDate = new Map();
  const state = new Map();
  const through = range?.end && range.end < today ? range.end : today;
  for (const h of history) {
    if (historyDate(h) > through) continue;
    state.set(h.key, h);
    const totals = { assets: {}, liabilities: {} };
    for (const a of state.values()) {
      if (a.deleted || !graphMatch(a)) continue;
      const value = signed(a,owner), side = value >= 0 ? totals.assets : totals.liabilities;
      side[a.group] = (side[a.group] || 0) + Math.abs(value);
    }
    const assets = GROUPS.filter(g => totals.assets[g.id]).map(g => ({ ...g, total: totals.assets[g.id] / 100 }));
    const liabilities = GROUPS.filter(g => totals.liabilities[g.id]).map(g => ({ ...g, total: totals.liabilities[g.id] / 100 }));
    const totalAssets = Object.values(totals.assets).reduce((n,v) => n+v, 0);
    const totalLiabilities = Object.values(totals.liabilities).reduce((n,v) => n+v, 0);
    byDate.set(historyDate(h), { value:(totalAssets-totalLiabilities)/100, totalAssets:totalAssets/100, totalLiabilities:totalLiabilities/100, assets, liabilities });
  }
  let points = [...byDate].map(([date, totals]) => ({ date, ...totals }));
  // Only show dates after the selected records first became observable.
  const firstPoint = history.find(h => !h.deleted && graphMatch(h));
  const first=firstPoint&&historyDate(firstPoint);
  points = first ? points.filter(p => p.date >= first) : [];
  if (points.length && points.at(-1).date < through) points.push({ ...points.at(-1), date: through });
  const start = new Date(today + 'T00:00:00Z');
  if(period==='ytd'){start.setUTCMonth(0,1);}
  else if(period==='all'&&first){start.setTime(Date.parse(first+'T00:00:00Z'));}
  else if(['1m','3m','6m','1y'].includes(period)){
    const day=start.getUTCDate(),months={'1m':1,'3m':3,'6m':6,'1y':12}[period];
    start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-months);
    const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
    start.setUTCDate(Math.min(day,end.getUTCDate()));
  }else start.setUTCDate(start.getUTCDate()-days);
  const from = range?.start || start.toISOString().slice(0, 10);
  const before = from <= through ? points.filter(p => p.date < from).at(-1) : undefined;
  points = points.filter(p => p.date >= from);
  if (before) points.unshift({ ...before, date: from });
  let breakdown = [];
  if (points.length) {
    const month = new Date(points[0].date.slice(0,7) + '-01T00:00:00Z');
    while (month.toISOString().slice(0,10) <= through) {
      const next = new Date(month); next.setUTCMonth(next.getUTCMonth()+1);
      const end = new Date(next - 864e5).toISOString().slice(0,10);
      const date = end < through ? end : through;
      const closing = points.filter(p => p.date <= date).at(-1);
      if (closing) breakdown.push({ ...closing, date, month:date.slice(0,7) });
      month.setUTCMonth(month.getUTCMonth()+1);
    }
  }
  if(frequency!=='monthly'){
    const buckets=new Map();
    for(const point of breakdown){
      const key=frequency==='yearly'?point.month.slice(0,4):point.month.slice(0,4)+'-Q'+Math.ceil(Number(point.month.slice(5,7))/3);
      buckets.set(key,{...point,periodKey:key});
    }
    breakdown=[...buckets.values()];
  }
  breakdown=breakdown.map((p,i)=>{
    const previous=breakdown[i-1];const delta=(side)=>Object.fromEntries(GROUPS.map(g=>[g.id,previous?Math.round(((p[side].find(x=>x.id===g.id)?.total||0)-(previous[side].find(x=>x.id===g.id)?.total||0))*100)/100:null]));
    return {...p,assetChanges:delta('assets'),liabilityChanges:delta('liabilities'),change:previous?Math.round((p.value-previous.value)*100)/100:null};
  });
  const netWorth = (assetsCents - liabilitiesCents) / 100;
  const change = points.length > 1 ? Math.round((points.at(-1).value - points[0].value) * 100) / 100 : null;
  const accountCoverage = { added: 0, removed: 0 };
  const openingDate = before && change !== null ? new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10) : points[0]?.date ?? null;
  const closingDate = points.at(-1)?.date ?? null;
  const excluded = new Set();
  const coverageEntries = [];
  const observations = new Map();
  if (points.length > 1) {
    const opening = new Map();
    const closing = new Map();
    for (const entry of history) {
      const date = historyDate(entry);
      if (date <= openingDate) opening.set(entry.key, entry);
      if (date <= closingDate) closing.set(entry.key, entry);
    }
    const included = entry => entry && !entry.deleted && graphMatch(entry);
    if (includeAttribution) for (const record of all.filter(row => graphMatch(row))) {
      const boundary = point => included(point) ? { date: historyDate(point), amount: signed(point,owner) / 100, source: point.source || 'Recorded balance',
        ...(point.assetValuationEvidence?.source && { assetValuationSource: point.assetValuationEvidence.source }) } : null;
      observations.set(record.key, [boundary(opening.get(record.key)), boundary(closing.get(record.key))]);
    }
    for (const [key, entry] of closing) if (included(entry) && !included(opening.get(key))) {
      accountCoverage.added++;
      excluded.add(key);
      coverageEntries.push({ key, cents: signed(entry,owner), date: closingDate });
    }
    for (const [key, entry] of opening) if (included(entry) && !included(closing.get(key))) {
      accountCoverage.removed++;
      excluded.add(key);
      coverageEntries.push({ key, cents: -signed(entry,owner), date: openingDate });
    }
  }
  const revaluations = [], allocationChanges = [];
  if (includeAttribution && change !== null) {
    const previousByKey = new Map();
    for (const entry of history) {
      const prior = previousByKey.get(entry.key);
      const date = historyDate(entry);
      if (prior && !prior.deleted && date > openingDate && date <= closingDate && !excluded.has(entry.key) && graphMatch(prior) && graphMatch(entry) && JSON.stringify([prior.ownershipShares,prior.reportingShares])!==JSON.stringify([entry.ownershipShares,entry.reportingShares])) {
        const adjustment = signed({...entry,balanceCents:prior.balanceCents},owner)-signed(prior,owner);
        if(adjustment)allocationChanges.push({key:entry.key,date,cents:adjustment});
      }
      // An observed principal can supersede a calculated installment. Attribute
      // only the difference from that installment, never the entire loan change.
      if (entry.source === 'loan-document-update' && entry.group === 'loans' &&
        ['loan-payment-history','loan-payment-ledger'].includes(prior?.source) && !prior.deleted &&
        date > openingDate && date <= closingDate && !excluded.has(entry.key) &&
        graphMatch(prior) && graphMatch(entry)) {
        const adjustment = signed(entry,owner) - signed({...entry,balanceCents:prior.balanceCents},owner);
        if (adjustment) allocationChanges.push({key:entry.key,date,cents:adjustment,principalCorrection:true});
      }
      if (entry.source === 'verified-asset-valuation' && prior && !prior.deleted &&
        date > openingDate && date <= closingDate && !excluded.has(entry.key) &&
        graphMatch(prior) && graphMatch(entry)) {
        revaluations.push({ key: entry.key, date, cents: signed(entry,owner) - signed({...entry,balanceCents:prior.balanceCents},owner) });
      }
      previousByKey.set(entry.key, entry);
    }
    for (const record of all) {
      if (record.assetDetails?.kind !== 'vehicle' || revaluations.some(point => point.key === record.key)) continue;
      const [first, last] = observations.get(record.key) || [];
      if (first?.assetValuationSource && first.assetValuationSource === last?.assetValuationSource &&
          first.date < last.date && cents(last.amount) !== cents(first.amount)) {
        revaluations.push({ key: record.key, date: last.date, cents: cents(last.amount) - cents(first.amount),
          name: record.name + ' · ' + last.assetValuationSource });
      }
    }
  }
  const attribution = includeAttribution ? require('./net-worth-attribution').attribution(db, {
    owner, records: all.filter(record => graphMatch(record) && !excluded.has(record.key) &&
      observations.has(record.key) && (!record.archived || observations.get(record.key).some(point => point?.amount))),
    opening: change === null ? null : points[0].value, closing: points.at(-1)?.value ?? null,
    openingDate, closingDate, observations, coverageEntries: coverageEntries.map(entry => ({
      ...entry, name: all.find(record => record.key === entry.key)?.name || 'Previously recorded account',
      investment: all.find(record => record.key === entry.key)?.type === 'investment',
    })), revaluations, allocationChanges, includeShared: !account && !group && !query && !validMin && !validMax,
  }) : undefined;
  if (attribution) {
    const visible = items.filter(item => account || item.includeInOverview !== false);
    attribution.balances = {
      total: visible.length,
      available: visible.filter(item => Number.isFinite(item.balance) && (item.balanceAsOf || item.balanceRecordedAt)).length,
      comparable: visible.filter(item => observations.get(item.key)?.every(Boolean)).length,
    };
  }
  return { groups, assets, liabilities, totalAssets: assetsCents / 100, totalLiabilities: liabilitiesCents / 100,
    netWorth, accountCoverage, attribution, history: points, breakdown, frequency, periodStart:from, changePercent:change!==null&&points[0]?.value>0?Math.round(change/points[0].value*1000)/10:null, accountOptions:all.filter(a=>!a.archived&&reportingMatch(a,owner)).map(a=>({value:a.key,label:a.name})), historyStart: first || null, change, hiddenCount:items.filter(a=>a.includeInOverview===false).length,
    owners: [...new Set(all.map(a => a.person).filter(Boolean))].sort(), count: items.length };
}
module.exports = { captureBalances, overview, historyDate };
