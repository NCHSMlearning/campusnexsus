import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import type { Update } from '../data/actions';
import { installUpdate } from '../notify/update';
import { useUpdate } from '../notify/updateStore';
import { Bar, Button, Card, IconBadge, Notice, s, Text } from './kit';
import { openLink } from './links';
import { useTheme } from './theme';

function Install({ update, onLater }: { update: Update; onLater?: () => void }) {
  const { c } = useTheme();
  const [share, setShare] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  async function install() {
    setFailed(false);
    setShare(0);
    try { await installUpdate(update, setShare); }
    catch { setFailed(true); }
    finally { setShare(null); }
  }
  return (
    <>
      <View style={s.inline}>
        <IconBadge name="cloud-download" />
        <View style={s.grow}>
          <Text variant="heading">Update available</Text>
          <Text variant="small" color={c.soft}>{`Version ${update.version}`}</Text>
        </View>
      </View>
      {update.notes.map(n => <Text key={n} variant="small">{`• ${n}`}</Text>)}
      {share !== null && <><Bar value={share} /><Text variant="small" color={c.soft}>{`Downloading ${Math.round(share * 100)}%`}</Text></>}
      {failed && <Notice tone="bad" icon="alert-circle">The update could not be installed from here. Use the download page instead.</Notice>}
      <Button label="Update now" busy={share !== null} onPress={() => void install()} />
      {failed && <Button kind="quiet" icon="open-outline" label="Open the download page" onPress={() => void openLink('https://campusnexus.co.ke/app-preview')} />}
      {onLater && share === null && <Button kind="quiet" label="Later" onPress={onLater} />}
    </>
  );
}

/** Stays on the dashboard until the newer version is installed. */
export function UpdateCard() {
  const { c } = useTheme();
  const update = useUpdate();
  if (!update) return null;
  return <Card style={{ gap: 12, borderColor: c.brand, borderWidth: 1.5 }}><Install update={update} /></Card>;
}

/** Pops up over whatever is open as soon as a newer version is seen. Once per version until the app restarts. */
export function UpdatePrompt() {
  const { c } = useTheme();
  const update = useUpdate();
  const [dismissed, setDismissed] = useState(0);
  if (!update || dismissed === update.versionCode) return null;
  const later = () => setDismissed(update.versionCode);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={later}>
      <View style={u.shade}>
        <View style={[u.sheet, { backgroundColor: c.card }]}>
          <ScrollView contentContainerStyle={{ gap: 12 }}><Install update={update} onLater={later} /></ScrollView>
        </View>
      </View>
    </Modal>
  );
}
const u = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000080' },
  sheet: { padding: 20, paddingBottom: 30, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '85%' },
});
