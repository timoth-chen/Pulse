'use strict';
const {recurring}=require('../forecast/dates');
function forCharge(b,charge,today){if(!b.statementDate||!charge)return null;const issued=recurring(b.statementDate,b.frequency||'monthly',b.statementDate,charge).at(-1);if(!issued)return null;const reviewed=b.amountReviewedStatementDate===issued||require('./cost').amounts(b,charge).amountConfirmed;return {date:issued,chargeDate:charge,reviewed,needsReview:b.kind==='variable'&&issued<=today&&!reviewed,expected:issued>b.statementDate};}
module.exports={forCharge};
