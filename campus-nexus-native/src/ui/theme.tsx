import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const light = {
  dark: false, bg: '#F3F6FB', card: '#FFFFFF', sunken: '#E8EEF7', line: '#DCE4F0',
  text: '#0B1F3A', soft: '#4A5D78', faint: '#66768E',
  brand: '#0A3F8F', brandSoft: '#E3ECFA', onBrand: '#FFFFFF', gold: '#FFB81C',
  good: '#0B6E4F', goodSoft: '#DDF3EA', warn: '#8A5300', warnSoft: '#FDEFD2', bad: '#B3261E', badSoft: '#FBE4E2',
  hero: ['#062B57', '#0B4FA8'] as const,
};
export type Colors = { [K in keyof typeof light]: (typeof light)[K] extends string ? string : (typeof light)[K] extends boolean ? boolean : readonly [string, string] };
const dark: Colors = {
  dark: true, bg: '#071425', card: '#10223A', sunken: '#0B1A2E', line: '#1F3654',
  text: '#F2F6FC', soft: '#B4C3D8', faint: '#90A3BD',
  brand: '#7FB2FF', brandSoft: '#17335A', onBrand: '#06203F', gold: '#FFC94D',
  good: '#6FDDB2', goodSoft: '#103A30', warn: '#FFCB73', warnSoft: '#3D2E10', bad: '#FF9E96', badSoft: '#43201F',
  hero: ['#0B3261', '#0E4C9C'],
};

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'cn.theme';
const Context = createContext<{ c: Colors; choice: ThemeChoice; setChoice: (v: ThemeChoice) => void }>({
  c: light, choice: 'system', setChoice: () => undefined,
});
export const useTheme = () => useContext(Context);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [choice, setStored] = useState<ThemeChoice>('system');
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then(v => { if (v === 'light' || v === 'dark') setStored(v); });
  }, []);
  const value = useMemo(() => ({
    c: (choice === 'system' ? system : choice) === 'dark' ? dark : light,
    choice,
    setChoice: (v: ThemeChoice) => { setStored(v); void AsyncStorage.setItem(KEY, v); },
  }), [choice, system]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
