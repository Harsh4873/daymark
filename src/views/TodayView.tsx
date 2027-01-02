import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Flame,
  Infinity as Anytime,
  ListTodo,
  Medal,
  Minus,
  MoonStar,
  Plus,
  Settings2,
  SkipForward,
  Sun,
  Sunrise,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { addDays, formatFullDate, fromDateKey, getWeekDays, isAfterDate, isSameDate, toDateKey } from '../dates';
import { SLOT_LABELS, TIME_SLOTS, type Daypart } from '../day-slots';
import {
  formatNumber,
  formatValue,
  getDaySnapshot,
  getEntry,
  getHabitDayAttention,
  getHabitPeriodProgress,
  getHabitStats,
  getIntensityLevel,
  isHabitScheduledOn,
  reachedMilestone,
} from '../metrics';
import { createHabit, QUICK_STARTS } from '../habitTemplates';
import { lookFields, suggestLook } from '../habitLook';
import { HabitGlyph, glyphOf } from '../icons';
import { finishedLast } from '../lists/order';
import { getTasksFinishedOn, getTodayTasks, type TodayTask } from '../lists/today';
import type { Lists } from '../lists/useLists';
import type { Habit, PointsSettings, TimeSlot, TrackerState } from '../model';
import { habitPointValue, taskPointValue, type Momentum } from '../points';
import type { RoutineGroup } from '../routine';
import { commitDraftAmount, type TrackerStore } from '../store';
import { buildDailySummary } from '../summary';
import { useCurrentDaypart } from '../useDailyDate';
import { useSettled } from '../useSettled';
import { useSwipeNavigation } from '../useSwipe';
import {
  DateSwitcher,
  EmptyState,
  HabitBadge,
  ProgressBar,
  ProgressRing,
  ViewHeader,
  buzz,
  habitStyle,
  listStyle,
  themeHabitColor,
} from '../ui';
import { AddTask } from './AddTask';
import { CelebrationLayer, MomentumHud, PointsDialog, RoutineMoveCard, useCelebrations } from './Momentum';
import { TaskCheck, TaskDetails, TaskTimerButton, taskName } from './TaskParts';

type EntryActions = Pick<
  TrackerStore,
  'setEntryValue' | 'incrementEntry' | 'toggleCheck' | 'toggleSkip' | 'setEntryNote'
>;

interface TodayViewProps extends EntryActions {
  state: TrackerState;
  habits: Habit[];
  date: Date;
  setDate: (date: Date) => void;
  todayKey: string;
  lists: Lists;
  hasHabits: boolean;
  onManageHabits: () => void;
  onAddHabit: (habit: Habit) => void;
  openHabitDetail: (habit: Habit) => void;
  momentum: Momentum;
  points: PointsSettings;
  onSavePoints: (points: PointsSettings) => void;
  routineGroups: RoutineGroup[];
  onMoveRoutine: (chosen: Set<string>) => void;
  /** Makes a habit from a name, with an icon and color picked from it. */
  onQuickHabit: (habit: Habit) => void;
}

const SLOT_ICONS: Record<TimeSlot, LucideIcon> = {
  morning: Sunrise,
  afternoon: Sun,
  evening: MoonStar,
  anytime: Anytime,
};

/** The time on the clock, moved on every half minute so combos and the evening warning stay right. */
function useNow(interval = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), interval);
    const onFocus = () => setNow(new Date());
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [interval]);
  return now;
}

/** The short grow on a row at the moment it gets finished. */
function usePop(done: boolean) {
  const [popped, setPopped] = useState(false);
  const wasDone = useRef(done);

  useEffect(() => {
    const justFinished = done && !wasDone.current;
    wasDone.current = done;
    if (!justFinished) return;
    setPopped(true);
    const timeout = window.setTimeout(() => setPopped(false), 600);
    return () => window.clearTimeout(timeout);
  }, [done]);

  return popped;
}

