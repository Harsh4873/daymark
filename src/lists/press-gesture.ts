export type PressPhase = 'pressing' | 'dragging' | 'cancelled';
export type PressPointer = 'mouse' | 'touch' | 'pen';

/** How long a finger rests on a row before it can be dragged. */
export const HOLD_MS = 450;
/** A finger that moves this far first is scrolling the page. */
export const SCROLL_PX = 8;
/** A mouse has to move this far from the handle before a drag starts. */
export const MOUSE_DRAG_PX = 4;

export interface PressState {
  phase: PressPhase;
  taskId: string;
  originX: number;
  originY: number;
  pointer: PressPointer;
  fromGrip: boolean;
  startedAt: number;
}

export type PressAction = 'none' | 'start-drag' | 'cancel';

export function beginPress(
  taskId: string,
  x: number,
  y: number,
  pointer: PressPointer,
  fromGrip: boolean,
  now: number,
): PressState {
  return { phase: 'pressing', taskId, originX: x, originY: y, pointer, fromGrip, startedAt: now };
}

export function movedBeyond(state: PressState, x: number, y: number, px: number): boolean {
  return Math.hypot(x - state.originX, y - state.originY) > px;
}

export function holdIsDue(state: PressState, now: number): boolean {
  return now - state.startedAt >= HOLD_MS;
}

/** A mouse only drags from the handle. A finger drags from anywhere on the row, after a hold. */
export function movePress(state: PressState, x: number, y: number, now: number): { state: PressState; action: PressAction } {
  if (state.phase !== 'pressing') return { state, action: 'none' };
  if (state.fromGrip && movedBeyond(state, x, y, MOUSE_DRAG_PX)) {
    return { state: { ...state, phase: 'dragging' }, action: 'start-drag' };
  }
  if (state.pointer !== 'mouse' && !holdIsDue(state, now) && movedBeyond(state, x, y, SCROLL_PX)) {
    return { state: { ...state, phase: 'cancelled' }, action: 'cancel' };
  }
  return { state, action: 'none' };
}

export function fireHold(state: PressState): PressState {
  return state.phase === 'pressing' ? { ...state, phase: 'dragging' } : state;
}
