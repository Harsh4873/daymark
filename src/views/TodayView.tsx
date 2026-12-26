import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Flame,
  ListTodo,
  Medal,
  Minus,
  Plus,
  SkipForward,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, formatFullDate, getWeekDays, isAfterDate, isSameDate, toDateKey } from '../dates';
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
import { HabitGlyph } from '../icons';
import { finishedLast } from '../lists/order';
import { getTasksFinishedOn, getTodayTasks, type TodayTask } from '../lists/today';
import type { Lists } from '../lists/useLists';
import type { Habit, TimeSlot, TrackerState } from '../model';
import { commitDraftAmount, type TrackerStore } from '../store';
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
} from '../ui';
import { AddTask } from './AddTask';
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

function TaskCard({ item, lists, inList = false }: { item: TodayTask; lists: Lists; inList?: boolean }) {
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
        {!inList && <span className="habit-badge"><ListTodo aria-hidden="true" /></span>}
        <span className="habit-row-copy">
          <strong className="task-name">{taskName(task)}</strong>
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

function SectionHeading({ children, now = false, done, total, onAdd, addLabel }: {
  children: ReactNode;
  now?: boolean;
  done: number;
  total: number;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div className={now ? 'slot-label is-now' : 'slot-label'}>
      <h2>{children}</h2>
      {now && <span>now</span>}
      <i aria-hidden="true" />
      {total > 0 && <small>{done} of {total}</small>}
      {onAdd && (
        <button type="button" className="slot-add" onClick={onAdd} aria-label={addLabel} title={addLabel}>
          <Plus aria-hidden="true" />
        </button>
      )}
    </div>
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
  ...actions
}: TodayViewProps) {
  // The section with an open "Add a task" row: a part of the day, or a list id.
  const [adding, setAdding] = useState<string | null>(null);
  // The habits that are open for editing, and whether each was below the open ones by then.
  const [expanded, setExpanded] = useState<ReadonlyMap<string, boolean>>(new Map());
  const nowSlot = useCurrentDaypart();
  const dateKey = toDateKey(date);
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

  useEffect(() => {
    setAdding(null);
    setExpanded(new Map());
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

  function renderHabit(habit: Habit) {
    return (
      <HabitRow
        key={`habit-${habit.id}-${dateKey}`}
        habit={habit}
        date={date}
        state={state}
        streak={streakByHabit.get(habit.id) ?? 0}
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
    const rows = [
      ...sectionHabits.map((habit) => ({ id: habit.id, row: renderHabit(habit) })),
      ...sectionTasks.map((item) => ({
        id: item.task.id,
        row: <TaskCard item={item} lists={lists} inList={inList} key={item.task.id} />,
      })),
    ];
    return finishedLast(rows, ({ id }) => isBelow(id)).map(({ row }) => row);
  }

  function pasteLines(text: string, listId?: string) {
    setAdding(null);
    lists.openDialog({ type: 'paste', text, listId });
  }

  function renderSlot(slot: TimeSlot) {
    const daypart: Daypart | undefined = slot === 'anytime' ? undefined : slot;
    const slotHabits = dailyHabits.filter((habit) => habit.timeSlot === slot);
    const slotTasks = (daypart && tasks?.slots[daypart]) ?? [];
    // Today always shows its three parts, so there is a place to add to each of them.
    const canAdd = dateIsToday && daypart !== undefined;
    if (!slotHabits.length && !slotTasks.length && !canAdd) return null;
    return (
      <section className="checkin-section" key={slot}>
        <SectionHeading
          now={dateIsToday && slot === nowSlot}
          done={slotHabits.filter(isFinished).length + slotTasks.filter((item) => item.done).length}
          total={slotHabits.filter((habit) => !isSkipped(habit)).length + slotTasks.length}
          onAdd={canAdd ? () => setAdding(slot) : undefined}
          addLabel={`Add a task to ${SLOT_LABELS[slot]}`}
        >
          {SLOT_LABELS[slot]}
        </SectionHeading>
        <div className="habit-row-list">
          {renderRows(slotHabits, slotTasks)}
          {adding === slot && (
            <AddTask
              label={`Add to ${SLOT_LABELS[slot]}`}
              onAdd={(title) => lists.addTask(title, { daypart })}
              onPasteLines={pasteLines}
              onClose={() => setAdding(null)}
            />
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="view-shell today-view" {...swipe}>
      <ViewHeader
        title={dateIsToday ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'long' })}
        sub={isEmpty
          ? formatFullDate(date)
          : `${formatFullDate(date)}. ${left} left, ${done} done${snapshot.skipped ? `, ${snapshot.skipped} skipped` : ''}`}
      >
        {!isEmpty && (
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

      {hasHabits && (
        <section className="week-strip" aria-label={`Week of ${stripDays[0].toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}>
          {stripDays.map((day) => {
            const daySnapshot = getDaySnapshot(state, day);
            const future = isAfterDate(day, new Date());
            const level = future || daySnapshot.scheduled === 0 ? 0 : getIntensityLevel(daySnapshot.score);
            const selected = isSameDate(day, date);
            return (
              <button
                type="button"
                className={selected ? 'week-strip-day is-selected' : 'week-strip-day'}
                key={toDateKey(day)}
                onClick={() => setDate(day)}
                disabled={future}
                aria-current={selected ? 'date' : undefined}
                aria-label={future
                  ? `${formatFullDate(day)}, upcoming`
                  : `${formatFullDate(day)}: ${daySnapshot.scheduled > 0 ? `${Math.round(daySnapshot.score * 100)} percent of habits` : 'rest day'}`}
              >
                <span>{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <strong>{day.getDate()}</strong>
                <i className={`level-${level}`} aria-hidden="true" />
              </button>
            );
          })}
        </section>
      )}

      {isEmpty && !dateIsToday && (
        <EmptyState
          icon={<CheckCircle2 aria-hidden="true" />}
          title="Nothing due"
          copy="None of your habits are scheduled for this day."
          action={<button type="button" className="button button-secondary" onClick={onManageHabits}>Your habits</button>}
        />
      )}

      {left === 0 && done > 0 && (
        <div className="day-complete" role="status">
          <CheckCircle2 aria-hidden="true" />
          <strong>{dateIsToday ? 'All done for today' : 'All done'}</strong>
        </div>
      )}

      {TIME_SLOTS.map(renderSlot)}

      {flexibleHabits.length > 0 && (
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

      {finishedTasks.length > 0 && (
        <section className="checkin-section">
          <SectionHeading done={finishedTasks.length} total={finishedTasks.length}>Finished tasks</SectionHeading>
          <div className="habit-row-list">
            {renderRows([], finishedTasks)}
          </div>
        </section>
      )}

      {tasks && tasks.lists.length > 0 && (
        <div className="today-lists">
          {tasks.lists.map(({ list, tasks: items }) => (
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
          ))}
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
            <p>Check it off here each day. Your streaks and history build up as you go.</p>
          </div>
          <div className="quick-start-grid">
            {QUICK_STARTS.map((template) => (
              <button type="button" key={template.label} onClick={() => onAddHabit(createHabit(template.habit))}>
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
    </div>
  );
}
