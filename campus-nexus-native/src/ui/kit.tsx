import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet, Text as RNText,
  TextInput, TextInputProps, TextProps, View, ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import type { Resource } from '../lib/useResource';
import { clock, dateKey, relativeDay } from '../data/rules';
import { Colors, useTheme } from './theme';
import { Spinner } from './motion';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type Tone = 'brand' | 'good' | 'warn' | 'bad' | 'neutral';
export const Icon = Ionicons;

export function toneColors(c: Colors, tone: Tone) {
  return {
    brand: { fg: c.brand, bg: c.brandSoft }, good: { fg: c.good, bg: c.goodSoft }, warn: { fg: c.warn, bg: c.warnSoft },
    bad: { fg: c.bad, bg: c.badSoft }, neutral: { fg: c.soft, bg: c.sunken },
  }[tone];
}

const variants = StyleSheet.create({
  display: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  strong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
});
export function Text({ variant = 'body', color, style, ...rest }: TextProps & { variant?: keyof typeof variants; color?: string }) {
  const { c } = useTheme();
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[variants[variant], { color: color ?? c.text }, style]} />;
}

export function Card({ children, style, onPress, label }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string;
}) {
  const { c } = useTheme();
  const base = [s.card, { backgroundColor: c.card, borderColor: c.line }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [base, pressed && s.pressed]}>{children}</Pressable>
  );
}

export function IconBadge({ name, tone = 'brand', size = 42 }: { name: IconName; tone?: Tone; size?: number }) {
  const { c } = useTheme();
  const t = toneColors(c, tone);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.5} color={t.fg} />
    </View>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const { c } = useTheme();
  const t = toneColors(c, tone);
  return <View style={[s.pill, { backgroundColor: t.bg }]}><Text variant="small" color={t.fg} style={s.bold}>{label}</Text></View>;
}

/** One line of a list: leading icon, title and detail, then a trailing value. */
export function Row({ icon, tone, title, detail, right, onPress, last }: {
  icon?: IconName; tone?: Tone; title: string; detail?: string; right?: React.ReactNode; onPress?: () => void; last?: boolean;
}) {
  const { c } = useTheme();
  const body = (
    <>
      {icon && <IconBadge name={icon} tone={tone} />}
      <View style={s.grow}>
        <Text variant="strong">{title}</Text>
        {!!detail && <Text variant="small" color={c.soft}>{detail}</Text>}
      </View>
      {right}
      {onPress && !right && <Icon name="chevron-forward" size={18} color={c.faint} />}
    </>
  );
  const style = [s.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }];
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed && s.pressed]}>{body}</Pressable>
    : <View style={style}>{body}</View>;
}

export function Section({ title, action, onAction, children }: {
  title: string; action?: string; onAction?: () => void; children: React.ReactNode;
}) {
  const { c } = useTheme();
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text variant="heading" accessibilityRole="header">{title}</Text>
        {action && <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}><Text variant="strong" color={c.brand}>{action}</Text></Pressable>}
      </View>
      {children}
    </View>
  );
}

export function Button({ label, onPress, busy, disabled, kind = 'primary', icon }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean; kind?: 'primary' | 'quiet' | 'danger'; icon?: IconName;
}) {
  const { c } = useTheme();
  const look = {
    primary: { bg: c.brand, fg: c.onBrand }, quiet: { bg: c.brandSoft, fg: c.brand }, danger: { bg: c.badSoft, fg: c.bad },
  }[kind];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: look.bg, opacity: disabled ? 0.5 : 1 }, pressed && s.pressed]}>
      {busy ? <ActivityIndicator color={look.fg} /> : <>
        {icon && <Icon name={icon} size={19} color={look.fg} />}
        <Text variant="strong" color={look.fg} style={s.bold}>{label}</Text>
      </>}
    </Pressable>
  );
}

