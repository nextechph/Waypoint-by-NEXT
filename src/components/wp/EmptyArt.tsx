import { Bell, ChatCircleDots, ClipboardText, Flag, FolderSimple, ListChecks, NotePencil, Path, SquaresFour, Sun, VideoCamera } from '@phosphor-icons/react';
import './emptyArt.css';

const illustrations = {
  today: [Sun, '220 177 110'],
  work: [ListChecks, '138 180 163'],
  notifications: [Bell, '224 166 111'],
  projects: [SquaresFour, '150 159 218'],
  timeline: [Path, '117 171 200'],
  milestones: [Flag, '214 143 134'],
  files: [FolderSimple, '125 172 224'],
  activity: [ClipboardText, '149 174 197'],
  messages: [ChatCircleDots, '128 173 220'],
  notes: [NotePencil, '211 174 124'],
  meetings: [VideoCamera, '145 160 218'],
} as const;

export type Illustration = keyof typeof illustrations;

export function EmptyArt({ kind, compact = false }: { kind: Illustration; compact?: boolean }) {
  if (kind === 'files') return <span className="library-art" aria-hidden><i/><i/><i/></span>;

  const [Icon, accent] = illustrations[kind];
  return <span className={'empty-art'+(compact?' compact':'')} style={{ '--art-accent': accent } as React.CSSProperties} aria-hidden>
    <span className="empty-art-face"><Icon weight="duotone"/></span>
  </span>;
}
