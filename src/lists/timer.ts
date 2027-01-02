export type TimerPhase = 'focus' | 'short-break' | 'long-break';

const MINUTE = 60_000;
export const FOCUS_MS = 25 * MINUTE;
export const SHORT_BREAK_MS = 5 * MINUTE;
export const LONG_BREAK_MS = 15 * MINUTE;
export const FOCUS_BEFORE_LONG_BREAK = 4;

const PHASE_MS: Record<TimerPhase, number> = {
  focus: FOCUS_MS,
  'short-break': SHORT_BREAK_MS,
  'long-break': LONG_BREAK_MS,
};

export const PHASE_LABELS: Record<TimerPhase, string> = {
  focus: 'Focus',
  'short-break': 'Short break',
  'long-break': 'Long break',
};

export interface RunningTimer {
  taskId: string;
  phase: TimerPhase;
  /** When this stretch began. A resume starts a new one. */
  startedAt: number;
  durationMs: number;
  /** Time used up before the last pause. */
  elapsedBeforePauseMs: number;
  paused: boolean;
  /** Focus timers finished since the last long break. */
  focusStreak: number;
}

export function startTimer(
  taskId: string,
  now: number,
  phase: TimerPhase = 'focus',
  focusStreak = 0,
  durationMs = PHASE_MS[phase],
): RunningTimer {
  return { taskId, phase, startedAt: now, durationMs, elapsedBeforePauseMs: 0, paused: false, focusStreak };
}

export function extendTimer(timer: RunningTimer, addMs: number): RunningTimer {
  return { ...timer, durationMs: timer.durationMs + addMs };
}

export function elapsedMs(timer: RunningTimer, now: number): number {
  return timer.paused ? timer.elapsedBeforePauseMs : timer.elapsedBeforePauseMs + (now - timer.startedAt);
}

export function remainingMs(timer: RunningTimer, now: number): number {
  return Math.max(0, timer.durationMs - elapsedMs(timer, now));
}

export function isFinished(timer: RunningTimer, now: number): boolean {
  return elapsedMs(timer, now) >= timer.durationMs;
}

export function pauseTimer(timer: RunningTimer, now: number): RunningTimer {
  return timer.paused ? timer : { ...timer, elapsedBeforePauseMs: elapsedMs(timer, now), paused: true };
}

export function resumeTimer(timer: RunningTimer, now: number): RunningTimer {
  return timer.paused ? { ...timer, startedAt: now, paused: false } : timer;
}

export function nextPhase(phase: TimerPhase, focusStreak: number): { phase: TimerPhase; focusStreak: number } {
  if (phase !== 'focus') return { phase: 'focus', focusStreak: phase === 'long-break' ? 0 : focusStreak };
  const streak = focusStreak + 1;
  return { phase: streak % FOCUS_BEFORE_LONG_BREAK === 0 ? 'long-break' : 'short-break', focusStreak: streak };
}

/**
 * Moves a finished timer on. Focus rolls into a break, counted from the moment
 * the focus ended, even if the page was closed at the time. A break just ends.
 */
export function settleTimer(timer: RunningTimer, now: number): { timer: RunningTimer | null; finishedTaskId: string | null } {
  if (!isFinished(timer, now)) return { timer, finishedTaskId: null };
  if (timer.phase !== 'focus') return { timer: null, finishedTaskId: null };
  const focusEndedAt = timer.startedAt + timer.durationMs - timer.elapsedBeforePauseMs;
  const next = nextPhase(timer.phase, timer.focusStreak);
  const rest = startTimer(timer.taskId, focusEndedAt, next.phase, next.focusStreak);
  return { timer: isFinished(rest, now) ? null : rest, finishedTaskId: timer.taskId };
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function parseTimer(value: unknown): RunningTimer | null {
  if (typeof value !== 'object' || value === null) return null;
  const { taskId, phase, startedAt, durationMs, elapsedBeforePauseMs, paused, focusStreak } = value as Record<string, unknown>;
  if (typeof taskId !== 'string' || !taskId || typeof paused !== 'boolean') return null;
  if (phase !== 'focus' && phase !== 'short-break' && phase !== 'long-break') return null;
  if (!isAmount(startedAt) || !isAmount(durationMs) || durationMs <= 0 || !isAmount(elapsedBeforePauseMs) || !isAmount(focusStreak)) return null;
  return { taskId, phase, startedAt, durationMs, elapsedBeforePauseMs, paused, focusStreak };
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}
