'use strict';
const {parseCsv}=require('./csv');
const aliases={pending:['pending','status','transaction status'],posted:['bank posted date','posted date','posting date','booking date','date processed'],date:['date','transaction date','posting date','posted date','posted','booking date','value date'],merchant:['merchant','description','payee','name','transaction description','details','narrative','memo description'],amount:['amount','transaction amount','net amount','cad amount'],debit:['debit','withdrawal','withdrawals','debits','money out','paid out','withdrawal amount'],credit:['credit','deposit','deposits','credits','money in','paid in','deposit amount'],account:['account','account name'],person:['person','owner','household member'],category:['category'],notes:['notes','memo'],mcc:['mcc','merchant category code'],id:['id','transaction id'],pulseId:['pulse transaction id','pulse id','pulse_transaction_id'],tags:['tags','tag','labels'],original:['original statement'],partial:['pulse row scope'],splits:['pulse split allocations']};
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const headerKey=s=>String(s).trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const cardProfiles = [
  { name: 'amex', institution: /\bamex\b|american express/i, required: ['date', 'date processed', 'description', 'card member', 'account #', 'amount'], amountSign: 'inverted' },
  { name: 'scotia', institution: /scotia/i, required: ['date', 'description', 'sub description', 'status', 'type of transaction', 'amount', 'associated card number'] },
  { name: 'rogers', institution: /rogers/i, required: ['date', 'posted date', 'reference number', 'activity status', 'card number', 'merchant name', 'amount'], amountSign: 'inverted', columns: { merchant: 'merchant name', pending: 'activity status', id: 'reference number' } },
];
const td = {
  name: 'td', institution: /\btd\b|toronto.dominion/i, dateFormat: 'mdy',
  columns: { date: 'column 1', merchant: 'column 2', debit: 'column 3', credit: 'column 4' },
};
const paymentDescription = /^(?:pre[ -]?authorized payment|payment received|(?:auto\s+)?payment\s*[-–]?\s*thank[ -]?you|automatic payment)\b/i;
const numeric=s=>{if(!s)return 0;const cleaned=s.replace(/[,$£€\s]/g,'');if(/^\(.*\)$/.test(cleaned))return -Number(cleaned.slice(1,-1));return Number(cleaned);};
function normalizeBankText(text){text=require('./splits').normalizeCsv(text);const first=text.replace(/^\uFEFF/,'').split(/\r?\n/)[0];const delimiter=[',',';','\t'].sort((a,b)=>parseCsv(first,b)[0]?.length-parseCsv(first,a)[0]?.length)[0];if(delimiter===',')return text;return parseCsv(text,delimiter).map(row=>row.map(v=>'\"'+v.replace(/\"/g,'\"\"')+'\"').join(',')).join('\n');}
function bankLayout(text, hasHeader) {
  const rows = parseCsv(normalizeBankText(text));
  const fields = rows[0] || [];
  const first = fields.map(headerKey);
  const tdRow = (row) => {
    const [date, description, debit, credit, balance] = row.map((v) => v.trim());
    return row.length === 5 && /^\d{2}\/\d{2}\/\d{4}$/.test(date) && description &&
      Boolean(debit) !== Boolean(credit) && numeric(debit || credit) > 0 && balance && Number.isFinite(numeric(balance));
  };
  const runningBalanceMatches = (row, next) => Math.round((numeric(row[4]) - numeric(next[4])) * 100) ===
    Math.round((numeric(row[2]) - numeric(row[3])) * 100);
  const tdEvidence = fields.length === 5 && rows.every(tdRow) && (
    !hasHeader || (rows.length === 1 ? paymentDescription.test(fields[1]) :
      rows.slice(0, -1).every((row, i) => runningBalanceMatches(row, rows[i + 1])))
  );
  const profile = tdEvidence ? td : hasHeader ? cardProfiles.find(({ required }) => required.every((key) => first.includes(key))) : null;
  hasHeader = hasHeader && profile !== td;
  const headers = hasHeader ? rows.shift() || [] : fields.map((_, i) => `Column ${i + 1}`);
  return { rows, headers, lower: headers.map(headerKey), hasHeader, profile };
}

function inspectBankCsv(text, { hasHeader = true } = {}) {
  const layout = bankLayout(text, hasHeader);
  const { rows, headers, lower, profile } = layout;
  const indices = columnIndices(lower, profile);
  return {
    headers, columns: Object.fromEntries(Object.entries(indices).map(([key, index]) => [key, headers[index] || ''])),
    samples: rows.slice(0, 3), hasHeader: layout.hasHeader, profile: profile?.name,
    dateFormat: profile?.dateFormat, amountSign: profile?.amountSign,
    signature: require('node:crypto').createHash('sha256').update(JSON.stringify([layout.hasHeader, lower])).digest('hex'),
  };
}

function columnIndices(lower, profile, columns = {}) {
  return Object.fromEntries(Object.entries(aliases).map(([key, names]) => {
    const preferred = profile?.columns?.[key];
    const candidates = columns[key] ? [headerKey(columns[key])] : preferred ? [preferred, ...names] : names;
    return [key, candidates.map((name) => lower.indexOf(name)).find((index) => index >= 0) ?? -1];
  }));
}

function suggestBankAccount(accounts, profileName) {
  const profile = [td, ...cardProfiles].find(({ name }) => name === profileName);
  if (!profile) return null;
  const candidates = accounts.filter((account) => account.type === 'credit' &&
    profile.institution.test([account.institution, account.name, ...(account.nameAliases || [])].join(' ')));
  return candidates.length === 1 ? candidates[0] : null;
}

function canonicalBankCsv(text,{columns={},dateFormat,amountSign,account='',owner='',hasHeader=true}={}, {sampleSize}={}){
 const {rows,headers,lower,profile}=bankLayout(text,hasHeader);
 dateFormat ||= profile?.dateFormat || 'auto';
 amountSign ||= profile?.amountSign || 'signed';
 if(!['auto','mdy','dmy'].includes(dateFormat)||!['signed','inverted'].includes(amountSign))throw Error('Choose a supported bank date format and amount direction.');
 if(!rows.length)throw Error('Choose a CSV with transactions.');

 const currencyColumn=lower.indexOf('currency');if(currencyColumn>=0&&rows.some(r=>r[currencyColumn]&&!['CAD','CA$'].includes(String(r[currencyColumn]).trim().toUpperCase())))throw Error('Convert non-CAD amounts before importing. Pulse does not apply exchange rates.');
 const indices=columnIndices(lower,profile,columns);
 if(indices.date<0||indices.merchant<0||(indices.amount<0&&(indices.debit<0&&indices.credit<0)))throw Error('Map Date, Description, and either Amount or Debit/Credit columns.');
 if(indices.amount<0&&indices.debit>=0&&indices.debit===indices.credit)throw Error('Choose different columns for Money out and Money in.');
 if(indices.account<0&&!account&&!sampleSize)throw Error('Choose the bank account for a CSV without an Account column.');
 const value=(r,k)=>indices[k]>=0?String(r[indices[k]]||'').trim():'';
 const date=s=>{if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);const named=s.match(/^(\d{1,2}) ([a-z]{3}) (\d{4})$/i);if(named){const month=months.indexOf(named[2].toLowerCase())+1;if(month)return `${named[3]}-${String(month).padStart(2,'0')}-${named[1].padStart(2,'0')}`;}const m=s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);if(!m)return s;if(dateFormat==='auto'&&Number(m[1])<=12&&Number(m[2])<=12)throw Error('Ambiguous bank dates. Choose Month/Day/Year or Day/Month/Year.');const dmy=dateFormat==='dmy'||dateFormat==='auto'&&Number(m[1])>12;return `${m[3]}-${String(dmy?m[2]:m[1]).padStart(2,'0')}-${String(dmy?m[1]:m[2]).padStart(2,'0')}`;};
 const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const output=[['Date','Merchant','Amount','Account','Owner','Category','Notes','Original Statement','MCC','Id','Pulse Transaction ID','Tags','Pulse Row Scope','Pulse Split Allocations','Bank Posted Date','Pending']];
 const typeIndex = lower.indexOf('type of transaction');
 const evidence = profile ? [] : undefined;
 for(const r of sampleSize ? rows.slice(0,sampleSize) : rows){
  const status=value(r,'pending').toLowerCase(), postedDate=value(r,'posted');
  const pending=['true','pending'].includes(status)?'true':['false','posted','completed','settled'].includes(status)?'false':'';
  const merchant=value(r,'merchant'), rawAmount=value(r,'amount');
  let amount=indices.amount>=0?(rawAmount?numeric(rawAmount):NaN)*(amountSign==='inverted'?-1:1):(value(r,'debit')||value(r,'credit')?Math.abs(numeric(value(r,'credit')))-Math.abs(numeric(value(r,'debit'))):NaN);
  if(profile?.name==='scotia'){
   const direction=String(r[typeIndex]||'').trim().toLowerCase();
   amount=direction==='credit'?Math.abs(amount):direction==='debit'?-Math.abs(amount):NaN;
  }
  const category=value(r,'category')||(profile&&amount>0&&paymentDescription.test(merchant)?'Credit Card Payment':'Uncategorized');
  output.push([date(value(r,'date')),merchant,Number.isFinite(amount)?amount:'Invalid amount',value(r,'account')||account,value(r,'person')||owner,category,value(r,'notes'),indices.original>=0?value(r,'original'):value(r,'pulseId')?'':merchant,value(r,'mcc'),value(r,'id')?'bank:'+String(value(r,'account')||account)+':'+value(r,'id'):'',value(r,'pulseId'),value(r,'tags'),value(r,'partial'),value(r,'splits'),postedDate?date(postedDate):'',pending]);
  evidence?.push(Object.fromEntries(headers.map((header,index)=>[header,r[index]??''])));
 }
  return {csvText:output.map(r=>r.map(cell).join(',')).join('\n'),headers,mapping:indices,evidence,profile:profile?.name};
}
module.exports={canonicalBankCsv,inspectBankCsv,normalizeBankText,suggestBankAccount};
