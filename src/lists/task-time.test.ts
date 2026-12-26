import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatClockRange,
  fromTimeInput,
  minutesInTitle,
  namesALength,
  readLeadingTime,
  taskDaypart,
  timerMinutes,
  toTimeInput,
} from './task-time';

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe('clock times', () => {
  it('shows minutes after midnight as a clock', () => {
    expect([0, 420, 430, 720, 810].map(formatClock)).toEqual(['12 AM', '7 AM', '7:10 AM', '12 PM', '1:30 PM']);
    expect(formatClockRange(540, 150)).toBe('9 AM to 11:30 AM');
    expect(formatClockRange(at(23, 30), 60)).toBe('11:30 PM to 12:30 AM');
    expect(formatClockRange(540)).toBe('9 AM');
  });

  it('goes to a time field and back', () => {
    expect(toTimeInput(555)).toBe('09:15');
    expect(toTimeInput(undefined)).toBe('');
    expect(fromTimeInput('09:15')).toBe(555);
    expect(fromTimeInput('')).toBeUndefined();
    expect(fromTimeInput('29:15')).toBeUndefined();
  });
});

describe('readLeadingTime', () => {
  it('takes a range off the front', () => {
    expect(readLeadingTime('9:00-11:30am Deep work')).toEqual({ title: 'Deep work', startMin: 540, durationMin: 150 });
    expect(readLeadingTime('7:00am-7:10am Morning prep')).toEqual({ title: 'Morning prep', startMin: 420, durationMin: 10 });
    expect(readLeadingTime('9-5pm Work')).toEqual({ title: 'Work', startMin: 540, durationMin: 480 });
    expect(readLeadingTime('1-2pm: Lunch')).toEqual({ title: 'Lunch', startMin: 780, durationMin: 60 });
    expect(readLeadingTime('11pm to 1am Night shift')).toEqual({ title: 'Night shift', startMin: at(23), durationMin: 120 });
    expect(readLeadingTime('2:00–3:30 Lab')).toEqual({ title: 'Lab', startMin: at(14), durationMin: 90 });
    expect(readLeadingTime('9 a.m. - 10 a.m. Standup')).toEqual({ title: 'Standup', startMin: 540, durationMin: 60 });
  });

  it('takes a single time off the front', () => {
    expect(readLeadingTime('7pm Call home')).toEqual({ title: 'Call home', startMin: at(19) });
    expect(readLeadingTime('13:45 - Meeting')).toEqual({ title: 'Meeting', startMin: at(13, 45) });
    expect(readLeadingTime('1:00pm (10m) Walk outside')).toEqual({ title: 'Walk outside', startMin: 780, durationMin: 10 });
  });

  it('uses the heading above to tell morning from afternoon', () => {
    expect(readLeadingTime('3:15 Review').startMin).toBe(at(15, 15));
    expect(readLeadingTime('8:30 Breakfast').startMin).toBe(at(8, 30));
    expect(readLeadingTime('8:30 Movie', 'evening').startMin).toBe(at(20, 30));
    expect(readLeadingTime('5:30 Run', 'morning').startMin).toBe(at(5, 30));
  });

  it('leaves amounts and ordinary titles alone', () => {
    for (const title of ['10-20 min walk', '2 eggs', '3 to 5 pages', '25:00 left', 'Read 1:1 notes', '7pm', '1984']) {
      expect(readLeadingTime(title), title).toEqual({ title });
    }
  });
});

describe('time of day', () => {
  it('comes from the choice, or else from the start time', () => {
    expect(taskDaypart({ daypart: 'evening', startMin: 420 })).toBe('evening');
    expect([419, at(12), at(17)].map((startMin) => taskDaypart({ startMin }))).toEqual(['morning', 'afternoon', 'evening']);
    expect(taskDaypart({})).toBeUndefined();
  });
});

describe('timer length', () => {
  it('reads the minutes a title asks for', () => {
    expect(minutesInTitle('Study 45 min')).toBe(45);
    expect(minutesInTitle('Complete one 45-minute session')).toBe(45);
    expect(minutesInTitle('Do 10–20 minutes of stretching')).toBe(15);
    expect(minutesInTitle('Read 1.5 hours')).toBe(90);
    expect(minutesInTitle('Call the 24 hour line')).toBeUndefined();
    expect(minutesInTitle('Finish 3 problems')).toBeUndefined();
  });

  it('falls back to the length of the task, then to 25 minutes', () => {
    expect(timerMinutes({ title: 'Focus', durationMin: 60 })).toBe(60);
    expect(timerMinutes({ title: 'Long reading', durationMin: 150 })).toBe(90);
    expect(timerMinutes({ title: 'Plain task' })).toBe(25);
    expect(namesALength({ title: 'Plain task' })).toBe(false);
    expect(namesALength({ title: 'Walk 20 min' })).toBe(true);
  });
});
