import { SENTENCE_END } from './text-segments';
import { locateSentence } from './text-locate';

/**
 * Read-along for chapters whose audio comes from the chapter server: which
 * paragraph of the note and which words in it belong to the moment being
 * heard, and the reverse (a spot in the note to a moment in the audio).
 *
 * The server sends the exact text it spoke (English when the note is German)
 * and, once aligned, a start and end time for every word of that text. The
 * spoken text keeps the note's paragraphs, so a spoken paragraph is matched to
 * the note paragraph with the same number. Inside it, an untranslated sentence
 * is found by its words; a translated one can only be placed by how far into
 * the paragraph it is (its share of the words).
 */

/** What the marker highlights inside the marked lines. */
export type Spoken =
  /** The words being spoken, found in the note by their letters. */
  | string
  /** The same, looked for after the words of `after` (what the marked lines say first), so a short sentence lands on its own place. */
  | { sentence: string; after: string[] }
  /** The part of the marked lines' words being spoken, as fractions [from, to) (translated text). */
  | { share: [number, number] }
  | null;

/** A chapter's spoken text and, once the server has aligned it, every word's time in milliseconds. */
export interface ReadAlongData {
  text: string;
  translated: boolean;
  words: { s: number; e: number }[] | null;
}

interface SpokenSentence {
  text: string;
  /** Word range [from, to) in the whole spoken text. */
  from: number;
  to: number;
}

interface SpokenParagraph {
  from: number;
  to: number;
  sentences: SpokenSentence[];
}

export interface SpokenLayout {
  /** Every word, as the server counts them (split at whitespace). */
  words: string[];
  paragraphs: SpokenParagraph[];
}

/** Words as the server counts them: split at whitespace. */
export const wordsOf = (s: string) => s.split(/\s+/).filter((w) => w.length > 0);

/** Where `spoken` sits in `text`: [from, to), or null when its words are not there. */
export function findSpoken(text: string, spoken: string | { sentence: string; after: string[] }): [number, number] | null {
  if (typeof spoken === 'string') return locateSentence(text, spoken);
  let pos = 0;
  for (const prior of spoken.after) {
    const found = locateSentence(text.slice(pos), prior);
    if (found) pos += found[1];
  }
  const found = locateSentence(text.slice(pos), spoken.sentence);
  return found ? [pos + found[0], pos + found[1]] : locateSentence(text, spoken.sentence);
}

/** Paragraphs and sentences of the spoken text, with word ranges that agree with the server's word timings. */
export function spokenLayout(text: string): SpokenLayout {
  const words: string[] = [];
  const paragraphs: SpokenParagraph[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    if (!paragraph.trim()) continue;
    const from = words.length;
    const sentences: SpokenSentence[] = [];
    const re = new RegExp(SENTENCE_END.source, 'g');
    let start = 0;
    const add = (piece: string) => {
      const w = wordsOf(piece);
      if (w.length === 0) return;
      sentences.push({ text: piece.trim(), from: words.length, to: words.length + w.length });
      words.push(...w);
    };
    let m: RegExpExecArray | null;
    while ((m = re.exec(paragraph)) !== null) {
      add(paragraph.slice(start, m.index + m[0].length));
      start = m.index + m[0].length;
    }
    add(paragraph.slice(start));
    if (words.length > from) paragraphs.push({ from, to: words.length, sentences });
  }
  return { words, paragraphs };
}

/** Word timings are trusted only when they count the same words as the text (give or take two). */
function usableTimings(data: ReadAlongData, layout: SpokenLayout): { s: number; e: number }[] | null {
  const w = data.words;
  return w && w.length > 0 && Math.abs(w.length - layout.words.length) <= 2 ? w : null;
}

