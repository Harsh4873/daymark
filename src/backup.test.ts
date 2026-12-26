import { describe, expect, it } from 'vitest';
import savedLists from '../tests/fixtures/saved-lists.json';
import { buildBackup, readBackup } from './backup';
import { createPopulatedState } from './exampleTracker';
import { parseListsState } from './lists/parse';
import { parseTrackerState } from './store';

const lists = parseListsState(savedLists.state);
const tracker = parseTrackerState(JSON.parse(JSON.stringify(createPopulatedState())));

describe('backups', () => {
  it('hold habits and lists in one file', () => {
    expect(readBackup(buildBackup(tracker, lists))).toEqual({ tracker, lists });
  });

  it('from before Daymark had lists only change the habits', () => {
    const restored = readBackup(JSON.stringify(tracker));
    expect(restored.tracker).toEqual(tracker);
    expect(restored.lists).toBeUndefined();
  });

  it('from Slate only change the lists', () => {
    const restored = readBackup(JSON.stringify(savedLists.state));
    expect(restored.lists).toEqual(lists);
    expect(restored.tracker).toBeUndefined();
  });

  it('are refused as a whole when any part can’t be read', () => {
    expect(() => readBackup('not json')).toThrow('That file isn’t a Daymark backup.');
    expect(() => readBackup('null')).toThrow();
    expect(() => readBackup(JSON.stringify({ hello: 'world' }))).toThrow();
    expect(() => readBackup(JSON.stringify({ ...tracker, lists: { version: 9 } }))).toThrow();
  });
});
