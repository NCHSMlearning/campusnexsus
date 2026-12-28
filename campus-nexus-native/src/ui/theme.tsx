import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const light = {
  dark: false, bg: '#FFF8F8', card: '#FFFFFF', sunken: '#F8E9EC', line: '#EAD4DA',
  text: '#0B1F3A', soft: '#4A5D78', faint: '#66768E',
  brand: '#7B1834', brandSoft: '#F5E4E9', onBrand: '#FFFFFF', gold: '#D9A441',
  good: '#0B6E4F', goodSoft: '#DDF3EA', warn: '#8A5300', warnSoft: '#FDEFD2', bad: '#B3261E', badSoft: '#FBE4E2',
  hero: ['#64142D', '#9A3150'] as const,
};
export type Colors = { [K in keyof typeof light]: (typeof light)[K] extends string ? string : (typeof light)[K] extends boolean ? boolean : readonly [string, string] };
const dark: Colors = {
  dark: true, bg: '#1A1015', card: '#281820', sunken: '#20141A', line: '#49303A',
  text: '#F2F6FC', soft: '#B4C3D8', faint: '#90A3BD',
  brand: '#E7A0B4', brandSoft: '#482432', onBrand: '#2A101A', gold: '#E4BD70',
  good: '#6FDDB2', goodSoft: '#103A30', warn: '#FFCB73', warnSoft: '#3D2E10', bad: '#FF9E96', badSoft: '#43201F',
  hero: ['#64142D', '#9A3150'],
};

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'cn.theme';
const Context = createContext<{ c: Colors; choice: ThemeChoice; setChoice: (v: ThemeChoice) => void }>({
  c: light, choice: 'system', setChoice: () => undefined,
});
export const useTheme = () => useContext(Context);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [choice, setStored] = useState<ThemeChoice>('light');
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then(v => { if (v === 'light' || v === 'dark') setStored(v); else if (v === 'system') setStored('light'); });
  }, []);
  const value = useMemo(() => ({
    c: choice === 'dark' ? dark : light,
    choice,
    setChoice: (v: ThemeChoice) => { setStored(v); void AsyncStorage.setItem(KEY, v); },
  }), [choice, system]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
