import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { env, pipeline, Tensor } from "@huggingface/transformers";
import { sanitizeTranscriptText } from "../utils/nonVideoTextFilter.ts";

const execFileAsync = promisify(execFile);

// Store downloaded ONNX weights in /tmp so node_modules stays clean
env.cacheDir = path.join(os.tmpdir(), "apsaradub-hf-cache");
env.allowLocalModels = true;

export type SttLanguage = "auto" | "km" | "zh" | "en" | "th" | "vi" | "ja" | "ko";
export type SttModelMode = "fast" | "balanced" | "accurate" | "khmer";
export type SttTranslateTarget = "none" | "km" | "en" | "zh";

export interface SttSpeakerInfo {
  id: string;
  name: string;
  color: string;
  gender: "female" | "male";
  ageGroup: "child" | "teen" | "adult" | "senior";
}

export interface SttSegment {
  id: string;
  startSec: number;
  endSec: number;
  speakerId: string;
  speakerName: string;
  speakerColor: string;
  speakerGender: "female" | "male";
  speakerAgeGroup: "child" | "teen" | "adult" | "senior";
  text: string;
  translatedText?: string;
}

export interface SttTranscriptionResult {
  segments: SttSegment[];
  speakers: SttSpeakerInfo[];
  durationSec: number;
  modelUsed: string;
  languageUsed: string;
  waveformPeaks: number[];
  peaksPerSec: number;
}

const SPEAKER_COLORS = [
  "#f59e0b",
  "#38bdf8",
  "#10b981",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const whisperPipelineCache = new Map<string, Promise<any>>();

// Serialize ONNX Runtime Whisper inference calls so parallel Studio chunks never contend/crash
let whisperMutexTail: Promise<void> = Promise.resolve();
async function runWithWhisperMutex<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = whisperMutexTail;
  whisperMutexTail = prev.then(() => gate, () => gate);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getWhisperPipeline(modelId: string): Promise<any> {
  const existing = whisperPipelineCache.get(modelId);
  if (existing) return existing;

  const loader = pipeline("automatic-speech-recognition", modelId, {
    dtype: "q8",
    session_options: {
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
    },
  }).catch((err) => {
    whisperPipelineCache.delete(modelId);
    throw err;
  });

  whisperPipelineCache.set(modelId, loader);
  return loader;
}

export function resolveWhisperModelId(
  language: SttLanguage,
  modelMode: SttModelMode
): string {
  if (language === "km" || modelMode === "khmer") {
    return "uddompang/whisper-small-khmer-v2-onnx";
  }
  if (modelMode === "accurate") {
    return "Xenova/whisper-small";
  }
  if (modelMode === "fast") {
    return "Xenova/whisper-tiny";
  }
  return "Xenova/whisper-base";
}

export function computeWaveformPeaksFromPcm(
  pcm: Float32Array,
  sampleRate = 16000,
  peaksPerSec = 35
): number[] {
  const durationSec = pcm.length / sampleRate;
  const totalPeaks = Math.max(40, Math.ceil(durationSec * peaksPerSec));
  const samplesPerPeak = Math.max(1, Math.floor(pcm.length / totalPeaks));
  const peaks = new Array<number>(totalPeaks);
  const stride = Math.max(1, Math.floor(samplesPerPeak / 16));
  for (let i = 0; i < totalPeaks; i++) {
    const start = i * samplesPerPeak;
    const end = Math.min(pcm.length, start + samplesPerPeak);
    let maxVal = 0;
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(pcm[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks[i] = Math.min(1, Math.max(0.02, Number(maxVal.toFixed(3))));
  }
  return peaks;
}

export async function decodeMediaBufferTo16kPcm(
  inputBuffer: Buffer,
  extHint = ".wav",
  trimStartSec?: number,
  trimEndSec?: number
): Promise<{ pcm: Float32Array; durationSec: number; waveformPeaks: number[]; peaksPerSec: number }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-stt-"));
  const safeExt = extHint.startsWith(".") ? extHint : `.${extHint}`;
  const inPath = path.join(tmpDir, `input${safeExt || ".wav"}`);
  const outPath = path.join(tmpDir, "audio16k.f32");

  try {
    fs.writeFileSync(inPath, inputBuffer);
    const baseArgs: string[] = ["-y"];
    if (typeof trimStartSec === "number" && Number.isFinite(trimStartSec) && trimStartSec > 0) {
      baseArgs.push("-ss", trimStartSec.toFixed(3));
    }
    if (
      typeof trimEndSec === "number" &&
      Number.isFinite(trimEndSec) &&
      trimEndSec > (trimStartSec || 0) + 0.2
    ) {
      baseArgs.push("-to", trimEndSec.toFixed(3));
    }
    baseArgs.push("-i", inPath, "-vn");

    const filteredArgs = [
      ...baseArgs,
      "-af",
      "highpass=f=85,lowpass=f=7600,loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ar",
      "16000",
      "-ac",
      "1",
      "-f",
      "f32le",
      "-acodec",
      "pcm_f32le",
      outPath,
    ];
    try {
      await execFileAsync("ffmpeg", filteredArgs, { timeout: 60000 });
    } catch {
      await execFileAsync(
        "ffmpeg",
        [
          ...baseArgs,
          "-ar",
          "16000",
          "-ac",
          "1",
          "-f",
          "f32le",
          "-acodec",
          "pcm_f32le",
          outPath,
        ],
        { timeout: 60000 }
      );
    }
    const rawPcm = fs.readFileSync(outPath);
    const sampleCount = Math.floor(rawPcm.byteLength / 4);
    const pcm = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      pcm[i] = rawPcm.readFloatLE(i * 4);
    }
    const durationSec = Number((pcm.length / 16000).toFixed(2));
    const peaksPerSec = 35;
    const waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, peaksPerSec);
    return { pcm, durationSec, waveformPeaks, peaksPerSec };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export async function decodeMediaBufferToWavPreview(
  inputBuffer: Buffer,
  extHint = ".mp4"
): Promise<{ wavBuffer: Buffer; pcm: Float32Array; durationSec: number; waveformPeaks: number[]; peaksPerSec: number }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-stt-prev-"));
  const safeExt = extHint.startsWith(".") ? extHint : `.${extHint}`;
  const inPath = path.join(tmpDir, `input${safeExt || ".mp4"}`);
  const wavPath = path.join(tmpDir, "preview.wav");
  const f32Path = path.join(tmpDir, "audio16k.f32");

  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-vn", "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", wavPath],
      { timeout: 60000 }
    );
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", wavPath, "-ar", "16000", "-ac", "1", "-f", "f32le", "-acodec", "pcm_f32le", f32Path],
      { timeout: 45000 }
    );
    const wavBuffer = fs.readFileSync(wavPath);
    const rawPcm = fs.readFileSync(f32Path);
    const sampleCount = Math.floor(rawPcm.byteLength / 4);
    const pcm = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      pcm[i] = rawPcm.readFloatLE(i * 4);
    }
    const durationSec = Number((pcm.length / 16000).toFixed(2));
    const peaksPerSec = 35;
    const waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, peaksPerSec);
    return { wavBuffer, pcm, durationSec, waveformPeaks, peaksPerSec };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export interface RawVadWindow {
  startSec: number;
  endSec: number;
  rms: number;
  medianPitchHz: number;
  zcr: number;
  lowBandRatio: number;
  spectralCentroidHz?: number;
  pitchJitterRatio?: number;
  speechCadence?: number;
}

