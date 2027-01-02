import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  CircleAlert,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  Edit3,
  HardDrive,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { buildBackup, readBackup } from '../backup';
import { toDateKey } from '../dates';
import { SLOT_LABELS, TIME_SLOTS } from '../day-slots';
import { ALL_GLYPHS, glyphComponent, glyphFields, glyphLabel, glyphOf, HabitGlyph } from '../icons';
import { lookFields, suggestLook } from '../habitLook';
import { HABIT_POINT_PRESETS, habitPointValue } from '../points';
import { INBOX_ID, liveLists, liveTasks } from '../lists/model';
import type { Lists } from '../lists/useLists';
import { getHabitStats, goalLabel, scheduleLabel } from '../metrics';
import {
  CATEGORY_SUGGESTIONS,
  HABIT_COLORS,
  type Habit,
  type HabitSchedule,
  type MetricType,
  type TrackerState,
} from '../model';
import { createHabit, duplicateHabit, QUICK_STARTS } from '../habitTemplates';
import type { TrackerStore } from '../store';
import { HabitBadge, ProgressBar, ViewHeader, habitStyle, themeHabitColor, useBackdropDismiss, useModalDialog } from '../ui';
import type { DaymarkSync, GenerationConflictChoice, SyncStatus } from '../useDaymarkSync';

interface ProfileViewProps {
  state: TrackerState;
  saveHabit: TrackerStore['saveHabit'];
  archiveHabit: TrackerStore['archiveHabit'];
  moveHabit: TrackerStore['moveHabit'];
  updateProfile: TrackerStore['updateProfile'];
  replaceState: TrackerStore['replaceState'];
  resetState: TrackerStore['resetState'];
  markBackedUp: TrackerStore['markBackedUp'];
  lists: Lists;
  sync: DaymarkSync;
  listsSynced: boolean;
  openHabitDetail: (habit: Habit) => void;
}

const SYNC_PRESENTATION: Record<SyncStatus, { label: string; icon: LucideIcon }> = {
  synced: { label: 'Synced', icon: Cloud },
  syncing: { label: 'Syncing', icon: LoaderCircle },
  offline: { label: 'Offline', icon: CloudOff },
  local: { label: 'Saved here', icon: HardDrive },
  'action-needed': { label: 'Sync issue', icon: CircleAlert },
};

const DAY_OPTIONS = [
  { value: 1, label: 'M', name: 'Monday' },
  { value: 2, label: 'T', name: 'Tuesday' },
  { value: 3, label: 'W', name: 'Wednesday' },
  { value: 4, label: 'T', name: 'Thursday' },
  { value: 5, label: 'F', name: 'Friday' },
  { value: 6, label: 'S', name: 'Saturday' },
  { value: 0, label: 'S', name: 'Sunday' },
];

const METRIC_DEFAULTS: Record<MetricType, { target: number; unit: string; increment: number }> = {
  check: { target: 1, unit: 'times', increment: 1 },
  count: { target: 20, unit: 'reps', increment: 1 },
  duration: { target: 20, unit: 'min', increment: 5 },
  quantity: { target: 8, unit: 'glasses', increment: 1 },
  distance: { target: 5, unit: 'km', increment: 1 },
};

function scheduleMode(schedule: HabitSchedule) {
  if (schedule.type === 'everyday') return 'everyday';
  if (schedule.type === 'interval') return 'interval';
  return schedule.days.join(',') === '1,2,3,4,5' ? 'weekdays' : 'custom';
}

