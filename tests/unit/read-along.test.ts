import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteParagraphs, spokenLayout, spotForWord, timeOfWord, wordAt, wordForSpot, type ReadAlongData } from '../../src/modules/read-along';
import { groupSegments, toSegments } from '../../src/modules/text-segments';

const spoken = 'Core idea.\n\nFirst sentence here. Second one follows.\n\nList item one.\n\nList item two.';
const layout = spokenLayout(spoken);

test('spoken text: paragraphs and sentences with word ranges that match the server word count', () => {
  assert.equal(layout.words.length, spoken.split(/\s+/).length);
  assert.equal(layout.paragraphs.length, 4);
  assert.deepEqual(
    layout.paragraphs[1].sentences.map((s) => [s.text, s.from, s.to]),
    [
      ['First sentence here.', 2, 5],
      ['Second one follows.', 5, 8],
    ],
  );
});

test('word at a time: from word timings, else estimated from the duration', () => {
  const words = layout.words.map((_, i) => ({ s: i * 500, e: i * 500 + 400 }));
  const timed: ReadAlongData = { text: spoken, translated: false, words };
  assert.equal(wordAt(timed, layout, 0, null), 0);
  assert.equal(wordAt(timed, layout, 2.6, null), 5);
  assert.equal(timeOfWord(timed, layout, 5, null), 2.5);
  // Timings that count other words are not trusted.
  const off: ReadAlongData = { text: spoken, translated: false, words: words.slice(0, 5) };
  assert.equal(wordAt(off, layout, 2.6, null), null);
  assert.equal(wordAt(off, layout, 0, 10), 0);
  assert.equal(wordAt(off, layout, 10, 10), layout.words.length - 1);
});

const note = [
  '# Core idea', // 0
  'First sentence here. Second one follows.', // 1
  '', // 2
  '![[picture.png]]', // 3
  '- List item one.', // 4
  '- List item two.', // 5
  '```', // 6
  'code is not spoken', // 7
  '```', // 8
];

test('note paragraphs are cut like the server cuts the spoken text', () => {
  assert.deepEqual(noteParagraphs(note, 0, note.length - 1), [
    [0, 0],
    [1, 1],
    [4, 4],
    [5, 5],
  ]);
});

test('a bare ">" in a quote joins the lines around it, like the server cleanup', () => {
  const quote = ['# Title', '', '> Source: here', '>', '> Related: there', '', '---'];
  assert.deepEqual(noteParagraphs(quote, 0, quote.length - 1), [
    [0, 0],
    [2, 4],
  ]);
});

test('spoken word to note spot: sentence when untranslated, share when translated', () => {
  const paragraphs = noteParagraphs(note, 0, note.length - 1);
  assert.deepEqual(spotForWord(layout, false, 6, note, paragraphs), { lines: [1, 1], spoken: { sentence: 'Second one follows.', after: ['First sentence here.'] } });
  assert.deepEqual(spotForWord(layout, true, 6, note, paragraphs), { lines: [1, 1], spoken: { share: [0.5, 1] } });
  assert.deepEqual(spotForWord(layout, false, 9, note, paragraphs), { lines: [4, 4], spoken: { sentence: 'List item one.', after: [] } });
});

test('paragraphs that do not line up fall back to the share of the chapter', () => {
  const merged = spokenLayout('Core idea.\n\nFirst sentence here. Second one follows. List item one. List item two.');
  const paragraphs = noteParagraphs(note, 0, note.length - 1);
  // Untranslated: found by its words.
  assert.deepEqual(spotForWord(merged, false, 9, note, paragraphs)?.lines, [4, 4]);
  // Translated: placed by its share of all words.
  const spot = spotForWord(merged, true, 12, note, paragraphs);
  assert.deepEqual(spot?.lines, [5, 5]);
});

test('note spot to spoken word: the start of the clicked sentence', () => {
  const paragraphs = noteParagraphs(note, 0, note.length - 1);
  // Line 1, inside "Second one follows."
  assert.equal(wordForSpot(layout, false, note, paragraphs, 1, 25), 5);
  assert.equal(wordForSpot(layout, false, note, paragraphs, 1, 3), 2);
  // Translated: by how far into the paragraph the click is.
  assert.equal(wordForSpot(layout, true, note, paragraphs, 1, 25), 5);
  // A list item.
  assert.equal(wordForSpot(layout, false, note, paragraphs, 5, 4), 11);
  // A line that is not spoken (the picture): the next paragraph.
  assert.equal(wordForSpot(layout, false, note, paragraphs, 3, 0), 8);
});

