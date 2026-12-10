/** Off never calls local. Auto uses the selected vision model when it fits. On asks for it and still falls back. */
export type LocalAiMode = 'off' | 'auto' | 'on';

export interface LocalAiSettings {
  mode?: LocalAiMode;
  /** Offer id from VISION_OFFERS. Unset means the suggestion for this machine. */
  model?: string;
  /** Kept so older configs still load. The app no longer attaches to an external server. */
  baseUrl?: string;
}

const GiB = 1024 * 1024 * 1024;

/** Apple Silicon loads MLX. Everywhere else loads a GGUF through llama.cpp. */
export type WeightKind = 'mlx' | 'gguf';

export interface VisionOffer {
  id: string;
  label: string;
  minFreeBytes: number;
  mlxRepo: string;
  ggufRepo: string;
  /** File passed to llama.cpp. For a split quant this is the first shard. */
  ggufFile: string;
  /** Every language shard, when the quant is split. Omit for a single file. */
  ggufShards?: readonly string[];
  /** Projector llama.cpp needs before this model can see a picture. */
  mmprojFile: string;
}

export const VISION_OFFERS: readonly VisionOffer[] = [
  {
    id: 'qwen35-0.8b',
    label: 'Qwen3.5 0.8B',
    minFreeBytes: 2 * GiB,
    mlxRepo: 'mlx-community/Qwen3.5-0.8B-MLX-4bit',
    ggufRepo: 'lmstudio-community/Qwen3.5-0.8B-GGUF',
    ggufFile: 'Qwen3.5-0.8B-Q4_K_M.gguf',
    mmprojFile: 'mmproj-Qwen3.5-0.8B-BF16.gguf'
  },
  {
    id: 'qwen35-4b',
    label: 'Qwen3.5 4B',
    minFreeBytes: 8 * GiB,
    mlxRepo: 'mlx-community/Qwen3.5-4B-MLX-4bit',
    ggufRepo: 'ggml-org/Qwen3.5-4B-GGUF',
    ggufFile: 'Qwen3.5-4B-Q4_K_M.gguf',
    mmprojFile: 'mmproj-Qwen3.5-4B-Q8_0.gguf'
  },
  {
    id: 'qwen35-9b',
    label: 'Qwen3.5 9B',
    minFreeBytes: 14 * GiB,
    mlxRepo: 'mlx-community/Qwen3.5-9B-MLX-4bit',
    ggufRepo: 'unsloth/Qwen3.5-9B-GGUF',
    ggufFile: 'Qwen3.5-9B-Q4_K_M.gguf',
    mmprojFile: 'mmproj-F16.gguf'
  },
  {
    id: 'qwen38-27b',
    label: 'Qwen3.8 27B',
    minFreeBytes: 28 * GiB,
    mlxRepo: 'mlx-community/Qwen3.8-27B-4bit',
    ggufRepo: 'ggml-org/Qwen3.8-27B-GGUF',
    ggufFile: 'Qwen3.8-27B-Q4_K_M.gguf',
    mmprojFile: 'mmproj-Qwen3.8-27B-Q8_0.gguf'
  },
  {
    id: 'qwen4-35a3b',
    label: 'Qwen4 35B-A3B',
    minFreeBytes: 40 * GiB,
    mlxRepo: 'mlx-community/Qwen4-35B-A3B-4bit',
    ggufRepo: 'ggml-org/Qwen4-35B-A3B-GGUF',
    ggufFile: 'Qwen4-35B-A3B-Q4_K_M-00001-of-00003.gguf',
    ggufShards: [
      'Qwen4-35B-A3B-Q4_K_M-00001-of-00003.gguf',
      'Qwen4-35B-A3B-Q4_K_M-00002-of-00003.gguf',
      'Qwen4-35B-A3B-Q4_K_M-00003-of-00003.gguf'
    ],
    mmprojFile: 'mmproj-Qwen4-35B-A3B-Q8_0.gguf'
  }
];

/** Pinned so a later release does not change the download on its own. */
export const UV_VERSION = '0.13.13';
export const LLAMA_CPP_TAG = 'b13122';
export const MLX_VLM_VERSION = '0.8.4';

export interface LocalPick {
  id: string;
  vision: true;
}

export interface ListedFile {
  name: string;
  size: number;
}

