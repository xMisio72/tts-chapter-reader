import { CURRENCY_UNITS, DEGREES, MONTHS, SAME_WORDS, SYMBOLS, UNITS } from './spoken-forms';

/**
 * Did a voice say the passage it was given? Compares the passage with the
 * transcript that came with the audio.
 *
 * Words have to be the same, every one of them. Shorthand (symbols, units,
 * some numbers) may also show up the way it is pronounced: "%" as "percent",
 * "1/3" as "one third", "IV" as "four". Every such form is listed in
 * spoken-forms.ts or worked out here. Anything else counts as a wrong reading,
 * because nobody could tell "five" from "fifty" or "milligrams" from "grams" by
 * counting words. That costs little: the model nearly always keeps the form of
 * the text, so a refused reading is usually fine on the next try.
 */

const CARDINALS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const ORDINALS =
  'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

/** "twenty one" or "twenty first", without the space; null for anything but a whole number up to 99. */
function inWords(n: number, ordinal = false): string | null {
  if (!Number.isInteger(n) || n < 0 || n > 99) return null;
  const small = ordinal ? ORDINALS : CARDINALS;
  if (n < 20) return small[n];
  const tens = TENS[Math.floor(n / 10) - 2];
  if (n % 10 === 0) return ordinal ? tens.replace(/y$/, 'ieth') : tens;
  return tens + small[n % 10];
}

/** Digits get a mark on both sides, so "5" never matches the beginning of "50". */
const number = (digits: string) => `\u0001${digits}\u0001`;

/** "4", "four", "fourth" and "the fourth" for IV. */
function romanNumeral(text: string): string[] {
  const values = [...text].map((c) => ({ I: 1, V: 5, X: 10 })[c] ?? 0);
  const n = values.reduce((sum, v, i) => sum + (v < (values[i + 1] ?? 0) ? -v : v), 0);
  const cardinal = inWords(n);
  const ordinal = inWords(n, true);
  return cardinal && ordinal ? [number(String(n)), cardinal, ordinal, `the${ordinal}`] : [];
}

/** How a fraction is said: "one third", "a third", "three quarters", "half". */
function fraction(top: number, bottom: number): string[] {
  const count = inWords(top);
  const part = inWords(bottom, true);
  if (!count || !part || top < 1 || bottom < 2) return [];
  const names = bottom === 2 ? ['half'] : bottom === 4 ? ['quarter', 'fourth'] : [part];
  return names.flatMap((name) => (top > 1 ? [`${count}${name}s`] : [`one${name}`, `a${name}`, name]));
}

/** "12/24/2026" in words. Which number is the month depends on the country, so both orders count. */
function dateInWords(a: string, b: string, year: string): string[] {
  const out: string[] = [];
  for (const [month, day] of [[a, b], [b, a]]) {
    const name = MONTHS[Number(month) - 1];
    if (!name || Number(day) > 31) continue;
    for (const ending of ['', 'st', 'nd', 'rd', 'th']) {
      const d = number(String(Number(day))) + ending;
      out.push(name + d + number(year), d + name + number(year));
    }
  }
  return out;
}

/** "200k" as "200,000", "200000" or "200 thousand". */
function thousands(digits: string): string[] {
  const out = [`${number(digits)}thousand`, `${number(digits)}tausend`];
  // Three digits behind the point could be thousands already ("1,200k"): nothing to work out there.
  if (/^\d+(?:[.,]\d{1,2})?$/.test(digits)) {
    const full = Math.round(Number(digits.replace(',', '.')) * 1000);
    out.push(number(String(full)), number(full.toLocaleString('en-US')), number(full.toLocaleString('de-DE')));
  }
  return out;
}

/** One piece of a text: how it is written, and what may stand for it instead. */
interface Token {
  written: string;
  spoken: string[];
}

type Kind = 'start' | 'word' | 'number' | 'unit' | 'degree' | 'slash';

