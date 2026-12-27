import React, { useEffect, useRef, useState } from 'react';
import { Search, LogOut, User, Sun, Moon, Settings } from './ui/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { dropdownMotion } from '../lib/motion';
import { TextSwap } from './ui/transitions';
import { useWorkStore } from '../store/useWorkStore';
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { avatarInitials, useIsMobile } from '../utils';
import { type AppPage } from '../lib/workspace';
import AvatarBorder from './ui/AvatarBorder';
import markDark from '../assets/logo-mark-dark.png';
import markLight from '../assets/logo-mark-light.png';

type SettingsTab = 'profile' | 'appearance' | 'notifications' | 'email' | 'privacy' | 'labels';

interface Props {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenSearch: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
}

const PAGE_LABEL: Partial<Record<AppPage, string>> = {
  chat: 'Messages', meetings: 'Meetings', files: 'Drive', notes: 'Notes',
  mywork: 'My Work',
  projects: 'Projects',
  timeline: 'Timeline',
  calendar: 'Calendar',
  inbox: 'Notifications',
};

export default function Topbar({
  page,
  onNavigate,
  onOpenSearch,
  onOpenSettings,
}: Props) {
  const boards = useWorkStore(s => s.boards);
  const activeBoardId = useWorkStore(s => s.activeBoardId);
  const user = useAuthStore(s => s.user);
  const logout = useAuthStore(s => s.logout);
  const isDark = useThemeStore(s => s.isDark);
  const toggleTheme = useThemeStore(s => s.toggle);
  const isMobile = useIsMobile(860);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const inProject = page === 'board' || page === 'roadmap';
  const board = inProject ? boards.find(b => b.id === activeBoardId) : undefined;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  const menuMotion = dropdownMotion('top-right');

  const rootLabel = inProject ? 'Projects' : 'Workspace';
  const leafLabel = inProject ? board?.name ?? 'Project' : page === 'dashboard' ? today : PAGE_LABEL[page] ?? '';

  return (
    <header className="topbar wp-topbar">
      <div className="wp-topbar-left">
        {isMobile && (
          <button className="wp-brand-btn" onClick={()=>onNavigate(inProject?'projects':'dashboard')} aria-label={inProject?'Back to projects':'Today'}>
            <img src={isDark ? markDark : markLight} alt="" className="wp-topbar-mark"/>
          </button>
        )}
        <nav className="wp-crumbs" aria-label="Breadcrumb">
          {!isMobile && (
            <>
              <button type="button" className="wp-crumb" onClick={() => onNavigate(inProject ? 'projects' : 'dashboard')}>
                {rootLabel}
              </button>
              <span className="wp-crumb-sep">/</span>
            </>
          )}
          <span className="wp-crumb current">{leafLabel}</span>
        </nav>
      </div>

      <div className="wp-topbar-right">
        <button type="button" className="wp-search-trigger" onClick={onOpenSearch} title="Search (⌘K)">
          <Search size={16} className="wp-search-icon" />
          {isMobile ? null : (
            <>
              <span className="wp-search-placeholder">Search workspace</span>
              <kbd className="wp-kbd">⌘K</kbd>
            </>
          )}
        </button>

        <span className="wp-topbar-divider hide-on-mobile" />

        <div ref={menuRef} style={{ position: 'relative' }}>
          <button type="button" className="wp-user-trigger" onClick={() => setMenuOpen(o => !o)} title={user?.name || 'Account'}>
            <AvatarBorder borderStyle={user?.borderStyle} size={32}>
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user?.name || 'User'} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
              ) : (
                <div className="wp-avatar-fallback" style={{ width: 32, height: 32, fontSize: 12 }}>
                  {avatarInitials(user?.name || 'U')}
                </div>
              )}
            </AvatarBorder>
          </button>
          <AnimatePresence>
            {menuOpen && (
              <motion.div
                className="wp-menu"
                {...menuMotion}
                style={{ right: 0, top: 'calc(100% + 10px)', width: 248, ...menuMotion.style }}
              >
                <div className="wp-menu-head">
                  <div className="wp-menu-name">{user?.name || 'User'}</div>
                  {user?.email && <div className="wp-menu-email">{user.email}</div>}
                </div>
                <div className="wp-menu-sep" />
                <button type="button" className="wp-menu-item" onClick={() => { setMenuOpen(false); onOpenSettings('profile'); }}>
                  <User size={16} /> Profile & avatar
                </button>
                <button type="button" className="wp-menu-item" onClick={() => { setMenuOpen(false); onOpenSettings(); }}>
                  <Settings size={16} /> Settings
                </button>
                <button type="button" className="wp-menu-item" onClick={() => toggleTheme()}>
                  {isDark ? <Sun size={16} /> : <Moon size={16} />} <TextSwap text={isDark ? 'Switch to light' : 'Switch to dark'} />
                </button>
                <div className="wp-menu-sep" />
                <button type="button" className="wp-menu-item danger" onClick={() => { setMenuOpen(false); logout(); }}>
                  <LogOut size={16} /> Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
