# Mia voice — Design

Date: 2026-12-10
Status: Draft for review
Repo: miaOfficeManager

## Goal

Mia, on the Talk to Mia composer, can speak replies with a GPT voice and take dictation from a local Whisper model. Speaking and the microphone stay off until Voice settings are actually ready. When both are on, the conversation takes turns: the microphone is closed while Mia speaks.

The full reply stays in the conversation. GPT reads a short version.

## Non-goals (v1)

- Voice for anyone except Mia. No microphone and no speak control on a teammate's chat.
- Barge-in. The microphone does not stay open while Mia speaks.
- OpenAI Realtime, and any speech engine other than GPT voices.
- A wake word.
- Reading older dock history aloud when Speak is turned on.
- Showing the short spoken version as its own message.
- A style or accent instruction beyond the chosen voice.

## Decisions

| Topic | Choice |
|---|---|
| Where it runs | Electron main process. The window never opens the mic and never plays Mia's speech. |
| Turns | Half-duplex. Capture stops before the first audio frame. The mic opens 300ms after playback ends. |
| GPT sign-in | An OpenAI API key first. With no key, try the existing Codex sign-in. A 401 or an unknown model on a speech call marks that credential unable to speak. |
| Speech | OpenAI audio speech only. Model, then a voice from that model. A sample plays a fixed line. |
| Hearing | A pinned whisper.cpp and one GGML model the owner downloads. The mic icon exists only after download and a spoken setup check. |
| Dictation | Mic alone appends into the composer and waits for Send. |
| Conversation | Speak on, and Whisper ready, and the mic not paused. Listening sends on a pause. There is no third switch. |
| Spoken text | The model that wrote the reply writes one short version. No tools and no new office task. |
| Past failures | Drop silence and Whisper garbage. One generation at a time. One in-flight send. These are the lessons from the 2026-10 Mia voice work: echo loops, hallucinations, and stale transcripts. |

## Settings, Voice

A new Settings section, Voice. Agents may link it as `mia:settings/voice`.

### GPT and the voice

The API key is stored in the secret store as `apikey:openai-speech`. It is never written to `config.json` or logs. The Codex token is not copied. The app only remembers whether that session could call speech.

A credential is accepted when a models request succeeds. Speech models shown are `tts-1`, `tts-1-hd`, and `gpt-4o-mini-tts`, plus any listed id that starts with `tts-` or contains `tts`. Chat models are not offered. The first speech call that returns 401 or an unknown model marks that credential unable to speak, turns Speak off, and leaves the selected model and voice in place.

Voices for the chosen model:

- `tts-1` and `tts-1-hd`: alloy, echo, fable, onyx, nova, shimmer.
- `gpt-4o-mini-tts`: alloy, ash, ballad, coral, echo, fable, nova, onyx, sage, shimmer, verse.
- Any other speech model: the six voices from `tts-1`.

Sample plays the app's translation of "Hi, I'm Mia. This is how I'll sound." through the same player as a reply. It is refused while Mia is thinking or speaking. If the session was listening, listening stops for the sample and returns 300ms after the sample ends. A failed sample shows the error and does not clear the saved model or voice.

Speak may be switched on only when an accepted credential, a speech model, and a voice are saved. An unable credential cannot turn it on.

### Whisper

The catalog is the multilingual GGML files `ggml-tiny.bin`, `ggml-base.bin`, `ggml-small.bin`, and `ggml-medium.bin`. Small is the suggested choice. Weights live under the app data folder `voice/whisper/<id>/`, with the same partial-file and size-manifest rules as the contained local model. An incomplete folder is not installed.

whisper.cpp is one pinned release constant, unpacked into `voice/engine/`, containing the CLI for this operating system. The owner's PATH is not used.

Setup asks the owner to say the app's translation of "Mia, this is a test." Ready means the files match the manifest, microphone permission is granted, and that recording passes the gates below and has at least two words, or at least four characters when it contains no spaces. Until then the chat has no mic icon. Changing model clears ready until the new model is downloaded and checked again.

