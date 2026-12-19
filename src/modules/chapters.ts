import { Notice } from 'obsidian';
import type { AudioCache } from './audio-cache';
import { contentHash } from './audio-cache';
import type { AudioPlaybackManager, ChapterProvider, ChapterSource } from './audio-playback';
import { splitIntoChapters } from './chapter-split';
import type { Engine } from './engines';
import { detectChapterLanguages } from './language';
import { spokenDates } from '../utils';
import type { Recorder } from './recorder';
import type { ChapterFlags, PluginSettings, RecordAhead } from './settings-data';
import type { SegmentMark } from '../shared/idb';
import type { TextSegment } from '../shared/protocol';
import { CHAPTER_LEAD_MS, SENTENCE_END, estimateSeconds, toSegments, withChapterLead } from './text-segments';
import { cachedTranslation, storeTranslation, translateText, type Translator } from './translators';
import { noteWordRanges, wordsOf, type Spoken } from './read-along';
import { locateSentence } from './text-locate';
import { JobCancelled, type CancelToken } from './tts-worker-client';

/**
 * A recording's pieces: when each starts and ends, and the segments [from, to)
 * it holds. The encoder's final flush repeats the last piece's segment with a
 * later end; that only extends the piece, it is not one of its own.
 */
export function piecesOf(marks: SegmentMark[], segmentCount: number): { start: number; end: number; from: number; to: number }[] {
  const out: { start: number; end: number; from: number; to: number }[] = [];
  for (const mark of marks) {
    const last = out[out.length - 1];
    if (last && mark.segment <= last.from) {
      last.end = Math.max(last.end, mark.end);
      continue;
    }
    if (last) last.to = mark.segment;
    out.push({ start: last ? last.end : 0, end: mark.end, from: mark.segment, to: segmentCount });
  }
  return out;
}

/**
 * The segments a saved recording's marks were counted against: the current way
 * (`exact`), unless the marks count other pieces, which means the recording
 * was made with sentences grouped (before "Exact sentence highlighting").
 */
export function segmentsForMarks(build: (exact: boolean) => TextSegment[], exact: boolean, marks: SegmentMark[] | null): TextSegment[] {
  const segments = build(exact);
  if (!exact || !marks?.length || new Set(marks.map((m) => m.segment)).size === segments.length) return segments;
  return build(false);
}

function countWords(text: string): number {
  return wordsOf(text).length;
}

function paragraphCount(text: string): number {
  return text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
}

/**
 * A note being listened to, as a list of chapters (one per heading).
 *
 * Each chapter's recording is saved under a hash of its text and the voice.
 * An edited chapter therefore shows up as "not recorded" on its own and is
 * recorded again, while every other chapter keeps its audio.
 */

export interface Chapter {
  i: number;
  title: string;
  /** Heading level 1-6; 0 for the text before the first heading. */
  level: number;
  /** Stable name for the favorite/hidden marks. */
  key: string;
  estSec: number;
  /** A saved recording exists for the current text and voice. */
  cached: boolean;
  duration: number | null;
  /** Nothing to read aloud. */
  empty: boolean;
  pinned: boolean;
  hidden: boolean;
  recording: boolean;
  /** Language of the text when it is not English (ISO 639-1), else null. */
  lang: string | null;
  /** The voice reads an English translation of this chapter. */
  translated: boolean;
  translating: boolean;
}

