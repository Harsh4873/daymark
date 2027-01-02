import { Check, Timer, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { DAYPARTS, SLOT_LABELS, daypartForMinutes, type Daypart } from '../day-slots';
import {
  MAX_TASK_NOTES,
  MAX_TASK_TITLE,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  liveLists,
  type Task,
  type TaskPriority,
} from '../lists/model';
import { sortByOrder } from '../lists/order';
import { fromTimeInput, taskDaypart, timerMinutes, toTimeInput } from '../lists/task-time';
import type { Lists } from '../lists/useLists';
import { Dialog } from '../ui';

export function TaskEditor({ task, lists }: { task: Task; lists: Lists }) {
  const [title, setTitle] = useState(task.title);
  const [listId, setListId] = useState(task.sectionId);
  const [daypart, setDaypart] = useState<Daypart | ''>(taskDaypart(task) ?? '');
  const [start, setStart] = useState(toTimeInput(task.startMin));
  const [due, setDue] = useState(task.due ?? '');
  const [priority, setPriority] = useState<TaskPriority | ''>(task.priority ?? '');
  const [notes, setNotes] = useState(task.notes);
  const titleRef = useRef<HTMLInputElement>(null);
  const choices = sortByOrder(liveLists(lists.state));
  const minutes = timerMinutes({ title, durationMin: task.durationMin });
  const { timer } = lists.timer;
  const isTiming = timer?.taskId === task.id && timer.phase === 'focus';

  function changeStart(value: string) {
    setStart(value);
    const startMin = fromTimeInput(value);
    if (startMin !== undefined) setDaypart(daypartForMinutes(startMin));
  }

  function changeDaypart(value: Daypart | '') {
    setDaypart(value);
    const startMin = fromTimeInput(start);
    if (startMin !== undefined && daypartForMinutes(startMin) !== value) setStart('');
  }

  function save() {
    const startMin = fromTimeInput(start);
    lists.updateTask(task.id, {
      title: title.trim() || task.title,
      sectionId: listId,
      daypart: daypart || undefined,
      startMin,
      durationMin: startMin === undefined && task.startMin !== undefined ? undefined : task.durationMin,
      due: due || undefined,
      priority: priority || undefined,
      notes: notes.trim(),
    });
    lists.closeDialog();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save();
  }

  return (
    <Dialog title="Edit task" narrow initialFocusRef={titleRef} onClose={lists.closeDialog}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field field-wide">
            <span>Task</span>
            <input ref={titleRef} value={title} maxLength={MAX_TASK_TITLE} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <label className="field">
            <span>List</span>
            <select value={listId} onChange={(event) => setListId(event.target.value)}>
              {!choices.some((list) => list.id === listId) && <option value={listId}>Pick a list</option>}
              {choices.map((list) => <option value={list.id} key={list.id}>{list.title}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Priority</span>
            <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority | '')}>
              <option value="">None</option>
              {PRIORITY_ORDER.map((item) => <option value={item} key={item}>{PRIORITY_LABELS[item]}</option>)}
            </select>
          </label>
        </div>

        <div className="form-grid three-columns">
          <label className="field">
            <span>Time of day</span>
            <select value={daypart} onChange={(event) => changeDaypart(event.target.value as Daypart | '')}>
              <option value="">Any time</option>
              {DAYPARTS.map((item) => <option value={item} key={item}>{SLOT_LABELS[item]}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Starts at</span>
            <input type="time" value={start} onChange={(event) => changeStart(event.target.value)} />
          </label>
          <label className="field">
            <span>Due</span>
            <input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
          </label>
        </div>

        <label className="field">
          <span>Notes</span>
          <textarea value={notes} rows={3} maxLength={MAX_TASK_NOTES} onChange={(event) => setNotes(event.target.value)} />
        </label>

        <div className="dialog-actions">
          {isTiming ? <small>A timer is running for this task.</small> : (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                const startMin = fromTimeInput(start);
                const durationMin = startMin === undefined && task.startMin !== undefined ? undefined : task.durationMin;
                save();
                lists.startTimer({ ...task, title: title.trim() || task.title, durationMin });
              }}
            >
              <Timer aria-hidden="true" /> Start a {minutes}-minute timer
            </button>
          )}
          {task.pomodoroCompleted !== undefined && (
            <small>{task.pomodoroCompleted} {task.pomodoroCompleted === 1 ? 'timer' : 'timers'} finished so far</small>
          )}
        </div>

        <footer>
          <button
            type="button"
            className="button button-danger footer-start"
            onClick={() => {
              lists.closeDialog();
              lists.deleteTask(task);
            }}
          >
            <Trash2 aria-hidden="true" /> Delete
          </button>
          <button type="button" className="button button-secondary" onClick={lists.closeDialog}>Cancel</button>
          <button type="submit" className="button button-primary"><Check aria-hidden="true" /> Save</button>
        </footer>
      </form>
    </Dialog>
  );
}
