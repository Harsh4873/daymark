import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as edits from './edits';
import type { ListFields, ListPatch, ListsChange, NewList, TaskFields, TaskPatch } from './edits';
import { createInitialLists, makeId, type ListsSettings, type ListsState } from './model';
import { parseListsState } from './parse';
import { mergeLists, sameLists, timestampAfterState } from './sync-core';

// These names go back to Slate. Changing them would leave saved lists behind,
// and the Today page on the main site reads the same key.
const DATABASE_NAME = 'slate-todo';
const DATABASE_VERSION = 1;
const STORE_NAME = 'slate-state';
const STATE_KEY = 'current';
export const LISTS_LOCAL_KEY = 'slate-todo-state-v1';
const RECOVERY_PREFIX = 'slate-recovery';
const STORAGE_FORMAT = 'slate-v1';
const OTHER_KEYS = ['daymark-timer-v1', 'slate-momentum-v1', 'slate-pomodoro-runtime-v1'];
const INDEXEDDB_SAVE_DELAY_MS = 180;

const UNREADABLE_COPY = 'One saved copy of your lists couldn’t be read, so the most recent one that works is shown.';
const STORAGE_BLOCKED = 'This browser is blocking storage, so your lists won’t be saved. Download a backup before you close this page.';

export interface ListsEnvelope {
  storageFormat: typeof STORAGE_FORMAT;
  savedAt: string;
  state: ListsState;
}

export function buildListsEnvelope(state: ListsState, savedAt = new Date()): ListsEnvelope {
  return { storageFormat: STORAGE_FORMAT, savedAt: savedAt.toISOString(), state };
}

interface SavedCopy {
  state: ListsState;
  savedAt: number;
}