/** What the player and the plugin need from a note that is being read. */
export interface ChapterSession {
  chapters: Chapter[];
  currentIndex: number;
  /** Shown in the player: the note's name, or "Selection" and the like. */
  title: string;
  /** Vault path of the note being read; null for loose text. */
  notePath: string | null;
  /** Only favorite chapters play. */
  favoritesOnly: boolean;
  setFavoritesOnly(on: boolean): void;
  /** Everything the voice says for this note, chapter by chapter. */
  spokenText(): string;
  /** Note lines [from, to] being read at `time` seconds into chapter `i`; null when unknown. */
  positionLines(i: number, time: number): [number, number] | null;
  /** The words being spoken at `time` seconds into chapter `i`, inside the lines positionLines gives, when known. */
  positionSentence?(i: number, time: number): Spoken;
  /**
   * The chapter that contains note line `line`, and the time in it where the
   * sentence at column `ch` starts (the paragraph's start without `ch`; null:
   * unknown, start of chapter). `markdown` is the note as the editor shows it.
   */
  locate(line: number, markdown?: string, ch?: number): Promise<{ index: number; time: number | null } | null>;
  /** Begin at chapter `index` (default: the first playable one), `time` seconds in when known. False when nothing may play. */
  start(index?: number, time?: number): boolean;
  /** Every language other than English in the note. */
  foreignLanguages(): string[];
  /** The note was renamed or moved while it is being read. */
  renamed?(path: string, title: string): void;
  /** Show the chapter list in the player. */
  showList: boolean;
  /** Favorite and hidden marks can be remembered (there is a note to attach them to). */
  canFlag: boolean;
  /** Recordings exist for this session (false for the system voice). */
  canRecord: boolean;
  /** The first language other than English found in the note, or null. */
  foreignLanguage(): string | null;
  play(i: number): void;
  togglePinned(i: number): void;
  toggleHidden(i: number): void;
  rerecord(i: number): void | Promise<void>;
  /** The note or the settings changed: bring the chapter list up to date. */
  refresh(): Promise<void>;
  destroy(): void;
}

interface LocalChapter extends Chapter {
  /** What the voice says (the translation, when there is one). */
  text: string;
  /** The chapter as written in the note. */
  source: string;
  hasTitle: boolean;
  hash: string;
  /** Written in another language and not translated yet. */
  needsTranslation: boolean;
  /** Note lines of the chapter and of each spoken paragraph (see chapter-split). */
  line: number;
  endLine: number;
  paragraphLines: [number, number][] | null;
  /** The pieces the voice speaks, in order; `paragraph` on each links back to the text. */
  segments: TextSegment[];
  /** Where each recorded piece ends; known for recordings made by this plugin version. */
  marks: SegmentMark[] | null;
}

export interface TranslationSetup {
  /** The voice in use wants English text. */
  wanted: boolean;
  /** How to translate; null when translation is off. */
  translator: Translator | null;
}

export interface LocalSessionDeps {
  getSettings: () => PluginSettings;
  /** The engine that records audio, or null when the system voice speaks. */
  getEngine: () => Engine | null;
  getTranslation: () => TranslationSetup;
  audioManager: AudioPlaybackManager;
  recorder: Recorder;
  cache: AudioCache;
  /** Markdown to spoken text (the plugin's text filters). */
  clean: (markdown: string) => string;
  saveFlags: (notePath: string, key: string, flags: ChapterFlags) => void;
  onChange: () => void;
}

export interface LocalSessionSource {
  /** Vault path of the note; null for a selection or other loose text. */
  notePath: string | null;
  title: string;
  getMarkdown: () => Promise<string>;
  /** The note's own `tts-lang` property (ISO 639-1); outranks language detection. */
  language?: string | null;
}

export class LocalChapterSession implements ChapterSession {
  chapters: LocalChapter[] = [];
  currentIndex = 0;
  showList = true;
  canFlag: boolean;
  canRecord = true;
  favoritesOnly: boolean;

  private destroyed = false;
  private started = false;
  /** A background recording failed; stop queueing more for this note. */
  private aheadBroken = false;
  private aheadRunning = false;
  private aheadAgain = false;
  private removeRecorderListener: () => void;
  /** Translations in flight, by chapter key + source text + translator, so a chapter is never translated twice at once. */
  private translating = new Map<string, Promise<boolean>>();
  private cancels = new Set<CancelToken>();
  /** Bumped per rebuild; an older rebuild that finishes late must not replace a newer list. */
  private rebuildGen = 0;

  constructor(private deps: LocalSessionDeps, private source: LocalSessionSource) {
    // Loose text (a selection) still gets chapters, but marks need a note to live in.
    this.canFlag = source.notePath !== null;
    this.favoritesOnly = this.canFlag && deps.getSettings().favoritesOnly;
    this.removeRecorderListener = deps.recorder.addListener({
      onChange: (hash, event, info) => this.onRecorderEvent(hash, event, info),
    });
  }

