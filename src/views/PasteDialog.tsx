import { ClipboardPaste } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { DAYPARTS, SLOT_LABELS } from '../day-slots';
import type { NewList } from '../lists/edits';
import { INBOX_ID, liveLists, liveTasks } from '../lists/model';
import { parsePaste } from '../lists/paste';
import { taskDaypart } from '../lists/task-time';
import { countTasks, type Lists } from '../lists/useLists';
import { Dialog } from '../ui';

const EXAMPLE = `Morning
- Take vitamins
- 9am Email professor

Afternoon
- Study 45 min

Groceries
- Eggs
- Rice`;

/** "3 morning, 2 evening", or just the count when nothing has a time of day. */
function describeTimes(list: NewList) {
  const counts = DAYPARTS
    .map((daypart) => ({ daypart, count: list.tasks.filter((task) => taskDaypart(task) === daypart).length }))
    .filter(({ count }) => count > 0);
  if (!counts.length) return countTasks(list.tasks.length);
  const untimed = list.tasks.length - counts.reduce((total, { count }) => total + count, 0);
  return [
    ...counts.map(({ daypart, count }) => `${count} ${SLOT_LABELS[daypart].toLowerCase()}`),
    ...(untimed ? [`${untimed} any time`] : []),
  ].join(', ');
}

export function PasteDialog({ initialText, listId, lists }: { initialText: string; listId?: string; lists: Lists }) {
  const [text, setText] = useState(initialText);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const current = liveLists(lists.state);
  const target = current.find((list) => list.id === (listId ?? INBOX_ID));
  const fallbackTitle = target?.title ?? 'Inbox';
  const preview = useMemo(() => parsePaste(text, fallbackTitle), [text, fallbackTitle]);
  const known = new Set(current.map((list) => list.title.trim().toLowerCase()));
  const hasTasks = liveTasks(lists.state).length > 0;

  function add(event: FormEvent) {
    event.preventDefault();
    if (!preview.taskCount) return;
    lists.closeDialog();
    lists.addPasted(preview.lists, { skipDuplicates: preview.format === 'json' });
  }

  function replace() {
    if (!window.confirm(`Delete every list and task you have now, and start over with these ${countTasks(preview.taskCount)}?`)) return;
    lists.closeDialog();
    lists.replaceWithPasted(preview.lists);
  }

  return (
    <Dialog title="Paste a list" narrow initialFocusRef={fieldRef} onClose={lists.closeDialog}>
      <form onSubmit={add}>
        <label className="field">
          <span>One task per line. Morning, Afternoon and Evening put tasks at that time of day. Any other heading makes a list.</span>
          <textarea
            ref={fieldRef}
            value={text}
            rows={11}
            placeholder={EXAMPLE}
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
          />
        </label>

        <div className="paste-preview" role="status">
          {preview.taskCount > 0 && (
            <ul>
              {preview.lists.map((list, index) => (
                <li key={`${list.title}-${index}`}>
                  <strong>{list.title}</strong>
                  <span>{describeTimes(list)}{known.has(list.title.toLowerCase()) ? '' : ', new list'}</span>
                </li>
              ))}
            </ul>
          )}
          {preview.taskCount > 0 && preview.leftOut.length > 0 && (
            <p>Left out, because there’s nothing under {preview.leftOut.length === 1 ? 'it' : 'them'}: {preview.leftOut.join(', ')}</p>
          )}
          {!preview.taskCount && text.trim() && <p>No tasks found. Put each task on its own line.</p>}
        </div>

        <footer>
          {hasTasks && (
            <button type="button" className="button button-danger footer-start" onClick={replace} disabled={!preview.taskCount}>
              Replace all
            </button>
          )}
          <button type="button" className="button button-secondary" onClick={lists.closeDialog}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={!preview.taskCount}>
            <ClipboardPaste aria-hidden="true" /> {preview.taskCount ? `Add ${countTasks(preview.taskCount)}` : 'Add'}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
