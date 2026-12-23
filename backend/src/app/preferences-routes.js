'use strict';

const layouts = require('../../../shared/layout-preferences.mts');
const { overview: accountOverview } = require('../modules/accounts/overview');
const { ownerOptions } = require('./owner-scope');

function registerPreferenceRoutes(app, { requireAuth, getDb, saveDb }) {
  app.get('/api/owners',requireAuth,(_req,res)=>res.json({items:ownerOptions(getDb())}));
  app.get('/api/preferences', requireAuth, (req, res) => {
   const dashboardScopes = req.user.preferences?.dashboardScopes || {};
   res.json({
    dashboardScopes,
    hasLegacyDashboard: !!req.user.preferences?.layout?.dashboard,
    defaultView: req.user.preferences?.defaultView === 'everyone' ? 'everyone' : 'me',
    layout: layouts.normalize(req.user.preferences?.layout),
   });
  });
  app.put('/api/preferences/layout', requireAuth, (req, res) => {
    const db = getDb();
   try {
    const { section, layout: changes, owner } = req.body;
    if (section !== undefined && (!['dashboard', 'sidebar'].includes(section) || !changes?.[section])) {
     throw Error('Choose a layout section and supply its preferences.');
    }
    if (owner !== undefined) {
     if (section !== 'dashboard' || typeof owner !== 'string' || (owner && !ownerOptions(db).some(item => item.value === owner)))
      throw Error('Choose a valid dashboard owner view.');
     const dashboard = layouts.normalize(changes, {strictWidths:true}).dashboard;
     if (dashboard.worthAccount && !accountOverview(db,{owner}).accountOptions.some(item=>item.value===dashboard.worthAccount))
      throw Error('Choose a net worth account in this owner view.');
     const dashboardScopes = { ...req.user.preferences?.dashboardScopes, [owner]: dashboard };
     req.user.preferences = { ...req.user.preferences, dashboardScopes };
     saveDb();
     return res.json({ layout: layouts.normalize(req.user.preferences.layout), dashboardScopes,
      hasLegacyDashboard: !!req.user.preferences.layout?.dashboard });
    }
    const layout = section === undefined
     ? layouts.normalize(changes,{strictWidths:true})
     : layouts.mergeSection(req.user.preferences?.layout, changes, section);
    req.user.preferences = { ...req.user.preferences, layout };
    saveDb();
    res.json({ layout, dashboardScopes: req.user.preferences.dashboardScopes || {}, hasLegacyDashboard: !!req.user.preferences.layout?.dashboard });
   } catch (error) { res.status(400).json({ error: error.message }); }
  });
  app.put('/api/preferences',requireAuth,(req,res)=>{
    if(!['me','everyone'].includes(req.body.defaultView))return res.status(400).json({error:'Choose Me or Everyone.'});
    req.user.preferences={...req.user.preferences,defaultView:req.body.defaultView};saveDb();res.json(req.user.preferences);
  });
}

module.exports = { registerPreferenceRoutes };
