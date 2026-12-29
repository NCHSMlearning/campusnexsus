import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/** Makes the Android back button leave an in-screen page instead of closing the app. */
export function useBack(back: null | (() => unknown)) {
  useEffect(() => {
    if (!back) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
  }, [back]);
}
