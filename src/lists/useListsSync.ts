import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { daymarkFirestore } from '../firebase';
import { omitUndefinedDeep } from '../sync-core';
import type { ListsChange } from './edits';
import { createInitialLists } from './model';
import { parseListsState } from './parse';
import type { ListsStore } from './store';
import { assembleCloudLists, isCloudRoot, resolveInitialLists, serializeRoot, type CloudListsRoot } from './sync-core';

const WRITE_BATCH_SIZE = 450;
const RETRY_MS = 15_000;
const UNREADABLE = 'The synced copy of your lists couldn’t be read.';
// Slate's cloud collection. The email script files tasks here as well.
const ROOT = 'slate_users';
const COLLECTIONS = ['sections', 'tasks'] as const;
type CollectionName = (typeof COLLECTIONS)[number];

export type ListsSyncStatus = 'synced' | 'syncing' | 'offline' | 'local' | 'action-needed';

export interface ListsSync {
  status: ListsSyncStatus;
  message?: string;
  stop: () => void;
}

interface Snapshot {
  documents: unknown[];
  ready: boolean;
  fromCache: boolean;
}

function describeError(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  if (code.includes('permission-denied')) return 'Your lists couldn’t sync with this account. They’re still saved here.';
  return error instanceof Error && error.message === UNREADABLE
    ? error.message
    : 'Your lists didn’t finish syncing. They’re still saved here.';
}

