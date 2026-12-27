import {cloudEmailEnabled} from './lib/cloudEmail';
import { useAccountFeed } from './lib/useAccountFeed';
import { MeetingHost } from './components/MeetingHost';
import MeetingsPage from './components/pages/MeetingsPage';
import TeamPage from './components/pages/TeamPage';
import { useReminders } from './components/PersonalNotes';
import type { Item } from './lib/projectItems';
import ProjectSpace from './components/ProjectSpace';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import BoardArea from './components/BoardArea';
import CardModal from './components/CardModal';
import TaskSheet from './components/TaskSheet';
import MembersModal from './components/MembersModal';
import EmailNotifModal from './components/EmailNotifModal';
import LoginPage from './components/LoginPage';
import Toast from './components/Toast';
import TodayPage from './components/pages/TodayPage';
import MyWorkPage from './components/pages/MyWorkPage';
import ProjectsPage from './components/pages/ProjectsPage';
import TimelinePage from './components/pages/TimelinePage';
import InboxPage from './components/pages/InboxPage';
import CalendarPage from './components/pages/CalendarPage';
import ProjectHeader from './components/ProjectHeader';
import { OverviewTab, MilestonesTab, ActivityTab, type ProjectTab } from './components/ProjectViews';
import QuickTaskModal from './components/modals/QuickTaskModal';
import CreateBoardModal from './components/modals/CreateBoardModal';
import CreateRoadmapModal from './components/modals/CreateRoadmapModal';
import AddColumnModal from './components/modals/AddColumnModal';
import CommandPalette from './components/CommandPalette';
import { pushRecent } from './lib/recent';
import { pageVariants } from './lib/motion';
import PrivacyModal from './components/modals/PrivacyModal';
import SettingsModal from './components/modals/SettingsModal';
import ConfirmModal from './components/modals/ConfirmModal';
import { InboxDrawer } from './components/InboxDrawer';
import InviteLandingPage from './components/InviteLandingPage';
import AppLoadingScreen from './components/AppLoadingScreen';
import { MobileBottomNav, MobileBoardSelector } from './components/mobile';
import { useWorkStore } from './store/useWorkStore';
import { useNotifStore } from './store/useNotifStore';
import { useEmailStore } from './store/useEmailStore';
import { useAuthStore } from './store/useAuthStore';
import { useThemeStore } from './store/useThemeStore';
import { useToastStore } from './store/useToastStore';
import { useSettingsStore } from './store/useSettingsStore';
import { supabaseService } from './services/supabaseService';
import { formatDueDate, uid, useIsMobile } from './utils';
import type { MemberRole } from './types';
import { SHELL_PAGES, canEditBoard, getInboxSeen, markInboxSeen, useMyNotifications, type AppPage } from './lib/workspace';

const CHECK_INTERVAL_MS = 10_000;

// Page side-by-side: moving to a later destination slides forward, an earlier one back.
const PAGE_ORDER: AppPage[] = ['dashboard', 'mywork', 'projects', 'board', 'roadmap', 'timeline', 'calendar', 'inbox', 'chat', 'meetings', 'notes', 'files'];

