import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useAccount } from '../auth/AuthContext';
import { acceptable, average, Fix, Position } from '../data/checkin';
import { checkIn, Choice, fetchChoices, precheck } from '../data/checkinApi';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Loaded, Notice, Pill, s, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';

/** Watches the GPS until several readings agree, as the website does; gives up after 15 seconds. */
async function locate(type: string): Promise<Position> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new UserError('Allow location access to check in, then try again.');
  const fixes: Fix[] = [];
  let stop: (() => void) | undefined;
  try {
    return await new Promise<Position>((resolve, reject) => {
      const done = () => { const p = average(fixes); if (p && acceptable(p, type)) resolve(p); else reject(new UserError('GPS is taking too long or the signal is unstable. Move near a window and try again.')); };
      const timer = setTimeout(done, 15000);
      Location.watchPositionAsync({ accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0 }, x => {
        fixes.push({ lat: x.coords.latitude, lon: x.coords.longitude, accuracy: x.coords.accuracy ?? 9999 });
        const p = fixes.length >= 5 ? average(fixes) : null;
        if (p && acceptable(p, type)) { clearTimeout(timer); resolve(p); }
      }).then(w => { stop = () => { clearTimeout(timer); w.remove(); }; }).catch(e => { clearTimeout(timer); reject(e); });
    });
  } finally { stop?.(); }
}

async function selfie(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new UserError('Allow camera access to check in, then try again.');
  const shot = await ImagePicker.launchCameraAsync({ cameraType: ImagePicker.CameraType.front, quality: 0.25, exif: false });
  return shot.canceled ? null : shot.assets[0].uri;
}

export function CheckIn({ onDone }: { onDone: () => void }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.checkin`, () => fetchChoices(profile), 'Open classes could not be loaded.');
  const [busy, setBusy] = useState('');
  const [step, setStep] = useState('');
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  async function go(choice: Choice) {
    setBusy(choice.key); setNote(null);
    try {
      setStep('Checking…');
      await precheck(profile, choice);
      setStep('Take your picture…');
      const photo = await selfie();
      if (!photo) return;
      setStep('Finding your location…');
      const position = await locate(choice.type);
      setStep('Saving…');
      const message = await checkIn(profile, data.data!.me, choice, position, photo);
      setNote({ bad: false, text: message });
      Alert.alert('Attendance', message);
      void data.refresh();
      onDone();
    } catch (cause) {
      setNote({ bad: true, text: cause instanceof UserError ? cause.message : describeError(cause, 'Check-in did not work. Please try again.') });
    } finally { setBusy(''); setStep(''); }
  }
  return (
    <View style={{ gap: 12 }}>
      <Text variant="heading">Check in to a class</Text>
      {note && <Notice tone={note.bad ? 'bad' : 'good'} icon={note.bad ? 'alert-circle' : 'checkmark-circle'}>{note.text}</Notice>}
      <Loaded from={data}>{d => d.choices.length ? <>{d.choices.map(x => (
        <Card key={x.key} style={{ gap: 10 }}>
          <View style={s.between}><Text variant="strong" style={s.grow}>{x.name}</Text>{x.done ? <Pill tone="good" label="Checked in" /> : <Pill tone={x.session ? 'warn' : 'brand'} label={x.session ? 'Open now' : 'Clinical'} />}</View>
          {!!x.detail && <Text variant="small" color={c.soft}>{x.detail}</Text>}
          {!x.done && <Button icon="location" label={busy === x.key ? step : 'Check in now'} busy={busy === x.key} disabled={!!busy} onPress={() => void go(x)} />}
        </Card>
      ))}</> : <Card style={{ gap: 6 }}><Text variant="strong">No class is open for check-in</Text><Text variant="small" color={c.soft}>Open sessions from your lecturer appear here. Pull down to refresh.</Text></Card>}</Loaded>
      <Text variant="small" color={c.faint}>Your picture is saved with a class check-in. Your lecturer and school administrators can see it.</Text>
    </View>
  );
}