function estimateFramePitchHz(
  pcm: Float32Array,
  startIdx: number,
  frameLen: number,
  sampleRate = 16000
): number {
  const minLag = Math.floor(sampleRate / 340); // ~340 Hz upper F0
  const maxLag = Math.min(Math.floor(frameLen / 2), Math.floor(sampleRate / 72)); // ~72 Hz lower F0
  let energy = 0;
  for (let i = 0; i < frameLen; i++) {
    const v = pcm[startIdx + i] || 0;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / frameLen);
  if (rms < 0.012) return 0;

  const corrs = new Float32Array(maxLag + 1);
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let denA = 0;
    let denB = 0;
    const limit = frameLen - lag;
    for (let i = 0; i < limit; i += 2) {
      const a = pcm[startIdx + i];
      const b = pcm[startIdx + i + lag];
      num += a * b;
      denA += a * a;
      denB += b * b;
    }
    const denom = Math.sqrt(denA * denB);
    if (denom > 1e-8) {
      const corr = num / denom;
      corrs[lag] = corr;
      if (corr > bestCorr) {
        bestCorr = corr;
      }
    }
  }
  if (bestCorr < 0.45) return 0;

  // Prefer the shortest-lag (fundamental) local peak within 92% of bestCorr to prevent octave-halving errors
  const peakCutoff = Math.max(0.45, bestCorr * 0.92);
  let bestLag = 0;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const c = corrs[lag];
    if (c >= peakCutoff && c >= corrs[lag - 1] && c >= corrs[lag + 1]) {
      bestLag = lag;
      break;
    }
  }
  if (bestLag <= 0) {
    let maxIdx = minLag;
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (corrs[lag] > corrs[maxIdx]) maxIdx = lag;
    }
    bestLag = maxIdx;
  }
  if (bestLag <= 0) return 0;
  return sampleRate / bestLag;
}

function computeSpectralCentroidHz(
  pcm: Float32Array,
  startIdx: number,
  frameLen: number,
  sampleRate = 16000
): number {
  const N = 256;
  if (startIdx + N > pcm.length || frameLen < N) return 0;
  // Compact real-input DFT over speech band (80..5500 Hz) using precomputed step
  const maxBin = Math.min(N >> 1, Math.floor((5500 * N) / sampleRate));
  const minBin = Math.max(2, Math.floor((80 * N) / sampleRate));
  const binHz = sampleRate / N;
  let num = 0;
  let den = 0;
  for (let k = minBin; k <= maxBin; k++) {
    const w = (2 * Math.PI * k) / N;
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (N - 1)));
      const s = pcm[startIdx + n] * hann;
      re += s * Math.cos(w * n);
      im -= s * Math.sin(w * n);
    }
    const power = re * re + im * im;
    num += k * binHz * power;
    den += power;
  }
  return den > 1e-10 ? Math.round(num / den) : 0;
}

function analyzeAcousticFeatures(
  pcm: Float32Array,
  startSec: number,
  endSec: number,
  sampleRate = 16000
): {
  rms: number;
  medianPitchHz: number;
  zcr: number;
  lowBandRatio: number;
  spectralCentroidHz: number;
  pitchJitterRatio: number;
  speechCadence: number;
} {
  const s = Math.max(0, Math.floor(startSec * sampleRate));
  const e = Math.min(pcm.length, Math.floor(endSec * sampleRate));
  const len = e - s;
  if (len <= 160) {
    return {
      rms: 0,
      medianPitchHz: 0,
      zcr: 0,
      lowBandRatio: 0.5,
      spectralCentroidHz: 0,
      pitchJitterRatio: 0,
      speechCadence: 0,
    };
  }

  let sumSq = 0;
  let crossings = 0;
  let lowSumSq = 0;
  let lowAcc = 0;
  let lowCount = 0;
  const blockLen = 8; // 8-sample moving avg (~2kHz cutoff / low-frequency emphasis at 16kHz)

  for (let i = s; i < e; i++) {
    const v = pcm[i];
    sumSq += v * v;
    if (i > s && ((pcm[i - 1] >= 0 && v < 0) || (pcm[i - 1] < 0 && v >= 0))) {
      crossings++;
    }
    lowAcc += v;
    lowCount++;
    if (lowCount === blockLen) {
      const avg = lowAcc / blockLen;
      lowSumSq += avg * avg * blockLen;
      lowAcc = 0;
      lowCount = 0;
    }
  }
  const rms = Math.sqrt(sumSq / len);
  const zcr = crossings / len;
  const lowBandRatio = sumSq > 1e-10 ? Math.min(1, lowSumSq / sumSq) : 0.5;

  const frameLen = 640; // 40ms at 16kHz
  const hop = 480; // 30ms
  const rawPitches: number[] = [];
  const centroids: number[] = [];
  const frameRmsList: number[] = [];

  for (let pos = s; pos + frameLen <= e && frameRmsList.length < 60; pos += hop) {
    let fSq = 0;
    for (let k = 0; k < frameLen; k++) {
      const val = pcm[pos + k];
      fSq += val * val;
    }
    const fRms = Math.sqrt(fSq / frameLen);
    frameRmsList.push(fRms);

    if (rawPitches.length < 40) {
      const f0 = estimateFramePitchHz(pcm, pos, frameLen, sampleRate);
      if (f0 > 0) {
        rawPitches.push(f0);
        if (centroids.length < 8) {
          const c = computeSpectralCentroidHz(pcm, pos, frameLen, sampleRate);
          if (c > 0) centroids.push(c);
        }
      }
    }
  }

  // Chronological pitch jitter (frame-to-frame F0 perturbation ignoring octave jumps)
  let jitterSum = 0;
  let jitterCount = 0;
  for (let i = 1; i < rawPitches.length; i++) {
    const prev = rawPitches[i - 1];
    const curr = rawPitches[i];
    const rel = Math.abs(curr - prev) / Math.max(40, (curr + prev) * 0.5);
    if (rel < 0.35) {
      jitterSum += rel;
      jitterCount++;
    }
  }
  const pitchJitterRatio =
    jitterCount >= 2 ? Number((jitterSum / jitterCount).toFixed(4)) : 0;

  const sortedPitches = [...rawPitches].sort((a, b) => a - b);
  const medianPitchHz =
    sortedPitches.length > 0
      ? sortedPitches[Math.floor(sortedPitches.length / 2)]
      : 0;

  const spectralCentroidHz =
    centroids.length > 0
      ? Math.round(centroids.reduce((a, b) => a + b, 0) / centroids.length)
      : 0;

  // Syllable cadence (amplitude peaks per active second)
  let peaks = 0;
  const peakGate = Math.max(0.014, rms * 0.45);
  for (let i = 1; i < frameRmsList.length - 1; i++) {
    if (
      frameRmsList[i] > peakGate &&
      frameRmsList[i] > frameRmsList[i - 1] &&
      frameRmsList[i] >= frameRmsList[i + 1]
    ) {
      peaks++;
      i += 1;
    }
  }
  const activeFrames = frameRmsList.filter((r) => r >= peakGate * 0.55).length;
  const activeSec = (activeFrames * hop) / sampleRate;
  const speechCadence =
    activeSec >= 0.45 ? Number((peaks / activeSec).toFixed(2)) : 0;

  return {
    rms,
    medianPitchHz,
    zcr,
    lowBandRatio,
    spectralCentroidHz,
    pitchJitterRatio,
    speechCadence,
  };
}

