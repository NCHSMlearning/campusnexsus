import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { WebView } from 'react-native-webview';
import type { LearningResource } from '../data/api';
import { fileType, speechParts, viewerPage } from '../data/viewer';
import { publicResourceUrl } from '../lib/supabase';
import { Button, Card, Empty, Icon, s, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

const address = (path: string) => !path ? '' : /^https?:/i.test(path) ? path : publicResourceUrl(path);
const stamp = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

function Player({ url }: { url: string }) {
  const { c } = useTheme();
  const player = useAudioPlayer(url, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState(0);
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined); }, []);
  const length = status.duration || 0;
  const seek = (by: number) => void player.seekTo(Math.max(0, Math.min(length, status.currentTime + by)));
  const press = () => {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (length && status.currentTime >= length - 0.2)) void player.seekTo(0);
    player.play();
  };
  const faster = () => { const next = (speed + 1) % SPEEDS.length; setSpeed(next); player.setPlaybackRate(SPEEDS[next]); };
  return (
    <Card style={p.player}>
      <View style={s.between}>
        <View style={s.inline}><Icon name="headset" size={18} color={c.brand} /><Text variant="strong">Podcast</Text></View>
        <Text variant="small" color={c.soft}>{status.isLoaded ? `${stamp(status.currentTime)} / ${stamp(length)}` : 'Loading…'}</Text>
      </View>
      <View style={[s.bar, { backgroundColor: c.sunken }]}><View style={[s.bar, { backgroundColor: c.brand, width: `${length ? Math.min(100, (status.currentTime / length) * 100) : 0}%` }]} /></View>
      <View style={p.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back 15 seconds" onPress={() => seek(-15)} hitSlop={10}><Icon name="play-back" size={26} color={c.brand} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause' : 'Play'} onPress={press} style={[p.play, { backgroundColor: c.brand }]}>
          <Icon name={status.playing ? 'pause' : 'play'} size={30} color={c.onBrand} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Forward 30 seconds" onPress={() => seek(30)} hitSlop={10}><Icon name="play-forward" size={26} color={c.brand} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Playback speed" onPress={faster} hitSlop={10}><Text variant="strong" color={c.brand}>{SPEEDS[speed]}×</Text></Pressable>
      </View>
    </Card>
  );
}

/** Reads a document out with the phone's own voice; nothing is sent anywhere. */
function ReadAloud({ text }: { text: string }) {
  const [on, setOn] = useState(false);
  const turn = useRef(0);
  const stop = () => { turn.current += 1; setOn(false); void Speech.stop(); };
  useEffect(() => () => { turn.current += 1; void Speech.stop(); }, []);
  const start = () => {
    const parts = speechParts(text);
    const mine = ++turn.current;
    const say = (i: number) => {
      if (mine !== turn.current) return;
      if (i >= parts.length) { setOn(false); return; }
      Speech.speak(parts[i], { onDone: () => say(i + 1), onError: () => setOn(false) });
    };
    setOn(true);
    say(0);
  };
  return <Button kind="quiet" icon={on ? 'stop' : 'volume-high'} label={on ? 'Stop reading' : 'Listen to this document'} onPress={on ? stop : start} />;
}

export default function ResourceScreen() {
  const { resource } = useRoute().params as { resource: LearningResource };
  const { c } = useTheme();
  const [text, setText] = useState('');
  const url = address(resource.path);
  const type = fileType(url);
  const audio = address(resource.audio) || (type === 'audio' ? url : '');
  const secure = url.startsWith('https://');
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={p.head}>
        <Text variant="heading">{resource.title}</Text>
        {!!(resource.unit || resource.about) && <Text variant="small" color={c.soft} numberOfLines={2}>{[resource.unit, resource.about].filter(Boolean).join(' · ')}</Text>}
        {!!audio && <Player url={audio} />}
        {text.trim().length > 80 && <ReadAloud text={text} />}
      </View>
      {secure && (type === 'pdf' || type === 'image' || type === 'video') ? (
        <WebView style={{ flex: 1, backgroundColor: c.bg }} originWhitelist={['https://*', 'about:*']}
          source={{ html: viewerPage(url, type, c.bg), baseUrl: new URL(url).origin }}
          allowsInlineMediaPlayback setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={r => r.url.startsWith('about:') || r.url.startsWith(new URL(url).origin)}
          onMessage={e => { try { setText(String(JSON.parse(e.nativeEvent.data).text ?? '')); } catch { /* not ours */ } }} />
      ) : secure && type === 'office' ? (
        // Word, Excel and PowerPoint files use Microsoft's viewer, as the student portal does.
        <WebView style={{ flex: 1 }} source={{ uri: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}` }} setSupportMultipleWindows={false} startInLoadingState />
      ) : !audio ? (
        <View style={p.head}>
          <Empty icon="document" title={url ? 'Cannot be shown here' : 'No file attached'} detail={url ? 'Open it with another app on your phone.' : 'Ask your lecturer to attach the file again.'} />
          {!!url && <Button icon="open" label="Open file" onPress={() => void openLink(url)} />}
        </View>
      ) : null}
    </View>
  );
}
const p = StyleSheet.create({
  head: { padding: 16, gap: 10 },
  player: { gap: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  play: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
});
