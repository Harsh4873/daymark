import { CalendarRange, ChevronLeft, ChevronRight, Flame, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  addDays,
  addYears,
  advanceRollingYear,
  formatCompactDate,
  formatDateRange,
  fromDateKey,
  getRollingHeatmapDays,
  groupDaysByMonth,
  isAfterDate,
  isSameDate,
  toDateKey,
} from '../dates';
import {
  describeHabitHeatCell,
  getDayContributionRatio,
  getDaySnapshot,
  getEntry,
  getHabitStats,
  getIntensityLevel,
  hasVisibleEntry,
  isHabitActiveOn,
} from '../metrics';
import type { Habit, TrackerState } from '../model';
import { EmptyState, HabitBadge, MetricCard, ViewHeader, habitStyle, themeHabitColor } from '../ui';
import { useMediaQuery } from '../useMediaQuery';
import { useSwipeNavigation } from '../useSwipe';

type HeatStyle = CSSProperties & { '--heat-color': string };

interface YearViewProps {
  state: TrackerState;
  habits: Habit[];
  date: Date;
  setDate: (date: Date) => void;
  openDay: (date: Date) => void;
  openHabitDetail: (habit: Habit) => void;
}

export function YearView({ state, habits, date, setDate, openDay, openHabitDetail }: YearViewProps) {
  const [filter, setFilter] = useState('all');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const heatmapScroll = useRef<HTMLDivElement>(null);
  const compact = useMediaQuery('(max-width: 800px)');
  const days = useMemo(
    () => getRollingHeatmapDays(date, state.profile.weekStartsOn),
    [date, state.profile.weekStartsOn],
  );
  const weeks = Array.from({ length: 53 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const monthRows = useMemo(() => groupDaysByMonth(days), [days]);
  const historicalHabits = habits.filter((habit) => days.some((day) => isHabitActiveOn(habit, day)));
  const categories = [...new Set(historicalHabits.map((habit) => habit.category))];
  const filteredHabits = filter === 'all'
    ? historicalHabits
    : filter.startsWith('category:')
      ? historicalHabits.filter((habit) => habit.category === filter.slice('category:'.length))
      : historicalHabits.filter((habit) => habit.id === filter.slice('habit:'.length));
  const heatColor = themeHabitColor(filteredHabits[0]?.color ?? '#b8f35b');
  const todayKey = toDateKey(new Date());
  const today = fromDateKey(todayKey);
  const nextAnchor = advanceRollingYear(date, today, state.profile.weekStartsOn);
  const swipe = useSwipeNavigation(
    () => setDate(addYears(date, -1)),
    nextAnchor ? () => {
      const next = advanceRollingYear(date, new Date(), state.profile.weekStartsOn);
      if (next) setDate(next);
    } : undefined,
  );

  useEffect(() => {
    const element = heatmapScroll.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [days]);

  useEffect(() => {
    const insideWindow = toDateKey(selectedDate) >= toDateKey(days[0]) && toDateKey(selectedDate) <= toDateKey(days[days.length - 1]);
    if (!insideWindow) setSelectedDate(isAfterDate(date, today) ? today : date);
  }, [date, days, selectedDate, todayKey]);

  function ratioForDay(day: Date) {
    if (!filteredHabits.length) return 0;
    if (filteredHabits.length === 1 && filter.startsWith('habit:')) {
      return describeHabitHeatCell(filteredHabits[0], day, state).ratio ?? 0;
    }
    return getDaySnapshot(state, day, filteredHabits).score;
  }

  function heatPaint(day: Date, future: boolean) {
    if (future) return { level: 0, off: false, skipped: false, hasSkip: false, ratio: 0, logged: 0 };
    const single = filteredHabits.length === 1 && filter.startsWith('habit:');
    if (single) {
      const mark = describeHabitHeatCell(filteredHabits[0], day, state);
      const snapshot = getDaySnapshot(state, day, filteredHabits);
      return {
        level: mark.ratio == null ? 0 : getIntensityLevel(mark.ratio),
        off: mark.off,
        skipped: mark.skipped,
        hasSkip: mark.skipped,
        ratio: mark.ratio ?? 0,
        logged: snapshot.logged,
      };
    }
    const snapshot = getDaySnapshot(state, day, filteredHabits);
    const rest = snapshot.scheduled === 0 && snapshot.skipped === 0;
    return {
      level: snapshot.scheduled > 0 ? getIntensityLevel(snapshot.score) : 0,
      off: rest,
      skipped: snapshot.skipped > 0 && snapshot.scheduled === 0,
      hasSkip: snapshot.skipped > 0,
      ratio: snapshot.score,
      logged: snapshot.logged,
    };
  }

  function heatLabel(day: Date, future: boolean, paint: ReturnType<typeof heatPaint>) {
    if (future) return `${formatCompactDate(day)}, future day`;
    if (paint.off) return `${formatCompactDate(day)}, nothing due`;
    if (paint.skipped && paint.logged === 0) return `${formatCompactDate(day)}, skipped`;
    return `${formatCompactDate(day)}: ${Math.round(paint.ratio * 100)}% of goals met`;
  }

  const elapsed = days.filter((day) => !isAfterDate(day, today));
  const dayData = elapsed.map((day) => ({ day, snapshot: getDaySnapshot(state, day, filteredHabits), ratio: ratioForDay(day) }));
  const activeDays = dayData.filter((item) => item.snapshot.logged > 0).length;
  const perfectDays = dayData.filter((item) => item.snapshot.scheduled > 0 && item.ratio >= 0.999).length;
  const scoredDays = dayData.filter((item) => item.snapshot.scheduled > 0);
  const average = scoredDays.length ? scoredDays.reduce((sum, item) => sum + item.ratio, 0) / scoredDays.length : 0;
  const habitStats = filteredHabits.map((habit) => ({ habit, stats: getHabitStats(habit, state, date) }));
  const strongest = [...habitStats].sort((left, right) => right.stats.consistency - left.stats.consistency)[0];
  const daysIn = { day: 1, week: 7, month: 30 } as const;
  const longest = [...habitStats]
    .filter((item) => item.stats.bestStreak > 0)
    .sort((left, right) => right.stats.bestStreak * daysIn[right.habit.period] - left.stats.bestStreak * daysIn[left.habit.period])[0];
  const selectedHabits = filteredHabits.filter((habit) => hasVisibleEntry(getEntry(state, habit.id, selectedDate)));
  const selectedSnapshot = getDaySnapshot(state, selectedDate, filteredHabits);
  const weekLabels = state.profile.weekStartsOn === 1
    ? ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']
    : ['Sun', '', 'Tue', '', 'Thu', '', 'Sat'];

  const monthLabels = weeks.map((week, index) => {
    const marker = week[3];
    const previous = index > 0 ? weeks[index - 1][3] : null;
    // A month with only a week or two on show has no room for its name.
    if (!previous && weeks[2] && weeks[2][3].getMonth() !== marker.getMonth()) return '';
    if (!previous || marker.getMonth() !== previous.getMonth()) {
      return marker.toLocaleDateString('en-US', { month: 'short' });
    }
    return '';
  });

  function handleCellKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Enter') {
      event.preventDefault();
      openDay(days[index]);
      return;
    }
    const offsets: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const row = index % 7;
    if ((event.key === 'ArrowUp' && row === 0) || (event.key === 'ArrowDown' && row === 6)) return;
    const target = index + offset;
    if (target < 0 || target >= days.length || isAfterDate(days[target], today)) return;
    setSelectedDate(days[target]);
    heatmapScroll.current?.querySelector<HTMLButtonElement>(`[data-heat-index="${target}"]`)?.focus();
  }

  function handleCompactCellKey(event: KeyboardEvent<HTMLButtonElement>, day: Date) {
    if (event.key === 'Enter') {
      event.preventDefault();
      openDay(day);
      return;
    }
    let target: Date | null = null;
    if (event.key === 'ArrowLeft') target = addDays(day, -1);
    else if (event.key === 'ArrowRight') target = addDays(day, 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      const month = new Date(day.getFullYear(), day.getMonth() + direction, 1, 12);
      const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      target = new Date(month.getFullYear(), month.getMonth(), Math.min(day.getDate(), lastDay), 12);
    }
    if (!target) return;
    event.preventDefault();
    const key = toDateKey(target);
    if (key < toDateKey(days[0]) || key > toDateKey(days[days.length - 1]) || isAfterDate(target, today)) return;
    setSelectedDate(target);
    event.currentTarget
      .closest('[data-heatmap-root]')
      ?.querySelector<HTMLButtonElement>(`[data-heat-key="${key}"]`)
      ?.focus();
  }

  return (
    <div className="view-shell review-view year-view" {...swipe}>
      <ViewHeader
        title="Year"
      />

      <div className="year-toolbar">
        <div className="year-range">
          <span>12 months</span>
          <strong>{formatDateRange(days[0], days[days.length - 1])}</strong>
        </div>
        <label className="filter-select">
          <span>Show</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">All habits</option>
            <optgroup label="Categories">
              {categories.map((category) => <option value={`category:${category}`} key={category}>{category}</option>)}
            </optgroup>
            <optgroup label="Individual habits">
              {historicalHabits.map((habit) => <option value={`habit:${habit.id}`} key={habit.id}>{habit.name}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="year-nav">
          <button type="button" onClick={() => setDate(addYears(date, -1))} aria-label="Previous twelve-month window"><ChevronLeft aria-hidden="true" /></button>
          <button type="button" onClick={() => setDate(new Date())} disabled={nextAnchor === null}>Now</button>
          <button type="button" onClick={() => {
            const next = advanceRollingYear(date, new Date(), state.profile.weekStartsOn);
            if (next) setDate(next);
          }} disabled={nextAnchor === null} aria-label="Next twelve-month window"><ChevronRight aria-hidden="true" /></button>
        </div>
      </div>

      <section className="metric-grid metric-grid-four" aria-label="Year summary">
        <MetricCard label="Average day" value={`${Math.round(average * 100)}%`} detail="of that day’s goals" accent />
        <MetricCard label="Active days" value={activeDays} detail={`${perfectDays} with every goal met`} />
        <MetricCard label="Best streak" value={longest ? `${longest.stats.bestStreak} ${longest.habit.period}${longest.stats.bestStreak === 1 ? '' : 's'}` : '0'} detail={longest?.habit.name ?? 'no streaks yet'} />
        <MetricCard label="Most consistent" value={strongest?.habit.name ?? '—'} detail={strongest ? `${Math.round(strongest.stats.consistency * 100)}% of goals met` : 'nothing logged yet'} />
      </section>

      <section className="panel heatmap-panel" style={{ '--heat-color': heatColor } as HeatStyle}>
        <div className="panel-heading heatmap-heading">
          <div>
            <h2>{filter === 'all' ? 'All habits' : filter.startsWith('category:') ? filter.slice(9) : filteredHabits[0]?.name ?? 'No selection'}</h2>
          </div>
          <div className="heatmap-legend" aria-label="Heatmap intensity legend">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((level) => <i className={`level-${level}`} key={level} />)}
            <span>More</span>
          </div>
        </div>

        {!filteredHabits.length ? (
          <EmptyState icon={<CalendarRange aria-hidden="true" />} title="No habits here" copy="Pick another category." />
        ) : compact ? (
          <div className="heatmap-month-wall" data-heatmap-root role="grid" aria-label="Habit consistency heatmap, one row per month">
            {monthRows.map((row) => (
              <div className="heatmap-month-row" role="row" key={row.key}>
                <span className="heatmap-month-label" role="rowheader">{row.label}</span>
                {row.days.map((day, index) => {
                  if (!day) return <i className="heat-void" key={index} aria-hidden="true" />;
                  const future = isAfterDate(day, today);
                  const paint = heatPaint(day, future);
                  const selected = isSameDate(day, selectedDate);
                  const label = heatLabel(day, future, paint);
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      className={`heat-cell level-${paint.level}${future ? ' is-future' : ''}${selected ? ' is-selected' : ''}${paint.off ? ' is-off' : ''}${paint.skipped ? ' is-skipped' : ''}${paint.hasSkip ? ' has-skip' : ''}`}
                      data-heat-key={toDateKey(day)}
                      key={toDateKey(day)}
                      onClick={() => setSelectedDate(day)}
                      onDoubleClick={() => openDay(day)}
                      onKeyDown={(event) => handleCompactCellKey(event, day)}
                      disabled={future}
                      tabIndex={selected ? 0 : -1}
                      aria-label={label}
                      aria-selected={selected}
                      title={label}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className="heatmap-shell">
            <div className="heatmap-weekdays" aria-hidden="true">
              {weekLabels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
            </div>
            <div className="heatmap-scroll" ref={heatmapScroll}>
              <div className="heatmap-months" aria-hidden="true">
                {monthLabels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
              </div>
              <div className="heatmap-grid" role="grid" aria-label="Habit consistency heatmap" aria-rowcount={7} aria-colcount={53}>
                {Array.from({ length: 7 }, (_, rowIndex) => (
                  <div className="heatmap-row" role="row" aria-rowindex={rowIndex + 1} key={rowIndex}>
                    {weeks.map((week, weekIndex) => {
                      const day = week[rowIndex];
                      const index = weekIndex * 7 + rowIndex;
                      const future = isAfterDate(day, today);
                      const paint = heatPaint(day, future);
                      const selected = isSameDate(day, selectedDate);
                      const label = heatLabel(day, future, paint);
                      return (
                        <button
                          type="button"
                          role="gridcell"
                          className={`heat-cell level-${paint.level}${future ? ' is-future' : ''}${selected ? ' is-selected' : ''}${paint.off ? ' is-off' : ''}${paint.skipped ? ' is-skipped' : ''}${paint.hasSkip ? ' has-skip' : ''}`}
                          data-heat-index={index}
                          key={toDateKey(day)}
                          onClick={() => setSelectedDate(day)}
                          onDoubleClick={() => openDay(day)}
                          onKeyDown={(event) => handleCellKey(event, index)}
                          disabled={future}
                          tabIndex={selected ? 0 : -1}
                          aria-label={label}
                          aria-selected={selected}
                          aria-colindex={weekIndex + 1}
                          title={label}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="heatmap-caption">
          <Info aria-hidden="true" />
          <p>{compact ? 'One row per month. Tap a square to see that day below.' : 'Click a square to see that day below.'}</p>
        </div>
      </section>

      <div className="year-detail-layout">
        <section className="panel day-detail-panel">
          <div className="panel-heading compact">
            <div>
              <h2>{selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
            </div>
            <button type="button" className="button button-secondary" onClick={() => openDay(selectedDate)} disabled={isAfterDate(selectedDate, today)}>Open day</button>
          </div>
          <div className="selected-day-score">
            <strong>{Math.round(selectedSnapshot.score * 100)}%</strong>
            <span>{selectedSnapshot.completed} of {selectedSnapshot.scheduled} {selectedSnapshot.scheduled === 1 ? 'goal' : 'goals'} met</span>
          </div>
          {selectedHabits.length ? (
            <div className="selected-day-list">
              {selectedHabits.map((habit) => {
                const entry = getEntry(state, habit.id, selectedDate)!;
                const ratio = getDayContributionRatio(habit, selectedDate, state) ?? 0;
                return (
                  <article key={habit.id} style={habitStyle(habit)}>
                    <HabitBadge habit={habit} />
                    <div><strong>{habit.name}</strong><small>{entry.skipped ? 'Skipped' : entry.hasValue === false ? 'Note only' : `${entry.value} ${habit.unit}`}</small></div>
                    <span>{entry.skipped || entry.hasValue === false ? '—' : `${Math.round(ratio * 100)}%`}</span>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="no-day-entries">No entries for this day.</p>
          )}
        </section>

        <section className="panel streak-board">
          <div className="panel-heading compact">
            <h2>Streaks</h2>
          </div>
          <div className="streak-list">
            {[...habitStats]
              .sort((left, right) => right.stats.consistency - left.stats.consistency)
              .slice(0, 5)
              .map(({ habit, stats }) => (
                <button type="button" key={habit.id} style={habitStyle(habit)} onClick={() => openHabitDetail(habit)} aria-label={`Open ${habit.name} history`}>
                  <HabitBadge habit={habit} />
                  <div><strong>{habit.name}</strong><small>{Math.round(stats.consistency * 100)}% of goals met</small></div>
                  <span className="streak-value"><strong>{stats.currentStreak}</strong><small>{habit.period}{stats.currentStreak === 1 ? '' : 's'}</small></span>
                </button>
              ))}
          </div>
        </section>
      </div>

    </div>
  );
}