const NUMBER = '\\p{N}+(?:[.,:]\\p{N}+)*';
const CURRENCY = new RegExp(`([$€£¥₹₩₽])\\s?(${NUMBER}(?:\\s?(?:${CURRENCY_UNITS})(?![\\p{L}\\p{N}]))?)`, 'giu');
const TOKEN = new RegExp(
  [
    '(?<date>(?<![\\p{N}/])\\p{N}{1,2}/\\p{N}{1,2}/\\p{N}{4}(?![\\p{N}/]))(?<time>,?\\s(?=\\p{N}{1,2}:\\p{N}{2}))?',
    '(?<part>(?<![\\p{N}/.,])\\p{N}{1,2}/\\p{N}{1,2}(?![\\p{N}/]))',
    `(?<digits>${NUMBER})(?<ending>(?:st|nd|rd|th|k)(?![\\p{L}\\p{N}]))?`,
    '(?<word>[\\p{L}\\p{M}]+)',
    '(?<dash>[‐–—−-])',
    '(?<dot>(?<=\\p{L}{2})\\.(?=\\p{L}{2}))',
    '(?<mark>(?<=\\p{N})[\'"′]+)',
    '[%‰$€£¥₹₩₽¢°=+±×÷&≤≥≠<>/~≈→@#*^§]',
  ].join('|'),
  'gu',
);

