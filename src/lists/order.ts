export const ORDER_GAP = 1000;

/** A sort position between two neighbors. */
export function orderBetween(previous: number | undefined, next: number | undefined) {
  if (previous === undefined && next === undefined) return ORDER_GAP;
  if (previous === undefined) return (next as number) - ORDER_GAP;
  if (next === undefined) return previous + ORDER_GAP;
  return (previous + next) / 2;
}

/** True once two neighbors are too close together to fit anything between them. */
export function needsRebalance(previous: number | undefined, next: number | undefined) {
  if (previous === undefined || next === undefined) return false;
  return Math.abs(next - previous) < 1e-6;
}

export function sortByOrder<T extends { id: string; order: number }>(items: T[]) {
  return [...items].sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
}

export function finishedLast<T>(items: T[], isFinished: (item: T) => boolean): T[] {
  return [...items.filter((item) => !isFinished(item)), ...items.filter(isFinished)];
}

/** Evenly spaced positions that keep the array as it is arranged. */
export function rebalanced<T extends { id: string }>(items: T[]): Map<string, number> {
  return new Map(items.map((item, index) => [item.id, (index + 1) * ORDER_GAP]));
}

export function lastOrder(items: Array<{ order: number }>) {
  return items.reduce((highest, item) => Math.max(highest, item.order), 0);
}
