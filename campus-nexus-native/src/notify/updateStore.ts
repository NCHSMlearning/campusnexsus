import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Update } from '../data/actions';
import { findUpdate } from './update';

/** One look for updates shared by the pop-up and the dashboard card. */
const RECHECK_MS = 10 * 60 * 1000;
let found: Update | null = null;
let checkedAt = 0;
let looking = false;
const listeners = new Set<(u: Update | null) => void>();

export async function checkForUpdate(force = false): Promise<void> {
  if (looking || (!force && Date.now() - checkedAt < RECHECK_MS)) return;
  looking = true;
  try {
    const next = await findUpdate();
    checkedAt = Date.now();
    if (next) { found = next; listeners.forEach(tell => tell(found)); }
  } finally { looking = false; }
}

export function useUpdate(): Update | null {
  const [update, setUpdate] = useState(found);
  useEffect(() => {
    listeners.add(setUpdate);
    setUpdate(found);
    void checkForUpdate();
    // Also while the app is left open, and each time it comes back to the front.
    const timer = setInterval(() => void checkForUpdate(), 60 * 1000);
    const back = AppState.addEventListener('change', state => { if (state === 'active') void checkForUpdate(); });
    return () => { listeners.delete(setUpdate); clearInterval(timer); back.remove(); };
  }, []);
  return update;
}