/** The word being spoken at `time` seconds; without timings, estimated from the share of letters. */
export function wordAt(data: ReadAlongData, layout: SpokenLayout, time: number, duration: number | null): number | null {
  const n = layout.words.length;
  if (n === 0) return null;
  const timings = usableTimings(data, layout);
  if (timings) {
    const ms = time * 1000 + 50;
    let lo = 0;
    let hi = Math.min(timings.length, n) - 1;
    if (ms < timings[0].s) return 0;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (timings[mid].s <= ms) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  if (!duration || duration <= 0) return null;
  const target = Math.min(1, Math.max(0, time / duration)) * letters(layout.words, n);
  let seen = 0;
  for (let i = 0; i < n; i++) {
    seen += layout.words[i].length + 1;
    if (seen > target) return i;
  }
  return n - 1;
}

/** When word `index` starts, in seconds (null: unknown). */
export function timeOfWord(data: ReadAlongData, layout: SpokenLayout, index: number, duration: number | null): number | null {
  const timings = usableTimings(data, layout);
  if (timings) return (timings[Math.min(index, timings.length - 1)]?.s ?? 0) / 1000;
  if (!duration || duration <= 0) return null;
  return (letters(layout.words, index) / letters(layout.words, layout.words.length)) * duration;
}

function letters(words: string[], upTo: number): number {
  let sum = 0;
  for (let i = 0; i < upTo; i++) sum += words[i].length + 1;
  return sum;
}

// ---------------------------------------------------------------- the note side

/** Words of note text as the marker counts them: anything with a letter or digit (list dashes and the like do not count). */
export function noteWordRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) if (/[\p{L}\p{N}]/u.test(m[0])) out.push([m.index, m.index + m[0].length]);
  return out;
}

