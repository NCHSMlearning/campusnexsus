import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { baseColors, Colors, makeColors, PaletteChoice, PALETTES } from './palette';

export type { Colors, PaletteChoice };
export { PALETTES };
export type ThemeChoice = 'system' | 'light' | 'dark';
type College = { primary?: string | null; accent?: string | null } | null;
const KEY = 'cn.theme';
const PALETTE_KEY = 'cn.theme.palette';

type Theme = {
  c: Colors; choice: ThemeChoice; setChoice: (v: ThemeChoice) => void;
  palette: PaletteChoice; setPalette: (v: PaletteChoice) => void; college: College; setCollege: (v: College) => void;
};
const Context = createContext<Theme>({
  c: makeColors(PALETTES.campus.primary, PALETTES.campus.accent, false), choice: 'system', setChoice: () => undefined,
  palette: 'auto', setPalette: () => undefined, college: null, setCollege: () => undefined,
});
export const useTheme = () => useContext(Context);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [choice, setStored] = useState<ThemeChoice>('system');
  const [palette, setStoredPalette] = useState<PaletteChoice>('auto');
  const [college, setCollege] = useState<College>(null);
  useEffect(() => {
    void AsyncStorage.multiGet([KEY, PALETTE_KEY]).then(([[, mode], [, colors]]) => {
      if (mode === 'light' || mode === 'dark') setStored(mode);
      if (colors && (colors === 'auto' || colors in PALETTES)) setStoredPalette(colors as PaletteChoice);
    });
  }, []);
  const setChoice = useCallback((v: ThemeChoice) => { setStored(v); void AsyncStorage.setItem(KEY, v); }, []);
  const setPalette = useCallback((v: PaletteChoice) => { setStoredPalette(v); void AsyncStorage.setItem(PALETTE_KEY, v); }, []);
  const dark = choice === 'system' ? system === 'dark' : choice === 'dark';
  const value = useMemo(() => {
    const base = baseColors(palette, college);
    return { c: makeColors(base.primary, base.accent, dark), choice, setChoice, palette, setPalette, college, setCollege };
  }, [dark, choice, setChoice, palette, setPalette, college]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
