'use strict';
const {validDate}=require('../../../../lib/payroll');
const day=d=>new Date(d+'T12:00:00Z'),iso=d=>d.toISOString().slice(0,10),addDays=(s,n)=>{const d=day(s);d.setUTCDate(d.getUTCDate()+n);return iso(d);};
function recurring(initial,frequency,from,to){if(!validDate(initial))return [];const months={monthly:1,quarterly:3,semiannual:6,yearly:12},days={weekly:7,biweekly:14};const out=[];for(let i=0;i<2500;i++){let date;if(months[frequency]){const d=day(initial),original=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+i*months[frequency]);d.setUTCDate(Math.min(original,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));date=iso(d);}else if(days[frequency])date=addDays(initial,i*days[frequency]);else if(i===0)date=initial;else break;if(date>to)break;if(date>=from)out.push(date);}return out;}
module.exports={day,addDays,recurring};
