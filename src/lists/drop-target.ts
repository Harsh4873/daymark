/** Where a dragged task lands: before `beforeTaskId`, or at the end of the list when it is null. */
export interface DropTarget {
  listId: string;
  beforeTaskId: string | null;
}

export function sameDropTarget(left: DropTarget | null, right: DropTarget | null) {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.listId === right.listId && left.beforeTaskId === right.beforeTaskId;
}

/** The top half of a row drops above it, the bottom half below it. */
export function dropTargetForRow(
  listId: string,
  hoveredTaskId: string,
  nextTaskId: string | null,
  pointerY: number,
  rowTop: number,
  rowHeight: number,
  draggedTaskId: string,
): DropTarget | null {
  if (hoveredTaskId === draggedTaskId) return null;
  if (pointerY < rowTop + rowHeight / 2) return { listId, beforeTaskId: hoveredTaskId };
  return { listId, beforeTaskId: nextTaskId === draggedTaskId ? null : nextTaskId };
}

/**
 * Finished tasks sit below the open ones, so an open task that is dropped among
 * them, or under them, lands right above the first one.
 */
export function landingSpot(
  beforeTaskId: string | null,
  draggedTaskId: string,
  shownTaskIds: string[],
  finished: ReadonlySet<string>,
): string | null {
  if (finished.has(draggedTaskId) || (beforeTaskId !== null && !finished.has(beforeTaskId))) return beforeTaskId;
  return shownTaskIds.find((id) => finished.has(id)) ?? null;
}

function taskIdAfter(row: Element, draggedTaskId: string): string | null {
  for (let sibling = row.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
    const id = sibling.getAttribute('data-drop-task');
    if (id && id !== draggedTaskId) return id;
  }
  return null;
}

function firstTaskId(list: Element, draggedTaskId: string): string | null {
  for (const row of list.querySelectorAll('[data-drop-task]')) {
    const id = row.getAttribute('data-drop-task');
    if (id && id !== draggedTaskId) return id;
  }
  return null;
}

export function dropTargetAt(x: number, y: number, draggedTaskId: string): DropTarget | null {
  const hit = document.elementFromPoint(x, y);
  const list = hit?.closest('[data-drop-list]');
  const listId = list?.getAttribute('data-drop-list');
  if (!hit || !list || !listId) return null;

  if (hit.closest('[data-drop-start]')) return { listId, beforeTaskId: firstTaskId(list, draggedTaskId) };

  const row = hit.closest('[data-drop-task]');
  const taskId = row?.getAttribute('data-drop-task');
  if (!row || !taskId) return { listId, beforeTaskId: null };
  const { top, height } = row.getBoundingClientRect();
  return dropTargetForRow(listId, taskId, taskIdAfter(row, draggedTaskId), y, top, height, draggedTaskId);
}
