import type { PresetKey, VoicePreset } from "../data/apsaraCatalog.ts";

export const VOXCPM2_KHMER_REPO_URL =
  "https://github.com/chomroeun123/voxcpm2-khmer-tts-.git";
export const VOXCPM2_KHMER_REPO_SLUG = "chomroeun123/voxcpm2-khmer-tts-";
export const VOXCPM2_KHMER_RAW_BASE =
  "https://raw.githubusercontent.com/chomroeun123/voxcpm2-khmer-tts-/main";

export const VOXCPM2_KHMER_DEFAULT_MODEL = "openbmb/VoxCPM2";
export const VOXCPM2_KHMER_MODELS = [
  {
    id: "openbmb/VoxCPM2",
    label: "openbmb/VoxCPM2 (Base 48kHz · Multilingual + Voice Clone)",
  },
  {
    id: "ravuthz/VoxCPM2-khmer",
    label: "ravuthz/VoxCPM2-khmer (Khmer Fine-Tune Model)",
  },
] as const;

export type VoxCpm2ModelId = (typeof VOXCPM2_KHMER_MODELS)[number]["id"];

export const VOXCPM2_KHMER_REPO_FILES = [
  "README.md",
  "resources/voice_presets.json",
  "scripts/khmer_tts.py",
  "scripts/video_pipeline.py",
  "scripts/install_voxcpm2.ps1",
  "examples/sample_storyboard.json",
  "references/low_vram_gguf_guide.md",
] as const;

export type VoxCpm2RepoFilePath = (typeof VOXCPM2_KHMER_REPO_FILES)[number];

export interface VoxCpm2KhmerPresetEntry {
  style?: string;
  cfg_value?: number;
  inference_timesteps?: number;
  sentence_pause_ms?: number;
}

export interface VoxCpm2ScriptMeta {
  defaultModel: string;
  maxChars: number;
  sentencePauseMs: number;
  supportsVoiceDesign: boolean;
  supportsZeroShotClone: boolean;
  supportsContinuationClone: boolean;
}

export interface VoxCpm2KhmerSyncStatus {
  connected: boolean;
  standalone: boolean;
  repoUrl: string;
  repoSlug: string;
  rawBaseUrl: string;
  syncMethod: "git-clone" | "git-pull" | "raw-github" | "bundled-fallback";
  commitSha: string | null;
  syncedAt: string;
  localDir: string;
  syncedFiles: string[];
  presets: Record<string, VoxCpm2KhmerPresetEntry>;
  scriptMeta: VoxCpm2ScriptMeta;
  localPythonReady: boolean;
  localPythonPath: string | null;
  localBridgeReady: boolean;
  remoteSpaceUrl: string;
  khmerSpaceUrl: string;
  error?: string;
}

export const DEFAULT_VOXCPM2_KHMER_PRESETS: Record<
  "news_anchor" | "storyteller" | "short_reel" | "teacher",
  Required<Omit<VoxCpm2KhmerPresetEntry, "sentence_pause_ms">>
> = {
  news_anchor: {
    style:
      "Clear, confident, articulate broadcast narrator, medium-steady pace, neutral studio tone",
    cfg_value: 2.0,
    inference_timesteps: 10,
  },
  storyteller: {
    style:
      "Warm, expressive, gentle storytelling voice, natural pauses, engaging tone",
    cfg_value: 2.2,
    inference_timesteps: 12,
  },
  short_reel: {
    style:
      "Energetic, youthful, crisp social media presenter, slightly faster upbeat pace",
    cfg_value: 2.0,
    inference_timesteps: 10,
  },
  teacher: {
    style:
      "Calm, patient, encouraging educator voice, clear pronunciation, measured pace",
    cfg_value: 2.0,
    inference_timesteps: 10,
  },
};

export function sanitizeVoxCpm2RepoFilePath(
  input: unknown
): VoxCpm2RepoFilePath | null {
  if (typeof input !== "string") return null;
  const cleaned = input.trim().replace(/^\/+/, "").replace(/\\/g, "/");
  if (!cleaned || cleaned.includes("..")) return null;
  return (VOXCPM2_KHMER_REPO_FILES as readonly string[]).includes(cleaned)
    ? (cleaned as VoxCpm2RepoFilePath)
    : null;
}

export function buildVoxCpm2RawFileUrl(relPath: VoxCpm2RepoFilePath): string {
  return `${VOXCPM2_KHMER_RAW_BASE}/${relPath}`;
}

export function isSupportedVoxCpm2Model(modelId: unknown): modelId is VoxCpm2ModelId {
  return (
    typeof modelId === "string" &&
    VOXCPM2_KHMER_MODELS.some((m) => m.id === modelId.trim())
  );
}

