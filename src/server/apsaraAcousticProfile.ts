import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type Band7Array = [
  number,
  number,
  number,
  number,
  number,
  number,
  number
];

export interface VoiceAcousticProfile {
  name: string;
  gender: "female" | "male";
  f0Hz: number;
  centroidHz: number;
  sylRate: number;
  /** Relative spectral energy (dB) across 7 bands: [90-180, 180-360, 360-720, 720-1500, 1500-3000, 3000-5000, 5000-7500 Hz] */
  relDb: Band7Array;
}

export const ACOUSTIC_BAND_RANGES: ReadonlyArray<readonly [number, number]> = [
  [90, 180],
  [180, 360],
  [360, 720],
  [720, 1500],
  [1500, 3000],
  [3000, 5000],
  [5000, 7500],
];

export const ACOUSTIC_BAND_CENTERS = [130, 260, 520, 1050, 2100, 3900, 6200] as const;

/**
 * Empirically measured acoustic profiles of all 23 ApsaraVox reference voice samples
 * (fundamental pitch F0, spectral centroid, syllable cadence, and 7-band vocal timbre).
 */
export const APSARA_23_ACOUSTIC_PROFILES: Record<string, VoiceAcousticProfile> = {
  Maly: {
    name: "Maly",
    gender: "female",
    f0Hz: 186,
    centroidHz: 401,
    sylRate: 8.64,
    relDb: [9.4, 12.3, 8.8, 3.8, -1.7, -13.5, -19.2],
  },
  Arun: {
    name: "Arun",
    gender: "male",
    f0Hz: 118,
    centroidHz: 382,
    sylRate: 7.94,
    relDb: [9.2, 11.5, 9.7, 0.6, -1.2, -14.3, -15.5],
  },
  Bora: {
    name: "Bora",
    gender: "male",
    f0Hz: 108,
    centroidHz: 298,
    sylRate: 7.92,
    relDb: [12.6, 10.7, 6.3, 2.2, -1.5, -14.4, -15.9],
  },
  Borey: {
    name: "Borey",
    gender: "male",
    f0Hz: 128,
    centroidHz: 328,
    sylRate: 7.61,
    relDb: [10.1, 12.3, 9.3, 0.7, -3.9, -13.0, -15.5],
  },
  Bosba: {
    name: "Bosba",
    gender: "female",
    f0Hz: 188,
    centroidHz: 390,
    sylRate: 8.32,
    relDb: [6.3, 13.8, 9.1, 2.3, -1.4, -11.0, -19.0],
  },
  Chanda: {
    name: "Chanda",
    gender: "male",
    f0Hz: 136,
    centroidHz: 464,
    sylRate: 8.4,
    relDb: [8.7, 10.2, 9.5, 3.8, 0.4, -10.9, -21.8],
  },
  Dara: {
    name: "Dara",
    gender: "male",
    f0Hz: 151,
    centroidHz: 558,
    sylRate: 8.2,
    relDb: [6.3, 10.6, 9.5, 3.7, 1.2, -3.8, -27.4],
  },
  Emma: {
    name: "Emma",
    gender: "female",
    f0Hz: 168,
    centroidHz: 371,
    sylRate: 7.5,
    relDb: [10.1, 12.0, 7.3, 3.0, -2.9, -14.5, -15.0],
  },
  Ethan: {
    name: "Ethan",
    gender: "male",
    f0Hz: 108,
    centroidHz: 444,
    sylRate: 6.63,
    relDb: [7.6, 10.3, 9.9, 4.3, -1.5, -14.0, -16.4],
  },
  James: {
    name: "James",
    gender: "male",
    f0Hz: 91,
    centroidHz: 308,
    sylRate: 7.8,
    relDb: [11.9, 9.1, 5.1, -0.7, -2.3, -12.3, -10.8],
  },
  Mey: {
    name: "Mey",
    gender: "female",
    f0Hz: 229,
    centroidHz: 753,
    sylRate: 8.45,
    relDb: [-7.8, 8.3, 9.8, 7.1, 1.6, -3.6, -15.4],
  },
  Neary: {
    name: "Neary",
    gender: "female",
    f0Hz: 182,
    centroidHz: 459,
    sylRate: 8.54,
    relDb: [6.3, 10.8, 9.3, 6.5, -5.2, -11.2, -16.4],
  },
  Nita: {
    name: "Nita",
    gender: "female",
    f0Hz: 232,
    centroidHz: 468,
    sylRate: 8.05,
    relDb: [1.1, 12.2, 11.3, 5.8, -2.8, -7.6, -20.0],
  },
  Olivia: {
    name: "Olivia",
    gender: "female",
    f0Hz: 229,
    centroidHz: 581,
    sylRate: 7.35,
    relDb: [2.7, 10.3, 8.6, 6.9, -1.0, -8.3, -19.2],
  },
  Oudom: {
    name: "Oudom",
    gender: "male",
    f0Hz: 133,
    centroidHz: 299,
    sylRate: 7.33,
    relDb: [13.6, 13.4, 9.8, 1.8, -1.9, -18.9, -17.8],
  },
  Phanin: {
    name: "Phanin",
    gender: "female",
    f0Hz: 200,
    centroidHz: 443,
    sylRate: 8.13,
    relDb: [6.8, 11.4, 6.5, 2.9, -1.0, -10.1, -16.6],
  },
  Rithy: {
    name: "Rithy",
    gender: "male",
    f0Hz: 114,
    centroidHz: 597,
    sylRate: 7.95,
    relDb: [5.3, 8.2, 6.9, -2.2, 0.9, -4.3, -14.8],
  },
  Seth: {
    name: "Seth",
    gender: "male",
    f0Hz: 132,
    centroidHz: 533,
    sylRate: 8.11,
    relDb: [3.8, 10.9, 10.9, 3.6, 1.4, -5.8, -24.8],
  },
  Setha: {
    name: "Setha",
    gender: "male",
    f0Hz: 122,
    centroidHz: 471,
    sylRate: 7.75,
    relDb: [8.6, 10.8, 10.2, 3.3, 2.1, -14.3, -20.8],
  },
  Soklin: {
    name: "Soklin",
    gender: "female",
    f0Hz: 186,
    centroidHz: 301,
    sylRate: 7.51,
    relDb: [12.5, 15.3, 12.1, -3.6, -7.3, -11.3, -17.7],
  },
  Sophon: {
    name: "Sophon",
    gender: "male",
    f0Hz: 127,
    centroidHz: 573,
    sylRate: 7.58,
    relDb: [4.4, 10.0, 7.9, 3.2, 0.7, -4.6, -21.6],
  },
  Sota: {
    name: "Sota",
    gender: "female",
    f0Hz: 188,
    centroidHz: 291,
    sylRate: 8.52,
    relDb: [12.0, 16.0, 7.3, 2.5, -4.2, -14.2, -19.4],
  },
  Theary: {
    name: "Theary",
    gender: "female",
    f0Hz: 180,
    centroidHz: 339,
    sylRate: 9.22,
    relDb: [9.8, 14.0, 6.6, 5.0, -7.6, -14.8, -13.0],
  },
};

