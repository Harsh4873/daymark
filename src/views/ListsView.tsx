import { Archive, ChevronDown, ClipboardPaste, Ellipsis, GripVertical, ListTodo, Plus, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { landingSpot } from '../lists/drop-target';
import { MAX_TASK_TITLE, liveLists, liveTasks, type Task, type TaskList } from '../lists/model';
import { finishedLast, sortByOrder } from '../lists/order';
import { isTaskDone } from '../lists/today';
import type { Lists } from '../lists/useLists';
import { useTaskDrag, type TaskDrag } from '../lists/useTaskDrag';
import { useMediaQuery } from '../useMediaQuery';
import { useSettled } from '../useSettled';
import { EmptyState, ViewHeader, buzz, listStyle } from '../ui';
import { AddTask } from './AddTask';
import { TaskCheck, TaskDetails, TaskTimerButton, taskName } from './TaskParts';

const SAVE_DELAY_MS = 500;

function focusTask(taskId: string | undefined) {
  if (!taskId) return;
  const field = document.querySelector<HTMLTextAreaElement>(`[data-drop-task="${CSS.escape(taskId)}"] textarea`);
  field?.focus();
  field?.setSelectionRange(field.value.length, field.value.length);
}

export function focusAddField(listId: string) {
  const field = document.querySelector<HTMLInputElement>(`[data-drop-list="${CSS.escape(listId)}"] .add-task input`);
  field?.scrollIntoView({ block: 'center' });
  field?.focus({ preventScroll: true });
}

export function ListsView({ lists }: { lists: Lists }) {
  const { state, todayKey } = lists;
  const { hideCompleted } = state.settings;
  const [query, setQuery] = useState('');
  const twoColumns = useMediaQuery('(min-width: 1080px)');
  const needle = query.trim().toLowerCase();

  const { all, tasksByList, lost, archived } = useMemo(() => {
    const live = sortByOrder(liveLists(state));
    const grouped = new Map<string, Task[]>(live.map((list) => [list.id, []]));
    const putAway = new Map(state.sections.filter((list) => list.archivedAt && !list.deleted).map((list) => [list.id, list]));
    const withoutList: Task[] = [];
    for (const task of sortByOrder(liveTasks(state))) {
      if (putAway.has(task.sectionId)) continue;
      (grouped.get(task.sectionId) ?? withoutList).push(task);
    }
    // Archived tasks, by the list they were in. That list may be archived too, or still in use.
    const archivedByList = new Map<string, { list: TaskList; tasks: Task[] }>();
    for (const task of sortByOrder(state.tasks)) {
      if (task.deleted || (!task.archivedAt && !putAway.has(task.sectionId))) continue;
      const list = state.sections.find((item) => item.id === task.sectionId && !item.deleted);
      if (!list) continue;
      archivedByList.set(list.id, { list, tasks: [...(archivedByList.get(list.id)?.tasks ?? []), task] });
    }
    for (const list of putAway.values()) if (!archivedByList.has(list.id)) archivedByList.set(list.id, { list, tasks: [] });
    const archived = [...archivedByList.values()].sort((left, right) => left.list.order - right.list.order || left.list.id.localeCompare(right.list.id));
    return { all: live, tasksByList: grouped, lost: withoutList, archived };
  }, [state]);
  const [showArchived, setShowArchived] = useState(false);

  const settled = useSettled(all.flatMap((list) => (
    (tasksByList.get(list.id) ?? []).filter((task) => isTaskDone(task, list, todayKey)).map((task) => task.id)
  )));
  const drag = useTaskDrag((taskId, listId, beforeTaskId) => {
    const dropsOnFinished = beforeTaskId !== null && settled.has(beforeTaskId) && !settled.has(taskId);
    lists.moveTask(taskId, listId, dropsOnFinished ? null : beforeTaskId);
  });

  function isShown(task: Task) {
    if (needle) return `${task.title}\n${task.notes}`.toLowerCase().includes(needle);
    return !hideCompleted || !settled.has(task.id);
  }

  const cards = all
    .map((list) => {
      const tasks = finishedLast(tasksByList.get(list.id) ?? [], (task) => settled.has(task.id));
      return { list, tasks, shown: tasks.filter(isShown) };
    })
    .filter(({ list, shown }) => !needle || shown.length > 0 || list.title.toLowerCase().includes(needle));
  const columns = twoColumns && cards.length > 1 ? 2 : 1;

  return (
    <div className="view-shell lists-view">
      <ViewHeader title="Lists">
        <button type="button" className="button button-secondary" onClick={() => lists.openDialog({ type: 'paste', text: '' })}>
          <ClipboardPaste aria-hidden="true" /> Paste a list
        </button>
        <button type="button" className="button button-primary" onClick={() => lists.openDialog({ type: 'list' })}>
          <Plus aria-hidden="true" /> New list
        </button>
      </ViewHeader>

      <div className="lists-toolbar">
        <label className="lists-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Search tasks"
            aria-label="Search tasks"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="lists-toggle">
          <input
            type="checkbox"
            checked={hideCompleted}
            onChange={(event) => lists.updateSettings({ hideCompleted: event.target.checked })}
          />
          Hide checked
        </label>
      </div>

      {lost.length > 0 && !needle && (
        <section className="panel list-card lost-tasks" style={listStyle(undefined)}>
          <header className="list-head"><h2>Tasks without a list</h2></header>
          <p>Their list was deleted on another device. Open each one to pick a new list for it.</p>
          <ul className="task-rows">
            {lost.map((task) => <TaskRow task={task} lists={lists} drag={drag} key={task.id} />)}
          </ul>
        </section>
      )}

      {cards.length > 0 ? (
        <div className="lists-board">
          {Array.from({ length: columns }, (_, column) => (
            <div className="lists-column" key={column}>
              {cards.filter((_card, index) => index % columns === column).map(({ list, tasks, shown }) => (
                <ListCard
                  list={list}
                  tasks={tasks}
                  shown={shown}
                  settled={settled}
                  searching={Boolean(needle)}
                  lists={lists}
                  drag={drag}
                  key={list.id}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={<ListTodo aria-hidden="true" />} title="Nothing found" copy="No task or list matches that search." />
      )}

      {archived.length > 0 && !needle && (
        <section className="archived-lists">
          <button type="button" className="archived-toggle" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
            <Archive aria-hidden="true" />
            <span>Archived</span>
            <small>{archived.reduce((sum, group) => sum + group.tasks.length, 0)} tasks, kept with their checks</small>
            <ChevronDown aria-hidden="true" />
          </button>
          {showArchived && (
            <ul>
              {archived.map(({ list, tasks }) => (
                <li key={list.id} style={listStyle(list)}>
                  <div>
                    <strong><i className="list-dot" aria-hidden="true" /> {list.title}</strong>
                    <small>{tasks.map((task) => taskName(task)).join(', ') || 'No tasks'}</small>
                  </div>
                  <button type="button" className="button button-secondary" onClick={() => lists.restoreArchived(list)}>
                    <RotateCcw aria-hidden="true" /> Bring back
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function ListCard({ list, tasks, shown, settled, searching, lists, drag }: {
  list: TaskList;
  tasks: Task[];
  /** The tasks left after searching or hiding checked ones. */
  shown: Task[];
  /** The finished tasks, which sit below the open ones. */
  settled: ReadonlySet<string>;
  searching: boolean;
  lists: Lists;
  drag: TaskDrag;
}) {
  // Pressing Enter on a task opens an empty row under it.
  const [addingAfter, setAddingAfter] = useState<string | null>(null);
  const addFieldRef = useRef<HTMLInputElement>(null);
  const open = searching || !list.collapsed;
  const done = tasks.filter((task) => isTaskDone(task, list, lists.todayKey)).length;
  const isTarget = drag.dropTarget?.listId === list.id;
  const shownIds = shown.map((task) => task.id);
  const dropBefore = isTarget && open
    ? landingSpot(drag.dropTarget?.beforeTaskId ?? null, drag.draggedTaskId ?? '', shownIds, settled)
    : null;
  const dropAtEnd = isTarget && open && shown.length > 0 && dropBefore === null;
  // A closed or empty list has no row to mark, so its heading lights up.
  const dropOnHeading = isTarget && !dropAtEnd && !(dropBefore !== null && shownIds.includes(dropBefore));

  function pasteLines(text: string) {
    lists.openDialog({ type: 'paste', text, listId: list.id });
  }

  function addAfter(task: Task) {
    // Nothing new can go under a finished task, and the last one already has an empty row under it.
    if (settled.has(task.id) || task.id === shownIds[shownIds.length - 1]) addFieldRef.current?.focus();
    else setAddingAfter(task.id);
  }

  return (
    <section className="panel list-card" data-drop-list={list.id} style={listStyle(list)}>
      <header className={dropOnHeading ? 'list-head is-drop-target' : 'list-head'} data-drop-start="">
        <h2>
          <button
            type="button"
            className="list-toggle"
            onClick={() => lists.updateList(list.id, { collapsed: !list.collapsed })}
            aria-expanded={open}
          >
            <i className="list-dot" aria-hidden="true" />
            {list.title}
            <ChevronDown aria-hidden="true" />
          </button>
        </h2>
        {list.kind === 'routine' && <span className="list-daily">Daily</span>}
        {tasks.length > 0 && <small>{done} of {tasks.length}</small>}
        <button
          type="button"
          className="icon-button"
          onClick={() => lists.openDialog({ type: 'list', listId: list.id })}
          aria-label={`Edit the ${list.title} list`}
          title="Edit list"
        >
          <Ellipsis aria-hidden="true" />
        </button>
      </header>

      {open && (
        <ul className={dropAtEnd ? 'task-rows is-drop-end' : 'task-rows'}>
          {shown.flatMap((task, index) => [
            <TaskRow
              task={task}
              list={list}
              lists={lists}
              drag={drag}
              isDropTarget={dropBefore === task.id}
              onEnter={searching ? undefined : () => addAfter(task)}
              onRemoved={() => focusTask(shownIds[index - 1])}
              onPasteLines={pasteLines}
              key={task.id}
            />,
            addingAfter === task.id && (
              <li className="task-rows-add" key="adding">
                <AddTask
                  label="Add a task"
                  onAdd={(title) => setAddingAfter(lists.addTask(title, { listId: list.id, afterTaskId: task.id }))}
                  onPasteLines={pasteLines}
                  onClose={(reason) => {
                    setAddingAfter(null);
                    if (reason !== 'left') focusTask(task.id);
                  }}
                />
              </li>
            ),
          ])}
          {!searching && (
            <li className="task-rows-add" key="add">
              <AddTask
                label="Add a task"
                onAdd={(title) => lists.addTask(title, { listId: list.id })}
                onPasteLines={pasteLines}
                inputRef={addFieldRef}
              />
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function TaskRow({ task, list, lists, drag, isDropTarget = false, onEnter, onRemoved, onPasteLines }: {
  task: Task;
  list?: TaskList;
  lists: Lists;
  drag: TaskDrag;
  isDropTarget?: boolean;
  onEnter?: () => void;
  onRemoved?: () => void;
  onPasteLines?: (text: string) => void;
}) {
  const [title, setTitle] = useState(task.title);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const saveTimer = useRef<number>();
  const titleBefore = useRef(task.title);
  const done = isTaskDone(task, list, lists.todayKey);

  // A change from another device must not replace what is being typed here.
  useEffect(() => {
    if (document.activeElement !== fieldRef.current) setTitle(task.title);
  }, [task.title]);

  function stopSaveTimer() {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
  }

  function save(next: string) {
    stopSaveTimer();
    if (next.trim() && next !== task.title) lists.updateTask(task.id, { title: next });
  }

  function change(value: string) {
    const next = value.replace(/\s*\n\s*/g, ' ');
    setTitle(next);
    stopSaveTimer();
    saveTimer.current = window.setTimeout(() => save(next), SAVE_DELAY_MS);
  }

  // Leaving the page in the middle of a word keeps it too.
  const saveNow = useRef<() => void>(() => undefined);
  saveNow.current = () => {
    if (saveTimer.current !== undefined) save(title);
  };
  useEffect(() => () => saveNow.current(), []);

  function finishEditing() {
    // A cleared title goes back to what it was. Backspace on an empty row is what deletes it.
    const next = title.trim() || titleBefore.current;
    setTitle(next);
    save(next);
  }

  function remove() {
    stopSaveTimer();
    // So that Undo brings back the whole title, not the last letters of it.
    lists.updateTask(task.id, { title: titleBefore.current });
    lists.deleteTask({ ...task, title: titleBefore.current });
    onRemoved?.();
  }

  const className = [
    'task-row',
    done && 'is-done',
    drag.draggedTaskId === task.id && 'is-dragging',
    isDropTarget && 'is-drop-target',
  ].filter(Boolean).join(' ');

  return (
    <li
      className={className}
      data-drop-task={task.id}
      onPointerDown={(event) => {
        // A mouse selects text here. It drags by the handle.
        if (event.pointerType !== 'mouse') drag.press(event, task.id);
      }}
    >
      <span
        className="task-grip"
        aria-hidden="true"
        onPointerDown={(event) => {
          event.stopPropagation();
          drag.press(event, task.id, { fromGrip: true });
        }}
      >
        <GripVertical />
      </span>
      <div
        className="task-copy"
        onClick={() => {
          // On a touch screen the text isn't a field until it is tapped, so that holding it can drag the row.
          if (document.activeElement !== fieldRef.current && !drag.justDragged()) focusTask(task.id);
        }}
      >
        {/* The hidden copy of the text sizes the field, so a long task wraps instead of being cut off. */}
        <span className="task-field" data-text={title}>
          <textarea
            ref={fieldRef}
            rows={1}
            value={title}
            maxLength={MAX_TASK_TITLE}
            aria-label="Task"
            enterKeyHint="enter"
            onFocus={() => {
              titleBefore.current = task.title;
            }}
            onChange={(event) => change(event.target.value)}
            onBlur={finishEditing}
            onPaste={(event) => {
              const text = event.clipboardData.getData('text');
              if (!onPasteLines || !/\S[^\S\n]*\n\s*\S/.test(text)) return;
              event.preventDefault();
              onPasteLines(text);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                finishEditing();
                if (onEnter) onEnter();
                else event.currentTarget.blur();
              } else if (event.key === 'Escape') {
                event.currentTarget.blur();
              } else if (event.key === 'Backspace' && !title) {
                event.preventDefault();
                remove();
              }
            }}
          />
        </span>
        <TaskDetails task={task} done={done} showSlot />
      </div>
      <TaskTimerButton task={task} done={done} lists={lists} />
      <button
        type="button"
        className="icon-button task-edit"
        onClick={() => lists.openDialog({ type: 'task', taskId: task.id })}
        aria-label={`Edit ${taskName(task)}`}
        title="Edit task"
      >
        <Ellipsis aria-hidden="true" />
      </button>
      <TaskCheck
        task={task}
        done={done}
        onToggle={() => {
          if (drag.justDragged()) return;
          if (!done) buzz();
          lists.toggleTask(task.id);
          if (!done && lists.state.settings.hideCompleted) {
            lists.showToast(`Checked “${taskName(task)}”`, { label: 'Undo', run: () => lists.toggleTask(task.id) });
          }
        }}
      />
    </li>
  );
}