export function extractPcmWindowFromWavBuffer(
  wavBuf: Buffer,
  startSec: number,
  endSec: number
): { pcm: Float32Array; sampleRate: number } | null {
  if (!wavBuf || wavBuf.length < 44) return null;
  if (wavBuf.toString("ascii", 0, 4) !== "RIFF") return null;

  let offset = 12;
  let sampleRate = 16000;
  let channels = 1;
  let bitsPerSample = 16;
  let audioFormat = 1;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt " && bodyStart + 16 <= wavBuf.length) {
      audioFormat = wavBuf.readUInt16LE(bodyStart);
      channels = Math.max(1, wavBuf.readUInt16LE(bodyStart + 2));
      sampleRate = Math.max(8000, wavBuf.readUInt32LE(bodyStart + 4));
      bitsPerSample = wavBuf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, Math.max(0, wavBuf.length - bodyStart));
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0 || (audioFormat !== 1 && audioFormat !== 3)) {
    return null;
  }

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const blockAlign = bytesPerSample * channels;
  const totalFrames = Math.floor(dataSize / blockAlign);
  if (totalFrames <= 0) return null;

  const sFrame = Math.max(0, Math.floor(startSec * sampleRate));
  const eFrame = Math.min(totalFrames, Math.ceil(endSec * sampleRate));
  const count = eFrame - sFrame;
  if (count <= 0) return null;

  const pcm = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const framePos = dataOffset + (sFrame + i) * blockAlign;
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const samplePos = framePos + ch * bytesPerSample;
      if (samplePos + bytesPerSample > wavBuf.length) break;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += wavBuf.readFloatLE(samplePos);
      } else if (bitsPerSample === 16) {
        sum += wavBuf.readInt16LE(samplePos) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = wavBuf[samplePos];
        const b1 = wavBuf[samplePos + 1];
        const b2 = wavBuf[samplePos + 2];
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        sum += val / 8388608;
      } else if (bitsPerSample === 32) {
        sum += wavBuf.readInt32LE(samplePos) / 2147483648;
      } else if (bitsPerSample === 8) {
        sum += (wavBuf[samplePos] - 128) / 128;
      }
    }
    pcm[i] = sum / channels;
  }
  return { pcm, sampleRate };
}

export function inferAcousticSpeakerTraits(w: RawVadWindow): {
  gender: "female" | "male";
  ageGroup: SttSpeakerInfo["ageGroup"];
  confidence: number;
} {
  const f0 = w.medianPitchHz || 0;
  const lowBand = typeof w.lowBandRatio === "number" ? w.lowBandRatio : 0.55;
  const zcr = typeof w.zcr === "number" ? w.zcr : 0.06;
  const centroid = typeof w.spectralCentroidHz === "number" ? w.spectralCentroidHz : 0;
  const jitter = typeof w.pitchJitterRatio === "number" ? w.pitchJitterRatio : 0;
  const cadence = typeof w.speechCadence === "number" ? w.speechCadence : 0;

  if (f0 <= 0) {
    const isMale = lowBand >= 0.72 && zcr < 0.085;
    return {
      gender: isMale ? "male" : "female",
      ageGroup: "adult",
      confidence: 0.35,
    };
  }

  // 1. Children (< 12y): clear high F0 (>= 268 Hz, or 248-267 Hz with bright timbre & thin low-band)
  if (
    f0 >= 268 ||
    (f0 >= 248 && lowBand <= 0.62 && (centroid >= 520 || zcr >= 0.085))
  ) {
    // Distinguish young boys vs young girls via spectral brightness & lower formant warmth
    const childMaleBias =
      f0 < 285 &&
      lowBand >= 0.56 &&
      (centroid === 0 || centroid < 525) &&
      zcr < 0.095;
    return {
      gender: childMaleBias ? "male" : "female",
      ageGroup: "child",
      confidence: f0 >= 285 ? 0.9 : 0.72,
    };
  }

  // 2. Senior Female check BEFORE naive adult-male F0 cutoff:
  //    Elderly women frequently have vocal-fold thickening lowering F0 (142–182 Hz)
  //    while showing vocal tremor/jitter or weathered cadence without deep male chest resonance.
  const seniorTremorOrSlow = jitter >= 0.055 || (cadence > 0 && cadence <= 5.6);
  if (f0 >= 142 && f0 <= 182 && seniorTremorOrSlow && lowBand < 0.70) {
    return { gender: "female", ageGroup: "senior", confidence: 0.78 };
  }
  if (
    f0 > 182 &&
    f0 <= 218 &&
    (jitter >= 0.06 ||
      (cadence > 0 && cadence <= 5.4 && (centroid === 0 || centroid <= 430)))
  ) {
    return { gender: "female", ageGroup: "senior", confidence: 0.75 };
  }

  // 3. Senior Male: very low bass F0 (< 106 Hz) OR male F0 with tremor/slow weathered cadence
  if (f0 < 106) {
    return {
      gender: "male",
      ageGroup: "senior",
      confidence: f0 < 98 ? 0.88 : 0.76,
    };
  }
  if (
    f0 < 162 &&
    (jitter >= 0.058 || (cadence > 0 && cadence <= 5.4 && lowBand >= 0.7))
  ) {
    return { gender: "male", ageGroup: "senior", confidence: 0.75 };
  }

  // 4. Teenager: high-pitch female teen (~242–267 Hz) or brisk adolescent male (~142–162 Hz lighter resonance)
  if (f0 >= 242 && (centroid >= 470 || lowBand < 0.58 || cadence >= 7.8)) {
    return { gender: "female", ageGroup: "teen", confidence: 0.72 };
  }
  if (
    f0 >= 140 &&
    f0 < 162 &&
    lowBand < 0.62 &&
    centroid >= 480 &&
    cadence >= 7.5
  ) {
    return { gender: "male", ageGroup: "teen", confidence: 0.68 };
  }

  // 5. Standard Adult Male vs Female
  let gender: "female" | "male";
  let confidence = 0.82;
  if (f0 < 162) {
    gender = "male";
    confidence = f0 < 145 ? 0.92 : 0.75;
  } else if (f0 > 184) {
    gender = "female";
    confidence = f0 > 195 ? 0.92 : 0.76;
  } else {
    gender = lowBand >= 0.72 && zcr < 0.12 ? "male" : "female";
    confidence = 0.6;
  }

  return { gender, ageGroup: "adult", confidence };
}

