import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { dropTargetAt, sameDropTarget, type DropTarget } from './drop-target';
import { HOLD_MS, beginPress, fireHold, movePress, type PressState } from './press-gesture';

const SCROLL_EDGE_PX = 72;
const MAX_SCROLL_STEP_PX = 18;
const CLICK_AFTER_DRAG_MS = 300;

export interface TaskDrag {
  draggedTaskId: string | null;
  dropTarget: DropTarget | null;
  press: (event: ReactPointerEvent<HTMLElement>, taskId: string, options?: { fromGrip?: boolean }) => void;
  /** True during a drag and for a moment after, so the click that ends it does nothing. */
  justDragged: () => boolean;
}

/** Drag a task by its handle, or by holding a finger on its row. */
export function useTaskDrag(moveTask: (taskId: string, listId: string, beforeTaskId: string | null) => void): TaskDrag {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const moveTaskRef = useRef(moveTask);
  moveTaskRef.current = moveTask;
  const pressRef = useRef<PressState | null>(null);
  const targetRef = useRef<DropTarget | null>(null);
  const draggedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const stopRef = useRef<() => void>(() => undefined);

  const updateTarget = useCallback((next: DropTarget | null) => {
    if (sameDropTarget(targetRef.current, next)) return;
    targetRef.current = next;
    setDropTarget(next);
  }, []);

  const press = useCallback((
    event: ReactPointerEvent<HTMLElement>,
    taskId: string,
    options?: { fromGrip?: boolean },
  ) => {
    if (event.button !== 0) return;
    stopRef.current();

    const element = event.currentTarget;
    const row = element.closest('.task-row');
    const { pointerId } = event;
    const pointer = event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
    const point = { x: event.clientX, y: event.clientY };
    let holdTimer: number | undefined;
    let scrollFrame: number | undefined;
    pressRef.current = beginPress(taskId, point.x, point.y, pointer, options?.fromGrip ?? false, event.timeStamp);
    row?.classList.add('is-pressing');

    function scrollNearEdge() {
      scrollFrame = undefined;
      const above = SCROLL_EDGE_PX - point.y;
      const below = point.y - (window.innerHeight - SCROLL_EDGE_PX);
      const depth = Math.max(above, below);
      if (depth <= 0) return;
      window.scrollBy(0, Math.sign(below - above) * MAX_SCROLL_STEP_PX * Math.min(1, depth / SCROLL_EDGE_PX));
      updateTarget(dropTargetAt(point.x, point.y, taskId));
      scrollFrame = window.requestAnimationFrame(scrollNearEdge);
    }

    function startDrag() {
      window.clearTimeout(holdTimer);
      setDraggedTaskId(taskId);
      document.body.classList.add('is-dragging-task');
      row?.classList.add('is-dragging');
      element.setPointerCapture?.(pointerId);
      updateTarget(dropTargetAt(point.x, point.y, taskId));
    }

    function stop() {
      window.clearTimeout(holdTimer);
      if (pressRef.current?.phase === 'dragging') draggedAtRef.current = performance.now();
      if (scrollFrame !== undefined) window.cancelAnimationFrame(scrollFrame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('contextmenu', onContextMenu, true);
      if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
      document.body.classList.remove('is-dragging-task');
      row?.classList.remove('is-dragging', 'is-pressing');
      pressRef.current = null;
      targetRef.current = null;
      stopRef.current = () => undefined;
      setDraggedTaskId(null);
      setDropTarget(null);
    }

    function onMove(move: globalThis.PointerEvent) {
      if (move.pointerId !== pointerId || !pressRef.current) return;
      point.x = move.clientX;
      point.y = move.clientY;
      if (pressRef.current.phase === 'dragging') {
        updateTarget(dropTargetAt(point.x, point.y, taskId));
        scrollFrame ??= window.requestAnimationFrame(scrollNearEdge);
        return;
      }
      const next = movePress(pressRef.current, point.x, point.y, move.timeStamp);
      pressRef.current = next.state;
      if (next.action === 'start-drag') startDrag();
      if (next.action === 'cancel') stop();
    }

    function onUp(up: globalThis.PointerEvent) {
      if (up.pointerId !== pointerId) return;
      const target = targetRef.current;
      const dropped = pressRef.current?.phase === 'dragging';
      stop();
      if (dropped && target) moveTaskRef.current(taskId, target.listId, target.beforeTaskId);
    }

    function onKey(key: globalThis.KeyboardEvent) {
      if (key.key === 'Escape') stop();
    }

    function onContextMenu(menu: globalThis.Event) {
      // A long press would open the browser's own menu.
      if (pointer !== 'mouse') menu.preventDefault();
    }

    stopRef.current = stop;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', onKey);
    window.addEventListener('contextmenu', onContextMenu, true);
    if (pointer !== 'mouse') {
      holdTimer = window.setTimeout(() => {
        if (!pressRef.current || pressRef.current.phase !== 'pressing') return;
        pressRef.current = fireHold(pressRef.current);
        startDrag();
      }, HOLD_MS);
    }
  }, [updateTarget]);

  useEffect(() => {
    // Keeps the page still under a finger that is dragging a task. The browser
    // only honors this if the listener was there before the touch began.
    function holdPageStill(event: TouchEvent) {
      if (pressRef.current?.phase === 'dragging' && event.cancelable) event.preventDefault();
    }
    document.addEventListener('touchmove', holdPageStill, { passive: false });
    return () => {
      document.removeEventListener('touchmove', holdPageStill);
      stopRef.current();
    };
  }, []);

  const justDragged = useCallback(() => (
    pressRef.current?.phase === 'dragging' || performance.now() - draggedAtRef.current < CLICK_AFTER_DRAG_MS
  ), []);

  return useMemo(
    () => ({ draggedTaskId, dropTarget, press, justDragged }),
    [draggedTaskId, dropTarget, press, justDragged],
  );
}
