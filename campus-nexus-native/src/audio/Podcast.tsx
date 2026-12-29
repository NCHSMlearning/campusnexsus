import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AudioStatus, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Card, Icon, s, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';

type Track = { url: string; title: string };
type Podcast = {
  track: Track | null; playing: boolean; loaded: boolean; at: number; length: number; speed: number;
  toggle: (track: Track) => void; seek: (by: number) => void; faster: () => void; stop: () => void;
};
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const Context = createContext<Podcast | null>(null);
export const usePodcast = () => useContext(Context) as Podcast;
const stamp = (seconds: number) => Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '–';

/** One player for the whole app, so a podcast carries on while the student moves around. */
export function PodcastProvider({ children }: { children: React.ReactNode }) {
  const [track, setTrack] = useState<Track | null>(null);
  const [status, setStatus] = useState<AudioStatus | null>(null);
  const [speed, setSpeed] = useState(0);
  const player = useMemo(() => track ? createAudioPlayer(track.url, { updateInterval: 500 }) : null, [track]);
  useEffect(() => {
    setStatus(null);
    if (!player) return;
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
    const listener = player.addListener('playbackStatusUpdate', setStatus);
    player.play();
    // Removing the player is what silences it: on stop, another podcast, or sign-out.
    return () => { listener.remove(); player.pause(); player.remove(); };
  }, [player]);

  const at = status?.currentTime || 0, length = Number.isFinite(status?.duration) ? status!.duration : 0;
  const value: Podcast = {
    track, at, length, speed: SPEEDS[speed], playing: !!status?.playing, loaded: !!status?.isLoaded,
    toggle: next => {
      if (!player || track?.url !== next.url) { setSpeed(0); setTrack(next); return; }
      if (status?.playing) { player.pause(); return; }
      if (status?.didJustFinish || (length && at >= length - 0.2)) void player.seekTo(0);
      player.play();
    },
    seek: by => void player?.seekTo(Math.max(0, Math.min(length, at + by))),
    faster: () => { const next = (speed + 1) % SPEEDS.length; setSpeed(next); player?.setPlaybackRate(SPEEDS[next]); },
    stop: () => setTrack(null),
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function PodcastCard({ url, title }: Track) {
  const { c } = useTheme();
  const p = usePodcast();
  const mine = p.track?.url === url;
  return (
    <Card style={{ gap: 12 }}>
      <View style={s.between}>
        <View style={s.inline}><Icon name="headset" size={18} color={c.brand} /><Text variant="strong">Podcast</Text></View>
        {mine && <Text variant="small" color={c.soft}>{p.loaded ? `${stamp(p.at)} / ${stamp(p.length)}` : 'Loading…'}</Text>}
      </View>
      <View style={[s.bar, { backgroundColor: c.sunken }]}><View style={[s.bar, { backgroundColor: c.brand, width: `${mine && p.length ? Math.min(100, (p.at / p.length) * 100) : 0}%` }]} /></View>
      <View style={a.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back 15 seconds" disabled={!mine} onPress={() => p.seek(-15)} hitSlop={10}><Icon name="play-back" size={26} color={mine ? c.brand : c.faint} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={mine && p.playing ? 'Pause' : 'Play'} onPress={() => p.toggle({ url, title })} style={[a.play, { backgroundColor: c.brand }]}>
          <Icon name={mine && p.playing ? 'pause' : 'play'} size={30} color={c.onBrand} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Forward 30 seconds" disabled={!mine} onPress={() => p.seek(30)} hitSlop={10}><Icon name="play-forward" size={26} color={mine ? c.brand : c.faint} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Playback speed" disabled={!mine} onPress={p.faster} hitSlop={10}><Text variant="strong" color={mine ? c.brand : c.faint}>{mine ? p.speed : 1}×</Text></Pressable>
      </View>
    </Card>
  );
}

/** Shown above the screen while something is loaded, until the student stops it. */
export function MiniPlayer({ bottom }: { bottom: number }) {
  const { c } = useTheme();
  const p = usePodcast();
  if (!p.track) return null;
  return (
    <View style={[a.mini, { bottom, backgroundColor: c.card, borderColor: c.line }]}>
      <Icon name="headset" size={20} color={c.brand} />
      <View style={s.grow}>
        <Text variant="strong" numberOfLines={1}>{p.track.title}</Text>
        <Text variant="small" color={c.soft}>{p.loaded ? `${stamp(p.at)} / ${stamp(p.length)}` : 'Loading…'}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={p.playing ? 'Pause podcast' : 'Play podcast'} onPress={() => p.toggle(p.track!)} hitSlop={10}>
        <Icon name={p.playing ? 'pause' : 'play'} size={26} color={c.brand} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Stop podcast" onPress={p.stop} hitSlop={10}><Icon name="close" size={24} color={c.soft} /></Pressable>
    </View>
  );
}

const a = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  play: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  mini: {
    position: 'absolute', left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 18, borderWidth: 1, elevation: 6, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
  },
});