export function analyzeWavWindowAcoustics(
  wavBuf: Buffer,
  startSec: number,
  endSec: number
): {
  gender: "female" | "male";
  ageGroup: SttSpeakerInfo["ageGroup"];
  confidence: number;
  medianPitchHz: number;
  spectralCentroidHz: number;
  pitchJitterRatio: number;
  speechCadence: number;
} | null {
  const extracted = extractPcmWindowFromWavBuffer(wavBuf, startSec, endSec);
  if (!extracted || extracted.pcm.length < extracted.sampleRate * 0.35) return null;
  const feat = analyzeAcousticFeatures(
    extracted.pcm,
    0,
    extracted.pcm.length / extracted.sampleRate,
    extracted.sampleRate
  );
  if (feat.rms < 0.004 || feat.medianPitchHz <= 0) return null;
  const traits = inferAcousticSpeakerTraits({
    startSec,
    endSec,
    ...feat,
  });
  return {
    ...traits,
    medianPitchHz: feat.medianPitchHz,
    spectralCentroidHz: feat.spectralCentroidHz,
    pitchJitterRatio: feat.pitchJitterRatio,
    speechCadence: feat.speechCadence,
  };
}

function pitchSemitoneDistance(pitchA: number, pitchB: number): number {
  if (pitchA <= 0 || pitchB <= 0) return 0;
  return 12 * Math.abs(Math.log2(pitchA / pitchB));
}

export function detectVadWindows(
  pcm: Float32Array,
  sampleRate = 16000,
  options: { meticulous?: boolean } = {}
): RawVadWindow[] {
  const totalDur = pcm.length / sampleRate;
  if (totalDur < 0.25) return [];
  const meticulous = Boolean(options.meticulous);

  // Compute global RMS peak to adapt to quiet or loud recordings
  const frameSize = Math.floor(sampleRate * 0.04); // 40ms frames
  const frameCount = Math.floor(pcm.length / frameSize);
  const frameRms = new Float32Array(frameCount);
  let maxFrameRms = 0;
  for (let f = 0; f < frameCount; f++) {
    const base = f * frameSize;
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const v = pcm[base + i];
      sumSq += v * v;
    }
    const r = Math.sqrt(sumSq / frameSize);
    frameRms[f] = r;
    if (r > maxFrameRms) maxFrameRms = r;
  }

  if (maxFrameRms < (meticulous ? 0.0012 : 0.002)) {
    return [];
  }

  const threshold = meticulous
    ? Math.max(0.002, Math.min(0.015, maxFrameRms * 0.045))
    : Math.max(0.0035, Math.min(0.025, maxFrameRms * 0.08));
  const minSilenceFrames = 7; // ~280ms pause separates rapid speaker turns cleanly
  const maxSegFrames = Math.floor(12 / 0.04); // cap raw window at 12s
  const prePadFrames = meticulous ? 2 : 1;
  const postPadFrames = meticulous ? 3 : 2;

  const rawWindows: Array<{ startFrame: number; endFrame: number }> = [];
  let inSpeech = false;
  let segStart = 0;
  let silenceRun = 0;
  let lastActive = 0;

  for (let f = 0; f < frameCount; f++) {
    const active = frameRms[f] >= threshold;
    if (active) {
      if (!inSpeech) {
        inSpeech = true;
        segStart = Math.max(0, f - prePadFrames);
      }
      lastActive = f;
      silenceRun = 0;
      if (f - segStart >= maxSegFrames) {
        rawWindows.push({ startFrame: segStart, endFrame: Math.min(frameCount, f + 1) });
        inSpeech = false;
        silenceRun = 0;
      }
    } else if (inSpeech) {
      silenceRun++;
      if (silenceRun >= minSilenceFrames) {
        const endF = Math.min(frameCount, lastActive + postPadFrames);
        if ((endF - segStart) * 0.04 >= 0.32) {
          rawWindows.push({ startFrame: segStart, endFrame: endF });
        }
        inSpeech = false;
        silenceRun = 0;
      }
    }
  }
  if (inSpeech) {
    const endF = Math.min(frameCount, lastActive + postPadFrames);
    if ((endF - segStart) * 0.04 >= 0.32) {
      rawWindows.push({ startFrame: segStart, endFrame: endF });
    }
  }

  if (rawWindows.length === 0 && maxFrameRms >= 0.003) {
    rawWindows.push({ startFrame: 0, endFrame: frameCount });
  }

  // Sub-split long continuous windows (> 3.8s) if speaker pitch shifts sharply mid-window
  const speakerSplitWindows: Array<{ startFrame: number; endFrame: number }> = [];
  for (const w of rawWindows) {
    const durSec = (w.endFrame - w.startFrame) * 0.04;
    if (durSec < 3.8) {
      speakerSplitWindows.push(w);
      continue;
    }

    let splitAtFrame: number | null = null;
    const stepFrames = Math.floor(0.9 / 0.04); // ~0.9s probes
    const probePitches: Array<{ midFrame: number; pitch: number }> = [];
    for (
      let sf = w.startFrame;
      sf + stepFrames <= w.endFrame;
      sf += stepFrames
    ) {
      const f = analyzeAcousticFeatures(pcm, sf * 0.04, (sf + stepFrames) * 0.04, sampleRate);
      if (f.medianPitchHz > 0) {
        probePitches.push({ midFrame: sf + Math.floor(stepFrames / 2), pitch: f.medianPitchHz });
      }
    }

    for (let p = 1; p < probePitches.length; p++) {
      const semitones = pitchSemitoneDistance(probePitches[p - 1].pitch, probePitches[p].pitch);
      if (semitones >= 5.2) {
        // Find quietest frame between the two sub-window midpoints
        const lo = probePitches[p - 1].midFrame;
        const hi = probePitches[p].midFrame;
        let minF = lo;
        let minE = Infinity;
        for (let f = lo; f <= hi && f < frameCount; f++) {
          if (frameRms[f] < minE) {
            minE = frameRms[f];
            minF = f;
          }
        }
        if ((minF - w.startFrame) * 0.04 >= 0.8 && (w.endFrame - minF) * 0.04 >= 0.8) {
          splitAtFrame = minF;
          break;
        }
      }
    }

    if (splitAtFrame !== null) {
      speakerSplitWindows.push({ startFrame: w.startFrame, endFrame: splitAtFrame });
      speakerSplitWindows.push({ startFrame: splitAtFrame, endFrame: w.endFrame });
    } else {
      speakerSplitWindows.push(w);
    }
  }

  // Merge tiny same-speaker breath fragments ONLY when gap is brief AND pitch/ZCR match
  const windows: Array<{ startFrame: number; endFrame: number }> = [];
  for (const w of speakerSplitWindows) {
    const prev = windows[windows.length - 1];
    if (prev) {
      const gapSec = (w.startFrame - prev.endFrame) * 0.04;
      const mergedDurSec = (w.endFrame - prev.startFrame) * 0.04;
      const prevDurSec = (prev.endFrame - prev.startFrame) * 0.04;
      const curDurSec = (w.endFrame - w.startFrame) * 0.04;
      if (gapSec <= 0.34 && mergedDurSec <= 9 && (prevDurSec < 1.1 || curDurSec < 1.1)) {
        const fPrev = analyzeAcousticFeatures(pcm, prev.startFrame * 0.04, prev.endFrame * 0.04, sampleRate);
        const fCur = analyzeAcousticFeatures(pcm, w.startFrame * 0.04, w.endFrame * 0.04, sampleRate);
        const pitchCompatible =
          fPrev.medianPitchHz === 0 ||
          fCur.medianPitchHz === 0 ||
          pitchSemitoneDistance(fPrev.medianPitchHz, fCur.medianPitchHz) < 3.2;
        const zcrCompatible = Math.abs(fPrev.zcr - fCur.zcr) < 0.065;
        if (pitchCompatible && zcrCompatible) {
          prev.endFrame = w.endFrame;
          continue;
        }
      }
    }
    windows.push({ ...w });
  }

  return windows.map((w) => {
    const startSec = Number((w.startFrame * 0.04).toFixed(2));
    const endSec = Number(Math.min(totalDur, w.endFrame * 0.04).toFixed(2));
    const feat = analyzeAcousticFeatures(pcm, startSec, endSec, sampleRate);
    return { startSec, endSec, ...feat };
  });
}

