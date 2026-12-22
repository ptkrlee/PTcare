import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editVisit} from '../src/visit-edit.js';
import {newVisit,newPatient,newForm} from '../src/records.js';
import {newChart,noteSource,chartReviewStatus} from '../src/charting/engine.js';
import {syncServicePlan} from '../src/service-plan.js';

test('visit metadata corrections preserve clinical entries, historical reviews and linked references',()=>{
 const p=newPatient({name:'테스트'},'2026-01-01'),v=p.visits[0],later=newVisit('2026-03-01',5);
 p.visits.push(later);
 v.forms.bbs={...newForm(),answers:{'bbs-0':4},completedAt:'2026-01-10T10:00:00Z'};
 const c=v.chart=newChart(v.date);
 c.draft='기존 초안';
 c.serviceRecord={photos:[{id:'photo',data:'image'}]};
 c.draftSource=noteSource(p,v,c);
 c.reviewed={text:c.draft,source:c.draftSource};
 c.history.push(c.reviewed);
 later.chart=newChart(later.date);
 later.chart.context.assessmentVisitId=v.id;
 later.chart.basicImport={sourceVisitId:v.id,sourceSequence:1,sourceDate:v.date};
 syncServicePlan(p);
 p.servicePlan.history.push(structuredClone(p.servicePlan.current));
 const before=structuredClone(p);
 editVisit(p,before.visits[0],{sequence:3,date:'2026-02-01',serviceDate:'2026-02-01'});
 assert.equal(p.visits.length,2);
 assert.deepEqual(v.forms,before.visits[0].forms);
 assert.deepEqual(c.serviceRecord,before.visits[0].chart.serviceRecord);
 assert.equal(c.draft,'기존 초안');
 assert.equal(chartReviewStatus(p,v,c),'stale');
 assert.deepEqual(c.history,before.visits[0].chart.history);
 assert.deepEqual(later.chart.basicImport,{sourceVisitId:v.id,sourceSequence:3,sourceDate:v.date});
 assert.equal(later.chart.context.assessmentVisitId,v.id);
 assert.equal(p.servicePlan.current.sources[0].sequence,3);
 assert.equal(p.servicePlan.current.sources[0].date,v.date);
 assert.deepEqual(p.servicePlan.history,before.servicePlan.history);
});

test('rejects invalid or stale input before changing either visit, even with a pending number swap',()=>{
 const p=newPatient({},'2026-01-01'),v=p.visits[0],other=newVisit('2026-01-02',2);
 p.visits.push(other);
 const before=structuredClone(p);
 for(const input of [{sequence:0},{sequence:1.5},{date:'2026-02-30'},{sequence:2},{sequence:2,swap:{...other,date:'2026-02-03'}},{sequence:3,swap:other}]){
  assert.throws(()=>editVisit(p,v,{sequence:3,date:v.date,...input}));
  assert.deepEqual(p,before);
 }
 v.chart=newChart(v.date);
 assert.throws(()=>editVisit(p,before.visits[0],{sequence:3,date:v.date}),/변경/);
 assert.equal(v.sequence,1);
});

test('renumbering alone invalidates a note with no reference measures and keeps assessment-only visits chart-free',()=>{
 const p=newPatient({},'2026-01-01'),v=p.visits[0];
 editVisit(p,v,{date:v.date,sequence:2});
 assert.equal(v.chart,undefined);
 const c=v.chart=newChart(v.date);
 c.draft='2회차';c.draftSource=noteSource(p,v,c);
 c.reviewed={source:c.draftSource,text:c.draft};
 assert.equal(chartReviewStatus(p,v,c),'reviewed');
 editVisit(p,v,{date:v.date,sequence:7,serviceDate:v.date});
 assert.equal(chartReviewStatus(p,v,c),'stale');
 assert.equal(c.draft,'2회차');
});
