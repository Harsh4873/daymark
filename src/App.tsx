import {
  CircleAlert,
  CalendarDays,
  CalendarRange,
  CheckSquare2,
  Cloud,
  CloudOff,
  Grid3X3,
  ListChecks,
  ListTodo,
  HardDrive,
  Keyboard,
  LoaderCircle,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, addMonths, addYears, advanceRollingYear, clampToToday, startOfWeek, isSameDate } from './dates';
import { takePlannerGoals } from './lists/planner';
import { useListsStore } from './lists/store';
import { getTodayTasks } from './lists/today';
import { useLists } from './lists/useLists';
import { useListsSync } from './lists/useListsSync';
import { isHabitActiveOn, isHabitHandledOn, isHabitScheduledOn } from './metrics';
import type { Habit, ThemePreference } from './model';
import { SLATE_MOMENTUM_KEY, computeMomentum, mergeSlateCarryOver, pointsSettings, readSlateMomentum } from './points';
import { findRoutineItems, planRoutineMove } from './routine';
import { useTrackerStore } from './store';
import { useDailyDate } from './useDailyDate';
import { useDaymarkSync, type SyncStatus } from './useDaymarkSync';
import { Dialog } from './ui';
import { HabitDetail } from './views/HabitDetail';
import { ListsDialogs, ListsTray } from './views/ListsOverlays';
import { ListsView, focusAddField } from './views/ListsView';
import { MonthView } from './views/MonthView';
import { HabitEditor, ProfileView } from './views/ProfileView';
import { TodayView } from './views/TodayView';
import { WeekView } from './views/WeekView';
import { YearView } from './views/YearView';

type ViewId = 'daily' | 'lists' | 'weekly' | 'monthly' | 'year' | 'profile';

const NAVIGATION: Array<{ id: ViewId; label: string; shortLabel: string; icon: LucideIcon }> = [
  { id: 'daily', label: 'Today', shortLabel: 'Today', icon: CheckSquare2 },
  { id: 'weekly', label: 'Week', shortLabel: 'Week', icon: CalendarDays },
  { id: 'monthly', label: 'Month', shortLabel: 'Month', icon: CalendarRange },
  { id: 'year', label: 'Year', shortLabel: 'Year', icon: Grid3X3 },
];

const SETTINGS_VIEWS: Array<{ id: ViewId; label: string; description: string; icon: LucideIcon }> = [
  { id: 'profile', label: 'Habits', description: 'Manage habits, sync, backups', icon: ListChecks },
  { id: 'lists', label: 'Lists', description: 'Tasks and to-do lists', icon: ListTodo },
];

const ALL_VIEW_IDS: ViewId[] = ['daily', 'weekly', 'monthly', 'year', 'lists', 'profile'];

/** Read by the pre-paint resolver in index.html. Daymark-scoped on purpose. */
const THEME_PREFERENCE_KEY = 'daymark-theme';

const SYNC_PRESENTATION: Record<SyncStatus, { label: string; icon: LucideIcon }> = {
  synced: { label: 'Synced', icon: Cloud },
  syncing: { label: 'Syncing', icon: LoaderCircle },
  offline: { label: 'Offline', icon: CloudOff },
  local: { label: 'Saved here', icon: HardDrive },
  'action-needed': { label: 'Sync issue', icon: CircleAlert },
};

/** Habits and lists sync on their own. The app shows whichever is further from done. */
const SYNC_CONCERN: SyncStatus[] = ['local', 'synced', 'syncing', 'offline', 'action-needed'];

function currentView(): ViewId {
  const hash = window.location.hash.replace('#', '') as ViewId;
  return ALL_VIEW_IDS.includes(hash) ? hash : 'daily';
}

