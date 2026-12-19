# TTS Chapter Reader

Listen to your Obsidian notes like an audiobook. Every heading becomes a chapter you can jump to, and only the chapters you edit are recorded again.

It comes with a free natural voice that runs on your own computer: no account, no API key, and your notes never leave your machine.

**New here? Watch the walkthrough video** to see the install, the first run and every feature in action. Click the picture to play it on YouTube.

[![Watch the walkthrough video](https://img.youtube.com/vi/7YPGq5jYrvs/maxresdefault.jpg)](https://www.youtube.com/watch?v=7YPGq5jYrvs)

![The player next to a note: the chapter list with ‹ › to move between chapters, and the paragraph being read marked in the note](https://raw.githubusercontent.com/xMisio72/tts-chapter-reader/main/docs/player.png)

## Quick start

1. Install **TTS Chapter Reader** from Settings → Community plugins and enable it.
2. Open a note and click the **Read note aloud** icon in the left ribbon.
3. The first time, choose a voice:
   - **Natural voice (recommended)**: sounds human, one-time download of about 330 MB, then works offline.
   - **System voice**: works immediately with the voice built into your computer.

Reading starts by itself once the voice is ready.

![The first-run question](https://raw.githubusercontent.com/xMisio72/tts-chapter-reader/main/docs/first-run.png)

## What it does

- **Chapters from headings.** The player lists every heading of the note. Click one to jump there. The chapter bar shows where you are ("3/51 · Detail 1") with ‹ › to the previous and next chapter that plays (hidden chapters and, with favorites only on, non-favorites are skipped). Notes with more than 12 chapters start with the list folded and get a filter box; deeper headings are indented. A heading with no text of its own ("# Part 1" right above "## Chapter 1") is said at the start of the next chapter; turn on **Skip stacked headings** to leave out the bigger one.
- **Records once, plays instantly.** Each chapter is recorded the first time you listen and saved. Next time it starts at once.
- **Only re-records what changed.** Edit a chapter and only that chapter gets a yellow dot and is recorded again. The others keep their audio and show a green dot.
- **Starts fast.** Playback begins after the first sentence while the rest of the chapter is still being recorded. Later chapters are recorded in the background.
- **Speed from 0.5x to 3x** with natural pitch. A speaker icon in the controls holds the plugin's own volume: click for the slider, scroll on it to nudge, click the percentage to mute and unmute (back to the level you had), so notes can play quietly next to music or a call.
- **Favorites and hidden chapters.** Star the chapters you like; hide the ones playback should skip.
- **Follows along, sentence by sentence.** The paragraph being read is marked in the note and the sentence being spoken inside it a shade stronger, and both are kept in view. Scroll away and it waits a few seconds before following again (Settings → Player → Follow the reading in the note). Free voices record one sentence at a time, so the marked sentence is the one you hear; in a translated chapter the mark is placed by how far into the paragraph the voice is.
- **Start where you click.** Ctrl+Alt+click a sentence (Cmd+Alt on Mac), or use "Read aloud from here", and the note starts there once its chapter is recorded. While the note is playing, the same click jumps to that sentence.
- **Picks up where you stopped.** Open a note you listened to before and it continues at the chapter and second where you left off. Reading a note to the end starts it from the top next time.
- **Reading list.** Right-click a note or folder → "Add to the reading list"; the player shows what is up next and goes on with it when the current note ends. "Read the notes this note links to" turns a note of links (your daily list) into a reading list in one go.
- **Read a selection** or **read from the cursor** when you do not want the whole note. Headings inside the selection still become chapters; only favorites and hidden marks need the whole note.
- **Favorites only.** When a note has favorite chapters, a star in the chapter list plays only those.
- **Export as MP3.** "Export this note as an MP3 file" saves all chapters as one file beside the note.
- **Per-note voice, speed and language.** Add `tts-speed: 1.3` or `tts-voice: bm_george` to a note's properties and that note is read that way. `tts-lang: de` tells the plugin the note's language without guessing; `tts-lang: en` means "read it as it is".
- **Compact player.** The arrows in the player's header fold it to a header and one row of controls; the "?" lists all commands with their hotkeys and copies the spoken text.
- **Clean text.** Properties, code blocks, tables, images, web and e-mail addresses and Markdown symbols are not read aloud. You choose what to skip in the settings. English voices say dates as words: `2026-04-03` and `03.04.2026` become "third April 2026".

![The small player: one row with chapter buttons, play/pause, stop, volume and the position](https://raw.githubusercontent.com/xMisio72/tts-chapter-reader/main/docs/mini-player.png)

## Voices

![The settings page: voice, speaker, where it runs, and translation for notes in other languages](https://raw.githubusercontent.com/xMisio72/tts-chapter-reader/main/docs/settings.png)

Pick one under Settings → TTS Chapter Reader → Voice.

| Voice | Good for | Needs | Languages |
|---|---|---|---|
| **Natural voice** | The best sound for free, offline | One-time download (about 330 MB). Fastest with a graphics card, works without one | English (US and UK), 27 speakers |
| **System voice** | Zero setup, any language your computer speaks | Nothing | Whatever your operating system has installed |
| **OpenAI** | OpenAI's voices, 10 speakers | Your own OpenAI API key | Many, read in the language of the note |
| **Google Gemini** | Natural voices in over 100 languages | Your own Gemini API key | Over 100 |
| **Own server** | A voice server you run yourself | A server address, and an API key if the server asks for one | Depends on the server |

The system voice speaks directly, so it has no timeline, no seeking and no saved chapters. All other voices have the full feature set.

**Finding your speaker.** For the natural voice, the system voice, OpenAI and Gemini, **Choose** next to the Speaker dropdown opens a list of all speakers of that voice. Play the same sentence with each one, star the ones you like, and pick one. Starred speakers are listed first in the dropdown and in the picker, so trying ten voices on the first day and settling on two takes a minute.

### Using your own voice server

Any server with the OpenAI speech API (`POST /v1/audio/speech`) works. One that runs on your own computer is free to use. Example with [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI):

1. Start the server: `docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest` (with an NVIDIA graphics card: `docker run --gpus all -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest`).
2. In the plugin settings choose **Own server**. The address, model and speaker for Kokoro-FastAPI are already filled in; if you set up another server before, **Fill in** brings them back.
3. Click **Try the voice**.

### Using OpenAI

1. Create an API key on the [OpenAI platform](https://platform.openai.com/api-keys).
2. In the plugin settings choose **OpenAI** and add the key.
3. Pick a speaker and click **Try the voice**.

OpenAI switches off its older speech models (`gpt-4o-mini-tts`, `tts-1`, `tts-1-hd`) on January 6, 2027. Since version 1.4.0 the plugin uses their successor, `gpt-realtime-2.1-mini`. If you used OpenAI before, your key and speaker are carried over; the speakers Fable, Nova and Onyx no longer exist and become Ballad, Marin and Cedar.

The new model is made for conversations, so the plugin checks every passage: the model hands over a transcript of what it said, and every word of it has to match your text. Only numbers, symbols and units may be written out ("five dollars" for "$5"). If the model answered, left something out or changed a word, the passage is recorded again. If it still does not match after three tries, you get a message instead of a wrong recording. The check goes by the model's own transcript; it cannot listen to the audio.

In December 2026 an hour of audio cost about 1.50 US dollars. Passages that had to be recorded again are billed too.

If your OpenAI project stores its data in a certain region, enter its address under **OpenAI address**, for example `https://eu.api.openai.com/v1`.

### Using Google Gemini

1. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. In the plugin settings choose **Google Gemini** and add the key.
3. Pick a speaker and click **Try the voice**.

## Notes in other languages

The natural voice speaks English only. The first time you read a note in another language with it, the plugin notices and asks:

- **Translate to English.** One download per language (about 110–140 MB: German, French, Spanish, Italian, Dutch, Russian, Polish, plus a many-languages model for the rest). Translation runs on your computer, offline. Each chapter is translated once and kept; the player marks translated chapters with **EN**.
- **Read it as it is.** The voice reads the original with an English accent, and the plugin stops asking for that language.

Under **Settings → Other languages** you can instead translate with **Google Gemini** (the key from the voice section is reused) or any **OpenAI-compatible chat API** (OpenAI, or a local model server), which translate better than the downloaded models. There you also choose which voices get translated text; voices that speak many languages (system voice, OpenAI, Gemini, your own server) read the original by default.

## Privacy, network use and costs

- **Natural voice:** your text stays on your computer. The only network use is the download of the voice files: the one-time download you start with Download, plus about 0.5 MB the first time you pick a speaker you have not used before. They come from Hugging Face (the Kokoro voice model and speakers) and jsDelivr (the ONNX speech runtime). Every file is pinned to an exact version and checked against a known checksum before it is used.
- **System voice:** the voice is the operating system's. Most are on the device; a few are fetched from the maker's service, and those are marked "online" in the speaker list, because your text goes to that service then.
- **Translation on this computer:** the same applies as for the natural voice; the translation models (Helsinki-NLP Opus-MT, converted by Xenova) come from Hugging Face, pinned and checksummed, only when you click Download. **Translation with Gemini or an OpenAI-compatible API** sends the text of the chapters it prepares to that service, which bills your account. With a billed translator only the chapter you play and the next one are prepared ahead, like with a billed voice, so the next chapter may be translated even if you stop before it.
- **Own chapter server (hidden option, off by default):** people who run the author's own server setup can switch it on in the settings file. Then note paths, chapter text and favorite marks go to the addresses they enter. Nobody else has this on.
- **OpenAI:** the text you listen to is sent to OpenAI. OpenAI bills your account.
- **Own server:** the text you listen to is sent to the server address you entered.
- **Google Gemini:** the text you listen to is sent to Google. Google bills your account according to your plan.
- With a billed voice, only the chapter you play and the next one are recorded. The next one is recorded, and billed, while you still listen to the current one, also if you then stop or skip it. You can switch that off under **Record ahead**.
- API keys are kept in Obsidian's secret storage, not in the plugin's settings file.
- No telemetry, no analytics, no ads, no account with the plugin author.

## Where things are stored

- **Voice files, translation models, translations and recordings** live in Obsidian's own app storage on your computer, outside your vault. They are not synced, do not bloat your vault, and are shared by all your vaults on that computer. Recordings are limited to 1 GB by default; the ones you have not played for the longest time are removed first. Saved translations are kept until you delete them. The settings have a delete button for each: voice files, translation models, recordings, translations.
- **Settings and favorite/hidden marks** are in the plugin's `data.json` inside your vault, so they sync with your vault.

## Commands

All commands are in the command palette; none has a default hotkey, so you can assign your own.

- Read note aloud
- Read selected text aloud
- Read aloud from here
- Pause or resume reading
- Stop reading
- Next chapter / Previous chapter
- Jump forward 10 seconds / Jump backward 10 seconds
- Show the player
- Move the player back to its corner
- Switch between the small and the full player
- Copy the spoken text of the note being read
- Add this note to the reading list / Add the notes this note links to to the reading list
- Read the notes this note links to, one after another
- Read the reading list / Clear the reading list
- Export this note as an MP3 file

## Good to know

- **Desktop only** for now (Windows, macOS, Linux).
- The natural voice speaks **English**. Notes in other languages can be translated (see above), or use the system voice, OpenAI, Google Gemini or your own server, which speak them directly.
- The first sentence after starting Obsidian takes a few seconds while the natural voice loads. After that, new text starts within a second or two on a graphics card. Without a graphics card it is slower; a fast processor still keeps up with playback at normal speed.
- If the natural voice sounds wrong on your graphics card, set **Run on** to **Processor**.
- Every chapter starts with 0.7 s of silence so its first words are easy to catch at high speeds. If you would rather not have it, turn off **Pause at the start of each chapter** under Player.
- If the voice sounds less fluent sentence by sentence, turn off **Exact sentence highlighting** under Player: sentences are then recorded in groups and the marked sentence is estimated. Chapters recorded before version 1.3.0 keep their estimated mark until they are recorded again.

## Credits and licenses

TTS Chapter Reader is licensed under the [GNU AGPL v3.0](LICENSE).

**Thanks.** The idea of reading Obsidian notes aloud with a floating player came from [Obsidian Edge TTS](https://github.com/travisvn/obsidian-edge-tts) by Travis Van Nimwegen. TTS Chapter Reader is its own code base and shares no code with it.

It builds on these projects:

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voice model, Apache-2.0 (ONNX export by [onnx-community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX))
- [kokoro-js](https://github.com/hexgrad/kokoro) and [Transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), MIT
- [phonemizer.js](https://github.com/xenova/phonemizer.js), Apache-2.0, which includes [eSpeak NG](https://github.com/espeak-ng/espeak-ng), GPL-3.0
- [lamejs](https://github.com/shijinyu/lamejs) MP3 encoder, LGPL-3.0
- [Preact](https://preactjs.com), MIT

## Development

```bash
npm install
npm run build     # type-check and bundle main.js
npm test          # unit tests
npm run lint      # Obsidian's plugin lint rules
node scripts/deploy.mjs "path/to/your vault"   # copy main.js, manifest.json, styles.css into a vault
```

`npm run e2e` drives the plugin inside a running Obsidian through the Obsidian command-line tool; see the header of `tests/e2e/obsidian_e2e.py`.

The natural voice runs in a web worker that is bundled into `main.js` (`src/worker/`). The speech runtime's WebAssembly file is too large to ship inside `main.js`, so the plugin downloads the exact build the worker was compiled against and verifies its checksum (`scripts/worker-build.mjs`, `src/modules/builtin-voice.ts`).