/** Syncs lists for whoever is signed in. `vaultId` comes from the habit sync, so one sign-in covers both. */
export function useListsSync(store: ListsStore, vaultId: string | null): ListsSync {
  const [status, setStatus] = useState<ListsSyncStatus>('local');
  const [message, setMessage] = useState<string>();
  const stopRef = useRef<() => void>(() => undefined);
  const { getState, mergeSynced, subscribe } = store;
  const loaded = store.state !== null;

  useEffect(() => {
    if (!vaultId || !loaded) {
      setStatus('local');
      setMessage(undefined);
      return;
    }
    const vault = vaultId;
    let stopped = false;
    let connecting = false;
    // Set once this device has merged with the cloud. Until then edits only wait
    // here, because the merge decides which of them are newer.
    let merged = false;
    let pendingWrites = 0;
    let failed = false;
    let retryTimer: number | undefined;
    let root: CloudListsRoot | null = null;
    let rootReady = false;
    const unsubscribers: Unsubscribe[] = [];
    const cloud: Record<CollectionName, Snapshot> = {
      sections: { documents: [], ready: false, fromCache: true },
      tasks: { documents: [], ready: false, fromCache: true },
    };

    const rootReference = doc(daymarkFirestore, ROOT, vault);
    const itemReference = (name: CollectionName, id: string) => doc(daymarkFirestore, ROOT, vault, name, id);

    function report(next: ListsSyncStatus, detail?: string) {
      if (stopped) return;
      setStatus(next);
      setMessage(detail);
    }

    function reportProgress() {
      if (failed) return;
      if (!navigator.onLine) report('offline');
      else report(pendingWrites || !unsubscribers.length ? 'syncing' : 'synced');
    }

    function reportError(error: unknown) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
      if (!navigator.onLine || code.includes('unavailable')) {
        report('offline');
        return;
      }
      failed = true;
      report('action-needed', describeError(error));
    }

    function stopListening() {
      unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
      merged = false;
      rootReady = false;
      for (const name of COLLECTIONS) cloud[name] = { documents: [], ready: false, fromCache: true };
    }

    function onListenError(error: unknown) {
      stopListening();
      reportError(error);
    }

    async function send({ lists, tasks, settings }: ListsChange) {
      const writes: Array<{ reference: DocumentReference<DocumentData>; data: DocumentData }> = [
        ...lists.map((list) => ({ reference: itemReference('sections', list.id), data: omitUndefinedDeep({ ...list }) })),
        ...tasks.map((task) => ({ reference: itemReference('tasks', task.id), data: omitUndefinedDeep({ ...task }) })),
        ...(settings ? [{ reference: rootReference, data: { ...serializeRoot(settings) } }] : []),
      ];
      if (!writes.length) return;
      pendingWrites += 1;
      reportProgress();
      try {
        const batches: Array<Promise<void>> = [];
        for (let index = 0; index < writes.length; index += WRITE_BATCH_SIZE) {
          const batch = writeBatch(daymarkFirestore);
          writes.slice(index, index + WRITE_BATCH_SIZE).forEach(({ reference, data }) => batch.set(reference, data));
          batches.push(batch.commit());
        }
        await Promise.all(batches);
      } finally {
        pendingWrites -= 1;
      }
      reportProgress();
    }

    function applyCloud() {
      if (stopped || !rootReady || !COLLECTIONS.every((name) => cloud[name].ready)) return;
      try {
        mergeSynced(parseListsState(
          assembleCloudLists(root, cloud.sections.documents, cloud.tasks.documents),
          { skipUnreadable: true },
        ));
        if (COLLECTIONS.some((name) => cloud[name].fromCache)) report(navigator.onLine ? 'syncing' : 'offline');
        else reportProgress();
      } catch {
        reportError(new Error(UNREADABLE));
      }
    }

    function listen() {
      unsubscribers.push(onSnapshot(rootReference, (snapshot) => {
        const data = snapshot.exists() ? snapshot.data() : null;
        if (data && !isCloudRoot(data)) {
          reportError(new Error(UNREADABLE));
          return;
        }
        root = data;
        rootReady = true;
        applyCloud();
      }, onListenError));
      for (const name of COLLECTIONS) {
        unsubscribers.push(onSnapshot(
          collection(daymarkFirestore, ROOT, vault, name),
          { includeMetadataChanges: true },
          (snapshot) => {
            cloud[name] = {
              documents: snapshot.docs.map((item) => item.data()),
              ready: true,
              fromCache: snapshot.metadata.fromCache,
            };
            applyCloud();
          },
          onListenError,
        ));
      }
    }

    async function readCloud() {
      const [rootSnapshot, sections, tasks] = await Promise.all([
        getDocFromServer(rootReference),
        getDocsFromServer(collection(daymarkFirestore, ROOT, vault, 'sections')),
        getDocsFromServer(collection(daymarkFirestore, ROOT, vault, 'tasks')),
      ]);
      const data = rootSnapshot.exists() ? rootSnapshot.data() : null;
      if (data && !isCloudRoot(data)) throw new Error(UNREADABLE);
      if (!data && sections.empty && tasks.empty) return null;
      try {
        return parseListsState(assembleCloudLists(
          data,
          sections.docs.map((item) => item.data()),
          tasks.docs.map((item) => item.data()),
        ), { skipUnreadable: true });
      } catch {
        throw new Error(UNREADABLE);
      }
    }

    async function connect() {
      if (connecting || stopped || unsubscribers.length) return;
      connecting = true;
      failed = false;
      window.clearTimeout(retryTimer);
      reportProgress();
      try {
        const saved = await readCloud();
        if (stopped) return;
        const first = resolveInitialLists(getState() ?? createInitialLists(), saved);
        merged = true;
        mergeSynced(first.state);
        await send({
          lists: first.uploadLists,
          tasks: first.uploadTasks,
          ...(first.uploadRoot ? { settings: first.state.settings } : {}),
        });
        if (stopped) return;
        listen();
        reportProgress();
      } catch (error) {
        merged = false;
        reportError(error);
        if (!stopped && !failed && navigator.onLine) retryTimer = window.setTimeout(() => void connect(), RETRY_MS);
      } finally {
        connecting = false;
      }
    }

    const unsubscribeChanges = subscribe((change) => {
      if (merged) void send(change).catch(reportError);
    });

    function onConnectionChange() {
      if (navigator.onLine && failed) stopListening();
      if (navigator.onLine && !unsubscribers.length) void connect();
      else reportProgress();
    }

    function stop() {
      stopped = true;
      window.clearTimeout(retryTimer);
      unsubscribeChanges();
      stopListening();
      window.removeEventListener('online', onConnectionChange);
      window.removeEventListener('offline', onConnectionChange);
    }

    stopRef.current = stop;
    window.addEventListener('online', onConnectionChange);
    window.addEventListener('offline', onConnectionChange);
    void connect();
    return stop;
  }, [vaultId, loaded, getState, mergeSynced, subscribe]);

  const stop = useCallback(() => stopRef.current(), []);

  return { status, message, stop };
}
