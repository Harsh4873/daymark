import { useEffect, useRef, useState } from 'react';

/** Long enough to see the check, and to tap through a few rows before any of them move. */
const SETTLE_MS = 900;

/**
 * Finished rows go below the open ones, a moment after they are checked. This
 * returns the ones that are ready to move. `page` is what is on screen. When it
 * changes, everything on the new one is already in place.
 */
export function useSettled(finishedIds: string[], page = ''): ReadonlySet<string> {
  const [settled, setSettled] = useState(() => ({ page, ids: new Set(finishedIds) }));
  if (settled.page !== page) setSettled({ page, ids: new Set(finishedIds) });
  const latestIds = useRef(finishedIds);
  latestIds.current = finishedIds;
  const finished = finishedIds.join('\n');

  useEffect(() => {
    const timeout = window.setTimeout(() => setSettled({ page, ids: new Set(latestIds.current) }), SETTLE_MS);
    return () => window.clearTimeout(timeout);
  }, [page, finished]);

  return new Set(finishedIds.filter((id) => settled.ids.has(id)));
}
