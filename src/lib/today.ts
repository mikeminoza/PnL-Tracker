import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { todayKey, type DateKey } from './dates';

/** Until just after the next local midnight, at most an hour, so a changed clock or time zone is noticed. */
function untilTomorrow(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.min(next.getTime() - now.getTime(), 60 * 60_000);
}

/**
 * Today's date, moving on at midnight and when the app comes back to the foreground. For screens that
 * stay open (the tabs) and show "today": left overnight, they'd otherwise keep showing yesterday.
 */
export function useToday(): DateKey {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      setToday(todayKey());
      clearTimeout(timer);
      timer = setTimeout(check, untilTomorrow());
    };
    timer = setTimeout(check, untilTomorrow());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return today;
}
