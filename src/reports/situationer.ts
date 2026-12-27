import type { Row } from '../components/RoadmapBrief';
import type { Board } from '../types';
import type { SituationerReport } from './situationerPdf';

export interface Draft {
  currency: string;
  total: string;
  amounts: Record<string, string>;
  preparedBy: string;
  role: string;
  notes: string;
  period: string;
}

export function day(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
export function asDate(n: number) {
  const d = new Date(n * 86400000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
export function asDay(value?: string | null) {
  if (!value) return null;
  const date = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  return Number.isFinite(+date) ? day(date) : null;
}
export const iso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
const label = (n: number | null) => n == null ? 'Not recorded' : iso(n);
const cents = (value: string) => Math.round(Math.max(0, Number(value) || 0) * 100);
const ratio = (n: number) => Math.min(1, Math.max(0, n));

export function makeSituationer(board: Board, rows: Row[], today: Date, draft: Draft) {
  const now = day(today);
  const fixed = rows.reduce((sum, t) => sum + cents(draft.amounts[t.card.id]), 0);
  const total = cents(draft.total) || fixed;
  const unpriced = rows.filter(t => !draft.amounts[t.card.id]).length;
  const invalid = fixed > total || (!unpriced && total !== fixed);
  let remainder = Math.max(0, total - fixed);
  let slots = unpriced;
  const dates = new Set([now]);
  const items = rows.map(row => {
    const { card } = row;
    const amount = draft.amounts[card.id];
    const value = amount ? cents(amount) : Math.floor(remainder / slots--);
    if (!amount) remainder -= value;
    const end = asDay(card.dueDate);
    const start = asDay(card.startDate);
    const actualStart = asDay(card.actualStartDate);
    const finish = asDay(card.actualEndDate || card.completedAt);
    const pauses = (card.workSuspensions || []).map(p => [asDay(p.from), asDay(p.to)] as const)
      .filter((p): p is readonly [number, number] => p[0] != null && p[1] != null && p[1] >= p[0])
      .sort((a,b) => a[0] - b[0]);
    const baseline = end == null ? null : Math.min(start ?? end, end);
    const forecast = row.done || end == null ? null : Math.max(now + 1, end);
    for (const n of [start, end, actualStart, finish, forecast]) if (n != null) dates.add(n);
    const planned = (at: number) => {
      if (end == null || baseline == null || at < baseline) return 0;
      let elapsed = at - baseline;
      let cursor = baseline;
      for (const [a,b] of pauses) {
        elapsed -= Math.max(0, Math.min(at, b) - Math.max(cursor, a) + 1);
        cursor = Math.max(cursor, b + 1);
      }
      return end === baseline ? Number(elapsed >= 0) : ratio(elapsed / (end - baseline));
    };
    const recorded = row.progress / 100;
    const historyStart = actualStart ?? baseline ?? finish ?? now;
    const historyEnd = row.done ? finish ?? now : now;
    const history = (at: number) => at >= now || at >= historyEnd ? recorded :
      recorded * ratio((at - historyStart) / Math.max(1, historyEnd - historyStart));
    const projected = (at: number) => forecast == null ? recorded :
      recorded + (1 - recorded) * ratio((at - now) / (forecast - now));
    return { row, value, start, end, actualStart, finish, planned, history, projected };
  });
  function average(group: typeof items, at: number, key: 'planned' | 'history' | 'projected') {
    const weight = group.reduce((sum, item) => sum + item.value, 0);
    return group.reduce((sum, item) => sum + item[key](at) * (weight ? item.value : 1), 0) * 100 /
      (weight || group.length || 1);
  }
  const ordered = [...dates].sort((a,b) => a-b);
  const first = ordered[0] - 1, last = ordered[ordered.length - 1];
  // Bound chart size for multi-year projects while keeping the report date exact.
  const samples = new Set([first, now, last]);
  for (let i = first; i < last; i += Math.ceil((last-first)/240)) samples.add(i);
  const curve = [...samples].sort((a,b) => a-b).map(n => ({
    date: asDate(n), plannedPct: average(items,n,'planned'),
    actualPct: n <= now ? average(items,n,'history') : null,
    projectedPct: n >= now ? average(items,n,'projected') : null,
  }));
  const phases = board.columns.map((col,i) => {
    const group = items.filter(t => t.row.columnId === col.id);
    const code = String.fromCharCode(65 + i % 26);
    const prefix = i < 26 ? code : String(Math.floor(i/26)) + code;
    return { code: prefix, name: col.name, budget: group.reduce((sum,t) => sum + t.value, 0)/100,
      progress: average(group,now,'history'), tasks: group.map((t,j) => ({
        id: t.row.card.id, code: prefix + '.' + (j+1), title: t.row.card.title, status: t.row.status, value: t.value/100,
        progress: t.row.progress, start: label(t.start), end: label(t.end),
        actualStart: label(t.actualStart), actualEnd: label(t.finish),
        pauses: t.row.card.workSuspensions?.map(p => p.from + ' to ' + p.to + (p.reason ? ': ' + p.reason : '')).join('; ') || 'None',
      })) };
  }).filter(p => p.tasks.length);
  const report: SituationerReport = {
    project: board.name, description: board.description || 'Project progress, schedule and financial accomplishment',
    date: iso(now), currency: draft.currency, budget: total/100, planned: average(items,now,'planned'),
    actual: average(items,now,'history'), preparedBy: draft.preparedBy, preparedByRole: draft.role,
    notes: draft.notes, period: draft.period || 'As of ' + iso(now), phases, curve,
  };
  return { report, invalid, fixed: fixed/100, unpriced };
}