  /** Read the note and work out its chapters. False when there is nothing to read. */
  async load(): Promise<boolean> {
    await this.rebuild();
    return this.chapters.some((c) => !c.empty);
  }

  private async rebuild(): Promise<void> {
    const gen = ++this.rebuildGen;
    const settings = this.deps.getSettings();
    const engine = this.deps.getEngine();
    this.canRecord = engine !== null;

    const markdown = await this.source.getMarkdown();
    const parts = splitIntoChapters(markdown, {
      noteTitle: this.source.title,
      readHeadings: settings.readHeadings,
      skipStackedHeadings: settings.skipStackedHeadings,
      clean: this.deps.clean,
    });
    const flags = this.source.notePath ? settings.chapterFlags[this.source.notePath] ?? {} : {};
    const translation = this.deps.getTranslation();
    // A note's `tts-lang` property outranks detection (`en` = read as it is).
    const noteLanguage = this.source.language ?? null;
    const languages = !translation.wanted ? parts.map(() => null) : noteLanguage ? parts.map(() => noteLanguage) : detectChapterLanguages(parts.map((p) => p.text));

    const chapters: LocalChapter[] = [];
    for (const [i, part] of parts.entries()) {
      // Languages the user chose to hear as they are count as readable.
      const detected = languages[i];
      const lang = detected && detected !== 'en' && !settings.translation.readAsIs.includes(detected) ? detected : null;
      let text = part.text;
      let translated = false;
      let needsTranslation = false;
      if (lang && translation.translator && !part.empty) {
        const saved = await cachedTranslation(translation.translator.id(), part.text);
        if (saved !== undefined) {
          text = saved;
          translated = true;
        } else {
          needsTranslation = true;
        }
      }
      // An English voice says dates as words ("third April 2026"); other languages keep their digits.
      if (engine?.id === 'builtin' || translated || languages[i] === 'en' || noteLanguage === 'en') text = spokenDates(text);
      // The system voice keeps no recordings, so there is nothing to look up.
      // A chapter still waiting for its translation must not match a recording
      // of the untranslated text.
      const hash = engine ? await contentHash(this.fingerprint(engine), needsTranslation ? `untranslated\n${text}` : text) : '';
      const meta = engine && !part.empty ? await this.deps.cache.meta(hash) : undefined;
      chapters.push({
        i,
        title: part.title,
        level: part.level,
        key: part.key,
        text,
        source: part.text,
        hasTitle: part.hasTitle,
        hash,
        estSec: estimateSeconds(text),
        cached: engine ? meta !== undefined : true,
        duration: meta?.duration ?? null,
        empty: part.empty,
        pinned: flags[part.key]?.pinned ?? false,
        hidden: flags[part.key]?.hidden ?? false,
        recording: engine ? this.deps.recorder.stateOf(hash) === 'running' : false,
        lang,
        translated,
        needsTranslation,
        line: part.line,
        endLine: part.endLine,
        // A translation has its own paragraphs; they match the note's only when the count agrees.
        paragraphLines: translated && part.paragraphLines && part.paragraphLines.length !== paragraphCount(text) ? null : part.paragraphLines,
        segments: this.segmentsMatching(text, part.hasTitle, meta?.marks ?? null),
        marks: meta?.marks ?? null,
        translating: this.translating.has(this.translatingKey(part.key, part.text, translation.translator?.id() ?? '')),
      });
    }
    if (gen !== this.rebuildGen) return;
    this.chapters = chapters;
  }

  private translatingKey(key: string, source: string, translatorId: string): string {
    return `${key}\n${translatorId}\n${source}`;
  }

  /** Every language other than English in the note, in order of appearance. */
  foreignLanguages(): string[] {
    const out: string[] = [];
    for (const c of this.chapters) if (c.lang && !c.empty && !out.includes(c.lang)) out.push(c.lang);
    return out;
  }

  /** Free voices record one sentence at a time when exact highlighting is on; billed ones keep fewer, bigger requests. */
  private sentenceBySentence(engine: Engine | null): boolean {
    return this.deps.getSettings().exactSentences && !!engine && !engine.metered;
  }

