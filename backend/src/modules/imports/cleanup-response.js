'use strict';

const { categoryCatalog } = require('../../../../lib/categories');
const { validate: validateMcc } = require('../../../../lib/mcc-cleanup');
const fields = new Set(['merchant', 'category', 'tags', 'mcc']);
const tags = (text) => new Set(String(text || '').split(',').map((tag) => tag.trim()).filter(Boolean));

function validateProposals(stage, proposals, db, rowIds) {
 if (stage.status !== 'staged') throw Error('This import is already committed.');
 if (!Array.isArray(proposals) || proposals.length > 50)
  throw Error('Return up to 50 suggestions in a proposals array.');
 const allowed = new Set(rowIds);
 const rows = new Map(stage.rows.map((row) => [row.id, row]));
 const seen = new Set();
 const categories = new Set(categoryCatalog(db).map((category) => category.name));
 return proposals.map((proposal) => {
  const row = rows.get(proposal?.rowId);
  if (!row || !allowed.has(row.id) || row.include === false || row.error || row.duplicate || row.excluded)
   throw Error('A row ID does not belong to this cleanup batch. Copy the prompt for the current batch.');
  if (seen.has(row.id)) throw Error('The response repeats a row ID.');
  seen.add(row.id);
  const changes = proposal.changes;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
   Object.keys(changes).some((field) => !fields.has(field)))
   throw Error('Only merchant name, category, tags and optional MCC may change.');
  const changed = {};
  for (const [field, value] of Object.entries(changes)) {
   if (typeof value !== 'string' || value.length > 4000 || !value.trim())
    throw Error('Suggestion values must be non-empty text.');
   if (field === 'category' && !categories.has(value))
    throw Error('Unknown category: ' + value + '. Use a category from the prompt.');
   if (field === 'tags') {
    const suppliedTags = tags(value);
    if ([...tags(row.transaction.tags)].some((tag) => !suppliedTags.has(tag)))
     throw Error('Keep existing tags when suggesting additional tags.');
   }
   if (value !== String(row.transaction[field] || '')) changed[field] = value;
  }
  const reason = String(proposal.reason || 'Cleanup suggestion').slice(0, 1000);
  validateMcc(row, changed, reason);
  return { rowId: row.id, changes: changed, reason };
 }).filter((proposal) => Object.keys(proposal.changes).length);
}

function parse(stage, text, db) {
 if (stage.status !== 'staged' || !stage.cleanupBatch)
  throw Error('Copy a prompt for this draft first.');
 if (typeof text !== 'string' || text.length > 2000000) throw Error('Use a response up to 2 MB.');
 text = text.trim().replace(/^\`\`\`(?:json|csv)?\s*/i, '').replace(/\s*\`\`\`$/, '');
 if (!text) throw Error('Paste the ChatGPT response or upload its file.');
 const json = text.startsWith('{');
 let suggestions;
 if (json) {
  let payload;
  try { payload = JSON.parse(text); }
  catch { throw Error('This JSON is incomplete or invalid. Copy the complete response.'); }
  if (payload?.importId !== stage.id) throw Error('This response belongs to another import. Use the prompt for this draft.');
  suggestions = payload.proposals;
 } else {
  suggestions = require('./cleanup-csv').csvProposals(stage, text, db);
 }
 const proposals = validateProposals(stage, suggestions, db, stage.cleanupBatch.rowIds);
 return { format: json ? 'JSON' : 'CSV', proposals, count: proposals.length, rowsReviewed: new Set(stage.cleanupBatch.rowIds).size };
}

function destination(db,text,userId){if(typeof text!=='string'||text.length>2000000)throw Error('Use a response up to 2 MB.');text=text.trim().replace(/^```(?:json|csv)?\s*/i,'').replace(/\s*```$/,'');let importId;if(text.startsWith('{')){let payload;try{payload=JSON.parse(text);}catch{throw Error('Copy the complete JSON response.');}importId=payload.importId;}else{const rows=require('../../../../lib/csv').parseCsv(text),headers=rows.shift()?.map(h=>h.trim()),index=headers?.indexOf('importId');if(index===undefined||index<0)throw Error('The cleanup CSV needs an importId column.');const ids=[...new Set(rows.map(row=>row[index]?.trim()).filter(Boolean))];if(ids.length!==1)throw Error('The response must identify one import draft.');importId=ids[0];}const stage=db.transactionImports.find(s=>s.id===importId&&s.userId===userId);if(!stage)throw Error('No accessible import matches this response. Use a prompt from your current draft.');return {id:stage.id,filename:stage.filename,status:stage.status,createdAt:stage.createdAt,hasBatch:!!stage.cleanupBatch};}
module.exports = { parse, destination, validateProposals };
