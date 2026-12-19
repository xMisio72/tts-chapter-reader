/** Everything the plugin saves in data.json, and its defaults. */

/** `openai` is the user's own server with an OpenAI-compatible API (it once covered OpenAI too); `openaiRealtime` is OpenAI itself. */
export type EngineId = 'builtin' | 'system' | 'openai' | 'openaiRealtime' | 'gemini' | 'kokoroServer';

/** How far ahead of the listener chapters are recorded. */
export type RecordAhead = 'auto' | 'all' | 'next' | 'off';

export interface ChapterFlags {
  pinned?: boolean;
  hidden?: boolean;
}

export interface TextFilterSettings {
  filterFrontmatter: boolean;
  filterMarkdownLinks: boolean;
  filterCodeBlocks: boolean;
  filterInlineCode: boolean;
  filterHtmlTags: boolean;
  filterTables: boolean;
  filterImages: boolean;
  filterFootnotes: boolean;
  filterComments: boolean;
  filterMathExpressions: boolean;
  filterHighlights: boolean;
  filterCallouts: boolean;
  replaceComparisonSymbols: boolean;
}

export interface SymbolReplacementSettings {
  enableCustomReplacements: boolean;
  language: string;
  customReplacements: {
    greaterThan: string;
    lessThan: string;
    greaterThanOrEqual: string;
    lessThanOrEqual: string;
  };
}

export interface ReadingPosition {
  /** Chapter key (see chapter-split) and seconds into it. */
  key: string;
  time: number;
  /** When it was saved (ms since epoch), to drop the oldest. */
  when: number;
}

/** How notes in other languages are turned into English before reading. */
export type TranslationMode = 'off' | 'local' | 'gemini' | 'openai';

export interface TranslationSettings {
  mode: TranslationMode;
  /** Which voices get translated text. The natural voice only speaks English. */
  voices: Record<EngineId, boolean>;
  /** Languages the user chose to hear as they are; the plugin stops asking about them. */
  readAsIs: string[];
  /** Text model for the Gemini option (the voice's key is reused). */
  geminiModel: string;
  /** Chat model and server for the OpenAI-compatible option. */
  openai: {
    baseUrl: string;
    model: string;
    /** Empty: reuse the key of the OpenAI voice (or of the own server, for any other address). */
    keyName: string;
  };
}

export interface PluginSettings {
  // --- Voice
  engine: EngineId;
  /** The first-run question (natural voice or system voice) was answered. */
  voiceChosen: boolean;

  builtinVoice: string;
  /** Where the built-in voice runs. */
  builtinDevice: 'auto' | 'gpu' | 'cpu';

  systemVoice: string;
  /** Starred speakers per voice, shown first wherever a speaker is picked. */
  favoriteVoices: Record<EngineId, string[]>;

  openai: {
    baseUrl: string;
    model: string;
    voice: string;
    /** Name of the secret in Obsidian's keychain; the key itself is never in data.json. */
    keyName: string;
  };

  openaiRealtime: {
    /** OpenAI's usual address or a regional one (data residency). */
    baseUrl: string;
    model: string;
    voice: string;
    keyName: string;
  };

  gemini: {
    model: string;
    voice: string;
    keyName: string;
  };

  // --- Other languages
  translation: TranslationSettings;

  // --- Chapters
  readHeadings: boolean;
  /** A heading with no text, followed directly by a smaller one, is not said with the next chapter. */
  skipStackedHeadings: boolean;
  recordAhead: RecordAhead;
  /** Upper limit for saved recordings, in megabytes. */
  cacheLimitMb: number;
  /** Favorite/hidden marks: note path → chapter key → flags. */
  chapterFlags: Record<string, Record<string, ChapterFlags>>;

  // --- Player
  playbackSpeed: number;
  /** 0 to 1; the plugin's own volume on top of the system volume. */
  volume: number;
  /** The last volume above zero, so unmuting goes back to it instead of to full. */
  lastVolume: number;
  /** A short silence before a chapter's first words, so the start is easier to catch at speed. */
  pauseAtChapterStart: boolean;
  /** The player folded to one row. */
  playerMini: boolean;
  /** Play only favorite chapters. */
  favoritesOnly: boolean;
  /** Mark the paragraph being read in the note and keep it in view. */
  followReading: boolean;
  /** Free voices record one sentence at a time, so the marked sentence is exact (else estimated). */
  exactSentences: boolean;
  /** Where listening stopped, per note path, so it can go on from there. */
  positions: Record<string, ReadingPosition>;
  /** Notes (vault paths) to read one after another when the current one ends. */
  queue: string[];
  showNotices: boolean;
  showStatusBarButton: boolean;
  showMenuItems: boolean;
  disablePlaybackControlPopover: boolean;
  enableReplayOption: boolean;
  floatingPlayerPosition: { x: number; y: number } | null;