export default function App() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const initializeAuth = useAuthStore(s => s.initializeAuth);
  const boards = useWorkStore(s => s.boards);
  const getVisibleBoards = useWorkStore(s => s.getVisibleBoards);
  const activeBoardId = useWorkStore(s => s.activeBoardId);
  const currentUser = useAuthStore(s => s.user);
  const visibleBoards = useMemo(() => getVisibleBoards(currentUser?.email), [getVisibleBoards, currentUser?.email, boards]);
  const currentBoard = useMemo(() => visibleBoards.find(b => b.id === activeBoardId) || visibleBoards[0] || null, [visibleBoards, activeBoardId]);
  const switchBoard = useWorkStore(s => s.switchBoard);
  const updateCard = useWorkStore(s => s.updateCard);
  const syncCurrentUserProfile = useWorkStore(s => s.syncCurrentUserProfile);
  const loadBoardsFromCloud = useWorkStore(s => s.loadBoardsFromCloud);
  const isLoadingCloud = useWorkStore(s => s.isLoadingCloud);
  const hasLoadedOnce = useWorkStore(s => s.hasLoadedOnce);
  const loadNotificationsFromCloud = useNotifStore(s => s.loadNotificationsFromCloud);
  const addNotification = useNotifStore(s => s.addNotification);
  const showToast = useToastStore(s => s.showToast);
  const isDark = useThemeStore(s => s.isDark);

  // Track whether auth has been resolved (prevents login-page flash on reload)
  const [authInitialized, setAuthInitialized] = useState(false);

  // Initialize Supabase Auth session & listener on mount with safety timeout
  useEffect(() => {
    let mounted = true;
    const timer = setTimeout(() => {
      if (mounted) setAuthInitialized(true);
    }, 2000);

    initializeAuth().finally(() => {
      if (mounted) setAuthInitialized(true);
      clearTimeout(timer);
    });

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [initializeAuth]);


  // Safety fallback: Never keep the user on the global loading screen for more than 8 seconds
  // (handles edge case where cloud load hangs indefinitely)
  useEffect(() => {
    const timer = setTimeout(() => {
      setAuthInitialized(true);
      useWorkStore.setState({ hasLoadedOnce: true });
    }, 8000);
    return () => clearTimeout(timer);
  }, []);


  // Pending invite link state
  const [pendingInvite, setPendingInvite] = useState<{ boardId: string; role: MemberRole } | null>(null);

  // Check URL or session for board invite link (?joinBoard=... or ?invite=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinBoardId = params.get('joinBoard') || params.get('invite');
    const inviteRole = (params.get('role') as MemberRole) || 'member';

    if (joinBoardId) {
      const inviteObj = { boardId: joinBoardId, role: inviteRole };
      setPendingInvite(inviteObj);
      try {
        localStorage.setItem('waypoint_pending_invite', JSON.stringify(inviteObj));
        sessionStorage.setItem('waypoint_pending_invite', JSON.stringify(inviteObj));
      } catch {}
    } else {
      try {
        const saved = localStorage.getItem('waypoint_pending_invite') || sessionStorage.getItem('waypoint_pending_invite');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.boardId) {
            setPendingInvite(parsed);
          }
        }
      } catch {}
    }
  }, []);

  // Intercept and handle OAuth redirect errors (e.g. bad_oauth_state after session clear)
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const errorDesc = searchParams.get('error_description') || hashParams.get('error_description') || searchParams.get('error') || hashParams.get('error');
      const errorCode = searchParams.get('error_code') || hashParams.get('error_code');

      if (errorDesc) {
        console.error('[Supabase Auth] OAuth redirect error in URL:', {
          errorCode,
          errorDesc,
          search: window.location.search,
          hash: window.location.hash
        });
        // Clean URL to prevent infinite error loops on refresh
        window.history.replaceState({}, document.title, window.location.pathname);
        useToastStore.getState().showToast(
          errorDesc.includes('bad_oauth_state') || errorDesc.includes('expired')
            ? 'Google Sign In failed (bad_oauth_state). An ad-blocker may be blocking cookies, or check Supabase Redirect URLs.'
            : decodeURIComponent(errorDesc.replace(/\+/g, ' ')),
          'warning',
          7000
        );
      }
    } catch {}
  }, []);

  // Load cloud boards, notifications & custom labels when user is logged in
  useEffect(() => {
    if (currentUser?.email) {
      const email = currentUser.email.toLowerCase().trim();
      loadBoardsFromCloud(email);
      loadNotificationsFromCloud(email);
      useSettingsStore.getState().loadCustomLabelsFromCloud(email);
    }
  }, [currentUser?.email, loadBoardsFromCloud, loadNotificationsFromCloud]);

  // Realtime subscription: auto-refresh boards & notifications when changes happen on Supabase
  useEffect(() => {
    if (!currentUser?.email) return;
    const email = currentUser.email;

    let boardsDebounceTimer: number | undefined;

    const unsub = supabaseService.subscribeToAll(
      email,
      () => {
        if (boardsDebounceTimer) clearTimeout(boardsDebounceTimer);
        boardsDebounceTimer = window.setTimeout(() => {
          loadBoardsFromCloud(email);
        }, 350);
      },
      () => {
        loadNotificationsFromCloud(email);
      },
      () => {
        useSettingsStore.getState().loadCustomLabelsFromCloud(email);
      }
    );

    // Fast sync on tab focus or visibility change
    const handleFocusSync = () => {
      loadBoardsFromCloud(email);
      loadNotificationsFromCloud(email);
    };

    window.addEventListener('focus', handleFocusSync);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') handleFocusSync();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Periodic safety sync (every 30 seconds) to guarantee sync across devices
    // (Realtime subscriptions handle instant sync; this is just a safety fallback)
    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadBoardsFromCloud(email);
        loadNotificationsFromCloud(email);
      }
    }, 30000);

    return () => {
      if (boardsDebounceTimer) clearTimeout(boardsDebounceTimer);
      clearInterval(pollInterval);
      unsub();
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.email, loadBoardsFromCloud, loadNotificationsFromCloud]);

  // Sync user profile name with board memberships
  useEffect(() => {
    if (currentUser?.email && currentUser?.name) {
      syncCurrentUserProfile(currentUser);
    }
  }, [currentUser, syncCurrentUserProfile]);

  // Apply / remove dark class on <html>
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  // Helper to read initial navigation state on load/refresh
  const getInitialRouting = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlPage = params.get('page');
      const urlBoard = params.get('board') || params.get('b');
      const savedBoard = localStorage.getItem('waypoint_current_board_id_v1');
      const initialBoardId = urlBoard || savedBoard || null;

      const urlView = params.get('view') as 'board' | 'roadmap' | 'calendar' | null;
      const urlCard = params.get('card') || params.get('c');

      const savedPage = localStorage.getItem('waypoint_current_page_v1') as AppPage | null;
      const savedView = localStorage.getItem('waypoint_current_view_mode_v1') as 'board' | 'roadmap' | 'calendar' | null;
      const savedCard = localStorage.getItem('waypoint_current_card_v1');

      let initialPage: AppPage = 'dashboard';
      if (SHELL_PAGES.includes(urlPage as AppPage)) {
        initialPage = urlPage as AppPage;
      } else if (!urlPage && !urlBoard && SHELL_PAGES.includes(savedPage as AppPage)) {
        initialPage = savedPage as AppPage;
      } else if (urlPage === 'roadmap') {
        initialPage = 'roadmap';
      } else if (urlPage === 'board') {
        initialPage = 'board';
      } else if (urlBoard || (urlPage !== 'dashboard' && (savedPage === 'board' || savedPage === 'roadmap' || (!savedPage && initialBoardId)))) {
        initialPage = savedPage === 'roadmap' ? 'roadmap' : 'board';
      }

      const validViews: Array<'board' | 'roadmap' | 'calendar'> = ['board', 'roadmap', 'calendar'];
      let initialView = validViews.includes(urlView as any)
        ? (urlView as 'board' | 'roadmap' | 'calendar')
        : validViews.includes(savedView as any)
        ? (savedView as 'board' | 'roadmap' | 'calendar')
        : (initialPage === 'roadmap' ? 'roadmap' : 'board');

      if (initialPage === 'board' && initialView === 'roadmap') {
        initialView = 'board';
      } else if (initialPage === 'roadmap' && initialView === 'board') {
        initialView = 'roadmap';
      }

      return {
        page: initialPage,
        boardId: initialBoardId,
        viewMode: initialView,
        cardId: urlCard || savedCard || null,
      };
    } catch {
      return {
        page: 'dashboard' as AppPage,
        boardId: null,
        viewMode: 'board' as const,
        cardId: null,
      };
    }
  };

  const initialRouting = useMemo(() => getInitialRouting(), []);

  // Page routing: dashboard (home), board (active board view), or roadmap (dedicated roadmap view)
  const isMobile = useIsMobile(860);
  const [page, setPage] = useState<AppPage>(initialRouting.page);
  const pageIndex = PAGE_ORDER.indexOf(page);
  const prevPageIndex = useRef(pageIndex);
  const pageDir = useRef(1);
  if (pageIndex !== prevPageIndex.current) {
    pageDir.current = pageIndex >= prevPageIndex.current ? 1 : -1;
    prevPageIndex.current = pageIndex;
  }
  const [quickTask, setQuickTask] = useState<{ boardId?: string | null } | null>(null);
  const [scheduleEditorOpen, setScheduleEditorOpen] = useState(false);
  const [projectTab, setProjectTab] = useState<ProjectTab>(() => {
    const v = new URLSearchParams(window.location.search).get('view');
    return v === 'calendar' ? 'calendar' : v ? 'tasks' : 'overview';
  });
  const myNotifications = useMyNotifications();
  const [inboxSeen, setInboxSeen] = useState(() => getInboxSeen());
  useEffect(()=>setInboxSeen(getInboxSeen()),[currentUser?.id]);
  const inboxUnread = page !== 'inbox' && myNotifications.some(n => new Date(n.time).getTime() > inboxSeen);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [openCardId, setOpenCardId] = useState<string | null>(initialRouting.cardId);
  const [openCardBoardId, setOpenCardBoardId] = useState<string | null>(null);
  const [showCreateBoard, setShowCreateBoard] = useState(false);
  const [showCreateRoadmap, setShowCreateRoadmap] = useState(false);
  const [showAddColumn, setShowAddColumn] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  useReminders(currentUser?.id,currentUser?.email);
  const accountFeed=useAccountFeed();
  const [focus,setFocus]=useState<string>();
  const [personal,setPersonal] = useState('');
  const [teamProject,setTeamProject] = useState('');
  const [target,setTarget] = useState<Item>();
  const [showSearch, setShowSearch] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [showBoardSelector, setShowBoardSelector] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'profile' | 'appearance' | 'notifications' | 'email' | 'privacy' | 'labels'>('profile');

  const handleOpenSettings = useCallback((tab: 'profile' | 'appearance' | 'notifications' | 'email' | 'privacy' | 'labels' = 'profile') => {
    setSettingsTab(tab);
    setShowSettings(true);
  }, []);

  // Active view layout & team member filter
  const [viewMode, setViewMode] = useState<'board' | 'roadmap' | 'calendar'>(initialRouting.viewMode);
  const [filterMemberId, setFilterMemberId] = useState<string | null>(null);

  // Synchronize board from URL on initial mount
  useEffect(() => {
    if (initialRouting.boardId) {
      switchBoard(initialRouting.boardId);
    }
  }, [initialRouting.boardId, switchBoard]);

  // Keep URL search params and localStorage in sync as user navigates
  useEffect(() => {
    try {
      if (!isAuthenticated) {
        // If not logged in and not on invite/reset flow, keep the URL clean
        const params = new URLSearchParams(window.location.search);
        if (!params.has('meeting') && !params.has('m') && !params.has('joinBoard') && !params.has('invite') && !params.has('reset') && !params.has('error')) {
          if (window.location.search) {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }
        return;
      }

      localStorage.setItem('waypoint_current_page_v1', page);
      localStorage.setItem('waypoint_current_view_mode_v1', viewMode);
      if (activeBoardId) {
        localStorage.setItem('waypoint_current_board_id_v1', activeBoardId);
      }
      if (openCardId) {
        localStorage.setItem('waypoint_current_card_v1', openCardId);
      } else {
        localStorage.removeItem('waypoint_current_card_v1');
      }

      const params = new URLSearchParams(window.location.search);
      // Preserve invite and password reset flows if active
      if (!params.has('meeting') && !params.has('m') && !params.has('joinBoard') && !params.has('invite') && !params.has('reset')) {
        if (SHELL_PAGES.includes(page)) {
          // Dashboard is the default root view - keep URL clean without ugly ?page=dashboard
          if (page === 'dashboard') params.delete('page');
          else params.set('page', page);
          params.delete('board');
          params.delete('b');
          params.delete('card');
          params.delete('c');
          params.delete('view');
        } else if (page === 'board' || page === 'roadmap') {
          if (page === 'roadmap') {
            params.set('page', 'roadmap');
          } else {
            params.delete('page');
          }
          const boardToSet = activeBoardId || initialRouting.boardId;
          if (boardToSet) params.set('board', boardToSet);
          if (page === 'roadmap' && viewMode === 'roadmap') {
            params.delete('view');
          } else if (page === 'board' && viewMode === 'board') {
            params.delete('view');
          } else {
            params.set('view', viewMode);
          }
          if (openCardId) params.set('card', openCardId);
          else params.delete('card');
        }

        const queryString = params.toString();
        const newUrl = queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname;
        window.history.replaceState({}, document.title, newUrl);
      }
    } catch {}
  }, [page, activeBoardId, viewMode, openCardId, isAuthenticated, initialRouting.boardId]);

  // Synchronize page type if active board changes or loads
  useEffect(() => {
    if (activeBoardId && (page === 'board' || page === 'roadmap')) {
      const active = visibleBoards.find(b => b.id === activeBoardId);
      if (active) {
        const expectedPage = active.type === 'roadmap' ? 'roadmap' : 'board';
        if (page !== expectedPage) {
          setPage(expectedPage);
        }
      }
    }
  }, [activeBoardId, visibleBoards, page]);

  // When user logs out, reset to dashboard and clean storage/URL
  useEffect(() => {
    if (!isAuthenticated) {
      setPage('dashboard');
      try {
        localStorage.setItem('waypoint_current_page_v1', 'dashboard');
        localStorage.removeItem('waypoint_current_board_id_v1');
        localStorage.removeItem('waypoint_current_card_v1');
        const params = new URLSearchParams(window.location.search);
        if (!params.has('meeting') && !params.has('m') && !params.has('joinBoard') && !params.has('invite') && !params.has('reset') && !params.has('error')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch {}
    }
  }, [isAuthenticated]);

  // If currently on a board or roadmap that gets deleted or left, safely return to dashboard
  useEffect(() => {
    // Wait until boards have loaded once before deciding whether to fallback to dashboard
    if (!hasLoadedOnce && visibleBoards.length === 0) return;

    if (page === 'board' || page === 'roadmap') {
      if (visibleBoards.length === 0) {
        if (hasLoadedOnce) {
          setPage('dashboard');
          try {
            localStorage.setItem('waypoint_current_page_v1', 'dashboard');
            localStorage.removeItem('waypoint_current_board_id_v1');
          } catch {}
        }
        return;
      }
      const boardExists = visibleBoards.some(b => b.id === activeBoardId);
      if (!boardExists) {
        setPage('dashboard');
        try {
          localStorage.setItem('waypoint_current_page_v1', 'dashboard');
          localStorage.removeItem('waypoint_current_board_id_v1');
        } catch {}
      }
    }
  }, [page, activeBoardId, visibleBoards, hasLoadedOnce]);

  const handleSelectBoard = useCallback((boardId: string, view?: 'board' | 'roadmap' | 'calendar') => {
    setTarget(undefined);
    switchBoard(boardId);
    pushRecent({ type: 'project', id: boardId, boardId });
    setProjectTab(view === 'calendar' ? 'calendar' : view ? 'tasks' : 'overview');
    setShowBoardSelector(false);
    const storeBoards = useWorkStore.getState().boards;
    const targetBoard = visibleBoards.find(b => b.id === boardId) || storeBoards.find(b => b.id === boardId);
    const isRoadmap = targetBoard ? targetBoard.type === 'roadmap' : view === 'roadmap';
    const targetPage = isRoadmap ? 'roadmap' : 'board';
    setPage(targetPage);
    let resolvedView = view;
    if (!resolvedView) {
      if (isRoadmap) {
        resolvedView = viewMode === 'calendar' ? 'calendar' : 'roadmap';
      } else {
        resolvedView = viewMode === 'calendar' ? 'calendar' : 'board';
      }
    } else {
      if (!isRoadmap && resolvedView === 'roadmap') {
        resolvedView = 'board';
      } else if (isRoadmap && resolvedView === 'board') {
        resolvedView = 'roadmap';
      }
    }
    setViewMode(resolvedView);
    try {
      localStorage.setItem('waypoint_current_page_v1', targetPage);
      localStorage.setItem('waypoint_current_board_id_v1', boardId);
      localStorage.setItem('waypoint_current_view_mode_v1', resolvedView);
    } catch {}
  }, [switchBoard, boards, viewMode]);

  const handleNavigate = useCallback((next: AppPage) => {
    setFocus(undefined);
    if (next==='notes'||next==='files'||next==='chat') {setPersonal('');setTeamProject('');}
    else if (page==='board' || page==='roadmap') setTeamProject(activeBoardId || '');
    setPage(next);
    setFilterMemberId(null);
    if (next === 'inbox' || page === 'inbox') {
      markInboxSeen();
      setInboxSeen(Date.now());
    }
    try {
      localStorage.setItem('waypoint_current_page_v1', next);
      if (SHELL_PAGES.includes(next)) localStorage.removeItem('waypoint_current_card_v1');
    } catch {}
  }, [page,activeBoardId]);

  const handleGoToDashboard = useCallback(() => handleNavigate('dashboard'), [handleNavigate]);

  // Global Keyboard Shortcut: Cmd+K / Ctrl+K for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Request browser notification permission on mount
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

const ALERTED_SOON_KEY = 'waypoint_alerted_soon_v1';
const ALERTED_OVERDUE_KEY = 'waypoint_alerted_overdue_v1';

function getAlertedSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveAlertedSet(key: string, setObj: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setObj).slice(-300)));
  } catch {
    // ignore
  }
}

  // Due-date checker
  const checkDueDates = useCallback(() => {
    const now = new Date();
    const storeBoards = useWorkStore.getState().boards;
    const alertedSoon = getAlertedSet(ALERTED_SOON_KEY);
    const alertedOverdue = getAlertedSet(ALERTED_OVERDUE_KEY);
    let soonChanged = false;
    let overdueChanged = false;

    storeBoards.forEach(board => {
      board.columns?.forEach(col => {
        col.cards?.forEach(card => {
          if (!card.dueDate || card.completed) return;
          const due = new Date(card.dueDate);
          const diff = due.getTime() - now.getTime();
          const alertId = `${card.id}_${card.dueDate}`;

          // If due within 24h and not yet overdue
          if (diff > 0 && diff < 86400000 && !alertedSoon.has(alertId)) {
            alertedSoon.add(alertId);
            soonChanged = true;

            const targetRecipients = (card.assignees && card.assignees.length > 0)
              ? (card.assignees || []).map(mId => board.members?.find(m => m.id === mId)).filter(Boolean)
              : (board.members || []);

            targetRecipients.forEach(member => {
              if (member && member.email) {
                addNotification(
                  `Due soon: ${card.title}`,
                  `Due ${formatDueDate(card.dueDate)} on board "${board.name}"`,
                  'clock', card.id, board.id, member.email
                );
                useEmailStore.getState().sendEmailNotification({
                  recipient: member,
                  subject: `Reminder: Task Due Soon - ${card.title}`,
                  body: `Hi ${member.name},\n\nThe task "${card.title}" is due soon (${formatDueDate(card.dueDate)}) on board "${board.name}".\n\nWaypoint Team`,
                  eventType: 'due_reminder',
                  metadata: {
                    cardTitle: card.title,
                    boardName: board.name,
                    cardId: card.id,
                    boardId: board.id,
                    dueDate: card.dueDate || undefined,
                  },
                });
              }
            });
          }

          // If overdue (diff <= 0)
          if (diff <= 0 && !alertedOverdue.has(alertId)) {
            alertedOverdue.add(alertId);
            overdueChanged = true;

            const targetRecipients = (card.assignees && card.assignees.length > 0)
              ? (card.assignees || []).map(mId => board.members?.find(m => m.id === mId || (m.email && m.email.toLowerCase().trim() === mId.toLowerCase().trim()))).filter(Boolean)
              : (board.members || []);

            targetRecipients.forEach(member => {
              if (member && member.email) {
                addNotification(
                  `Overdue: ${card.title}`,
                  `Was due ${formatDueDate(card.dueDate)} on board "${board.name}"`,
                  'alert', card.id, board.id, member.email
                );
                useEmailStore.getState().sendEmailNotification({
                  recipient: member,
                  subject: `Alert: Task is Overdue - ${card.title}`,
                  body: `Hi ${member.name},\n\nThe task "${card.title}" was due on ${formatDueDate(card.dueDate)} and is now overdue on board "${board.name}".\n\nWaypoint Team`,
                  eventType: 'due_reminder',
                  metadata: {
                    cardTitle: card.title,
                    boardName: board.name,
                    cardId: card.id,
                    boardId: board.id,
                    dueDate: card.dueDate || undefined,
                  },
                });
              }
            });
          }
        });
      });
    });

    if (soonChanged) saveAlertedSet(ALERTED_SOON_KEY, alertedSoon);
    if (overdueChanged) saveAlertedSet(ALERTED_OVERDUE_KEY, alertedOverdue);
  }, [addNotification]);

  useEffect(() => {
    checkDueDates();
    const interval = setInterval(checkDueDates, CHECK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [checkDueDates]);

  // Card modal opener
  const handleOpenCard = (cardId: string, boardId?: string) => {
    setOpenCardId(cardId);
    setOpenCardBoardId(boardId || activeBoardId);
    setScheduleEditorOpen(false);
    const owningBoard = boardId || useWorkStore.getState().findCard(cardId)?.board.id;
    if (owningBoard) pushRecent({ type: 'task', id: cardId, boardId: owningBoard });
  };

  // ── Dedicated Board Invite Landing Page ──
  if (pendingInvite) {
    return (
      <div className="app-layout">
        <InviteLandingPage
          boardId={pendingInvite.boardId}
          role={pendingInvite.role}
          onAcceptJoin={(boardId) => {
            try {
              localStorage.removeItem('waypoint_pending_invite');
              sessionStorage.removeItem('waypoint_pending_invite');
            } catch {}
            window.history.replaceState({}, document.title, window.location.pathname);
            setPendingInvite(null);
            handleSelectBoard(boardId);
          }}
          onDecline={() => {
            try {
              localStorage.removeItem('waypoint_pending_invite');
              sessionStorage.removeItem('waypoint_pending_invite');
            } catch {}
            window.history.replaceState({}, document.title, window.location.pathname);
            setPendingInvite(null);
            setPage('dashboard');
          }}
        />
        <Toast />
      </div>
    );
  }

  // ── Global Loading Screen ──
  // (1) Auth session not yet resolved, OR (2) first cloud fetch not done yet
  if (!authInitialized || (isAuthenticated && !hasLoadedOnce)) {
    return (
      <div className="app-layout">
        <AppLoadingScreen isDark={isDark} />
        <Toast />
      </div>
    );
  }

  // ── Authentication Check ──
  if (!isAuthenticated) {
    return (
      <div className="app-layout">
        <LoginPage />
        <Toast />
      </div>
    );
  }

  const inProject = page === 'board' || page === 'roadmap';

  const openMemo=(id:string)=>{handleNavigate('notes');setPersonal(id);};
  const openAccount=(id:string)=>{
    const item=accountFeed.items.find(i=>i.id===id);
    if(!item){useToastStore.getState().showToast('This item is no longer available.','info');return;}
    handleNavigate(item.kind==='task'?'mywork':item.kind==='meeting'?'meetings':item.kind==='chat'?'chat':item.kind==='file'?'files':'notes');
    setTeamProject(item.kind==='note'?'account':'');
    setFocus(id);
  };
  const renderPage = () => {
    switch (page) {
      case 'meetings':
        return <MeetingsPage items={accountFeed.items} refresh={accountFeed.refresh} focus={focus} initialBoard={teamProject} openChat={id=>{handleNavigate('chat');setTeamProject(id);}}/>;
      case 'notes':
      case 'files':
      case 'chat':
        return <TeamPage page={page} project={teamProject} memo={personal}
          focus={focus} {...accountFeed} choose={id=>{setFocus(undefined);setTeamProject(id);setPersonal('');}} onOpenCard={handleOpenCard}
        />;
      case 'dashboard':
        return (
          <TodayPage {...accountFeed} onMemo={openMemo} onAccount={openAccount}
            onCreateRoadmap={() => setShowCreateRoadmap(true)}
            onOpenCard={handleOpenCard}
            onSelectBoard={id => handleSelectBoard(id)}
            onNewTask={() => setQuickTask({})}
            onCreateBoard={() => setShowCreateBoard(true)}
            onNavigate={handleNavigate}
          />
        );
      case 'mywork':
        return <MyWorkPage key={focus} focus={focus} {...accountFeed} onOpenCard={handleOpenCard} onNewTask={() => setQuickTask({})} />;
      case 'projects':
        return (
          <ProjectsPage
            onSelectBoard={id => handleSelectBoard(id)}
            onCreateBoard={() => setShowCreateBoard(true)}
            onCreateRoadmap={() => setShowCreateRoadmap(true)}
          />
        );
      case 'timeline':
        return <TimelinePage onOpenCard={handleOpenCard} onSelectBoard={id => handleSelectBoard(id)} />;
      case 'calendar':
        return <CalendarPage items={accountFeed.items} refresh={accountFeed.refresh} onOpenCard={handleOpenCard} />;
      case 'inbox':
        return <InboxPage onMemo={openMemo} onAccount={openAccount} onOpenCard={handleOpenCard} />;
      default: {
        const activeProject = visibleBoards.find(b => b.id === activeBoardId) || null;
        const showWork = projectTab === 'tasks' || projectTab === 'calendar';
        const selectProjectTab = (t: ProjectTab) => {
          setTarget(undefined);
          setProjectTab(t);
          if (t === 'tasks') setViewMode(activeProject?.type === 'roadmap' ? 'roadmap' : 'board');
          if (t === 'calendar') setViewMode('calendar');
        };
        return (
          <>
            <ProjectHeader
              tab={projectTab}
              onSelectTab={selectProjectTab}
              onOpenCard={cardId => handleOpenCard(cardId)}
              showInbox={showInbox}
              onToggleInbox={() => setShowInbox(s => !s)}
              filterMemberId={filterMemberId}
              onFilterMember={setFilterMemberId}
              onManageMembers={() => setShowMembers(true)}
              onManageEmail={() => handleOpenSettings('email')}
              onNewTask={() => setQuickTask({ boardId: activeBoardId })}
              onLeftProject={() => handleNavigate('projects')}
              onOpenProjectSwitcher={() => setShowBoardSelector(true)}
            />
            {showWork ? (
              <BoardArea
                page={page as 'board' | 'roadmap'}
                viewMode={viewMode}
                onSelectView={setViewMode}
                filterMemberId={filterMemberId}
                onClearFilter={() => setFilterMemberId(null)}
                onOpenCard={cardId => handleOpenCard(cardId)}
                onAddColumn={() => setShowAddColumn(true)}
                onCreateBoard={() => setShowCreateBoard(true)}
                onCreateRoadmap={() => setShowCreateRoadmap(true)}
                showInbox={showInbox}
                onToggleInbox={() => setShowInbox(s => !s)}
              />
            ) : activeProject && (
              <div className="wp-page">
                <div className="wp-project-tabpage">
                  {projectTab === 'overview' && (
                    <OverviewTab
                      board={activeProject}
                      editable={canEditBoard(activeProject, currentUser?.email)}
                      onOpenCard={cardId => handleOpenCard(cardId)}
                      onAddTask={() => setQuickTask({ boardId: activeBoardId })}
                      onShowTab={selectProjectTab}
                      onInvite={() => setShowMembers(true)}
                      onOpenTimeline={() => handleNavigate('timeline')}
                    />
                  )}
                  {projectTab === 'milestones' && <MilestonesTab board={activeProject} onOpenCard={cardId => handleOpenCard(cardId)} />}
                  {(projectTab === 'files' || projectTab === 'notes' || projectTab === 'chat') && (
                    <ProjectSpace target={target} key={activeProject.id + projectTab + (target?.id || "")} board={activeProject}
                      kind={projectTab === 'files' ? 'file' : projectTab === 'notes' ? 'note' : 'chat'}
                      onOpenCard={cardId => handleOpenCard(cardId)} />
                  )}
                  {projectTab === 'activity' && <ActivityTab board={activeProject} onOpenCard={cardId => handleOpenCard(cardId)} />}
                </div>
              </div>
            )}
          </>
        );
      }
    }
  };

  return (
    <MeetingHost key={currentUser?.id} items={accountFeed.items} refresh={accountFeed.refresh}>
    <div className="app-layout">
      {/* Mobile Sidebar Backdrop Overlay */}
      <div
        className={`sidebar-backdrop${mobileMenuOpen ? ' open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <div className={`app-window${(!isMobile && sidebarCollapsed) ? ' sidebar-collapsed-layout' : ''}`}>
        <Sidebar
          page={page}
          onNavigate={handleNavigate}
          onSelectBoard={id => handleSelectBoard(id)}
          onCreateBoard={() => setShowCreateBoard(true)}
          onCreateRoadmap={() => setShowCreateRoadmap(true)}
          onManageMembers={() => setShowMembers(true)}
          onOpenSettings={handleOpenSettings}
          inboxUnread={inboxUnread}
          collapsed={!isMobile && sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(c => !c)}
          isMobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="app-main-content">
          <Topbar
            page={page}
            onNavigate={handleNavigate}
            onOpenSearch={() => setShowSearch(true)}
            onOpenSettings={handleOpenSettings}
          />
          <AnimatePresence mode="wait" custom={pageDir.current}>
            <motion.div
              key={inProject ? `project-${activeBoardId}` : `page-${page}`}
              custom={pageDir.current}
              variants={pageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`wp-page-frame${inProject ? ' project' : ''}`}
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Modals — AnimatePresence lets each one play its close transition before unmounting. */}
      <AnimatePresence>
      {showSearch && (
        <CommandPalette
          key="search" accountItems={accountFeed.items} onAccount={openAccount}
          onPersonal={openMemo}
          onItem={item=>{
            handleSelectBoard(item.board_id);
            setProjectTab(item.kind==='chat'?'chat':item.kind==='note'?'notes':'files');
            setTarget(item);
          }}
          onClose={() => setShowSearch(false)}
          onOpenCard={(cardId, boardId) => handleOpenCard(cardId, boardId)}
          onSelectBoard={boardId => handleSelectBoard(boardId)}
          onSelectPerson={(boardId, memberId) => {
            handleSelectBoard(boardId, 'board');
            setFilterMemberId(memberId);
          }}
          onNavigate={handleNavigate}
          onNewTask={() => setQuickTask(inProject ? { boardId: activeBoardId } : {})}
          onCreateBoard={() => setShowCreateBoard(true)}
          onCreateRoadmap={() => setShowCreateRoadmap(true)}
          onInvite={inProject ? () => setShowMembers(true) : undefined}
          onOpenSettings={() => handleOpenSettings()}
        />
      )}
      {showSettings && (
        <SettingsModal
          key="settings"
          initialTab={settingsTab}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showPrivacy && <PrivacyModal key="privacy" onClose={() => setShowPrivacy(false)} />}
      {showCreateBoard && (
        <CreateBoardModal
          key="create-board"
          onClose={(createdBoardId?: string) => {
            setShowCreateBoard(false);
            if (createdBoardId) {
              switchBoard(createdBoardId);
              setPage('board');
            }
          }}
        />
      )}
      {showCreateRoadmap && (
        <CreateRoadmapModal
          key="create-roadmap"
          onClose={(createdRoadmapId?: string) => {
            setShowCreateRoadmap(false);
            if (createdRoadmapId) {
              setPage('roadmap');
              setViewMode('roadmap');
              handleSelectBoard(createdRoadmapId, 'roadmap');
            }
          }}
        />
      )}
      {showAddColumn && (
        <AddColumnModal
          key="add-column"
          onClose={() => setShowAddColumn(false)}
          mode="column"
        />
      )}
      {quickTask && (
        <QuickTaskModal
          key="quick-task" refresh={accountFeed.refresh}
          boardId={quickTask.boardId}
          onClose={() => setQuickTask(null)}
          onCreated={(cardId, boardId) => handleOpenCard(cardId, boardId)}
          onCreateProject={() => setShowCreateBoard(true)}
          onCreateRoadmap={() => setShowCreateRoadmap(true)}
        />
      )}
      {showMembers && <MembersModal key="members" onClose={() => setShowMembers(false)} />}
      {showEmail && (cloudEmailEnabled()
        ? <SettingsModal key="email" initialTab="email" onClose={() => setShowEmail(false)} />
        : <EmailNotifModal key="email" onClose={() => setShowEmail(false)} />)}

      {/* Card Detail */}
      {openCardId && !scheduleEditorOpen && (
        <TaskSheet
          key={openCardId}
          cardId={openCardId}
          boardId={openCardBoardId}
          onClose={() => { setOpenCardId(null); setOpenCardBoardId(null); }}
          onOpenScheduleEditor={() => setScheduleEditorOpen(true)}
        />
      )}
      {openCardId && scheduleEditorOpen && (
        <CardModal
          key="schedule-editor"
          cardId={openCardId}
          boardId={openCardBoardId}
          onClose={() => setScheduleEditorOpen(false)}
        />
      )}
      </AnimatePresence>



      {/* Global Off-canvas Overlay Inbox Drawer (Mobile) */}
      {isMobile && (
        <InboxDrawer
          isOpen={showInbox}
          onClose={() => setShowInbox(false)}
          board={currentBoard}
          onOpenCard={cardId => handleOpenCard(cardId)}
          docked={false}
        />
      )}

      {/* Mobile Quick Bottom Navigation Bar */}
      <MobileBottomNav
        onNewTask={() => setQuickTask(inProject ? { boardId: activeBoardId } : {})}
        page={page}
        inboxUnread={inboxUnread}
        onNavigate={p => {
          handleNavigate(p);
          setMobileMenuOpen(false);
          setShowBoardSelector(false);
        }}
        onCreateBoard={() => {
          setShowCreateBoard(true);
          setShowBoardSelector(false);
          setMobileMenuOpen(false);
        }}
        onCreateRoadmap={() => {
          setShowCreateRoadmap(true);
          setShowBoardSelector(false);
          setMobileMenuOpen(false);
        }}
      />

      {/* Mobile Board Selector Bottom Sheet */}
      <MobileBoardSelector
        isOpen={showBoardSelector}
        onClose={() => setShowBoardSelector(false)}
        boards={visibleBoards}
        activeBoardId={activeBoardId}
        onSelectBoard={(boardId) => {
          handleSelectBoard(boardId);
          setViewMode('board');
          setShowBoardSelector(false);
        }}
        onCreateBoard={() => {
          setShowBoardSelector(false);
          setShowCreateBoard(true);
        }}
      />

      {/* Toasts */}
      <Toast />

      {/* Global Centered Confirmation Dialog */}
      <ConfirmModal />
    </div>
    </MeetingHost>
  );
}
