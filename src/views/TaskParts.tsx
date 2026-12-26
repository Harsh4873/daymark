import { Check, NotebookText, Pause, Play, Timer } from 'lucide-react';
import { SLOT_LABELS } from '../day-slots';
import { PRIORITY_LABELS, type Task, type TaskList } from '../lists/model';
import { formatClockRange, namesALength, timerMinutes } from '../lists/task-time';
import { describeDue } from '../lists/today';
import type { Lists } from '../lists/useLists';

export function taskName(task: Task) {
  return task.title.trim() || 'Untitled task';
}

interface Detail {
  text: string;
  late?: boolean;
}

function getDetails(task: Task, done: boolean, list: TaskList | undefined, showSlot: boolean): Detail[] {
  const details: Detail[] = [];
  if (list) details.push({ text: list.title });
  if (task.startMin !== undefined) details.push({ text: formatClockRange(task.startMin, task.durationMin) });
  else if (showSlot && task.daypart) details.push({ text: SLOT_LABELS[task.daypart] });
  if (done) return details;
  if (task.due) details.push(describeDue(task.due));
  if (task.priority) details.push({ text: `${PRIORITY_LABELS[task.priority].toLowerCase()} priority` });
  return details;
}

/** The small line under a task: its list, time, due date and priority. */
export function TaskDetails({ task, done, list, showSlot = false }: {
  task: Task;
  done: boolean;
  /** Leave out where the list is already named above the task. */
  list?: TaskList;
  showSlot?: boolean;
}) {
  const details = getDetails(task, done, list, showSlot);
  if (!details.length && !task.notes.trim()) return null;
  return (
    <small className="task-details">
      {details.map(({ text, late }, index) => (
        <span className={late ? 'is-late' : undefined} key={text}>
          {index === 0 ? text.charAt(0).toUpperCase() + text.slice(1) : `, ${text}`}
        </span>
      ))}
      {task.notes.trim() && (
        <NotebookText role="img" aria-label="Has notes" />
      )}
    </small>
  );
}

export function TaskCheck({ task, done, onToggle }: { task: Task; done: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={done ? 'row-action row-check is-done' : 'row-action row-check'}
      onClick={onToggle}
      aria-label={done ? `Undo ${taskName(task)}` : `Mark ${taskName(task)} done`}
    >
      <Check aria-hidden="true" />
    </button>
  );
}

/** Shows on tasks that say how long they take. Any other task can start one from its editor. */
export function TaskTimerButton({ task, done, lists }: { task: Task; done: boolean; lists: Lists }) {
  const { timer } = lists.timer;
  const running = timer?.taskId === task.id && timer.phase === 'focus' ? timer : null;
  if (!running && (done || !namesALength(task))) return null;
  const label = running
    ? `${running.paused ? 'Resume' : 'Pause'} the timer for ${taskName(task)}`
    : `Start a ${timerMinutes(task)}-minute timer for ${taskName(task)}`;
  return (
    <button
      type="button"
      className={running ? 'icon-button task-timer is-active' : 'icon-button task-timer'}
      onClick={() => lists.startTimer(task)}
      aria-label={label}
      title={label}
    >
      {!running ? <Timer aria-hidden="true" /> : running.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
    </button>
  );
}