  // --- What gets read
  textFiltering: TextFilterSettings;
  symbolReplacement: SymbolReplacementSettings;

  // --- Own-infrastructure options. Hidden unless `personalOptions` is set to
  // true in data.json by hand; they talk to servers a normal install lacks.
  personalOptions: boolean;
  kokoroServerUrl: string;
  kokoroServerVoice: string;
  externalChapters: {
    enabled: boolean;
    vaultApiUrl: string;
    ktApiUrl: string;
  };
}

export const OPENAI_API = 'https://api.openai.com/v1';

/** The speakers of OpenAI's realtime voice; OpenAI recommends the first two. */
export const OPENAI_VOICES = ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'];

export const DEFAULT_SETTINGS: PluginSettings = {
  engine: 'builtin',
  voiceChosen: false,

  builtinVoice: 'af_heart',
  builtinDevice: 'auto',

  systemVoice: '',
  favoriteVoices: { builtin: [], system: [], openai: [], openaiRealtime: [], gemini: [], kokoroServer: [] },

  // Kokoro-FastAPI on this computer, the usual own server.
  openai: {
    baseUrl: 'http://localhost:8880/v1',
    model: 'kokoro',
    voice: 'af_heart',
    keyName: '',
  },

  openaiRealtime: {
    baseUrl: OPENAI_API,
    model: 'gpt-realtime-2.1-mini',
    voice: 'marin',
    keyName: '',
  },

  gemini: {
    model: 'gemini-3.8-flash-tts',
    voice: 'Kore',
    keyName: '',
  },

  translation: {
    mode: 'off',
    voices: { builtin: true, system: false, openai: false, openaiRealtime: false, gemini: false, kokoroServer: false },
    readAsIs: [],
    geminiModel: 'gemini-3.8-flash',
    openai: { baseUrl: OPENAI_API, model: 'gpt-5.4-mini', keyName: '' },
  },

  readHeadings: true,
  skipStackedHeadings: false,
  recordAhead: 'auto',
  cacheLimitMb: 1000,
  chapterFlags: {},

  playbackSpeed: 1.0,
  volume: 1,
  lastVolume: 1,
  pauseAtChapterStart: true,
  playerMini: false,
  favoritesOnly: false,
  followReading: true,
  exactSentences: true,
  positions: {},
  queue: [],
  showNotices: true,
  showStatusBarButton: true,
  showMenuItems: true,
  disablePlaybackControlPopover: false,
  enableReplayOption: true,
  floatingPlayerPosition: null,

  textFiltering: {
    filterFrontmatter: true,
    filterMarkdownLinks: false,
    filterCodeBlocks: true,
    filterInlineCode: true,
    filterHtmlTags: true,
    filterTables: true,
    filterImages: true,
    filterFootnotes: true,
    filterComments: true,
    filterMathExpressions: false,
    filterHighlights: true,
    filterCallouts: false,
    replaceComparisonSymbols: true,
  },

  symbolReplacement: {
    enableCustomReplacements: false,
    language: 'auto',
    customReplacements: {
      greaterThan: ' greater than ',
      lessThan: ' less than ',
      greaterThanOrEqual: ' greater than or equal to ',
      lessThanOrEqual: ' less than or equal to ',
    },
  },

  personalOptions: false,
  kokoroServerUrl: 'http://localhost:8765',
  kokoroServerVoice: 'af_heart',
  externalChapters: {
    enabled: false,
    vaultApiUrl: 'http://localhost:5124',
    ktApiUrl: '',
  },
};

/**
 * An address of OpenAI itself (its regional ones included) in its clean form,
 * always encrypted; null for a server that only speaks the same API. An OpenAI
 * key only goes to addresses from here. Read by the URL parser, not by eye:
 * "https://api.openai.com@example.org" leads to example.org.
 */
export function openAiAddress(url: string): string | null {
  try {
    const host = new URL(url.trim()).hostname;
    return host === 'api.openai.com' || host.endsWith('.api.openai.com') ? `https://${host}/v1` : null;
  } catch {
    return null;
  }
}

/** Gemini speech models that Google switches off, and what takes their place. */
const RETIRED_GEMINI_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview'];

/** OpenAI's speakers that its new voice model does not have, and the closest one it does. */
const RETIRED_OPENAI_VOICES: Record<string, string> = { fable: 'ballad', nova: 'marin', onyx: 'cedar' };

