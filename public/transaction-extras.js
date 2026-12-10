$('txStatus').onchange=loadTransactions;
$('summaryIncludePending').onchange=loadTransactions;
function applySavedTransactionFilters(filters){
 transactionMerchantFilter=filters.merchant||'';transactionChartRange=filters.chartFrom&&filters.chartTo?{from:filters.chartFrom,to:filters.chartTo,key:''}:null;try{txFacets=JSON.parse(filters.facets||'{}');}catch{txFacets={};}const mapping={q:'searchBox',category:'fCategory',person:'fPerson',account:'fAccount',minAmount:'txMinAmount',maxAmount:'txMaxAmount',sort:'txSort',from:'txFrom',to:'txTo',review:'txReview',status:'txStatus'};for(const [k,input]of Object.entries(mapping))$(input).value=filters[k]||'';if(!$('txSort').value)$('txSort').value='date-desc';
 loadTransactions();
}
