/**
 * Silence in front of an MP3 without decoding it. A Layer III frame whose side
 * information is all zeros carries no audio data and decodes to silence, so
 * frames of the file's own format (same version, sample rate, bitrate, mode)
 * can be put between its ID3 tag and its first frame.
 *
 * Used for the chapter server's recordings, so "Pause at the start of each
 * chapter" works there too; the plugin's own recordings encode that pause
 * themselves (withChapterLead).
 */

const BITRATES_MPEG1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_MPEG2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
/** By version bits: 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5. */
const SAMPLE_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export interface LeadResult {
  data: ArrayBuffer;
  /** Length of the silence put in front, in seconds (0 when the file was left as it was). */
  seconds: number;
}

export function withLeadingSilence(mp3: ArrayBuffer, ms: number): LeadResult {
  const unchanged = { data: mp3, seconds: 0 };
  const bytes = new Uint8Array(mp3);
  let at = 0;
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    // ID3v2: 10-byte header, a syncsafe size, and a 10-byte footer when flagged.
    at = 10 + (((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f));
    if (bytes[5] & 0x10) at += 10;
  }
  if (ms <= 0 || at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return unchanged;

  const header = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  const version = (header >>> 19) & 3;
  const layer = (header >>> 17) & 3;
  const bitrateIndex = (header >>> 12) & 15;
  const rateIndex = (header >>> 10) & 3;
  // Layer III only, no free-format or invalid values.
  if (layer !== 1 || version === 1 || rateIndex === 3 || bitrateIndex === 0 || bitrateIndex === 15) return unchanged;

  const mpeg1 = version === 3;
  const bitrate = (mpeg1 ? BITRATES_MPEG1 : BITRATES_MPEG2)[bitrateIndex] * 1000;
  const sampleRate = SAMPLE_RATES[version][rateIndex];
  const samplesPerFrame = mpeg1 ? 1152 : 576;
  const frameBytes = Math.floor(((mpeg1 ? 144 : 72) * bitrate) / sampleRate);
  const count = Math.round(((ms / 1000) * sampleRate) / samplesPerFrame);
  if (count <= 0) return unchanged;

  // The file's own header without padding and without a checksum (protection bit set).
  const silent = ((header | 0x10000) & ~0x200) >>> 0;
  const out = new Uint8Array(bytes.length + count * frameBytes);
  out.set(bytes.subarray(0, at), 0);
  for (let k = 0; k < count; k++) {
    const o = at + k * frameBytes;
    out[o] = silent >>> 24;
    out[o + 1] = (silent >>> 16) & 0xff;
    out[o + 2] = (silent >>> 8) & 0xff;
    out[o + 3] = silent & 0xff;
  }
  out.set(bytes.subarray(at), at + count * frameBytes);
  return { data: out.buffer, seconds: (count * samplesPerFrame) / sampleRate };
}
