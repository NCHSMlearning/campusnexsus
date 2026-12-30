/** Full-screen "something is happening" states: a turning loader, then an animated tick or cross. */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, View } from 'react-native';
import { Button, Icon, s, Text } from './kit';
import { Spinner } from './motion';
import { useTheme } from './theme';

export type Outcome = 'working' | 'good' | 'bad' | 'wait';

/** Pops in when it first appears. */
export function Result({ state, size = 110 }: { state: Exclude<Outcome, 'working'>; size?: number }) {
  const { c } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0); ring.setValue(0);
    Animated.parallel([
      Animated.spring(v, { toValue: 1, friction: 4, tension: 90, useNativeDriver: true }),
      Animated.timing(ring, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [v, ring, state]);
  const [icon, color] = state === 'good' ? ['checkmark' as const, c.good] : state === 'bad' ? ['close' as const, c.bad] : ['time' as const, c.warn];
  const circle = { width: size, height: size, borderRadius: size / 2, backgroundColor: color };
  return (
    <View style={{ width: size * 1.5, height: size * 1.5, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[circle, { position: 'absolute', opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }]} />
      <Animated.View style={[circle, p.middle, { transform: [{ scale: v }] }]}><Icon name={icon} size={size * 0.6} color="#FFFFFF" /></Animated.View>
    </View>
  );
}

export function ProgressOverlay({ visible, state, title, detail, steps, step = 0, onClose, closeLabel = 'Done' }: {
  visible: boolean; state: Outcome; title: string; detail?: string; steps?: string[]; step?: number; onClose?: () => void; closeLabel?: string;
}) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose ?? (() => undefined)}>
      <View accessibilityLiveRegion="polite" style={[p.full, { backgroundColor: c.bg }]}>
        {state === 'working' ? <Spinner /> : <Result state={state} />}
        <Text variant="title" style={s.center}>{title}</Text>
        {!!detail && <Text color={c.soft} style={s.center}>{detail}</Text>}
        {steps && (
          <View style={p.steps}>{steps.map((label, i) => {
            const done = i < step, now = i === step;
            return (
              <View key={label} style={s.inline}>
                <Icon name={done ? 'checkmark-circle' : now && state === 'bad' ? 'close-circle' : now ? 'ellipse' : 'ellipse-outline'} size={22}
                  color={done ? c.good : now ? (state === 'bad' ? c.bad : c.brand) : c.faint} />
                <Text variant="strong" color={done || now ? c.text : c.faint}>{label}</Text>
              </View>
            );
          })}</View>
        )}
        {onClose && <View style={p.close}><Button label={closeLabel} onPress={onClose} /></View>}
      </View>
    </Modal>
  );
}

export type MpesaStage = 'sending' | 'sent' | 'paid' | 'failed' | 'unconfirmed';
const MPESA_STEPS = ['Sending the request', 'M-Pesa prompt sent to your phone', 'Payment confirmed'];
export function MpesaProgress({ stage, detail, onClose }: { stage: MpesaStage | null; detail?: string; onClose: () => void }) {
  const look = {
    sending: { state: 'working', title: 'Contacting M-Pesa', step: 0, detail: 'Please wait a moment.' },
    sent: { state: 'working', title: 'Check your phone', step: 2, detail: 'Enter your M-Pesa PIN on the prompt. Do not pay twice.' },
    paid: { state: 'good', title: 'Payment received', step: 3, detail: 'Thank you.' },
    failed: { state: 'bad', title: 'Payment not completed', step: 2, detail: 'No money was taken if you did not enter your PIN.' },
    unconfirmed: { state: 'wait', title: 'Not confirmed yet', step: 2, detail: 'If M-Pesa sent you a message, do not pay again. It will show once confirmed.' },
  }[stage ?? 'sending'] as { state: Outcome; title: string; step: number; detail: string };
  return (
    <ProgressOverlay visible={!!stage} state={look.state} title={look.title} detail={detail || look.detail} steps={MPESA_STEPS} step={look.step}
      onClose={stage === 'sending' ? undefined : onClose} closeLabel={stage === 'sent' ? 'Hide and keep waiting' : 'Done'} />
  );
}

/** Covers the screen while a save is running, then shows a tick for a moment. */
export function SaveProgress({ busy, done, title = 'Saving' }: { busy: boolean; done?: string; title?: string }) {
  const [tick, setTick] = useState('');
  const was = useRef(busy);
  useEffect(() => {
    const finished = was.current && !busy;
    was.current = busy;
    if (!finished || !done) return undefined;
    setTick(done);
    const timer = setTimeout(() => setTick(''), 1500);
    return () => clearTimeout(timer);
  }, [busy, done]);
  return <ProgressOverlay visible={busy || !!tick} state={busy ? 'working' : 'good'} title={busy ? title : tick} />;
}

const p = StyleSheet.create({
  full: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28 },
  middle: { alignItems: 'center', justifyContent: 'center' },
  steps: { gap: 12, marginTop: 14, alignSelf: 'center' },
  close: { alignSelf: 'stretch', marginTop: 18, maxWidth: 420 },
});