function HabitRow({
  habit,
  date,
  state,
  streak,
  points,
  settled,
  expanded,
  onExpand,
  openHabitDetail,
  setEntryValue,
  incrementEntry,
  toggleCheck,
  toggleSkip,
  setEntryNote,
}: {
  habit: Habit;
  date: Date;
  state: TrackerState;
  streak: number;
  /** Shown while it's still open, when points are on. */
  points?: number;
  settled: boolean;
  expanded: boolean;
  onExpand: () => void;
  openHabitDetail: (habit: Habit) => void;
} & EntryActions) {
  const popped = usePop(settled);
  const [amountDraft, setAmountDraft] = useState<string | null>(null);
  const amountBaseline = useRef('0');
  const dateKey = toDateKey(date);
  const entry = getEntry(state, habit.id, date);
  const progress = getHabitPeriodProgress(habit, date, state);
  const dayChecked = Boolean(entry && !entry.skipped && entry.hasValue !== false && entry.value > 0);
  const displayValue = habit.period === 'day' ? entry?.value ?? 0 : progress.value;
  const milestone = reachedMilestone(streak);
  const overCap = habit.direction === 'atMost' && progress.hasEntry && progress.value > progress.target;

  const statusLine = entry?.skipped
    ? 'Skipped, so your streak is safe'
    : !progress.eligible && habit.period !== 'day'
      ? `You started partway through this ${habit.period}, so your streak starts next ${habit.period}`
      : habit.direction === 'atMost'
        ? progress.hasEntry
          ? progress.value <= progress.target
            ? `Within the ${habit.period} limit`
            : `Over the ${habit.period} limit`
          : 'Enter how much you did'
        : progress.complete
          ? `Goal met for this ${habit.period}`
          : `${Math.round(progress.ratio * 100)}% of the goal`;

  function quickCheck() {
    if (!dayChecked) buzz();
    toggleCheck(habit.id, dateKey);
  }

  function quickAdd() {
    if (!settled) buzz();
    incrementEntry(habit.id, dateKey, habit.increment);
  }

  return (
    <article
      className={`habit-row${settled ? ' is-complete' : ''}${entry?.skipped ? ' is-skipped' : ''}${popped ? ' just-completed' : ''}`}
      style={habitStyle(habit)}
    >
      <button
        type="button"
        className="habit-row-main"
        onClick={onExpand}
        aria-expanded={expanded}
        aria-label={`${habit.name}: ${statusLine}. ${expanded ? 'Collapse' : 'Expand'} details.`}
      >
        <HabitBadge habit={habit} />
        <span className="habit-row-copy">
          <span className="habit-row-title">
            <strong>{habit.name}</strong>
            {streak > 0 && (
              <em className={milestone ? 'streak-chip has-milestone' : 'streak-chip'}>
                {milestone ? <Medal aria-hidden="true" /> : <Flame aria-hidden="true" />}
                {streak}
              </em>
            )}
            {points !== undefined && !settled && <em className="points-chip">+{points}</em>}
          </span>
          <span className="habit-row-progress">
            <ProgressBar
              value={progress.ratio}
              color={habit.color}
              over={overCap}
              label={overCap ? `${habit.name}: over the ${habit.period} limit` : `${habit.name}: ${Math.round(progress.ratio * 100)} percent of goal`}
            />
            <small>
              {entry?.skipped
                ? 'skipped'
                : habit.metric === 'check' && habit.period === 'day'
                  ? dayChecked ? 'done' : 'not yet'
                  : `${formatNumber(displayValue)} of ${formatValue(progress.target, habit)}`}
            </small>
          </span>
        </span>
        <ChevronDown className={expanded ? 'habit-row-caret is-open' : 'habit-row-caret'} aria-hidden="true" />
      </button>

      {habit.metric === 'check' ? (
        <button
          type="button"
          className={dayChecked ? 'row-action row-check is-done' : 'row-action row-check'}
          onClick={quickCheck}
          disabled={Boolean(entry?.skipped)}
          aria-label={dayChecked ? `Undo ${habit.name}` : `Mark ${habit.name} done`}
        >
          <Check aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          className="row-action row-add"
          onClick={quickAdd}
          disabled={Boolean(entry?.skipped)}
          aria-label={`Add ${habit.increment} ${habit.unit} to ${habit.name}`}
        >
          <Plus aria-hidden="true" />
          <small>{habit.increment}</small>
        </button>
      )}

      {expanded && (
        <div className="habit-row-detail">
          <span className="habit-row-status">{statusLine}</span>
          {habit.metric !== 'check' && (
            <div className="value-stepper" aria-label={`Log ${habit.name}`}>
              <button type="button" onClick={() => incrementEntry(habit.id, dateKey, -habit.increment)} aria-label={`Subtract ${habit.increment} ${habit.unit}`}>
                <Minus aria-hidden="true" />
              </button>
              <label>
                <span className="sr-only">{habit.name} value in {habit.unit}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountDraft ?? String(entry?.value ?? 0)}
                  onFocus={() => {
                    const next = String(entry?.value ?? 0);
                    amountBaseline.current = next;
                    setAmountDraft(next);
                  }}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (raw !== '' && !/^\s*\d*\.?\d*\s*$/.test(raw)) return;
                    setAmountDraft(raw);
                    const stored = entry && entry.hasValue !== false ? entry.value : null;
                    const parsed = commitDraftAmount(raw, amountBaseline.current, stored);
                    if (parsed === null) return;
                    setEntryValue(habit.id, dateKey, parsed);
                  }}
                  onBlur={() => {
                    const raw = amountDraft;
                    setAmountDraft(null);
                    if (raw === null) return;
                    const stored = entry && entry.hasValue !== false ? entry.value : null;
                    const parsed = commitDraftAmount(raw, amountBaseline.current, stored, true);
                    if (parsed === null) return;
                    setEntryValue(habit.id, dateKey, parsed);
                  }}
                />
                <small>{habit.unit}</small>
              </label>
              <button type="button" onClick={() => incrementEntry(habit.id, dateKey, habit.increment)} aria-label={`Add ${habit.increment} ${habit.unit}`}>
                <Plus aria-hidden="true" />
              </button>
            </div>
          )}
          <label className="entry-note">
            <span>Note</span>
            <textarea
              value={entry?.note ?? ''}
              onChange={(event) => setEntryNote(habit.id, dateKey, event.target.value)}
              placeholder="Add a note"
              rows={2}
            />
          </label>
          <div className="habit-row-detail-actions">
            <button type="button" className="quiet-action" onClick={() => toggleSkip(habit.id, dateKey)}>
              <SkipForward aria-hidden="true" />
              <span>{entry?.skipped ? 'Undo skip' : 'Skip this day'}</span>
            </button>
            <button type="button" className="quiet-action" onClick={() => openHabitDetail(habit)}>
              <ChevronRight aria-hidden="true" />
              <span>History</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function TaskCard({ item, lists, inList = false, points }: { item: TodayTask; lists: Lists; inList?: boolean; points?: number }) {
  const { task, list, done } = item;
  const popped = usePop(done);

  return (
    <article
      className={`habit-row task-card${inList ? ' is-compact' : ''}${done ? ' is-complete' : ''}${popped ? ' just-completed' : ''}`}
      style={listStyle(list)}
    >
      <button
        type="button"
        className="habit-row-main"
        onClick={() => lists.openDialog({ type: 'task', taskId: task.id })}
        aria-haspopup="dialog"
      >
        {!inList && <span className="habit-badge is-task"><ListTodo aria-hidden="true" /></span>}
        <span className="habit-row-copy">
          <span className="habit-row-title">
            <strong className="task-name">{taskName(task)}</strong>
            {points !== undefined && !done && <em className="points-chip">+{points}</em>}
          </span>
          <TaskDetails task={task} done={done} list={inList ? undefined : list} />
        </span>
      </button>
      <TaskTimerButton task={task} done={done} lists={lists} />
      <TaskCheck
        task={task}
        done={done}
        onToggle={() => {
          if (!done) buzz();
          lists.toggleTask(task.id);
        }}
      />
    </article>
  );
}

function SectionHeading({ children, now = false, done, total, onAdd, addLabel, slot }: {
  children: ReactNode;
  now?: boolean;
  done: number;
  total: number;
  onAdd?: () => void;
  addLabel?: string;
  /** A part of the day gets its icon and a bar of how much of it is done. */
  slot?: TimeSlot;
}) {
  const Icon = slot ? SLOT_ICONS[slot] : null;
  const cleared = total > 0 && done >= total;
  return (
    <div className={`slot-label${now ? ' is-now' : ''}${cleared ? ' is-cleared' : ''}${slot ? ` is-${slot}` : ''}`}>
      {Icon && <span className="slot-icon" aria-hidden="true"><Icon /></span>}
      <h2>{children}</h2>
      {now && <span className="slot-now">now</span>}
      {slot && total > 0 ? (
        <span className="slot-bar" aria-hidden="true"><b style={{ width: `${Math.round((done / total) * 100)}%` }} /></span>
      ) : (
        <i aria-hidden="true" />
      )}
      {total > 0 && <small>{cleared && slot ? <><Check aria-hidden="true" /> {done} of {total}</> : `${done} of ${total}`}</small>}
      {onAdd && (
        <button type="button" className="slot-add" onClick={onAdd} aria-label={addLabel} title={addLabel}>
          <Plus aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** A habit from its name. The icon and color update as the name is typed. */
function AddHabit({ slot, taken, onAdd, onTask, onMore, onClose }: {
  slot: TimeSlot;
  taken: ReadonlySet<ReturnType<typeof glyphOf>>;
  onAdd: (name: string) => void;
  onTask: (name: string) => void;
  onMore: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const look = suggestLook(name || SLOT_LABELS[slot], slot, taken);
  const label = `Add a habit to ${SLOT_LABELS[slot]}`;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function add() {
    const value = name.trim();
    if (!value) return;
    onAdd(value);
    setName('');
  }

  return (
    <form
      className="add-habit"
      style={{ '--habit-color': themeHabitColor(look.color) } as CSSProperties}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <span className="habit-badge" aria-hidden="true"><HabitGlyph icon={look.glyph} /></span>
      <input
        ref={inputRef}
        value={name}
        placeholder={label}
        aria-label={label}
        maxLength={120}
        enterKeyHint="done"
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      <div className="add-habit-actions">
        <button type="submit" className="button button-primary" disabled={!name.trim()} onMouseDown={(event) => event.preventDefault()}>
          <Plus aria-hidden="true" /> Habit
        </button>
        <button type="button" className="quiet-action" disabled={!name.trim()} onClick={() => { onTask(name.trim()); setName(''); inputRef.current?.focus(); }}>
          Task instead
        </button>
        <button type="button" className="quiet-action" onClick={() => onMore(name.trim())} aria-label="More options for this habit" title="More options">
          <Settings2 aria-hidden="true" />
        </button>
        <button type="button" className="quiet-action" onClick={onClose}>Done</button>
      </div>
    </form>
  );
}

export function TodayView({
  state,
  habits,
  date,
  setDate,
  todayKey,
  lists,
  hasHabits,
  onManageHabits,
  onAddHabit,
  openHabitDetail,
  momentum,
  points,
  onSavePoints,
  routineGroups,
  onMoveRoutine,
  onQuickHabit,
  ...actions
}: TodayViewProps) {
  // The section with an open "Add" row: a part of the day, or a list id.
  const [adding, setAdding] = useState<string | null>(null);
  // The habits that are open for editing, and whether each was below the open ones by then.
  const [expanded, setExpanded] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [todayFilter, setTodayFilter] = useState<'all' | 'left' | 'due'>('all');
  const [pointsOpen, setPointsOpen] = useState(false);
  const [routineLater, setRoutineLater] = useState(false);
  const nowSlot = useCurrentDaypart();
  const now = useNow();
  const dateKey = toDateKey(date);
  const today = fromDateKey(todayKey);
  const dateIsToday = dateKey === todayKey;
  const eligible = habits.filter((habit) => isHabitScheduledOn(habit, date));
  const snapshot = getDaySnapshot(state, date, habits);
  const activeStats = useMemo(
    () => habits.map((habit) => ({ habit, stats: getHabitStats(habit, state, date) })),
    [habits, state, date],
  );
  const streakByHabit = new Map(activeStats.map(({ habit, stats }) => [habit.id, stats.currentStreak]));
  const tasks = useMemo(
    () => (dateIsToday ? getTodayTasks(lists.state, todayKey) : null),
    [lists.state, todayKey, dateIsToday],
  );
  const finishedTasks = useMemo(
    () => (dateIsToday ? [] : getTasksFinishedOn(lists.state, dateKey)),
    [lists.state, dateKey, dateIsToday],
  );
  const stripDays = getWeekDays(date, state.profile.weekStartsOn);
  const swipe = useSwipeNavigation(
    () => setDate(addDays(date, -1)),
    dateIsToday ? undefined : () => setDate(addDays(date, 1)),
  );
  const celebrations = useCelebrations(dateIsToday ? momentum.today : null, points.on, momentum.streak, momentum.level.level);
  const takenGlyphs = useMemo(
    () => new Set(state.habits.filter((habit) => !habit.archivedAt).map(glyphOf)),
    [state.habits],
  );

  useEffect(() => {
    setAdding(null);
    setExpanded(new Map());
    setTodayFilter('all');
  }, [dateKey]);

  function isSkipped(habit: Habit) {
    return Boolean(getEntry(state, habit.id, date)?.skipped);
  }

  function isFinished(habit: Habit) {
    if (getHabitDayAttention(habit, date, state) !== 'satisfied' || isSkipped(habit)) return false;
    return habit.period === 'day' || habit.direction === 'atMost' || getHabitPeriodProgress(habit, date, state).complete;
  }

  const shownTasks = tasks
    ? [...Object.values(tasks.slots).flat(), ...tasks.lists.flatMap((group) => group.tasks)]
    : finishedTasks;
  const dueTasks = useMemo(() => {
    if (!tasks) return [];
    const priorityRank = { high: 0, medium: 1, low: 2 } as const;
    return shownTasks
      .filter((item) => !item.done && item.task.due && item.task.due <= todayKey)
      .sort((a, b) => (a.task.due ?? '').localeCompare(b.task.due ?? '')
        || (priorityRank[a.task.priority ?? 'low'] - priorityRank[b.task.priority ?? 'low']));
  }, [tasks, shownTasks, todayKey]);
  const hasOverdue = dueTasks.some((item) => (item.task.due ?? '') < todayKey);
  const activeFilter: 'all' | 'left' | 'due' = todayFilter === 'due' && (!dateIsToday || !dueTasks.length) ? 'all' : todayFilter;
  const settled = useSettled([
    ...eligible.filter((habit) => isFinished(habit) || isSkipped(habit)).map((habit) => habit.id),
    ...shownTasks.filter((item) => item.done).map((item) => item.task.id),
  ], dateKey);

  /** Finished rows go to the bottom of their section. One that is open for editing stays where it is. */
  function isBelow(id: string) {
    return expanded.get(id) ?? settled.has(id);
  }

  function toggleExpanded(id: string) {
    const next = new Map(expanded);
    if (!next.delete(id)) next.set(id, settled.has(id));
    setExpanded(next);
  }

  const dailyHabits = eligible.filter((habit) => habit.period === 'day');
  const flexibleHabits = eligible.filter((habit) => habit.period !== 'day');
  const habitsLeft = eligible.filter((habit) => getHabitDayAttention(habit, date, state) === 'open').length;
  const habitsDone = eligible.filter(isFinished).length;
  const left = habitsLeft + (tasks?.left ?? 0);
  const done = habitsDone + (tasks?.done ?? finishedTasks.length);
  const taskTotal = tasks ? tasks.done + tasks.left : 0;
  const ringTotal = snapshot.scheduled + taskTotal;
  const ringScore = ringTotal > 0
    ? (snapshot.score * snapshot.scheduled + (tasks?.done ?? 0)) / ringTotal
    : habitsLeft === 0 && habitsDone > 0 ? 1 : 0;
  const isEmpty = eligible.length === 0 && taskTotal === 0 && finishedTasks.length === 0;
  const showHud = dateIsToday && momentum.today.total > 0;
  const showPoints = points.on && dateIsToday;

  function renderHabit(habit: Habit) {
    return (
      <HabitRow
        key={`habit-${habit.id}-${dateKey}`}
        habit={habit}
        date={date}
        state={state}
        streak={streakByHabit.get(habit.id) ?? 0}
        points={showPoints ? habitPointValue(habit) : undefined}
        settled={getHabitDayAttention(habit, date, state) === 'satisfied'}
        expanded={expanded.has(habit.id)}
        onExpand={() => toggleExpanded(habit.id)}
        openHabitDetail={openHabitDetail}
        {...actions}
      />
    );
  }

  /** Habits, then tasks, with the finished ones of both at the bottom. */
  function renderRows(sectionHabits: Habit[], sectionTasks: TodayTask[] = [], inList = false) {
    const visibleHabits = activeFilter === 'left'
      ? sectionHabits.filter((habit) => getHabitDayAttention(habit, date, state) === 'open')
      : sectionHabits;
    const visibleTasks = activeFilter === 'left'
      ? sectionTasks.filter((item) => !item.done)
      : sectionTasks;
    const rows = [
      ...visibleHabits.map((habit) => ({ id: habit.id, row: renderHabit(habit) })),
      ...visibleTasks.map((item) => ({
        id: item.task.id,
        row: <TaskCard item={item} lists={lists} inList={inList} points={showPoints ? taskPointValue(item.task) : undefined} key={item.task.id} />,
      })),
    ];
    return finishedLast(rows, ({ id }) => isBelow(id)).map(({ row }) => row);
  }

  async function copySummary() {
    const text = buildDailySummary(state, lists.state, date, todayKey);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      lists.showToast(dateIsToday ? 'Copied today’s summary' : 'Copied day summary');
    } catch {
      lists.showToast('Couldn’t copy to clipboard here');
    }
  }

  function pasteLines(text: string, listId?: string) {
    setAdding(null);
    lists.openDialog({ type: 'paste', text, listId });
  }

  function quickHabit(name: string, slot: TimeSlot) {
    const look = suggestLook(name, slot, takenGlyphs);
    onQuickHabit(createHabit({ name, timeSlot: slot, startDate: todayKey, ...lookFields(look) }));
  }

  /** What to do next: the first open habit or task in this part of the day, else in a later one. */
  const nextUp = useMemo(() => {
    if (!dateIsToday || left < 2) return null;
    const order: TimeSlot[] = [nowSlot, ...TIME_SLOTS.filter((slot) => slot !== nowSlot && TIME_SLOTS.indexOf(slot) > TIME_SLOTS.indexOf(nowSlot)), 'anytime'];
    for (const slot of [...new Set(order)]) {
      const habit = dailyHabits.find((candidate) => candidate.timeSlot === slot && getHabitDayAttention(candidate, date, state) === 'open');
      if (habit) return { habit } as const;
      const daypart = slot === 'anytime' ? undefined : slot;
      const task = daypart ? tasks?.slots[daypart].find((item) => !item.done) : undefined;
      if (task) return { task } as const;
    }
    const earlier = dailyHabits.find((candidate) => getHabitDayAttention(candidate, date, state) === 'open');
    if (earlier) return { habit: earlier } as const;
    const anyTask = shownTasks.find((item) => !item.done);
    return anyTask ? ({ task: anyTask } as const) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateIsToday, left, nowSlot, dailyHabits, tasks, state, date]);

  function renderSlot(slot: TimeSlot) {
    const daypart: Daypart | undefined = slot === 'anytime' ? undefined : slot;
    const slotHabits = dailyHabits.filter((habit) => habit.timeSlot === slot);
    const slotTasks = (daypart && tasks?.slots[daypart]) ?? [];
    const shownSlotHabits = activeFilter === 'left'
      ? slotHabits.filter((habit) => getHabitDayAttention(habit, date, state) === 'open')
      : slotHabits;
    const shownSlotTasks = activeFilter === 'left'
      ? slotTasks.filter((item) => !item.done)
      : slotTasks;
    // Today always shows its three parts while unfiltered, so there is a place to add to each of them.
    const canAdd = dateIsToday && daypart !== undefined;
    if (!shownSlotHabits.length && !shownSlotTasks.length && (!canAdd || activeFilter !== 'all')) return null;
    return (
      <section className="checkin-section" key={slot}>
        <SectionHeading
          slot={slot}
          now={dateIsToday && slot === nowSlot}
          done={slotHabits.filter(isFinished).length + slotTasks.filter((item) => item.done).length}
          total={slotHabits.filter((habit) => !isSkipped(habit)).length + slotTasks.length}
          onAdd={canAdd ? () => setAdding(slot) : undefined}
          addLabel={`Add a habit to ${SLOT_LABELS[slot]}`}
        >
          {SLOT_LABELS[slot]}
        </SectionHeading>
        <div className="habit-row-list">
          {renderRows(slotHabits, slotTasks)}
          {adding === slot && (
            <AddHabit
              slot={slot}
              taken={takenGlyphs}
              onAdd={(name) => quickHabit(name, slot)}
              onTask={(title) => lists.addTask(title, { daypart })}
              onMore={(name) => {
                setAdding(null);
                const look = suggestLook(name, slot, takenGlyphs);
                onAddHabit(createHabit({ name, timeSlot: slot, startDate: todayKey, ...lookFields(look) }));
              }}
              onClose={() => setAdding(null)}
            />
          )}
        </div>
      </section>
    );
  }

  function renderNextUp() {
    if (!nextUp) return null;
    if ('habit' in nextUp && nextUp.habit) {
      const { habit } = nextUp;
      const slotName = habit.timeSlot === 'anytime' ? 'anytime' : SLOT_LABELS[habit.timeSlot].toLowerCase();
      return (
        <section className="next-up" style={habitStyle(habit)} aria-label="Next up">
          <span className="next-up-badge" aria-hidden="true"><HabitGlyph icon={glyphOf(habit)} /></span>
          <div className="next-up-copy">
            <span className="next-up-label">Next up, {slotName}</span>
            <strong>{habit.name}</strong>
            <small>{habit.metric === 'check' ? habit.category : `${habit.direction === 'atMost' ? '≤ ' : ''}${formatValue(habit.target, habit)} today`}{showPoints ? `, +${habitPointValue(habit)} points` : ''}</small>
          </div>
          <div className="next-up-actions">
            {habit.metric === 'check' ? (
              <button type="button" className="button next-up-done" onClick={() => { buzz(); actions.toggleCheck(habit.id, dateKey); }}>
                <Check aria-hidden="true" /> Done
              </button>
            ) : (
              <button type="button" className="button next-up-done" onClick={() => { buzz(); actions.incrementEntry(habit.id, dateKey, habit.increment); }}>
                <Plus aria-hidden="true" /> {formatNumber(habit.increment)} {habit.unit}
              </button>
            )}
          </div>
        </section>
      );
    }
    const item = nextUp.task;
    if (!item) return null;
    return (
      <section className="next-up" style={listStyle(item.list)} aria-label="Next up">
        <span className="next-up-badge" aria-hidden="true"><ListTodo /></span>
        <div className="next-up-copy">
          <span className="next-up-label">Next up{item.task.daypart ? `, ${SLOT_LABELS[item.task.daypart].toLowerCase()}` : ''}</span>
          <strong>{taskName(item.task)}</strong>
          <small>{item.list?.title ?? 'Task'}{showPoints ? `, +${taskPointValue(item.task)} points` : ''}</small>
        </div>
        <div className="next-up-actions">
          <TaskTimerButton task={item.task} done={false} lists={lists} />
          <button type="button" className="button next-up-done" onClick={() => { buzz(); lists.toggleTask(item.task.id); }}>
            <Check aria-hidden="true" /> Done
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="view-shell today-view" {...swipe} onClickCapture={celebrations.onClickCapture}>
      <ViewHeader
        title={dateIsToday ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'long' })}
        sub={isEmpty
          ? formatFullDate(date)
          : `${formatFullDate(date)}. ${left} left, ${done} done${snapshot.skipped ? `, ${snapshot.skipped} skipped` : ''}`}
      >
        {!isEmpty && !showHud && (
          <ProgressRing value={ringScore} size="small">
            <strong>{Math.round(ringScore * 100)}%</strong>
          </ProgressRing>
        )}
        <DateSwitcher
          compact
          label={dateIsToday ? 'Today' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          onPrevious={() => setDate(addDays(date, -1))}
          onNext={() => setDate(addDays(date, 1))}
          nextDisabled={dateIsToday}
          onToday={dateIsToday ? undefined : () => setDate(new Date())}
        />
      </ViewHeader>

      {showHud && <MomentumHud momentum={momentum} settings={points} now={now} onOpen={() => setPointsOpen(true)} />}

      {hasHabits && (
        <section className="week-strip" aria-label={`Week of ${stripDays[0].toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}>
          {stripDays.map((day) => {
            const daySnapshot = getDaySnapshot(state, day);
            const future = isAfterDate(day, today);
            const level = future || daySnapshot.scheduled === 0 ? 0 : getIntensityLevel(daySnapshot.score);
            const selected = isSameDate(day, date);
            const status = future ? undefined : momentum.statusByDay.get(toDateKey(day));
            const dayPoints = momentum.scoreByDay.get(toDateKey(day))?.xp ?? 0;
            const statusText = status === 'perfect'
              ? 'everything done'
              : status === 'met' ? 'goal met' : status === 'shielded' ? 'a shield kept the streak' : '';
            return (
              <button
                type="button"
                className={`week-strip-day${selected ? ' is-selected' : ''}${status ? ` is-${status}` : ''}`}
                key={toDateKey(day)}
                onClick={() => setDate(day)}
                disabled={future}
                aria-current={selected ? 'date' : undefined}
                aria-label={future
                  ? `${formatFullDate(day)}, upcoming`
                  : `${formatFullDate(day)}: ${daySnapshot.scheduled > 0 ? `${Math.round(daySnapshot.score * 100)} percent of habits` : 'rest day'}${statusText ? `, ${statusText}` : ''}${points.on && dayPoints ? `, ${dayPoints} points` : ''}`}
              >
                <span>{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <strong>{day.getDate()}</strong>
                <i className={`level-${level}`} aria-hidden="true" />
              </button>
            );
          })}
        </section>
      )}

      {dateIsToday && routineGroups.length > 0 && !routineLater && (
        <RoutineMoveCard groups={routineGroups} onMove={onMoveRoutine} onLater={() => setRoutineLater(true)} />
      )}

      {renderNextUp()}

      {isEmpty && !dateIsToday && (
        <EmptyState
          icon={<CheckCircle2 aria-hidden="true" />}
          title="Nothing due"
          copy="None of your habits are scheduled for this day."
          action={<button type="button" className="button button-secondary" onClick={onManageHabits}>Your habits</button>}
        />
      )}

      {left === 0 && done > 0 && activeFilter === 'all' && (
        <div className="day-complete" role="status">
          <CheckCircle2 aria-hidden="true" />
          <strong>{dateIsToday ? 'All done for today' : 'All done'}</strong>
        </div>
      )}

      {!isEmpty && (
        <div className="today-controls" role="toolbar" aria-label="Today view controls">
          <div className="filter-pills" role="group" aria-label="Filter items">
            <button
              type="button"
              className={activeFilter === 'all' ? 'filter-pill is-active' : 'filter-pill'}
              aria-pressed={activeFilter === 'all'}
              onClick={() => setTodayFilter('all')}
            >
              All
            </button>
            <button
              type="button"
              className={activeFilter === 'left' ? 'filter-pill is-active' : 'filter-pill'}
              aria-pressed={activeFilter === 'left'}
              onClick={() => setTodayFilter('left')}
            >
              Left <span>{left}</span>
            </button>
            {dateIsToday && dueTasks.length > 0 && (
              <button
                type="button"
                className={`filter-pill${hasOverdue ? ' is-overdue' : ''}${activeFilter === 'due' ? ' is-active' : ''}`}
                aria-pressed={activeFilter === 'due'}
                onClick={() => setTodayFilter('due')}
              >
                {hasOverdue ? 'Due & overdue' : 'Due today'} <span>{dueTasks.length}</span>
              </button>
            )}
          </div>
          <button type="button" className="quiet-action copy-summary-btn" onClick={() => void copySummary()}>
            <ClipboardCopy aria-hidden="true" />
            <span>Copy summary</span>
          </button>
        </div>
      )}

      {activeFilter === 'due' && (
        <section className="checkin-section">
          <SectionHeading done={0} total={dueTasks.length}>
            {hasOverdue ? 'Due & overdue' : 'Due today'}
          </SectionHeading>
          <div className="habit-row-list">
            {dueTasks.map((item) => (
              <TaskCard item={item} lists={lists} points={showPoints ? taskPointValue(item.task) : undefined} key={item.task.id} />
            ))}
          </div>
        </section>
      )}

      {activeFilter !== 'due' && TIME_SLOTS.map(renderSlot)}

      {activeFilter !== 'due' && flexibleHabits.length > 0 && (activeFilter !== 'left' || flexibleHabits.some((habit) => getHabitDayAttention(habit, date, state) === 'open')) && (
        <section className="checkin-section">
          <SectionHeading
            done={flexibleHabits.filter(isFinished).length}
            total={flexibleHabits.filter((habit) => !isSkipped(habit)).length}
          >
            This week or month
          </SectionHeading>
          <div className="habit-row-list">
            {renderRows(flexibleHabits)}
          </div>
        </section>
      )}

      {activeFilter === 'left' && left === 0 && done > 0 && (
        <div className="day-complete" role="status">
          <CheckCircle2 aria-hidden="true" />
          <strong>Nothing left {dateIsToday ? 'for today' : 'on this day'}</strong>
        </div>
      )}

      {activeFilter === 'all' && finishedTasks.length > 0 && (
        <section className="checkin-section">
          <SectionHeading done={finishedTasks.length} total={finishedTasks.length}>Finished tasks</SectionHeading>
          <div className="habit-row-list">
            {renderRows([], finishedTasks)}
          </div>
        </section>
      )}

      {activeFilter !== 'due' && tasks && tasks.lists.length > 0 && (
        <div className="today-lists">
          {tasks.lists.map(({ list, tasks: items }) => {
            const shownListItems = activeFilter === 'left' ? items.filter((item) => !item.done) : items;
            if (activeFilter === 'left' && !shownListItems.length) return null;
            return (
              <section className="checkin-section" style={listStyle(list)} key={list.id}>
                <SectionHeading
                  done={items.filter((item) => item.done).length}
                  total={items.length}
                  onAdd={() => {
                    if (list.collapsed) lists.updateList(list.id, { collapsed: false });
                    setAdding(list.id);
                  }}
                  addLabel={`Add a task to ${list.title}`}
                >
                  <button
                    type="button"
                    className="list-toggle"
                    onClick={() => lists.updateList(list.id, { collapsed: !list.collapsed })}
                    aria-expanded={!list.collapsed}
                  >
                    <i className="list-dot" aria-hidden="true" />
                    {list.title}
                    <ChevronDown aria-hidden="true" />
                  </button>
                </SectionHeading>
                {!list.collapsed && (
                  <div className="habit-row-list">
                    {renderRows([], items, true)}
                    {adding === list.id && (
                      <AddTask
                        label={`Add to ${list.title}`}
                        onAdd={(title) => lists.addTask(title, { listId: list.id })}
                        onPasteLines={(text) => pasteLines(text, list.id)}
                        onClose={() => setAdding(null)}
                      />
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {dateIsToday && (
        <div className="today-add">
          <AddTask label="Add a task" onAdd={(title) => lists.addTask(title)} onPasteLines={pasteLines} />
          <button type="button" className="button button-secondary" onClick={() => pasteLines('')}>
            <ClipboardPaste aria-hidden="true" /> Paste a list
          </button>
        </div>
      )}

      {dateIsToday && !hasHabits && (
        <section className="quick-start-section">
          <div className="profile-section-heading">
            <h2>Start a habit</h2>
            <p>Check it off here each day. Your streaks, points and history build up as you go.</p>
          </div>
          <div className="quick-start-grid">
            {QUICK_STARTS.map((template) => (
              <button type="button" key={template.label} onClick={() => onAddHabit(createHabit(template.habit))} style={{ '--habit-color': themeHabitColor(template.habit.color ?? '#b8f35b') } as CSSProperties}>
                <span className="quick-start-icon"><HabitGlyph icon={template.habit.icon ?? 'activity'} /></span>
                <span><strong>{template.label}</strong><small>{template.copy}</small></span>
                <Plus aria-hidden="true" />
              </button>
            ))}
          </div>
          <button type="button" className="button button-secondary start-own" onClick={() => onAddHabit(createHabit())}>
            <Plus aria-hidden="true" /> Make your own
          </button>
        </section>
      )}

      {pointsOpen && (
        <PointsDialog momentum={momentum} settings={points} onSave={onSavePoints} onClose={() => setPointsOpen(false)} />
      )}
      <CelebrationLayer bursts={celebrations.bursts} />
    </div>
  );
}
