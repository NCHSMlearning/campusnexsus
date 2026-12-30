import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { newerUpdate, Update } from '../data/actions';

const PREVIEW = 'https://github.com/NCHSMlearning/campusnexsus/releases/download/campus-nexus-preview';
const SITE = 'https://campusnexus.co.ke';
const PREVIEW_ID = 'co.ke.campusnexus.app.preview';
const OFFICIAL_ID = 'co.ke.campusnexus.app';

export const isPreview = () => Platform.OS === 'android' && Application.applicationId === PREVIEW_ID;
export const DOWNLOAD_PAGE = `${SITE}/app/`;

/** Where this build finds newer versions of itself. */
let apk = '';
async function latest(): Promise<Record<string, any> | null> {
  const official = Application.applicationId === OFFICIAL_ID;
  const reply = await fetch(`${official ? `${SITE}/downloads/app-update.json` : `${PREVIEW}/update.json`}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!reply.ok) return null;
  const manifest = await reply.json();
  if (!official) apk = `${PREVIEW}/Campus-Nexus-Preview.apk`;
  else if (/^\/downloads\/Campus-Nexus-App-\d+\.\d+\.\d+\.apk(\?[\w=&.]*)?$/.test(String(manifest?.apkUrl))) apk = `${SITE}${manifest.apkUrl}`;
  else return null;
  return manifest;
}

/** Looks for a newer build. Null when up to date or offline. */
export async function findUpdate(): Promise<Update | null> {
  if (Platform.OS !== 'android' || ![PREVIEW_ID, OFFICIAL_ID].includes(Application.applicationId ?? '')) return null;
  try {
    const manifest = await latest();
    return manifest ? newerUpdate(manifest, Number(Application.nativeBuildVersion)) : null;
  } catch { return null; }
}

/** Downloads the new build and opens Android's installer. Android refuses a file not signed like this app. */
export async function installUpdate(update: Update, onProgress: (share: number) => void): Promise<void> {
  const folder = `${FileSystem.cacheDirectory}updates/`;
  await FileSystem.deleteAsync(folder, { idempotent: true });
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const download = FileSystem.createDownloadResumable(
    `${apk}${apk.includes('?') ? '&' : '?'}b=${update.versionCode}`, `${folder}Campus-Nexus-${update.versionCode}.apk`, {},
    p => { if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite); },
  );
  const file = await download.downloadAsync();
  if (!file || file.status !== 200) throw new Error('Download failed');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: await FileSystem.getContentUriAsync(file.uri), type: 'application/vnd.android.package-archive',
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
  });
}