export function readListsEnvelope(value: unknown): SavedCopy | null {
  if (!value || typeof value !== 'object') return null;
  const envelope = value as Partial<ListsEnvelope>;
  if (envelope.storageFormat !== STORAGE_FORMAT || !envelope.state) {
    return { state: parseListsState(value), savedAt: 0 };
  }
  const savedAt = Date.parse(envelope.savedAt ?? '');
  return { state: parseListsState(envelope.state), savedAt: Number.isFinite(savedAt) ? savedAt : 0 };
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  if (!database) throw new Error('This browser is blocking storage.');
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = run(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

function keepUnreadableCopy(text: string) {
  try {
    localStorage.setItem(`${RECOVERY_PREFIX}-${new Date().toISOString()}-${LISTS_LOCAL_KEY}`, text);
  } catch {
    // There may be no room for it.
  }
}

async function loadLists(): Promise<{ state: ListsState; warning?: string }> {
  const copies: SavedCopy[] = [];
  let warning: string | undefined;

  let text: string | null = null;
  try {
    text = localStorage.getItem(LISTS_LOCAL_KEY);
  } catch {
    // Storage is blocked. The save below reports it.
  }
  if (text) {
    try {
      const copy = readListsEnvelope(JSON.parse(text));
      if (copy) copies.push(copy);
    } catch {
      keepUnreadableCopy(text);
      warning = UNREADABLE_COPY;
    }
  }

  let stored: unknown = null;
  try {
    stored = await withStore('readonly', (store) => store.get(STATE_KEY));
  } catch {
    // Private windows often have no database. The other copy is enough.
  }
  if (stored) {
    try {
      const copy = readListsEnvelope(stored);
      if (copy) copies.push(copy);
    } catch {
      warning = UNREADABLE_COPY;
    }
  }

  const newest = copies.sort((left, right) => right.savedAt - left.savedAt)[0];
  return { state: newest?.state ?? createInitialLists(), warning };
}

export type ListsChangeListener = (change: ListsChange) => void;

export interface ImportReceipt {
  listIds: string[];
  taskIds: string[];
}

export interface ListsStore {
  state: ListsState | null;
  warning?: string;
  getState: () => ListsState | null;
  addList: (fields: ListFields) => string;
  updateList: (listId: string, patch: ListPatch) => void;
  moveList: (listId: string, direction: -1 | 1) => void;
  deleteList: (listId: string) => void;
  restoreList: (listId: string, taskIds: string[]) => void;
  addTask: (listId: string, fields: TaskFields, afterTaskId?: string) => string;
  updateTask: (taskId: string, patch: TaskPatch) => void;
  toggleTask: (taskId: string) => void;
  setTasksDone: (taskIds: string[], done: boolean) => void;
  moveTask: (taskId: string, listId: string, beforeTaskId: string | null) => void;
  deleteTasks: (taskIds: string[]) => void;
  restoreTasks: (taskIds: string[]) => void;
  countTimer: (taskId: string) => void;
  importLists: (lists: NewList[], options?: { skipDuplicates?: boolean }) => ImportReceipt;
  removeImported: (receipt: ImportReceipt) => void;
  /** Starts over with one Inbox and these lists. */
  replaceWithLists: (lists: NewList[]) => void;
  updateSettings: (patch: Partial<Pick<ListsSettings, 'hideCompleted'>>) => void;
  replaceLists: (state: ListsState) => void;
  archiveItems: (items: { listIds?: string[]; taskIds?: string[] }) => void;
  restoreArchived: (listId: string) => void;
  mergeSynced: (incoming: ListsState) => void;
  subscribe: (listener: ListsChangeListener) => () => void;
  clearLocalData: () => Promise<void>;
}

export function useListsStore(): ListsStore {
  const [state, setState] = useState<ListsState | null>(null);
  const [warning, setWarning] = useState<string>();
  const stateRef = useRef<ListsState | null>(null);
  const savingPausedRef = useRef(false);
  const pendingSavesRef = useRef(new Set<Promise<void>>());
  const saveTimerRef = useRef<number>();
  const lastSavedTextRef = useRef<string>();
  const listenersRef = useRef(new Set<ListsChangeListener>());

  const publish = useCallback((next: ListsState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const mergeSynced = useCallback((incoming: ListsState) => {
    const current = stateRef.current;
    if (!current) return;
    const merged = mergeLists(current, incoming);
    if (!sameLists(merged, current)) publish(merged);
  }, [publish]);

  useEffect(() => {
    let cancelled = false;
    void loadLists().then((loaded) => {
      if (cancelled) return;
      setWarning(loaded.warning);
      publish(loaded.state);
    });
    return () => {
      cancelled = true;
    };
  }, [publish]);

  useEffect(() => {
    if (!state || savingPausedRef.current) return;

    // Another tab may have saved since this one last did. Keep its changes too.
    let toSave = state;
    try {
      const existing = localStorage.getItem(LISTS_LOCAL_KEY);
      if (existing && existing !== lastSavedTextRef.current) {
        const copy = readListsEnvelope(JSON.parse(existing));
        if (copy) toSave = mergeLists(state, copy.state);
      }
    } catch {
      // An unreadable copy was already set aside when the page loaded.
    }

    const envelope = buildListsEnvelope(toSave);
    let savedLocally = false;
    try {
      const text = JSON.stringify(envelope);
      localStorage.setItem(LISTS_LOCAL_KEY, text);
      lastSavedTextRef.current = text;
      savedLocally = true;
    } catch {
      // Storage is full or blocked. The database copy below may still work.
    }

    const saveToDatabase = () => {
      const save = withStore('readwrite', (store) => store.put(envelope, STATE_KEY))
        .then(() => setWarning((current) => (current === STORAGE_BLOCKED ? undefined : current)))
        .catch(() => {
          if (!savedLocally) setWarning(STORAGE_BLOCKED);
        })
        .finally(() => pendingSavesRef.current.delete(save));
      pendingSavesRef.current.add(save);
    };
    if (!savedLocally) {
      saveToDatabase();
      return;
    }
    saveTimerRef.current = window.setTimeout(saveToDatabase, INDEXEDDB_SAVE_DELAY_MS);
    return () => window.clearTimeout(saveTimerRef.current);
  }, [state]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== LISTS_LOCAL_KEY || !event.newValue || event.newValue === lastSavedTextRef.current) return;
      try {
        const copy = readListsEnvelope(JSON.parse(event.newValue));
        if (copy) mergeSynced(copy.state);
      } catch {
        // Keep this tab's copy.
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [mergeSynced]);

  const edit = useCallback((change: (current: ListsState, now: string) => ListsState) => {
    const previous = stateRef.current;
    if (!previous) return;
    const next = change(previous, timestampAfterState(previous));
    if (next === previous) return;
    publish(next);
    const changed = edits.describeChange(previous, next);
    listenersRef.current.forEach((listener) => listener(changed));
  }, [publish]);

  const clearLocalData = useCallback(async () => {
    savingPausedRef.current = true;
    window.clearTimeout(saveTimerRef.current);
    await Promise.allSettled([...pendingSavesRef.current]);
    try {
      for (const key of Object.keys(localStorage)) {
        if (key === LISTS_LOCAL_KEY || OTHER_KEYS.includes(key) || key.startsWith(RECOVERY_PREFIX)) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Nothing was saved there if storage is blocked.
    }
    await withStore('readwrite', (store) => store.clear()).catch(() => undefined);
    lastSavedTextRef.current = undefined;
    publish(createInitialLists());
    savingPausedRef.current = false;
  }, [publish]);

  const actions = useMemo(() => ({
    getState: () => stateRef.current,
    addList: (fields: ListFields) => {
      const id = makeId('list');
      edit((current, now) => edits.addList(current, now, { ...fields, id }));
      return id;
    },
    updateList: (listId: string, patch: ListPatch) => edit((current, now) => edits.updateList(current, now, listId, patch)),
    moveList: (listId: string, direction: -1 | 1) => edit((current, now) => edits.moveList(current, now, listId, direction)),
    deleteList: (listId: string) => edit((current, now) => edits.deleteList(current, now, listId)),
    restoreList: (listId: string, taskIds: string[]) => edit((current, now) => edits.restoreList(current, now, listId, taskIds)),
    addTask: (listId: string, fields: TaskFields, afterTaskId?: string) => {
      const id = makeId('task');
      edit((current, now) => edits.addTask(current, now, listId, { ...fields, id }, afterTaskId));
      return id;
    },
    updateTask: (taskId: string, patch: TaskPatch) => edit((current, now) => edits.updateTask(current, now, taskId, patch)),
    toggleTask: (taskId: string) => edit((current, now) => edits.toggleTask(current, now, taskId)),
    setTasksDone: (taskIds: string[], done: boolean) => edit((current, now) => (
      edits.setTasksDone(current, now, taskIds, done, new Date().toISOString())
    )),
    moveTask: (taskId: string, listId: string, beforeTaskId: string | null) => edit((current, now) => (
      edits.moveTask(current, now, taskId, listId, beforeTaskId)
    )),
    deleteTasks: (taskIds: string[]) => edit((current, now) => edits.deleteTasks(current, now, taskIds)),
    restoreTasks: (taskIds: string[]) => edit((current, now) => edits.restoreTasks(current, now, taskIds)),
    countTimer: (taskId: string) => edit((current, now) => edits.countTimer(current, now, taskId)),
    importLists: (lists: NewList[], options?: { skipDuplicates?: boolean }) => {
      let receipt: ImportReceipt = { listIds: [], taskIds: [] };
      edit((current, now) => {
        const result = edits.importLists(current, now, lists, { ...options, checkedAt: new Date().toISOString() });
        receipt = { listIds: result.listIds, taskIds: result.taskIds };
        return result.state;
      });
      return receipt;
    },
    removeImported: (receipt: ImportReceipt) => edit((current, now) => (
      edits.removeImported(current, now, receipt.listIds, receipt.taskIds)
    )),
    replaceWithLists: (lists: NewList[]) => edit((current, now) => {
      const empty = { ...createInitialLists(now), settings: current.settings };
      return edits.replaceLists(current, now, edits.importLists(empty, now, lists).state);
    }),
    updateSettings: (patch: Partial<Pick<ListsSettings, 'hideCompleted'>>) => edit((current, now) => (
      edits.updateSettings(current, now, patch)
    )),
    replaceLists: (incoming: ListsState) => edit((current, now) => edits.replaceLists(current, now, incoming)),
    archiveItems: (items: { listIds?: string[]; taskIds?: string[] }) => edit((current, now) => edits.archiveItems(current, now, items)),
    restoreArchived: (listId: string) => edit((current, now) => edits.restoreArchived(current, now, listId)),
    subscribe: (listener: ListsChangeListener) => {
      listenersRef.current.add(listener);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
  }), [edit]);

  return useMemo(
    () => ({ ...actions, state, warning, mergeSynced, clearLocalData }),
    [actions, state, warning, mergeSynced, clearLocalData],
  );
}
