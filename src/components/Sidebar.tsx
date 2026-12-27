import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Plus, X, User, Sun, Moon, LogOut, KanbanSquare, Milestone } from './ui/icons';
import {
  VideoCamera, ChatCircle, Cloud, NotePencil, House, CheckSquareOffset, Folders, Path, CalendarBlank, Bell, GearSix, Users, SidebarSimple,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { motion, AnimatePresence } from 'framer-motion';
import { dropdownMotion } from '../lib/motion';
import { Badge, IconSwap, TextSwap, useTooltipGroup } from './ui/transitions';
import { useWorkStore } from '../store/useWorkStore';
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { avatarInitials } from '../utils';
import { useWorkspace, type AppPage } from '../lib/workspace';
import AvatarBorder from './ui/AvatarBorder';
import wordmarkLight from '../assets/wordmark-light.png';
import wordmarkDark from '../assets/wordmark-dark.png';
import markDark from '../assets/logo-mark-dark.png';
import markLight from '../assets/logo-mark-light.png';

type SettingsTab = 'profile' | 'appearance' | 'notifications' | 'email' | 'privacy' | 'labels';

interface Props {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: () => void;
  onCreateRoadmap: () => void;
  onManageMembers: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  inboxUnread: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

// Phosphor icons label every destination; the collapsed rail shows the icons alone.
const NAV: Array<{ page: AppPage; label: string; icon: PhosphorIcon }> = [
  { page: 'dashboard', label: 'Today', icon: House },
  { page: 'mywork', label: 'My Work', icon: CheckSquareOffset },
  { page: 'inbox', label: 'Notifications', icon: Bell },
  { page: 'notes', label: 'Notes', icon: NotePencil },
  { page: 'chat', label: 'Messages', icon: ChatCircle },
  { page: 'meetings', label: 'Meetings', icon: VideoCamera },
  { page: 'files', label: 'Drive', icon: Cloud },
  { page: 'projects', label: 'Projects', icon: Folders },
  { page: 'timeline', label: 'Timeline', icon: Path },
  { page: 'calendar', label: 'Calendar', icon: CalendarBlank },
];

export default function Sidebar({
  page,
  onNavigate,
  onSelectBoard,
  onCreateBoard,
  onCreateRoadmap,
  onManageMembers,
  onOpenSettings,
  inboxUnread,
  collapsed,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
}: Props) {
  const activeBoardId = useWorkStore(s => s.activeBoardId);
  const logout = useAuthStore(s => s.logout);
  const isDark = useThemeStore(s => s.isDark);
  const toggleTheme = useThemeStore(s => s.toggle);
  const { user, boards, myCards } = useWorkspace();
  const [projectQuery,setProjectQuery] = useState('');
  const matches = boards.filter(b=>b.name.toLowerCase().includes(projectQuery.trim().toLowerCase()));
  const openMine = myCards.filter(t=>!t.card.completed && !t.card.actualEndDate).length;

  const [createOpen, setCreateOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const inProject = page === 'board' || page === 'roadmap';
  const activeBoard = inProject ? boards.find(b => b.id === activeBoardId) : undefined;

  useEffect(() => {
    if (!createOpen && !userMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (createOpen && !createRef.current?.contains(e.target as Node)) setCreateOpen(false);
      if (userMenuOpen && !userRef.current?.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [createOpen, userMenuOpen]);

  const close = () => onCloseMobile?.();
  const go = (p: AppPage) => { onNavigate(p); close(); };
  const isNavActive = (p: AppPage) => page === p || (p === 'projects' && inProject);
  const isCollapsed = collapsed && !isMobileOpen;
  const { groupRef, groupProps, trigger, tip } = useTooltipGroup(isCollapsed);
  const createMotion = dropdownMotion('top-right');
  const userMotion = dropdownMotion('bottom-left');

  const avatar = (size: number) => (
    <AvatarBorder borderStyle={user?.borderStyle} size={size}>
      {user?.avatarUrl ? (
        <img src={user.avatarUrl} alt={user?.name || 'User'} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
      ) : (
        <div className="wp-avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.38 }}>
          {avatarInitials(user?.name || 'U')}
        </div>
      )}
    </AvatarBorder>
  );

  return (
    <aside className={`sidebar wp-sidebar${isCollapsed ? ' collapsed' : ''}${isMobileOpen ? ' mobile-open' : ''}`}>
      {/* Brand lockup */}
      <div className="wp-sidebar-brand">
        {isCollapsed ? (
          // The rail is too narrow for a logo and a separate toggle side by side, so the
          // mark itself is the expand control: it swaps to a sidebar icon on hover.
          <button type="button" className="wp-brand-btn wp-rail-toggle" onClick={onToggleCollapse} title="Expand sidebar" aria-label="Expand sidebar">
            <img src={isDark ? markDark : markLight} alt="" className="wp-brand-mark" />
            <SidebarSimple size={20} className="wp-rail-toggle-icon" />
          </button>
        ) : (
          <button type="button" className="wp-brand-btn" onClick={() => go('dashboard')} title="Waypoint — Today">
            <span className="wp-brand-lockup">
              <img src={isDark ? wordmarkDark : wordmarkLight} alt="Waypoint" className="wp-brand-wordmark" />
              <span className="wp-brand-sub">By Next Technology</span>
            </span>
          </button>
        )}
        {isCollapsed ? null : onCloseMobile && isMobileOpen ? (
          <button type="button" className="wp-icon-ghost" onClick={close} aria-label="Close navigation">
            <X size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="wp-icon-btn wp-collapse-btn hide-on-mobile"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <SidebarSimple size={18} />
          </button>
        )}
      </div>

      <div className="wp-sidebar-scroll">
        {/* Primary navigation */}
        <nav ref={groupRef} {...groupProps} className="wp-nav" aria-label="Primary">
          {NAV.map(({ page: p, label, icon: NavIcon }) => (
            <React.Fragment key={p}>
            {!isCollapsed && (p==='dashboard'||p==='chat'||p==='files'||p==='projects') && <span className="wp-eyebrow ux-nav-group">{p==='dashboard'?'Personal':p==='chat'?'Communication':p==='files'?'Workspace':'Planning'}</span>}
            <button
              aria-current={isNavActive(p) ? "page" : undefined}
              type="button"
              className={`wp-nav-item${isNavActive(p) ? ' active' : ''}`}
              onClick={() => go(p)}
              aria-label={isCollapsed ? label : undefined}
              {...trigger(label)}
            >
              <NavIcon size={isCollapsed ? 21 : 19} weight={isNavActive(p) ? 'fill' : 'regular'} aria-hidden />
              {!isCollapsed && <span className="wp-nav-label">{label}</span>}
              {!isCollapsed && p==='mywork' && openMine>0 && <span className="ux-count">{openMine}</span>}
              {p === 'inbox' && <Badge open={inboxUnread} className="wp-dot-badge" />}
            </button>
            </React.Fragment>
          ))}
          {isCollapsed && tip}
        </nav>

        {/* Projects quick list */}
        {!isCollapsed && (
          <div className="wp-side-section">
            <div className="wp-side-section-head">
              <span className="wp-eyebrow">Quick access</span>
              <div ref={createRef} style={{ position: 'relative' }}>
                <button type="button" className="wp-text-link" onClick={() => setCreateOpen(o => !o)} title="New project">
                  <Plus size={12} weight="bold" /> New
                </button>
                <AnimatePresence>
                  {createOpen && (
                    <motion.div
                      className="wp-menu"
                      {...createMotion}
                      style={{ right: 0, top: 30, width: 200, ...createMotion.style }}
                    >
                      <button type="button" className="wp-menu-item" onClick={() => { setCreateOpen(false); onCreateBoard(); close(); }}>
                        <KanbanSquare size={16} /> New task board
                      </button>
                      <button type="button" className="wp-menu-item" onClick={() => { setCreateOpen(false); onCreateRoadmap(); close(); }}>
                        <Milestone size={16} /> New roadmap
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
            <div className="wp-project-list">
              {boards.length === 0 && <div className="wp-side-empty">No projects yet</div>}
              {(boards.length>5 || projectQuery) && <input className="ux-project-search" type="search" aria-label="Find a project" placeholder="Find project" value={projectQuery} onChange={e=>setProjectQuery(e.target.value)}/>}
              {!!boards.length && !matches.length && <div className="wp-side-empty">No projects found</div>}
              {matches.map(b => (
                <button
                  key={b.id}
                  type="button"
                  className={`wp-project-link${inProject && b.id === activeBoardId ? ' active' : ''}`}
                  onClick={() => { onSelectBoard(b.id); close(); }}
                  title={b.name}
                >
                  {b.type === 'roadmap' ? <Milestone size={15} className="wp-project-icon" /> : <KanbanSquare size={15} className="wp-project-icon" />}
                  <span className="wp-project-name">{b.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="wp-sidebar-foot">
        {activeBoard && (
          <button type="button" className="wp-foot-link" onClick={() => { onManageMembers(); close(); }} title="Team">
            <Users size={isCollapsed ? 20 : 18} aria-hidden />
            {!isCollapsed && (
              <>
                <span style={{ flex: 1, textAlign: 'left' }}>Team</span>
                <span className="wp-foot-meta">{activeBoard.members?.length || 0}</span>
                <ChevronRight size={14} className="wp-foot-chevron" />
              </>
            )}
          </button>
        )}

        <div ref={userRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className={`wp-workspace-card${isCollapsed ? ' compact' : ''}`}
            onClick={() => setUserMenuOpen(o => !o)}
            title={user?.name || 'Account'}
          >
            {avatar(26)}
            {!isCollapsed && (
              <>
                <span className="wp-workspace-text">
                  <span className="wp-workspace-name">{user?.name || 'Your account'}</span>
                  <span className="wp-workspace-sub">{user?.email}</span>
                </span>
                <ChevronRight size={14} className="wp-foot-chevron" />
              </>
            )}
          </button>
          <AnimatePresence>
            {userMenuOpen && (
              <motion.div
                className="wp-menu"
                {...userMotion}
                style={{ left: 0, bottom: 'calc(100% + 8px)', width: 232, ...userMotion.style }}
              >
                <button type="button" className="wp-menu-item" onClick={() => { setUserMenuOpen(false); onOpenSettings('profile'); close(); }}>
                  <User size={16} /> Profile & avatar
                </button>
                <button type="button" className="wp-menu-item" onClick={() => toggleTheme()}>
                  {isDark ? <Sun size={16} /> : <Moon size={16} />} <TextSwap text={isDark ? 'Switch to light' : 'Switch to dark'} />
                </button>
                <div className="wp-menu-sep" />
                <button type="button" className="wp-menu-item danger" onClick={() => { setUserMenuOpen(false); logout(); }}>
                  <LogOut size={16} /> Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="wp-foot-row">
          <button type="button" className="wp-foot-link" onClick={() => { onOpenSettings(); close(); }} title="Settings">
            <GearSix size={isCollapsed ? 20 : 18} aria-hidden />
            {!isCollapsed && <span style={{ flex: 1, textAlign: 'left' }}>Settings</span>}
          </button>
          {!isCollapsed && (
            <button
              type="button"
              className="wp-text-link"
              onClick={() => toggleTheme()}
              title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
            >
              <IconSwap state={isDark ? 'b' : 'a'} a={<Sun size={14} />} b={<Moon size={14} />} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
