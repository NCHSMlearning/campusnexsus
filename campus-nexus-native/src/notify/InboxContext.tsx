import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../auth/AuthContext';
import { fetchInbox } from '../data/inbox';
import { arrivals, InboxItem, unreadCount } from '../data/inboxRules';
import { useResource } from '../lib/useResource';
import { Icon, IconBadge, IconName, s, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';

export const KIND: Record<InboxItem['kind'], { icon: IconName; tone: Tone }> = {
  message: { icon: 'mail', tone: 'brand' }, announcement: { icon: 'megaphone', tone: 'warn' }, result: { icon: 'ribbon', tone: 'good' },
  payment: { icon: 'wallet', tone: 'good' }, assignment: { icon: 'document-text', tone: 'brand' }, exam: { icon: 'school', tone: 'warn' },
  class: { icon: 'calendar', tone: 'brand' }, unit: { icon: 'library', tone: 'neutral' },
};
const EVERY_MS = 45_000;
const BANNER_MS = 6000;

function useInboxState(open: (item: InboxItem) => void) {
  const { profile } = useAccount();
  const feed = useResource(`${profile.user_id}.inbox`, () => fetchInbox(profile), 'Notifications could not be loaded.');
  const seenKey = `cn.inbox.seen.${profile.user_id}`;
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => { void AsyncStorage.getItem(seenKey).then(v => setSeen(Number(v) || 0)); }, [seenKey]);
  const { refresh } = feed;
  const last = useRef(Date.now());
  const check = useCallback(() => {
    // Screens ask often; the server is asked at most every few seconds.
    if (Date.now() - last.current < 8000) return;
    last.current = Date.now();
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => { if (AppState.currentState !== 'background') check(); }, EVERY_MS);
    const sub = AppState.addEventListener('change', next => { if (next === 'active') check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [check]);
  const markSeen = useCallback(() => {
    const now = Date.now();
    setSeen(now);
    void AsyncStorage.setItem(seenKey, String(now));
  }, [seenKey]);
  return { feed, seen: seen ?? 0, unread: seen === null ? 0 : unreadCount(feed.data ?? [], seen), check, markSeen, open };
}
type Inbox = ReturnType<typeof useInboxState>;
const Context = createContext<Inbox | null>(null);
export const useInbox = () => useContext(Context) as Inbox;

/** Keeps the list current while the app is open and slides a banner down when something new arrives. */
export function InboxProvider({ open, children }: { open: (item: InboxItem) => void; children: React.ReactNode }) {
  const inbox = useInboxState(open);
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const known = useRef<Set<string> | null>(null);
  const [banner, setBanner] = useState<{ item: InboxItem; more: number } | null>(null);
  const slide = useRef(new Animated.Value(0)).current;
  const fresh = inbox.feed.data;
  const live = inbox.feed.staleSince === null && !inbox.feed.loading;
  useEffect(() => {
    if (!fresh || !live) return;
    const news = arrivals(fresh, known.current);
    known.current = new Set([...(known.current ?? []), ...fresh.map(i => i.id)]);
    if (news.length) setBanner({ item: news[0], more: news.length - 1 });
  }, [fresh, live]);
  useEffect(() => {
    if (!banner) return;
    slide.setValue(0);
    Animated.spring(slide, { toValue: 1, useNativeDriver: true }).start();
    const timer = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner, slide]);
  const value = useMemo(() => inbox, [inbox.feed, inbox.seen, inbox.unread, inbox.check, inbox.markSeen, inbox.open]);
  return (
    <Context.Provider value={value}>
      {children}
      {banner && (
        <Animated.View style={[b.wrap, { top: insets.top + 8, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-140, 0] }) }] }]}>
          <Pressable accessibilityRole="alert" onPress={() => { setBanner(null); open(banner.item); }}
            style={[b.banner, { backgroundColor: c.card, borderColor: c.brand }]}>
            <IconBadge name={KIND[banner.item.kind].icon} tone={KIND[banner.item.kind].tone} />
            <Animated.View style={s.grow}>
              <Text variant="strong" numberOfLines={1}>{banner.item.title}</Text>
              <Text variant="small" color={c.soft} numberOfLines={1}>{banner.more ? `${banner.item.body} (+${banner.more} more)` : banner.item.body}</Text>
            </Animated.View>
            <Pressable accessibilityLabel="Dismiss" hitSlop={12} onPress={() => setBanner(null)}><Icon name="close" size={20} color={c.faint} /></Pressable>
          </Pressable>
        </Animated.View>
      )}
    </Context.Provider>
  );
}
const b = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, borderWidth: 1, elevation: 10, shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
});
