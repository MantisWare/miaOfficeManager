/** GPT speech models, their voices, and the local Whisper catalog. No secrets. */

export type VoiceCredentialState = 'none' | 'accepted' | 'unable';

export type VoicePhase = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking';

export interface VoiceConfig {
  speechModel?: string;
  voiceName?: string;
  credential?: VoiceCredentialState;
  speak?: boolean;
  listenPaused?: boolean;
  whisperId?: string;
  whisperReady?: boolean;
}

export interface VoicePublicStatus {
  credential: VoiceCredentialState;
  source: 'key' | 'codex' | 'none';
  hasKey: boolean;
  codexAvailable: boolean;
  speechModel: string;
  voiceName: string;
  models: string[];
  voices: string[];
  speak: boolean;
  configured: boolean;
  listenPaused: boolean;
  whisperId: string;
  whisperReady: boolean;
  whisperInstalled: boolean;
  phase: VoicePhase;
}

export interface VoiceProgress {
  phase: 'weights' | 'engine';
  written: number;
  total: number;
}

export type WhisperEnginePlan =
  | { kind: 'source'; url: string; tag: string }
  | { kind: 'archive'; url: string; bin: string; tag: string };

const NAMED_SPEECH_MODELS = ['tts-1', 'tts-1-hd', 'gpt-4o-mini-tts'] as const;

const MINI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];

const CLASSIC_VOICES = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'];

export const WHISPER_REPO = 'ggerganov/whisper.cpp';

/** whisper.cpp release whose source we build on macOS. Not "latest". */
export const WHISPER_CPP_TAG = 'v1.9.6';

/**
 * Prebuilt CLIs for that same whisper.cpp version. The release has no macOS
 * CLI archive, so Macs build the pinned tag instead of downloading this build.
 */
export const WHISPER_CPP_BUILD = 'b5907';

export const WHISPER_SUGGESTED = 'small';

export const WHISPER_MODELS = [
  { id: 'tiny', file: 'ggml-tiny.bin' },
  { id: 'base', file: 'ggml-base.bin' },
  { id: 'small', file: 'ggml-small.bin' },
  { id: 'medium', file: 'ggml-medium.bin' }
] as const;

export type WhisperModelId = (typeof WHISPER_MODELS)[number]['id'];

/** Named speech models, then any listed id that is a TTS model. Chat models stay out. */
export function speechModelIds(listed: readonly string[]): string[] {
  const extra: string[] = [];
  for (const id of listed) {
    if (NAMED_SPEECH_MODELS.includes(id as (typeof NAMED_SPEECH_MODELS)[number])) continue;
    if (id.startsWith('tts-') || id.includes('tts')) extra.push(id);
  }
  return [...NAMED_SPEECH_MODELS, ...extra];
}

/** Voices published for that speech model. An unknown speech model uses the six classic voices. */
export function voicesFor(model: string): string[] {
  if (model === 'gpt-4o-mini-tts') return [...MINI_VOICES];
  return [...CLASSIC_VOICES];
}

export function voiceConfigured(input: { credential: VoiceCredentialState; speechModel: string; voice: string }): boolean {
  return input.credential === 'accepted' && input.speechModel.trim().length > 0 && input.voice.trim().length > 0;
}

export function whisperModel(id: string): { id: WhisperModelId; file: string } | null {
  const found = WHISPER_MODELS.find((row) => row.id === id);
  return found ? { id: found.id, file: found.file } : null;
}

/** The CLI for this operating system. The tag and asset names are fixed. */
export function whisperEnginePlan(platform: string, arch: string): WhisperEnginePlan | null {
  const tag = WHISPER_CPP_TAG;
  if (platform === 'darwin') {
    return {
      kind: 'source',
      tag,
      url: `https://github.com/ggml-org/whisper.cpp/archive/refs/tags/${tag}.tar.gz`
    };
  }
  if (platform === 'linux' && arch === 'arm64') {
    return {
      kind: 'archive',
      tag,
      bin: 'whisper-cli',
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_CPP_BUILD}/whisper-bin-ubuntu-arm64.tar.gz`
    };
  }
  if (platform === 'linux' && arch === 'x64') {
    return {
      kind: 'archive',
      tag,
      bin: 'whisper-cli',
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_CPP_BUILD}/whisper-bin-ubuntu-x64.tar.gz`
    };
  }
  if (platform === 'win32' && arch === 'arm64') {
    return {
      kind: 'archive',
      tag,
      bin: 'whisper-cli.exe',
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_CPP_BUILD}/whisper-bin-win-cpu-arm64.zip`
    };
  }
  if (platform === 'win32' && arch === 'x64') {
    return {
      kind: 'archive',
      tag,
      bin: 'whisper-cli.exe',
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_CPP_BUILD}/whisper-bin-x64.zip`
    };
  }
  return null;
}

export function voiceConfigOf(raw: VoiceConfig | undefined): Required<VoiceConfig> {
  const speechModel = raw?.speechModel?.trim() ?? '';
  const voiceName = raw?.voiceName?.trim() ?? '';
  const credential = raw?.credential === 'accepted' || raw?.credential === 'unable' ? raw.credential : 'none';
  const whisper = whisperModel(raw?.whisperId ?? '') ?? whisperModel(WHISPER_SUGGESTED);
  return {
    speechModel,
    voiceName,
    credential,
    speak: raw?.speak === true && voiceConfigured({ credential, speechModel, voice: voiceName }),
    listenPaused: raw?.listenPaused === true,
    whisperId: whisper?.id ?? WHISPER_SUGGESTED,
    whisperReady: raw?.whisperReady === true
  };
}
