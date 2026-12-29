import React, { useEffect, useState } from 'react';
import { dateKey, relativeDay } from '../data/rules';
import { KIND, useInbox } from '../notify/InboxContext';
import { Card, Empty, IconBadge, Loaded, Page, s, Text } from '../ui/kit';
import { View } from 'react-native';
import { useTheme } from '../ui/theme';

export default function InboxScreen() {
  const { c } = useTheme();
  const { feed, seen, markSeen, open } = useInbox();
  // What was new when the list was opened stays marked while it is on screen.
  const [before] = useState(seen);
  useEffect(() => { markSeen(); }, [markSeen, feed.data]);
  return (
    <Page refresh={feed}>
      <Loaded from={feed}>{list => list.length ? list.map(i => (
        <Card key={i.id} label={`${i.title}. ${i.body}`} onPress={() => open(i)}
          style={[{ flexDirection: 'row', gap: 12 }, i.at > before && { borderColor: c.brand, borderWidth: 1.5 }]}>
          <IconBadge name={KIND[i.kind].icon} tone={KIND[i.kind].tone} />
          <View style={[s.grow, { gap: 2 }]}>
            <Text variant="strong">{i.title}</Text>
            <Text variant="small" color={c.soft} numberOfLines={2}>{i.body}</Text>
            {!!i.at && <Text variant="small" color={c.faint}>{relativeDay(dateKey(i.at), Date.now())}</Text>}
          </View>
        </Card>
      )) : <Empty icon="notifications-off" title="Nothing yet" detail="Classes, exams, results and payments will show here." />}</Loaded>
    </Page>
  );
}