  /**
   * The pieces a saved recording's marks count. A recording from before
   * "Exact sentence highlighting" (same hash, see fingerprint) numbers its
   * marks by the grouped pieces of that time; one piece per sentence would
   * point every mark at the wrong sentence. When nothing was grouped the two
   * ways give the same list, so the count settles it.
   */
  private segmentsMatching(text: string, hasTitle: boolean, marks: SegmentMark[] | null): TextSegment[] {
    return segmentsForMarks((exact) => this.segmentsFor(text, hasTitle, exact), this.sentenceBySentence(this.deps.getEngine()), marks);
  }

  private segmentsFor(text: string, hasTitle: boolean, sentenceBySentence = this.sentenceBySentence(this.deps.getEngine())): TextSegment[] {
    const segments = toSegments(text, { hasTitle, sentenceBySentence });
    return this.deps.getSettings().pauseAtChapterStart ? withChapterLead(segments) : segments;
  }

  positionLines(i: number, time: number): [number, number] | null {
    const c = this.chapters[i];
    if (!c) return null;
    const whole: [number, number] = [c.line, c.endLine];
    if (!c.marks || !c.paragraphLines) return whole;
    const pieces = piecesOf(c.marks, c.segments.length);
    const piece = pieces.find((p) => time < p.end) ?? pieces[pieces.length - 1];
    const paragraph = piece ? c.segments[piece.from]?.paragraph : undefined;
    return paragraph !== undefined && c.paragraphLines[paragraph] ? c.paragraphLines[paragraph] : whole;
  }

  positionSentence(i: number, time: number): Spoken {
    const c = this.chapters[i];
    if (!c?.marks?.length || !c.paragraphLines) return null;
    const pieces = piecesOf(c.marks, c.segments.length);
    const piece = pieces.find((p) => time < p.end) ?? pieces[pieces.length - 1];
    const from = piece.from;
    const text = c.segments.slice(piece.from, piece.to).map((s) => s.text).join(' ').trim();
    if (!text) return null;
    // Within a piece the voice keeps a steady pace, so how far into the piece we
    // are says which of its sentences is being spoken.
    const length = piece.end - piece.start;
    const progress = length > 0 ? Math.min(1, Math.max(0, (time - piece.start) / length)) : 0;
    const sentences = text.split(new RegExp(SENTENCE_END.source)).filter((s) => s.trim());
    let seen = 0;
    let sentence = sentences[sentences.length - 1] ?? text;
    for (const s of sentences) {
      seen += s.length + 1;
      if (seen / (text.length + 1) > progress) {
        sentence = s;
        break;
      }
    }
    const paragraph = c.segments[from]?.paragraph;
    const inParagraph = c.segments.map((s, k) => ({ s, k })).filter((x) => x.s.paragraph === paragraph);
    const earlier = sentences.slice(0, sentences.indexOf(sentence));
    if (!c.translated) {
      // What the paragraph says before it, so a short sentence ("No.") is looked for after those words.
      return { sentence, after: [...inParagraph.filter((x) => x.k < from).map((x) => x.s.text), ...earlier] };
    }
    // A translation is not in the note: mark the sentence's share of its paragraph instead.
    const total = countWords(inParagraph.map((x) => x.s.text).join(' '));
    if (!total) return null;
    const before = countWords(inParagraph.filter((x) => x.k < from).map((x) => x.s.text).join(' ')) + countWords(earlier.join(' '));
    return { share: [before / total, Math.min(1, (before + countWords(sentence)) / total)] };
  }

  locate(line: number, markdown?: string, ch?: number): Promise<{ index: number; time: number | null } | null> {
    return Promise.resolve(this.locateNow(line, markdown, ch));
  }

