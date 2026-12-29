import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Modal, StyleSheet, View } from 'react-native';
import { Text } from './kit';
import { useTheme } from './theme';

const emblem = require('../../assets/emblem.png');

/** Fades and lifts its children into place; `order` staggers a list. */
export function Enter({ order = 0, children }: { order?: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay: order * 90, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, order]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>{children}</Animated.View>;
}

function useLoop(duration: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, duration]);
  return v;
}

/** The logo inside two turning rings. */
export function Spinner() {
  const { c } = useTheme();
  const turn = useLoop(1100);
  const back = useLoop(1800);
  const spin = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counter = back.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });
  return (
    <View style={m.box} accessibilityRole="progressbar">
      <Animated.View style={[m.ring, { borderTopColor: c.brand, borderRightColor: c.brand, transform: [{ rotate: spin }] }]} />
      <Animated.View style={[m.ring, m.inner, { borderBottomColor: c.gold, borderLeftColor: c.gold, transform: [{ rotate: counter }] }]} />
      <View style={m.plate}><Image source={emblem} style={m.emblem} resizeMode="contain" /></View>
    </View>
  );
}

export function LoadingOverlay({ visible, title, detail }: { visible: boolean; title: string; detail?: string }) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={[m.full, { backgroundColor: c.bg }]}>
        <Spinner />
        <Text variant="title">{title}</Text>
        {!!detail && <Text color={c.soft}>{detail}</Text>}
      </View>
    </Modal>
  );
}

const m = StyleSheet.create({
  box: { width: 148, height: 148, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  ring: { position: 'absolute', width: 148, height: 148, borderRadius: 74, borderWidth: 4, borderColor: 'transparent' },
  inner: { width: 126, height: 126, borderRadius: 63 },
  plate: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  emblem: { width: 72, height: 72 },
  full: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
