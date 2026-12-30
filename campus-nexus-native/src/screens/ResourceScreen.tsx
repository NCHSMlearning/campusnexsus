import React, { useLayoutEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import type { LearningResource } from '../data/api';
import { fileType, viewerPage } from '../data/viewer';
import { publicResourceUrl } from '../lib/supabase';
import { PodcastCard } from '../audio/Podcast';
import { useBack } from '../lib/useBack';
import { Button, Empty, Icon, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

const address = (path: string) => !path ? '' : /^https?:/i.test(path) ? path : publicResourceUrl(path);
export default function ResourceScreen() {
  const { resource } = useRoute().params as { resource: LearningResource };
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const [full, setFull] = useState(false);
  const url = address(resource.path);
  const type = fileType(url);
  const audio = address(resource.audio) || (type === 'audio' ? url : '');
  const secure = url.startsWith('https://');
  const viewable = secure && (type === 'pdf' || type === 'image' || type === 'video' || type === 'office');
  // Full screen turns with the phone; the rest of the app stays upright.
  useLayoutEffect(() => { nav.setOptions({ headerShown: !full, orientation: full ? 'all' : 'portrait_up' }); }, [nav, full]);
  useBack(full ? () => setFull(false) : null);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {full && <StatusBar hidden />}
      <View style={[p.head, full && p.hidden]}>
        <Text variant="heading">{resource.title}</Text>
        {!!(resource.unit || resource.about) && <Text variant="small" color={c.soft} numberOfLines={2}>{[resource.unit, resource.about].filter(Boolean).join(' · ')}</Text>}
        {!!audio && <PodcastCard url={audio} title={resource.title} />}
        {viewable && <Button kind="quiet" icon="expand" label="Full screen" onPress={() => setFull(true)} />}
      </View>
      {secure && (type === 'pdf' || type === 'image' || type === 'video') ? (
        <WebView style={{ flex: 1, backgroundColor: c.bg }} originWhitelist={['https://*', 'about:*']}
          source={{ html: viewerPage(url, type, c.bg), baseUrl: new URL(url).origin }}
          allowsInlineMediaPlayback allowsFullscreenVideo setSupportMultipleWindows={false}
          setBuiltInZoomControls setDisplayZoomControls={false}
          onShouldStartLoadWithRequest={r => r.url.startsWith('about:') || r.url.startsWith(new URL(url).origin)} />
      ) : secure && type === 'office' ? (
        // Word, Excel and PowerPoint files use Microsoft's viewer, as the student portal does.
        <WebView style={{ flex: 1 }} source={{ uri: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}` }} setSupportMultipleWindows={false} startInLoadingState />
      ) : !audio ? (
        <View style={p.head}>
          <Empty icon="document" title={url ? 'Cannot be shown here' : 'No file attached'} detail={url ? 'Open it with another app on your phone.' : 'Ask your lecturer to attach the file again.'} />
          {!!url && <Button icon="open" label="Open file" onPress={() => void openLink(url)} />}
        </View>
      ) : null}
      {full && (
        <Pressable accessibilityRole="button" accessibilityLabel="Leave full screen" onPress={() => setFull(false)} style={[p.leave, { top: insets.top + 10 }]}>
          <Icon name="contract" size={22} color="#FFFFFF" />
        </Pressable>
      )}
    </View>
  );
}
const p = StyleSheet.create({
  head: { padding: 16, gap: 10 },
  hidden: { display: 'none' },
  leave: { position: 'absolute', right: 12, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000A0' },
});
