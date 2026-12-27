import {useSlidingPill} from '../ui/transitions';
import { CalendarBlank, ChatCircle, Cloud, NotePencil, VideoCamera } from '@phosphor-icons/react';
import {Choice} from '../ui/Select';
import {PersonalTasks,type TaskFeed} from '../PersonalTasks';
import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useWorkStore } from '../../store/useWorkStore';
import {
  canEditBoard,
  useWorkspace,
  useMyNotifications,
  projectStats,
  priorityScore,
  toDate,
  hasTime,
  dayDiff,
  formatShortDate,
  formatTime,
  timeAgo,
  projectMilestones,
  type CardMeta,
  type Milestone,
} from '../../lib/workspace';
import { Eyebrow, ProgressBar, ProjectGlyph, EmptyState } from '../wp/primitives';
import heroImg from '../../assets/login-hero.jpg';
import { Plus, Check, ArrowUpRight } from '../ui/icons';
import { revealItem } from '../../lib/motion';
import { NumberPop, LearnChevron } from '../ui/transitions';

interface Props extends TaskFeed {
  onAccount:(id:string)=>void;
  onMemo:(id:string)=>void;
  onOpenCard: (cardId: string, boardId?: string) => void;
  onSelectBoard: (boardId: string) => void;
  onNewTask: () => void;
  onCreateRoadmap: () => void;
  onCreateBoard: () => void;
  onNavigate: (page: 'projects' | 'inbox' | 'mywork' | 'notes' | 'chat' | 'files' | 'meetings' | 'calendar') => void;
}