function buildKhmerSpeakerName(
  gender: "female" | "male",
  ageGroup: SttSpeakerInfo["ageGroup"],
  idx: number,
  dramaNaming: boolean,
  roleCounter: Map<string, number>
): string {
  const khDigits = ["១", "២", "៣", "៤", "៥", "៦", "៧", "៨"];
  const baseLabel =
    ageGroup === "child"
      ? gender === "female"
        ? "ក្មេងស្រី"
        : "ក្មេងប្រុស"
      : ageGroup === "teen"
      ? gender === "female"
        ? "យុវតី"
        : "យុវជន"
      : ageGroup === "senior"
      ? gender === "female"
        ? "លោកយាយ"
        : "លោកតា"
      : dramaNaming
      ? gender === "female"
        ? "តួស្រី"
        : "តួប្រុស"
      : gender === "female"
      ? "តួអង្គស្រី"
      : "តួអង្គប្រុស";
  const count = (roleCounter.get(baseLabel) || 0) + 1;
  roleCounter.set(baseLabel, count);
  return `${baseLabel} ${khDigits[count - 1] || count || idx + 1}`;
}

export function clusterSpeakersFromWindows(
  windows: RawVadWindow[],
  diarize: boolean,
  dramaNaming = false
): {
  assignments: SttSpeakerInfo[];
  speakers: SttSpeakerInfo[];
} {
  if (!diarize || windows.length === 0) {
    const soloTraits =
      windows.length > 0
        ? inferAcousticSpeakerTraits(windows[0])
        : { gender: "female" as const, ageGroup: "adult" as const, confidence: 0.5 };
    const soloCounter = new Map<string, number>();
    const solo: SttSpeakerInfo = {
      id: "spk_1",
      name: buildKhmerSpeakerName(
        soloTraits.gender,
        soloTraits.ageGroup,
        0,
        dramaNaming,
        soloCounter
      ),
      color: SPEAKER_COLORS[0],
      gender: soloTraits.gender,
      ageGroup: soloTraits.ageGroup,
    };
    return {
      assignments: windows.map(() => solo),
      speakers: [solo],
    };
  }

  interface Cluster {
    info: SttSpeakerInfo;
    pitchSum: number;
    pitchCount: number;
    zcrSum: number;
    lowBandSum: number;
    count: number;
  }

  const clusters: Cluster[] = [];
  const assignments: SttSpeakerInfo[] = [];
  const roleCounter = new Map<string, number>();

  for (const w of windows) {
    let matched: Cluster | null = null;
    let bestScore = Infinity;
    const wTraits = inferAcousticSpeakerTraits(w);

    for (const cl of clusters) {
      const avgPitch = cl.pitchCount > 0 ? cl.pitchSum / cl.pitchCount : 0;
      const avgZcr = cl.zcrSum / cl.count;
      const avgLowBand = cl.lowBandSum / cl.count;

      let dist =
        Math.abs(w.zcr - avgZcr) * 32 +
        Math.abs(w.lowBandRatio - avgLowBand) * 4.5;
      if (w.medianPitchHz > 0 && avgPitch > 0) {
        const stDist = pitchSemitoneDistance(w.medianPitchHz, avgPitch);
        // Never merge voices separated by >= 4.8 semitones (~clear speaker/gender jump)
        if (stDist >= 4.8) continue;
        if (
          (w.medianPitchHz < 142 || w.medianPitchHz > 188) &&
          wTraits.gender !== cl.info.gender
        ) {
          continue;
        }
        // Keep distinct age tiers separate when pitch/timbre clearly diverges (e.g., child vs adult/senior)
        if (
          wTraits.ageGroup !== cl.info.ageGroup &&
          (wTraits.ageGroup === "child" ||
            cl.info.ageGroup === "child" ||
            wTraits.ageGroup === "senior" ||
            cl.info.ageGroup === "senior") &&
          stDist >= 2.8
        ) {
          continue;
        }
        dist += stDist * 1.15;
      } else {
        if (wTraits.gender !== cl.info.gender) continue;
      }

      if (dist < 7.2 && dist < bestScore) {
        bestScore = dist;
        matched = cl;
      }
    }

    if (!matched) {
      if (clusters.length >= 6) {
        let fallback = clusters[0];
        let minDist = Infinity;
        for (const cl of clusters) {
          const avgPitch = cl.pitchCount > 0 ? cl.pitchSum / cl.pitchCount : 160;
          const stDist =
            w.medianPitchHz > 0 && avgPitch > 0
              ? pitchSemitoneDistance(w.medianPitchHz, avgPitch)
              : Math.abs(w.lowBandRatio - cl.lowBandSum / cl.count) * 10;
          if (stDist < minDist) {
            minDist = stDist;
            fallback = cl;
          }
        }
        matched = fallback;
      } else {
        const idx = clusters.length;
        const info: SttSpeakerInfo = {
          id: `spk_${idx + 1}`,
          name: buildKhmerSpeakerName(
            wTraits.gender,
            wTraits.ageGroup,
            idx,
            dramaNaming,
            roleCounter
          ),
          color: SPEAKER_COLORS[idx % SPEAKER_COLORS.length],
          gender: wTraits.gender,
          ageGroup: wTraits.ageGroup,
        };
        matched = {
          info,
          pitchSum: 0,
          pitchCount: 0,
          zcrSum: 0,
          lowBandSum: 0,
          count: 0,
        };
        clusters.push(matched);
      }
    }

    if (w.medianPitchHz > 0) {
      matched.pitchSum += w.medianPitchHz;
      matched.pitchCount++;
    }
    matched.zcrSum += w.zcr;
    matched.lowBandSum += w.lowBandRatio;
    matched.count++;
    assignments.push(matched.info);
  }

  return {
    assignments,
    speakers: clusters.map((c) => c.info),
  };
}

function cleanWhisperTranscriptText(raw: string): string {
  return sanitizeTranscriptText(raw);
}

function segmentSafeUnits(text: string): string[] {
  if (/[\u1780-\u17FF]/.test(text)) {
    try {
      const IntlAny = Intl as unknown as {
        Segmenter?: new (
          locale?: string,
          opts?: { granularity: "word" | "grapheme" }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      };
      if (IntlAny.Segmenter) {
        return Array.from(
          new IntlAny.Segmenter("km", { granularity: "word" }).segment(text),
          (s) => s.segment
        );
      }
    } catch {
      // fallback below
    }
  }
  try {
    const IntlAny = Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        opts?: { granularity: "word" | "grapheme" }
      ) => { segment: (input: string) => Iterable<{ segment: string }> };
    };
    if (IntlAny.Segmenter) {
      return Array.from(
        new IntlAny.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
        (s) => s.segment
      );
    }
  } catch {
    // fallback below
  }
  return Array.from(text);
}

