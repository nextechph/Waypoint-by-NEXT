import { TaskLabels } from './TaskLabels';
import Situationer from './Situationer';
import React, { useRef } from 'react';
import type { Board, Card } from '../types';
import '../styles/roadmapBrief.css';

export const filters = {
  all: 'All work', overdue: 'Overdue', soon: 'Due in 7 days', undated: 'No due date',
  completed: 'Completed', active: 'All open',
};
export type StatusFilter = keyof typeof filters;

export function calendarDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function dateLabel(date: Date | null) {
  return date?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) ?? 'No due date';
}

type Task = { card: Card; columnName: string; columnId: string; sprint?: { name: string } };

export function describeRoadmap<T extends Task>(tasks: T[], board: Board, today: Date) {
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + 7);
  const members = new Map(board.members?.map(m => [m.id, m.name]));
  const open = new Map(tasks.filter(t => !t.card.completed && !t.card.actualEndDate).map(t => [t.card.id, t.card.title]));
  return tasks.map(task => {
    const { card } = task;
    const due = calendarDate(card.dueDate);
    const done = !open.has(card.id);
    const bucket = done ? 'completed' : !due ? 'undated' : due < today ? 'overdue' : due < horizon ? 'soon' : 'later';
    const owners = card.assignees?.map(id => members.get(id) || id).join(', ') || 'Unassigned';
    const waiting = card.dependencies?.map(id => open.get(id)).filter(Boolean).join(', ');
    const progress = done ? 100 : (card.progress ?? 0);
    const status = done ? 'Completed' : bucket === 'overdue' ? 'Overdue' : waiting ? 'Waiting' :
      card.actualStartDate || progress > 0 ? 'In progress' : 'Planned';
    const search = [card.title, task.columnName, task.sprint?.name, owners].join(' ').toLowerCase();
    return { ...task, due, done, bucket, owners, waiting, status, progress, search };
  });
}

export type Row = ReturnType<typeof describeRoadmap>[number];
type Props = { rows: Row[]; board: Board; onOpen: (id: string) => void };

export function DeliveryList({ rows, board, onOpen }: Props) {
  const phases = new Map<string, Row[]>();
  for (const row of rows) {
    if (!phases.has(row.columnId)) phases.set(row.columnId, []);
    phases.get(row.columnId)!.push(row);
  }
  return <div className="rm-scroll">
    {!rows.length && <p className="rm-empty">No deliverables to show. Check your filters or add a deliverable.</p>}
    {board.columns.map(col => {
      const items = phases.get(col.id);
      if (!items) return null;
      const complete = items.filter(t => t.done).length;
      return <details key={col.id} open className="rm-phase">
        <summary>{col.name} <small>{complete} of {items.length} complete</small>
          <progress value={complete} max={items.length} />
        </summary>
        {items.map(t => <button type="button" key={t.card.id} className="rm-item" onClick={() => onOpen(t.card.id)}>
          <span><strong>{t.card.isMilestone && '◆ '}{t.card.title}</strong><TaskLabels labels={t.card.labels} />
            <small>{t.owners}{!t.done && t.waiting && ' · Waiting on ' + t.waiting}</small></span>
          <span><small>Due</small>{dateLabel(t.due)}</span>
          <span className="rm-status" data-state={t.bucket}>{t.status}</span>
          <span>{t.progress}%</span>
        </button>)}
      </details>;
    })}
  </div>;
}

const paper = `body{max-width:840px;margin:36px auto;padding:0 24px;font:14px/1.5 system-ui;color:#18202b}
h1,h2{line-height:1.2;break-after:avoid}h2{font-size:17px;margin-top:28px}
section{border-top:1px solid #ddd;padding:9px 0;break-inside:avoid}
small{display:block;color:#475569}article{overflow-wrap:anywhere}@page{margin:18mm}@media print{body{margin:0;padding:0}}`;

export function RoadmapBrief({ rows, board, today, exportCSV }: Pick<Props,'rows'|'board'> & { today: Date; exportCSV: () => void }) {
  const preview = useRef<HTMLElement>(null);
  const ordered = [...rows].sort((a,b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
  const count = (key: string) => rows.filter(t => t.bucket === key).length;
  const sections: [string, Row[]][] = [
    ['Overdue', ordered.filter(t => t.bucket === 'overdue')],
    ['Due in the next 7 days, including today', ordered.filter(t => t.bucket === 'soon')],
    ['Open dependencies', ordered.filter(t => !t.done && t.waiting)],
    ['Upcoming milestones', ordered.filter(t => !t.done && t.card.isMilestone)],
    ['Needs a due date', ordered.filter(t => t.bucket === 'undated')],
    ['Later work', ordered.filter(t => t.bucket === 'later' && !t.card.isMilestone)],
    ['Completed to date', ordered.filter(t => t.done)],
  ];
  function exportReport(print: boolean) {
    if (!preview.current) return;
    const html = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Waypoint SITREP</title><style>' +
      paper + '</style><body>' + preview.current.outerHTML + '</body></html>';
    if (print) {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:none';
      frame.onload = () => {
        frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
        frame.contentWindow?.print();
      };
      frame.srcdoc = html;
      document.body.appendChild(frame);
      return;
    }
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = board.name.replace(/[^a-z0-9-]+/gi, '-') + '-SITREP-' + dateLabel(today) + '.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return <div className="rm-scroll">
    <Situationer key={board.id} board={board} rows={rows} today={today} />
    <h3>Operational summary</h3>
    <div className="rm-bar">
      <button className="btn btn-primary" onClick={() => exportReport(true)}>Print summary</button>
      <button className="btn btn-secondary" onClick={() => exportReport(false)}>Download SITREP (.html)</button>
      <button className="btn btn-secondary" onClick={exportCSV}>Export Gantt CSV</button>
    </div>
    <article className="rm-paper" ref={preview}>
      <small>WAYPOINT · SITUATION REPORT · {dateLabel(today)}</small>
      <h1>{board.name}</h1>
      <p>{count('completed')} of {rows.length} deliverables complete. {count('overdue')} overdue, {count('soon')} due within seven days and {count('undated')} open without a due date.</p>
      <small>Full project, regardless of filters. Milestones and dependencies may also appear in deadline sections.</small>
      {sections.map(([title, items]) => <React.Fragment key={title}>
        <h2>{title} ({items.length})</h2>
        {items.map(t => {
          const finish = calendarDate(t.card.actualEndDate || t.card.completedAt);
          return <section key={t.card.id}>
            <strong>{t.card.title}</strong> · {t.status} · {t.progress}%
            <small>{t.columnName} · {t.owners} · {t.due ? 'Due ' + dateLabel(t.due) : 'No due date'}
              {t.done && finish && ' · Finished ' + dateLabel(finish)}</small>
            {!t.done && t.waiting && <small>Waiting on {t.waiting}</small>}
          </section>;
        })}
      </React.Fragment>)}
    </article>
  </div>;
}