export function plainText(desc: string): string {
  return (desc || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function relativeDay(value: string): string {
  const d = toDate(value);
  const diff = dayDiff(d, new Date());
  const time = hasTime(value) ? formatTime(value) : '';
  if (diff === 0) return time || 'Today';
  if (diff === 1) return time ? `Tomorrow · ${time}` : 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${Math.abs(diff)} days overdue`;
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' }) + (time ? ` · ${time}` : '');
  return formatShortDate(value);
}

export default function TodayPage({ items,refresh,onMemo,onAccount,
  onOpenCard,
  onSelectBoard,
  onNewTask,
  onCreateBoard,
  onCreateRoadmap,
  onNavigate,
}: Props) {
  const { user, boards, cards, myCards } = useWorkspace();
  const notifications = useMyNotifications();
  const toggleCardComplete = useWorkStore((s) => s.toggleCardComplete);

  const [personalScope, setMine] = useState<boolean | null>(null);
  const mine = personalScope ?? myCards.length > 0;
  const [focus, setFocus] = useState('All open');
  const deadlineGlide=useSlidingPill<HTMLDivElement>(focus + '-' + boards.length,'[aria-pressed="true"]');
  const [limit, setLimit] = useState(5);
  const isOpen = (t: CardMeta) => !t.card.completed && !t.card.actualEndDate;
  const allOpen = cards.filter(isOpen);
  const open = mine ? myCards.filter(isOpen) : allOpen;
  const days = (t: CardMeta) => (t.card.dueDate ? dayDiff(toDate(t.card.dueDate), new Date()) : Infinity);
  const buckets = [
    { name: 'All open', items: open },
    { name: 'Overdue', items: open.filter((t) => days(t) < 0) },
    { name: 'Today', items: open.filter((t) => days(t) === 0) },
    { name: 'Next 7 days', items: open.filter((t) => days(t) > 0 && days(t) <= 7) },
  ];
  const queue = buckets
    .find((b) => b.name === focus)!
    .items.slice()
    .sort(
      (a, b) =>
        days(a) - days(b) ||
        (a.card.dueDate && b.card.dueDate ? +toDate(a.card.dueDate) - +toDate(b.card.dueDate) : 0) ||
        priorityScore(b) - priorityScore(a)
    );
  const priority = queue[0];

  const inMotion = useMemo(() => {
    return boards
      .map((b) => ({ board: b, stats: projectStats(b) }))
      .sort((a, b) => {
        const aActive = a.stats.progress < 100 ? 1 : 0;
        const bActive = b.stats.progress < 100 ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        return b.stats.total - b.stats.done - (a.stats.total - a.stats.done);
      })
      .slice(0, 5);
  }, [boards]);

  const upcomingMilestones = useMemo(() => {
    const list: Array<{ m: Milestone; board: (typeof boards)[number] }> = [];
    boards.forEach((b) => {
      const { items, fromTasks } = projectMilestones(b);
      if (fromTasks) items.filter((m) => m.status !== 'completed').forEach((m) => list.push({ m, board: b }));
    });
    return list.sort((a, z) => (a.m.date || '9999').localeCompare(z.m.date || '9999'));
  }, [boards]);

  const firstName = user?.name?.split(' ')[0];
  const hour = new Date().getHours();
  const nextMeeting=items.filter(item=>item.kind==='meeting'&&!item.trashed&&item.starts_at&&Date.parse(item.starts_at)>=Date.now())
    .sort((a,b)=>Date.parse(a.starts_at!)-Date.parse(b.starts_at!))[0];
  const shortcuts=[
    {page:'notes',label:'Open Notes',Icon:NotePencil},
    {page:'chat',label:'Send a message',Icon:ChatCircle},
    {page:'files',label:'Open Drive',Icon:Cloud},
    {page:'meetings',label:'Open Meetings',Icon:VideoCamera},
  ] as const;
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="wp-page">
      <div className="wp-page-inner">
        <header className="wp-hero compact">
          <div>
            <h1 className="wp-display md">
              {greeting}
              {firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="wp-lede">
              {!boards.length
                ? 'Manage personal tasks, meetings, and projects from one place.'
                : allOpen.length
                  ? `${allOpen.length} open ${allOpen.length === 1 ? 'task' : 'tasks'} across ${boards.length} ${boards.length === 1 ? 'project' : 'projects'}`
                  : 'Your projects at a glance.'}
            </p>
          </div>
          {(<button className="wp-btn wp-btn-primary" onClick={onNewTask}>
              <Plus size={16} /> New task
            </button>
          )}
        </header>
        <PersonalTasks refresh={refresh} items={items.filter(i=>i.kind==='task'&&!i.done&&!i.trashed).slice(0,5)}/>
        {!boards.length ? (
          <section className="first-project" aria-label="Create your first project">
            <div className="wp-milestone-hero ux-feature">
              <img src={heroImg} alt="" />
              <div className="wp-milestone-hero-body">
                <Eyebrow>First project</Eyebrow>
                <h2>Board or roadmap?</h2>
                <p>Compare two ways to plan a website launch. Your new project starts with your own tasks.</p>
              </div>
            </div>
            <article className="ux-panel">
              <h3>Board</h3>
              <p>Move tasks through stages and see what’s ready for review.</p>
              <div className="project-preview board-preview" aria-label="Example board">
                {['To do', 'In progress', 'Done'].map((stage, i) => (
                  <div key={stage}>
                    <strong>{stage}</strong>
                    <span>{['Test links', 'Write copy', 'Plan pages'][i]}</span>
                    <span>{['Publish site', 'Edit photos', 'Pick fonts'][i]}</span>
                  </div>
                ))}
              </div>
              <button className="wp-btn wp-btn-primary" onClick={onCreateBoard}>
                <Plus size={16} /> Create board
              </button>
            </article>
            <article className="ux-panel">
              <h3>Roadmap</h3>
              <p>Schedule phases, track milestones and share progress reports.</p>
              <div className="project-preview roadmap-preview" aria-label="Example roadmap">
                <div><strong>Phase</strong><strong>Week 1</strong><strong>Week 2</strong><strong>Week 3</strong></div>
                <div>Design<i /></div>
                <div>Build<i /></div>
                <div>Launch<i /></div>
              </div>
              <button className="wp-btn wp-btn-primary" onClick={onCreateRoadmap}>
                <Plus size={16} /> Create roadmap
              </button>
            </article>
            <aside className="ux-panel today-launchpad" aria-label="Today and workspace shortcuts">
              <div className="ux-head"><h3>Coming up</h3>
                <button className="wp-link sm" onClick={()=>onNavigate('calendar')}>Calendar <ArrowUpRight size={13}/></button>
              </div>
              {nextMeeting?<button className="today-shortcut" onClick={()=>onAccount(nextMeeting.id)}>
                <CalendarBlank size={19}/><span><strong>{nextMeeting.title}</strong><small>{new Date(nextMeeting.starts_at!).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit',month:'short',day:'numeric'})}</small></span>
              </button>:<p className="today-agenda-empty">No upcoming meetings.</p>}
              <div className="today-shortcuts">
                <h3>Quick actions</h3>
                {shortcuts.map(({page,label,Icon})=><button type="button" key={page} className="today-shortcut" onClick={()=>onNavigate(page)}>
                  <Icon size={19}/><span>{label}</span><ArrowUpRight size={13}/>
                </button>)}
                {notifications.length>0&&<button type="button" className="today-shortcut" onClick={()=>onNavigate('inbox')}>
                  <span>{notifications.length} {notifications.length===1?'notification':'notifications'}</span><ArrowUpRight size={13}/>
                </button>}
              </div>
            </aside>
          </section>
        ) : (
          <>
            <div className={queue.length > 2 ? 'ux-dashboard ux-busy' : 'ux-dashboard'}>
              <section className="ux-panel ux-tasks">
                <div className="ux-head">
                  <h2>Tasks</h2>
                  <button className="wp-link sm" onClick={() => onNavigate('mywork')}>
                    My work <LearnChevron size={14} />
                  </button>
                </div>
                {!!allOpen.length && (
                  <div className="ux-task-tools">
                    <Choice
                      className="ux-scope"
                      aria-label="Task scope"
                      value={mine ? 'mine' : 'all'}
                      onChange={(choice) => {
                        setMine(choice === 'mine');
                        setLimit(5);
                        setFocus('All open');
                      }}
                    >
                      <option value="mine">Assigned to me</option>
                      <option value="all">Everyone</option>
                    </Choice>
                    <div ref={deadlineGlide.barRef} className="ux-filters wp-glide" role="group" aria-label="Filter by deadline">{deadlineGlide.pill}
                      {buckets.map((b) => (
                        <button
                          key={b.name}
                          aria-pressed={focus === b.name}
                          onClick={() => {
                            setFocus(b.name);
                            setLimit(5);
                          }}
                        >
                          {b.name} <b>{b.items.length}</b>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {priority ? (
                  <>
                    <div className="wp-milestone-hero ux-feature">
                      <img src={heroImg} alt="" />
                      <div className="wp-milestone-hero-body">
                        <Eyebrow>
                          {!priority.card.dueDate
                            ? 'No deadline'
                            : days(priority) < 0
                              ? 'Overdue · ' + formatShortDate(priority.card.dueDate)
                              : days(priority) === 0
                                ? hasTime(priority.card.dueDate)
                                  ? 'Due today · ' + formatTime(priority.card.dueDate)
                                  : 'Due today'
                                : 'Due ' + formatShortDate(priority.card.dueDate)}
                        </Eyebrow>
                        <h2>{priority.card.title}</h2>
                        <p>
                          {priority.board.name} · {priority.columnName}
                        </p>
                        <div className="wp-milestone-hero-actions">
                          <button
                            className="wp-btn wp-btn-light"
                            onClick={() => onOpenCard(priority.card.id, priority.board.id)}
                          >
                            Open task <ArrowUpRight size={15} />
                          </button>
                          {canEditBoard(priority.board, user?.email) && (
                            <button
                              className="wp-btn wp-btn-glass"
                              onClick={() => toggleCardComplete(priority.card.id)}
                            >
                              <Check size={15} /> Mark done
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {queue.slice(1, limit).map(({ card, board }) => (
                      <button className="ux-row" key={card.id} onClick={() => onOpenCard(card.id, board.id)}>
                        <span>
                          <strong>{card.title}</strong>
                          <small>{board.name}</small>
                        </span>
                        <small>{card.dueDate ? relativeDay(card.dueDate) : 'No due date'}</small>
                      </button>
                    ))}
                    {queue.length > limit && (
                      <button className="wp-link ux-more" onClick={() => setLimit(limit + 5)}>
                        Show more ({queue.length - limit})
                      </button>
                    )}
                  </>
                ) : (
                  <EmptyState illustration="today"
                    title={
                      !allOpen.length
                        ? 'No open tasks'
                        : !open.length
                          ? 'No tasks assigned to you'
                          : 'No tasks in this period'
                    }
                    body={
                      !allOpen.length
                        ? 'New tasks will appear here in deadline order.'
                        : !open.length
                          ? 'Switch to everyone to see the rest of the team’s work.'
                          : 'Choose another deadline to see more tasks.'
                    }
                    action={
                      !!allOpen.length && (
                        <button
                          className="wp-link sm"
                          onClick={() => {
                            if (!open.length) setMine(false);
                            setFocus('All open');
                          }}
                        >
                          {open.length ? 'Clear deadline filter' : 'Show everyone'}
                        </button>
                      )
                    }
                  />
                )}
              </section>
              <aside className="ux-panel">
                <div className="ux-head">
                  <h2>Projects</h2>
                  <button className="wp-link sm" onClick={() => onNavigate('projects')}>
                    View all <LearnChevron size={14} />
                  </button>
                </div>
                {inMotion.map(({ board, stats }) => (
                  <button className="ux-row" key={board.id} onClick={() => onSelectBoard(board.id)}>
                    <ProjectGlyph id={board.id} size={40} />
                    <span>
                      <strong>{board.name}</strong>
                      <small>
                        {stats.overdue
                          ? stats.overdue + ' overdue'
                          : stats.total
                            ? stats.total - stats.done + ' open'
                            : 'No tasks'}
                      </small>
                    </span>
                    <span className="ux-progress">
                      {stats.progress}%<ProgressBar value={stats.progress} />
                    </span>
                  </button>
                ))}
                <div className="ux-project-actions">
                  <button className="wp-btn wp-btn-outline" onClick={onCreateBoard}>
                    <Plus size={14} /> Board
                  </button>{' '}
                  <button className="wp-btn wp-btn-outline" onClick={onCreateRoadmap}>
                    <Plus size={14} /> Roadmap
                  </button>
                </div>
              </aside>
              <motion.section className="ux-panel ux-activity" {...revealItem(4)}>
                <div className="ux-head">
                  <h2>Recent activity</h2>
                  <button type="button" className="wp-link sm t-learn" onClick={() => onNavigate('inbox')}>
                    Notifications <LearnChevron size={13} />
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="wp-muted">No new updates.</p>
                ) : (
                  <ul className="wp-signal-list">
                    {notifications.slice(0, 3).map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => n.memoId ? onMemo(n.memoId) : n.accountItem ? onAccount(n.accountItem) : n.cardId && onOpenCard(n.cardId, n.boardId || undefined)}
                          disabled={!n.cardId && !n.accountItem && !n.memoId}
                        >
                          <span className="wp-signal-dot" />
                          <strong>{n.title}</strong>
                          <span className="wp-signal-sub">{n.sub}</span>
                          <span className="wp-dot-sep" />
                          <span className="wp-signal-time">{timeAgo(n.time)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </motion.section>
            </div>
          </>
        )}

        {/* Upcoming milestones */}
        {upcomingMilestones.length > 0 && (
          <motion.section className="ux-panel ux-followup" {...revealItem(2.5)}>
            <div className="ux-head">
              <div>
                <h2>Upcoming milestones</h2>
              </div>
            </div>
            <ul className="wp-milestone-rows">
              {upcomingMilestones.slice(0, 5).map(({ m, board }) => (
                <li key={m.id} className={m.status}>
                  <button type="button" onClick={() => m.cardId && onOpenCard(m.cardId, board.id)}>
                    <span className={`wp-ms-mark ${m.status}`} />
                    <span className="wp-ms-title">
                      {m.title} <em>· {board.name}</em>
                    </span>
                    <span className="wp-ms-date">{m.date ? formatShortDate(m.date) : '—'}</span>
                    <span className="wp-ms-status">
                      <NumberPop value={m.progress} />%
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.section>
        )}
      </div>
    </div>
  );
}
