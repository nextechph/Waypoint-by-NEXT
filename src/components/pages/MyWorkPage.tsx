import {PersonalTasks,type TaskFeed} from '../PersonalTasks';
import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useWorkStore } from '../../store/useWorkStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { LABELS } from '../../types';
import { canEditBoard, useWorkspace, toDate, dayDiff, type CardMeta } from '../../lib/workspace';
import { Eyebrow, EmptyState, MemberAvatar } from '../wp/primitives';
import { relativeDay } from './TodayPage';
import { Plus, Search } from '../ui/icons';
import { revealItem } from '../../lib/motion';
import { CheckBox, NumberPop, RevealLines, useSlidingPill } from '../ui/transitions';

interface Props extends TaskFeed {
  focus?:string;
  onOpenCard: (cardId: string, boardId?: string) => void;
  onNewTask: () => void;
}

type Scope = 'mine' | 'all';
type Filter = 'open' | 'completed';

const BUCKETS = ['Overdue', 'Today', 'Next 7 days', 'Later', 'No due date'] as const;
type Bucket = (typeof BUCKETS)[number];

function bucketOf(item: CardMeta): Bucket {
  if (!item.card.dueDate) return 'No due date';
  const diff = dayDiff(toDate(item.card.dueDate), new Date());
  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Today';
  if (diff <= 7) return 'Next 7 days';
  return 'Later';
}

