import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { daypartForMinutes, type Daypart } from '../day-slots';
import { isChimeOn, playChime, readyChime, saveChime } from './chime';
import type { NewList, TaskFields } from './edits';
import { INBOX_ID, createInitialLists, liveLists, liveTasks, type ListsState, type Task, type TaskList } from './model';
import { sortByOrder } from './order';
import type { ListsStore } from './store';
import { readLeadingTime, timerMinutes } from './task-time';
import { isTaskDone } from './today';
import { useTimer, type TaskTimer } from './useTimer';

const TOAST_MS = 7000;
const NOT_LOADED = createInitialLists();

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

export type ListsDialog =
  | { type: 'task'; taskId: string }
  | { type: 'list'; listId?: string }
  | { type: 'paste'; text: string; listId?: string };

export interface AddOptions {
  listId?: string;
  daypart?: Daypart;
  afterTaskId?: string;
}

/** Everything the screens need to show and change lists. */
export interface Lists {
  state: ListsState;
  todayKey: string;
  toggleTask: ListsStore['toggleTask'];
  updateTask: ListsStore['updateTask'];
  updateList: ListsStore['updateList'];
  moveTask: ListsStore['moveTask'];
  moveList: ListsStore['moveList'];
  updateSettings: ListsStore['updateSettings'];
  addTask: (title: string, options?: AddOptions) => string;
  addList: ListsStore['addList'];
  deleteTask: (task: Task) => void;
  deleteList: (list: TaskList) => void;
  uncheckAll: (list: TaskList) => void;
  clearFinished: (list: TaskList) => void;
  addPasted: (lists: NewList[], options?: { skipDuplicates?: boolean; from?: string }) => void;
  replaceWithPasted: (lists: NewList[]) => void;
  replaceLists: ListsStore['replaceLists'];
  archiveItems: ListsStore['archiveItems'];
  restoreArchived: (list: TaskList) => void;
  clearEverything: () => void;
  timer: TaskTimer;
  startTimer: (task: Task) => void;
  chimeOn: boolean;
  setChimeOn: (on: boolean) => void;
  dialog: ListsDialog | null;
  openDialog: (dialog: ListsDialog) => void;
  closeDialog: () => void;
  toast: Toast | null;
  showToast: (message: string, action?: Toast['action']) => void;
  dismissToast: () => void;
}

export function countTasks(count: number) {
  return `${count} ${count === 1 ? 'task' : 'tasks'}`;
}

