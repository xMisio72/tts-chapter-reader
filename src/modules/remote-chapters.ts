import { Notice, requestUrl } from 'obsidian';
import type { AudioPlaybackManager } from './audio-playback';
import type { Chapter, ChapterSession } from './chapters';
import { withLeadingSilence } from './mp3-lead';
import type { PluginSettings } from './settings-data';
import { CHAPTER_LEAD_MS } from './text-segments';
import {
  noteParagraphs,
  spokenLayout,
  spotForWord,
  timeOfWord,
  wordAt,
  wordForSpot,
  type MarkedSpot,
  type ReadAlongData,
  type Spoken,
  type SpokenLayout,
} from './read-along';

/**
 * Chapters served by an external chapter server (personal option).
 *
 * The server (vault_api.py) derives the sections from the note's headings,
 * records each one and caches it under a content hash. Favorites and hidden
 * marks live in Knowledge Tracker's chapter store under the same title-derived
 * key, so this player and KT's Daily Priming player show the same marks. If KT
 * is unreachable the chapter list still works; the marks are just not saved.
 */

interface MetaSection {
  i: number; title: string; words: number; est_sec: number;
  cached: boolean; duration: number | null; german: boolean;
  sec_hash: string; empty?: boolean;
}

/** A chapter as the server cuts the note: its title and its note lines (0-based, inclusive). */
interface NoteSection {
  title: string;
  firstLine: number;
  lastLine: number;
}

/** The note as the editor shows it, cut into the server's chapters; paragraphs are filled in as they are needed. */
interface ParsedNote {
  markdown: string;
  /** "Skip stacked headings" when it was cut. */
  skip: boolean;
  lines: string[];
  sections: NoteSection[];
  paragraphs: Map<NoteSection, [number, number][]>;
}

interface RemoteChapter extends Chapter {
  secHash: string;
}

/** MUST stay in sync with chapterKey() in KT's DailyPrimingView.tsx. */
function deriveKeys(sections: MetaSection[]): string[] {
  const titleAt = (j: number) => (sections[j]?.title || `§${j}`).trim().toLowerCase();
  return sections.map((_, i) => {
    const title = titleAt(i);
    let n = 0;
    for (let j = 0; j < i; j++) if (titleAt(j) === title) n++;
    return n === 0 ? title : `${title}~${n}`;
  });
}

export class RemoteChapterSession implements ChapterSession {
  chapters: RemoteChapter[] = [];
  currentIndex = 0;
  showList = true;
  canFlag = true;
  canRecord = true;
  favoritesOnly = false;

  /** The chapter server translates on its own. */
  foreignLanguage(): string | null {
    return null;
  }

  foreignLanguages(): string[] {
    return [];
  }

  get title(): string {
    return this.vaultPath.split('/').pop()?.replace(/\.md$/i, '') ?? this.vaultPath;
  }

  get notePath(): string {
    return this.vaultPath;
  }

  setFavoritesOnly(on: boolean): void {
    this.favoritesOnly = on;
    this.onChange();
  }

  /** The server keeps the spoken text; only the chapter titles are known here. */
  spokenText(): string {
    return this.chapters.map((c) => c.title).join('\n\n');
  }

  /** The note paragraph being heard, once the chapter's spoken text has arrived and the note is open. */
  positionLines(i: number, time: number): [number, number] | null {
    return this.spot(i, this.speechTime(i, time))?.lines ?? null;
  }

  positionSentence(i: number, time: number): Spoken {
    return this.spot(i, this.speechTime(i, time))?.spoken ?? null;
  }

  private lastSpot: { i: number; word: number; note: object; spot: MarkedSpot | null } | null = null;

  /**
   * Called a few times a second (twice per tick): the note is parsed once per
   * edit and the spot worked out once per spoken word.
   */
  private spot(i: number, time: number): MarkedSpot | null {
    const c = this.chapters[i];
    const data = c ? this.readAlong.get(c.secHash) : undefined;
    const markdown = this.getMarkdown();
    if (!c || !data || markdown === null) return null;
    const note = this.parseNote(markdown);
    const section = this.sectionOf(note, i);
    if (!section) return null;
    const layout = this.layoutOf(c.secHash, data);
    const word = wordAt(data, layout, time, c.duration);
    if (word === null) return null;
    const last = this.lastSpot;
    if (last && last.i === i && last.word === word && last.note === note) return last.spot;
    const spot = spotForWord(layout, data.translated, word, note.lines, this.paragraphsOf(note, section));
    this.lastSpot = { i, word, note, spot };
    return spot;
  }