export default function MyWorkPage({ focus,items,refresh,onOpenCard, onNewTask }: Props) {
  const { cards, myCards, user } = useWorkspace();
  const toggleCardComplete = useWorkStore((s) => s.toggleCardComplete);
  const customLabels = useSettingsStore((s) => s.customLabels);
  const allLabels = useMemo(() => [...LABELS, ...customLabels], [customLabels]);

  const [chosenScope, setScope] = useState<Scope | null>(null);
  const scope = chosenScope ?? (myCards.length ? 'mine' : 'all');
  const [filter, setFilter] = useState<Filter>(items.find(i=>i.id===focus)?.done?'completed':'open');

  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<'date' | 'project'>('date');
  const personal=items.filter(i=>i.kind==='task' && !i.trashed);
  const visible=personal.filter(i=>!!i.done===(filter==='completed') && i.title.toLowerCase().includes(query.toLowerCase()));
  const source = scope === 'mine' ? myCards : cards;
  const list = useMemo(
    () =>
      source.filter(
        ({ card, board, columnName }) =>
          Boolean(card.completed || card.actualEndDate) === (filter === 'completed') &&
          [
            card.title,
            board.name,
            columnName,
            ...(board.members || []).filter((m) => card.assignees?.includes(m.id)).map((m) => m.name),
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase())
      ),
    [source, filter, query]
  );

  const groups = useMemo(() => {
    if (group === 'project') {
      const byProject = new Map<string, { id: string; bucket: string; items: CardMeta[] }>();
      for (const item of list) {
        const { id, name } = item.board;
        if (!byProject.has(id)) byProject.set(id, { id, bucket: name, items: [] });
        byProject.get(id)!.items.push(item);
      }
      return Array.from(byProject.values()).sort((a, b) => a.bucket.localeCompare(b.bucket));
    }
    if (!list.length) return [];
    if (filter === 'completed') {
      const sorted = list
        .slice()
        .sort((a, b) => (b.card.completedAt || '').localeCompare(a.card.completedAt || ''));
      return [{ id: 'done', bucket: 'Completed', items: sorted }];
    }
    return BUCKETS.map((bucket) => ({
      id: bucket,
      bucket,
      items: list
        .filter((i) => bucketOf(i) === bucket)
        .sort((a, b) => (a.card.dueDate || '').localeCompare(b.card.dueDate || '')),
    })).filter((g) => g.items.length);
  }, [list, filter, group]);

  const mineCount = visible.length + myCards.filter(
    (c) => Boolean(c.card.completed || c.card.actualEndDate) === (filter === 'completed')
  ).length;
  const allCount = visible.length + cards.filter(
    (c) => Boolean(c.card.completed || c.card.actualEndDate) === (filter === 'completed')
  ).length;
  const scopeTabs = useSlidingPill<HTMLDivElement>(scope);
  const groupPill=useSlidingPill<HTMLDivElement>(group,'[aria-pressed="true"]');
  const filterTabs = useSlidingPill<HTMLDivElement>(filter);

  return (
    <div className="wp-page">
      <div className="wp-page-inner">
        <header className="wp-hero compact">
          <RevealLines>
            <h1 className="wp-display md">My work</h1>
            <p className="wp-lede">
              {list.length+visible.length} {filter} {list.length+visible.length === 1 ? 'task' : 'tasks'} ·{' '}
              {scope === 'mine' ? 'Assigned to you' : 'Across your projects'}
            </p>
          </RevealLines>
          <button type="button" className="wp-btn wp-btn-primary" onClick={onNewTask}>
            <Plus size={16} weight="bold" /> New task
          </button>
        </header>

        {(!!cards.length || !!personal.length) && (
          <>
            <div className="wp-toolbar">
              <div ref={scopeTabs.barRef} className="wp-segmented has-pill">
                {scopeTabs.pill}
                <button
                  type="button"
                  className={`wp-tab${scope === 'mine' ? ' active' : ''}`}
                  onClick={() => setScope('mine')}
                >
                  Assigned to me{' '}
                  <span className="wp-count">
                    <NumberPop value={mineCount} />
                  </span>
                </button>
                <button
                  type="button"
                  className={`wp-tab${scope === 'all' ? ' active' : ''}`}
                  onClick={() => setScope('all')}
                >
                  All tasks{' '}
                  <span className="wp-count">
                    <NumberPop value={allCount} />
                  </span>
                </button>
              </div>
              <div ref={filterTabs.barRef} className="wp-segmented has-pill">
                {filterTabs.pill}
                <button
                  type="button"
                  className={filter === 'open' ? 'active' : ''}
                  onClick={() => setFilter('open')}
                >
                  Open
                </button>
                <button
                  type="button"
                  className={filter === 'completed' ? 'active' : ''}
                  onClick={() => setFilter('completed')}
                >
                  Completed
                </button>
              </div>
            </div>

            <div className="ux-head">
              <label className="wp-search-field">
                <Search size={15} />
                <input
                  aria-label="Search tasks"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Task, project or person"
                />
              </label>
              <div ref={groupPill.barRef} className="ux-pills wp-glide" role="group" aria-label="Group tasks">{groupPill.pill}
                <button aria-pressed={group === 'date'} onClick={() => setGroup('date')}>
                  By deadline
                </button>
                <button aria-pressed={group === 'project'} onClick={() => setGroup('project')}>
                  By project
                </button>
              </div>
            </div>
          </>
        )}
        <PersonalTasks items={visible} refresh={refresh} focus={focus}/>
        {visible.length && !list.length ? null : query && !list.length ? (
          <EmptyState illustration="work"
            title="No matching tasks"
            body="Try another name or project."
            action={
              <button className="wp-btn wp-btn-outline" onClick={() => setQuery('')}>
                Clear search
              </button>
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState illustration="work"
            title={filter === 'completed' ? 'Nothing completed yet' : 'You’re all caught up'}
            body={
              scope === 'mine'
                ? 'Tasks assigned to you will appear here.'
                : 'Tasks from every project will appear here.'
            }
          />
        ) : (
          groups.map((g, gi) => (
            <motion.section key={g.id} className="wp-task-group" {...revealItem(gi)}>
              <div className="wp-task-group-head">
                <Eyebrow style={g.bucket === 'Overdue' ? { color: 'hsl(var(--destructive))' } : undefined}>
                  {g.bucket}
                </Eyebrow>
                <span className="wp-muted-sm">
                  <NumberPop value={g.items.length} />
                </span>
              </div>
              <div className="wp-task-list">
                {g.items.map((item) => {
                  const { card, board, columnName } = item;
                  const assignees = (card.assignees || [])
                    .map((id) => board.members?.find((m) => m.id === id))
                    .filter(Boolean) as NonNullable<typeof board.members>;
                  const overdue =
                    filter === 'open' && card.dueDate && dayDiff(toDate(card.dueDate), new Date()) < 0;
                  return (
                    <div key={card.id} className={`wp-task-row${filter === 'completed' ? ' done' : ''}`}>
                      {canEditBoard(board, user?.email) && !card.actualEndDate && (
                        <CheckBox
                          className="wp-check"
                          checked={!!card.completed}
                          onToggle={() => toggleCardComplete(card.id)}
                          label={card.completed ? 'Mark as not done' : 'Mark as done'}
                        />
                      )}
                      <button type="button" className="wp-task-main" onClick={() => onOpenCard(card.id, board.id)}>
                        <span className="wp-task-title">{card.title}</span>
                        <span className="wp-task-meta">
                          <span className="wp-project-dot" style={{ backgroundColor: board.color }} />
                          {board.name}
                          <span className="wp-dot-sep" />
                          {columnName}
                          {(card.labels || []).slice(0, 3).map((l) => {
                            const info = allLabels.find((x) => x.id === l);
                            return (
                              <span key={l} className="wp-tag sm">
                                <span
                                  className="wp-tag-dot"
                                  style={{ backgroundColor: info?.color || 'hsl(var(--muted-foreground))' }}
                                />
                                {info?.name || l}
                              </span>
                            );
                          })}
                        </span>
                      </button>
                      <span className="wp-task-assignees hide-on-mobile">
                        {assignees.slice(0, 3).map((m) => (
                          <MemberAvatar key={m.id} member={m} size={22} />
                        ))}
                      </span>
                      <span className={`wp-task-due${overdue ? ' danger' : ''}`}>
                        {filter === 'completed'
                          ? 'Completed'
                          : card.dueDate
                            ? relativeDay(card.dueDate)
                            : 'No deadline'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </motion.section>
          ))
        )}
      </div>
    </div>
  );
}
