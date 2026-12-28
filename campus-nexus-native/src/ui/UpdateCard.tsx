import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import type { Update } from '../data/actions';
import { findUpdate, installUpdate } from '../notify/update';
import { Bar, Button, Card, IconBadge, Notice, s, Text } from './kit';
import { openLink } from './links';
import { useTheme } from './theme';

const RECHECK_MS = 60 * 60 * 1000;
let found: Update | null = null;
let checkedAt = 0;

/** Appears only when a newer version has been published. */
export function UpdateCard() {
  const { c } = useTheme();
  const [update, setUpdate] = useState(found);
  const [share, setShare] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const check = async () => {
      if (Date.now() - checkedAt > RECHECK_MS) { checkedAt = Date.now(); found = await findUpdate() ?? found; }
      if (active) setUpdate(found);
    };
    void check();
    const back = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { active = false; back.remove(); };
  }, []);
  if (!update) return null;
  async function install(next: Update) {
    setFailed(false);
    setShare(0);
    try { await installUpdate(next, setShare); }
    catch { setFailed(true); }
    finally { setShare(null); }
  }
  return (
    <Card style={{ gap: 12, borderColor: c.brand, borderWidth: 1.5 }}>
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
      <Button label="Update now" busy={share !== null} onPress={() => void install(update)} />
      {failed && <Button kind="quiet" icon="open-outline" label="Open the download page" onPress={() => void openLink('https://campusnexus.co.ke/app-preview')} />}
    </Card>
  );
}
