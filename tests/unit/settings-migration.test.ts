import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, mergeSettings, openAiAddress, PluginSettings, usesRetiredOpenAiVoice } from '../../src/modules/settings-data';

/** What version 1.3.1 wrote into data.json, with some fields changed. */
function saved131(changes: Record<string, unknown> = {}): Partial<PluginSettings> {
  return {
    engine: 'builtin',
    openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-tts', voice: 'alloy', keyName: '' },
    gemini: { model: 'gemini-3.8-flash-tts', voice: 'Kore', keyName: '' },
    translation: {
      mode: 'off',
      voices: { builtin: true, system: false, openai: false, gemini: false, kokoroServer: false },
      readAsIs: [],
      geminiModel: 'gemini-3.8-flash',
      openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.4-mini', keyName: '' },
    },
    ...changes,
  } as unknown as Partial<PluginSettings>;
}

const RETIRED = /^(tts-1|tts-1-hd|gpt-4o-mini-tts.*|gemini-2\.5-.*-tts|gemini-3\.1-flash-tts-preview)$/;

test('a fresh install offers no model that is switched off', () => {
  const s = mergeSettings(null);
  for (const model of [s.openai.model, s.openaiRealtime.model, s.gemini.model]) assert.doesNotMatch(model, RETIRED);
  assert.equal(openAiAddress(s.openai.baseUrl), null);
});

test('somebody who reads with OpenAI keeps OpenAI, their key and their speaker', () => {
  const old = saved131({ engine: 'openai', openai: { baseUrl: 'https://api.openai.com/v1/', model: 'tts-1-hd', voice: 'coral', keyName: 'my-key' } });
  assert.equal(usesRetiredOpenAiVoice(old), true);
  const s = mergeSettings(old);
  assert.equal(s.engine, 'openaiRealtime');
  assert.deepEqual(s.openaiRealtime, { baseUrl: 'https://api.openai.com/v1', model: 'gpt-realtime-2.1-mini', voice: 'coral', keyName: 'my-key' });
  assert.deepEqual(s.openai, DEFAULT_SETTINGS.openai);
  assert.equal(usesRetiredOpenAiVoice(s), false);
});

test('speakers the new model lacks become the closest one it has', () => {
  const voiceFor = (voice: string) =>
    mergeSettings(saved131({ engine: 'openai', openai: { baseUrl: 'https://api.openai.com/v1', model: 'tts-1', voice, keyName: 'k' } })).openaiRealtime.voice;
  assert.equal(voiceFor('nova'), 'marin');
  assert.equal(voiceFor('onyx'), 'cedar');
  assert.equal(voiceFor('fable'), 'ballad');
  assert.equal(voiceFor('something-else'), 'marin');
});

test('the untouched OpenAI defaults of somebody who uses another voice are replaced silently', () => {
  const old = saved131();
  assert.equal(usesRetiredOpenAiVoice(old), false);
  const s = mergeSettings(old);
  assert.equal(s.engine, 'builtin');
  assert.deepEqual(s.openaiRealtime, DEFAULT_SETTINGS.openaiRealtime);
  assert.deepEqual(s.openai, DEFAULT_SETTINGS.openai);
});

test('an own server is left alone, even when its model carries an OpenAI name', () => {
  const server = { baseUrl: 'http://192.168.1.20:8000/v1', model: 'tts-1', voice: 'nova', keyName: 'server-key' };
  const old = saved131({ engine: 'openai', openai: server });
  assert.equal(usesRetiredOpenAiVoice(old), false);
  const s = mergeSettings(old);
  assert.equal(s.engine, 'openai');
  assert.deepEqual(s.openai, server);
  assert.equal(s.openaiRealtime.keyName, '');
});

test('a regional OpenAI address is kept', () => {
  const s = mergeSettings(saved131({ engine: 'openai', openai: { baseUrl: 'https://eu.api.openai.com/v1/', model: 'tts-1', voice: 'alloy', keyName: 'k' } }));
  assert.equal(s.engine, 'openaiRealtime');
  assert.equal(s.openaiRealtime.baseUrl, 'https://eu.api.openai.com/v1');
});