export const DEFAULT_GTTS_FEMALE_BASELINE: VoiceAcousticProfile = {
  name: "GoogleTranslateKM",
  gender: "female",
  f0Hz: 230,
  centroidHz: 525,
  sylRate: 6.65,
  relDb: [0.2, 11.6, 12.5, 6.9, 0.5, -7.2, -24.2],
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function fftMagnitude512(frame: Float32Array): Float64Array {
  const N = 512;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    re[i] = (frame[i] || 0) * w;
  }
  let j = 0;
  for (let i = 0; i < N; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
    let m = N >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }
  for (let s = 1; s < N; s <<= 1) {
    const step = -Math.PI / s;
    for (let k = 0; k < s; k++) {
      const wr = Math.cos(k * step);
      const wi = Math.sin(k * step);
      for (let i = k; i < N; i += s << 1) {
        const i2 = i + s;
        const tr = wr * re[i2] - wi * im[i2];
        const ti = wr * im[i2] + wi * re[i2];
        re[i2] = re[i] - tr;
        im[i2] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
    }
  }
  const mag = new Float64Array(N >> 1);
  for (let i = 0; i < N >> 1; i++) {
    mag[i] = Math.hypot(re[i], im[i]);
  }
  return mag;
}

export interface PcmAcousticStats extends VoiceAcousticProfile {
  voicedFrames: number;
}

/**
 * Measures median fundamental frequency (F0 Hz), spectral centroid, syllable rate,
 * and 7-band relative spectral energy from 16kHz mono float PCM in ~2-4ms.
 */
export function analyzePcm16kAcoustics(
  samples: Float32Array,
  genderHint: "female" | "male" | "auto" = "auto",
  label = "Voice"
): PcmAcousticStats {
  const sr = 16000;
  const frameLen = 512;
  const hop = 256;
  const f0s: number[] = [];
  const bands = [0, 0, 0, 0, 0, 0, 0];
  let totalSpecPower = 0;
  let centroidSum = 0;
  let voicedFrames = 0;
  const frameRms: number[] = [];

  const minLag = Math.floor(
    sr / (genderHint === "male" ? 245 : genderHint === "female" ? 350 : 350)
  );
  const maxLag = Math.floor(
    sr / (genderHint === "male" ? 70 : genderHint === "female" ? 120 : 72)
  );

  for (let start = 0; start + frameLen <= samples.length; start += hop) {
    let sumSq = 0;
    for (let i = 0; i < frameLen; i++) {
      const s = samples[start + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    frameRms.push(rms);
    if (rms < 0.024) continue;

    let bestLag = 0;
    let bestR = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let num = 0;
      let d1 = 0;
      let d2 = 0;
      for (let i = 0; i < frameLen - lag; i++) {
        const a = samples[start + i];
        const b = samples[start + i + lag];
        num += a * b;
        d1 += a * a;
        d2 += b * b;
      }
      const r = num / (Math.sqrt(d1 * d2) + 1e-12);
      if (r > bestR) {
        bestR = r;
        bestLag = lag;
      }
    }

    if (bestR > 0.52 && bestLag > 0) {
      f0s.push(sr / bestLag);
      voicedFrames++;

      const mag = fftMagnitude512(samples.subarray(start, start + frameLen));
      const binHz = sr / frameLen;
      for (let b = 0; b < ACOUSTIC_BAND_RANGES.length; b++) {
        const [lo, hi] = ACOUSTIC_BAND_RANGES[b];
        let p = 0;
        const kStart = Math.max(1, Math.floor(lo / binHz));
        const kEnd = Math.min(mag.length - 1, Math.ceil(hi / binHz));
        for (let k = kStart; k <= kEnd; k++) {
          p += mag[k] * mag[k];
        }
        bands[b] += p;
      }
      for (let k = 3; k < mag.length; k++) {
        const p = mag[k] * mag[k];
        totalSpecPower += p;
        centroidSum += k * binHz * p;
      }
    }
  }

  f0s.sort((a, b) => a - b);
  const medianF0 =
    f0s.length > 0 ? f0s[Math.floor(f0s.length * 0.5)] : genderHint === "male" ? 124 : 210;

  const bandDbRaw = bands.map(
    (v) => 10 * Math.log10(v / Math.max(1, voicedFrames) + 1e-12)
  );
  const meanBandDb = bandDbRaw.reduce((a, b) => a + b, 0) / bandDbRaw.length;
  const relDb = bandDbRaw.map((v) =>
    Number((v - meanBandDb).toFixed(1))
  ) as Band7Array;

  const centroid =
    totalSpecPower > 0 ? Math.round(centroidSum / totalSpecPower) : 420;

  let peaks = 0;
  for (let i = 2; i < frameRms.length - 2; i++) {
    if (
      frameRms[i] > 0.04 &&
      frameRms[i] > frameRms[i - 1] &&
      frameRms[i] > frameRms[i + 1] &&
      frameRms[i] > frameRms[i - 2] &&
      frameRms[i] > frameRms[i + 2]
    ) {
      peaks++;
      i += 3;
    }
  }
  const activeSec = Math.max(
    0.45,
    (frameRms.filter((r) => r > 0.024).length * hop) / sr
  );
  const sylRate = clamp(Number((peaks / activeSec).toFixed(2)), 5.0, 11.5);
  const detectedGender: "female" | "male" =
    genderHint === "male" || genderHint === "female"
      ? genderHint
      : medianF0 >= 162
      ? "female"
      : "male";

  return {
    name: label,
    gender: detectedGender,
    f0Hz: Math.round(medianF0),
    centroidHz: centroid,
    sylRate,
    relDb,
    voicedFrames,
  };
}

export async function analyzeMediaFileAcoustics(
  absPath: string,
  genderHint: "female" | "male" | "auto" = "auto",
  label?: string
): Promise<PcmAcousticStats> {
  const { stdout } = await execFileAsync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-nostdin",
      "-i",
      absPath,
      "-t",
      "20",
      "-ar",
      "16000",
      "-ac",
      "1",
      "-f",
      "s16le",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 16 * 1024 * 1024, timeout: 12000 }
  );
  const sampleCount = Math.floor(stdout.length / 2);
  const pcm = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    pcm[i] = stdout.readInt16LE(i * 2) / 32768;
  }
  return analyzePcm16kAcoustics(pcm, genderHint, label || path.basename(absPath));
}