export const Field = React.forwardRef<TextInput, TextInputProps & { label: string; trailing?: React.ReactNode }>(
  ({ label, trailing, style, ...rest }, ref) => {
    const { c } = useTheme();
    const [focused, setFocused] = React.useState(false);
    return (
      <View style={{ gap: 7 }}>
        <Text variant="small" color={c.soft} style={s.bold}>{label}</Text>
        <View style={[s.field, { backgroundColor: c.card, borderColor: focused ? c.brand : c.line }]}>
          <TextInput ref={ref} accessibilityLabel={label} placeholderTextColor={c.faint} maxFontSizeMultiplier={1.4}
            {...rest} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={[s.input, { color: c.text }, style]} />
          {trailing}
        </View>
      </View>
    );
  },
);

export function Segments<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[s.segments, { backgroundColor: c.sunken }]}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={[s.segment, on && { backgroundColor: c.card }]}>
            <Text variant="small" color={on ? c.brand : c.soft} style={s.bold} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A drop-down list. Every form in the app chooses from a list with this, so they all behave alike. */
export function Select({ label, options, value, onChange, disabled, placeholder = 'Select' }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string;
}) {
  const { c } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const shown = options.filter(o => o.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => { setOpen(false); setQuery(''); };
  return (
    <View style={{ gap: 7 }}>
      <Text variant="small" color={c.soft} style={s.bold}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value || placeholder}`} accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled} onPress={() => setOpen(true)} style={[s.field, s.select, { backgroundColor: c.card, borderColor: open ? c.brand : c.line, opacity: disabled ? 0.5 : 1 }]}>
        <Text style={s.grow} numberOfLines={1} color={value ? c.text : c.faint}>{value || placeholder}</Text>
        <Icon name="chevron-down" size={19} color={c.soft} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.shade}>
          <Pressable accessibilityLabel="Close the list" style={{ flex: 1 }} onPress={close} />
          <View style={[s.sheet, { backgroundColor: c.card }]}>
            <View style={s.between}>
              <Text variant="heading" style={s.grow}>{label}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={close}><Icon name="close" size={24} color={c.soft} /></Pressable>
            </View>
            {options.length > 8 && <Field label="Search" value={query} onChangeText={setQuery} autoCorrect={false} />}
            <ScrollView keyboardShouldPersistTaps="handled">
              {shown.map(o => (
                <Pressable key={o} accessibilityRole="radio" accessibilityState={{ checked: o === value }} onPress={() => { close(); onChange(o); }}
                  style={[s.option, o === value && { backgroundColor: c.brandSoft }]}>
                  <Text style={s.grow} color={o === value ? c.brand : c.text}>{o}</Text>
                  {o === value && <Icon name="checkmark" size={20} color={c.brand} />}
                </Pressable>
              ))}
              {!shown.length && <Text color={c.soft} style={[s.center, { paddingVertical: 24 }]}>Nothing matches.</Text>}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** A gradient banner that opens a page. */
export function Hero({ eyebrow, title, detail, children }: { eyebrow?: string; title: string; detail?: string; children?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={s.heroRing} />
      {!!eyebrow && <Text variant="small" color={c.heroAccent} style={s.bold}>{eyebrow.toUpperCase()}</Text>}
      <Text variant="title" color={c.onHero} accessibilityRole="header">{title}</Text>
      {!!detail && <Text variant="small" color={c.onHeroSoft}>{detail}</Text>}
      {children}
    </LinearGradient>
  );
}

export function Tile({ icon, tone, title, detail, onPress }: { icon: IconName; tone?: Tone; title: string; detail?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Card onPress={onPress} label={title} style={s.tile}>
      <IconBadge name={icon} tone={tone} />
      <View style={{ gap: 2 }}>
        <Text variant="strong">{title}</Text>
        {!!detail && <Text variant="small" color={c.soft}>{detail}</Text>}
      </View>
    </Card>
  );
}

export function Ring({ value, size = 64, color, track, children }: {
  value: number; size?: number; color: string; track: string; children?: React.ReactNode;
}) {
  const stroke = size * 0.11;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {value > 0 && <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${length}`} strokeDashoffset={length * (1 - Math.min(value, 1))} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </Svg>
      {children}
    </View>
  );
}

