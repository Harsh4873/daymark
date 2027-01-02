import { Pause, Play, SkipForward, X } from 'lucide-react';
import { useEffect, type CSSProperties } from 'react';
import { PHASE_LABELS, formatRemaining } from '../lists/timer';
import type { Lists } from '../lists/useLists';
import { ListEditor } from './ListEditor';
import { PasteDialog } from './PasteDialog';
import { TaskEditor } from './TaskEditor';
import { taskName } from './TaskParts';

/** The running timer and the latest message, stacked at the bottom of the screen. */
export function ListsTray({ lists }: { lists: Lists }) {
  const { timer, remaining, extend, toggle, skip, stop } = lists.timer;
  const { toast, dismissToast } = lists;
  if (!timer && !toast) return null;

  const task = timer && lists.state.tasks.find((item) => item.id === timer.taskId && !item.deleted);
  const used = timer && timer.durationMs > 0 ? Math.max(0, Math.min(1, 1 - remaining / timer.durationMs)) : 0;

  return (
    <div className="tray">
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                dismissToast();
                toast.action?.run();
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button type="button" onClick={dismissToast} aria-label="Dismiss"><X aria-hidden="true" /></button>
        </div>
      )}
      {timer && (
        <section
          className={timer.phase === 'focus' ? 'timer-bar' : 'timer-bar is-break'}
          style={{ '--used': `${used * 100}%` } as CSSProperties}
          aria-label="Timer"
        >
          <strong>{formatRemaining(remaining)}</strong>
          <span className="timer-task">
            <small>{timer.paused ? 'Paused' : PHASE_LABELS[timer.phase]}</small>
            {task ? taskName(task) : 'Timer'}
          </span>
          <button type="button" className="timer-extend" onClick={() => extend(5)} aria-label="Add 5 minutes">+5 min</button>
          <button type="button" onClick={toggle} aria-label={timer.paused ? 'Resume timer' : 'Pause timer'}>
            {timer.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </button>
          <button type="button" className="timer-skip" onClick={skip} aria-label={timer.phase === 'focus' ? 'Skip to the break' : 'Skip the break'}>
            <SkipForward aria-hidden="true" />
          </button>
          <button type="button" onClick={stop} aria-label="Stop timer"><X aria-hidden="true" /></button>
        </section>
      )}
    </div>
  );
}

export function ListsDialogs({ lists, onCreated }: { lists: Lists; onCreated: (listId: string) => void }) {
  const { dialog, closeDialog, state } = lists;
  const task = dialog?.type === 'task'
    ? state.tasks.find((item) => item.id === dialog.taskId && !item.deleted)
    : undefined;
  const list = dialog?.type === 'list' && dialog.listId
    ? state.sections.find((item) => item.id === dialog.listId && !item.deleted)
    : undefined;
  // What was being edited can be deleted from another device.
  const gone = (dialog?.type === 'task' && !task) || (dialog?.type === 'list' && Boolean(dialog.listId) && !list);

  useEffect(() => {
    if (gone) closeDialog();
  }, [gone, closeDialog]);

  if (!dialog || gone) return null;
  if (task) return <TaskEditor task={task} lists={lists} key={task.id} />;
  if (dialog.type === 'list') return <ListEditor list={list} lists={lists} onCreated={onCreated} />;
  if (dialog.type === 'paste') return <PasteDialog initialText={dialog.text} listId={dialog.listId} lists={lists} />;
  return null;
}