function readSystemTheme(): 'dark' | 'light' {
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/**
 * Mirrors the stored preference for the pre-paint resolver in index.html, which
 * runs before the tracker state is read out of IndexedDB. `system` is written
 * as "no explicit choice" so the first paint follows the device too.
 */
function rememberThemePreference(preference: ThemePreference | undefined) {
  try {
    if (preference === 'light' || preference === 'dark') localStorage.setItem(THEME_PREFERENCE_KEY, preference);
    else if (preference) localStorage.removeItem(THEME_PREFERENCE_KEY);
  } catch {
    // A blocked localStorage only costs the pre-paint hint.
  }
}

function DaymarkLogo() {
  return <img className="daymark-logo" src={`${import.meta.env.BASE_URL}favicon.png`} alt="" width="42" height="42" />;
}

export default function App() {
  const store = useTrackerStore();
  const listsStore = useListsStore();
  const stopListsSync = useRef<() => void>(() => undefined);
  const habitSync = useDaymarkSync(store, {
    stopSync: () => stopListsSync.current(),
    clearLocalData: listsStore.clearLocalData,
  });
  const listsSync = useListsSync(listsStore, habitSync.vaultId);
  stopListsSync.current = listsSync.stop;
  const listsAreBehind = SYNC_CONCERN.indexOf(listsSync.status) > SYNC_CONCERN.indexOf(habitSync.status);
  const sync = listsAreBehind
    ? { ...habitSync, status: listsSync.status, message: listsSync.message }
    : habitSync;
  const [view, setView] = useState<ViewId>(currentView);
  const { dailyDate, setDailyDate, todayKey } = useDailyDate();
  const lists = useLists(listsStore, todayKey);
  const [weekDate, setWeekDate] = useState(new Date());
  const [monthDate, setMonthDate] = useState(new Date());
  const [yearDate, setYearDate] = useState(new Date());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSettingsOpen(false);
        settingsButtonRef.current?.focus();
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && settingsRef.current && !settingsRef.current.contains(next)) {
        setSettingsOpen(false);
      }
    };
    const menuNode = settingsRef.current;
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    menuNode?.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      menuNode?.removeEventListener('focusout', onFocusOut);
    };
  }, [settingsOpen]);
  const [detailHabitId, setDetailHabitId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{ habit: Habit; locked: boolean } | null>(null);
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() => readSystemTheme());
  const firstViewRender = useRef(true);
  const themePreference = store.state?.profile.theme;
  // Same rule as the harsh.bet landing page: an explicit Dark/Light choice
  // wins, anything else (including no choice yet) follows the device.
  const resolvedTheme = themePreference === 'light' || themePreference === 'dark'
    ? themePreference
    : systemTheme;
  const listsReady = listsStore.state !== null;
  const ready = store.state !== null && listsReady;

  useEffect(() => {
    const onHashChange = () => setView(currentView());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"]')) return;

      const key = event.key.toLowerCase();
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      if (key === 't' || key === '1') { event.preventDefault(); navigate('daily'); return; }
      if (key === 'w' || key === '2') { event.preventDefault(); navigate('weekly'); return; }
      if (key === 'm' || key === '3') { event.preventDefault(); navigate('monthly'); return; }
      if (key === 'y' || key === '4') { event.preventDefault(); navigate('year'); return; }
      if (key === 'l') { event.preventDefault(); navigate('lists'); return; }
      if (key === 'h') { event.preventDefault(); navigate('profile'); return; }
      if (event.key === '/') {
        event.preventDefault();
        if (view !== 'lists') {
          navigate('lists');
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.lists-search input')?.focus());
          });
        } else {
          document.querySelector<HTMLInputElement>('.lists-search input')?.focus();
        }
        return;
      }
      if (key === 'n') {
        event.preventDefault();
        if (view === 'daily') {
          const input = document.querySelector<HTMLInputElement>('.today-add input');
          input?.scrollIntoView({ block: 'center' });
          input?.focus();
        } else if (view === 'lists') {
          lists.openDialog({ type: 'list' });
        } else if (view === 'profile') {
          document.querySelector<HTMLButtonElement>('[data-new-habit]')?.click();
        }
        return;
      }
      if (event.key === '[' || event.key === ']') {
        const direction = event.key === '[' ? -1 : 1;
        const today = new Date();
        if (view === 'daily') {
          event.preventDefault();
          setDailyDate(clampToToday(addDays(dailyDate, direction)));
        } else if (view === 'weekly') {
          const weekStart = startOfWeek(today, store.state?.profile.weekStartsOn ?? 1);
          const candidate = addDays(weekDate, direction * 7);
          if (direction < 0 || !isSameDate(startOfWeek(weekDate, store.state?.profile.weekStartsOn ?? 1), weekStart)) {
            event.preventDefault();
            setWeekDate(candidate);
          }
        } else if (view === 'monthly') {
          const currentMonth = monthDate.getFullYear() === today.getFullYear() && monthDate.getMonth() === today.getMonth();
          if (direction < 0 || !currentMonth) {
            event.preventDefault();
            setMonthDate(addMonths(monthDate, direction));
          }
        } else if (view === 'year') {
          event.preventDefault();
          if (direction < 0) setYearDate(addYears(yearDate, -1));
          else {
            const next = advanceRollingYear(yearDate, today, store.state?.profile.weekStartsOn ?? 1);
            if (next) setYearDate(next);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const updateSystemTheme = () => setSystemTheme(media.matches ? 'light' : 'dark');
    media.addEventListener('change', updateSystemTheme);
    return () => media.removeEventListener('change', updateSystemTheme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'light' ? '#f2f3ed' : '#101311');
  }, [resolvedTheme]);

  useEffect(() => {
    rememberThemePreference(themePreference);
  }, [themePreference]);

  useEffect(() => {
    if (!ready) return;
    if (firstViewRender.current) {
      firstViewRender.current = false;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('#main-content h1')?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, ready]);

  useEffect(() => {
    if (!listsReady) return;
    const goals = takePlannerGoals();
    if (!goals.length) return;
    lists.addPasted(
      [{ title: 'From Planner', tasks: goals.map((title) => ({ title })) }],
      { skipDuplicates: true, from: 'Planner' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listsReady]);

  const tasksLeft = useMemo(() => getTodayTasks(lists.state, todayKey).left, [lists.state, todayKey]);

  const trackerState = store.state;
  const momentum = useMemo(
    () => (trackerState ? computeMomentum(trackerState, lists.state, new Date()) : null),
    // todayKey moves the day on at midnight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trackerState, lists.state, todayKey],
  );
  const routineGroups = useMemo(
    () => (trackerState && listsReady ? findRoutineItems(lists.state, trackerState.habits, todayKey) : []),
    [trackerState, lists.state, listsReady, todayKey],
  );

  // Slate kept its streak and points in this browser. Copy its days over once, adding and never replacing.
  const slateChecked = useRef(false);
  useEffect(() => {
    if (!trackerState || slateChecked.current) return;
    slateChecked.current = true;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SLATE_MOMENTUM_KEY);
    } catch {
      return;
    }
    const merged = mergeSlateCarryOver(trackerState.profile.points, readSlateMomentum(raw), todayKey);
    if (merged) store.updateProfile({ points: merged });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackerState]);

  // The number on the installed app's icon is what Today says is left.
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    const current = store.state;
    if (!current) return;
    const today = new Date();
    const habitsLeft = current.habits.filter(
      (habit) => isHabitScheduledOn(habit, today) && !isHabitHandledOn(habit, today, current),
    ).length;
    const remaining = habitsLeft + tasksLeft;
    void (remaining > 0 ? nav.setAppBadge(remaining) : nav.clearAppBadge?.())?.catch(() => {});
  }, [store.state, tasksLeft, todayKey]);

  function navigate(nextView: ViewId) {
    if (window.location.hash === `#${nextView}`) setView(nextView);
    else window.location.hash = nextView;
  }

  function openDay(date: Date) {
    setDailyDate(clampToToday(date));
    navigate('daily');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  if (!store.state || !listsReady) {
    return (
      <div className="loading-screen" role="status">
        <DaymarkLogo />
        <span>Loading…</span>
      </div>
    );
  }

  const state = store.state;
  const syncPresentation = SYNC_PRESENTATION[sync.status];
  const SyncIcon = syncPresentation.icon;
  const dailyHabits = state.habits.filter((habit) => isHabitActiveOn(habit, dailyDate));
  const detailHabit = detailHabitId ? state.habits.find((habit) => habit.id === detailHabitId) ?? null : null;
  const storageWarning = store.storageWarning ?? listsStore.warning;

  function toggleTheme() {
    store.updateProfile({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
  }

  function openHabitDetail(habit: Habit) {
    setDetailHabitId(habit.id);
  }

  return (
    <div className={lists.timer.timer ? 'app-shell has-timer' : 'app-shell'}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to Daymark
      </a>

      <header className="app-header">
        <a className="brand-link" href="#daily" aria-label="Daymark, today">
          <DaymarkLogo />
          <span><strong>Daymark</strong></span>
        </a>

        <nav className="desktop-nav" aria-label="Daymark views">
          {NAVIGATION.map(({ id, label, icon: Icon }) => (
            <a href={`#${id}`} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} key={id}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>

        <div className="header-tools">
          <button
            type="button"
            className={`sync-status sync-status-${sync.status}`}
            title={sync.message ?? syncPresentation.label}
            aria-label={sync.message ? `${syncPresentation.label}. ${sync.message}` : `${syncPresentation.label}. Open sync settings.`}
            onClick={() => navigate('profile')}
          >
            <SyncIcon aria-hidden="true" />
            <span>{syncPresentation.label}</span>
          </button>
          <div className="settings-menu" ref={settingsRef}>
            <button
              ref={settingsButtonRef}
              type="button"
              className={`settings-trigger ${settingsOpen || view === 'profile' || view === 'lists' ? 'active' : ''}`}
              aria-expanded={settingsOpen}
              aria-haspopup="menu"
              aria-label="Settings"
              onClick={() => setSettingsOpen((open) => !open)}
            >
              <Settings aria-hidden="true" />
              <span>Settings</span>
            </button>
            {settingsOpen && (
              <div className="settings-popover" role="menu" aria-label="Settings">
                {SETTINGS_VIEWS.map(({ id, label, description, icon: Icon }) => (
                  <a
                    key={id}
                    href={`#${id}`}
                    role="menuitem"
                    className={`settings-item ${view === id ? 'active' : ''}`}
                    aria-current={view === id ? 'page' : undefined}
                    onClick={() => setSettingsOpen(false)}
                  >
                    <Icon aria-hidden="true" />
                    <span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                    </span>
                  </a>
                ))}
                <div className="settings-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="settings-item"
                  onClick={() => {
                    toggleTheme();
                    setSettingsOpen(false);
                  }}
                >
                  {resolvedTheme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
                  <span>
                    <strong>{resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}</strong>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="settings-item"
                  onClick={() => {
                    setSettingsOpen(false);
                    setShortcutsOpen(true);
                  }}
                >
                  <Keyboard aria-hidden="true" />
                  <span>
                    <strong>Keyboard shortcuts</strong>
                    <small>Press ? anytime</small>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {sync.conflict && (
        <div className="storage-warning" role="alert">
          <CircleAlert aria-hidden="true" />
          <span>{sync.message ?? 'This device has entries that aren’t in the synced copy. Nothing was deleted. Choose what to keep.'}</span>
          <button type="button" onClick={() => navigate('profile')}>Choose what to keep</button>
        </div>
      )}

      {storageWarning && (
        <div className="storage-warning" role="alert">
          <ShieldCheck aria-hidden="true" />
          <span>{storageWarning}</span>
          <button type="button" onClick={() => navigate('profile')}>Open backup</button>
        </div>
      )}

      <main id="main-content" tabIndex={-1}>
        {view === 'daily' && (
          <TodayView
            state={state}
            habits={dailyHabits}
            date={dailyDate}
            setDate={(date) => setDailyDate(clampToToday(date))}
            todayKey={todayKey}
            lists={lists}
            hasHabits={state.habits.some((habit) => !habit.archivedAt)}
            onManageHabits={() => navigate('profile')}
            onAddHabit={(habit) => setEditorState({ habit, locked: false })}
            openHabitDetail={openHabitDetail}
            setEntryValue={store.setEntryValue}
            incrementEntry={store.incrementEntry}
            toggleCheck={store.toggleCheck}
            toggleSkip={store.toggleSkip}
            setEntryNote={store.setEntryNote}
            momentum={momentum ?? computeMomentum(state, lists.state)}
            points={pointsSettings(state.profile)}
            onSavePoints={(points) => store.updateProfile({ points })}
            routineGroups={routineGroups}
            onMoveRoutine={(chosen) => {
              const move = planRoutineMove(lists.state, routineGroups, chosen, todayKey);
              store.addHabits(move.habits, { dateKey: todayKey, habitIds: move.checkedHabitIds });
              lists.archiveItems({ taskIds: move.taskIds, listIds: move.listIds });
              const made = move.habits.length;
              lists.showToast(made
                ? `Made ${made} ${made === 1 ? 'habit' : 'habits'}. The old tasks are under Archived on Lists.`
                : 'Moved them. The old tasks are under Archived on Lists.');
            }}
            onQuickHabit={(habit) => store.saveHabit(habit)}
          />
        )}
        {view === 'lists' && <ListsView lists={lists} />}
        {view === 'weekly' && <WeekView state={state} habits={state.habits} date={weekDate} setDate={setWeekDate} openDay={openDay} openHabitDetail={openHabitDetail} />}
        {view === 'monthly' && <MonthView state={state} habits={state.habits} date={monthDate} setDate={setMonthDate} openDay={openDay} />}
        {view === 'year' && <YearView state={state} habits={state.habits} date={yearDate} setDate={setYearDate} openDay={openDay} openHabitDetail={openHabitDetail} />}
        {view === 'profile' && (
          <ProfileView
            state={state}
            saveHabit={store.saveHabit}
            archiveHabit={store.archiveHabit}
            moveHabit={store.moveHabit}
            updateProfile={store.updateProfile}
            replaceState={store.replaceState}
            resetState={store.resetState}
            markBackedUp={store.markBackedUp}
            lists={lists}
            sync={sync}
            listsSynced={listsSync.status === 'synced'}
            openHabitDetail={openHabitDetail}
          />
        )}
      </main>

      <ListsTray lists={lists} />
      {/* The timeout lets the dialog close and hand focus back first. */}
      <ListsDialogs lists={lists} onCreated={(listId) => window.setTimeout(() => focusAddField(listId))} />

      {detailHabit && (
        <HabitDetail
          habit={detailHabit}
          state={state}
          onClose={() => setDetailHabitId(null)}
          onEdit={() => {
            const locked = Object.values(state.entries).some((entries) => Boolean(entries[detailHabit.id]));
            setEditorState({ habit: detailHabit, locked });
            setDetailHabitId(null);
          }}
          openDay={(day) => {
            setDetailHabitId(null);
            openDay(day);
          }}
        />
      )}
      {editorState && (
        <HabitEditor
          initial={editorState.habit}
          measurementLocked={editorState.locked}
          onClose={() => setEditorState(null)}
          onSave={(habit) => {
            store.saveHabit(habit);
            setEditorState(null);
          }}
        />
      )}
      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}

      <footer className="app-footer">
        <span>{sync.user ? 'Saved on this device and synced' : 'Saved in this browser'}</span>
        <div className="footer-links">
          <a href={`${import.meta.env.BASE_URL}documentation/`}>Help</a>
        </div>
      </footer>

      <nav className="mobile-nav" aria-label="Daymark views">
        {NAVIGATION.map(({ id, shortLabel, icon: Icon }) => (
          <a href={`#${id}`} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} key={id}>
            <Icon aria-hidden="true" />
            <span>{shortLabel}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['T', '1'], label: 'Go to Today' },
  { keys: ['W', '2'], label: 'Go to Week' },
  { keys: ['M', '3'], label: 'Go to Month' },
  { keys: ['Y', '4'], label: 'Go to Year' },
  { keys: ['L'], label: 'Open Lists' },
  { keys: ['H'], label: 'Open Habits' },
  { keys: ['[', ']'], label: 'Previous or next period' },
  { keys: ['N'], label: 'Add a task, list or habit' },
  { keys: ['/'], label: 'Search tasks' },
  { keys: ['?'], label: 'Show this list' },
];

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" narrow onClose={onClose}>
      <dl className="shortcuts-list">
        {SHORTCUTS.map(({ keys, label }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