  private paragraphsOf(note: ParsedNote, section: NoteSection): [number, number][] {
    let paragraphs = note.paragraphs.get(section);
    if (!paragraphs) {
      paragraphs = noteParagraphs(note.lines, section.firstLine, section.lastLine);
      note.paragraphs.set(section, paragraphs);
    }
    return paragraphs;
  }

  /** True when the server found German in a chapter (it translates those, the plugin's own path may not). */
  hasGerman = false;

  /**
   * The server chapter that holds note line `line` of `markdown` (the note as
   * the editor shows it), and with column `ch` the time where the sentence
   * there starts, once the chapter is recorded.
   */
  async locate(line: number, markdown = '', ch?: number): Promise<{ index: number; time: number } | null> {
    const note = this.parseNote(markdown);
    // The cursor's chapter, or the next one when the cursor is on a line no chapter reads.
    let at = note.sections.findIndex((k) => line <= k.lastLine && line >= k.firstLine);
    if (at < 0) at = note.sections.findIndex((k) => k.firstLine > line);
    if (at < 0) return null;
    const section = note.sections[at];
    // Same split, same order; the title check catches a note saved differently from the editor.
    const index = this.chapters[at]?.title === section.title ? at : this.chapters.findIndex((c) => c.title === section.title);
    if (index < 0) return null;
    const c = this.chapters[index];
    // Only a recorded chapter has a translation and timings; asking for the text of
    // another would start a second translation next to the recording's own.
    if (ch === undefined || !c.cached) return { index, time: 0 };
    const data = await this.loadReadAlong(index);
    if (!data) return { index, time: 0 };
    const layout = this.layoutOf(c.secHash, data);
    const word = wordForSpot(layout, data.translated, note.lines, this.paragraphsOf(note, section), line, ch);
    const time = word === null ? null : timeOfWord(data, layout, word, c.duration);
    return { index, time: time === null ? 0 : Math.max(0, time - 0.05 + this.leadOf(index)) };
  }

  /**
   * Silence the plugin put in front of chapter i's recording ("Pause at the
   * start of each chapter"; the server's recordings do not carry it): known
   * once the chapter was opened, the setting's length until then.
   */
  private leads = new Map<number, number>();

  private leadOf(i: number): number {
    return this.leads.get(i) ?? (this.getSettings().pauseAtChapterStart ? CHAPTER_LEAD_MS / 1000 : 0);
  }

  /** Playback time to the time in the server's recording, which the word timings count from. */
  private speechTime(i: number, time: number): number {
    return Math.max(0, time - this.leadOf(i));
  }

  private noteCache: ParsedNote | null = null;

