import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView } from '@codemirror/view';
import type { Editor } from 'obsidian';
import { findSpoken, noteWordRanges, type Spoken } from './read-along';

/**
 * Marks the paragraph being read aloud in the editor, the words being spoken
 * inside it, and keeps them in view.
 *
 * One CodeMirror extension (registered once by the plugin) holds the marked
 * range; the plugin sets or clears it as playback moves.
 */

interface Marked {
  /** Note lines, 0-based, inclusive. */
  from: number;
  to: number;
  /** Document offsets of the words being spoken, when they were found. */
  words: { from: number; to: number } | null;
}

const setMarked = StateEffect.define<Marked | null>();

const readingLine = Decoration.line({ class: 'tcr-reading-line' });
const readingWords = Decoration.mark({ class: 'tcr-reading-words' });

export const readingMarkerExtension = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setMarked)) continue;
      if (!effect.value) {
        next = Decoration.none;
        continue;
      }
      const { doc } = tr.state;
      const from = Math.max(0, Math.min(effect.value.from, doc.lines - 1));
      const to = Math.max(from, Math.min(effect.value.to, doc.lines - 1));
      const ranges = [];
      for (let line = from; line <= to; line++) ranges.push(readingLine.range(doc.line(line + 1).from));
      const words = effect.value.words;
      if (words && words.from < words.to && words.to <= doc.length) ranges.push(readingWords.range(words.from, words.to));
      next = Decoration.set(ranges, true);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** The CodeMirror view behind an Obsidian editor (live preview and source mode). */
export function editorView(editor: Editor): EditorView | null {
  return (editor as unknown as { cm?: EditorView }).cm ?? null;
}

/** After the listener scrolls the note, the marker stops pulling it back for this long. */
const HANDS_OFF_MS = 4000;

export class ReadingMarker {
  private current: { view: EditorView; from: number; to: number; key: string } | null = null;
  private scrolledAt = 0;

  /** The listener scrolled or moved through the note themselves. */
  userScrolled(): void {
    this.scrolledAt = Date.now();
  }

  /**
   * Mark note lines [from, to] (0-based) and the words being spoken inside them:
   * the spoken sentence when it can be found, or its share of the lines' words
   * (a translation). Scrolls them into view when they are off screen, unless
   * the listener scrolled in the last few seconds.
   */
  show(view: EditorView, from: number, to: number, spoken: Spoken = null): void {
    const c = this.current;
    const key =
      spoken === null ? '' : typeof spoken === 'string' ? spoken : 'share' in spoken ? spoken.share.join(':') : `${spoken.after.length}:${spoken.sentence}`;
    if (c && c.view === view && c.from === from && c.to === to && c.key === key) return;
    if (c && c.view !== view) this.clear();
    this.current = { view, from, to, key };
    const { doc } = view.state;
    const first = doc.line(Math.min(from, doc.lines - 1) + 1);
    const last = doc.line(Math.min(Math.max(to, from), doc.lines - 1) + 1);
    const text = doc.sliceString(first.from, last.to);
    let words: Marked['words'] = null;
    if (typeof spoken === 'string' || (spoken && 'sentence' in spoken)) {
      const found = findSpoken(text, spoken);
      if (found) words = { from: first.from + found[0], to: first.from + found[1] };
    } else if (spoken) {
      const ranges = noteWordRanges(text);
      if (ranges.length > 0) {
        const a = Math.min(ranges.length - 1, Math.floor(spoken.share[0] * ranges.length));
        const b = Math.max(a + 1, Math.min(ranges.length, Math.round(spoken.share[1] * ranges.length)));
        words = { from: first.from + ranges[a][0], to: first.from + ranges[b - 1][1] };
      }
    }
    const follow = Date.now() - this.scrolledAt > HANDS_OFF_MS;
    view.dispatch({
      effects: follow
        ? [setMarked.of({ from, to, words }), EditorView.scrollIntoView(words?.from ?? first.from, { y: 'nearest', yMargin: 80 })]
        : [setMarked.of({ from, to, words })],
    });
  }

  clear(): void {
    if (!this.current) return;
    const { view } = this.current;
    this.current = null;
    try {
      view.dispatch({ effects: setMarked.of(null) });
    } catch {
      /* the editor is gone */
    }
  }
}