  private locateNow(line: number, markdown?: string, ch?: number): { index: number; time: number | null } | null {
    // A line no read chapter covers (a left-out stacked heading, an empty part): the next chapter that is read.
    const c =
      this.chapters.find((chapter) => line >= chapter.line && line <= chapter.endLine && !chapter.empty) ??
      this.chapters.find((chapter) => chapter.line > line && !chapter.empty);
    if (!c) return null;
    if (!c.marks?.length || !c.paragraphLines) return { index: c.i, time: null };
    const paragraph = c.paragraphLines.findIndex(([from, to]) => line >= from && line <= to);
    if (paragraph < 0) return { index: c.i, time: null };
    const inParagraph = c.segments.map((s, k) => ({ s, k })).filter((x) => x.s.paragraph === paragraph);
    if (inParagraph.length === 0) return { index: c.i, time: null };
    const segment =
      markdown !== undefined && ch !== undefined ? this.segmentAt(c, inParagraph, c.paragraphLines[paragraph], markdown, line, ch) : inParagraph[0].k;

    // The recorded piece holding that segment.
    const piece = piecesOf(c.marks, c.segments.length).find((p) => segment >= p.from && segment < p.to);
    if (!piece) return { index: c.i, time: null };
    // A piece of several sentences: the voice keeps a steady pace, so the segment's share of the text says when it starts.
    const pieceSegments = c.segments.slice(piece.from, piece.to);
    const total = pieceSegments.reduce((sum, s) => sum + s.text.length + 1, 0);
    const before = pieceSegments.slice(0, segment - piece.from).reduce((sum, s) => sum + s.text.length + 1, 0);
    return { index: c.i, time: total > 0 ? piece.start + (before / total) * (piece.end - piece.start) : piece.start };
  }

  /** The spoken piece of a paragraph that holds note line `line`, column `ch`. */
  private segmentAt(c: LocalChapter, inParagraph: { s: TextSegment; k: number }[], [from, to]: [number, number], markdown: string, line: number, ch: number): number {
    const lines = markdown.split('\n');
    const text = lines.slice(from, to + 1).join('\n');
    let offset = ch;
    for (let i = from; i < line; i++) offset += (lines[i]?.length ?? 0) + 1;
    if (!c.translated) {
      // Each piece is searched after the previous one, so a short sentence ("Now.") is not found inside an earlier one.
      let hit = inParagraph[0].k;
      let pos = 0;
      for (const { s, k } of inParagraph) {
        const found = locateSentence(text.slice(pos), s.text);
        if (!found) continue;
        if (pos + found[0] > offset) break;
        hit = k;
        pos += found[1];
      }
      return hit;
    }
    // A translation is not in the note: go by how far into the paragraph the spot is.
    const words = noteWordRanges(text);
    const share = words.length > 0 ? words.filter(([start]) => start < offset).length / words.length : 0;
    const counts = inParagraph.map((x) => countWords(x.s.text));
    const target = share * counts.reduce((a, b) => a + b, 0);
    let seen = 0;
    for (const [n, count] of counts.entries()) {
      seen += count;
      if (seen > target) return inParagraph[n].k;
    }
    return inParagraph[inParagraph.length - 1].k;
  }

  foreignLanguage(): string | null {
    return this.chapters.find((c) => c.lang && !c.empty)?.lang ?? null;
  }

  /**
   * What a recording depends on besides the text: the voice, whether the
   * chapter starts with a pause, and for free voices whether sentences were
   * recorded in groups. Sentence by sentence is the default and adds nothing,
   * so recordings made before it existed are still found: segmentsMatching()
   * reads their marks the grouped way, and their highlight stays estimated.
   * Turning it off records the grouped version again.
   */
  private fingerprint(engine: Engine): string {
    let print = engine.fingerprint();
    if (this.deps.getSettings().pauseAtChapterStart) print += `:start${CHAPTER_LEAD_MS}`;
    if (!engine.metered && !this.sentenceBySentence(engine)) print += ':grouped';
    return print;
  }

  private segments(chapter: LocalChapter) {
    chapter.segments = this.segmentsFor(chapter.text, chapter.hasTitle);
    return chapter.segments;
  }

