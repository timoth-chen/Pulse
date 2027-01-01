"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { emptyDb } = require("../backend/src/database/storage");
const { positionReport } = require("../backend/src/modules/investments/investment-import");
const { approveStatement, interval } = require("../backend/src/modules/investments/broker-statement");
const { extractFields } = require("../backend/src/modules/bills/document-fields");
const { validate } = require("../backend/src/modules/transactions/split-validation");
const links = require("../backend/src/modules/transactions/settlements");
const transfers = require("../backend/src/modules/bills/scheduled-transfers");
const { scopedDb } = require("../backend/src/app/owner-scope");

function report(day, price) {
  const stock = 10 * price * 1.25;
  const close = stock + 5;
  const period = day === 1 ? "June 1, 2026" : "June 1, 2026 - June 2, 2026";
  return [
    'Statement,Data,Period,"' + period + '"',
    'Account Information,Data,Account,DEMO',
    'Account Information,Data,Base Currency,CAD',
    'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value',
    'Open Positions,Data,Summary,Stocks,USD,DEMO,10,1,7,70,' + price + ',' + price * 10,
    'Net Asset Value,Data,Stock,100,' + stock + ',0,' + stock,
    'Net Asset Value,Data,Cash,5,5,0,5',
    'Net Asset Value,Data,Total,105,' + close + ',0,' + close,
    'Cash Report,Data,Ending Cash,Base Currency Summary,5',
    'Cash Report,Data,Ending Cash,CAD,5',
    'Change in NAV,Data,Starting Value,105',
    'Change in NAV,Data,Mark-to-Market,' + (stock-100),
    'Change in NAV,Data,Ending Value,' + close,
    'Mark-to-Market Performance Summary,Data,Total,,,,,,' + (stock-100),
    'Mark-to-Market Performance Summary,Data,Total,,,,,,0',
    'Realized & Unrealized Performance Summary,Data,Stocks,DEMO,0,0,0,0,0,0',
  ].join("\n");
}

test("statement evidence preserves native cost and requires compatible closing totals", () => {
  const db = emptyDb();
  const account = { id: "demo", person: "Avery", brokerAccountId: "DEMO", balanceAsOf: "2026-06-02", balance: 155 };
  const daily = positionReport(report(1,10));
  const full = positionReport(report(2,12));
  assert.equal(full.positions[0].nativeCostBasis, 70);
  assert.equal(full.positions[0].costBasis, "");
  assert.equal(full.positions[0].averageCost, 7);
  assert.equal(full.positions[0].fxRate, 1.25);
  assert.equal(positionReport(report(2,12).replace("Ending Cash,CAD,5","Ending Cash,CAD,6")).brokerStatement, undefined);
  for (const [i, source] of [daily, full].entries()) {
    const item = { ...source, id: String(i), status: "saved", accountId: account.id, owner: "Avery" };
    db.investmentImports.push(item);
    approveStatement(db, account, item, () => String(i));
  }
  assert.equal(account.balance, 155);
  assert.equal(db.investmentSnapshots.length, 2);
  const points = [{ date: "2026-06-01", amount: 130 }, { date: "2026-06-02", amount: 155 }];
  assert.equal(interval(db,account,points,points[0].date,points[1].date).components.stockMark,25);
  db.investmentActivities.push({ accountId: "demo", date: "2026-06-02", activityType: "Trade" });
  assert.equal(interval(db,account,points,points[0].date,points[1].date),undefined);
});

