import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withLeadingSilence } from '../../src/modules/mp3-lead';

/** An MP3 like the chapter server's: ID3 tag, then MPEG-2 Layer III frames (24 kHz, mono, 64 kbps, 192 bytes). */
function serverLike(frames = 3): Uint8Array {
  const id3 = new Uint8Array(10 + 35);
  id3.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 35]);
  const out = new Uint8Array(id3.length + frames * 192);
  out.set(id3, 0);
  for (let k = 0; k < frames; k++) {
    out.set([0xff, 0xf3, 0x84, 0xc0], id3.length + k * 192);
    out[id3.length + k * 192 + 10] = 0x55; // stands for audio data
  }
  return out;
}

test('0.7 s of silent frames go between the ID3 tag and the first frame', () => {
  const src = serverLike();
  const { data, seconds } = withLeadingSilence(src.slice().buffer, 700);
  const out = new Uint8Array(data);
  // 576 samples per frame at 24 kHz: 29 frames = 0.696 s.
  assert.equal(seconds, 0.696);
  assert.equal(out.length, src.length + 29 * 192);
  assert.deepEqual([...out.subarray(0, 45)], [...src.subarray(0, 45)]);
  assert.deepEqual([...out.subarray(45, 49)], [0xff, 0xf3, 0x84, 0xc0]);
  assert.ok(out.subarray(49, 45 + 192).every((b) => b === 0));
  // The original frames follow unchanged.
  assert.deepEqual([...out.subarray(45 + 29 * 192)], [...src.subarray(45)]);
});

test('a silent frame drops padding and checksum flags of the header it copies', () => {
  const src = serverLike();
  src.set([0xff, 0xf2, 0x86, 0xc0], 45); // checksum present, padding set
  const out = new Uint8Array(withLeadingSilence(src.buffer, 700).data);
  assert.deepEqual([...out.subarray(45, 49)], [0xff, 0xf3, 0x84, 0xc0]);
});

test('MPEG-1 frames: 1152 samples each', () => {
  // 44.1 kHz, 128 kbps, stereo: 417-byte frames.
  const src = new Uint8Array(417 * 2);
  src.set([0xff, 0xfb, 0x90, 0x00], 0);
  const { data, seconds } = withLeadingSilence(src.buffer, 700);
  assert.equal(seconds, (27 * 1152) / 44100);
  assert.equal(data.byteLength, src.length + 27 * 417);
});

test('anything that is not a Layer III stream is left as it is', () => {
  const wav = new TextEncoder().encode('RIFF....WAVEfmt ').buffer;
  assert.deepEqual(withLeadingSilence(wav, 700), { data: wav, seconds: 0 });
  const src = serverLike().buffer;
  assert.equal(withLeadingSilence(src, 0).seconds, 0);
});