const referenceProfileCache = new Map<
  string,
  { sig: string; profile: VoiceAcousticProfile }
>();

export function lookupBuiltinApsara23Profile(
  voiceName?: string
): VoiceAcousticProfile | null {
  const key = String(voiceName || "").trim();
  if (!key) return null;
  if (APSARA_23_ACOUSTIC_PROFILES[key]) {
    return APSARA_23_ACOUSTIC_PROFILES[key];
  }
  const lower = key.toLowerCase();
  for (const [name, profile] of Object.entries(APSARA_23_ACOUSTIC_PROFILES)) {
    if (name.toLowerCase() === lower) return profile;
  }
  return null;
}

export async function resolveTargetVoiceAcousticProfile(params: {
  voiceName?: string;
  gender?: string;
  sampleAbsPath?: string;
}): Promise<VoiceAcousticProfile> {
  const builtin = lookupBuiltinApsara23Profile(params.voiceName);
  if (builtin) {
    return builtin;
  }

  const genderHint: "female" | "male" =
    params.gender === "male" ? "male" : "female";

  if (params.sampleAbsPath && fs.existsSync(params.sampleAbsPath)) {
    try {
      const stat = fs.statSync(params.sampleAbsPath);
      const sig = `${stat.size}:${Math.round(stat.mtimeMs)}`;
      const cached = referenceProfileCache.get(params.sampleAbsPath);
      if (cached && cached.sig === sig) {
        return cached.profile;
      }
      const analyzed = await analyzeMediaFileAcoustics(
        params.sampleAbsPath,
        genderHint,
        params.voiceName || "CustomClone"
      );
      if (analyzed.voicedFrames >= 6) {
        const profile: VoiceAcousticProfile = {
          name: analyzed.name,
          gender: analyzed.gender,
          f0Hz: analyzed.f0Hz,
          centroidHz: analyzed.centroidHz,
          sylRate: analyzed.sylRate,
          relDb: analyzed.relDb,
        };
        if (referenceProfileCache.size > 120) {
          const oldest = referenceProfileCache.keys().next().value;
          if (oldest) referenceProfileCache.delete(oldest);
        }
        referenceProfileCache.set(params.sampleAbsPath, { sig, profile });
        return profile;
      }
    } catch {
      // fall through to deterministic fallback profile
    }
  }

  // Fallback for unknown voices without a readable local sample
  return genderHint === "male"
    ? APSARA_23_ACOUSTIC_PROFILES.Arun
    : APSARA_23_ACOUSTIC_PROFILES.Maly;
}

