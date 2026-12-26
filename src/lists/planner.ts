const DAYS_KEY = 'planner:local-days';
const TICKS_KEY = 'planner:goals-done';
const COPIED_KEY = 'daymark-planner-copied';

function readJson(text: string | null): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * The goals still open in Planner's saved days. The same goal can sit on more
 * than one day, and its latest day says whether it got done.
 */
export function readUnfinishedGoals(daysText: string | null, ticksText: string | null): string[] {
  const days = readJson(daysText);
  if (!Array.isArray(days)) return [];
  // Older ticks were saved apart from the goals.
  const ticks = asObject(readJson(ticksText));
  const goals = new Map<string, { text: string; done: boolean }>();
  const dated = days.map(asObject).sort((left, right) => String(left.date).localeCompare(String(right.date)));

  for (const day of dated) {
    const { items } = asObject(day.goals);
    if (!Array.isArray(items)) continue;
    for (const item of items.map(asObject)) {
      const text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!text) continue;
      const tick = ticks[JSON.stringify([day.date, item.id])];
      goals.delete(text.toLowerCase());
      goals.set(text.toLowerCase(), { text, done: typeof tick === 'boolean' ? tick : item.done === true });
    }
  }
  return [...goals.values()].filter((goal) => !goal.done).map((goal) => goal.text);
}

/**
 * Planner is gone, and what was typed there only ever lived in this browser.
 * Returns its open goals the first time, and nothing after that.
 */
export function takePlannerGoals(): string[] {
  try {
    if (localStorage.getItem(COPIED_KEY)) return [];
    const goals = readUnfinishedGoals(localStorage.getItem(DAYS_KEY), localStorage.getItem(TICKS_KEY));
    if (goals.length) localStorage.setItem(COPIED_KEY, new Date().toISOString());
    return goals;
  } catch {
    return [];
  }
}
