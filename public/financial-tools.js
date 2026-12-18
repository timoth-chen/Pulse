let financialCalculatorModule,updateFinancialCalculator;
const financialCalcModule=()=>financialCalculatorModule||=import('/dashboard-assets/financial-calculators.js').catch(error=>{financialCalculatorModule=null;throw error;});
async function renderFinancialTools(){
 const tool=activeFinancialTool,owner=selectedOwner,profile=signedInUser?.id,scope=ownerScopeVersion;
 $('toolsOwnerNote').textContent=selectedOwner?'Personal estimates for '+ownerScopeLabel()+'.':'Personal scenarios. Choose an owner above to keep their inputs separate.';
 if(!['salary','cpp','room'].includes(tool))return;
 const current=()=>scope===ownerScopeVersion&&profile===signedInUser?.id&&activePulseView==='tools'&&tool===activeFinancialTool;
 try{
  const {mountFinancialCalculators}=await financialCalcModule();
  if(!current())return;
  const host=$('financialCalculatorRoot');
  $('financialTool-'+tool).append(host,$('calculatorStatus'));
  updateFinancialCalculator||=mountFinancialCalculators(host);
  updateFinancialCalculator({
   scope:[profile,owner],owner:activeOwnerName()||signedInUser.name,tool,
   async readPayroll(signal){
    if(!current())throw Error('The owner view changed.');
    const subject=activeOwnerName()||signedInUser.name;
    const [payroll,next]=await Promise.all([api('/api/payroll?year=2026',{signal}),api('/api/funds-payroll-estimate?'+new URLSearchParams({owner:subject,date:localToday()}),{signal})]);
    if(!current())throw Error('The owner view changed.');
    return {records:payroll.records,next};
   },
   async readPortfolio(signal){
    if(!current())throw Error('The owner view changed.');
    const results=await api('/api/investments/portfolio',{signal});
    if(!current())throw Error('The owner view changed.');
    return results;
   },
  });
  $('calculatorStatus').textContent='';
 }catch(error){if(current())$('calculatorStatus').textContent=error.message;}
}
async function openCppFromPayroll(record){
 const version=ownerScopeVersion,profile=signedInUser?.id,owner=selectedOwner;
 if(!record.payDate.startsWith('2026')){$('payrollMessage').textContent='The CPP calculator currently supports 2026 statements.';return;}
 const {supplyCppInputs}=await financialCalcModule();
 if(version!==ownerScopeVersion||profile!==signedInUser?.id)return;
 const input={gross:String(record.current.gross),nextDate:''};
 for(const [field,key]of [['cpp','cpp'],['cpp2','cpp2'],['ei','ei'],['earnings','pensionableEarnings']])input[field]=String(record.ytd[key]??'');
 if([12,26,52].includes(record.frequency))input.frequency=String(record.frequency);
 supplyCppInputs([profile,owner],input,'Copied from '+record.employer+' · '+txDateLabel(record.payDate)+'. Enter the next pay date and verify the earnings and contribution fields.');
 goView('tools');
 await showFinancialTool('cpp');
}
$('backToTools').onclick=()=>goView('tools');
