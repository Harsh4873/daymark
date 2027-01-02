import { describe, expect, it } from 'vitest';
import type { NewList } from './edits';
import { parsePaste } from './paste';

const INBOX = 'Inbox';
const paste = (text: string) => parsePaste(text, INBOX);
const titles = (list: NewList | undefined) => list?.tasks.map((task) => task.title);
const outline = (text: string) => Object.fromEntries(
  paste(text).lists.map((list) => [list.title, list.tasks.map((task) => `${task.daypart ?? 'any'}: ${task.title}`)]),
);

describe('lists', () => {
  it('puts tasks in the list named above them', () => {
    const { lists, taskCount } = paste('CSCE 671\n- [ ] Read the paper\n- [ ] Submit the folder URL');
    expect(lists).toHaveLength(1);
    expect(lists[0].title).toBe('CSCE 671');
    expect(titles(lists[0])).toEqual(['Read the paper', 'Submit the folder URL']);
    expect(taskCount).toBe(2);
  });

  it('reads a checked box as a finished task', () => {
    expect(paste('DAILY\n- [x] gym\n- [X] read\n- [ ] sleep\n✅ stretch\n☐ water').lists[0].tasks).toEqual([
      { title: 'gym', done: true },
      { title: 'read', done: true },
      { title: 'sleep', done: false },
      { title: 'stretch', done: true },
      { title: 'water', done: false },
    ]);
  });

  it('says which headings had nothing under them', () => {
    const result = paste('CLASSES\nCSCE 671\n- [ ] Read the paper\nCSCE 627\n- [ ] Check Canvas\nCall mom');
    expect(result.lists.map((list) => list.title)).toEqual(['CSCE 671', 'CSCE 627']);
    expect(result.leftOut).toEqual(['CLASSES', 'Call mom']);
  });

  it('treats a repeated heading as the same list', () => {
    const twice = paste('Todos -- Sep 4\nTodos -- Sep 4\n- [ ] one thing');
    expect(twice.lists.map((list) => list.title)).toEqual(['Todos -- Sep 4']);
    expect(twice.leftOut).toEqual([]);

    const later = paste('DAILY\n- [ ] gym\nEXTRAS\n- [ ] petition\nDAILY\n- [ ] sleep');
    expect(later.lists.map((list) => list.title)).toEqual(['DAILY', 'EXTRAS']);
    expect(titles(later.lists[0])).toEqual(['gym', 'sleep']);
  });

  it('takes markdown and a trailing colon off headings', () => {
    expect(paste('## **Life tasks:**\n- [ ] haircut').lists[0].title).toBe('Life tasks');
    expect(paste('*Errands*:\n- post office').lists[0].title).toBe('Errands');
  });

  it('reads every common kind of bullet', () => {
    const text = 'EXTRAS\n- career fair\n* apply to jobs\n1. read ISSS\n2) then CSCE\n• pack\n– call bank\n+ water plants';
    expect(titles(paste(text).lists[0])).toEqual([
      'career fair', 'apply to jobs', 'read ISSS', 'then CSCE', 'pack', 'call bank', 'water plants',
    ]);
  });

  it('puts tasks with no heading in the list it is given', () => {
    expect(paste('- [ ] loose task').lists).toEqual([{ title: INBOX, tasks: [{ title: 'loose task', done: false }] }]);
  });

  it('skips blank lines, rules and empty checkboxes', () => {
    const { lists } = paste('DAILY\n\n---\n- [ ]\n- [ ]    \n- [ ] real task\n***\n');
    expect(lists).toEqual([{ title: 'DAILY', tasks: [{ title: 'real task', done: false }] }]);
  });

  it('reads plain lines as tasks when nothing has a bullet', () => {
    expect(outline('Eggs\n\nRice\n')).toEqual({ Inbox: ['any: Eggs', 'any: Rice'] });
    expect(outline('Groceries:\nEggs\nRice\n# School\nEssay')).toEqual({
      Groceries: ['any: Eggs', 'any: Rice'],
      School: ['any: Essay'],
    });
  });

  it('keeps an indented line as a note on the task above it', () => {
    const { lists } = paste('Trip\n- Book hotel\n    Near the station\n    Two nights\n- Pack');
    expect(lists[0].tasks).toEqual([
      { title: 'Book hotel', done: false, notes: 'Near the station\nTwo nights' },
      { title: 'Pack', done: false },
    ]);
  });

  it('keeps the words of a task as they are', () => {
    const { lists } = paste('IOERGER / RIFTNSEQ\n- [ ] every LRT, hits, QC, pdtaR/S\n- 2 * 3 * 4 is **24**');
    expect(lists[0].title).toBe('IOERGER / RIFTNSEQ');
    expect(titles(lists[0])).toEqual(['every LRT, hits, QC, pdtaR/S', '2 * 3 * 4 is 24']);
  });

  it('cuts a very long title at the limit', () => {
    expect(paste(`NOTES\n- [ ] ${'x'.repeat(500)}`).lists[0].tasks[0].title).toHaveLength(400);
  });

  it('finds nothing in empty text or headings alone', () => {
    expect(paste('').taskCount).toBe(0);
    expect(paste('   \n\n  ').lists).toEqual([]);
    expect(paste('# CLASSES\n# CSCE 671')).toMatchObject({ lists: [], taskCount: 0, leftOut: ['CLASSES', 'CSCE 671'] });
  });

  it('reads a long outline into one list per section', () => {
    const result = paste([
      'Todos -- Sep 4', '', 'CLASSES', '', 'CSCE 671',
      '- [ ] Finish bio PDF (fill photo slots)',
      '- [ ] Read Peng et al. 2018 SpeechBubbles before Tue 9:35',
      '', 'CSCE 627', '- [ ] Review Sipser 2e section 1.2 / Ex. 1.41',
      '', 'LIFE TASKS', '- [ ] Tonight 6-8: Polo Barn trail (3869 F&B Rd)',
    ].join('\n'));
    expect(result.lists.map((list) => [list.title, list.tasks.length])).toEqual([
      ['CSCE 671', 2], ['CSCE 627', 1], ['LIFE TASKS', 1],
    ]);
    expect(titles(result.lists[2])).toEqual(['Tonight 6-8: Polo Barn trail (3869 F&B Rd)']);
    expect(result.leftOut).toEqual(['Todos -- Sep 4', 'CLASSES']);
  });
});

