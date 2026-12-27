import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const { outputFiles } = buildSync({
  stdin: { contents: "export * from './src/reports/situationer';export * from './src/reports/situationerPdf'", resolveDir: process.cwd() },
  write: false, platform: 'node', bundle: true, packages: 'external',
});
const mod = { exports: {} };
new Function('module', 'require', outputFiles[0].text)(mod, createRequire(import.meta.url));
const {makeSituationer, buildSituationerPdf} = mod.exports;
const today = new Date(2026,11,24);
const board = { name:'Test Project', columns:[{id:'p',name:'Phase'}] };
const draft = {total:'1000',amounts:{a:'750'},currency:'PHP',preparedBy:'Alex',role:'Lead',notes:'Review permits'};
const rows = ['a','b','c'].map((id,i)=>({
  columnId:'p',card:{id,title:'Task '+id,startDate:'2026-12-20',dueDate:'2026-12-28'},
  done:i===0,progress:i===0?100:0,status:i===0?'Completed':'Planned',
}));

test('contract amounts, planned curve and recorded progress reconcile',()=>{
  const {report,invalid} = makeSituationer(board,rows,today,draft);
  assert.equal(invalid,false);
  assert.deepEqual(report.phases[0].tasks.map(t=>t.value),[750,125,125]);
  assert.equal(report.actual,75);
  assert.equal(report.planned,50);
  const point=report.curve.find(p=>+p.date===+today);
  assert.equal(point.actualPct,75);
  assert.equal(point.projectedPct,75);
  assert.equal(makeSituationer(board,rows,today,{...draft,total:'300'}).invalid,true);
});

test('blank budgets use equal weights and undated tasks have no planned gain',()=>{
  const {report}=makeSituationer(board,[rows[0],{...rows[1],card:{id:'b',title:'Undated'}}],today,{...draft,total:'',amounts:{}});
  assert.equal(report.actual,50);
  assert.equal(report.planned,25);
});

test('export produces an A4 portrait PDF with the four situationer sections',async()=>{
  const pdf=buildSituationerPdf(makeSituationer(board,rows,today,draft).report);
  assert.equal(pdf.getNumberOfPages(),4);
  assert.ok(pdf.internal.pageSize.getWidth()<pdf.internal.pageSize.getHeight());
  const content=pdf.output();
  for (const text of ['Project Situationer Report','Schedule of Values','Work Schedule & Pauses','Observations & Sign-off','Review permits','Contract total','75.0%','WAYPOINT']) assert.ok(content.includes(text),text);
  assert.ok(!content.includes('WORKLANE'));
});

test('long reports paginate with totals and notes preserved',()=>{
  const tasks=Array.from({length:90},(_,i)=>({...rows[1],card:{...rows[1].card,id:String(i),title:'Work package '+i}}));
  const report=makeSituationer(board,tasks,today,draft).report;
  const pdf=buildSituationerPdf(report);
  assert.ok(pdf.getNumberOfPages()>4);
  const content=pdf.output();
  assert.ok(content.includes('Work package 89'));
  assert.ok(content.includes('Review permits'));
  assert.equal(content.match(/Contract total/g)?.length,1);
  assert.equal(report.phases[0].budget,1000);
});

test('overlapping pauses delay the baseline once per day',()=>{
  const paused = {...rows[0],card:{...rows[0].card,workSuspensions:[
    {from:'2026-12-21',to:'2026-12-22'},{from:'2026-12-22',to:'2026-12-23'}
  ]}};
  const {report}=makeSituationer(board,[paused],today,{...draft,amounts:{}});
  assert.equal(report.planned,12.5);
});
