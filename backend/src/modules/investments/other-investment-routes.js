'use strict';const model=require('./other-investments');module.exports=(app,{requireAuth,getDb,readDb,saveDb,id})=>{app.get('/api/other-investments',requireAuth,(req,res)=>res.json({items:(readDb(req).otherInvestments||[]).map(r=>model.present(getDb(),r))}));app.post('/api/other-investments',requireAuth,(req,res)=>{try{if(!readDb(req).users.some(u=>u.name===req.body.person))throw Error('Choose an existing owner.');const item=model.upsert(getDb(),req.body,{id});saveDb();res.json({item});}catch(e){res.status(400).json({error:e.message});}});app.post('/api/other-investments/:id/spot',requireAuth,async(req,res)=>{try{const visible=(readDb(req).otherInvestments||[]).find(r=>r.id===req.params.id&&r.kind==='silver');if(!visible)return res.status(404).json({error:'Silver holding not found in this owner view.'});const db=getDb(),r=db.otherInvestments.find(r=>r.id===visible.id);if(!r.weightTroyOzPerUnit)throw Error('Set the fine silver weight per coin first.');if(!r.autoSpot)r.spotCheckedDate=null;r.autoSpot=true;const result=await require('./silver-market').refresh({...db,otherInvestments:[r]},{id,force:true});saveDb();if(result.messages.length&&!result.updated)throw Error(result.messages.join(' '));res.json({item:model.present(db,r)});}catch(e){res.status(400).json({error:e.message});}});app.post('/api/other-investments/:id/spot-evidence',requireAuth,(req,res)=>{
 const db=getDb(),asset=(readDb(req).otherInvestments||[]).find(row=>row.id===req.params.id&&row.kind==='silver'&&row.person===req.user.name);
 if(!asset)return res.status(404).json({error:'Silver holding unavailable for this owner.'});
 const record=db.otherInvestments.find(row=>row.id===asset.id);
 const count=record.spotCaptures?.length||0;
 if(!require('./silver-market').remember(record,db,req.body))
  return res.status(409).json({error:'The quote does not match the recorded valuation and balance capture.'});
 if(record.spotCaptures.length!==count){
  Object.assign(record.spotCaptures.at(-1),{actor:req.user.name,recordedAt:new Date().toISOString()});
  saveDb();
 }
 res.json({date:req.body.checkedDate});
});
app.put('/api/other-investments/:id',requireAuth,(req,res)=>{try{if(!(readDb(req).otherInvestments||[]).some(r=>r.id===req.params.id))return res.status(404).json({error:'Investment not found in this owner view.'});const existing=getDb().otherInvestments.find(r=>r.id===req.params.id),item=model.upsert(getDb(),req.body,{existing,id});saveDb();res.json({item});}catch(e){res.status(400).json({error:e.message});}});};