/**
 * Exact TypeScript port of `split_khmer_sentences()` from
 * chomroeun123/voxcpm2-khmer-tts-/scripts/khmer_tts.py.
 * Splits Khmer/multilingual text into natural chunks on sentence boundaries (`។`, `៕`, `?`, `!`, `;`, `\n`, `...`).
 */
export function splitKhmerSentences(text: string, maxChars = 180): string[] {
  const cleaned = String(text || "").replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];

  const limit = Math.max(40, Math.min(400, Math.round(maxChars) || 180));
  const rawParts: string[] = [];
  const boundaryRe = /\.{3,}|(?<=[។៕?!;\n])/g;
  let lastIdx = 0;
  for (const match of cleaned.matchAll(boundaryRe)) {
    const endIdx = (match.index ?? 0) + match[0].length;
    const part = cleaned.slice(lastIdx, endIdx).trim();
    if (part) rawParts.push(part);
    lastIdx = endIdx;
  }
  const tail = cleaned.slice(lastIdx).trim();
  if (tail) rawParts.push(tail);

  const chunks: string[] = [];
  let buffer = "";

  for (const part of rawParts) {
    if (!part) continue;
    if (part.length > limit) {
      if (buffer) {
        chunks.push(buffer);
        buffer = "";
      }
      const tokens = part.split(/([\s\u200b]+)/);
      let sub = "";
      for (const token of tokens) {
        if (sub.length + token.length <= limit) {
          sub += token;
        } else {
          if (sub.trim()) chunks.push(sub.trim());
          sub = token.trim();
          while (sub.length > limit) {
            chunks.push(sub.slice(0, limit));
            sub = sub.slice(limit);
          }
        }
      }
      if (sub.trim()) chunks.push(sub.trim());
      continue;
    }

    const candidate = buffer ? `${buffer} ${part}`.trim() : part;
    if (candidate.length <= limit) {
      buffer = candidate;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = part;
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

/**
 * Exact port of `build_prompt_text()` from scripts/khmer_tts.py:
 * Prepends VoxCPM2 natural-language voice design tag `({style}) {text}`.
 */
export function buildVoxCpm2PromptText(
  text: string,
  style?: string | null
): string {
  const cleanText = String(text || "").trim();
  if (!cleanText) return "";
  const cleanStyle = typeof style === "string" ? style.trim() : "";
  if (cleanStyle && !cleanText.startsWith("(")) {
    return `(${cleanStyle}) ${cleanText}`;
  }
  return cleanText;
}

/**
 * Exact port of `resolve_style_params()` from scripts/khmer_tts.py:
 * Merges synced resources/voice_presets.json defaults with explicit overrides.
 */
export function resolveVoxCpm2StyleParams(
  presets: Record<string, VoxCpm2KhmerPresetEntry> | undefined,
  presetName?: string | null,
  styleOverride?: string | null,
  cfgOverride?: number | null,
  stepsOverride?: number | null
): {
  style: string | null;
  cfgValue: number;
  inferenceTimesteps: number;
} {
  const sourcePresets: Record<string, VoxCpm2KhmerPresetEntry> =
    presets && Object.keys(presets).length > 0
      ? presets
      : DEFAULT_VOXCPM2_KHMER_PRESETS;
  const preset = (presetName && sourcePresets[presetName]) || {};

  const style =
    typeof styleOverride === "string" && styleOverride.trim()
      ? styleOverride.trim()
      : typeof preset.style === "string" && preset.style.trim()
      ? preset.style.trim()
      : null;

  const rawCfg =
    typeof cfgOverride === "number" && Number.isFinite(cfgOverride)
      ? cfgOverride
      : typeof preset.cfg_value === "number" && Number.isFinite(preset.cfg_value)
      ? preset.cfg_value
      : 2.0;

  const rawSteps =
    typeof stepsOverride === "number" && Number.isFinite(stepsOverride)
      ? stepsOverride
      : typeof preset.inference_timesteps === "number" &&
        Number.isFinite(preset.inference_timesteps)
      ? preset.inference_timesteps
      : 10;

  return {
    style,
    cfgValue: Math.min(3.0, Math.max(1.0, Number(rawCfg.toFixed(2)))),
    inferenceTimesteps: Math.min(30, Math.max(4, Math.round(rawSteps))),
  };
}

export function mergeVoxCpm2KhmerPresets(
  basePresets: Record<PresetKey, VoicePreset>,
  remotePresets?: Record<string, VoxCpm2KhmerPresetEntry>
): Record<PresetKey, VoicePreset> {
  if (!remotePresets || typeof remotePresets !== "object") {
    return basePresets;
  }
  const merged = { ...basePresets };
  for (const key of Object.keys(merged) as PresetKey[]) {
    const entry = remotePresets[key];
    if (!entry || typeof entry !== "object") continue;
    merged[key] = {
      ...merged[key],
      ...(typeof entry.style === "string" && entry.style.trim()
        ? { style: entry.style.trim() }
        : {}),
      ...(typeof entry.cfg_value === "number" && Number.isFinite(entry.cfg_value)
        ? { cfg_value: entry.cfg_value }
        : {}),
      ...(typeof entry.inference_timesteps === "number" &&
      Number.isFinite(entry.inference_timesteps)
        ? { inference_timesteps: entry.inference_timesteps }
        : {}),
      ...(typeof entry.sentence_pause_ms === "number" &&
      Number.isFinite(entry.sentence_pause_ms)
        ? { sentence_pause_ms: entry.sentence_pause_ms }
        : {}),
    };
  }
  return merged;
}

export function parseVoxCpm2KhmerScriptMeta(pySource: string): VoxCpm2ScriptMeta {
  const src = String(pySource || "");
  const modelMatch = src.match(/DEFAULT_MODEL\s*=\s*["']([^"']+)["']/);
  const maxCharsMatch = src.match(/--max-chars[^)]*default\s*=\s*(\d+)/);
  const pauseMatch = src.match(/--sentence-pause-ms[^)]*default\s*=\s*(\d+)/);

  return {
    defaultModel: modelMatch?.[1] || VOXCPM2_KHMER_DEFAULT_MODEL,
    maxChars: maxCharsMatch ? Number(maxCharsMatch[1]) || 180 : 180,
    sentencePauseMs: pauseMatch ? Number(pauseMatch[1]) || 180 : 180,
    supportsVoiceDesign: /--style|build_prompt_text/.test(src),
    supportsZeroShotClone: /--reference-wav|reference_wav_path/.test(src),
    supportsContinuationClone: /--prompt-wav|prompt_wav_path/.test(src),
  };
}