test('sentence by sentence: every sentence is its own piece and is never joined', () => {
  const text = 'One here. Two here. Three here.\n\nNext paragraph here.';
  const grouped = toSegments(text);
  const alone = toSegments(text, { sentenceBySentence: true });
  assert.ok(grouped.length < alone.length);
  assert.deepEqual(
    alone.map((s) => s.text),
    ['One here.', 'Two here.', 'Three here.', 'Next paragraph here.'],
  );
  assert.equal(groupSegments(alone, 900).length, alone.length);
  assert.ok(groupSegments(grouped, 900).length <= grouped.length);
});

test('recorded pieces: the final flush that repeats the last segment only extends it', async () => {
  const { piecesOf } = await import('../../src/modules/chapters');
  const marks = [
    { end: 1.95, segment: 0 },
    { end: 5.185, segment: 1 },
    { end: 7.8, segment: 2 },
    { end: 7.885, segment: 2 },
  ];
  assert.deepEqual(piecesOf(marks, 3), [
    { start: 0, end: 1.95, from: 0, to: 1 },
    { start: 1.95, end: 5.185, from: 1, to: 2 },
    { start: 5.185, end: 7.885, from: 2, to: 3 },
  ]);
});

test('note paragraphs agree with the server cleanup on lines it empties or keeps (counts from strip_markdown)', () => {
  const count = (text: string) => {
    const lines = text.split('\n');
    return noteParagraphs(lines, 0, lines.length - 1).length;
  };
  assert.equal(count('#### Sub\nText under it.\n\nNext paragraph.'), 2);
  assert.equal(count('Before the link.\nhttps://example.com/page\nAfter the link.'), 2);
  assert.equal(count('Before.\n<br>\nAfter.'), 2);
  assert.equal(count('Before.\n`some code`\nAfter.'), 2);
  // The server's tag rule leaves "-bar" of "#foo-bar", so the line still joins its paragraph.
  assert.equal(count('Words here.\n#foo-bar\nMore words.'), 1);
  assert.equal(count('> - first item\n> - second item'), 2);
});

test('a click on a short sentence is not mistaken for a later one with the same letters', () => {
  const short = spokenLayout('Do it now. Then rest. Now.');
  const lines = ['Do it now. Then rest. Now.'];
  const paragraphs = noteParagraphs(lines, 0, 0);
  assert.equal(wordForSpot(short, false, lines, paragraphs, 0, 13), 3);
  assert.equal(wordForSpot(short, false, lines, paragraphs, 0, 23), 5);
});

test('a click after the last spoken line goes to the last sentence, not 0:00', () => {
  const paragraphs = noteParagraphs(note, 0, 5);
  assert.equal(wordForSpot(layout, false, note, paragraphs, 6, 0), 11);
});

test('a short sentence is highlighted at its own place, after the words before it', async () => {
  const { findSpoken } = await import('../../src/modules/read-along');
  const text = 'Do it now. Then rest. Now.';
  assert.deepEqual(findSpoken(text, 'Now.'), [6, 9]);
  assert.deepEqual(findSpoken(text, { sentence: 'Now.', after: ['Do it now.', 'Then rest.'] }), [22, 25]);
});

test('a recording made before exact sentences keeps the grouped pieces its marks count', async () => {
  const { segmentsForMarks } = await import('../../src/modules/chapters');
  const text = ['Title', 'One here. Two here. Three here.', 'Next paragraph here.'].join('\n\n');
  const build = (exact: boolean) => toSegments(text, { hasTitle: true, sentenceBySentence: exact });
  const grouped = build(false);
  const oldMarks = grouped.map((_, k) => ({ end: k + 1, segment: k }));
  // Old recording: its marks count the grouped pieces, so those are used.
  assert.deepEqual(segmentsForMarks(build, true, oldMarks), grouped);
  // A new recording counts one piece per sentence.
  const exact = build(true);
  const newMarks = [...exact.map((_, k) => ({ end: k + 1, segment: k })), { end: 9, segment: exact.length - 1 }];
  assert.deepEqual(segmentsForMarks(build, true, newMarks), exact);
  assert.deepEqual(segmentsForMarks(build, true, null), exact);
  assert.deepEqual(segmentsForMarks(build, false, newMarks), grouped);
});