export function Bar({ value, color }: { value: number; color?: string }) {
  const { c } = useTheme();
  return (
    <View style={[s.bar, { backgroundColor: c.sunken }]}>
      <View style={[s.bar, { width: `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`, backgroundColor: color ?? c.brand }]} />
    </View>
  );
}

export function Empty({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  const { c } = useTheme();
  return (
    <Card style={s.empty}>
      <IconBadge name={icon} tone="neutral" size={52} />
      <Text variant="heading" style={s.center}>{title}</Text>
      <Text color={c.soft} style={s.center}>{detail}</Text>
    </Card>
  );
}

export function Notice({ tone, icon, children }: { tone: Tone; icon: IconName; children: string }) {
  const { c } = useTheme();
  const t = toneColors(c, tone);
  return (
    <View accessibilityLiveRegion="polite" style={[s.notice, { backgroundColor: t.bg }]}>
      <Icon name={icon} size={18} color={t.fg} />
      <Text variant="small" color={t.fg} style={s.grow}>{children}</Text>
    </View>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityLabel={label} style={s.loading}>
      <Spinner />
      <Text variant="strong" color={c.soft}>{label}</Text>
    </View>
  );
}

/** Renders loading, failed and offline states the same way on every screen. */
export function Loaded<T>({ from, children }: { from: Resource<T>; children: (data: T) => React.ReactNode; rows?: number }) {
  if (from.data === null) {
    if (from.loading) return <Loading />;
    return (
      <View style={{ gap: 12 }}>
        <Notice tone="bad" icon="alert-circle">{from.error ?? 'This could not be loaded.'}</Notice>
        <Button label="Try again" kind="quiet" icon="refresh" busy={from.refreshing} onPress={() => void from.refresh()} />
      </View>
    );
  }
  return (
    <>
      {from.staleSince !== null && (
        <Notice tone="warn" icon="cloud-offline">
          {`Could not refresh. Showing the copy saved ${relativeDay(dateKey(from.staleSince), Date.now()).toLowerCase()} at ${clock(from.staleSince)}.`}
        </Notice>
      )}
      {children(from.data)}
    </>
  );
}

export function Page({ children, refresh, style }: {
  children: React.ReactNode; refresh?: Pick<Resource<unknown>, 'refresh' | 'refreshing'>; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[s.page, style]} keyboardShouldPersistTaps="handled"
      refreshControl={refresh && <RefreshControl refreshing={refresh.refreshing} onRefresh={() => void refresh.refresh()} tintColor={c.brand} colors={[c.brand]} />}>
      {children}
    </ScrollView>
  );
}

export const s = StyleSheet.create({
  select: { minHeight: 54, gap: 8 },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000080' },
  sheet: { padding: 18, paddingBottom: 30, gap: 12, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '75%' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 12, borderRadius: 14 },
  loading: { alignItems: 'center', gap: 6, paddingVertical: 44 },
  page: { padding: 18, paddingBottom: 36, gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 16, shadowColor: '#000000', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  list: { paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, minHeight: 60 },
  grow: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  bold: { fontWeight: '700' },
  center: { textAlign: 'center' },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  hero: { borderRadius: 24, padding: 22, gap: 8, overflow: 'hidden' },
  heroRing: { position: 'absolute', right: -50, top: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: '#FFFFFF14' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 10 },
  button: { minHeight: 54, borderRadius: 18, paddingHorizontal: 18, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 15 },
  input: { flex: 1, minHeight: 52, fontSize: 16 },
  segments: { flexDirection: 'row', borderRadius: 14, padding: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 30 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 13, padding: 12 },
  pressed: { opacity: 0.75 },
});
