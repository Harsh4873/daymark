import type { TimeSlot } from './model';

export type Daypart = Exclude<TimeSlot, 'anytime'>;

export const DAYPARTS: Daypart[] = ['morning', 'afternoon', 'evening'];

export const TIME_SLOTS: TimeSlot[] = [...DAYPARTS, 'anytime'];

export const SLOT_LABELS: Record<TimeSlot, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  anytime: 'Anytime',
};

const NOON = 12 * 60;
const EVENING = 17 * 60;

export function daypartForMinutes(minutes: number): Daypart {
  if (minutes < NOON) return 'morning';
  return minutes < EVENING ? 'afternoon' : 'evening';
}

export function currentDaypart(date = new Date()): Daypart {
  return daypartForMinutes(date.getHours() * 60 + date.getMinutes());
}
