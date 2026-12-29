import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { baseColors, PaletteChoice } from './palette';
import { Button, Icon, s, Segments, Text } from './kit';
import { PALETTES, ThemeChoice, useTheme } from './theme';

/** Light or dark, and the colour set. */
export function AppearanceControls() {
  const { c, choice, setChoice, palette, setPalette, college } = useTheme();
  const options: { id: PaletteChoice; name: string; primary: string; accent: string }[] = [
    ...(college?.primary ? [{ id: 'auto' as const, name: 'My college', ...baseColors('auto', college) }] : []),
    ...Object.entries(PALETTES).map(([id, p]) => ({ ...p, id: id as PaletteChoice })),
  ];
  const picked = palette === 'auto' && !college?.primary ? 'campus' : palette;
  return (
    <View style={{ gap: 14 }}>
      <Segments<ThemeChoice> value={choice} onChange={setChoice} options={[
        { value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      <View style={a.grid}>
        {options.map(o => {
          const on = picked === o.id;
          return (
            <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${o.name} colours`}
              onPress={() => setPalette(o.id)} style={a.option}>
              <View style={[a.ring, { borderColor: on ? c.text : 'transparent' }]}>
                <View style={[a.swatch, { backgroundColor: o.primary }]}>
                  <View style={[a.accent, { backgroundColor: o.accent }]} />
                </View>
              </View>
              <Text variant="small" color={on ? c.text : c.soft} style={[s.center, on && s.bold]}>{o.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function AppearanceButton({ color }: { color: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Appearance" hitSlop={8} onPress={() => setOpen(true)} style={a.button}>
        <Icon name="color-palette" size={22} color={color} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close appearance" style={a.shade} onPress={() => setOpen(false)} />
        <View style={[a.sheet, { backgroundColor: c.card }]}>
          <Text variant="title">Appearance</Text>
          <AppearanceControls />
          <Button label="Done" onPress={() => setOpen(false)} />
        </View>
      </Modal>
    </>
  );
}

const a = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  option: { width: '25%', alignItems: 'center', gap: 4 },
  ring: { borderWidth: 2, borderRadius: 30, padding: 3 },
  swatch: { width: 46, height: 46, borderRadius: 23, overflow: 'hidden' },
  accent: { position: 'absolute', right: -8, bottom: -8, width: 32, height: 32, borderRadius: 16 },
  button: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF26', alignItems: 'center', justifyContent: 'center' },
  shade: { flex: 1, backgroundColor: '#00000066' },
  sheet: { padding: 22, paddingBottom: 34, gap: 18, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
});
