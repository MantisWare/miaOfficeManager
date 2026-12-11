/** Half-duplex turn. The microphone is not open while Mia is speaking or thinking. */
import type { VoicePhase } from './voiceCatalog';

export interface VoiceTurn {
  phase: VoicePhase;
  generation: number;
  sending: boolean;
  playbackStarted: boolean;
}

export function idleTurn(): VoiceTurn {
  return { phase: 'idle', generation: 0, sending: false, playbackStarted: false };
}

export function sampleAllowed(phase: VoicePhase): boolean {
  return phase !== 'thinking' && phase !== 'speaking' && phase !== 'transcribing';
}

export function startSpeaking(turn: VoiceTurn): VoiceTurn {
  return { ...turn, phase: 'speaking', playbackStarted: false, sending: false };
}

export function playbackBegan(turn: VoiceTurn): VoiceTurn {
  return { ...turn, playbackStarted: true };
}

/** 300ms after audio that actually started. No wait when nothing played. Speak-only does not listen. */
export function playbackEnded(turn: VoiceTurn, mode: { conversation: boolean }): { turn: VoiceTurn; listenAfterMs: number | null } {
  const quiet: VoiceTurn = { ...turn, phase: 'idle', playbackStarted: false, sending: false };
  if (!mode.conversation) return { turn: quiet, listenAfterMs: null };
  return { turn: { ...quiet, phase: 'listening' }, listenAfterMs: turn.playbackStarted ? 300 : 0 };
}

export function dropStale(turn: VoiceTurn, generation: number): boolean {
  return generation !== turn.generation;
}

export function startListening(turn: VoiceTurn): VoiceTurn | null {
  if (turn.phase === 'speaking' || turn.phase === 'thinking' || turn.phase === 'transcribing') return null;
  return { ...turn, phase: 'listening', playbackStarted: false };
}

export function claimSend(turn: VoiceTurn): VoiceTurn | null {
  if (turn.sending) return null;
  return { ...turn, sending: true };
}

export function preemptSend(turn: VoiceTurn): VoiceTurn {
  return { ...turn, generation: turn.generation + 1, sending: true, phase: 'thinking', playbackStarted: false };
}

export function conversationOn(input: { speak: boolean; whisperReady: boolean; listenPaused: boolean }): boolean {
  return input.speak === true && input.whisperReady === true && input.listenPaused !== true;
}