test("a verified consecutive daily statement moves the opening close forward by one day", () => {
  const db = emptyDb();
  const account = { id: "demo", person: "Avery", balanceAsOf: "2026-06-03", balance: 155 };
  const statement = (from, end, opening, closing) => ({
    accountId: account.id, owner: "Avery", status: "saved", brokerVerified: true,
    brokerStatement: { from, end, opening, closing, components: { stockMark: closing - opening } },
  });
  db.investmentImports = [
    statement("2026-06-01","2026-06-01",105,130),
    statement("2026-06-01","2026-06-03",105,155),
    statement("2026-06-02","2026-06-02",130,140),
  ];
  const points = [{ date: "2026-06-02", amount: 140 }, { date: "2026-06-03", amount: 155 }];
  const result = () => interval(db, account, points, points[0].date, points[1].date);
  assert.equal(result().components.stockMark, 15);
  assert.equal(result().rounding, 0);
  const daily = db.investmentImports[2];
  const repeated=[{date:'2026-06-03',amount:140},{date:'2026-06-04',amount:155}];
  db.investmentImports[1].brokerStatement.end='2026-06-04';
  db.balanceHistory=['2026-06-02','2026-06-03'].map(date=>({
    key:'account:demo',person:'Avery',at:date+'T12:00:00Z',balanceCents:14000
  }));
  const carried=()=>interval(db,account,repeated,'2026-06-03','2026-06-04');
  assert.equal(carried().components.stockMark,15);
  assert.equal(interval(db,account,repeated,'2026-06-04','2026-06-04'),undefined);
  db.balanceHistory[0].balanceCents=13999;
  assert.equal(carried(),undefined);
  db.investmentImports[1].brokerStatement.end='2026-06-03';
  daily.brokerStatement.opening = 129;
  assert.equal(result(), undefined);
  daily.brokerStatement.opening = 130;
  db.investmentImports.push(structuredClone(daily));
  assert.equal(result(), undefined);
  db.investmentImports.pop();
  db.investmentImports[0].brokerVerified = false;
  assert.equal(result(), undefined);
});

test("Canadian statement layouts recognize new balances, minimums and distinct due dates", () => {
  for (const [header,period] of [
    ["TD® Aeroplan Visa Infinite","Statement period: May 1, 2026 to May 31, 2026"],
    ["www.rogersbank.com","Statement period May 1, 2026 - May 31, 2026"],
    ["American Express Cobalt Card","XXXX XXXXX7 80001 May 1, 2026 May 31, 2026"],
  ]) {
    const fields = extractFields([header,period,"Previous balance $22.00","New Balance $145.10",
      "Minimum Payment $10.00","Payment Due Date Jun. 15, 2026"].join("\n")).fields;
    assert.deepEqual([fields.kind,fields.statementBalance,fields.minimum,fields.periodStart,fields.periodEnd,fields.dueDate],
      ["card",145.10,10,"2026-05-01","2026-05-31","2026-06-15"]);
  }
});

test("a signed settlement clears opposite scheduled obligations without a fabricated counterpart", () => {
  const db = emptyDb();
  const today = "2026-06-15";
  db.accounts = [{ id: "cash", type: "checking", person: "Avery" }, { id: "peer", type: "checking", person: "Morgan" }];
  const tx = { id:"posted", person:"Avery", accountId:"cash", amount:30, date:today, category:"Transfer" };
  db.transactions = [tx];
  db.scheduledTransfers = [100,60,10].map((amount,i) => ({
    id: String(i), amount, date: today, label: "Plan "+i, frequency: "once",
    fromPerson: i ? "Avery" : "Morgan", toPerson: i ? "Morgan" : "Avery",
    fromAccountId: i ? "cash" : "peer", toAccountId: i ? "peer" : "cash",
  }));
  const view = scopedDb(db,"Avery");
  const parts = [100,-60,-10].map((amount,i) => ({
    amount, person:"Avery", category:"Transfer", settlement:{ type:"scheduled", transferId:String(i), dueDate:today },
  }));
  let id = 0;
  const splits = validate(tx,parts,undefined,{id:()=>String(++id),owners:new Set(["Avery"])});
  links.validateLinks(db,view,tx,splits);
  assert.throws(() => links.validateLinks(db,view,tx,[{...parts[0],amount:101}]),/exceeds/);
  assert.throws(() => links.validateLinks(db,view,tx,[{...parts[0],amount:-100}]),/direction/);
  tx.splits = splits;
  assert.equal(db.transactions.length,1);
  for (const person of ["Avery","Morgan"]) {
    const entries = transfers.transferEntries(db,scopedDb(db,person),today,today,person,person,today);
    assert.deepEqual(entries.map(row=>row.remaining),[0,0,0]);
    assert.equal(entries[0].direction,person==="Avery"?"in":"out");
    assert.deepEqual(transfers.fundingEvents(db,person==="Avery"?"cash":"peer",today,today,person,today),[]);
  }
  delete tx.splits;
  assert.deepEqual(transfers.transferEntries(db,view,today,today,"Avery","Avery",today).map(row=>row.remaining),[100,60,10]);
});