export interface AcousticClonePlan {
  targetF0Hz: number;
  formantFactor: number;
  rubberbandPitch: number;
  tempoFactor: number;
  rubberbandTempo: number;
  eqEntries: string[];
  ffmpegFilterGraph: string;
}

export function buildAcousticClonePlan(params: {
  source: PcmAcousticStats;
  target: VoiceAcousticProfile;
  targetPitchHz?: number;
  ageGroup?: string;
  ageYears?: number;
  emotion?: string;
  volAdjust?: number;
}): AcousticClonePlan {
  // If raw TTS clip was ultra-short (<4 voiced frames), stabilize against calibrated baseline
  const srcStats: VoiceAcousticProfile =
    params.source.voicedFrames >= 4 ? params.source : DEFAULT_GTTS_FEMALE_BASELINE;

  // 1. Target fundamental pitch (F0 Hz) with optional pitch override, age, and emotion
  let targetF0 = params.target.f0Hz;
  const hasCustomPitch =
    typeof params.targetPitchHz === "number" &&
    Number.isFinite(params.targetPitchHz) &&
    params.targetPitchHz >= 65 &&
    params.targetPitchHz <= 360;
  if (hasCustomPitch && Math.abs(params.targetPitchHz! - targetF0) >= 6) {
    targetF0 = params.targetPitchHz!;
  }

  let ageFormantScale = 1.0;
  let ageRateScale = 1.0;
  let isSenior = false;

  if (
    typeof params.ageYears === "number" &&
    Number.isFinite(params.ageYears) &&
    params.ageYears >= 5 &&
    params.ageYears <= 18
  ) {
    if (params.ageYears <= 11) {
      targetF0 *= 1.24;
      ageFormantScale = 1.12;
      ageRateScale = 1.04;
    } else {
      targetF0 *= 1.1;
      ageFormantScale = 1.04;
      ageRateScale = 1.03;
    }
  } else if (
    typeof params.ageYears === "number" &&
    Number.isFinite(params.ageYears) &&
    params.ageYears >= 60
  ) {
    targetF0 *= 0.91;
    ageFormantScale = 0.97;
    ageRateScale = 0.92;
    isSenior = true;
  } else if (params.ageGroup === "child") {
    targetF0 *= 1.24;
    ageFormantScale = 1.12;
    ageRateScale = 1.04;
  } else if (params.ageGroup === "teen") {
    targetF0 *= 1.1;
    ageFormantScale = 1.04;
    ageRateScale = 1.03;
  } else if (params.ageGroup === "senior") {
    targetF0 *= 0.91;
    ageFormantScale = 0.97;
    ageRateScale = 0.92;
    isSenior = true;
  }

  let emoPitchScale = 1.0;
  let emoRateScale = 1.0;
  let volAdjust = params.volAdjust ?? 1.0;

  switch (params.emotion) {
    case "happy_laugh":
      emoPitchScale = 1.045;
      emoRateScale = 1.06;
      break;
    case "sad_tearful":
    case "crying_sobbing":
      emoPitchScale = 0.945;
      emoRateScale = 0.91;
      break;
    case "angry_intense":
      emoPitchScale = 1.03;
      emoRateScale = 1.08;
      volAdjust *= 1.1;
      break;
    case "surprised_gasp":
      emoPitchScale = 1.08;
      emoRateScale = 1.09;
      break;
    case "whisper_secret":
      emoRateScale = 0.94;
      volAdjust *= 0.9;
      break;
    case "empathetic_comfort":
      emoPitchScale = 0.98;
      emoRateScale = 0.95;
      break;
    case "singing_sweet":
      emoPitchScale = 1.02;
      emoRateScale = 0.95;
      break;
  }

  targetF0 = clamp(Math.round(targetF0 * emoPitchScale), 72, 330);

  // 2. Vocal-tract formant shift decoupled from fundamental frequency:
  //    Adult male vocal tract is ~13% longer than female vocal tract (0.87x formants),
  //    fine-tuned by each speaker's real measured spectral brightness.
  const srcIsFemale = srcStats.f0Hz >= 155;
  const genderTractBase =
    params.target.gender === "male" && srcIsFemale
      ? 0.87
      : !srcIsFemale && params.target.gender === "female"
      ? 1.14
      : 1.0;
  const brightRatio = clamp(
    Math.pow(
      params.target.centroidHz / Math.max(220, srcStats.centroidHz),
      0.17
    ),
    0.93,
    1.09
  );
  const formantFactor = clamp(
    Number((genderTractBase * brightRatio * ageFormantScale).toFixed(4)),
    0.8,
    1.16
  );

  // 3. Exact pitch factor split cleanly across formant scaling + rubberband
  const totalPitchRatio = clamp(targetF0 / Math.max(70, srcStats.f0Hz), 0.36, 1.85);
  const rubberbandPitch = clamp(
    Number((totalPitchRatio / formantFactor).toFixed(4)),
    0.41,
    1.75
  );

  // 4. Natural speaking cadence matching sample sylRate
  const baseCadenceRatio = clamp(
    1 + (params.target.sylRate / Math.max(4.5, srcStats.sylRate) - 1) * 0.52,
    0.9,
    1.22
  );
  const tempoFactor = clamp(
    Number((baseCadenceRatio * ageRateScale * emoRateScale).toFixed(4)),
    0.84,
    1.25
  );
  const rubberbandTempo = clamp(
    Number((tempoFactor / formantFactor).toFixed(4)),
    0.72,
    1.55
  );

  // 5. 7-band spectral envelope matching with pitch-shift harmonic tilt compensation:
  //    When dropping F0 down from female baseline to male range, harmonics automatically fill
  //    bands 0 & 1 and tilt highs down, so compensate expectedPostShiftDb before solving EQ!
  const octDown =
    totalPitchRatio < 0.86 ? Math.log2(1 / Math.max(0.36, totalPitchRatio)) : 0;
  const expectedPostShiftDb = [...srcStats.relDb] as Band7Array;
  if (octDown > 0) {
    expectedPostShiftDb[0] =
      Math.max(expectedPostShiftDb[0], expectedPostShiftDb[1] - 1.0) + octDown * 5.2;
    expectedPostShiftDb[1] += octDown * 2.4;
    expectedPostShiftDb[3] -= octDown * 1.9;
    expectedPostShiftDb[4] -= octDown * 2.8;
    expectedPostShiftDb[5] -= octDown * 3.4;
    expectedPostShiftDb[6] -= octDown * 3.6;
  }

  const eqEntries = ACOUSTIC_BAND_CENTERS.map((freq, idx) => {
    const diff = params.target.relDb[idx] - expectedPostShiftDb[idx];
    const maxBoost = idx >= 5 ? 7.5 : 8.5;
    const minCut = idx >= 4 ? -4.5 : -7.5;
    const gain = clamp(Number((diff * 0.78).toFixed(2)), minCut, maxBoost);
    return `entry(${freq},${gain})`;
  });
  eqEntries.unshift("entry(60,-12)");
  eqEntries.push("entry(9500,-2)");

  const srFormant = Math.round(48000 * formantFactor);
  const filters = [
    "aresample=48000",
    "highpass=f=75",
    `asetrate=${srFormant}`,
    "aresample=48000",
    `rubberband=pitch=${rubberbandPitch}:tempo=${rubberbandTempo}:formant=preserved:pitchq=consistency:transients=crisp`,
    `firequalizer=gain_entry='${eqEntries.join(";")}'`,
    "equalizer=f=2900:t=q:w=1.25:g=1.8",
  ];

  if (isSenior) {
    filters.push("lowpass=f=5400");
  }
  filters.push("acompressor=threshold=-16dB:ratio=2.8:attack=5:release=75:makeup=1.6");
  if (Math.abs(volAdjust - 1.0) > 0.025) {
    filters.push(`volume=${clamp(volAdjust, 0.55, 1.5).toFixed(2)}`);
  }

  return {
    targetF0Hz: targetF0,
    formantFactor,
    rubberbandPitch,
    tempoFactor,
    rubberbandTempo,
    eqEntries,
    ffmpegFilterGraph: filters.join(","),
  };
}