describe('time of day', () => {
  it('divides the tasks by the time headings', () => {
    expect(outline('Morning\n- Take vitamins\n- Walk\n\nAfternoon\n- Study 45 min\n\nEvening\n- Read')).toEqual({
      Inbox: ['morning: Take vitamins', 'morning: Walk', 'afternoon: Study 45 min', 'evening: Read'],
    });
  });

  it('works without bullets', () => {
    expect(outline('Morning\nTake vitamins\nWalk the dog\nEvening:\nRead')).toEqual({
      Inbox: ['morning: Take vitamins', 'morning: Walk the dog', 'evening: Read'],
    });
  });

  it('accepts the usual decorations on a time heading', () => {
    for (const heading of [
      '# Morning', '**Morning**', '☀️ Morning', '🌅 **Morning:**', 'MORNING', '[Morning]', 'In the morning',
      'Morning (7 to 9)', 'Morning (7:00 AM – 9:00 AM)', 'Morning - 7am-9am', 'Morning, 7-9am', '1. Morning', '- **Morning**',
      '--- Morning ---', '=== MORNING ===',
    ]) {
      expect(outline(`${heading}\n- Water`), heading).toEqual({ Inbox: ['morning: Water'] });
    }
    expect(outline('Tonight\n- Laundry\nAny time\n- Emails')).toEqual({ Inbox: ['evening: Laundry', 'any: Emails'] });
  });

  it('keeps untimed lists apart from the day', () => {
    expect(outline('Groceries\n- Eggs\n\nMorning\n- Walk\n\nPacking\n- Socks\n\nEvening\n- Read')).toEqual({
      Groceries: ['any: Eggs'],
      Inbox: ['morning: Walk', 'evening: Read'],
      Packing: ['any: Socks'],
    });
  });

  it('gives a list its own times when the time heading comes right after its name', () => {
    expect(outline('Monday\n\nMorning\n- Gym\n\nEvening\n- Cook\n\nTuesday\n\nMorning\n- Class')).toEqual({
      Monday: ['morning: Gym', 'evening: Cook'],
      Tuesday: ['morning: Class'],
    });
  });

  it('does not name a list after an introduction', () => {
    const result = paste('Here’s your plan for today:\n\nMorning\n- Walk');
    expect(result.lists.map((list) => list.title)).toEqual([INBOX]);
    expect(result.leftOut).toEqual(['Here’s your plan for today']);
  });

  it('makes a list out of a name that only starts with a time', () => {
    expect(outline('Morning routine\n- Brush teeth\n- Stretch\n\nEvening\n- Read')).toEqual({
      'Morning routine': ['morning: Brush teeth', 'morning: Stretch'],
      Inbox: ['evening: Read'],
    });
  });

  it('reads a heading that is indented under a task', () => {
    expect(outline('  Morning\n  - Walk\n  Afternoon\n  - Study')).toEqual({
      Inbox: ['morning: Walk', 'afternoon: Study'],
    });
  });

  it('reads a time written in front of a single task', () => {
    expect(outline('Morning: gym\nAfternoon: study for finals\nBuy milk')).toEqual({
      Inbox: ['morning: gym', 'afternoon: study for finals', 'any: Buy milk'],
    });
    expect(outline('- Evening: read 20 pages\n- Buy milk')).toEqual({
      Inbox: ['evening: read 20 pages', 'any: Buy milk'],
    });
    expect(outline('Morning: get moving\n- Stretch\n- Walk\nEvening - after class\n- Read')).toEqual({
      Inbox: ['morning: Stretch', 'morning: Walk', 'evening: Read'],
    });
  });

  it('marks a daily list, whichever heading says so', () => {
    const { lists } = paste('# Recovery (routine)\n## Morning\n- [ ] Drink water\n## Evening\n- [ ] No screens');
    expect(lists).toEqual([{
      title: 'Recovery',
      kind: 'routine',
      tasks: [
        { title: 'Drink water', done: false, daypart: 'morning' },
        { title: 'No screens', done: false, daypart: 'evening' },
      ],
    }]);
    expect(paste('Chores (daily)\n- Dishes').lists[0]).toMatchObject({ title: 'Chores', kind: 'routine' });
    expect(paste('Schedule (timebox)\n- Dishes').lists[0]).toEqual({ title: 'Schedule', tasks: [{ title: 'Dishes', done: false }] });
  });

  it('takes a clock time off the front of a task', () => {
    const { lists } = paste('- 9:00am-11:30am Deep work\n- 7pm Call home\n- 6:30 AM: Wake up\nAfternoon\n- 3:15 Review\nMorning\n- 7pm Dinner');
    expect(lists[0].tasks).toEqual([
      { title: 'Deep work', startMin: 540, durationMin: 150, done: false },
      { title: 'Call home', startMin: 1140, done: false },
      { title: 'Wake up', startMin: 390, done: false },
      { title: 'Review', startMin: 915, done: false, daypart: 'afternoon' },
      { title: 'Dinner', startMin: 1140, done: false, daypart: 'evening' },
    ]);
  });
});