/**
 * Concatenates multiple 16-bit PCM WAV buffers (produced per Khmer sentence chunk)
 * with `pauseMs` silence between chunks, matching scripts/khmer_tts.py.
 */
export function concatenateWavBuffersWithPause(
  wavBuffers: Buffer[],
  pauseMs = 180
): Buffer {
  const valid = wavBuffers.filter(
    (b) => Buffer.isBuffer(b) && b.length > 44 && b.toString("ascii", 0, 4) === "RIFF"
  );
  if (valid.length === 0) {
    throw new Error("No valid WAV chunks to concatenate.");
  }
  if (valid.length === 1) {
    return valid[0];
  }

  let sampleRate = 48000;
  let numChannels = 1;
  let bitsPerSample = 16;

  const extractPcm = (
    buf: Buffer
  ): { pcm: Buffer; sr: number; ch: number; bps: number } => {
    let sr = 48000;
    let ch = 1;
    let bps = 16;
    let dataStart = 44;
    let dataLen = Math.max(0, buf.length - 44);
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const id = buf.toString("ascii", offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      const payload = offset + 8;
      if (id === "fmt " && payload + 16 <= buf.length) {
        ch = buf.readUInt16LE(payload + 2) || 1;
        sr = buf.readUInt32LE(payload + 4) || 48000;
        bps = buf.readUInt16LE(payload + 14) || 16;
      } else if (id === "data") {
        dataStart = payload;
        dataLen = Math.min(size, Math.max(0, buf.length - payload));
        break;
      }
      offset = payload + size + (size % 2);
    }
    return {
      pcm: buf.subarray(dataStart, dataStart + dataLen),
      sr,
      ch,
      bps,
    };
  };

  const extracted = valid.map(extractPcm);
  sampleRate = extracted[0].sr;
  numChannels = extracted[0].ch;
  bitsPerSample = extracted[0].bps;

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameBytes = numChannels * bytesPerSample;
  const pauseFrames =
    pauseMs > 0 ? Math.round(sampleRate * (pauseMs / 1000)) : 0;
  const silenceBuf =
    pauseFrames > 0 ? Buffer.alloc(pauseFrames * frameBytes, 0) : Buffer.alloc(0);

  const parts: Buffer[] = [];
  let totalPcmBytes = 0;
  for (let i = 0; i < extracted.length; i++) {
    parts.push(extracted[i].pcm);
    totalPcmBytes += extracted[i].pcm.length;
    if (i < extracted.length - 1 && silenceBuf.length > 0) {
      parts.push(silenceBuf);
      totalPcmBytes += silenceBuf.length;
    }
  }

  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + totalPcmBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * frameBytes, 28);
  header.writeUInt16LE(frameBytes, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(totalPcmBytes, 40);

  return Buffer.concat([header, ...parts]);
}