interface ParsedPcm16Wav {
  numChannels: number;
  sampleRate: number;
  dataOffset: number;
  dataSize: number;
}

function parsePcm16Wav(wavBuffer: Buffer): ParsedPcm16Wav | null {
  if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length <= 44) return null;
  if (
    wavBuffer.toString("ascii", 0, 4) !== "RIFF" ||
    wavBuffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;
  let offset = 12;

  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const payloadStart = offset + 8;
    if (chunkId === "fmt " && payloadStart + 16 <= wavBuffer.length) {
      audioFormat = wavBuffer.readUInt16LE(payloadStart);
      numChannels = wavBuffer.readUInt16LE(payloadStart + 2);
      sampleRate = wavBuffer.readUInt32LE(payloadStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(payloadStart + 14);
    } else if (chunkId === "data") {
      dataOffset = payloadStart;
      dataSize = Math.min(chunkSize, wavBuffer.length - payloadStart);
      break;
    }
    offset = payloadStart + chunkSize + (chunkSize % 2);
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    numChannels < 1 ||
    sampleRate < 8000 ||
    dataOffset < 0 ||
    dataSize < numChannels * 2
  ) {
    return null;
  }
  return { numChannels, sampleRate, dataOffset, dataSize };
}

/**
 * Verifies that a 16-bit PCM WAV buffer contains real audible speech energy
 * rather than digital silence or a corrupted header-only chunk.
 */