export function HabitEditor({ initial, measurementLocked, onClose, onSave }: {
  initial: Habit;
  measurementLocked: boolean;
  onClose: () => void;
  onSave: (habit: Habit) => void;
}) {
  const [habit, setHabit] = useState(initial);
  const [error, setError] = useState('');
  // A new habit picks its own icon and color from its name until one is chosen by hand.
  const [lookChosen, setLookChosen] = useState(Boolean(initial.name) || measurementLocked);
  const dialogRef = useRef<HTMLElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const mode = scheduleMode(habit.schedule);
  const dismissBackdrop = useBackdropDismiss(onClose);
  useModalDialog(dialogRef, onClose, nameInputRef);

  function update(patch: Partial<Habit>) {
    setHabit((current) => ({ ...current, ...patch }));
  }

  function changeMetric(metric: MetricType) {
    const defaults = METRIC_DEFAULTS[metric];
    update({ metric, ...defaults, direction: metric === 'check' ? 'atLeast' : habit.direction });
  }

  function changeSchedule(nextMode: string) {
    if (nextMode === 'everyday') update({ schedule: { type: 'everyday' } });
    if (nextMode === 'weekdays') update({ schedule: { type: 'selectedDays', days: [1, 2, 3, 4, 5] } });
    if (nextMode === 'custom') update({ schedule: { type: 'selectedDays', days: [1, 3, 5] } });
    if (nextMode === 'interval') update({ schedule: { type: 'interval', every: 2, unit: 'day' } });
  }

  function toggleDay(day: number) {
    if (habit.schedule.type !== 'selectedDays') return;
    const days = habit.schedule.days.includes(day)
      ? habit.schedule.days.filter((candidate) => candidate !== day)
      : [...habit.schedule.days, day].sort((left, right) => left - right);
    update({ schedule: { type: 'selectedDays', days } });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!habit.name.trim()) {
      setError('Give the habit a name.');
      return;
    }
    if (!Number.isFinite(habit.target) || habit.target <= 0) {
      setError('The goal has to be more than zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(habit.startDate) || habit.startDate > toDateKey(new Date())) {
      setError('Pick a start date that isn’t in the future.');
      return;
    }
    if (!Number.isFinite(habit.increment) || habit.increment <= 0) {
      setError('The + button needs to add more than zero.');
      return;
    }
    if (habit.metric === 'check') {
      const maximum = habit.period === 'day' ? 1 : habit.period === 'week' ? 7 : 31;
      if (!Number.isInteger(habit.target) || habit.target > maximum) {
        setError(`You can tick this once a day, so the goal has to be a whole number up to ${maximum}.`);
        return;
      }
    }
    if (habit.schedule.type === 'selectedDays' && habit.schedule.days.length === 0) {
      setError('Pick at least one day.');
      return;
    }
    if (habit.schedule.type === 'interval' && (!Number.isInteger(habit.schedule.every) || habit.schedule.every < 1)) {
      setError('Repeat needs a whole number of days or weeks.');
      return;
    }
    onSave({ ...habit, name: habit.name.trim(), category: habit.category.trim() || 'Uncategorized', unit: habit.unit.trim() || 'units' });
  }

  return createPortal(
    <div className="dialog-backdrop" role="presentation" {...dismissBackdrop}>
      <section ref={dialogRef} className="habit-dialog" role="dialog" aria-modal="true" aria-labelledby="habit-dialog-title">
        <header>
          <div><h2 id="habit-dialog-title">{measurementLocked ? `Edit ${initial.name}` : 'New habit'}</h2></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close habit editor"><X aria-hidden="true" /></button>
        </header>

        <form onSubmit={submit}>
          <div className="form-grid">
            <label className="field field-wide">
              <span>Habit name</span>
              <input
                ref={nameInputRef}
                value={habit.name}
                onChange={(event) => {
                  const name = event.target.value;
                  update(lookChosen || !name.trim() ? { name } : { name, ...lookFields(suggestLook(name, habit.timeSlot)) });
                }}
                placeholder="Read, stretch, 10,000 steps"
                required
              />
            </label>
            <label className="field">
              <span>Category</span>
              <input list="category-options" value={habit.category} onChange={(event) => update({ category: event.target.value })} />
              <datalist id="category-options">
                {CATEGORY_SUGGESTIONS.map((category) => <option value={category} key={category} />)}
              </datalist>
            </label>
            <label className="field">
              <span>Start date</span>
              <input type="date" value={habit.startDate} max={toDateKey(new Date())} onChange={(event) => update({ startDate: event.target.value })} disabled={measurementLocked} required />
            </label>
          </div>

          <fieldset className="visual-picker">
            <legend>Icon and color</legend>
            <div className="icon-picker" role="group" aria-label="Habit icon" style={habitStyle(habit)}>
              {ALL_GLYPHS.map((glyph) => {
                const Icon = glyphComponent(glyph);
                const selected = glyphOf(habit) === glyph;
                return (
                  <button
                    type="button"
                    className={selected ? 'selected' : ''}
                    onClick={() => {
                      setLookChosen(true);
                      update(glyphFields(glyph));
                    }}
                    key={glyph}
                    aria-label={`Use the ${glyphLabel(glyph).toLowerCase()} icon`}
                    title={glyphLabel(glyph)}
                    aria-pressed={selected}
                  >
                    <Icon aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            <div className="color-picker" role="group" aria-label="Habit color">
              {HABIT_COLORS.map((color) => (
                <button type="button" className={habit.color === color ? 'selected' : ''} style={{ background: themeHabitColor(color) }} onClick={() => { setLookChosen(true); update({ color }); }} key={color} aria-label={`Use ${COLOR_NAMES[color] ?? color}`} aria-pressed={habit.color === color} />
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Goal</legend>
            {measurementLocked && <p className="locked-note"><LockKeyhole aria-hidden="true" /> The goal, start date and schedule can’t change once you’ve logged this habit. To track it differently, archive it and make a new one.</p>}
            <div className="form-grid three-columns">
              <label className="field">
                <span>Track as</span>
                <select value={habit.metric} onChange={(event) => changeMetric(event.target.value as MetricType)} disabled={measurementLocked}>
                  <option value="check">Done / not done</option>
                  <option value="count">Count</option>
                  <option value="duration">Time</option>
                  <option value="quantity">Quantity</option>
                  <option value="distance">Distance</option>
                </select>
              </label>
              <label className="field">
                <span>Goal type</span>
                <select value={habit.direction} onChange={(event) => update({ direction: event.target.value as Habit['direction'] })} disabled={habit.metric === 'check' || measurementLocked}>
                  <option value="atLeast">Reach at least</option>
                  <option value="atMost">Stay at or below</option>
                </select>
              </label>
              <label className="field">
                <span>How often</span>
                <select value={habit.period} onChange={(event) => update({ period: event.target.value as Habit['period'] })} disabled={measurementLocked}>
                  <option value="day">Per day</option>
                  <option value="week">Per week</option>
                  <option value="month">Per month</option>
                </select>
              </label>
              <label className="field">
                <span>Target</span>
                <input type="number" min="0.01" step="any" value={habit.target} onChange={(event) => update({ target: Number(event.target.value) })} disabled={measurementLocked} required />
              </label>
              <label className="field">
                <span>Unit</span>
                <input value={habit.unit} onChange={(event) => update({ unit: event.target.value })} disabled={measurementLocked} placeholder="steps, pages, min…" required />
              </label>
              <label className="field">
                <span>The + button adds</span>
                <input type="number" min="0.01" step="any" value={habit.increment} onChange={(event) => update({ increment: Number(event.target.value) })} disabled={habit.metric === 'check' || measurementLocked} />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>When</legend>
            <div className="form-grid">
              <label className="field">
                <span>Time of day</span>
                <select value={habit.timeSlot} onChange={(event) => update({ timeSlot: event.target.value as Habit['timeSlot'] })}>
                  {TIME_SLOTS.map((slot) => <option value={slot} key={slot}>{SLOT_LABELS[slot]}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Points for finishing it</span>
                <select value={habitPointValue(habit)} onChange={(event) => update({ points: Number(event.target.value) })}>
                  {[...new Set([...HABIT_POINT_PRESETS, habitPointValue(habit)])].sort((a, b) => a - b).map((value) => (
                    <option value={value} key={value}>{value} points</option>
                  ))}
                </select>
              </label>
              {habit.period === 'day' && (
                <label className="field">
                  <span>Repeat</span>
                  <select value={mode} onChange={(event) => changeSchedule(event.target.value)} disabled={measurementLocked}>
                    <option value="everyday">Every day</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="custom">Selected days</option>
                    <option value="interval">Every few days or weeks</option>
                  </select>
                </label>
              )}
            </div>

            {habit.period === 'day' && habit.schedule.type === 'selectedDays' && (
              <div className="day-picker" role="group" aria-label="Scheduled days">
                {DAY_OPTIONS.map((day) => (
                  <button type="button" className={habit.schedule.type === 'selectedDays' && habit.schedule.days.includes(day.value) ? 'selected' : ''} onClick={() => toggleDay(day.value)} key={day.value} aria-label={day.name} aria-pressed={habit.schedule.type === 'selectedDays' && habit.schedule.days.includes(day.value)} disabled={measurementLocked}>
                    {day.label}
                  </button>
                ))}
              </div>
            )}

            {habit.period === 'day' && habit.schedule.type === 'interval' && (
              <div className="interval-fields">
                <span>Repeat every</span>
                <input type="number" min="1" max="365" step="1" value={habit.schedule.every} onChange={(event) => update({ schedule: { type: 'interval', every: Number(event.target.value), unit: habit.schedule.type === 'interval' ? habit.schedule.unit : 'day' } })} disabled={measurementLocked} />
                <select value={habit.schedule.unit} onChange={(event) => update({ schedule: { type: 'interval', every: habit.schedule.type === 'interval' ? habit.schedule.every : 1, unit: event.target.value as 'day' | 'week' } })} disabled={measurementLocked}>
                  <option value="day">day(s)</option>
                  <option value="week">week(s)</option>
                </select>
              </div>
            )}
          </fieldset>

          <div className="habit-preview" style={habitStyle(habit)}>
            <span className="preview-icon"><HabitGlyph icon={glyphOf(habit)} /></span>
            <div><strong>{habit.name || 'Untitled habit'}</strong><small>{goalLabel(habit)}, {scheduleLabel(habit)}</small></div>
            <ChevronRight aria-hidden="true" />
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}
          <footer>
            <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary"><Check aria-hidden="true" /> Save habit</button>
          </footer>
        </form>
      </section>
    </div>,
    document.body,
  );
}

function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  // Safari drops the file if the element is detached or the URL is revoked
  // before the download starts. Keep both alive past this turn.
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}

export function csvCell(value: string | number | undefined) {
  let text = String(value ?? '');
  // A leading formula character becomes a spreadsheet formula unless it is neutralized.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function stateToCsv(state: TrackerState) {
  const habits = new Map(state.habits.map((habit) => [habit.id, habit]));
  const rows = [['date', 'habit', 'category', 'value', 'unit', 'status', 'note']];
  Object.entries(state.entries).sort(([left], [right]) => left.localeCompare(right)).forEach(([date, entries]) => {
    Object.entries(entries).forEach(([habitId, entry]) => {
      const habit = habits.get(habitId);
      rows.push([
        date,
        habit?.name ?? habitId,
        habit?.category ?? '',
        String(entry.value),
        habit?.unit ?? '',
        entry.skipped ? 'skipped' : entry.hasValue === false ? 'note only' : 'logged',
        entry.note ?? '',
      ]);
    });
  });
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function joinWords(parts: string[]) {
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}

function describeUnsyncedWork(conflict: NonNullable<DaymarkSync['conflict']>) {
  const parts: string[] = [];
  if (conflict.unsyncedEntryCount > 0) parts.push(countLabel(conflict.unsyncedEntryCount, 'entry', 'entries'));
  if (conflict.unsyncedHabitCount > 0) parts.push(countLabel(conflict.unsyncedHabitCount, 'habit', 'habits'));
  if (parts.length === 0 && conflict.unsyncedProfile) parts.push('a settings change');
  if (parts.length === 0) return 'unsynced changes';
  return joinWords(parts);
}

function describeUnsyncedSpan(conflict: NonNullable<DaymarkSync['conflict']>) {
  if (!conflict.earliestUnsyncedDate) return '';
  return conflict.earliestUnsyncedDate === conflict.latestUnsyncedDate
    ? ` recorded on ${conflict.earliestUnsyncedDate}`
    : ` recorded between ${conflict.earliestUnsyncedDate} and ${conflict.latestUnsyncedDate}`;
}

function formatSyncTime(value?: string) {
  if (!value) return 'Not yet';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Not yet';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const COLOR_NAMES: Record<string, string> = {
  '#b8f35b': 'lime',
  '#8d7cff': 'violet',
  '#ff8e64': 'coral',
  '#58c9d6': 'teal',
  '#f4c95d': 'gold',
  '#f47ea8': 'pink',
  '#69d69c': 'mint',
  '#73a7ff': 'blue',
};

export function ProfileView({
  state,
  saveHabit,
  archiveHabit,
  moveHabit,
  updateProfile,
  replaceState,
  resetState,
  markBackedUp,
  lists,
  sync,
  listsSynced,
  openHabitDetail,
}: ProfileViewProps) {
  const [editor, setEditor] = useState<{ habit: Habit; locked: boolean } | null>(null);
  const [dataMessage, setDataMessage] = useState('');
  const [authAction, setAuthAction] = useState<'sign-in' | 'sign-out' | null>(null);
  const [conflictChoice, setConflictChoice] = useState<GenerationConflictChoice | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const active = state.habits.filter((habit) => !habit.archivedAt);
  const archived = state.habits.filter((habit) => habit.archivedAt);
  const entryCount = Object.values(state.entries).reduce((sum, day) => sum + Object.keys(day).length, 0);
  // The empty Inbox every device starts with is nothing to lose. Archived lists still count.
  const hasLists = lists.state.tasks.some((task) => !task.deleted)
    || lists.state.sections.some((list) => !list.deleted && list.id !== INBOX_ID);
  const everyDevice = sync.user ? 'across every signed-in device' : 'on this device';
  const syncPresentation = SYNC_PRESENTATION[sync.status];
  const SyncIcon = syncPresentation.icon;
  const signedInName = sync.user?.displayName?.trim() || sync.user?.email?.split('@')[0] || 'Your account';

  async function startSignIn() {
    if (authAction) return;
    setAuthAction('sign-in');
    try {
      await sync.signIn();
    } finally {
      setAuthAction(null);
    }
  }

  async function startSignOut() {
    if (authAction) return;
    const confirmed = window.confirm(listsSynced
      ? 'Sign out on this device? Your habits and lists are removed here and stay on your other devices.'
      : 'Your lists haven’t finished syncing. Signing out now deletes anything that’s only on this device. Sign out anyway?');
    if (!confirmed) return;
    setAuthAction('sign-out');
    try {
      await sync.signOut();
    } finally {
      setAuthAction(null);
    }
  }

  async function answerConflict(choice: GenerationConflictChoice) {
    if (conflictChoice) return;
    const conflict = sync.conflict;
    if (!conflict) return;
    if (choice !== 'keep-both') {
      const discarded = choice === 'use-cloud'
        ? `this device’s ${describeUnsyncedWork(conflict)}`
        : 'the synced copy from your other device';
      if (!window.confirm(`This keeps ${choice === 'use-cloud' ? 'the synced copy' : 'the copy on this device'} and deletes ${discarded}. Download a backup first if you might want it later. Continue?`)) return;
    }
    setConflictChoice(choice);
    try {
      await sync.resolveConflict(choice);
    } finally {
      setConflictChoice(null);
    }
  }

  function editHabit(habit: Habit) {
    const locked = Object.values(state.entries).some((entries) => Boolean(entries[habit.id]));
    setEditor({ habit, locked });
  }

  function exportBackup() {
    const date = toDateKey(new Date());
    downloadText(`daymark-backup-${date}.json`, buildBackup(state, lists.state), 'application/json');
    markBackedUp();
    setDataMessage('Backup downloaded.');
  }

  function exportCsv() {
    const date = toDateKey(new Date());
    downloadText(`daymark-entries-${date}.csv`, stateToCsv(state), 'text/csv;charset=utf-8');
    setDataMessage('Spreadsheet downloaded.');
  }

  async function importBackup(file: File) {
    try {
      const backup = readBackup(await file.text());
      const contents: string[] = [];
      if (backup.tracker) {
        const entries = Object.values(backup.tracker.entries).reduce((sum, day) => sum + Object.keys(day).length, 0);
        contents.push(
          countLabel(backup.tracker.habits.length, 'habit', 'habits'),
          countLabel(entries, 'entry', 'entries'),
        );
      }
      if (backup.lists) {
        contents.push(
          countLabel(liveLists(backup.lists).length, 'list', 'lists'),
          countLabel(liveTasks(backup.lists).length, 'task', 'tasks'),
        );
      }
      // An older file has only one of the two, and leaves the other alone.
      const replaced = backup.tracker && backup.lists ? 'everything' : backup.tracker ? 'your habits' : 'your lists';
      const scope = sync.user ? 'all of your signed-in devices' : 'this device';
      const confirmed = window.confirm(`Replace ${replaced} on ${scope} with the ${joinWords(contents)} in “${file.name}”? Download a backup first if you want to keep what’s here.`);
      if (confirmed) {
        if (backup.tracker) replaceState(backup.tracker);
        if (backup.lists) lists.replaceLists(backup.lists);
        setDataMessage(`Restored ${joinWords(contents)}.`);
      }
    } catch (error) {
      setDataMessage(error instanceof Error ? error.message : 'That file couldn’t be restored.');
    } finally {
      if (importInput.current) importInput.current.value = '';
    }
  }

  function deleteHabits() {
    if (window.confirm(`Delete every habit and entry ${everyDevice}? Download a backup first if you might want them later.`)) {
      resetState();
      setDataMessage('Your habits were deleted.');
    }
  }

  function deleteLists() {
    if (window.confirm(`Delete every list and task ${everyDevice}? Download a backup first if you might want them later.`)) {
      lists.clearEverything();
      setDataMessage('Your lists were deleted.');
    }
  }

  return (
    <div className="view-shell profile-view">
      <ViewHeader
        title="Habits"
        sub={active.length ? undefined : 'Nothing here yet. Pick an idea below or make your own.'}
      >
        <button type="button" className="button button-primary" data-new-habit="" onClick={() => setEditor({ habit: createHabit(), locked: false })}><Plus aria-hidden="true" /> New habit</button>
      </ViewHeader>

      {sync.conflict && (
        <section className="panel sync-conflict-panel" aria-labelledby="profile-conflict-title">
          <div className="panel-heading compact">
            <div>
              <h2 id="profile-conflict-title">Choose which habits to keep</h2>
            </div>
            <span className="sync-state-pill sync-state-action-needed"><CircleAlert aria-hidden="true" /> Sync paused</span>
          </div>
          <p className="sync-conflict-summary">
            Another device deleted or restored its habits on {formatSyncTime(sync.conflict.cloudGenerationUpdatedAt)}.
            {' '}This device still has {describeUnsyncedWork(sync.conflict)}{describeUnsyncedSpan(sync.conflict)} that the synced copy doesn’t.
            {' '}Nothing has been deleted, and sync is paused until you choose.
          </p>
          <div className="sync-conflict-options">
            <div>
              <button type="button" className="button button-primary" onClick={() => void answerConflict('keep-both')} disabled={conflictChoice !== null}>
                {conflictChoice === 'keep-both' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
                Keep everything
              </button>
              <small>Adds this device’s habits and entries to the synced copy. If both have the same entry, the newer one is kept.</small>
            </div>
            <div>
              <button type="button" className="button button-secondary" onClick={() => void answerConflict('use-cloud')} disabled={conflictChoice !== null}>
                {conflictChoice === 'use-cloud' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Cloud aria-hidden="true" />}
                Use the synced copy
              </button>
              <small>Deletes this device’s {describeUnsyncedWork(sync.conflict)}.</small>
            </div>
            <div>
              <button type="button" className="button button-secondary" onClick={() => void answerConflict('use-local')} disabled={conflictChoice !== null}>
                {conflictChoice === 'use-local' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Database aria-hidden="true" />}
                Use this device’s copy
              </button>
              <small>Replaces the synced copy on every device with this one.</small>
            </div>
          </div>
          <small className="sync-conflict-footnote">Download a backup below first if you’re not sure.</small>
        </section>
      )}

      {active.length > 0 && (
        <section className="habit-library-section">
          <h2 className="sr-only">Your habits</h2>
          <div className="habit-library-list">
            {active.map((habit, index) => {
              const stats = getHabitStats(habit, state);
              return (
                <article key={habit.id} style={habitStyle(habit)}>
                  <HabitBadge habit={habit} />
                  <button type="button" className="library-habit-copy" onClick={() => openHabitDetail(habit)} aria-label={`Open ${habit.name} history`}>
                    <span><strong>{habit.name}</strong><small>{habit.category}, {scheduleLabel(habit)}</small></span>
                    <div><ProgressBar value={stats.consistency} color={habit.color} label={`${habit.name} consistency`} /><small>{Math.round(stats.consistency * 100)}% of goals met</small></div>
                  </button>
                  <div className="library-goal"><span>Goal</span><strong>{goalLabel(habit)}</strong></div>
                  <div className="library-streak"><span>Streak</span><strong>{stats.currentStreak} <small>{habit.period}{stats.currentStreak === 1 ? '' : 's'}</small></strong></div>
                  <div className="library-actions">
                    <button type="button" onClick={() => moveHabit(habit.id, -1)} disabled={index === 0} aria-label={`Move ${habit.name} up`}><ArrowUp aria-hidden="true" /></button>
                    <button type="button" onClick={() => moveHabit(habit.id, 1)} disabled={index === active.length - 1} aria-label={`Move ${habit.name} down`}><ArrowDown aria-hidden="true" /></button>
                    <button type="button" onClick={() => setEditor({ habit: duplicateHabit(habit), locked: false })} aria-label={`Duplicate ${habit.name}`} title="Duplicate habit"><Copy aria-hidden="true" /></button>
                    <button type="button" onClick={() => editHabit(habit)} aria-label={`Edit ${habit.name}`} title="Edit habit"><Edit3 aria-hidden="true" /></button>
                    <button type="button" onClick={() => archiveHabit(habit.id, true)} aria-label={`Archive ${habit.name}`} title="Archive habit"><Archive aria-hidden="true" /></button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="quick-start-section">
        <div className="profile-section-heading"><h2>{active.length ? 'Add another' : 'Ideas to start with'}</h2></div>
        <div className="quick-start-grid">
          {QUICK_STARTS.filter((template) => !active.some((habit) => habit.name === template.label)).map((template) => (
            <button type="button" key={template.label} onClick={() => setEditor({ habit: createHabit(template.habit), locked: false })}>
              <span className="quick-start-icon"><HabitGlyph icon={template.habit.icon ?? 'activity'} /></span>
              <span><strong>{template.label}</strong><small>{template.copy}</small></span>
              <Plus aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {archived.length > 0 && (
        <section className="archived-section">
          <div className="profile-section-heading"><h2>Archived</h2></div>
          <div className="archived-list">
            {archived.map((habit) => (
              <article key={habit.id} style={habitStyle(habit)}>
                <HabitBadge habit={habit} />
                <div><strong>{habit.name}</strong><small>Archived {habit.archivedAt ? new Date(`${habit.archivedAt}T12:00:00`).toLocaleDateString() : ''}</small></div>
                <button type="button" className="button button-secondary" onClick={() => archiveHabit(habit.id, false)}><RotateCcw aria-hidden="true" /> Restore</button>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="panel settings-panel">
        <div className="panel-heading compact"><h2>Settings</h2></div>
        <div className="settings-grid">
          <label className="field"><span>Week starts on</span><select value={state.profile.weekStartsOn} onChange={(event) => updateProfile({ weekStartsOn: Number(event.target.value) as 0 | 1 })}><option value={1}>Monday</option><option value={0}>Sunday</option></select></label>
          <label className="field"><span>Appearance</span><select value={state.profile.theme} onChange={(event) => updateProfile({ theme: event.target.value as TrackerState['profile']['theme'] })}><option value="dark">Dark</option><option value="light">Light</option><option value="system">Match my device</option></select></label>
          <label className="field"><span>Sound when a timer ends</span><select value={lists.chimeOn ? 'on' : 'off'} onChange={(event) => lists.setChimeOn(event.target.value === 'on')}><option value="off">Off</option><option value="on">On</option></select></label>
        </div>
      </section>

      <section className="panel data-panel">
        <div className="panel-heading compact">
          <h2>Backup</h2>
        </div>
        <p className="data-facts">
          {sync.user
            ? 'Your habits and lists are synced to your Google account.'
            : 'Your habits and lists are saved in this browser only. Clearing its data deletes them, so download a backup now and then.'}
          {state.profile.lastBackupAt
            ? ` Last backup: ${new Date(state.profile.lastBackupAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`
            : ''}
        </p>
        <div className="data-actions">
          <button type="button" className="button button-primary" onClick={exportBackup} disabled={!state.habits.length && !hasLists}><Download aria-hidden="true" /> Download backup</button>
          <button type="button" className="button button-secondary" onClick={exportCsv} disabled={!entryCount}><Download aria-hidden="true" /> Export to spreadsheet</button>
          <button type="button" className="button button-secondary" onClick={() => importInput.current?.click()}><Upload aria-hidden="true" /> Restore backup</button>
          <button type="button" className="button button-danger" onClick={deleteHabits} disabled={!state.habits.length}><Trash2 aria-hidden="true" /> Delete all habits</button>
          <button type="button" className="button button-danger" onClick={deleteLists} disabled={!hasLists}><Trash2 aria-hidden="true" /> Delete all lists</button>
          <input ref={importInput} className="sr-only" tabIndex={-1} type="file" accept="application/json,.json" aria-label="Choose a Daymark backup file" onChange={(event) => event.target.files?.[0] && void importBackup(event.target.files[0])} />
        </div>
        {dataMessage && <p className="data-message" role="status">{dataMessage}</p>}
      </section>

      <section className={`panel sync-panel sync-panel-${sync.status}`} aria-labelledby="profile-sync-title" aria-busy={authAction !== null || sync.status === 'syncing'}>
        <div className="sync-panel-main">
          <div className="sync-panel-heading">
            <h2 id="profile-sync-title">Sync</h2>
            {sync.user && <span className={`sync-state-pill sync-state-${sync.status}`} aria-live="polite"><SyncIcon aria-hidden="true" /> {syncPresentation.label}</span>}
          </div>

          {sync.user && (
            <div className="sync-account-row">
              <div className="sync-account">
                {sync.user.photoURL
                  ? <img src={sync.user.photoURL} alt="" referrerPolicy="no-referrer" />
                  : <span className="sync-avatar-fallback"><UserRound aria-hidden="true" /></span>}
                <div><span>Google account</span><strong>{signedInName}</strong><small>{sync.user.email}</small></div>
              </div>
              <div className="sync-timestamp"><span>Last synced</span><strong>{formatSyncTime(sync.lastSyncedAt)}</strong></div>
            </div>
          )}

          {(sync.message || !sync.user) && (
            <p className="sync-detail" role="status">{sync.message ?? 'Sync between devices is only set up for the site owner.'}</p>
          )}
        </div>
        <div className="sync-panel-action">
          {sync.user ? (
            <button type="button" className="button button-secondary" onClick={() => void startSignOut()} disabled={authAction !== null}>
              {authAction === 'sign-out' ? <LoaderCircle className="spin" aria-hidden="true" /> : <LogOut aria-hidden="true" />}
              {authAction === 'sign-out' ? 'Finishing sync…' : 'Sign out'}
            </button>
          ) : (
            <button type="button" className="button button-secondary" onClick={() => void startSignIn()} disabled={authAction !== null || sync.status === 'offline'}>
              {authAction === 'sign-in' ? <LoaderCircle className="spin" aria-hidden="true" /> : <LogIn aria-hidden="true" />}
              {authAction === 'sign-in' ? 'Opening Google…' : 'Owner sign-in'}
            </button>
          )}
        </div>
      </section>

      {editor && (
        <HabitEditor
          initial={editor.habit}
          measurementLocked={editor.locked}
          onClose={() => setEditor(null)}
          onSave={(habit) => { saveHabit(habit); setEditor(null); }}
        />
      )}
    </div>
  );
}
