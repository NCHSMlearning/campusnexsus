import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { newerUpdate, Update } from '../data/actions';

const RELEASE = 'https://github.com/NCHSMlearning/campusnexsus/releases/download/campus-nexus-preview';
const PREVIEW_ID = 'co.ke.campusnexus.app.preview';

/** Looks for a newer preview build. Null when up to date, offline, or on a build this channel does not serve. */
export async function findUpdate(): Promise<Update | null> {
  if (Platform.OS !== 'android' || Application.applicationId !== PREVIEW_ID) return null;
  try {
    const reply = await fetch(`${RELEASE}/update.json?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
    return reply.ok ? newerUpdate(await reply.json(), Number(Application.nativeBuildVersion)) : null;
  } catch { return null; }
}

/** Downloads the new build and opens Android's installer. Android refuses a file not signed like this app. */
export async function installUpdate(update: Update, onProgress: (share: number) => void): Promise<void> {
  const folder = `${FileSystem.cacheDirectory}updates/`;
  await FileSystem.deleteAsync(folder, { idempotent: true });
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const download = FileSystem.createDownloadResumable(
    `${RELEASE}/Campus-Nexus-Preview.apk?v=${update.versionCode}`, `${folder}Campus-Nexus-${update.versionCode}.apk`, {},
    p => { if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite); },
  );
  const file = await download.downloadAsync();
  if (!file || file.status !== 200) throw new Error('Download failed');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: await FileSystem.getContentUriAsync(file.uri), type: 'application/vnd.android.package-archive',
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
  });
}