export function splitTextByWordsLimit(
  text: string,
  startSec: number,
  endSec: number,
  maxWordsPerLine: number
): Array<{ startSec: number; endSec: number; text: string }> {
  const clean = text.trim();
  if (!clean) return [];

  // Always split explicit multi-sentence output at sentence boundaries
  const sentenceParts = clean
    .replace(/([។៕。！？]+)/g, "$1\n")
    .replace(/([.!?]+)\s+/g, "$1\n")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const part of sentenceParts) {
    if (!maxWordsPerLine || maxWordsPerLine <= 0) {
      chunks.push(part);
      continue;
    }

    const isCjkOrKhmer = /[\u1780-\u17FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(part);
    if (!isCjkOrKhmer && /\s/.test(part)) {
      const words = part.split(/\s+/).filter(Boolean);
      if (words.length <= maxWordsPerLine) {
        chunks.push(part);
        continue;
      }
      for (let i = 0; i < words.length; i += maxWordsPerLine) {
        chunks.push(words.slice(i, i + maxWordsPerLine).join(" "));
      }
      continue;
    }

    const charCap = /[\u1780-\u17FF]/.test(part)
      ? Math.max(24, maxWordsPerLine * 5)
      : Math.max(12, maxWordsPerLine * 3);
    if (part.length <= charCap) {
      chunks.push(part);
      continue;
    }

    const units = segmentSafeUnits(part);
    let current = "";
    for (const unit of units) {
      if (!current) {
        current = unit.trimStart();
      } else if (current.length + unit.length <= charCap) {
        current += unit;
      } else {
        if (current.trim()) chunks.push(current.trim());
        current = unit.trimStart();
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }

  if (chunks.length <= 1) {
    return [{ startSec, endSec, text: chunks[0] || clean }];
  }

  const dur = Math.max(0.4, endSec - startSec);
  const totalChars = Math.max(1, chunks.reduce((s, c) => s + c.length, 0));
  let cursor = startSec;
  return chunks.map((chunk, idx) => {
    const share = (chunk.length / totalChars) * dur;
    const segStart = Number(cursor.toFixed(2));
    const segEnd =
      idx === chunks.length - 1
        ? Number(endSec.toFixed(2))
        : Number(Math.min(endSec, cursor + share).toFixed(2));
    cursor = segEnd;
    return { startSec: segStart, endSec: Math.max(segStart + 0.3, segEnd), text: chunk };
  });
}

const translationCache = new Map<string, string>();
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function mapGoogleLangCode(code: string): string {
  switch (code) {
    case "auto":
      return "auto";
    case "zh":
    case "zh-CN":
      return "zh-CN";
    case "zh-TW":
      return "zh-TW";
    case "km":
      return "km";
    case "en":
      return "en";
    case "th":
      return "th";
    case "vi":
      return "vi";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    case "tl":
    case "fil":
      return "tl";
    case "id":
      return "id";
    case "ms":
      return "ms";
    case "hi":
      return "hi";
    case "fr":
      return "fr";
    case "es":
      return "es";
    default:
      return "auto";
  }
}

function mapMyMemoryLang(code: string): string {
  switch (code) {
    case "zh":
    case "zh-CN":
      return "zh-CN";
    case "km":
      return "km";
    case "en":
      return "en";
    case "th":
      return "th";
    case "vi":
      return "vi";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    case "tl":
    case "fil":
      return "tl";
    case "id":
      return "id";
    case "ms":
      return "ms";
    case "hi":
      return "hi";
    case "fr":
      return "fr";
    case "es":
      return "es";
    default:
      return "en";
  }
}

export function detectTextLanguageHint(text: string): "km" | "zh" | "en" | "th" | "ja" | "ko" {
  if (/[\u1780-\u17FF]/.test(text)) return "km";
  if (/[\u3040-\u30FF]/.test(text)) return "ja";
  if (/[\uAC00-\uD7AF]/.test(text)) return "ko";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  if (/[\u0E00-\u0E7F]/.test(text)) return "th";
  return "en";
}

function cleanTranslatedOutput(raw: string, targetLang: string): string {
  let text = String(raw || "").trim();
  if (!text) return "";
  if (targetLang === "km") {
    text = text
      .replace(/[，、]/g, ", ")
      .replace(/[。]/g, "។ ")
      .replace(/[！]/g, "!")
      .replace(/[？]/g, "?")
      .replace(/[：]/g, "៖ ")
      .replace(/\s+([។ៗ៖!?])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
  } else {
    text = text.replace(/\s{2,}/g, " ").trim();
  }
  return text;
}

function parseClients5BatchResponse(json: unknown, expectedCount: number): string[] | null {
  if (!Array.isArray(json) || json.length !== expectedCount) return null;
  const results: string[] = [];
  for (const item of json) {
    if (typeof item === "string") {
      results.push(item.trim());
    } else if (Array.isArray(item) && typeof item[0] === "string") {
      results.push(item[0].trim());
    } else {
      return null;
    }
  }
  return results;
}

function prepareTextForTranslation(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (/[.!?。！？។]$/.test(clean)) return clean;
  if (/[\u4E00-\u9FFF\u3040-\u30FF]/.test(clean)) return `${clean}。`;
  if (/[\u1780-\u17FF]/.test(clean)) return `${clean}។`;
  return `${clean}.`;
}

async function translateBatchViaClients5(
  texts: string[],
  srcCode: string,
  dstCode: string
): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
    srcCode
  )}&tl=${encodeURIComponent(dstCode)}`;
  const prepared = texts.map(prepareTextForTranslation);
  const body = prepared.map((q) => `q=${encodeURIComponent(q)}`).join("&");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "User-Agent": BROWSER_UA,
      },
      body,
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const parsed = parseClients5BatchResponse(json, texts.length);
    if (!parsed) return null;
    return parsed.map((line, i) => cleanTranslatedOutput(line, dstCode) || texts[i]);
  } catch {
    return null;
  }
}

async function translateSingleViaGtx(
  clean: string,
  srcCode: string,
  dstCode: string
): Promise<string | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      srcCode
    )}&tl=${encodeURIComponent(dstCode)}&dt=t&q=${encodeURIComponent(clean.slice(0, 1800))}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown[];
    if (!Array.isArray(json) || !Array.isArray(json[0])) return null;
    const parts = (json[0] as unknown[])
      .map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
      .join("");
    const cleaned = cleanTranslatedOutput(parts, dstCode);
    return cleaned || null;
  } catch {
    return null;
  }
}

async function translateSingleViaMyMemory(
  clean: string,
  effectiveSrc: string,
  targetLang: string
): Promise<string | null> {
  try {
    const srcPair = mapMyMemoryLang(effectiveSrc);
    const dstPair = mapMyMemoryLang(targetLang);
    if (srcPair === dstPair) return clean;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      clean.slice(0, 480)
    )}&langpair=${encodeURIComponent(`${srcPair}|${dstPair}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      responseData?: { translatedText?: string };
    };
    const translated = String(json?.responseData?.translatedText || "").trim();
    if (!translated || /MYMEMORY WARNING/i.test(translated)) return null;
    return cleanTranslatedOutput(translated, targetLang);
  } catch {
    return null;
  }
}