/** One spelling for things that can be typed in more than one way. */
function tidy(text: string): string {
  const clean = text
    // Nobody says these, and the last three hide inside emojis.
    .replace(/™|®|©|\ufe0e|\ufe0f|\u20e3/gu, '')
    // Thousands set apart by a fixed space or an apostrophe are one number.
    .replace(/(\p{N})[\u00a0\u2009\u202f'’](?=\p{N}{3}(?!\p{N}))/gu, '$1')
    .replace(/(?<![\p{L}])(k?)m(?:²|\^2)/gu, '$1qm')
    .replace(/(?<![\p{L}])m(?:³|\^3)/gu, 'cbm')
    // The next step turns "5½" into "51/2" and "10²" into "102" unless something stands between.
    .replace(/(?<=\p{N})(?=[¼-¾⅐-⅞])/gu, ' ')
    .replace(/[⁰¹²³⁴-⁹]+/gu, '^$&')
    .normalize('NFKC')
    .replace(/\u2044/gu, '/')
    .replace(/\s?°\s?C(?![\p{L}\p{N}])/gu, ' gradc')
    .replace(/!=/gu, '≠')
    .replace(/<=/gu, '≤')
    .replace(/>=/gu, '≥')
    .replace(/[-=]{1,2}>|<-{1,2}(?!\p{N})/gu, ' → ')
    .replace(/(?<=[\p{L}\p{N}])['’](?=\p{L})/gu, '')
    // "$5" and "5 dollars" have the currency on different sides.
    .replace(CURRENCY, '$2 $1 ');
  return SAME_WORDS.reduce((t, [pattern, short]) => t.replace(pattern, short), clean);
}

function tokenize(text: string): Token[] {
  const clean = tidy(text);
  const out: Token[] = [];
  /** What came before, and where it ended. */
  let before = 'start' as Kind;
  let end = 0;
  for (const match of clean.matchAll(TOKEN)) {
    const raw = match[0];
    const { date, time, part, digits, ending, word, dash, dot, mark } = match.groups as Record<string, string | undefined>;
    const left = clean.slice(0, match.index);
    const right = clean.slice(match.index + raw.length);
    const close = match.index - end <= 1;
    const beforeNumber = /^\s?[$€£]?\p{N}/u.test(right);

    const add = (kind: Kind, written: string, spoken: string[] = []) => {
      out.push({ written, spoken });
      before = kind;
      end = match.index + raw.length;
    };
    const symbol = (written: string, name = written) =>
      add(written === '°' ? 'degree' : written === '/' ? 'slash' : 'unit', written, SYMBOLS[name]);

    if (date) {
      const [a, b, year] = date.split('/');
      const said = dateInWords(a, b, year);
      // "December 24, 2026, at 6:30"
      add('number', [a, b, year].map(number).join('/'), time ? [...said, ...said.map((form) => `${form}at`)] : said);
    } else if (part) {
      const [a, b] = part.split('/');
      const said = fraction(Number(a), Number(b));
      // "5 1/2" is "five and a half".
      const joined = before === 'number' && close ? said.map((form) => `and${form}`) : [];
      const divided = ['', ...SYMBOLS.over].map((by) => number(a) + by + number(b));
      add('number', `${number(a)}/${number(b)}`, [...said, ...joined, ...divided]);
    } else if (digits) {
      const said = /^\d+$/.test(digits) ? inWords(Number(digits), !!ending) : null;
      add('number', number(digits) + (ending ?? ''), ending === 'k' ? thousands(digits) : said ? [said] : []);
    } else if (word) {
      const lower = word.toLowerCase();
      // Behind a number, or behind the slash of another unit ("km/h"). The s in "1990s" is none.
      const measured = close && (before === 'slash' || (before === 'number' && !/\p{N}{4}s$/u.test(left + lower)));
      const unit = measured ? (UNITS.get(word) ?? UNITS.get(lower)) : undefined;
      if (before === 'degree' && close && DEGREES[lower]) add('unit', lower, DEGREES[lower]);
      else if (unit) add('unit', lower, unit);
      // A single letter is only a numeral behind a name ("World War I"), not in "When I went".
      else if (/^(?=[IVX]{2}|[IVX]$)X{0,3}(IX|IV|V?I{0,3})$/.test(word) && (word.length > 1 || /[\p{L}\p{N},;] \p{Lu}\p{L}+ $/u.test(left))) {
        add('word', lower, romanNumeral(word));
      } else add('word', lower);
    } else if (dash) {
      const spaced = /^\s/u.test(right);
      const between = close && before !== 'word' && before !== 'start';
      if (!beforeNumber) continue;
      // The real minus sign is one everywhere, a hyphen only right in front of a number.
      if (raw === '−') symbol('-', between ? '−' : 'minus');
      else if (!spaced && !/[\p{L}\p{N})\]%°$€£]$/u.test(left)) symbol('-', 'minus');
      // Any other dash is punctuation, unless it stands between two numbers.
      else if (between) symbol('-', spaced ? 'spaced' : 'range');
    } else if (dot) symbol('.', 'dot');
    else if (mark === "'" || mark === '′') symbol("'", 'feet');
    else if (mark) {
      const closes = left.split('"').length % 2 === 0;
      symbol('"', closes || /['′]\p{N}+$/u.test(left) ? 'quote' : 'inches');
    }
    else if (raw === '/') symbol('/', before === 'number' || before === 'unit' ? 'over' : 'or');
    else if (raw === '≈') symbol('~');
    else if (raw === '#' && !beforeNumber && /(^|\s)$/u.test(left)) symbol('#', 'tag');
    else if (raw === '*' && before === 'number' && beforeNumber) symbol('*', '×');
    else if (raw === '^' && before === 'word') symbol('^', 'raised');
    // ">" in a path ("Settings > Files") is an arrow, in front of a number it is "greater than".
    else if ((raw === '<' || raw === '>') && !beforeNumber) symbol(raw, '→');
    else symbol(raw);
  }
  return out;
}

/** True when the transcript has every word of the passage and nothing else. */
export function sameReading(passage: string, transcript: string): boolean {
  // Compared without spaces, so "E-Mail" equals "Email" and "할 수" equals "할수".
  const heard = tokenize(transcript)
    .map((token) => token.written)
    .join('');
  // Every place in the transcript the passage can have got to so far.
  let reached = new Set([0]);
  for (const { written, spoken } of tokenize(passage)) {
    const next = new Set<number>();
    for (const from of reached) {
      for (const form of [written, ...spoken]) if (heard.startsWith(form, from)) next.add(from + form.length);
    }
    reached = next;
  }
  return reached.has(heard.length);
}

/** False for a passage without a single letter or digit ("***", "→"). */
export function hasWords(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}
