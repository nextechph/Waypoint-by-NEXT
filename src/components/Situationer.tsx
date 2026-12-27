import {Choice} from './ui/Select';
import React, { useMemo, useState } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import type { Board } from '../types';
import type { Row } from './RoadmapBrief';
import { makeSituationer, type Draft } from '../reports/situationer';

export default function Situationer({board, rows, today}: {board: Board; rows: Row[]; today: Date}) {
  const user = useAuthStore(s => s.user);
  const key = 'waypoint-report:' + user?.id + ':' + board.id;
  const [draft,setDraft] = useState<Draft>(() => {
    const defaults = { currency:'PHP', total:'', amounts:{}, notes:'', preparedBy:user?.name || '', role:'', period:'' };
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') }; }
    catch { return defaults; }
  });
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(true);
  function edit(change: Partial<Draft>) {
    const next = {...draft,...change};
    setDraft(next);
    try { localStorage.setItem(key,JSON.stringify(next)); setSaved(true); }
    catch { setSaved(false); }
  }
  const {report,invalid,unpriced,fixed} = useMemo(() => makeSituationer(board,rows,today,draft),[board,rows,today,draft]);
  const money = (n:number) => n.toLocaleString('en-US',{style:'currency',currency:draft.currency});
  async function download() {
    setBusy(true);
    setError('');
    try {
      const {downloadSituationerPdf} = await import('../reports/situationerPdf');
      await downloadSituationerPdf(report);
    } catch {
      setError('The PDF could not be created. Please try again.');
    } finally { setBusy(false); }
  }
  const delta = report.actual - report.planned;
  const points = report.curve;
  const first = +points[0].date;
  const span = +points[points.length-1].date - first;
  return <div className="rm-paper rm-situation">
    <div className="rm-bar">
      <div style={{flex:1}}><small>FULL PROJECT · {report.date}</small><h1>Project situationer</h1></div>
      <button className="btn btn-primary" disabled={busy || invalid || !rows.length} onClick={download}>
        {busy ? 'Preparing…' : 'Download situationer PDF'}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!rows.length && <p>Add a deliverable to generate your first report.</p>}
    <div className="rm-metrics">
      <div><small>Contract value</small>{report.budget ? money(report.budget) : 'Not set'}</div>
      <div><small>Planned</small>{report.planned.toFixed(1)}%</div>
      <div><small>Accomplished</small>{report.actual.toFixed(1)}%</div>
      <div><small>Variance</small>{delta>0?'+':''}{delta.toFixed(1)} pp</div>
    </div>
    <h2>Cumulative progress</h2>
    <svg viewBox="0 0 620 145" width="100%" role="img" aria-label="Planned, accomplished and forecast progress">
      {[0,25,50,75,100].map(p=><g key={p}>
        <text x="0" y={129-p*1.15} fontSize="10" fill="currentColor">{p}%</text>
        <path d={`M34 ${125-p*1.15}h580`} stroke="currentColor" opacity=".13"/>
      </g>)}
      {(['plannedPct','actualPct','projectedPct'] as const).map((key,i)=>
        <polyline key={key} fill="none" stroke="currentColor" strokeWidth={i===1?3:1.6}
          strokeDasharray={['7 4','none','2 3'][i]}
          points={points.filter(p=>p[key]!=null).map(p=>`${34+(+p.date-first)/span*580},${125-p[key]!*1.15}`).join(' ')}/>)}
      <circle fill="currentColor" cx={34+(+today-first)/span*580} cy={125-report.actual*1.15} r="4"/>
    </svg>
    <div className="rm-bar" style={{justifyContent:'space-between'}}>
      <small>{points[0].date.toLocaleDateString()}</small><small>– – Planned　━━ Accomplished　··· Forecast</small>
      <small>{points[points.length-1].date.toLocaleDateString()}</small>
    </div>
    <small>Today’s progress is recorded. Earlier progress is estimated. Forecasts assume remaining work ends by its due date, or tomorrow if overdue. Undated work has no planned gain.</small>
    <details>
      <summary>Contract & schedule of values</summary>
      <div className="rm-fields">
        <label>Currency<Choice value={draft.currency} onChange={choice=>edit({currency:choice})}>
          {['PHP','USD','EUR','GBP','JPY'].map(c=><option key={c}>{c}</option>)}
        </Choice></label>
        <label>Contract total<input type="number" min="0" step=".01" placeholder="Sum of amounts" value={draft.total} onChange={e=>edit({total:e.target.value})}/></label>
      </div>
      <small>{money(fixed)} entered. Blank values split any remaining balance equally. Without a budget each task has equal weight.</small>
      {report.phases.map(p=><React.Fragment key={p.code}>
        <h2>{p.code} · {p.name} · {money(p.budget)}</h2>
        {p.tasks.map(t=>{
          const id = t.id;
          return <label className="rm-value" key={t.code}><span>{t.code}　{t.title} · {t.progress}%</span>
            <input type="number" min="0" step=".01" placeholder={t.value.toFixed(2)} value={draft.amounts[id]??''}
              onChange={e=>edit({amounts:{...draft.amounts,[id]:e.target.value}})}/></label>;
        })}
      </React.Fragment>)}
    </details>
    {invalid && <p role="alert">Adjust the contract total or deliverable amounts to reconcile the budget.</p>}
    {!invalid && !!fixed && !!unpriced && report.budget===fixed && <p>{unpriced} blank values have zero weight. Set a larger contract total to allocate a balance.</p>}
    <details><summary>Observations & sign-off</summary>
      <div className="rm-fields">
        {(['preparedBy','role','period'] as const).map((field,i)=><label key={field}>{['Prepared by','Role','Reporting period'][i]}
          <input value={draft[field]} placeholder={field==='period'?report.period:''} onChange={e=>edit({[field]:e.target.value})}/></label>)}
      </div>
      <label>Executive observations<textarea rows={4} placeholder="Risks, decisions needed and next steps" value={draft.notes} onChange={e=>edit({notes:e.target.value})}/></label>
    </details>
    {!saved&&<small>Browser storage unavailable. Changes are temporary.</small>}
  </div>;
}