  /**
   * Translate a chapter that still needs it, then point its hash at the
   * English text. Resolves false when the session ended meanwhile.
   */
  private prepare(chapter: LocalChapter): Promise<boolean> {
    if (!chapter.needsTranslation) return Promise.resolve(true);
    const { translator } = this.deps.getTranslation();
    const jobKey = this.translatingKey(chapter.key, chapter.source, translator?.id() ?? '');
    const running = this.translating.get(jobKey);
    if (running) return running;

    const job = (async () => {
      if (!translator || !chapter.lang) {
        chapter.needsTranslation = false;
        return !this.destroyed;
      }
      const cancel: CancelToken = { cancelled: false };
      this.cancels.add(cancel);
      chapter.translating = true;
      this.deps.onChange();
      // The note may be rebuilt while this runs (an edit elsewhere); the
      // result then belongs to the chapter object that is current by then.
      const targets = () => {
        const current = this.chapters.find((c) => c.key === chapter.key && c.source === chapter.source);
        return current && current !== chapter ? [chapter, current] : [chapter];
      };
      try {
        const raw = await translateText(translator, chapter.source, chapter.lang, cancel);
        // A cancelled or ended session must not leave a half-trusted result behind.
        if (this.destroyed || cancel.cancelled) throw new JobCancelled();
        await storeTranslation(translator.id(), chapter.source, raw);
        const text = spokenDates(raw);
        if (this.destroyed) return false;
        const engine = this.deps.getEngine();
        const hash = engine ? await contentHash(this.fingerprint(engine), text) : '';
        const meta = engine ? await this.deps.cache.meta(hash) : undefined;
        for (const c of targets()) {
          c.text = text;
          c.translated = true;
          c.needsTranslation = false;
          c.estSec = estimateSeconds(text);
          c.hash = hash;
          c.cached = engine ? meta !== undefined : true;
          c.duration = meta?.duration ?? null;
        }
        return true;
      } finally {
        this.cancels.delete(cancel);
        for (const c of targets()) c.translating = false;
        this.translating.delete(jobKey);
        this.deps.onChange();
      }
    })();
    this.translating.set(jobKey, job);
    return job;
  }

  async refresh(): Promise<void> {
    if (this.destroyed) return;
    const current = this.chapters[this.currentIndex];
    await this.rebuild();
    if (this.destroyed) return;
    // Headings may have been added or removed above the listener's position.
    if (current) {
      const moved = this.chapters.findIndex((c) => c.key === current.key);
      if (moved >= 0 && moved !== this.currentIndex) {
        this.currentIndex = moved;
        this.deps.audioManager.setChapterIndex(moved);
      }
    }
    this.deps.onChange();
    if (this.started) this.recordAhead();
  }

  private onRecorderEvent(hash: string, event: 'started' | 'saved' | 'failed' | 'dropped', info?: { seconds?: number; marks?: SegmentMark[]; error?: Error }): void {
    const chapter = this.chapters.find((c) => c.hash === hash);
    if (!chapter) return;
    if (event === 'started') chapter.recording = true;
    if (event === 'saved') {
      chapter.recording = false;
      chapter.cached = true;
      chapter.duration = info?.seconds ?? chapter.duration;
      chapter.marks = info?.marks ?? chapter.marks;
    }
    if (event === 'failed' || event === 'dropped') chapter.recording = false;
    if (event === 'failed') this.aheadBroken = true;
    this.deps.onChange();
  }

  get title(): string {
    return this.source.title;
  }

  get notePath(): string | null {
    return this.source.notePath;
  }

  renamed(path: string, title: string): void {
    this.source.notePath = path;
    this.source.title = title;
  }

  isPlayable(i: number): boolean {
    const c = this.chapters[i];
    if (!c || c.empty || c.hidden) return false;
    // "Favorites only" is remembered across notes; a note without favorites plays as usual.
    return !this.favoritesOnly || c.pinned || !this.chapters.some((ch) => ch.pinned);
  }

  setFavoritesOnly(on: boolean): void {
    this.favoritesOnly = on;
    this.deps.onChange();
    if (this.started) this.recordAhead();
  }

  spokenText(): string {
    return this.chapters
      .filter((c) => !c.empty)
      .map((c) => c.text)
      .join('\n\n');
  }

