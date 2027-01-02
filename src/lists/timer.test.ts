import { describe, expect, it } from 'vitest';
import {
  FOCUS_MS,
  LONG_BREAK_MS,
  SHORT_BREAK_MS,
  elapsedMs,
  extendTimer,
  formatRemaining,
  isFinished,
  nextPhase,
  parseTimer,
  pauseTimer,
  remainingMs,
  resumeTimer,
  settleTimer,
  startTimer,
} from './timer';

const T0 = 1_700_000_000_000;
const MINUTE = 60_000;
const focus = () => startTimer('task-1', T0);

describe('counting down', () => {
  it('goes from the full length to zero and stops there', () => {
    expect(remainingMs(focus(), T0)).toBe(FOCUS_MS);
    expect(remainingMs(focus(), T0 + MINUTE)).toBe(FOCUS_MS - MINUTE);
    expect(remainingMs(focus(), T0 + FOCUS_MS + 5_000)).toBe(0);
    expect(isFinished(focus(), T0 + FOCUS_MS - 1)).toBe(false);
    expect(isFinished(focus(), T0 + FOCUS_MS)).toBe(true);
  });

  it('stands still while paused, however long that is', () => {
    const paused = pauseTimer(focus(), T0 + 10 * MINUTE);
    expect(elapsedMs(paused, T0 + 70 * MINUTE)).toBe(10 * MINUTE);
    const resumed = resumeTimer(paused, T0 + 70 * MINUTE);
    expect(elapsedMs(resumed, T0 + 75 * MINUTE)).toBe(15 * MINUTE);
    expect(pauseTimer(paused, T0 + 99 * MINUTE)).toBe(paused);
    expect(resumeTimer(resumed, T0 + 99 * MINUTE)).toBe(resumed);
  });

  it('can be made longer while it runs', () => {
    expect(remainingMs(extendTimer(focus(), 5 * MINUTE), T0 + MINUTE)).toBe(FOCUS_MS + 4 * MINUTE);
  });
});

describe('breaks', () => {
  it('come after focus, with a long one every fourth time', () => {
    expect([0, 1, 2, 3].map((streak) => nextPhase('focus', streak).phase)).toEqual([
      'short-break', 'short-break', 'short-break', 'long-break',
    ]);
    expect(nextPhase('short-break', 2)).toEqual({ phase: 'focus', focusStreak: 2 });
    expect(nextPhase('long-break', 4)).toEqual({ phase: 'focus', focusStreak: 0 });
  });

  it('start when the focus ended, even if the page was closed', () => {
    const now = T0 + FOCUS_MS + 30_000;
    const { timer, finishedTaskId } = settleTimer(focus(), now);
    expect(finishedTaskId).toBe('task-1');
    expect(timer).toMatchObject({ phase: 'short-break', startedAt: T0 + FOCUS_MS, focusStreak: 1 });
    expect(timer && remainingMs(timer, now)).toBe(SHORT_BREAK_MS - 30_000);
  });

  it('count the time before a pause once', () => {
    const paused = pauseTimer(focus(), T0 + 10 * MINUTE);
    const resumed = resumeTimer(paused, T0 + 60 * MINUTE);
    const endedAt = T0 + 60 * MINUTE + FOCUS_MS - 10 * MINUTE;
    expect(settleTimer(resumed, endedAt).timer?.startedAt).toBe(endedAt);
  });

  it('end on their own', () => {
    expect(settleTimer(focus(), T0 + FOCUS_MS + SHORT_BREAK_MS + 1)).toEqual({ timer: null, finishedTaskId: 'task-1' });
    const rest = startTimer('task-1', T0, 'short-break', 1);
    expect(settleTimer(rest, T0 + SHORT_BREAK_MS + 1)).toEqual({ timer: null, finishedTaskId: null });
    expect(settleTimer(rest, T0 + 1).timer).toBe(rest);
  });
});

describe('a saved timer', () => {
  it('opens again as it was', () => {
    expect(parseTimer(JSON.parse(JSON.stringify(focus())))).toEqual(focus());
  });

  it('is dropped when it makes no sense', () => {
    for (const bad of [
      null, 42, 'nope', { ...focus(), taskId: '' }, { ...focus(), phase: 'nap' }, { ...focus(), paused: 'yes' },
      { ...focus(), startedAt: Number.NaN }, { ...focus(), durationMs: -1 }, { ...focus(), durationMs: 0 }, { ...focus(), focusStreak: Infinity },
    ]) expect(parseTimer(bad)).toBeNull();
  });
});

describe('formatRemaining', () => {
  it('rounds up to whole seconds', () => {
    expect([FOCUS_MS, 6_100, 0, -500, LONG_BREAK_MS + 60 * MINUTE].map(formatRemaining)).toEqual([
      '25:00', '0:07', '0:00', '0:00', '1:15:00',
    ]);
  });
});