function storeTranslationCache(cacheKey: string, value: string): void {
  if (!value) return;
  if (translationCache.size > 2000) {
    const first = translationCache.keys().next().value;
    if (first) translationCache.delete(first);
  }
  translationCache.set(cacheKey, value);
}

export async function translateSingleKeyless(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  const effectiveSrc =
    sourceLang === "auto" ? detectTextLanguageHint(clean) : sourceLang;
  if (effectiveSrc === targetLang) return clean;

  const srcGoogle = mapGoogleLangCode(sourceLang === "auto" ? "auto" : effectiveSrc);
  const dstGoogle = mapGoogleLangCode(targetLang);
  const cacheKey = `${srcGoogle}|${dstGoogle}|${clean}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  const viaClients5 = await translateBatchViaClients5([clean], srcGoogle, dstGoogle);
  if (viaClients5?.[0]) {
    storeTranslationCache(cacheKey, viaClients5[0]);
    return viaClients5[0];
  }

  const viaGtx = await translateSingleViaGtx(clean, srcGoogle, dstGoogle);
  if (viaGtx) {
    storeTranslationCache(cacheKey, viaGtx);
    return viaGtx;
  }

  const viaMm = await translateSingleViaMyMemory(clean, effectiveSrc, targetLang);
  if (viaMm) {
    storeTranslationCache(cacheKey, viaMm);
    return viaMm;
  }

  return clean;
}

export async function translateLinesKeylessBatch(
  items: Array<{ id: string; text: string }>,
  sourceLang = "auto",
  targetLang = "km"
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (items.length === 0) return out;

  const dstGoogle = mapGoogleLangCode(targetLang);
  const pending: Array<{ id: string; text: string; srcGoogle: string; cacheKey: string }> = [];

  for (const item of items) {
    const clean = item.text.trim();
    if (!clean) {
      out.set(item.id, "");
      continue;
    }
    const hint = sourceLang === "auto" ? detectTextLanguageHint(clean) : sourceLang;
    if (hint === targetLang) {
      out.set(item.id, clean);
      continue;
    }
    const srcGoogle = mapGoogleLangCode(sourceLang === "auto" ? "auto" : hint);
    const cacheKey = `${srcGoogle}|${dstGoogle}|${clean}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      out.set(item.id, cached);
      continue;
    }
    pending.push({ id: item.id, text: clean, srcGoogle, cacheKey });
  }

  if (pending.length === 0) return out;

  // Group into batches of up to 14 lines for multi-q clients5 Google Translate (single HTTP call per batch)
  const BATCH_SIZE = 14;
  const fallbackSingles: typeof pending = [];
  const srcForBatch = sourceLang === "auto" ? "auto" : mapGoogleLangCode(sourceLang);

  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const slice = pending.slice(i, i + BATCH_SIZE);
    const translatedSlice = await translateBatchViaClients5(
      slice.map((s) => s.text),
      srcForBatch,
      dstGoogle
    );
    if (translatedSlice && translatedSlice.length === slice.length) {
      for (let j = 0; j < slice.length; j++) {
        const val = translatedSlice[j] || slice[j].text;
        out.set(slice[j].id, val);
        storeTranslationCache(slice[j].cacheKey, val);
      }
    } else {
      fallbackSingles.push(...slice);
    }
  }

  if (fallbackSingles.length > 0) {
    let cursor = 0;
    const workers = Math.min(5, fallbackSingles.length);
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (cursor < fallbackSingles.length) {
          const entry = fallbackSingles[cursor++];
          const translated = await translateSingleKeyless(
            entry.text,
            sourceLang,
            targetLang
          );
          out.set(entry.id, translated);
        }
      })
    );
  }

  return out;
}

const DETECTABLE_LANG_CANDIDATES: Array<{
  token: string;
  mapped: Exclude<SttLanguage, "auto">;
}> = [
  { token: "<|zh|>", mapped: "zh" },
  { token: "<|yue|>", mapped: "zh" },
  { token: "<|en|>", mapped: "en" },
  { token: "<|km|>", mapped: "km" },
  { token: "<|th|>", mapped: "th" },
  { token: "<|vi|>", mapped: "vi" },
  { token: "<|ja|>", mapped: "ja" },
  { token: "<|ko|>", mapped: "ko" },
];

async function detectSpokenLanguageWithWhisper(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transcriber: any,
  pcm: Float32Array,
  windows: RawVadWindow[]
): Promise<Exclude<SttLanguage, "auto">> {
  try {
    const langToId = transcriber?.model?.generation_config?.lang_to_id as
      | Record<string, number>
      | undefined;
    if (!langToId || !transcriber?.processor || !transcriber?.model?.forward) {
      return "zh";
    }

    // Pick strongest speech windows up to ~12 seconds so intro music never skews detection
    const sorted = [...windows].sort((a, b) => b.rms - a.rms);
    const maxSamples = 16000 * 12;
    const probeChunks: Float32Array[] = [];
    let gathered = 0;
    for (const w of sorted) {
      if (gathered >= maxSamples) break;
      const s = Math.max(0, Math.floor(w.startSec * 16000));
      const e = Math.min(pcm.length, Math.floor(w.endSec * 16000));
      if (e - s < 3200) continue;
      const take = Math.min(e - s, maxSamples - gathered);
      probeChunks.push(pcm.subarray(s, s + take));
      gathered += take;
    }
    if (gathered < 3200) return "zh";

    const probePcm = new Float32Array(gathered);
    let offset = 0;
    for (const ch of probeChunks) {
      probePcm.set(ch, offset);
      offset += ch.length;
    }

    const inputs = await transcriber.processor(probePcm);
    const startId = BigInt(
      transcriber.model.generation_config?.decoder_start_token_id ?? 50258
    );
    const decoderInputIds = new Tensor("int64", BigInt64Array.from([startId]), [1, 1]);

    const out = (await runWithWhisperMutex(() =>
      transcriber.model.forward({
        input_features: inputs.input_features,
        decoder_input_ids: decoderInputIds,
      })
    )) as { logits?: { data?: Float32Array | number[] } } | null;
    const logits = out?.logits?.data;
    if (!logits) return "zh";

    let bestLang: Exclude<SttLanguage, "auto"> = "zh";
    let bestScore = -Infinity;
    for (const cand of DETECTABLE_LANG_CANDIDATES) {
      const tid = langToId[cand.token] ?? langToId[cand.mapped];
      if (typeof tid !== "number" || tid >= logits.length) continue;
      const score = Number(logits[tid]);
      if (Number.isFinite(score) && score > bestScore) {
        bestScore = score;
        bestLang = cand.mapped;
      }
    }
    return bestLang;
  } catch {
    return "zh";
  }
}

