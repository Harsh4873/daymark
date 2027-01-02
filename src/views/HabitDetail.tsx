import { Edit3, Flame, Medal, X } from 'lucide-react';
import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  addDays,
  formatCompactDate,
  fromDateKey,
  getRollingHeatmapDays,
  groupDaysByMonth,
  isAfterDate,
  toDateKey,
} from '../dates';
import {
  STREAK_MILESTONES,
  describeHabitHeatCell,
  formatNumber,
  formatValue,
  getHabitPeriodProgress,
  getHabitRecentComparison,
  getHabitStats,
  getHabitStrength,
  getIntensityLevel,
  goalLabel,
  hasLoggedValue,
  isHabitScheduledOn,
  nextMilestone,
  scheduleLabel,
} from '../metrics';
import type { Habit, TrackerState } from '../model';
import { HabitBadge, habitStyle, themeHabitColor, useBackdropDismiss, useModalDialog } from '../ui';

type HeatStyle = CSSProperties & { '--heat-color': string };

interface HabitDetailProps {
  habit: Habit;
  state: TrackerState;
  onClose: () => void;
  onEdit: () => void;
  openDay: (date: Date) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function HabitDetail({ habit, state, onClose, onEdit, openDay }: HabitDetailProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const dismissBackdrop = useBackdropDismiss(onClose);
  useModalDialog(dialogRef, onClose);

  const todayKey = toDateKey(new Date());
  const today = fromDateKey(todayKey);
  const stats = useMemo(() => getHabitStats(habit, state, today), [habit, state, todayKey]);
  const strength = useMemo(() => getHabitStrength(habit, state, today), [habit, state, todayKey]);
  const strengthMonthAgo = useMemo(
    () => getHabitStrength(habit, state, addDays(today, -30)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [habit, state, todayKey],
  );
  const recent = useMemo(
    () => getHabitRecentComparison(habit, state, today, 30),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [habit, state, todayKey],
  );
  const strengthDelta = Math.round((strength - strengthMonthAgo) * 100);

  const days = useMemo(
    () => getRollingHeatmapDays(today, state.profile.weekStartsOn),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.profile.weekStartsOn, todayKey],
  );
  const monthRows = useMemo(() => groupDaysByMonth(days), [days]);

  const weekdayPattern = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    Object.entries(state.entries).forEach(([dateKey, entries]) => {
      const entry = entries[habit.id];
      if (!hasLoggedValue(entry)) return;
      if (habit.direction === 'atMost') {
        const day = fromDateKey(dateKey);
        const within = habit.period === 'day'
          ? entry!.value <= habit.target
          : getHabitPeriodProgress(habit, day, state).value <= habit.target;
        if (!within) return;
      } else if (entry!.value <= 0) {
        return;
      }
      counts[fromDateKey(dateKey).getDay()] += 1;
    });
    const max = Math.max(...counts, 1);
    const order = state.profile.weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    return order.map((weekday) => ({
      weekday,
      label: WEEKDAY_LABELS[weekday],
      count: counts[weekday],
      ratio: counts[weekday] / max,
    }));
  }, [state, habit]);

  const recentNotes = useMemo(() => {
    return Object.entries(state.entries)
      .map(([dateKey, entries]) => ({ dateKey, entry: entries[habit.id] }))
      .filter((item) => item.entry?.note?.trim())
      .sort((left, right) => right.dateKey.localeCompare(left.dateKey))
      .slice(0, 5);
  }, [state.entries, habit.id]);

  const upcoming = nextMilestone(stats.currentStreak);
  const [heatKey, setHeatKey] = useState<string | null>(null);
  const enabledHeatKeys = days
    .filter((day) => !isAfterDate(day, today) && isHabitScheduledOn(habit, day))
    .map((day) => toDateKey(day));
  const activeHeatKey = heatKey && enabledHeatKeys.includes(heatKey)
    ? heatKey
    : enabledHeatKeys[enabledHeatKeys.length - 1] ?? null;

  function heatEnabled(day: Date) {
    const key = toDateKey(day);
    const first = toDateKey(days[0]);
    const last = toDateKey(days[days.length - 1]);
    return key >= first && key <= last && !isAfterDate(day, today) && isHabitScheduledOn(habit, day);
  }

  function stepHeatDay(day: Date, key: string) {
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const direction = key === 'ArrowLeft' ? -1 : 1;
      let cursor = addDays(day, direction);
      for (let guard = 0; guard < 40; guard += 1) {
        if (toDateKey(cursor) < toDateKey(days[0]) || toDateKey(cursor) > toDateKey(days[days.length - 1])) return null;
        if (heatEnabled(cursor)) return cursor;
        cursor = addDays(cursor, direction);
      }
      return null;
    }
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
    const direction = key === 'ArrowUp' ? -1 : 1;
    for (let monthOffset = direction; Math.abs(monthOffset) <= 14; monthOffset += direction) {
      const month = new Date(day.getFullYear(), day.getMonth() + monthOffset, 1, 12);
      const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const cursor = new Date(month.getFullYear(), month.getMonth(), Math.min(day.getDate(), length), 12);
      if (heatEnabled(cursor)) return cursor;
      for (let delta = 1; delta < 7; delta += 1) {
        const earlier = addDays(cursor, -delta);
        if (earlier.getMonth() === cursor.getMonth() && heatEnabled(earlier)) return earlier;
        const later = addDays(cursor, delta);
        if (later.getMonth() === cursor.getMonth() && heatEnabled(later)) return later;
      }
    }
    return null;
  }

  function handleHeatKey(event: KeyboardEvent<HTMLButtonElement>, day: Date) {
    if (event.key === 'Enter') {
      event.preventDefault();
      openDay(day);
      return;
    }
    const target = stepHeatDay(day, event.key);
    if (!target) return;
    event.preventDefault();
    const key = toDateKey(target);
    setHeatKey(key);
    event.currentTarget
      .closest('.heatmap-month-wall')
      ?.querySelector<HTMLButtonElement>(`[data-heat-key="${key}"]`)
      ?.focus();
  }

  return createPortal(
    <div className="dialog-backdrop" role="presentation" {...dismissBackdrop}>
      <section
        ref={dialogRef}
        className="habit-dialog habit-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="habit-detail-title"
        style={{ ...habitStyle(habit), '--heat-color': themeHabitColor(habit.color) } as HeatStyle}
      >
        <header>
          <div className="habit-detail-identity">
            <HabitBadge habit={habit} />
            <div>
              <h2 id="habit-detail-title">{habit.name}</h2>
              <span>{habit.category}, {scheduleLabel(habit)}, {goalLabel(habit)}</span>
            </div>
          </div>
          <div className="habit-detail-header-actions">
            <button type="button" className="icon-button" onClick={onEdit} aria-label={`Edit ${habit.name}`}><Edit3 aria-hidden="true" /></button>
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close habit history"><X aria-hidden="true" /></button>
          </div>
        </header>

        <div className="habit-detail-body">
          <div className="detail-stat-grid">
            <div className="detail-stat detail-stat-accent">
              <span>Strength</span>
              <strong>{Math.round(strength * 100)}%</strong>
              <small className={strengthDelta >= 0 ? 'delta-up' : 'delta-down'}>{strengthDelta >= 0 ? '+' : ''}{strengthDelta} in 30 days</small>
            </div>
            <div className="detail-stat">
              <span>Current streak</span>
              <strong><Flame aria-hidden="true" /> {stats.currentStreak}</strong>
              <small>{habit.period}{stats.currentStreak === 1 ? '' : 's'}</small>
            </div>
            <div className="detail-stat">
              <span>Best streak</span>
              <strong>{stats.bestStreak}</strong>
              <small>{habit.period}{stats.bestStreak === 1 ? '' : 's'}</small>
            </div>
            <div className="detail-stat">
              <span>Goals met</span>
              <strong>{Math.round(stats.consistency * 100)}%</strong>
              <small>of {stats.periods} {habit.period}{stats.periods === 1 ? '' : 's'}</small>
            </div>
            <div className="detail-stat">
              <span>Last 30 days</span>
              <strong>{Math.round(recent.currentRatio * 100)}%</strong>
              <small className={recent.deltaPoints === null ? undefined : recent.deltaPoints >= 0 ? 'delta-up' : 'delta-down'}>
                {recent.deltaPoints === null
                  ? `${recent.currentMet} of ${recent.currentPeriods} met`
                  : `${recent.deltaPoints >= 0 ? '+' : ''}${recent.deltaPoints} pts vs prior 30`}
              </small>
            </div>
            <div className="detail-stat">
              <span>Total</span>
              <strong>{habit.metric === 'check' ? formatNumber(stats.total) : formatValue(stats.total, habit)}</strong>
              <small>since you started</small>
            </div>
          </div>

          <p className="strength-note">Strength counts recent days more, so one missed day doesn’t undo months of work.</p>

          <div className="milestone-row" aria-label="Streak milestones">
            {STREAK_MILESTONES.map((milestone) => (
              <span
                className={`milestone-chip${stats.bestStreak >= milestone ? ' is-reached' : ''}${stats.currentStreak >= milestone ? ' is-active' : ''}`}
                key={milestone}
              >
                <Medal aria-hidden="true" /> {milestone}
              </span>
            ))}
            {upcoming && <small>Next: {upcoming} {habit.period}s</small>}
          </div>

          <div className="detail-heatmap">
            <h3>Past year</h3>
            <div className="heatmap-month-wall" role="grid" aria-label={`${habit.name} past year`}>
              {monthRows.map((row) => (
                <div className="heatmap-month-row" role="row" key={row.key}>
                  <span className="heatmap-month-label" role="rowheader">{row.label}</span>
                  {row.days.map((day, index) => {
                    if (!day) return <i className="heat-void" key={index} aria-hidden="true" />;
                    const future = isAfterDate(day, today);
                    const mark = future
                      ? { ratio: 0, off: false, skipped: false }
                      : describeHabitHeatCell(habit, day, state);
                    const level = mark.ratio == null ? 0 : getIntensityLevel(mark.ratio);
                    const key = toDateKey(day);
                    const label = future
                      ? `${formatCompactDate(day)}, future day`
                      : mark.off
                        ? `${formatCompactDate(day)}, not due`
                        : mark.skipped
                          ? `${formatCompactDate(day)}, skipped`
                          : `${formatCompactDate(day)}: ${Math.round((mark.ratio ?? 0) * 100)}%`;
                    return (
                      <button
                        type="button"
                        role="gridcell"
                        className={`heat-cell level-${level}${future ? ' is-future' : ''}${mark.off ? ' is-off' : ''}${mark.skipped ? ' is-skipped has-skip' : ''}`}
                        data-heat-key={key}
                        key={key}
                        onClick={() => openDay(day)}
                        onKeyDown={(event) => handleHeatKey(event, day)}
                        disabled={future || mark.off}
                        tabIndex={key === activeHeatKey ? 0 : -1}
                        aria-label={label}
                        title={label}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="detail-weekdays">
            <h3>By weekday</h3>
            <div className="weekday-bars" role="img" aria-label={`Days logged by weekday: ${weekdayPattern.map((item) => `${item.label} ${item.count}`).join(', ')}`}>
              {weekdayPattern.map((item) => (
                <div className="weekday-bar" key={item.weekday}>
                  <i style={{ height: `${Math.max(4, Math.round(item.ratio * 100))}%` }} />
                  <strong>{item.count}</strong>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          {recentNotes.length > 0 && (
            <div className="detail-notes">
              <h3>Recent notes</h3>
              {recentNotes.map(({ dateKey, entry }) => (
                <button type="button" className="detail-note" key={dateKey} onClick={() => openDay(fromDateKey(dateKey))}>
                  <span>{formatCompactDate(fromDateKey(dateKey))}{hasLoggedValue(entry) ? `, ${formatValue(entry!.value, habit)}` : ''}</span>
                  <p>{entry!.note}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
