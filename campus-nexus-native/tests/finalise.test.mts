import test from 'node:test';
import assert from 'node:assert/strict';
import { baseColors, contrast, makeColors, PALETTES } from '../src/ui/palette.ts';
import { arrivals, newestFirst, unreadCount, type InboxItem } from '../src/data/inboxRules.ts';
import { fileType, speechParts, viewerPage } from '../src/data/viewer.ts';

const colleges = [['#021A49', '#F6A702'], ['#7A113E', '#9D0D4B'], ['#082F49', '#0F766E'], ['#FFEE00', '#FFFFFF'], ['#000000', '#000000']];

test('every theme and college colour stays readable in light and dark', () => {
  for (const [primary, accent] of [...Object.values(PALETTES).map(p => [p.primary, p.accent]), ...colleges]) {
    for (const dark of [false, true]) {
      const c = makeColors(primary, accent, dark);
      const where = `${primary} ${dark ? 'dark' : 'light'}`;
      for (const bg of [c.bg, c.card]) {
        assert.ok(contrast(c.text, bg) >= 7, `text ${where}`);
        assert.ok(contrast(c.brand, bg) >= 4.2, `brand ${where}`);
      }
      assert.ok(contrast(c.onBrand, c.brand) >= 4.5, `button ${where}`);
      for (const h of c.hero) assert.ok(contrast(c.onHero, h) >= 4.5, `hero ${where}`);
    }
  }
});

test('colours follow the college only when no theme is chosen', () => {
  const college = { primary: '#7A113E', accent: null };
  assert.equal(baseColors('auto', null).primary, PALETTES.campus.primary);
  assert.equal(baseColors('auto', college).primary, '#7A113E');
  assert.equal(baseColors('auto', college).accent, PALETTES.campus.accent);
  assert.equal(baseColors('auto', { primary: 'red' }).primary, PALETTES.campus.primary);
  assert.equal(baseColors('emerald', college).primary, PALETTES.emerald.primary);
});

test('notifications are ordered, counted and announced once', () => {
  const item = (id: string, at: number): InboxItem => ({ id, at, kind: 'message', title: id, body: '', screen: 'Messages' });
  const list = newestFirst([item('a', 10), item('b', 30), item('future', 900)], 100);
  assert.deepEqual(list.map(i => i.id), ['future', 'b', 'a']);
  assert.equal(list[0].at, 100);
  assert.equal(unreadCount(list, 20), 2);
  assert.deepEqual(arrivals(list, null), []);
  assert.deepEqual(arrivals(list, new Set(['a', 'b'])).map(i => i.id), ['future']);
});

test('files open in the right viewer and addresses cannot break out of the page', () => {
  assert.equal(fileType('https://x/a.PDF?token=1'), 'pdf');
  assert.equal(fileType('https://x/a.xlsx'), 'office');
  assert.equal(fileType('https://x/a.mp3'), 'audio');
  assert.equal(fileType('https://x/a'), 'other');
  const page = viewerPage('https://x/a.pdf?"</script><script>alert(1)', 'pdf', '#000000');
  assert.ok(!page.includes('<script>alert(1)'));
});

test('long documents are read in short parts', () => {
  const parts = speechParts('This is a sentence about wound care. '.repeat(400));
  assert.ok(parts.length > 1);
  assert.ok(parts.every(p => p.length <= 4000));
});