test("Chexy principal and fee disclosure preserves the match on the bank amount", () => {
  const db = emptyDb();
  const due = "2026-06-15";
  db.accounts = [{ id: "card", name: "Demo card", type: "credit", person: "Avery" }];
  db.bills = [{ id: "demo", name: "Demo rent", matchMerchant: "Chexy", paymentMethod: "chexy",
    frequency: "one-time", person: "Avery", category: "Rent", amount: 100,
    processingFeePercent: 1.75, scheduleAnchorDate: due, nextDueDate: due, payFromAccountId: "card" }];
  const charge = { id: "charge", date: due, account: "Demo card", person: "Avery",
    merchant: "Chexy", category: "Rent", amount: -101.75, importId: "import" };
  db.transactions = [charge];
  require("../backend/src/modules/transactions/chexy-fee-splits").apply(db, { id: () => "event" });
  assert.deepEqual(charge.splits.map(part => part.amount), [-100,-1.75]);
  const { matches } = require("../backend/src/modules/bills/matching");
  assert.equal(matches(db,db.bills[0],charge,due),true);
  charge.splits[1].person = "Morgan";
  assert.equal(matches(db,db.bills[0],charge,due),false);
  assert.equal(charge.amount,-101.75);
});

test("An annual statement extends a verified interval only with matching positions and supported cash movements", () => {
  const db=emptyDb();
  const account={id:'demo',person:'Avery',brokerAccountId:'DEMO'};
  const daily=positionReport(report(1,10)),prior=positionReport(report(2,12));
  const end=positionReport(report(2,13).replace("June 2, 2026","June 3, 2026")+
    "\nTrades,Data,Order,Stocks,USD,DEMO,2026-06-01,1,10");
  for (const [id,stage] of [daily,prior,end].entries()) {
    db.investmentImports.push({...stage,id:String(id),accountId:account.id,owner:account.person,status:'saved',brokerVerified:true});
  }
  const read=()=>interval(db,account,[{date:'2026-06-01',amount:130},{date:'2026-06-03',amount:167.5}],'2026-06-01','2026-06-03');
  assert.equal(read().components.stockMark,37.5);
  end.brokerStatement.events.push({kind:'Trades',date:'2026-06-03'});
  assert.equal(read(),undefined);
  end.brokerStatement.events.pop();
  end.positions[0].shares++;
  assert.equal(read(),undefined);
});

test('Employer payslip keeps printed CPP2 separate from the basic contribution',()=>{
  const payroll=require('../backend/src/modules/payroll/payroll');
  const stub=[
    'ENHANCE Ontario 100 November 30, 2026 December 13, 2026 December 18, 2026',
    'Gross Pay Pre Tax Deductions Statutory Taxes Other Deductions Net Pay',
    'Current 2000.00 200.00 107.25 10.00 1682.75',
    'YTD 20000.00 2000.00 2250.25 100.00 15649.75',
    'Canada Pension Plan (CPP) 0.00 800.00',
    'Canada Pension Plan 2 (CPP2) 7.25 7.25',
    'Employment Insurance - EI 0.00 443.00',
    'Federal Income Tax (FIT) 60.00 600.00',
    'Province Income Tax (PIT) - ON 40.00 400.00',
    'HOOPP Employee Hi 200.00 2000.00'
  ].join('\n');
  const result=payroll.parsePayrollText(stub);
  assert.equal(result.current.cpp,0);
  assert.equal(result.current.cpp2,7.25);
  assert.equal(result.ytd.cpp2,7.25);
  assert.equal(result.current.tax,100);
  assert.equal(result.current.net,1682.75);
});

test('A later imported NAV preserves a prior matching overnight capture',()=>{
  const db=emptyDb();
  const account={id:'demo',person:'Avery',brokerAccountId:'DEMO',balance:180,balanceAsOf:'2026-06-05'};
  const old=positionReport(report(1,10)),close=positionReport(report(2,12));
  db.investmentImports=[old,close].map((stage,i)=>({...stage,id:String(i),status:'saved',brokerVerified:true,
    valueDate:stage.statementDate,accountId:account.id,owner:account.person}));
  const read=()=>interval(db,account,[{date:'2026-06-01',amount:130},
    {date:'2026-06-03',amount:155,source:'Recorded balance'}],'2026-06-01','2026-06-04');
  assert.equal(read().through,'2026-06-02');
  assert.equal(read().components.stockMark,25);
  db.investmentActivities.push({accountId:account.id,date:'2026-06-04',activityType:'Trade'});
  assert.equal(read(),undefined);
});