export function useLists(store: ListsStore, todayKey: string): Lists {
  const state = store.state ?? NOT_LOADED;
  const [dialog, setDialog] = useState<ListsDialog | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [chimeOn, setChime] = useState(isChimeOn);
  const toastCount = useRef(0);
  const chimeRef = useRef(chimeOn);
  chimeRef.current = chimeOn;

  const showToast = useCallback((message: string, action?: Toast['action']) => {
    toastCount.current += 1;
    setToast({ id: toastCount.current, message, action });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, TOAST_MS);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const onTimerDone = useCallback((taskId: string) => {
    store.countTimer(taskId);
    if (chimeRef.current) playChime();
    const current = store.getState();
    const task = current?.tasks.find((item) => item.id === taskId && !item.deleted);
    const list = current?.sections.find((item) => item.id === task?.sectionId);
    const canCheck = task && !isTaskDone(task, list, todayKey);
    showToast(
      task ? `Time’s up: ${task.title}` : 'Time’s up',
      canCheck ? { label: 'Mark done', run: () => store.setTasksDone([taskId], true) } : undefined,
    );
  }, [store, showToast, todayKey]);
  const timer = useTimer(onTimerDone, store.state !== null);

  const actions = useMemo(() => {
    const listTasks = (listId: string) => {
      const current = store.getState();
      return current ? liveTasks(current).filter((task) => task.sectionId === listId) : [];
    };
    const undo = (run: () => void) => ({ label: 'Undo', run });
    // Bringing the old copy back is an edit too, so it also reaches synced devices.
    const undoTo = (previous: ListsState | null) => undo(() => {
      if (previous) store.replaceLists(previous);
    });

    return {
      toggleTask: store.toggleTask,
      updateTask: store.updateTask,
      updateList: store.updateList,
      moveTask: store.moveTask,
      moveList: store.moveList,
      updateSettings: store.updateSettings,
      addList: store.addList,
      replaceLists: store.replaceLists,
      archiveItems: store.archiveItems,
      restoreArchived: (list: TaskList) => {
        store.restoreArchived(list.id);
        showToast(`Brought back “${list.title}”`);
      },
      addTask: (text: string, { listId, daypart, afterTaskId }: AddOptions = {}) => {
        const timed = readLeadingTime(text, daypart);
        const part = timed.startMin === undefined ? daypart : daypartForMinutes(timed.startMin);
        const fields: TaskFields = { ...timed, ...(part ? { daypart: part } : {}) };
        const lists = sortByOrder(liveLists(store.getState() ?? NOT_LOADED));
        const target = lists.find((list) => list.id === (listId ?? INBOX_ID)) ?? lists[0];
        // A new task shouldn't land out of sight.
        if (target?.collapsed && !part) store.updateList(target.id, { collapsed: false });
        return store.addTask(target?.id ?? store.addList({ title: 'Inbox' }), fields, afterTaskId);
      },
      deleteTask: (task: Task) => {
        store.deleteTasks([task.id]);
        showToast(`Deleted “${task.title.trim() || 'Untitled task'}”`, undo(() => store.restoreTasks([task.id])));
      },
      deleteList: (list: TaskList) => {
        const taskIds = listTasks(list.id).map((task) => task.id);
        store.deleteList(list.id);
        showToast(`Deleted “${list.title}”`, undo(() => store.restoreList(list.id, taskIds)));
      },
      uncheckAll: (list: TaskList) => {
        const ids = listTasks(list.id).filter((task) => isTaskDone(task, list, todayKey)).map((task) => task.id);
        store.setTasksDone(ids, false);
        showToast(`Unchecked ${countTasks(ids.length)}`, undo(() => store.setTasksDone(ids, true)));
      },
      clearFinished: (list: TaskList) => {
        const ids = listTasks(list.id).filter((task) => isTaskDone(task, list, todayKey)).map((task) => task.id);
        store.deleteTasks(ids);
        showToast(`Cleared ${countTasks(ids.length)}`, undo(() => store.restoreTasks(ids)));
      },
      addPasted: (lists: NewList[], { skipDuplicates, from }: { skipDuplicates?: boolean; from?: string } = {}) => {
        const receipt = store.importLists(lists, { skipDuplicates });
        if (!receipt.taskIds.length) {
          if (!from) showToast('Those tasks are already on your lists');
          return;
        }
        showToast(
          from ? `Copied ${countTasks(receipt.taskIds.length)} from ${from}` : `Added ${countTasks(receipt.taskIds.length)}`,
          undo(() => store.removeImported(receipt)),
        );
      },
      replaceWithPasted: (lists: NewList[]) => {
        const previous = store.getState();
        store.replaceWithLists(lists);
        showToast('Replaced your lists', undoTo(previous));
      },
      clearEverything: () => {
        const previous = store.getState();
        store.replaceWithLists([]);
        showToast('Cleared every list', undoTo(previous));
      },
    };
  }, [store, todayKey, showToast]);

  const setChimeOn = useCallback((on: boolean) => {
    saveChime(on);
    setChime(on);
    if (on) playChime();
  }, []);

  const startTimer = useCallback((task: Task) => {
    if (timer.timer?.taskId === task.id && timer.timer.phase === 'focus') {
      timer.toggle();
      return;
    }
    if (chimeRef.current) readyChime();
    timer.start(task.id, timerMinutes(task));
  }, [timer]);

  const closeDialog = useCallback(() => setDialog(null), []);

  return {
    ...actions,
    state,
    todayKey,
    timer,
    startTimer,
    chimeOn,
    setChimeOn,
    dialog,
    openDialog: setDialog,
    closeDialog,
    toast,
    showToast,
    dismissToast,
  };
}