export async function transcribeAudioKeyless(params: {
  pcm: Float32Array;
  durationSec: number;
  offsetSec?: number;
  language?: SttLanguage;
  modelMode?: SttModelMode;
  meticulous?: boolean;
  diarize?: boolean;
  dramaNaming?: boolean;
  translateTo?: SttTranslateTarget;
  maxWordsPerLine?: number;
  waveformPeaks?: number[];
  peaksPerSec?: number;
  signal?: AbortSignal;
  onSegment?: (seg: SttSegment) => void;
}): Promise<SttTranscriptionResult> {
  const {
    pcm,
    durationSec,
    offsetSec = 0,
    language = "auto",
    modelMode = "balanced",
    meticulous = false,
    diarize = true,
    dramaNaming = false,
    translateTo = "none",
    maxWordsPerLine = 0,
    waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, 35),
    peaksPerSec = 35,
    signal,
    onSegment,
  } = params;

  const isMeticulous = meticulous || modelMode === "accurate";
  const windows = detectVadWindows(pcm, 16000, { meticulous: isMeticulous });
  let effectiveModelId = resolveWhisperModelId(language, modelMode);
  if (windows.length === 0) {
    return {
      segments: [],
      speakers: [],
      durationSec,
      modelUsed: effectiveModelId,
      languageUsed: language,
      waveformPeaks,
      peaksPerSec,
    };
  }

  let transcriber = await getWhisperPipeline(effectiveModelId);
  let effectiveLang: string = language;

  // Detect real spoken language when language === "auto" so @huggingface/transformers never defaults to English
  if (language === "auto" && !effectiveModelId.includes("khmer")) {
    const detected = await detectSpokenLanguageWithWhisper(transcriber, pcm, windows);
    effectiveLang = detected;
    if (detected === "km") {
      effectiveModelId = resolveWhisperModelId("km", "khmer");
      transcriber = await getWhisperPipeline(effectiveModelId);
    }
  }

  const isDedicatedKhmerModel = effectiveModelId.includes("khmer");
  const { assignments, speakers } = clusterSpeakersFromWindows(windows, diarize, dramaNaming);
  const segments: SttSegment[] = [];
  const batchStamp = Date.now();

  const whisperOpts: Record<string, unknown> = {
    return_timestamps: true,
    task: "transcribe",
    condition_on_prev_tokens: false,
  };
  if (isDedicatedKhmerModel) {
    whisperOpts.language = "km";
  } else {
    whisperOpts.no_repeat_ngram_size = isMeticulous ? 4 : 3;
    whisperOpts.repetition_penalty = isMeticulous ? 1.02 : 1.08;
    if (effectiveLang !== "auto") {
      whisperOpts.language = effectiveLang;
    }
  }

  // Merge consecutive VAD windows belonging to the SAME speaker across brief breaths (<= 0.65s, <= 18s total)
  // so Whisper sees full complete sentences instead of chopping words at 0.2s micro-pauses.
  const speakerTurns: Array<{
    startSec: number;
    endSec: number;
    spk: SttSpeakerInfo;
  }> = [];
  for (let i = 0; i < windows.length; i++) {
    const win = windows[i];
    const spk = assignments[i];
    const prevTurn = speakerTurns[speakerTurns.length - 1];
    if (
      prevTurn &&
      prevTurn.spk.id === spk.id &&
      win.startSec - prevTurn.endSec <= 0.65 &&
      win.endSec - prevTurn.startSec <= 18
    ) {
      prevTurn.endSec = win.endSec;
    } else {
      speakerTurns.push({
        startSec: win.startSec,
        endSec: win.endSec,
        spk,
      });
    }
  }

  for (let i = 0; i < speakerTurns.length; i++) {
    if (signal?.aborted) break;
    const win = speakerTurns[i];
    const spk = win.spk;
    const sIdx = Math.max(0, Math.floor(win.startSec * 16000));
    const eIdx = Math.min(pcm.length, Math.floor(win.endSec * 16000));
    if (eIdx - sIdx < 3200) continue; // skip <0.2s micro blips

    const slice = pcm.subarray(sIdx, eIdx);
    const result = await runWithWhisperMutex(async () => {
      if (signal?.aborted) return null;
      try {
        return await transcriber(slice, whisperOpts);
      } catch {
        // Retry with minimal safe options if ngram constraints trigger decoder error
        return await transcriber(slice, {
          return_timestamps: true,
          task: "transcribe",
          ...(whisperOpts.language ? { language: whisperOpts.language } : {}),
        });
      }
    });
    if (!result || signal?.aborted) break;

    const rawChunks: Array<{ timestamp?: [number, number | null]; text?: string }> =
      Array.isArray(result?.chunks) && result.chunks.length > 0
        ? result.chunks
        : [{ timestamp: [0, win.endSec - win.startSec], text: String(result?.text || "") }];

    const pendingWindowLines: Array<{
      id: string;
      startSec: number;
      endSec: number;
      text: string;
    }> = [];

    for (let cIdx = 0; cIdx < rawChunks.length; cIdx++) {
      const ch = rawChunks[cIdx];
      const text = cleanWhisperTranscriptText(String(ch.text || ""));
      if (!text) continue;

      const relStart = Number(ch.timestamp?.[0] ?? 0) || 0;
      const rawRelEnd = ch.timestamp?.[1];
      const relEnd =
        typeof rawRelEnd === "number" && rawRelEnd > relStart
          ? rawRelEnd
          : win.endSec - win.startSec;

      const absStart = Number((offsetSec + win.startSec + relStart).toFixed(2));
      const absEnd = Number(
        Math.max(absStart + 0.35, offsetSec + Math.min(win.endSec, win.startSec + relEnd)).toFixed(2)
      );

      const effectiveLimit =
        maxWordsPerLine > 0
          ? maxWordsPerLine
          : absEnd - absStart > 7.2 || text.length > 95
          ? 14
          : 0;
      const subLines = splitTextByWordsLimit(text, absStart, absEnd, effectiveLimit);
      for (const sub of subLines) {
        const segId = `stt_${batchStamp}_${segments.length + pendingWindowLines.length}`;
        pendingWindowLines.push({
          id: segId,
          startSec: sub.startSec,
          endSec: sub.endSec,
          text: sub.text,
        });
      }
    }

    if (pendingWindowLines.length === 0) continue;

    let translatedMap: Map<string, string> | null = null;
    if (translateTo && translateTo !== "none") {
      translatedMap = await translateLinesKeylessBatch(
        pendingWindowLines.map((l) => ({ id: l.id, text: l.text })),
        effectiveLang,
        translateTo
      );
    }

    for (const line of pendingWindowLines) {
      const translatedText = translatedMap?.get(line.id);
      const seg: SttSegment = {
        id: line.id,
        startSec: line.startSec,
        endSec: line.endSec,
        speakerId: spk.id,
        speakerName: spk.name,
        speakerColor: spk.color,
        speakerGender: spk.gender,
        speakerAgeGroup: spk.ageGroup,
        text: line.text,
        ...(translatedText ? { translatedText } : {}),
      };
      segments.push(seg);
      onSegment?.(seg);
    }
  }

  return {
    segments,
    speakers,
    durationSec,
    modelUsed: effectiveModelId,
    languageUsed: effectiveLang,
    waveformPeaks,
    peaksPerSec,
  };
}
