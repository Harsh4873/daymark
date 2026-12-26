import { INBOX_ID, type ListsState, type Task, type TaskList } from './model';

/** Shared by the tests in this folder. */
export const NOW = '2026-07-12T10:00:00.000Z';
export const LATER = '2026-07-12T11:00:00.000Z';

export function list(id: string, overrides: Partial<TaskList> = {}): TaskList {
  return { id, title: id, color: '#3a6ea5', order: 1000, collapsed: false, createdAt: NOW, updatedAt: NOW, ...overrides };
}

export function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    sectionId: INBOX_ID,
    title: id,
    notes: '',
    done: false,
    order: 1000,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function lists(sections: TaskList[], tasks: Task[] = []): ListsState {
  return { version: 1, settings: { theme: 'system', hideCompleted: false, updatedAt: NOW }, sections, tasks };
}

export const inbox = list(INBOX_ID, { title: 'Inbox' });
