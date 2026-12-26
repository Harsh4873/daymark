import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  extendTimer,
  formatRemaining,
  nextPhase,
  parseTimer,
  pauseTimer,
  remainingMs,
  resumeTimer,
  settleTimer,
  startTimer,
  type RunningTimer,
} from './timer';

export const TIMER_LOCAL_KEY = 'daymark-timer-v1';

function readSavedTimer(): RunningTimer | null {
  try {
    const saved = localStorage.getItem(TIMER_LOCAL_KEY);
    return saved ? parseTimer(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

function saveTimer(timer: RunningTimer | null) {
  try {
    if (timer) localStorage.setItem(TIMER_LOCAL_KEY, JSON.stringify(timer));
    else localStorage.removeItem(TIMER_LOCAL_KEY);
  } catch {
    // It keeps running until the page closes.
  }
}

export interface TaskTimer {
  timer: RunningTimer | null;
  remaining: number;
  start: (taskId: string, minutes: number) => void;
  toggle: () => void;
  extend: (minutes: number) => void;
  skip: () => void;
  stop: () => void;
}

/** One timer at a time. It carries on while the page is closed. `ready` is false until the lists have loaded. */
export function useTimer(onFinish: (taskId: string) => void, ready: boolean): TaskTimer {
  const [timer, setTimer] = useState<RunningTimer | null>(readSavedTimer);
  const [remaining, setRemaining] = useState(() => (timer ? remainingMs(timer, Date.now()) : 0));
  const timerRef = useRef(timer);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  // A break that ends leaves no timer, and the count toward a long break has to outlast it.
  const focusStreakRef = useRef(timer?.focusStreak ?? 0);

  const apply = useCallback((next: RunningTimer | null) => {
    const now = Date.now();
    const settled = next ? settleTimer(next, now) : { timer: null, finishedTaskId: null };
    if (settled.timer) focusStreakRef.current = settled.timer.focusStreak;
    else if (next?.phase === 'long-break') focusStreakRef.current = 0;
    else if (settled.finishedTaskId && next) focusStreakRef.current = nextPhase('focus', next.focusStreak).focusStreak;
    timerRef.current = settled.timer;
    saveTimer(settled.timer);
    setTimer(settled.timer);
    setRemaining(settled.timer ? remainingMs(settled.timer, now) : 0);
    if (settled.finishedTaskId) onFinishRef.current(settled.finishedTaskId);
  }, []);

  useEffect(() => {
    if (!ready || !timer || timer.paused) return;
    const tick = () => {
      if (timerRef.current !== timer) return;
      const left = remainingMs(timer, Date.now());
      if (left <= 0) apply(timer);
      else setRemaining(left);
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [ready, timer, apply]);

  const running = timer?.phase === 'focus' && remaining > 0;
  useEffect(() => {
    if (!running) return;
    const title = document.title;
    return () => {
      document.title = title;
    };
  }, [running]);
  useEffect(() => {
    if (running) document.title = formatRemaining(remaining);
  }, [running, remaining]);

  const actions = useMemo(() => ({
    start: (taskId: string, minutes: number) => {
      apply(startTimer(taskId, Date.now(), 'focus', focusStreakRef.current, minutes * 60_000));
    },
    toggle: () => {
      const current = timerRef.current;
      if (!current) return;
      const now = Date.now();
      apply(current.paused ? resumeTimer(current, now) : pauseTimer(current, now));
    },
    extend: (minutes: number) => {
      if (timerRef.current) apply(extendTimer(timerRef.current, minutes * 60_000));
    },
    skip: () => {
      const current = timerRef.current;
      if (!current) return;
      const next = nextPhase(current.phase, current.focusStreak);
      apply(startTimer(current.taskId, Date.now(), next.phase, next.focusStreak));
    },
    stop: () => apply(null),
  }), [apply]);

  return useMemo(() => ({ ...actions, timer, remaining }), [actions, timer, remaining]);
}
