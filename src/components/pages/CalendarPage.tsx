import {PersonalTasks} from '../PersonalTasks';
import {MeetingAgenda} from '../MeetingAgenda';
import type {AccountItem} from '../../lib/accounts';
import React, { useMemo, useState } from 'react';
import {
  useWorkspace,
  toDate,
  hasTime,
  startOfDay,
  dayDiff,
  formatTime,
  type CardMeta,
} from '../../lib/workspace';
import { useIsMobile } from '../../utils';
import { ChevronLeft, ChevronRight } from '../ui/icons';
import { RevealLines, useSlidingPill } from '../ui/transitions';

interface Props {
  items:AccountItem[]; refresh:()=>Promise<void>;
  onOpenCard: (cardId: string, boardId?: string) => void;
}

type Mode = 'day' | 'week' | 'month';
const HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 8 AM – 8 PM
const HOUR_H = 56;

function mondayOf(d: Date) {
  const x = startOfDay(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function CalendarPage({ onOpenCard,items,refresh }: Props) {
  const { cards, myCards } = useWorkspace();
  const isMobile = useIsMobile(860);
  const [mode, setMode] = useState<Mode>(isMobile ? 'month' : 'week');
  const [mineOnly, setMineOnly] = useState(false);
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const today = startOfDay(new Date());
  const whoTabs = useSlidingPill<HTMLDivElement>(mineOnly);
  const modeTabs = useSlidingPill<HTMLDivElement>(mode);

  const source = mineOnly ? myCards : cards;
  const dated = useMemo(() => source.filter((c) => c.card.dueDate), [source]);
  const onDay = (day: Date) => dated.filter((c) => dayDiff(toDate(c.card.dueDate!), day) === 0);

  // Keep overlapping events reachable even at the top and bottom of the workday.
  function slotsFor(date: Date) {
    const slots: { top: number; items: CardMeta[] }[] = [];
    const timed = onDay(date)
      .filter((c) => hasTime(c.card.dueDate!))
      .sort((a, b) => +toDate(a.card.dueDate!) - +toDate(b.card.dueDate!));
    for (const item of timed) {
      const t = toDate(item.card.dueDate!);
      const top = Math.max(0, Math.min(HOURS.length - 1, t.getHours() + t.getMinutes() / 60 - HOURS[0])) * HOUR_H;
      const previous = slots[slots.length - 1];
      if (previous && top - previous.top < HOUR_H) previous.items.push(item);
      else slots.push({ top, items: [item] });
    }
    return slots;
  }

  const shift = (dir: number) => {
    const next = new Date(anchor);
    if (mode === 'day') next.setDate(next.getDate() + dir);
    else if (mode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir, 1);
    setAnchor(next);
  };

  const weekStart = mondayOf(anchor);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const gridStart = mondayOf(monthStart);
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  const range:[Date,Date]=mode==='day'?[anchor,addDays(anchor,1)]:mode==='week'?[weekStart,addDays(weekStart,7)]:[monthStart,new Date(anchor.getFullYear(),anchor.getMonth()+1,1)];
  const showDay = (d: Date) => {
    setAnchor(d);
    setMode('day');
  };
  const title =
    mode === 'day'
      ? anchor.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : mode === 'week'
        ? `${weekDays[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
        : anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="wp-page">
      <div className="wp-page-inner">
        <header className="wp-hero compact">
          <RevealLines>
            <h1 className="wp-display md">Calendar</h1>
            <p className="wp-lede">
              {onDay(today).filter((t) => !t.card.completed && !t.card.actualEndDate).length} open tasks due today
              · {mineOnly ? 'Assigned to you' : 'Everyone'}
            </p>
          </RevealLines>
        </header>

        <div className="wp-toolbar">
          <div className="wp-cal-nav">
            <button
              type="button"
              className="wp-icon-ghost bordered"
              onClick={() => shift(-1)}
              aria-label="Previous"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="wp-btn wp-btn-ghost"
              onClick={() => setAnchor(startOfDay(new Date()))}
            >
              Today
            </button>
            <button type="button" className="wp-icon-ghost bordered" onClick={() => shift(1)} aria-label="Next">
              <ChevronRight size={16} />
            </button>
            <span className="wp-cal-title">{title}</span>
          </div>
          <div className="wp-toolbar-right">
            <div ref={whoTabs.barRef} className="wp-segmented has-pill">
              {whoTabs.pill}
              <button type="button" className={!mineOnly ? 'active' : ''} onClick={() => setMineOnly(false)}>
                Everyone
              </button>
              <button type="button" className={mineOnly ? 'active' : ''} onClick={() => setMineOnly(true)}>
                Mine
              </button>
            </div>
            <div ref={modeTabs.barRef} className="wp-segmented has-pill">
              {modeTabs.pill}
              <button type="button" className={mode === 'day' ? 'active' : ''} onClick={() => setMode('day')}>
                Day
              </button>
              <button type="button" className={mode === 'week' ? 'active' : ''} onClick={() => setMode('week')}>
                Week
              </button>
              <button type="button" className={mode === 'month' ? 'active' : ''} onClick={() => setMode('month')}>
                Month
              </button>
            </div>
          </div>
        </div>

        <MeetingAgenda items={items} refresh={refresh} range={range}/>
        <PersonalTasks items={items.filter(t=>t.kind==='task'&&t.starts_at&&!t.done&&new Date(t.starts_at)>=range[0]&&new Date(t.starts_at)<range[1])} refresh={refresh}/>
        {mode === 'day' ? (
          <div className="ux-day">
            {onDay(anchor)
              .sort((a, b) => +toDate(a.card.dueDate!) - +toDate(b.card.dueDate!))
              .map((item) => (
                <Event key={item.card.id} item={item} onOpen={onOpenCard} />
              ))}
            {!onDay(anchor).length && <p className="wp-muted">No deadlines on this day.</p>}
          </div>
        ) : mode === 'week' ? (
          <div className="wp-week">
            <div className="wp-week-head">
              <div />
              {weekDays.map((d) => (
                <button
                  onClick={() => showDay(d)}
                  key={d.toISOString()}
                  className={`wp-week-day${dayDiff(d, today) === 0 ? ' today' : ''}`}
                >
                  <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                  <strong>{d.getDate()}</strong>
                </button>
              ))}
            </div>
            <div className="wp-week-allday">
              <div className="wp-week-gutter">All day</div>
              {weekDays.map((d) => (
                <div key={d.toISOString()} className="wp-week-allday-cell">
                  {onDay(d)
                    .filter((c) => !hasTime(c.card.dueDate!))
                    .map((c) => (
                      <Event key={c.card.id} item={c} onOpen={onOpenCard} compact />
                    ))}
                </div>
              ))}
            </div>
            <div className="wp-week-grid" style={{ height: HOURS.length * HOUR_H }}>
              <div className="wp-week-hours">
                {HOURS.map((h) => (
                  <div key={h} style={{ height: HOUR_H }}>
                    {new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}
                  </div>
                ))}
              </div>
              {weekDays.map((d) => (
                <div key={d.toISOString()} className={`wp-week-col${dayDiff(d, today) === 0 ? ' today' : ''}`}>
                  {slotsFor(d).map(({ top, items }) => (
                    <div key={items[0].card.id} className="wp-week-slot" style={{ top }}>
                      {items.length === 1 ? (
                        <Event item={items[0]} onOpen={onOpenCard} />
                      ) : (
                        <button className="wp-event" onClick={() => showDay(d)}>
                          <span className="wp-event-title">{items.length} deadlines</span>
                          <span className="wp-event-meta">View day</span>
                        </button>
                      )}
                    </div>
                  ))}
                  {dayDiff(d, today) === 0 &&
                    (() => {
                      const now = new Date();
                      const pos = (now.getHours() + now.getMinutes() / 60 - HOURS[0]) * HOUR_H;
                      return pos >= 0 && pos <= HOURS.length * HOUR_H ? (
                        <div className="wp-now" style={{ top: pos }} />
                      ) : null;
                    })()}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="wp-month">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="wp-month-dow">
                {d}
              </div>
            ))}
            {monthDays.map((d) => {
              const items = onDay(d);
              const outside = d.getMonth() !== anchor.getMonth();
              return (
                <div
                  key={d.toISOString()}
                  className={`wp-month-cell${outside ? ' outside' : ''}${dayDiff(d, today) === 0 ? ' today' : ''}`}
                >
                  <button className="wp-month-num" aria-label={d.toDateString()} onClick={() => showDay(d)}>
                    {d.getDate()}
                  </button>
                  {items.slice(0, isMobile ? 1 : 3).map((c) => (
                    <Event key={c.card.id} item={c} onOpen={onOpenCard} compact />
                  ))}
                  {items.length > (isMobile ? 1 : 3) && (
                    <button
                      className="wp-month-more"
                      aria-label={`View all deadlines for ${d.toDateString()}`}
                      onClick={() => showDay(d)}
                    >
                      +{items.length - (isMobile ? 1 : 3)} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Event({
  item,
  onOpen,
  compact,
}: {
  item: CardMeta;
  onOpen: (cardId: string, boardId?: string) => void;
  compact?: boolean;
}) {
  const { card, board } = item;
  return (
    <button
      type="button"
      className={`wp-event${compact ? ' compact' : ''}${card.completed || card.actualEndDate ? ' done' : ''}${card.isMilestone ? ' milestone' : ''}`}
      onClick={() => onOpen(card.id, board.id)}
      title={`${card.title} · ${board.name}`}
    >
      <span className="wp-event-title">
        {card.isMilestone ? '◆ ' : ''}
        {card.title}
      </span>
      {!compact && (
        <span className="wp-event-meta">
          {hasTime(card.dueDate!) ? formatTime(card.dueDate!) : 'All day'} · {board.name}
        </span>
      )}
    </button>
  );
}