test('old settings without an address meant OpenAI; their key does not end up at another server', () => {
  for (const openai of [{ model: 'tts-1', voice: 'alloy', keyName: 'my-key' }, undefined]) {
    const old = { engine: 'openai', openai } as unknown as Partial<PluginSettings>;
    assert.equal(usesRetiredOpenAiVoice(old), true);
    const s = mergeSettings(old);
    assert.equal(s.engine, 'openaiRealtime');
    assert.equal(s.openaiRealtime.keyName, openai ? 'my-key' : '');
    assert.deepEqual(s.openai, DEFAULT_SETTINGS.openai);
  }
});

test('translating with OpenAI keeps the key it borrowed from an own voice server', () => {
  const server = { baseUrl: 'http://localhost:8880/v1', model: 'kokoro', voice: 'af_heart', keyName: 'shared' };
  const borrowed = (mode: string, keyName = '') => {
    const old = saved131({ engine: 'openai', openai: server });
    Object.assign(old.translation!, { mode, openai: { ...old.translation!.openai, keyName } });
    return mergeSettings(old).translation.openai.keyName;
  };
  assert.equal(borrowed('openai'), 'shared');
  assert.equal(borrowed('openai', 'own'), 'own');
  assert.equal(borrowed('off'), '');
});

test('"translate for this voice" follows the voice to its new place', () => {
  const old = saved131({ engine: 'openai' });
  old.translation!.voices.openai = true;
  const s = mergeSettings(old);
  assert.equal(s.translation.voices.openaiRealtime, true);
  assert.equal(s.translation.voices.openai, false);
});

test('retired Gemini models are replaced, the speaker and any other model stay', () => {
  for (const model of ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview']) {
    const s = mergeSettings(saved131({ gemini: { model, voice: 'Puck', keyName: 'g' } }));
    assert.deepEqual(s.gemini, { model: 'gemini-3.8-flash-tts', voice: 'Puck', keyName: 'g' });
  }
  assert.equal(mergeSettings(saved131({ gemini: { model: 'gemini-3.8-flash-lite-tts', voice: 'Puck', keyName: '' } })).gemini.model, 'gemini-3.8-flash-lite-tts');
});

test('migrating twice changes nothing more', () => {
  const once = mergeSettings(saved131({ engine: 'openai', openai: { baseUrl: 'https://api.openai.com/v1', model: 'tts-1', voice: 'onyx', keyName: 'k' } }));
  assert.deepEqual(mergeSettings(once), once);
});

test('the saved settings handed in are not changed', () => {
  const old = saved131({ engine: 'openai', gemini: { model: 'gemini-2.5-flash-preview-tts', voice: 'Kore', keyName: '' } });
  const before = structuredClone(old);
  mergeSettings(old);
  assert.deepEqual(old, before);
});

test('OpenAI addresses are told apart from look-alikes, and are always encrypted', () => {
  for (const url of ['https://api.openai.com/v1', 'https://api.openai.com', ' https://API.OpenAI.com/v1/ ', 'http://api.openai.com/v1', 'https://api.openai.com:443/v1']) {
    assert.equal(openAiAddress(url), 'https://api.openai.com/v1', url);
  }
  assert.equal(openAiAddress('https://eu.api.openai.com/v1'), 'https://eu.api.openai.com/v1');
  for (const url of [
    '',
    'http://localhost:8880/v1',
    'https://api.openai.com.example.org/v1',
    'https://myapi.openai.company/v1',
    'https://example.org/api.openai.com',
    'https://api.openai.com%2eexample.org/v1',
    'https://api.openai.com@other.example/v1',
    'api.openai.com/v1',
  ]) {
    assert.equal(openAiAddress(url), null, url);
  }
});
