import {useSlidingPill} from './ui/transitions';
import { TaskLabels } from './TaskLabels';
import React, { useState } from 'react';
import type { Row } from './RoadmapBrief';
import { day, asDay, asDate, iso } from '../reports/situationer';
import { useWorkStore } from '../store/useWorkStore';

function ScheduleEditor({row, close}: {row:Row; close:()=>void}) {
  const {card} = row;
  const update = useWorkStore(s=>s.updateCard);
  const value = (raw?:string|null) => {
    const n = asDay(raw);
    return n == null ? '' : iso(n);
  };
  return <form className="rm-fields rm-schedule" onSubmit={e=>{
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (name:string)=>String(data.get(name)||'');
    const start = read('start'), end = read('end');
    const progress = Number(read('progress'));
    update(card.id, {
      ...(start!==value(card.startDate) && {startDate:start ? new Date(start+'T00:00:00').toISOString() : null}),
      ...(end!==value(card.dueDate) && {dueDate:end ? new Date(end+'T23:59:59').toISOString() : null}),
      ...(!row.done && {progress, ...(progress===100 && {completed:true,completedAt:new Date().toISOString()})}),
    });
    close();
  }}>
    <label>Start<input name="start" type="date" defaultValue={value(card.startDate)} onChange={e=>{
      const end = e.currentTarget.form!.elements.namedItem('end') as HTMLInputElement;
      end.min = e.target.value;
    }}/></label>
    <label>Due<input name="end" type="date" min={value(card.startDate)} defaultValue={value(card.dueDate)}/></label>
    <label>Progress (%)<input type="number" name="progress" required min="0" max="100" step="any" disabled={row.done} defaultValue={row.progress}/></label>
    <button className="btn btn-primary">Save</button>
    <button className="btn btn-secondary" type="button" onClick={close}>Cancel</button>
  </form>;
}

export default function ProjectGantt({rows,today,onOpen,observer}:{rows:Row[];today:Date;onOpen:(id:string)=>void;observer?:boolean}) {
  const now = day(today);
  const [zoom,setZoom] = useState(0);
  const [anchor,setAnchor] = useState(now);
  const [editing,setEditing] = useState('');
  const [collapsed,setCollapsed] = useState<Set<string>>(new Set());
  const groups = new Map<string,Row[]>();
  let first = Infinity, last = -Infinity;
  rows.forEach(t=>{
    if (!groups.has(t.columnId)) groups.set(t.columnId,[]);
    groups.get(t.columnId)!.push(t);
    for(const n of [asDay(t.card.startDate),asDay(t.card.dueDate)]) {
      if(n!=null) {first=Math.min(first,n);last=Math.max(last,n);}
    }
  });
  if(!Number.isFinite(first)) { first=now; last=now+27; }
  const from = zoom ? anchor : first-1;
  const days = zoom || Math.max(7,last-first+3);
  const x = (n:number)=>100*(n-from)/days;
  const date = (n:number)=>asDate(n).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  const reset = (size:number) => {
    setZoom(size);
    setAnchor(now>=first && now<=last ? now-2 : first);
  };
  const zoomPill=useSlidingPill<HTMLDivElement>(zoom,'[aria-pressed="true"]');
  const marker = now>=from && now<from+days && <i className="rm-today" style={{left:x(now+.5)+'%'}}/>;
  return <div className="rm-scroll">
    <div className="rm-bar rm-gantt-nav">
      <div ref={zoomPill.barRef} className="rm-switch wp-glide" role="group" aria-label="Gantt range">{zoomPill.pill}{[0,14,42,90].map((n,i)=>
        <button key={n} aria-pressed={zoom===n} onClick={()=>reset(n)}>{['Fit project','2 weeks','6 weeks','90 days'][i]}</button>)}</div>
      {zoom>0 && <button className="btn btn-secondary" aria-label="Previous period" onClick={()=>setAnchor(anchor-days)}>‹</button>}
      <strong>{date(from)} – {date(from+days-1)}</strong>
      {zoom>0 && <button className="btn btn-secondary" aria-label="Next period" onClick={()=>setAnchor(anchor+days)}>›</button>}
      <button className="btn btn-secondary" onClick={()=>{setZoom(zoom||14);setAnchor(now-2);}}>Today</button>
    </div>
    <div className="rm-bar ux-gantt-help">
      <details>
        <summary>Reading the chart</summary>
        <small>{!observer && 'Select a bar to edit dates and progress. '}Fill shows progress · ◆ Milestone · ● Single date · Dashed line today.</small>
      </details>
      {!!groups.size && <button className="btn btn-secondary"
        onClick={()=>setCollapsed(collapsed.size ? new Set() : new Set(groups.keys()))}>
        {collapsed.size ? 'Expand all' : 'Collapse all'}
      </button>}
    </div>
    {!rows.length && <p className="rm-empty">No deliverables match this view.</p>}
    <div className="rm-gantt">
      <div className="rm-gantt-grid rm-ruler"><strong>Deliverable</strong><div>
        {[0,1,2,3].map(i=><span key={i}>{asDate(from+Math.floor(days*i/4)).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>)}
      </div></div>
      {[...groups].map(([id,items])=><details open={!collapsed.has(id)} key={id} onToggle={event=>{
        const open = event.currentTarget.open;
        setCollapsed(prev=>{
          if (open !== prev.has(id)) return prev;
          const next = new Set(prev);
          if(open) next.delete(id); else next.add(id);
          return next;
        });
      }}>
        <summary>{items[0].columnName} · {items.filter(t=>t.done).length}/{items.length} complete</summary>
        {items.map(t=>{
          const {card} = t;
          const start=asDay(card.startDate), end=asDay(card.dueDate);
          const a=card.isMilestone ? end??start : start??end;
          const b=end??start;
          const edit=()=>observer?onOpen(card.id):setEditing(editing===card.id?'':card.id);
          const range = start==null && end==null?'Unscheduled':start==null?'Due '+date(end!):end==null?'Starts '+date(start):date(start)+' – '+date(end);
          return <React.Fragment key={card.id}>
            <div className="rm-gantt-grid">
              <button onClick={()=>onOpen(card.id)} title={card.title}><strong>{card.title}</strong><TaskLabels labels={t.card.labels} /><small>{t.owners} · {t.status} · {t.progress}%</small><small>{range}</small></button>
              <button className="rm-track" onClick={edit} aria-label={`${observer?'Open':'Edit schedule for'} ${card.title}, ${range}`} title={range}>
                {marker}
                {a==null || b==null ? <small>{observer?'Unscheduled':'+ Set dates'}</small> :
                 a>b ? 'Check dates' : b<from ? '← Earlier' : a>=from+days ? 'Later →' :
                 card.isMilestone || start==null || end==null ?
                   <span style={{position:'absolute',left:x(a+.5)+'%',transform:'translate(-50%,-50%)'}}>{card.isMilestone?'◆':'●'}</span> :
                   <span className="rm-span" style={{left:Math.max(0,x(a))+'%',width:(Math.min(100,x(b+1))-Math.max(0,x(a)))+'%'}}>
                     <i style={{width:t.progress+'%'}}/>
                   </span>}
              </button>
            </div>
            {!observer && editing===card.id && <ScheduleEditor row={t} close={()=>setEditing('')}/>}
          </React.Fragment>;
        })}
      </details>)}
    </div>
  </div>;
}
