'use strict';
const {categoryInfo,categoryCatalog}=require('./categories');
const {colourEmoji}=require('./category-identity');
const validEmoji = emoji => emoji === undefined || emoji === '' || !!colourEmoji(emoji);
const validColor = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
const validIcon = icon => typeof icon === 'string' && /^(?:[A-Za-z][A-Za-z0-9]{0,31})?$/.test(icon);
function saveCategory(db, input, id) {
  const name = String(input.name || '').trim();
  const group = String(input.group || '').trim();
  const { type, icon, color, lucideIcon, identityColor, emoji } = input;
  const old = input.originalName || name;
  if (!name || name.length > 100 || !group || group.length > 100 || !['income', 'expense', 'transfer'].includes(type) ||
    icon !== undefined && (typeof icon !== 'string' || [...icon].length > 12) ||
    lucideIcon !== undefined && !validIcon(lucideIcon) ||
    !validEmoji(emoji) ||
    color !== undefined && !validColor(color) ||
    identityColor !== undefined && identityColor !== '' && !validColor(identityColor)) {
    throw Error('Enter a name, parent category, type, symbol and valid colour.');
  }
  const catalog = categoryCatalog(db);
  if ((old !== name || input.create) && catalog.some(category => category.name === name)) throw Error('A subcategory with that name already exists.');
  const existing = categoryInfo(old, db.categories);
  const current = db.categories.find(category => category.name === old);
  const saved = current || { id: id() };
  const previousNames = old === name ? saved.previousNames : [...new Set([...(saved.previousNames || []), old])];
  Object.assign(saved, { name, group, type, deleted: false, isParent: false, previousNames });
  if (emoji !== undefined) saved.emoji = colourEmoji(emoji);
  if (icon !== undefined) saved.icon = icon;
  if (lucideIcon !== undefined) saved.lucideIcon = lucideIcon;
  if (identityColor !== undefined) {
    if (identityColor) saved.identityColor = identityColor;
    else delete saved.identityColor;
  }
  if (!color && old && existing.group !== group) delete saved.groupColor;
  if (!current) db.categories.push(saved);
  // The legacy colour field was the parent colour. Saved user preferences retain that meaning.
  if (color) saveParentColor(db, group, color, id);
  if (old !== name) reassignCategoryReferences(db, old, name);
  return categoryCatalog(db);
}


function categoryUsage(db,name){return {transactions:db.transactions.filter(t=>t.category===name||t.splits?.some(s=>s.category===name)).length,budgets:(db.budgets||[]).filter(r=>r.category===name).length,recurring:(db.bills||[]).filter(r=>r.category===name).length,linkedHistory:[...(db.transferLinks||[]).flatMap(l=>l.prior||[]),...(db.reimbursements||[]).flatMap(c=>[...(c.originalSplits||[]),...(c.createdSplits||[])])].filter(r=>r.category===name).length,rules:(db.transactionRules||[]).filter(r=>r.match?.category===name||r.set?.category===name||r.split?.baseCategory===name||r.split?.feeCategory===name).length};}
function canonicalCategory(db,name){const seen=new Set();while(!seen.has(name)){seen.add(name);const c=db.categories.find(c=>c.name===name&&c.deleted||c.previousNames?.includes(name));if(!c)return name;const next=c.deleted?c.redirectTo:c.name;if(!next||next===name)return name;name=next;}throw Error('Category reassignment contains a cycle.');}
function deleteCategory(db,name,replacement,id){const catalog=categoryCatalog(db),source=catalog.find(c=>c.name===name);if(!source)throw Error('Subcategory not found.');const usage=categoryUsage(db,name),used=Object.values(usage).some(Boolean),target=catalog.find(c=>c.name===replacement&&c.name!==name)||(!used&&!replacement?catalog.find(c=>c.name!==name&&c.type===source.type&&c.name===(source.type==='income'?'Other Income':source.type==='transfer'?'Transfer':'Uncategorized'))||catalog.find(c=>c.name!==name&&c.type===source.type):null);if((used||replacement)&&!target)throw Error('Choose another subcategory for the linked records.');if(target&&target.type!==source.type)throw Error('Choose a replacement with the same income, expense or transfer type.');if(target)reassignCategoryReferences(db,name,target.name);
 const current=db.categories.find(c=>c.name===name),tombstone={...source,...current,id:current?.id||id(),deleted:true,redirectTo:target?.name||'',deletedAt:new Date().toISOString()};if(current)Object.assign(current,tombstone);else db.categories.push(tombstone);return {usage,categories:categoryCatalog(db)};}
function saveParentIdentity(db, group, { color, lucideIcon, emoji }, id) {
  if (typeof group !== 'string' || !categoryCatalog(db).some(category => category.group === group) ||
      color !== undefined && color !== '' && !validColor(color) || lucideIcon !== undefined && !validIcon(lucideIcon) || !validEmoji(emoji)) {
    throw Error('Choose a parent category, valid colour and emoji.');
  }
  let parent = db.categories.find(category => category.isParent && category.group === group);
  if (!parent) {
    parent = { id: id(), name: '__parent__' + group, group, isParent: true };
    db.categories.push(parent);
  }
  if (color === '') {
    for (const category of db.categories) if (category.group === group) delete category.groupColor;
  } else if (color) {
    parent.groupColor = color;
    for (const category of db.categories) if (category.group === group) category.groupColor = color;
  }
  if (emoji !== undefined) parent.emoji = colourEmoji(emoji);
  if (lucideIcon !== undefined) parent.lucideIcon = lucideIcon;
  return categoryCatalog(db);
}
const saveParentColor = (db, group, color, id) => saveParentIdentity(db, group, { color }, id);
module.exports = { saveCategory, categoryUsage, deleteCategory, canonicalCategory, saveParentColor, saveParentIdentity };

function reassignCategoryReferences(db,from,to){const walk=node=>{if(!node||typeof node!=='object')return;for(const [key,value]of Object.entries(node)){if(['category','baseCategory','feeCategory'].includes(key)&&value===from&&!(key==='category'&&node.targetType==='parent'))node[key]=to;else if(value&&typeof value==='object')walk(value);}};for(const key of ['transactions','budgets','bills','transactionRules','reimbursements','transferLinks','goalEvents'])walk(db[key]||[]);}

function moveParentGroup(db,from,to,id){from=String(from||'').trim();to=String(to||'').trim();const catalog=categoryCatalog(db),children=catalog.filter(c=>c.group===from);if(!children.length||!to||to.length>100||from===to)throw Error('Choose a different parent category name.');const existing=catalog.find(c=>c.group===to),color=existing?.color||children[0].color;for(const c of children)saveCategory(db,{originalName:c.name,name:c.name,group:to,type:c.type,icon:c.icon},id);for(const c of db.categories)if(c.group===to)c.groupColor=color;for(const b of db.budgets||[])if(b.targetType==='parent'&&b.category===from)b.category=to;for(const c of db.categories)if(c.isParent&&c.group===from){c.group=to;c.groupColor=color;}return categoryCatalog(db);}
module.exports.moveParentGroup=moveParentGroup;
