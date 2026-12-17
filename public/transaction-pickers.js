function positionDrawerPickerMenu(anchor,menu,preferAbove=false){
 const r=anchor.getBoundingClientRect(),dialog=anchor.closest('dialog'),bounds=dialog?.getBoundingClientRect()||{top:0,bottom:innerHeight};
 const below=Math.min(innerHeight,bounds.bottom)-r.bottom-12,above=r.top-Math.max(0,bounds.top)-12,up=(preferAbove&&above>160)||(below<340&&above>below);
 menu.style.top=up?'auto':'calc(100% + 8px)';menu.style.bottom=up?'calc(100% + 8px)':'auto';menu.style.maxHeight=Math.max(120,Math.min(340,up?above:below))+'px';
}
// A shared result list for budget and transaction category controls.
function renderCategoryPickerOptions(results,entries,query,choose){
 const groups=new Map();
 for(const entry of entries){
   if(!PulseCategorySearch.matches(entry,query))continue;
   const group=entry.group||'Categories';
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group).push(entry);
 }
 results.replaceChildren();
 for(const [group,items] of groups){
   const heading=document.createElement('div');heading.className='drawer-picker-group';heading.textContent=group;results.append(heading);
   for(const item of items){
     const option=document.createElement('button');option.type='button';option.role='option';
     option.setAttribute('aria-selected',String(item.selected));
     if(!item.parent){const icon=document.createElement('span');icon.className="picker-category-icon tw:[font-family:'Apple_Color_Emoji','Segoe_UI_Emoji','Noto_Color_Emoji',emoji]";icon.setAttribute('aria-hidden','true');icon.textContent=item.resolvedEmoji||'🏷️';option.append(icon);}
     option.append(document.createTextNode(item.label||item.name));
     option.onclick=()=>choose(item.value??item.name);
     results.append(option);
   }
 }
 if(!groups.size)results.textContent='No matching categories';
}
document.addEventListener('pointerdown',event=>{document.querySelectorAll('.drawer-category-picker[open]').forEach(d=>{if(!d.contains(event.target))d.open=false;});});