/** _URL_RE and _EMAIL_RE of tts_text.py as they are (normalize_for_tts runs at the end of strip_markdown). */
const URL_RE = /<?(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"')\]]+[^\s<>"')\].,;:!?]>?|<?\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s<>"')\]]*[^\s<>"')\].,;:!?]>?/gi;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;

/** A line the server's markdown cleanup (strip_markdown in vault_tts_cache.py) leaves empty. */
function emptyWhenSpoken(line: string): boolean {
  const t = line
    .replace(/^>\s?/, '')
    .replace(/`[^`]+`|!\[\[.*?\]\]|!\[.*?\]\(.*?\)|<[^>]+>|%%.*?%%/g, '')
    .replace(URL_RE, '')
    .replace(EMAIL_RE, '')
    // The server's tag rule: an ASCII letter first, no hyphen.
    .replace(/#[A-Za-z][\p{L}\p{N}_/]*/gu, '')
    .trim();
  return t === '' || /^---+$/.test(t) || /^\[!.*?\]/.test(t);
}

const LIST_ITEM = /^\s*([-*+]|\d+\.)\s+/;

/**
 * The note's paragraphs between lines `from` and `to` (inclusive), cut the way
 * the server cuts the spoken text: blank lines end a paragraph, every list item
 * and the heading stand alone, code blocks and lines left empty (embeds,
 * rules, callout titles) are not spoken.
 */
export function noteParagraphs(lines: string[], from: number, to: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  let inFence = false;
  let inComment = false;
  const close = (end: number) => {
    if (start >= 0) out.push([start, end]);
    start = -1;
  };
  for (let i = from; i <= to && i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      close(i - 1);
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    // A %% comment over several lines is not spoken (a line with an even count holds a whole one).
    const odd = (line.match(/%%/g) ?? []).length % 2 === 1;
    if (inComment || odd) {
      if (odd) inComment = !inComment;
      close(i - 1);
      continue;
    }
    // A bare ">" vanishes with its line break (the server's `^>\s?` takes the newline), joining its neighbours.
    if (line === '>') continue;
    if (emptyWhenSpoken(line)) {
      close(i - 1);
      continue;
    }
    // Only H1-H3 start a chapter, and the server puts a blank line after them; H4-H6 stay in their paragraph.
    const heading = /^#{1,3}\s/.test(line);
    if (heading || LIST_ITEM.test(line.replace(/^>\s?/, ''))) close(i - 1);
    if (start < 0) start = i;
    if (heading) close(i);
  }
  close(Math.min(to, lines.length - 1));
  return out;
}

/** Text of note lines [from, to] and where each line starts in it. */
function slice(lines: string[], [from, to]: [number, number]): { text: string; starts: number[] } {
  const starts: number[] = [];
  let text = '';
  for (let i = from; i <= to; i++) {
    if (i > from) text += '\n';
    starts.push(text.length);
    text += lines[i];
  }
  return { text, starts };
}

// ---------------------------------------------------------------- both directions

export interface MarkedSpot {
  /** Note lines to mark, 0-based and inclusive. */
  lines: [number, number];
  spoken: Spoken;
}

/**
 * Where in the note the word `word` of the spoken text sits: the note paragraph
 * to mark, and the sentence (or its share of the paragraph) inside it.
 */
export function spotForWord(layout: SpokenLayout, translated: boolean, word: number, notes: string[], paragraphs: [number, number][]): MarkedSpot | null {
  if (paragraphs.length === 0) return null;
  const pIndex = layout.paragraphs.findIndex((p) => word >= p.from && word < p.to);
  const p = layout.paragraphs[pIndex];
  if (!p) return null;
  const sentence = p.sentences.find((s) => word >= s.from && word < s.to) ?? p.sentences[p.sentences.length - 1];

  if (layout.paragraphs.length === paragraphs.length) {
    const lines = paragraphs[pIndex];
    if (!translated) return { lines, spoken: { sentence: sentence.text, after: p.sentences.filter((s) => s.from < sentence.from).map((s) => s.text) } };
    const n = p.to - p.from;
    return { lines, spoken: { share: [(sentence.from - p.from) / n, (sentence.to - p.from) / n] } };
  }

  // The paragraphs do not line up (a translation merged or split some):
  // first the paragraph its share of the chapter's words points to.
  const counts = paragraphs.map((lines) => noteWordRanges(slice(notes, lines).text).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const all = layout.words.length;
  if (total === 0 || all === 0) return { lines: paragraphs[0], spoken: null };
  const a = (sentence.from / all) * total;
  const b = (sentence.to / all) * total;
  const mid = (a + b) / 2;
  let guess = counts.length - 1;
  let before = 0;
  for (const [k, count] of counts.entries()) {
    if (mid < before + count) {
      guess = k;
      break;
    }
    before += count;
  }
  if (!translated) {
    // Its own words, looked for nearest the guess first: a short sentence ("No.") also occurs elsewhere.
    const near = paragraphs.map((_, k) => k).sort((x, y) => Math.abs(x - guess) - Math.abs(y - guess));
    for (const k of near) {
      if (locateSentence(slice(notes, paragraphs[k]).text, sentence.text)) return { lines: paragraphs[k], spoken: sentence.text };
    }
  }
  const start = counts.slice(0, guess).reduce((x, y) => x + y, 0);
  const count = counts[guess];
  const share: [number, number] = count > 0 ? [Math.max(0, (a - start) / count), Math.min(1, (b - start) / count)] : [0, 1];
  return { lines: paragraphs[guess], spoken: { share } };
}

/**
 * The reverse: the spoken word where the sentence at note line `line`, column
 * `ch` starts. Falls back to the start of the paragraph the line is in.
 */
export function wordForSpot(layout: SpokenLayout, translated: boolean, notes: string[], paragraphs: [number, number][], line: number, ch: number): number | null {
  let q = paragraphs.findIndex(([from, to]) => line >= from && line <= to);
  if (q < 0) q = paragraphs.findIndex(([from]) => from > line);
  if (q < 0) {
    // After the chapter's last spoken line (the blank line before the next heading): its last sentence, not 0:00.
    const last = layout.paragraphs[layout.paragraphs.length - 1];
    return last ? last.sentences[last.sentences.length - 1].from : null;
  }
  const inside = paragraphs[q][0] <= line;
  const { text, starts } = slice(notes, paragraphs[q]);
  const offset = inside ? starts[line - paragraphs[q][0]] + ch : 0;
  const noteWords = noteWordRanges(text);
  const before = noteWords.filter(([s]) => s < offset).length;
  const share = noteWords.length > 0 ? Math.min(before, noteWords.length - 1) / noteWords.length : 0;

  if (layout.paragraphs.length === paragraphs.length) {
    const p = layout.paragraphs[q];
    if (!translated) {
      // Each sentence is searched after the previous one, so a short sentence ("Now.") is not found inside an earlier one.
      let hit: SpokenSentence | null = null;
      let from = 0;
      for (const s of p.sentences) {
        const found = locateSentence(text.slice(from), s.text);
        if (!found) continue;
        if (from + found[0] > offset) break;
        hit = s;
        from += found[1];
      }
      if (hit) return hit.from;
    }
    const word = p.from + Math.floor(share * (p.to - p.from));
    return sentenceStart(p, word);
  }

  // Paragraphs do not line up: by share of the whole chapter.
  const counts = paragraphs.map((lines) => noteWordRanges(slice(notes, lines).text).length);
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  const notePos = counts.slice(0, q).reduce((a, b) => a + b, 0) + share * counts[q];
  const word = Math.min(layout.words.length - 1, Math.floor((notePos / total) * layout.words.length));
  const p = layout.paragraphs.find((x) => word >= x.from && word < x.to);
  return p ? sentenceStart(p, word) : word;
}

function sentenceStart(p: SpokenParagraph, word: number): number {
  return (p.sentences.find((s) => word >= s.from && word < s.to) ?? p.sentences[0])?.from ?? p.from;
}