export function hasAudibleWavSignal(
  wavBuffer: Buffer,
  minPeakInt16 = 220,
  minActiveSamples = 60
): boolean {
  const info = parsePcm16Wav(wavBuffer);
  if (!info) return false;
  const totalSamples = Math.floor(info.dataSize / 2);
  if (totalSamples < 80) return false;

  let activeCount = 0;
  let maxPeak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const amp = Math.abs(wavBuffer.readInt16LE(info.dataOffset + i * 2));
    if (amp > maxPeak) maxPeak = amp;
    if (amp >= minPeakInt16) {
      activeCount++;
      if (activeCount >= minActiveSamples && maxPeak >= minPeakInt16) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Brings active speech energy in a 16-bit PCM WAV to a crisp, broadcast-clear target RMS
 * with smooth soft-knee peak limiting so every dubbed line is loud, clear, and consistent.
 */
export function normalizeWavVoiceClarity(
  wavBuffer: Buffer,
  options?: {
    targetRmsDb?: number;
    peakCeiling?: number;
    minGainDb?: number;
    maxGainDb?: number;
  }
): Buffer {
  const info = parsePcm16Wav(wavBuffer);
  if (!info) return wavBuffer;
  const totalSamples = Math.floor(info.dataSize / 2);
  if (totalSamples < 80) return wavBuffer;

  const targetRmsDb = options?.targetRmsDb ?? -13.5;
  const peakCeiling = clamp(options?.peakCeiling ?? 0.94, 0.75, 0.99);
  const minGainDb = options?.minGainDb ?? -6;
  const maxGainDb = options?.maxGainDb ?? 16;

  let activeSumSq = 0;
  let activeCount = 0;
  let overallSumSq = 0;
  for (let i = 0; i < totalSamples; i++) {
    const s = wavBuffer.readInt16LE(info.dataOffset + i * 2) / 32768;
    const sq = s * s;
    overallSumSq += sq;
    if (Math.abs(s) >= 0.012) {
      activeSumSq += sq;
      activeCount++;
    }
  }

  const refRms =
    activeCount >= 80
      ? Math.sqrt(activeSumSq / activeCount)
      : Math.sqrt(overallSumSq / Math.max(1, totalSamples));

  if (!Number.isFinite(refRms) || refRms < 0.002) {
    return wavBuffer;
  }

  const currentDb = 20 * Math.log10(refRms);
  const gainDb = clamp(targetRmsDb - currentDb, minGainDb, maxGainDb);
  const linearGain = Math.pow(10, gainDb / 20);
  if (Math.abs(linearGain - 1.0) < 0.03) {
    return wavBuffer;
  }

  const out = Buffer.from(wavBuffer);
  const kneeStart = peakCeiling * 0.84;
  const kneeRange = Math.max(0.02, peakCeiling - kneeStart);

  for (let i = 0; i < totalSamples; i++) {
    const pos = info.dataOffset + i * 2;
    const raw = wavBuffer.readInt16LE(pos) / 32768;
    let boosted = raw * linearGain;
    const absVal = Math.abs(boosted);
    if (absVal > kneeStart) {
      const excess = absVal - kneeStart;
      const compressed = kneeStart + kneeRange * Math.tanh(excess / kneeRange);
      boosted = boosted >= 0 ? compressed : -compressed;
    }
    const clamped = Math.max(-0.995, Math.min(0.995, boosted));
    out.writeInt16LE(
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767),
      pos
    );
  }

  return out;
}
