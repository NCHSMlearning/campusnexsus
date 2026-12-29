import { Alert, Linking } from 'react-native';
import { isTeaching } from '../data/rules';

const BASE = 'https://campusnexus.co.ke/platform/';
export function portalUrl(role: string): string {
  if (role === 'student') return `${BASE}student.html`;
  if (role === 'lecturer' || role === 'staff') return `${BASE}lecturer.html`;
  if (isTeaching(role)) return `${BASE}hod`;
  if (role === 'institution_admin') return `${BASE}institution-admin`;
  if (role === 'finance_officer') return `${BASE}finance/`;
  if (role === 'superadmin' || role === 'super_admin') return `${BASE}superadmin/`;
  return `${BASE}login.html`;
}

export async function openLink(url: string) {
  // Only web addresses: resource links are entered by staff and must not launch other apps.
  if (!/^https?:\/\//i.test(url)) { Alert.alert('Link unavailable', 'This item does not have a valid web address.'); return; }
  try { await Linking.openURL(url); }
  catch { Alert.alert('Could not open the link', 'No browser is available on this phone.'); }
}
export const WEBSITE = 'https://campusnexus.co.ke';
