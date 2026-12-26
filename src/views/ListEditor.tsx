import { ArrowDown, ArrowUp, Check, Eraser, RotateCcw, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import {
  DEFAULT_LIST_COLOR,
  INBOX_ID,
  LIST_COLORS,
  MAX_LIST_TITLE,
  liveLists,
  liveTasks,
  type TaskList,
} from '../lists/model';
import { sortByOrder } from '../lists/order';
import { isTaskDone } from '../lists/today';
import type { Lists } from '../lists/useLists';
import { Dialog } from '../ui';

export function ListEditor({ list, lists, onCreated }: {
  /** Leave out to make a new list. */
  list?: TaskList;
  lists: Lists;
  onCreated: (listId: string) => void;
}) {
  const [title, setTitle] = useState(list?.title ?? '');
  const [color, setColor] = useState(list?.color.toLowerCase() ?? DEFAULT_LIST_COLOR);
  const [daily, setDaily] = useState(list?.kind === 'routine');
  const titleRef = useRef<HTMLInputElement>(null);

  function save(event: FormEvent) {
    event.preventDefault();
    if (list) {
      lists.updateList(list.id, {
        title,
        color,
        ...(daily === (list.kind === 'routine') ? {} : { kind: daily ? 'routine' : undefined }),
      });
      lists.closeDialog();
      return;
    }
    const id = lists.addList({ title, color, kind: daily ? 'routine' : undefined });
    lists.closeDialog();
    onCreated(id);
  }

  return (
    <Dialog title={list ? 'Edit list' : 'New list'} narrow initialFocusRef={titleRef} onClose={lists.closeDialog}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="field">
            <span>Name</span>
            <input
              ref={titleRef}
              value={title}
              maxLength={MAX_LIST_TITLE}
              placeholder="Groceries, homework, packing"
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Checked tasks</span>
            <select value={daily ? 'daily' : 'stay'} onChange={(event) => setDaily(event.target.value === 'daily')}>
              <option value="stay">Stay checked</option>
              <option value="daily">Start over every day</option>
            </select>
          </label>
        </div>

        <fieldset>
          <legend>Color</legend>
          <div className="color-picker" role="group" aria-label="List color">
            {LIST_COLORS.map((item) => (
              <button
                type="button"
                className={color === item.value ? 'selected' : ''}
                style={{ background: item.shown }}
                onClick={() => setColor(item.value)}
                key={item.value}
                aria-label={item.name}
                aria-pressed={color === item.value}
              />
            ))}
          </div>
        </fieldset>

        {list && <ListActions list={list} lists={lists} />}

        <footer>
          {list && list.id !== INBOX_ID && (
            <button
              type="button"
              className="button button-danger footer-start"
              onClick={() => {
                lists.closeDialog();
                lists.deleteList(list);
              }}
            >
              <Trash2 aria-hidden="true" /> Delete
            </button>
          )}
          <button type="button" className="button button-secondary" onClick={lists.closeDialog}>Cancel</button>
          <button type="submit" className="button button-primary"><Check aria-hidden="true" /> {list ? 'Save' : 'Make list'}</button>
        </footer>
      </form>
    </Dialog>
  );
}

function ListActions({ list, lists }: { list: TaskList; lists: Lists }) {
  const all = sortByOrder(liveLists(lists.state));
  const position = all.findIndex((item) => item.id === list.id);
  const tasks = liveTasks(lists.state).filter((task) => task.sectionId === list.id);
  const checked = tasks.some((task) => isTaskDone(task, list, lists.todayKey));

  function runAndClose(action: (target: TaskList) => void) {
    lists.closeDialog();
    action(list);
  }

  return (
    <div className="dialog-actions">
      <button type="button" className="button button-secondary" onClick={() => runAndClose(lists.uncheckAll)} disabled={!checked}>
        <RotateCcw aria-hidden="true" /> Uncheck all
      </button>
      <button type="button" className="button button-secondary" onClick={() => runAndClose(lists.clearFinished)} disabled={!checked}>
        <Eraser aria-hidden="true" /> Remove checked
      </button>
      <button type="button" className="button button-secondary" onClick={() => lists.moveList(list.id, -1)} disabled={position <= 0}>
        <ArrowUp aria-hidden="true" /> Move up
      </button>
      <button type="button" className="button button-secondary" onClick={() => lists.moveList(list.id, 1)} disabled={position === all.length - 1}>
        <ArrowDown aria-hidden="true" /> Move down
      </button>
    </div>
  );
}