export function weightKind(platform: string, arch: string): WeightKind {
  return platform === 'darwin' && arch === 'arm64' ? 'mlx' : 'gguf';
}

export function visionOffer(id: string | undefined): VisionOffer | undefined {
  if (!id) return undefined;
  return VISION_OFFERS.find((offer) => offer.id === id);
}

/** Largest model whose free-RAM floor this machine clears. Below every floor, the smallest. */
export function suggestVisionModel(freeBytes: number): VisionOffer {
  const fits = VISION_OFFERS.filter((offer) => freeBytes >= offer.minFreeBytes);
  return fits.length > 0 ? fits[fits.length - 1] : VISION_OFFERS[0];
}

export function offerRepo(offer: VisionOffer, kind: WeightKind): string {
  return kind === 'mlx' ? offer.mlxRepo : offer.ggufRepo;
}

/** GGUF downloads are these files. MLX downloads the repo listing at install time. */
export function ggufFiles(offer: VisionOffer): readonly string[] {
  const shards = offer.ggufShards && offer.ggufShards.length > 0 ? offer.ggufShards : [offer.ggufFile];
  return [...shards, offer.mmprojFile];
}

export function engineArchive(kind: WeightKind, platform: string, arch: string): { url: string; version: string } | null {
  if (kind === 'mlx') {
    if (platform !== 'darwin' || arch !== 'arm64') return null;
    return {
      url: `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-aarch64-apple-darwin.tar.gz`,
      version: MLX_VLM_VERSION
    };
  }
  const tag = LLAMA_CPP_TAG;
  if (platform === 'win32' && arch === 'arm64') {
    return { url: `https://github.com/ggml-org/llama.cpp/releases/download/${tag}/llama-${tag}-bin-win-vulkan-arm64.zip`, version: tag };
  }
  if (platform === 'win32') {
    return { url: `https://github.com/ggml-org/llama.cpp/releases/download/${tag}/llama-${tag}-bin-win-vulkan-x64.zip`, version: tag };
  }
  if (platform === 'darwin' && arch === 'x64') {
    return { url: `https://github.com/ggml-org/llama.cpp/releases/download/${tag}/llama-${tag}-bin-macos-x64.tar.gz`, version: tag };
  }
  return null;
}

/** Bytes already on disk, sent so a stopped download continues. */
export function resumeRange(haveBytes: number): string | null {
  return haveBytes > 0 ? `bytes=${haveBytes}-` : null;
}

/** Whole percent of a download, or null until the total size is known. */
export function pullPercent(received: number, total: number): number | null {
  if (!(total > 0)) return null;
  const percent = Math.round((received * 100) / total);
  if (percent < 0) return 0;
  if (percent > 100) return 100;
  return percent;
}

/** True when every wanted file is on disk at the size the manifest recorded. */
export function filesReady(onDisk: readonly ListedFile[], wanted: readonly ListedFile[]): boolean {
  return wanted.length > 0 && wanted.every((file) => onDisk.some((have) => have.name === file.name && have.size === file.size && file.size > 0));
}

/**
 * The vision model to run. An explicit selection wins when it is installed and
 * fits. Otherwise the largest installed model that fits this machine.
 */
export function chooseLocalModel(freeBytes: number, installed: readonly string[], selectedId?: string): LocalPick | null {
  const selected = visionOffer(selectedId);
  if (selected) {
    if (!installed.includes(selected.id) || freeBytes < selected.minFreeBytes) return null;
    return { id: selected.id, vision: true };
  }
  const fitting = VISION_OFFERS.filter((offer) => freeBytes >= offer.minFreeBytes && installed.includes(offer.id));
  const best = fitting.length > 0 ? fitting[fitting.length - 1] : undefined;
  if (!best) return null;
  return { id: best.id, vision: true };
}

export function serverLaunch(kind: WeightKind, input: {
  port: number;
  bin: string;
  weightsDir: string;
  gguf: string;
  mmproj: string;
}): { command: string; args: string[] } {
  const port = String(input.port);
  if (kind === 'mlx') {
    return { command: input.bin, args: ['--model', input.weightsDir, '--host', '127.0.0.1', '--port', port] };
  }
  return {
    command: input.bin,
    args: ['-m', input.gguf, '--mmproj', input.mmproj, '--host', '127.0.0.1', '--port', port]
  };
}