/** The saved server address. Before 1.4.0 (no `openaiRealtime` yet) a missing one stood for OpenAI. */
function savedServer(s: Partial<PluginSettings>): string {
  return s.openai?.baseUrl ?? (s.openaiRealtime ? DEFAULT_SETTINGS.openai.baseUrl : OPENAI_API);
}

/** True when these settings read with the OpenAI speech models that were switched off in January 2027. */
export function usesRetiredOpenAiVoice(saved: Partial<PluginSettings> | null | undefined): boolean {
  return saved?.engine === 'openai' && openAiAddress(savedServer(saved)) !== null;
}

/**
 * Settings saved by version 1.3.1 and older had OpenAI and own servers in one
 * place. Whatever pointed at OpenAI moves to the OpenAI voice, key included;
 * an own server stays exactly as it is, whatever its model is called.
 */
function migrate(s: Partial<PluginSettings>): Partial<PluginSettings> {
  const out = { ...s };
  if (s.gemini && RETIRED_GEMINI_MODELS.includes(s.gemini.model)) {
    out.gemini = { ...s.gemini, model: DEFAULT_SETTINGS.gemini.model };
  }
  const address = openAiAddress(savedServer(s));
  if (!address) {
    // Translating with OpenAI used the key of this place, whatever server it belonged to.
    const t = s.translation;
    if (!s.openaiRealtime && s.openai?.keyName && t?.mode === 'openai' && !t.openai?.keyName && openAiAddress(t.openai?.baseUrl ?? OPENAI_API)) {
      out.translation = { ...t, openai: { ...DEFAULT_SETTINGS.translation.openai, ...t.openai, keyName: s.openai.keyName } };
    }
    return out;
  }

  const old = { voice: '', keyName: '', ...s.openai };
  const used = s.engine === 'openai' || !!old.keyName;
  const speaker = RETIRED_OPENAI_VOICES[old.voice] ?? old.voice;
  const moved = {
    ...DEFAULT_SETTINGS.openaiRealtime,
    // A regional address was chosen for where the notes are processed: keep it.
    baseUrl: address,
    // Every install carried these fields; only a speaker somebody really used is worth keeping.
    ...(used && OPENAI_VOICES.includes(speaker) ? { voice: speaker } : {}),
    ...(s.openaiRealtime ?? {}),
  };
  out.openaiRealtime = { ...moved, keyName: moved.keyName || old.keyName };
  out.openai = { ...DEFAULT_SETTINGS.openai };
  if (s.engine === 'openai') out.engine = 'openaiRealtime';
  if (s.translation?.voices) {
    const voices = s.translation.voices;
    out.translation = { ...s.translation, voices: { ...voices, openaiRealtime: voices.openaiRealtime ?? voices.openai, openai: false } };
  }
  return out;
}

/** Merge saved data over the defaults, one level deep for the nested groups. */
export function mergeSettings(saved: Partial<PluginSettings> | null | undefined): PluginSettings {
  const s = migrate(saved ?? {});
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    openai: { ...DEFAULT_SETTINGS.openai, ...(s.openai ?? {}) },
    openaiRealtime: { ...DEFAULT_SETTINGS.openaiRealtime, ...(s.openaiRealtime ?? {}) },
    gemini: { ...DEFAULT_SETTINGS.gemini, ...(s.gemini ?? {}) },
    favoriteVoices: Object.fromEntries(
      (Object.keys(DEFAULT_SETTINGS.favoriteVoices) as EngineId[]).map((id) => [id, [...(s.favoriteVoices?.[id] ?? [])]]),
    ) as Record<EngineId, string[]>,
    translation: {
      ...DEFAULT_SETTINGS.translation,
      ...(s.translation ?? {}),
      voices: { ...DEFAULT_SETTINGS.translation.voices, ...(s.translation?.voices ?? {}) },
      readAsIs: [...(s.translation?.readAsIs ?? [])],
      openai: { ...DEFAULT_SETTINGS.translation.openai, ...(s.translation?.openai ?? {}) },
    },
    textFiltering: { ...DEFAULT_SETTINGS.textFiltering, ...(s.textFiltering ?? {}) },
    symbolReplacement: {
      ...DEFAULT_SETTINGS.symbolReplacement,
      ...(s.symbolReplacement ?? {}),
      customReplacements: {
        ...DEFAULT_SETTINGS.symbolReplacement.customReplacements,
        ...(s.symbolReplacement?.customReplacements ?? {}),
      },
    },
    externalChapters: { ...DEFAULT_SETTINGS.externalChapters, ...(s.externalChapters ?? {}) },
    chapterFlags: { ...(s.chapterFlags ?? {}) },
    positions: { ...(s.positions ?? {}) },
    queue: [...(s.queue ?? [])],
  };
}
