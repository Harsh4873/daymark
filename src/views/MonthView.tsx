import {
  addMonths,
  daysBetween,
  endOfMonth,
  formatMonthYear,
  getMonthGrid,
  isAfterDate,
  isSameDate,
  startOfMonth,
  toDateKey,
} from '../dates';
import {
  getDaySnapshot,
  getEntry,
  getHabitPeriodProgress,
  getIntensityLevel,
  hasVisibleEntry,
  isHabitActiveOn,
  isHabitScheduledOn,
} from '../metrics';
import type { Habit, TrackerState } from '../model';
import { DateSwitcher, HabitBadge, MetricCard, ProgressBar, ViewHeader, habitStyle, themeHabitColor } from '../ui';
import { useSwipeNavigation } from '../useSwipe';

interface MonthViewProps {
  state: TrackerState;
  habits: Habit[];
  date: Date;
  setDate: (date: Date) => void;
  openDay: (date: Date) => void;
}

function getMonthHabitResult(habit: Habit, days: Date[], state: TrackerState) {
  const periodMap = new Map<string, ReturnType<typeof getHabitPeriodProgress>>();
  days.forEach((day) => {
    if (isAfterDate(day, new Date()) || !isHabitScheduledOn(habit, day)) return;
    const progress = getHabitPeriodProgress(habit, day, state);
    periodMap.set(toDateKey(progress.start), progress);
  });
  const periods = [...periodMap.values()].filter((period) => !period.skipped && period.eligible);
  const ratio = periods.length ? periods.reduce((sum, item) => sum + item.ratio, 0) / periods.length : 0;
  const complete = periods.filter((item) => item.complete).length;
  return { ratio, complete, periods: periods.length };
}

