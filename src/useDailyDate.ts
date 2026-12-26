import { useCallback, useEffect, useState } from 'react';
import { clampToToday, fromDateKey, toDateKey } from './dates';
import { currentDaypart } from './day-slots';
import { followCurrentDay, watchLocalDay } from './local-day';

export function useDailyDate() {
  const [todayKey, setTodayKey] = useState(() => toDateKey(new Date()));
  const [selectedKey, setSelectedKey] = useState(todayKey);

  useEffect(() => watchLocalDay(todayKey, (today, previousToday) => {
    setTodayKey(today);
    setSelectedKey((selected) => followCurrentDay(selected, previousToday, today));
  }), [todayKey]);

  const setDailyDate = useCallback((date: Date) => {
    setSelectedKey(toDateKey(clampToToday(date)));
  }, []);

  return { dailyDate: fromDateKey(selectedKey), setDailyDate, todayKey };
}

/** Morning, afternoon or evening. Moves on by itself while the page stays open. */
export function useCurrentDaypart() {
  const [daypart, setDaypart] = useState(() => currentDaypart());

  useEffect(() => {
    const update = () => setDaypart(currentDaypart());
    const interval = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', update);
    };
  }, []);

  return daypart;
}