## Talk to Mia controls

The controls sit on the Talk to Mia composer, both in the bottom bar and in the centered sheet.

- **Speak** is visible and off. It cannot be turned on until Voice settings are configured. The control points at Settings, Voice. The choice is remembered. Turning it off stops playback and closes the mic. Replies already on screen are not read.
- **Mic** is absent until Whisper is ready. With Speak off, it dictates into the current draft, appending after a space when the draft is not empty, and does not send.
- **Conversation** is Speak on and Whisper ready and the mic not paused. The composer shows Listening, Thinking, or Speaking. In that mode the mic button pauses and resumes listening. Speak stays on while listening is paused, and typed sends are still spoken.

## A turn

Capture uses 240ms of pre-roll, ends on 800ms of silence, and stops at 12 seconds. The recorder is stopped before playback starts. It is not left running and muted.

Gates, applied to dictation, the setup check, and conversation: drop empty text, text of two characters or fewer, a token repeated three times in a row, `no_speech_prob` at or above 0.5, and confidence below 0.3 when Whisper reports those numbers. A one-word answer such as "yes" is kept. The setup check still requires two words, or four characters when there are no spaces. A dropped conversation segment does not send, and listening continues.

Dictation appends the surviving text and focuses the composer.

A conversation segment that passes is one send through the same path as the Send button. That utterance is not left in the box. The turn gets a generation number. A transcript from an older generation is dropped. A typed Send while a transcript is in flight wins, and the transcript is dropped. Voice and the button cannot both queue.

When the reply arrives, it is spoken only if Speak is still on and no newer owner message exists. The short version is one call to the writer of that reply: the contained local model when that model wrote it, otherwise the same cloud provider, with no tools and no new task. The ask is one to three spoken sentences, no markdown, no lists, no paths, and no links, capped at 400 characters. If that call fails or returns nothing, the first two plain sentences of the dock text are used, with the same cap. If that is empty, nothing is spoken. The short version is not a dock message.

GPT then synthesizes the saved model and voice. After playback ends, wait 300ms. If conversation mode is still on and listening is not paused, listen again. Speak-only returns to idle.

## Failures

- A missing credential, or a Codex session that cannot speak, leaves Speak disabled. The Voice tab says so.
- A later 401 or unknown model marks the credential unable to speak and turns Speak off. The selected model and voice stay, so fixing the key is enough to turn Speak on again.
- Speech 429, 5xx, or a network failure skips that turn. The dock text stays. There is no automatic retry. If no audio played, conversation listening opens again. If playback had started, wait 300ms first.
- A Whisper download resumes from the partial file. A crashed transcribe sends nothing. The installed files stay, and the tab offers another try.
- Microphone permission denied fails setup. The icon stays hidden.
- Quit stops capture, stops playback, and kills the whisper.cpp process.

## Testing

Unit tests use a fake speech fetch and a fixture transcript. They do not call OpenAI and do not load model weights.

- The session cannot be listening while speaking or thinking.
- A stale generation and a second in-flight send are dropped.
- Gates drop silence and a token repeated three times, and keep "yes".
- The short version is capped, and an empty short call falls back to two plain sentences.
- Speak cannot turn on until credential, model, and voice are saved.
- The mic is absent until Whisper is ready, and a partial download is not ready.
- Conversation exists only when Speak is on, Whisper is ready, and listening is not paused.
- An API key is used before Codex. A Codex session marked unable to speak is not an accepted credential.
- The key is absent from config and from logs.

A person checks the sample, dictation into the box, and a conversation in which silence does not send and the mic is quiet while Mia is audible.

## Build order

1. Voice settings, the speech client, and the sample.
2. The Speak switch, the short version, and playback for typed sends.
3. Whisper download, the setup check, and dictation.
4. The half-duplex conversation session.

Each step is usable before the next. Step 2 is speak-only. Step 3 adds the mic without conversation. Step 4 turns both on.