export function MonthView({ state, habits, date, setDate, openDay }: MonthViewProps) {
  const monthStart = startOfMonth(date);
  const monthEnd = endOfMonth(date);
  const calendarDays = getMonthGrid(date, state.profile.weekStartsOn);
  const actualDays = daysBetween(monthStart, monthEnd).filter((day) => !isAfterDate(day, new Date()));
  const visibleHabits = habits.filter((habit) => actualDays.some((day) => isHabitActiveOn(habit, day)));
  const snapshots = actualDays.map((day) => ({ day, snapshot: getDaySnapshot(state, day, visibleHabits) }));
  const scoredSnapshots = snapshots.filter((item) => item.snapshot.scheduled > 0);
  const monthScore = scoredSnapshots.length
    ? scoredSnapshots.reduce((sum, item) => sum + item.snapshot.score, 0) / scoredSnapshots.length
    : 0;
  const activeDays = snapshots.filter((item) => item.snapshot.logged > 0).length;
  const perfectDays = snapshots.filter((item) => item.snapshot.scheduled > 0 && item.snapshot.score >= 0.999).length;
  const totalLogs = snapshots.reduce((sum, item) => sum + item.snapshot.logged, 0);
  const categories = [...new Set(visibleHabits.map((habit) => habit.category))];
  const currentMonth = date.getFullYear() === new Date().getFullYear() && date.getMonth() === new Date().getMonth();
  const weekLabels = state.profile.weekStartsOn === 1
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const swipe = useSwipeNavigation(
    () => setDate(addMonths(date, -1)),
    currentMonth ? undefined : () => setDate(addMonths(date, 1)),
  );

  const categoryRows = categories.map((category) => {
    const categoryHabits = visibleHabits.filter((habit) => habit.category === category);
    const values = actualDays
      .map((day) => getDaySnapshot(state, day, categoryHabits))
      .filter((snapshot) => snapshot.scheduled > 0)
      .map((snapshot) => snapshot.score);
    return {
      category,
      value: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
      color: themeHabitColor(categoryHabits[0]?.color ?? '#b8f35b'),
      count: categoryHabits.length,
    };
  }).sort((left, right) => right.value - left.value);

  return (
    <div className="view-shell review-view month-view" {...swipe}>
      <ViewHeader
        title="Month"
      >
        <DateSwitcher
          compact
          label={formatMonthYear(date)}
          onPrevious={() => setDate(addMonths(date, -1))}
          onNext={() => setDate(addMonths(date, 1))}
          nextDisabled={currentMonth}
          onToday={currentMonth ? undefined : () => setDate(new Date())}
        />
      </ViewHeader>

      <section className="metric-grid metric-grid-four" aria-label="Monthly summary">
        <MetricCard label="Average day" value={`${Math.round(monthScore * 100)}%`} detail="of that day’s goals" accent />
        <MetricCard label="Active days" value={activeDays} detail={`of ${actualDays.length} so far`} />
        <MetricCard label="Perfect days" value={perfectDays} detail="every goal met" />
        <MetricCard label="Check-ins" value={totalLogs} detail="this month" />
      </section>

      <div className="month-layout">
        <section className="panel month-calendar-panel">
          <div className="panel-heading compact">
            <h2>{formatMonthYear(date)}</h2>
          </div>

          <div className="month-week-labels" aria-hidden="true">
            {weekLabels.map((label) => <span key={label}>{label}</span>)}
          </div>
          <div className="month-calendar">
            {calendarDays.map((day) => {
              const outside = day.getMonth() !== date.getMonth();
              const future = isAfterDate(day, new Date());
              const dayHabits = outside ? habits : visibleHabits;
              const snapshot = getDaySnapshot(state, day, dayHabits);
              const started = dayHabits.some((habit) => habit.startDate <= toDateKey(day));
              const level = future || snapshot.scheduled === 0 ? 0 : getIntensityLevel(snapshot.score);
              const loggedHabits = dayHabits.filter((habit) => hasVisibleEntry(getEntry(state, habit.id, day))).slice(0, 4);
              const label = future
                ? `${day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}, upcoming`
                : `${day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}: ${snapshot.logged} logs, ${snapshot.scheduled ? `${Math.round(snapshot.score * 100)} percent day score` : 'rest day'}`;
              return (
                <button
                  type="button"
                  className={`month-day level-${level}${outside ? ' is-outside' : ''}${future ? ' is-future' : ''}${isSameDate(day, new Date()) ? ' is-today' : ''}`}
                  key={toDateKey(day)}
                  onClick={() => openDay(day)}
                  disabled={future}
                  aria-label={label}
                >
                  <span className="month-day-number">{day.getDate()}</span>
                  <span className="month-day-score">{future ? '' : snapshot.scheduled ? `${Math.round(snapshot.score * 100)}%` : started ? 'rest' : ''}</span>
                  <span className="month-day-dots" aria-hidden="true">
                    {loggedHabits.map((habit) => <i key={habit.id} style={{ background: themeHabitColor(habit.color) }} />)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="month-side-stack">
          <section className="panel category-panel">
            <div className="panel-heading compact">
              <h2>By category</h2>
            </div>
            <div className="category-list">
              {categoryRows.length === 0 ? (
                <p className="no-day-entries">No habits that month.</p>
              ) : categoryRows.map((row) => (
                <div className="category-row" key={row.category}>
                  <div><span><i style={{ background: row.color }} />{row.category}</span><strong>{Math.round(row.value * 100)}%</strong></div>
                  <ProgressBar value={row.value} color={row.color} label={`${row.category} monthly balance`} />
                  <small>{row.count} {row.count === 1 ? 'habit' : 'habits'}</small>
                </div>
              ))}
            </div>
          </section>

        </aside>
      </div>

      <section className="panel habit-month-panel">
        <div className="panel-heading compact">
          <h2>By habit</h2>
        </div>
        <div className="habit-month-list">
          {visibleHabits.length === 0 ? (
            <p className="no-day-entries">No habits that month.</p>
          ) : visibleHabits.map((habit) => {
            const result = getMonthHabitResult(habit, actualDays, state);
            return (
              <article key={habit.id} style={habitStyle(habit)}>
                <HabitBadge habit={habit} />
                <div className="habit-month-copy">
                  <span><strong>{habit.name}</strong><small>{habit.category}, {{ day: 'daily', week: 'weekly', month: 'monthly' }[habit.period]} goal</small></span>
                  <ProgressBar value={result.ratio} color={habit.color} label={`${habit.name} monthly goal completion`} />
                </div>
                <div className="habit-month-value">
                  <strong>{Math.round(result.ratio * 100)}%</strong>
                  <small>{result.complete} of {result.periods} {habit.period}{result.periods === 1 ? '' : 's'}</small>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
