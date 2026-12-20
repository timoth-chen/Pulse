const merchantBrands=[[/amazon|amzn/i,'amazon'],[/apple\b|itunes/i,'apple'],[/spotify/i,'spotify'],[/netflix/i,'netflix'],[/youtube/i,'youtube'],[/paypal/i,'paypal'],[/openai|chatgpt/i,'openai'],[/costco/i,'costco']];
function merchantBrand(t){const name=t.displayName||t.merchant||t.originalName||'?';return merchantBrands.find(([re])=>re.test(name+' '+(t.originalName||t.originalStatement||'')))?.[1];}
let legacyCategorySelectModule;
function loadLegacyCategorySelect(){
 return legacyCategorySelectModule||=import('/dashboard-assets/legacy-category-select.js').catch(error=>{legacyCategorySelectModule=null;throw error;});
}
function needsTransactionReview(t){return !t.reviewed&&!!(t.reviewRequired||t.reviewAssignee);}

function parseTransactionAmount(value){return Number(String(value).replace(/[$,\s]/g,''));}

function transactionAnnotationData(t){const note=String(t.notes||'').trim(),tags=[...new Set(String(t.tags||'').split(/[,;]/).map(v=>v.trim()).filter(Boolean))],chars=Array.from(note);return {note:chars.slice(0,300).join('')+(chars.length>300?'…':''),truncated:chars.length>300,tags};}
if(typeof module!=='undefined')module.exports={transactionAnnotationData};
