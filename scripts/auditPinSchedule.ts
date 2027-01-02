import assert from 'node:assert/strict';
import type { CentralContentProject, PinterestPin, PublishingJob } from '../src/types/contentEngine';
import { applyPinPlan, defaultWindow, planPins, validWindow } from '../src/utils/pinSchedule';

process.env.TZ='Europe/Vienna';
const pin=(id:string,fields:Partial<PinterestPin>={})=>({id,title:id,status:'ai_generated',...fields} as PinterestPin);
const project={
  id:'campaign', userId:'alice',projectSettings:{id:'site'},
  pinterestPins:[pin('a'),pin('b',{video:{id:'movie',seconds:10,style:'type'}}),pin('c',{status:'published'}),pin('d',{status:'scheduled'}),pin('e',{scheduledDate:'2027-01-11T09:00'}),pin('f'),pin('g')],
  calendarItems:[{id:'a',channel:'pinterest',status:'draft',scheduledDate:''},{id:'a',channel:'instagram',status:'draft',scheduledDate:'2030-01-01'},{id:'g',channel:'pinterest',status:'draft',publishingJobId:'lock'}],
} as CentralContentProject;
const job={platform:'PINTEREST',projectId:'site',contentId:'f',contentProjectId:'campaign',userId:'alice',scheduledAt:'2027-01-04T09:00',status:'SCHEDULED'} as PublishingJob;
const w={...defaultWindow,days:[1,3,5],to:'10:00'};
const now=Date.parse('2027-01-01T10:00');
const start='2027-01-02';
const other={...project,id:'another',pinterestPins:[pin('other',{scheduledDate:'2027-01-06T09:00'})]};
const plan=planPins(project,[other],[job],'alice',w,start,false,now);
assert.deepEqual(plan.map(s=>[s.id,s.time]),[['a','2027-01-08T09:00'],['b','2027-01-13T09:00']]);
const saved=applyPinPlan(project,plan);
assert.equal(saved.calendarItems[0].scheduledDate,plan[0].time);
assert.equal(saved.calendarItems[1],project.calendarItems[1]);
assert.equal(saved.pinterestPins[1].video,project.pinterestPins[1].video);
assert.equal(saved.pinterestPins[1].status,'ai_generated');
assert.equal(project.pinterestPins[1].scheduledDate,undefined);
assert.deepEqual(planPins(saved,[other],[job],'alice',w,start,false,now),[]);
assert.deepEqual(planPins(saved,[other],[job],'alice',w,start,true,now).map(s=>s.id),['a','b','e']);
assert.throws(()=>planPins(project,[],[],'bob',w,start,false,now));
assert.throws(()=>planPins(project,[],[],'alice',w,'2027-02-29',false,now));
assert.throws(()=>planPins(project,[],[],'alice',w,'2026-12-01',false,now));
assert.equal(planPins(project,[{...other,userId:'bob'},{...other,projectSettings:{...other.projectSettings,id:'different'}}],
  [{...job,userId:'bob'},{...job,platform:'INSTAGRAM'},{...job,contentProjectId:'other',projectId:'other'}],'alice',w,start,false,now)[0].time,'2027-01-04T09:00');
for(const invalid of [{days:[]},{hours:0},{hours:169},{from:'19:30',to:'07:00'},{to:'25:00'}]) assert.ok(!validWindow({...w,...invalid}));
const simple={...project,pinterestPins:[pin('1'),pin('2')],calendarItems:[]};
const times=(date:string,from:string,to:string,hours:number)=>planPins(simple,[],[],'alice',{...defaultWindow,from,to,hours},date,false,now).map(s=>s.time);
assert.deepEqual(times('2027-01-01','10:00','13:00',2),['2027-01-01T10:15','2027-01-01T12:15']);
assert.deepEqual(times('2027-03-28','02:00','03:00',1),['2027-03-28T03:00','2027-03-29T02:00']);
assert.deepEqual(times('2027-03-27','09:00','11:00',24),['2027-03-27T09:00','2027-03-28T10:00']);
assert.deepEqual(times('2027-10-31','02:30','02:30',1),['2027-10-31T02:30','2027-11-01T02:30']);
assert.throws(()=>planPins({...simple,pinterestPins:Array.from({length:60},(_,i)=>pin(String(i)))},[],[],'alice',{...w,days:[1],hours:168},start,false,now),/horizon/);
console.log('Pin scheduling passed: protected dates, projects, jobs, gaps, DST, horizon, draft-only changes');