  /**
   * The note's lines and its chapters as the server cuts them. Mirrors
   * _strip_frontmatter() + _split_tts_sections() in vault_api.py: a chapter per
   * H1-H3 heading outside code fences, text before the first heading is
   * "Intro" (dropped when empty). A heading without body text is spoken at the
   * start of the next chapter (since 2026-12-11), so that chapter's lines start
   * at it; with "Skip stacked headings" a heading followed directly by a
   * smaller one is left out. A heading with nothing after it is dropped.
   */
  private parseNote(markdown: string): ParsedNote {
    const skip = this.getSettings().skipStackedHeadings === true;
    if (this.noteCache?.markdown === markdown && this.noteCache.skip === skip) return this.noteCache;
    const lines = markdown.split('\n').map((l) => l.replace(/\r$/, ''));
    let from = 0;
    if (lines[0] === '---') {
      const end = lines.indexOf('---', 1);
      if (end > 0 && end < lines.length - 1) from = end + 1;
    }
    const kept: NoteSection[] = [];
    let title = 'Intro';
    let level = 0;
    let firstLine = from;
    let hasBody = false;
    let isHeading = false;
    let inFence = false;
    // First line of the headings without text that the next chapter speaks first.
    let carriedFrom: number | null = null;
    const flush = (lastLine: number, nextLevel = 0) => {
      if (hasBody) {
        kept.push({ title, firstLine: carriedFrom ?? firstLine, lastLine });
        carriedFrom = null;
      } else if (isHeading && title && nextLevel > 0 && !(skip && nextLevel > level)) {
        carriedFrom ??= firstLine;
      }
    };
    for (let i = from; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) {
        inFence = !inFence;
        hasBody = true;
        continue;
      }
      const m = inFence ? null : /^(#{1,3})\s+(.+)$/.exec(l);
      if (m) {
        flush(i - 1, m[1].length);
        title = m[2].replace(/[*_`[\]]/g, '').trim();
        level = m[1].length;
        firstLine = i;
        hasBody = false;
        isHeading = true;
      } else if (l.trim()) {
        hasBody = true;
      }
    }
    flush(lines.length - 1);
    this.noteCache = { markdown, skip, lines, sections: kept, paragraphs: new Map() };
    return this.noteCache;
  }

  /** The note's section for chapter `i`: same position, or the same title when the two differ. */
  private sectionOf(note: { sections: NoteSection[] }, i: number): NoteSection | null {
    const title = this.chapters[i]?.title;
    if (note.sections[i]?.title === title) return note.sections[i];
    return note.sections.find((s) => s.title === title) ?? null;
  }

  // ---------------------------------------------------------------- read-along data

  /** Spoken text (and word timings once aligned) per chapter recording. */
  private readAlong = new Map<string, ReadAlongData>();
  private readAlongLoads = new Map<string, Promise<ReadAlongData | null>>();
  /** Raised by a re-record, so a fetch that was already running does not put the old text back. */
  private readAlongGen = 0;
  private layouts = new Map<string, { text: string; layout: SpokenLayout }>();

  private layoutOf(key: string, data: ReadAlongData): SpokenLayout {
    const have = this.layouts.get(key);
    if (have && have.text === data.text) return have.layout;
    const layout = spokenLayout(data.text);
    this.layouts.set(key, { text: data.text, layout });
    return layout;
  }

  /** Fetch chapter `i`'s spoken text and timings once per recording. Call it only for a recorded chapter. */
  private loadReadAlong(i: number): Promise<ReadAlongData | null> {
    const c = this.chapters[i];
    if (!c || c.empty) return Promise.resolve(null);
    const have = this.readAlong.get(c.secHash);
    if (have) return Promise.resolve(have);
    let load = this.readAlongLoads.get(c.secHash);
    if (!load) {
      load = this.fetchReadAlong(i, c.secHash, c.title);
      this.readAlongLoads.set(c.secHash, load);
    }
    return load;
  }

  private async fetchReadAlong(i: number, key: string, title: string): Promise<ReadAlongData | null> {
    const gen = this.readAlongGen;
    try {
      const res = await requestUrl({ url: `${this.api}/priming-audio-text?${this.query}&section=${i}`, method: 'GET' });
      const body = res.json as { text?: unknown; translated?: unknown; title?: unknown };
      // The note changed on disk and section i is another chapter now: no read-along rather than a wrong one.
      if (typeof body?.text !== 'string' || body.title !== title) throw new Error('chapter moved');
      const data: ReadAlongData = { text: body.text, translated: body.translated === true, words: null };
      if (gen !== this.readAlongGen || this.cancelled) return null;
      this.readAlong.set(key, data);
      // One look right away (a recorded chapter usually has its timings); keep asking in the background if not.
      if (!(await this.fetchTimings(i, data))) this.pollTimings(i, data, 1);
      return data;
    } catch {
      this.readAlongLoads.delete(key);
      return null;
    }
  }

  /** True when the timings are settled (there, or failed for good). */
  private async fetchTimings(i: number, data: ReadAlongData): Promise<boolean> {
    try {
      const res = await requestUrl({
        url: `${this.api}/priming-audio-timings?${this.query}&section=${i}`,
        method: 'GET',
        throw: false,
      });
      // A server without timings: estimate from the duration, and stop asking.
      if (res.status === 404) return true;
      if (res.status < 200 || res.status >= 300) return false;
      const body = res.json as { status?: unknown; words?: unknown };
      if (body?.status === 'ready' && Array.isArray(body.words)) {
        const words = body.words as unknown[];
        if (!words.every((w) => typeof (w as { s?: unknown })?.s === 'number')) return true;
        data.words = words as { s: number; e: number }[];
        this.lastSpot = null;
        return true;
      }
      return body?.status === 'failed';
    } catch {
      return false;
    }
  }

  /** The server aligns a fresh recording in the background: ask every few seconds for about two minutes, estimating meanwhile. */
  private pollTimings(i: number, data: ReadAlongData, attempt: number): void {
    if (this.cancelled || attempt > 30) return;
    window.setTimeout(() => {
      if (this.cancelled) return;
      void this.fetchTimings(i, data).then((done) => {
        if (!done) this.pollTimings(i, data, attempt + 1);
      });
    }, 4000);
  }

  private cancelled = false;
  private ktWarned = false;
  private audioCache = new Map<string, ArrayBuffer>();

  constructor(
    private getSettings: () => PluginSettings,
    private vaultPath: string,
    private audioManager: AudioPlaybackManager,
    private onChange: () => void,
    /** The note as the editor shows it, or null when it is not open in the active editor. */
    private getMarkdown: () => string | null = () => null,
  ) {}

  /** The note and its cut: "Skip stacked headings" changes which headings the server speaks. */
  private get query(): string {
    return `path=${encodeURIComponent(this.vaultPath)}${this.getSettings().skipStackedHeadings ? '&skip_stacked=1' : ''}`;
  }

  private get api(): string {
    return this.getSettings().externalChapters.vaultApiUrl.replace(/\/+$/, '');
  }

  private get kt(): string {
    return this.getSettings().externalChapters.ktApiUrl.replace(/\/+$/, '');
  }

  private async fetchMeta(): Promise<MetaSection[]> {
    const meta = await requestUrl({
      url: `${this.api}/priming-audio-meta?${this.query}`,
      method: 'GET',
    });
    return (meta.json as { sections?: MetaSection[] })?.sections || [];
  }

  /** Fetch sections + shared pin/hide flags. Returns false when the note has
   *  no readable sections (caller falls back to the plugin's own chapters). */
  async load(): Promise<boolean> {
    const sections = await this.fetchMeta();
    if (sections.length === 0 || sections.every((s) => s.empty)) return false;
    this.hasGerman = sections.some((s) => s.german && !s.empty);

    let flags: Record<string, { pinned: boolean; hidden: boolean }> = {};
    if (this.kt) {
      try {
        const kt = await requestUrl({
          url: `${this.kt}/api/vault/priming/chapters?vault_path=${encodeURIComponent(this.vaultPath)}`,
          method: 'GET',
        });
        flags = (kt.json as { chapters?: typeof flags })?.chapters || {};
      } catch {
        /* KT unreachable: chapters still work, flags are inert */
      }
    }

    const keys = deriveKeys(sections);
    this.chapters = sections.map((s, i) => ({
      i: s.i,
      title: s.title,
      level: 1,
      key: keys[i],
      estSec: s.est_sec,
      cached: s.cached,
      duration: s.duration,
      lang: null,
      translated: false,
      translating: false,
      empty: !!s.empty,
      secHash: s.sec_hash,
      pinned: flags[keys[i]]?.pinned ?? false,
      hidden: flags[keys[i]]?.hidden ?? false,
      recording: false,
    }));
    return true;
  }

  /** Re-fetch section meta only (durations/cached state after generation, a
   *  chapter's recording after a setting change); keeps pin/hide/recording state. */
  async refresh(): Promise<void> {
    try {
      let changed = false;
      for (const s of await this.fetchMeta()) {
        const c = this.chapters[s.i];
        if (!c || c.title !== s.title) continue;
        // Another text for the same chapter ("Skip stacked headings" switched): another recording.
        if (c.secHash !== s.sec_hash) {
          this.readAlong.delete(c.secHash);
          this.readAlongLoads.delete(c.secHash);
          c.secHash = s.sec_hash;
          changed = true;
        }
        c.cached = s.cached;
        c.duration = s.duration;
      }
      this.onChange();
      // Record the changed chapters in the background, as at the start.
      if (changed) void this.recordStale();
    } catch { /* next full load picks it up */ }
  }

  isPlayable(i: number): boolean {
    const c = this.chapters[i];
    if (!c || c.empty || c.hidden) return false;
    return !this.favoritesOnly || c.pinned || !this.chapters.some((ch) => ch.pinned);
  }

  private async fetchAudio(i: number, force = false): Promise<ArrayBuffer> {
    const c = this.chapters[i];
    if (!force) {
      const hit = this.audioCache.get(c.secHash);
      if (hit) return hit;
    }
    const key = c.secHash;
    const res = await requestUrl({
      url: `${this.api}/priming-audio?${this.query}&section=${i}${force ? '&force=1' : ''}`,
      method: 'GET',
    });
    // The chapter's text changed meanwhile (setting switched): do not file this audio under the new version.
    if (c.secHash === key) this.audioCache.set(key, res.arrayBuffer);
    if (!c.cached || force) void this.refresh();
    return res.arrayBuffer;
  }

  start(index?: number, time?: number): boolean {
    const startAt = index ?? this.chapters.findIndex((_, i) => this.isPlayable(i));
    if (startAt < 0) return false;
    const count = () => this.chapters.length;
    this.audioManager.startChapterPlayback(
      {
        get count() {
          return count();
        },
        isPlayable: (i) => this.isPlayable(i),
        open: async (i) => {
          const recording = await this.fetchAudio(i);
          // The server's recordings start almost right away: the chapter-start pause is put in front here.
          const lead = this.getSettings().pauseAtChapterStart ? withLeadingSilence(recording, CHAPTER_LEAD_MS) : { data: recording, seconds: 0 };
          this.leads.set(i, lead.seconds);
          // After the audio, so the text comes from the translation the recording already made.
          void this.loadReadAlong(i);
          return { kind: 'audio', data: lead.data };
        },
        onIndexChange: (i) => { this.currentIndex = i; this.onChange(); },
      },
      startAt,
      time,
    );
    void this.recordStale();
    return true;
  }

  play(i: number): void {
    this.audioManager.jumpToChapter(i);
  }

  /** Background pass: pre-record every stale/unrecorded chapter, one at a
   *  time (the server locks per section anyway). */
  private staleRunning = false;

  private async recordStale(): Promise<void> {
    if (this.getSettings().recordAhead === 'off' || this.staleRunning) return;
    this.staleRunning = true;
    try {
      for (const c of this.chapters) {
        if (this.cancelled) return;
        if (c.empty || c.cached || c.recording) continue;
        c.recording = true;
        this.onChange();
        try {
          await this.fetchAudio(c.i);
        } catch { /* generation failure is visible as still-unrecorded */ }
        c.recording = false;
        this.onChange();
      }
    } finally {
      this.staleRunning = false;
    }
  }

  async rerecord(i: number): Promise<void> {
    const c = this.chapters[i];
    if (!c || c.empty || c.recording) return;
    c.recording = true;
    this.onChange();
    try {
      this.audioCache.delete(c.secHash);
      this.readAlong.delete(c.secHash);
      this.readAlongLoads.delete(c.secHash);
      this.readAlongGen++;
      this.lastSpot = null;
      await this.fetchAudio(i, true);
      if (this.getSettings().showNotices) new Notice(`Recorded again: ${c.title}`);
    } catch (e) {
      if (this.getSettings().showNotices) new Notice(`Recording failed: ${(e as Error).message}`);
    }
    c.recording = false;
    this.onChange();
  }

  togglePinned(i: number): void {
    const c = this.chapters[i];
    if (!c) return;
    c.pinned = !c.pinned;
    this.onChange();
    this.postFlag(c, { pinned: c.pinned });
  }

  toggleHidden(i: number): void {
    const c = this.chapters[i];
    if (!c) return;
    c.hidden = !c.hidden;
    this.onChange();
    this.postFlag(c, { hidden: c.hidden });
  }

  private postFlag(c: RemoteChapter, patch: { pinned?: boolean; hidden?: boolean }): void {
    if (!this.kt) return;
    requestUrl({
      url: `${this.kt}/api/vault/priming/chapters`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vault_path: this.vaultPath, chapter_key: c.key, ...patch }),
    }).catch(() => {
      if (!this.ktWarned) {
        this.ktWarned = true;
        if (this.getSettings().showNotices) {
          new Notice('Knowledge Tracker is unreachable: favorite/hide not saved (works again when it is up).');
        }
      }
    });
  }

  destroy(): void {
    this.cancelled = true;
  }
}
