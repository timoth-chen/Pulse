const merchantBrands=[[/amazon|amzn/i,'amazon'],[/apple\b|itunes/i,'apple'],[/spotify/i,'spotify'],[/netflix/i,'netflix'],[/youtube/i,'youtube'],[/paypal/i,'paypal'],[/openai|chatgpt/i,'openai'],[/costco/i,'costco']];
function merchantBrand(t){const name=t.displayName||t.merchant||t.originalName||'?';return merchantBrands.find(([re])=>re.test(name+' '+(t.originalName||t.originalStatement||'')))?.[1];}
let categoryGlyphModule;
function loadCategoryGlyphs(){
 return categoryGlyphModule||=import('/dashboard-assets/category-glyphs.js').catch(error=>{categoryGlyphModule=null;throw error;});
}
function needsTransactionReview(t){return !t.reviewed&&!!(t.reviewRequired||t.reviewAssignee);}

function parseTransactionAmount(value){return Number(String(value).replace(/[$,\s]/g,''));}

function transactionAnnotationData(t){const note=String(t.notes||'').trim(),tags=[...new Set(String(t.tags||'').split(/[,;]/).map(v=>v.trim()).filter(Boolean))],chars=Array.from(note);return {note:chars.slice(0,300).join('')+(chars.length>300?'…':''),truncated:chars.length>300,tags};}
if(typeof document!=='undefined'){
 let annotationTrigger=null,annotationTimer;
 const hideAnnotation=()=>{clearTimeout(annotationTimer);if(annotationTrigger){annotationTrigger.removeAttribute('aria-describedby');annotationTrigger.setAttribute('aria-expanded','false');}annotationTrigger=null;document.getElementById('transactionAnnotationTooltip')?.remove();};
 const showAnnotation=button=>{clearTimeout(annotationTimer);hideAnnotation();annotationTrigger=button;const tooltip=document.createElement('div');tooltip.id='transactionAnnotationTooltip';tooltip.className='transaction-annotation-tooltip';tooltip.setAttribute('role','tooltip');const heading=document.createElement('strong'),text=document.createElement('p');heading.textContent=button.dataset.annotationKind;text.textContent=button.dataset.annotationText;tooltip.append(heading,text);if(button.dataset.annotationTruncated==='true'){const hint=document.createElement('small');hint.textContent='Open the transaction to read the full note.';tooltip.append(hint);}document.body.append(tooltip);button.setAttribute('aria-describedby',tooltip.id);button.setAttribute('aria-expanded','true');const rect=button.getBoundingClientRect(),width=Math.min(320,innerWidth-24);tooltip.style.width=width+'px';tooltip.style.left=Math.max(12,Math.min(rect.right-width,innerWidth-width-12))+'px';tooltip.style.top=Math.max(12,Math.min(rect.bottom+8,innerHeight-tooltip.offsetHeight-12))+'px';tooltip.onpointerenter=()=>clearTimeout(annotationTimer);tooltip.onpointerleave=()=>annotationTimer=setTimeout(hideAnnotation,120);};
 document.addEventListener('pointerover',e=>{const button=e.target.closest('.transaction-annotation');if(button&&button!==annotationTrigger)showAnnotation(button);});
 document.addEventListener('pointerout',e=>{const button=e.target.closest('.transaction-annotation');if(button&&!button.contains(e.relatedTarget))annotationTimer=setTimeout(hideAnnotation,150);});
 document.addEventListener('focusin',e=>{const button=e.target.closest('.transaction-annotation');if(button)showAnnotation(button);});
 document.addEventListener('focusout',e=>{if(e.target.closest('.transaction-annotation'))hideAnnotation();});
 document.addEventListener('click',e=>{const button=e.target.closest('.transaction-annotation');if(button){e.preventDefault();e.stopPropagation();showAnnotation(button);}},true);
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.transaction-annotation,.transaction-annotation-tooltip'))hideAnnotation();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideAnnotation();});window.addEventListener('scroll',hideAnnotation,true);window.addEventListener('resize',hideAnnotation);
}
if(typeof module!=='undefined')module.exports={transactionAnnotationData};
