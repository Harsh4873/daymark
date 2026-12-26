import { describe, expect, it } from 'vitest';
import { dropTargetForRow, landingSpot, sameDropTarget } from './drop-target';
import { finishedLast } from './order';
import { HOLD_MS, beginPress, fireHold, holdIsDue, movePress, movedBeyond } from './press-gesture';

const mouse = (fromGrip: boolean) => beginPress('t1', 0, 0, 'mouse', fromGrip, 0);
const finger = (fromGrip = false) => beginPress('t1', 0, 0, 'touch', fromGrip, 0);

describe('starting a drag', () => {
  it('takes a small move from the handle with a mouse', () => {
    expect(movePress(mouse(true), 3, 0, 1).action).toBe('none');
    expect(movePress(mouse(true), 5, 0, 1)).toMatchObject({ action: 'start-drag', state: { phase: 'dragging' } });
  });

  it('never starts from the rest of the row with a mouse, so text can be selected', () => {
    expect(movePress(mouse(false), 500, 0, 1).action).toBe('none');
  });

  it('lets a finger that moves right away scroll the page', () => {
    expect(movePress(finger(), 12, 0, 100)).toMatchObject({ action: 'cancel', state: { phase: 'cancelled' } });
    expect(movePress(finger(), 3, 0, 100).action).toBe('none');
  });

  it('starts when a finger rests on a row', () => {
    expect(holdIsDue(finger(), HOLD_MS - 1)).toBe(false);
    expect(holdIsDue(finger(), HOLD_MS)).toBe(true);
    const dragging = fireHold(finger());
    expect(dragging.phase).toBe('dragging');
    expect(movePress(dragging, 40, 40, HOLD_MS + 50)).toEqual({ state: dragging, action: 'none' });
  });

  it('measures how far the pointer went in a straight line', () => {
    expect(movedBeyond(finger(), 6, 6, 8)).toBe(true);
    expect(movedBeyond(finger(), 3, 4, 5)).toBe(false);
  });
});

describe('dropping', () => {
  const over = (hovered: string, next: string | null, y: number) => dropTargetForRow('inbox', hovered, next, y, 0, 40, 'a');

  it('goes above or below a row, depending on which half the pointer is over', () => {
    expect(over('b', 'c', 10)).toEqual({ listId: 'inbox', beforeTaskId: 'b' });
    expect(over('b', 'c', 30)).toEqual({ listId: 'inbox', beforeTaskId: 'c' });
    expect(over('c', null, 30)).toEqual({ listId: 'inbox', beforeTaskId: null });
  });

  it('does nothing over the task being dragged', () => {
    expect(over('a', 'b', 10)).toBeNull();
  });

  it('puts an open task above the finished ones, wherever among them it is let go', () => {
    const rows = finishedLast(['x', 'a', 'y', 'b'], (id) => id === 'x' || id === 'y');
    const finished = new Set(['x', 'y']);
    expect(rows).toEqual(['a', 'b', 'x', 'y']);
    expect(landingSpot('b', 'a', rows, finished)).toBe('b');
    expect(landingSpot('y', 'a', rows, finished)).toBe('x');
    expect(landingSpot(null, 'a', rows, finished)).toBe('x');
    expect(landingSpot(null, 'a', ['a', 'b'], finished)).toBeNull();
    // A finished one can still be sorted among the others.
    expect(landingSpot('y', 'x', rows, finished)).toBe('y');
  });

  it('knows when the target has not changed', () => {
    expect(sameDropTarget(null, null)).toBe(true);
    expect(sameDropTarget({ listId: 'a', beforeTaskId: null }, { listId: 'a', beforeTaskId: null })).toBe(true);
    expect(sameDropTarget({ listId: 'a', beforeTaskId: 'x' }, { listId: 'a', beforeTaskId: null })).toBe(false);
  });
});
