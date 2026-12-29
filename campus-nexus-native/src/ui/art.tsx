/** The colourful cards used on the welcome page and in NurseIQ. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon, s, Text } from './kit';

type IconName = React.ComponentProps<typeof Icon>['name'];
export type Look = { colors: readonly [string, string]; icon: IconName; tag: string };
export const LOOKS: Record<string, Look> = {
  nclex: { colors: ['#6D5DF6', '#2A1E7A'], icon: 'pulse', tag: 'USA licensure' },
  fqe: { colors: ['#0FA895', '#06483F'], icon: 'globe', tag: 'Foreign qualification' },
  nck: { colors: ['#F2792B', '#8A2E0C'], icon: 'ribbon', tag: 'Kenya licensure' },
  iq: { colors: ['#7C3AED', '#B4235A'], icon: 'bulb', tag: '' },
  school: { colors: ['#2563EB', '#0B2A6F'], icon: 'school', tag: '' },
  exams: { colors: ['#0F9F7A', '#065044'], icon: 'create', tag: '' },
};
export const lookOf = (id: string): Look => LOOKS[id] ?? LOOKS.iq;

/** A gradient panel with soft rings and a heartbeat line; pressable when given onPress. */
export function Feature({ look, onPress, label, style, children }: {
  look: Look; onPress?: () => void; label?: string; style?: object; children: React.ReactNode;
}) {
  const body = (
    <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[f.panel, style]}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 320 180" preserveAspectRatio="xMaxYMid slice" pointerEvents="none">
        <Circle cx={290} cy={24} r={74} fill="#FFFFFF" opacity={0.09} />
        <Circle cx={318} cy={150} r={50} fill="#FFFFFF" opacity={0.07} />
        <Path d="M0 150 H170 l12 -28 16 54 14 -40 10 14 H320" stroke="#FFFFFF" strokeWidth={2.5} fill="none" opacity={0.16} />
      </Svg>
      {children}
    </LinearGradient>
  );
  if (!onPress) return <View style={f.shadow}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [f.shadow, f.grow, pressed && f.pressed]}>{body}</Pressable>;
}

export function Glass({ icon, size = 52 }: { icon: IconName; size?: number }) {
  return <View style={[f.glass, { width: size, height: size, borderRadius: size * 0.32 }]}><Icon name={icon} size={size * 0.52} color="#FFFFFF" /></View>;
}

export function Chip({ label }: { label: string }) {
  return <View style={f.chip}><Text variant="small" color="#FFFFFF" style={s.bold}>{label}</Text></View>;
}

export const white = '#FFFFFF';
export const faded = '#FFFFFFCC';
const f = StyleSheet.create({
  shadow: { borderRadius: 26, shadowColor: '#0B1030', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  grow: { flexGrow: 1 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.98 }] },
  panel: { borderRadius: 26, padding: 18, gap: 10, overflow: 'hidden', flexGrow: 1 },
  glass: { backgroundColor: '#FFFFFF26', borderWidth: 1, borderColor: '#FFFFFF40', alignItems: 'center', justifyContent: 'center' },
  chip: { backgroundColor: '#FFFFFF29', borderRadius: 99, paddingHorizontal: 11, paddingVertical: 5 },
});
