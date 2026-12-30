/** Opens the matching page of the Campus Nexus website in the phone's browser. */
import React from 'react';
import { Pressable } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Icon, Text } from './kit';
import { openLink, portalUrl, WEBSITE } from './links';
import { useTheme } from './theme';

export function WebButton() {
  const { c } = useTheme();
  const { state } = useAuth();
  const url = state.status === 'signedIn' ? portalUrl(state.saved.profile.role) : WEBSITE;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Open on the web" hitSlop={10} onPress={() => void openLink(url)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.brandSoft, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, marginRight: 4 }}>
      <Icon name="globe-outline" size={16} color={c.brand} /><Text variant="small" color={c.brand}>Web</Text>
    </Pressable>
  );
}
