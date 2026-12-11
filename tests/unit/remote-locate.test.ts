import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RemoteChapterSession } from '../../src/modules/remote-chapters';
import type { AudioPlaybackManager } from '../../src/modules/audio-playback';
import type { PluginSettings } from '../../src/modules/settings-data';

/** A session whose chapters carry the titles the chapter server would send. */
function session(titles: string[]): RemoteChapterSession {
  const s = new RemoteChapterSession(() => ({}) as PluginSettings, 'note.md', {} as AudioPlaybackManager, () => {});
  s.chapters = titles.map((title, i) => ({ i, title }) as RemoteChapterSession['chapters'][number]);
  return s;
}

const note = [
  '---', // 0
  'tags: x', // 1
  '---', // 2
  'Opening line.', // 3
  '# One', // 4
  'Body one.', // 5
  '## Empty', // 6
  '### **Three**', // 7
  '```', // 8
  '# not a heading', // 9
  '```', // 10
  '#### Four stays in three', // 11
  'Body three.', // 12
].join('\n');

test('maps note lines to the server chapters (vault_api _split_tts_sections)', async () => {
  const s = session(['Intro', 'One', 'Three']);
  const at = async (line: number) => (await s.locate(line, note))?.index;
  assert.equal(await at(3), 0);
  assert.equal(await at(4), 1);
  assert.equal(await at(5), 1);
  // A heading without text is said at the start of the next chapter, so its line belongs to that chapter.
  assert.equal(await at(6), 2);
  assert.equal(await at(9), 2);
  assert.equal(await at(12), 2);
  assert.equal((await s.locate(5, note))?.time, 0);
});

test('the chapter that says a heading without text starts at it, unless "Skip stacked headings" leaves it out', () => {
  type Cut = { sections: { title: string; firstLine: number }[] };
  const cut = (skip: boolean) => {
    const s = new RemoteChapterSession(() => ({ skipStackedHeadings: skip }) as PluginSettings, 'note.md', {} as AudioPlaybackManager, () => {});
    return (s as unknown as { parseNote(md: string): Cut }).parseNote(note).sections.map((k) => [k.title, k.firstLine]);
  };
  assert.deepEqual(cut(false), [['Intro', 3], ['One', 4], ['Three', 6]]);
  assert.deepEqual(cut(true), [['Intro', 3], ['One', 4], ['Three', 7]]);
});

test('falls back to the title when the server split differs', async () => {
  const s = session(['One', 'Three']);
  assert.equal((await s.locate(12, note))?.index, 1);
  assert.equal(await s.locate(3, note), null);
});

test('a chapter without a recording starts at its beginning, column or not', async () => {
  const s = session(['Intro', 'One', 'Three']);
  assert.deepEqual(await s.locate(5, note, 4), { index: 1, time: 0 });
});
