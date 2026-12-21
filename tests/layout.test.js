'use strict';const test=require('node:test'),assert=require('node:assert/strict'),layout=require('../shared/layout-preferences.mts');
test('normalization preserves older custom dashboard order and display preferences',()=>{
 const original=layout.defaults();
 original.dashboard.order.reverse();
 original.dashboard.sizes.networth='wide';
 original.dashboard.views.bills='compact';
 assert.deepEqual(layout.normalize(original),original);
});
test('default layout prioritizes the current period before forward decisions and keeps lesser-used sections optional',()=>{const d=layout.defaults();assert.deepEqual(d.sidebar.order.slice(0,6),['dashboard','accounts','transactions','funds','budgets','bills']);assert.deepEqual(d.dashboard.order.slice(0,10),['overview','networth','funds','budgets','attention','bills','activity','outlook','trend','spending']);assert.ok(d.dashboard.hidden.includes('flow'));});
test('layout normalizer retains custom order, fills new items and keeps dashboard reachable',()=>{const result=layout.normalize({sidebar:{order:['transactions','dashboard'],hidden:['dashboard','reports']}});assert.equal(result.sidebar.order[0],'transactions');assert.equal(result.sidebar.order.length,layout.sidebar.length);assert.deepEqual(result.sidebar.hidden,['reports']);assert.throws(()=>layout.normalize({dashboard:{order:['unknown'],hidden:[]}}),/valid/);assert.throws(()=>layout.normalize({sidebar:{order:['accounts','accounts'],hidden:[]}}),/unique/);assert.deepEqual(layout.normalize(null),layout.defaults());});
test('widget widths are preserved and only known widgets and width values are accepted',()=>{const d=layout.defaults();d.dashboard.sizes={networth:'wide',funds:'normal'};assert.deepEqual(layout.normalize(d).dashboard.sizes,{networth:'wide',funds:'wide'});assert.throws(()=>layout.normalize({...d,dashboard:{...d.dashboard,sizes:{networth:'giant'}}},{strictWidths:true}),/size/);});
test('compact views survive normalization only for widgets that support them',()=>{const d=layout.defaults();d.dashboard.views={activity:'compact',budgets:'detailed'};assert.deepEqual(layout.normalize(d).dashboard.views,d.dashboard.views);assert.throws(()=>layout.normalize({...d,dashboard:{...d.dashboard,views:{flow:'compact'}}}),/widget view/);assert.throws(()=>layout.normalize({...d,dashboard:{...d.dashboard,views:{activity:'invalid'}}}),/widget view/);});

test('saving or resetting one customization section preserves the other section',()=>{const current=layout.defaults();current.sidebar.hidden=['reports'];current.dashboard.sizes={networth:'wide'};current.dashboard.views={activity:'compact'};const sidebar=layout.defaults();sidebar.sidebar.order.reverse();const sidebarSaved=layout.mergeSection(current,sidebar,'sidebar');assert.deepEqual(sidebarSaved.dashboard,current.dashboard);assert.deepEqual(sidebarSaved.sidebar.order,sidebar.sidebar.order);const dashboardReset=layout.mergeSection(current,layout.defaults(),'dashboard');assert.deepEqual(dashboardReset.sidebar,current.sidebar);assert.deepEqual(dashboardReset.dashboard,layout.defaults().dashboard);assert.throws(()=>layout.mergeSection(current,sidebar,'all'),/sidebar or dashboard/);});

test('legacy widths fall back individually while valid narrower layouts persist',()=>{
 const saved=layout.defaults();
 saved.dashboard.hidden=['funds','flow'];
 saved.dashboard.order.reverse();
 saved.dashboard.sizes={funds:'normal',flow:'narrow',attention:'narrow',trend:'retired',networth:'wide'};
 const normalized=layout.normalize(saved);
 assert.deepEqual(normalized.dashboard.sizes,{funds:'wide',attention:'narrow',networth:'wide'});
 assert.deepEqual(normalized.dashboard.hidden,saved.dashboard.hidden);
 assert.deepEqual(normalized.dashboard.order,saved.dashboard.order);
 assert.throws(()=>layout.mergeSection(saved,{dashboard:{...saved.dashboard,sizes:{flow:'narrow'}}},'dashboard'),/supported widget size/);
});

test('recommended household layout groups current income, net worth and action centre without changing configured order',()=>{
 const recommended=layout.dashboardDefaults('');
 assert.deepEqual(recommended.order.slice(0,4),['overview','networth','attention','funds']);
 const configured=layout.defaults();
 configured.dashboard.sizes={overview:'narrow',networth:'normal'};
 assert.deepEqual(layout.normalize(configured),configured);
});