  private provider(): ChapterProvider {
    // The player keeps this object for the whole session, so every member
    // reads the current chapter list rather than a copy.
    const count = () => this.chapters.length;
    return {
      get count() {
        return count();
      },
      isPlayable: (i) => this.isPlayable(i),
      open: (i) => this.open(i),
      onIndexChange: (i) => {
        this.currentIndex = i;
        this.deps.onChange();
        this.recordAhead();
      },
    };
  }

  private async open(i: number): Promise<ChapterSource> {
    const chapter = this.chapters[i];
    if (!chapter) throw new Error('This chapter no longer exists.');
    if (chapter.needsTranslation) {
      this.deps.audioManager.showStatus('Translating…');
      if (!(await this.prepare(chapter))) throw new JobCancelled();
    }
    const engine = this.deps.getEngine();
    if (!engine) return { kind: 'speech', text: chapter.text, hasTitle: chapter.hasTitle };

    const saved = await this.deps.cache.get(chapter.hash);
    // Stopped or skipped on while the lookup ran: no new recording for a chapter nobody listens to.
    if (this.destroyed || this.currentIndex !== i) throw new JobCancelled();
    if (saved) return { kind: 'audio', data: saved };
    chapter.cached = false;
    const recording = this.request(chapter, engine, 'now');
    // Pieces arrive while it plays: keep their boundaries so the note can follow along.
    chapter.marks = [];
    const marks = chapter.marks;
    const unsubscribe = recording.subscribe((_piece, seconds, segment) => {
      if (chapter.marks === marks) marks.push({ end: seconds, segment });
    });
    recording.done.then(unsubscribe, unsubscribe);
    return { kind: 'stream', recording, estSeconds: chapter.estSec };
  }

  private request(chapter: LocalChapter, engine: Engine, urgency: 'now' | 'soon' | 'ahead') {
    return this.deps.recorder.request(
      {
        hash: chapter.hash,
        label: `${this.source.title} / ${chapter.title}`,
        segments: this.segments(chapter),
        engine,
        owner: this,
      },
      urgency,
    );
  }

  /** False when no chapter may play (all hidden, or favorites only with none). */
  start(index?: number, time?: number): boolean {
    const startAt = index ?? this.chapters.findIndex((_, i) => this.isPlayable(i));
    if (startAt < 0) return false;
    this.started = true;
    this.currentIndex = startAt;
    this.deps.audioManager.startChapterPlayback(this.provider(), startAt, time);
    return true;
  }

  play(i: number): void {
    this.deps.audioManager.jumpToChapter(i);
  }

  private recordAheadMode(engine: Engine): Exclude<RecordAhead, 'auto'> {
    const mode = this.deps.getSettings().recordAhead;
    if (mode !== 'auto') return mode;
    // Free voices record the whole note; a billed voice or a billed translator
    // only the chapter that plays next, so nothing is paid for unheard.
    const translator = this.deps.getTranslation().translator;
    return engine.metered || (translator?.metered ?? false) ? 'next' : 'all';
  }

  /** The chapters worth recording now besides the one that plays, in listening order. */
  private wantedAhead(mode: ReturnType<LocalChapterSession['recordAheadMode']>): LocalChapter[] {
    const after = this.chapters.slice(this.currentIndex + 1).filter((c) => this.isPlayable(c.i));
    if (mode === 'all') return [...after, ...this.chapters.slice(0, this.currentIndex).filter((c) => this.isPlayable(c.i))];
    return mode === 'next' ? after.slice(0, 1) : [];
  }

  /** The listener skipped on: what the old place needed would be recorded, and maybe billed, for nobody. */
  private dropObsolete(): void {
    const engine = this.deps.getEngine();
    if (!engine || this.destroyed) return;
    const mode = this.recordAheadMode(engine);
    if (mode === 'all') return;
    const current = this.chapters[this.currentIndex];
    this.deps.recorder.dropObsolete(this, [...(current ? [current] : []), ...this.wantedAhead(mode)].map((c) => c.hash));
  }