describe('JSON', () => {
  it('reads lists with their details', () => {
    const result = paste(JSON.stringify({
      lists: [{
        title: 'Morning focus',
        kind: 'routine',
        color: '#5c8a6a',
        tasks: [
          { title: 'Stretch', daypart: 'morning', priority: 'high', notes: 'Slowly' },
          { title: 'Deep session', startMin: 540, durationMin: 60, color: '#4e5d94', points: 25 },
          { title: '   ' },
        ],
      }],
    }));
    expect(result).toEqual({
      format: 'json',
      taskCount: 2,
      leftOut: [],
      lists: [{
        title: 'Morning focus',
        kind: 'routine',
        color: '#5c8a6a',
        tasks: [
          { title: 'Stretch', done: false, daypart: 'morning', priority: 'high', notes: 'Slowly' },
          { title: 'Deep session', done: false, startMin: 540, durationMin: 60, color: '#4e5d94' },
        ],
      }],
    });
  });

  it('reads a backup, and skips what was deleted', () => {
    const backup = {
      storageFormat: 'slate-v1',
      savedAt: '2026-07-12T10:00:00.000Z',
      state: {
        version: 1,
        sections: [{ id: 's1', title: 'Schedule' }, { id: 's2', title: 'Gone', deleted: true }],
        tasks: [
          { id: 't1', sectionId: 's1', title: 'Plan the day', done: true },
          { id: 't2', sectionId: 's1', title: 'Deleted task', deleted: true },
          { id: 't3', sectionId: 's2', title: 'Task in a deleted list' },
        ],
      },
    };
    expect(paste(JSON.stringify(backup)).lists).toEqual([
      { title: 'Schedule', tasks: [{ title: 'Plan the day', done: true }] },
    ]);
  });

  it('drops details that make no sense', () => {
    const { lists } = paste(JSON.stringify({
      lists: [{ title: 'Test', kind: 'weird', tasks: [{ title: 'Item', startMin: 9999, durationMin: 1, daypart: 'midnight' }] }],
    }));
    expect(lists).toEqual([{ title: 'Test', tasks: [{ title: 'Item', done: false }] }]);
  });

  it('adds nothing from JSON that is cut off', () => {
    expect(paste('{ "lists": [').taskCount).toBe(0);
    expect(paste('[{"title":').taskCount).toBe(0);
  });
});