  /** Record later chapters in the background so they start without a wait. */
  private recordAhead(): void {
    this.dropObsolete();
    if (this.aheadRunning) {
      // The chapter list changed under a running pass: go over it once more after.
      this.aheadAgain = true;
      return;
    }
    this.aheadRunning = true;
    this.recordAheadNow()
      .catch((e: unknown) => {
        // A failed translation stops the background work, like a failed recording.
        if (!(e instanceof JobCancelled)) {
          this.aheadBroken = true;
          if (this.deps.getSettings().showNotices) new Notice(e instanceof Error ? e.message : String(e), 10000);
        }
      })
      .finally(() => {
        this.aheadRunning = false;
        if (this.aheadAgain && !this.destroyed) {
          this.aheadAgain = false;
          this.recordAhead();
        }
      });
  }

  private async recordAheadNow(): Promise<void> {
    const engine = this.deps.getEngine();
    if (!engine || this.destroyed || this.aheadBroken) return;
    for (const chapter of this.wantedAhead(this.recordAheadMode(engine))) {
      // Hidden while an earlier one was being translated.
      if (!this.isPlayable(chapter.i)) continue;
      // Translations run one after another in the worker; wait for each so
      // the chapters are recorded in listening order.
      if (chapter.needsTranslation && !(await this.prepare(chapter))) return;
      // Skipped on while that ran: the next pass looks at what is needed now.
      if (this.destroyed || this.aheadBroken || this.aheadAgain) return;
      if (!chapter.cached && this.deps.recorder.stateOf(chapter.hash) === null) {
        this.request(chapter, engine, 'ahead');
      }
    }
  }

  /**
   * The finished audio of every playable chapter, in order, recording what is
   * missing first. For exporting the note. `onProgress` gets (done, total).
   */
  async recordAll(onProgress: (done: number, total: number) => void): Promise<ArrayBuffer[]> {
    const engine = this.deps.getEngine();
    if (!engine) throw new Error('The system voice makes no recordings, so there is nothing to export. Pick another voice first.');
    const wanted = this.chapters.filter((c) => this.isPlayable(c.i));
    const out: ArrayBuffer[] = [];
    onProgress(0, wanted.length);
    for (const chapter of wanted) {
      if (this.destroyed) throw new JobCancelled();
      if (chapter.needsTranslation && !(await this.prepare(chapter))) throw new JobCancelled();
      const saved = await this.deps.cache.get(chapter.hash);
      out.push(saved ?? (await this.request(chapter, engine, 'soon').done).audio);
      onProgress(out.length, wanted.length);
    }
    return out;
  }

  rerecord(i: number): void {
    const chapter = this.chapters[i];
    const engine = this.deps.getEngine();
    if (!chapter || chapter.empty || !engine || chapter.needsTranslation) return;
    if (this.deps.recorder.stateOf(chapter.hash) !== null) return;
    // The old recording stays until the new one is finished and takes its place.
    this.request(chapter, engine, 'soon').done.then(
      ({ saved }) => {
        if (!saved) new Notice(`The new recording of "${chapter.title}" could not be saved, so the old one stays. Is the disk full?`, 10000);
        else if (this.deps.getSettings().showNotices) new Notice(`Recorded again: ${chapter.title}`);
      },
      (e: unknown) => {
        if (!(e instanceof JobCancelled)) new Notice(e instanceof Error ? e.message : String(e), 10000);
      },
    );
  }

  private toggle(i: number, flag: 'pinned' | 'hidden'): void {
    const chapter = this.chapters[i];
    if (!chapter) return;
    chapter[flag] = !chapter[flag];
    if (this.source.notePath) {
      this.deps.saveFlags(this.source.notePath, chapter.key, { pinned: chapter.pinned, hidden: chapter.hidden });
    }
    this.deps.onChange();
  }

  togglePinned(i: number): void {
    this.toggle(i, 'pinned');
  }

  toggleHidden(i: number): void {
    this.toggle(i, 'hidden');
  }

  destroy(): void {
    this.destroyed = true;
    this.removeRecorderListener();
    this.deps.recorder.dropOwner(this);
    for (const cancel of this.cancels) {
      cancel.cancelled = true;
      cancel.onCancel?.();
    }
    this.cancels.clear();
  }
}
