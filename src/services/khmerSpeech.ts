import { analyzeMediaAudio } from "../utils/audioMedia";
import { fetchJsonSafe } from "../utils/safeFetchJson";
import {
  normalizeSpeakerAgeGroup,
  type SpeakerAgeGroup,
  type SpeakerGender,
  type SpeakerSegment,
  type TimedPhraseInput,
} from "../utils/speakerBridge";
import {
  computeWordCountSmart,
  deduplicateBoundaryPhrases,
  extractTailContext,
  type VoiceAnalysisPrecision,
} from "../utils/voiceTypingPrecision";
import {
  sanitizeTranscriptText,
  stripPreviousContextEcho,
} from "../utils/nonVideoTextFilter";

export type {
  SpeakerAgeGroup,
  SpeakerGender,
  SpeakerSegment,
  TimedPhraseInput,
  VoiceAnalysisPrecision,
};
export type TimedPhraseSegment = TimedPhraseInput;

export type SpeechEngineMode =
  | "browser"
  | "whisper-keyless"
  | "flash-lite-clone"
  | "gemini-live";
export type SpeechApiEngine = "whisper" | "gemini" | "flash-lite" | "auto";
export type SpeechLanguageMode = "km" | "auto" | "translate-km";
export type SourceVoiceLanguage =
  | "auto"
  | "zh"
  | "km"
  | "en"
  | "th"
  | "vi"
  | "ja"
  | "ko";

export interface SourceVoiceLanguageOption {
  code: SourceVoiceLanguage;
  bcp47: string;
  labelKh: string;
  nativeLabel: string;
}

export const SOURCE_VOICE_LANGUAGES: SourceVoiceLanguageOption[] = [
  {
    code: "auto",
    bcp47: "",
    labelKh: "ស្វ័យប្រវត្តិ (Auto Detect)",
    nativeLabel: "Auto · ចិន / ខ្មែរ / អង់គ្លេស...",
  },
  {
    code: "zh",
    bcp47: "zh-CN",
    labelKh: "សំឡេងចិន → អក្សរចិន",
    nativeLabel: "中文 (简体) · zh-CN",
  },
  {
    code: "km",
    bcp47: "km-KH",
    labelKh: "សំឡេងខ្មែរ → អក្សរខ្មែរ",
    nativeLabel: "ភាសាខ្មែរ · km-KH",
  },
  {
    code: "en",
    bcp47: "en-US",
    labelKh: "សំឡេងអង់គ្លេស → អក្សរអង់គ្លេស",
    nativeLabel: "English · en-US",
  },
  {
    code: "th",
    bcp47: "th-TH",
    labelKh: "សំឡេងថៃ → អក្សរថៃ",
    nativeLabel: "ภาษาไทย · th-TH",
  },
  {
    code: "vi",
    bcp47: "vi-VN",
    labelKh: "សំឡេងវៀតណាម → អក្សរវៀតណាម",
    nativeLabel: "Tiếng Việt · vi-VN",
  },
  {
    code: "ja",
    bcp47: "ja-JP",
    labelKh: "សំឡេងជប៉ុន → អក្សរជប៉ុន",
    nativeLabel: "日本語 · ja-JP",
  },
  {
    code: "ko",
    bcp47: "ko-KR",
    labelKh: "សំឡេងកូរ៉េ → អក្សរកូរ៉េ",
    nativeLabel: "한국어 · ko-KR",
  },
];

export function resolveSourceLanguageMeta(code?: string): SourceVoiceLanguageOption {
  const normalized = (code || "").trim().toLowerCase().split(/[-_]/)[0];
  return (
    SOURCE_VOICE_LANGUAGES.find((l) => l.code === normalized) ||
    SOURCE_VOICE_LANGUAGES[0]
  );
}

export function detectScriptLanguageCode(text: string): SourceVoiceLanguage {
  if (/[\u1780-\u17FF]/.test(text)) return "km";
  if (/[\u3040-\u30FF]/.test(text)) return "ja";
  if (/[\uAC00-\uD7AF]/.test(text)) return "ko";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  if (/[\u0E00-\u0E7F]/.test(text)) return "th";
  return "en";
}

export interface TranscribeAudioResult {
  transcript: string;
  originalTranscript?: string;
  detectedLanguage?: string;
  engineUsed?: string;
  phrases?: TimedPhraseInput[];
  wordCount?: number;
  precision?: VoiceAnalysisPrecision;
}

export interface TranslatedOutputItem {
  code: string;
  languageName: string;
  translatedText: string;
}

export interface TargetLanguageOption {
  code: string;
  labelKh: string;
  labelEn: string;
}

export const TARGET_TRANSLATION_LANGUAGES: TargetLanguageOption[] = [
  { code: "km", labelKh: "ខ្មែរ", labelEn: "Khmer" },
  { code: "en", labelKh: "អង់គ្លេស", labelEn: "English" },
  { code: "zh", labelKh: "ចិន", labelEn: "Chinese" },
  { code: "ja", labelKh: "ជប៉ុន", labelEn: "Japanese" },
  { code: "th", labelKh: "ថៃ", labelEn: "Thai" },
  { code: "ko", labelKh: "កូរ៉េ", labelEn: "Korean" },
  { code: "vi", labelKh: "វៀតណាម", labelEn: "Vietnamese" },
  { code: "tl", labelKh: "ហ្វីលីពីន", labelEn: "Filipino" },
  { code: "id", labelKh: "ឥណ្តូនេស៊ី", labelEn: "Indonesian" },
  { code: "ms", labelKh: "ម៉ាឡេស៊ី", labelEn: "Malay" },
  { code: "hi", labelKh: "ឥណ្ឌា", labelEn: "Hindi" },
  { code: "fr", labelKh: "បារាំង", labelEn: "French" },
];

function toApiLanguageHint(
  mode: SpeechLanguageMode,
  sourceLanguage?: SourceVoiceLanguage
): string {
  if (mode === "translate-km") return "translate-km";
  if (sourceLanguage && sourceLanguage !== "auto") return sourceLanguage;
  if (mode === "auto") return "auto";
  return "km";
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      length: number;
      [index: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

interface BrowserSpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

export function isBrowserSpeechSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function encodeWavFromFloat32(
  chunks: Float32Array[],
  sampleRate: number
): { blob: Blob | null; reason?: "too-short" | "silent" } {
  const rate = Math.round(sampleRate) || 16000;
  let totalSamples = 0;
  let maxAmp = 0;
  for (const c of chunks) {
    totalSamples += c.length;
    for (let i = 0; i < c.length; i++) {
      const a = Math.abs(c[i]);
      if (a > maxAmp) maxAmp = a;
    }
  }
  if (totalSamples < rate * 0.25) {
    return { blob: null, reason: "too-short" };
  }
  if (maxAmp < 0.0001) {
    return { blob: null, reason: "silent" };
  }

  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return { blob: new Blob([buffer], { type: "audio/wav" }) };
}

export interface SpeechSessionCallbacks {
  onInterim: (text: string) => void;
  onFinal: (
    text: string,
    meta?: { originalText?: string; detectedLanguage?: string; engineUsed?: string }
  ) => void;
  onStatusChange: (status: "connecting" | "listening" | "stopped") => void;
  onAudioLevel: (level: number) => void;
  onError: (message: string) => void;
}

export interface ActiveSpeechSession {
  stop: () => void;
}

export function startBrowserKhmerSpeech(
  langMode: SpeechLanguageMode,
  callbacks: SpeechSessionCallbacks,
  sourceLanguage: SourceVoiceLanguage = "auto"
): ActiveSpeechSession {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    callbacks.onError(
      "កម្មវិធីរុករក (Browser) នេះមិនគាំទ្រ Web Speech API ទេ — សូមជ្រើសម៉ាស៊ីន Whisper-Khmer (Keyless STT) ឬថតសំឡេង .WAV។"
    );
    callbacks.onStatusChange("stopped");
    return { stop: () => {} };
  }

  let shouldContinue = true;
  let recognition: BrowserSpeechRecognition | null = null;
  let restartTimer: number | null = null;
  let micStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let animFrameId: number | null = null;

  const stopMeter = () => {
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    callbacks.onAudioLevel(0);
  };

  if (navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (!shouldContinue) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStream = stream;
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!shouldContinue) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          callbacks.onAudioLevel(Math.min(1, rms * 4.5));
          animFrameId = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => {
        // Ignore meter error; SpeechRecognition manages its own mic access
      });
  }

  const spawn = () => {
    if (!shouldContinue) return;
    const rec = new Ctor();
    recognition = rec;
    const explicitBcp47 =
      sourceLanguage !== "auto" ? resolveSourceLanguageMeta(sourceLanguage).bcp47 : "";
    const resolvedLangCode: SourceVoiceLanguage =
      sourceLanguage !== "auto"
        ? sourceLanguage
        : langMode === "translate-km"
        ? "en"
        : "km";
    rec.lang = explicitBcp47 || (langMode === "translate-km" ? "en-US" : "km-KH");
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (shouldContinue) {
        callbacks.onStatusChange("listening");
      }
    };

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          callbacks.onInterim("");
          if (transcript.trim()) {
            callbacks.onFinal(transcript, {
              originalText: transcript,
              detectedLanguage: resolvedLangCode,
              engineUsed: "browser-speech",
            });
          }
        } else {
          interim += transcript;
        }
      }
      callbacks.onInterim(interim);
    };

    rec.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") {
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldContinue = false;
        callbacks.onError(
          "សូមអនុញ្ញាតឱ្យកម្មវិធីប្រើប្រាស់មីក្រូហ្វូន (Microphone permission) ជាមុនសិន។"
        );
        callbacks.onStatusChange("stopped");
        stopMeter();
        return;
      }
      if (event.error === "network") {
        callbacks.onError(
          "ការតភ្ជាប់ Google Voice Typing មានបញ្ហា — អ្នកអាចប្តូរទៅ Whisper-Khmer (Keyless STT)។"
        );
      } else {
        callbacks.onError(`បញ្ហាការស្តាប់សំឡេង៖ ${event.error}`);
      }
    };

    rec.onend = () => {
      callbacks.onInterim("");
      if (shouldContinue) {
        restartTimer = window.setTimeout(() => {
          if (shouldContinue) spawn();
        }, 120);
      } else {
        callbacks.onStatusChange("stopped");
        stopMeter();
      }
    };

    try {
      callbacks.onStatusChange("connecting");
      rec.start();
    } catch {
      if (shouldContinue) {
        restartTimer = window.setTimeout(() => {
          if (shouldContinue) spawn();
        }, 250);
      }
    }
  };

  spawn();

  return {
    stop: () => {
      shouldContinue = false;
      if (restartTimer !== null) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      try {
        recognition?.stop();
      } catch {
        // ignore
      }
      stopMeter();
      callbacks.onInterim("");
      callbacks.onStatusChange("stopped");
    },
  };
}

export interface MicVadState {
  active: boolean;
  preRoll: Float32Array[];
  utteranceChunks: Float32Array[];
  utteranceSamples: number;
  trailingSilenceFrames: number;
  speechFrames: number;
}

export function createMicVadState(): MicVadState {
  return {
    active: false,
    preRoll: [],
    utteranceChunks: [],
    utteranceSamples: 0,
    trailingSilenceFrames: 0,
    speechFrames: 0,
  };
}

export function computeFrameRms(samples: Float32Array): number {
  if (!samples || samples.length === 0) return 0;
  let sum = 0;
  const step = samples.length > 512 ? 4 : 1;
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    sum += samples[i] * samples[i];
    count++;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

export function stepMicVadFrame(
  state: MicVadState,
  frame: Float32Array,
  sampleRate = 16000,
  options: {
    onsetRms?: number;
    continueRms?: number;
    silenceFramesToFlush?: number;
    minSpeechSec?: number;
    maxUtteranceSec?: number;
    preRollFrames?: number;
  } = {}
): { rms: number; flushedChunks: Float32Array[] | null; reason?: "pause" | "max-duration" } {
  const onsetRms = options.onsetRms ?? 0.011;
  const continueRms = options.continueRms ?? 0.0095;
  const silenceFramesToFlush = options.silenceFramesToFlush ?? 3; // ~768ms at 4096/16kHz
  const minSpeechSamples = Math.round((options.minSpeechSec ?? 0.42) * sampleRate);
  const maxUtteranceSamples = Math.round((options.maxUtteranceSec ?? 9.5) * sampleRate);
  const preRollLimit = options.preRollFrames ?? 2;

  const rms = computeFrameRms(frame);
  const copy = new Float32Array(frame);

  if (!state.active) {
    if (rms >= onsetRms) {
      state.active = true;
      state.utteranceChunks = [...state.preRoll, copy];
      state.utteranceSamples = state.utteranceChunks.reduce((acc, c) => acc + c.length, 0);
      state.preRoll = [];
      state.trailingSilenceFrames = 0;
      state.speechFrames = 1;
    } else {
      state.preRoll.push(copy);
      if (state.preRoll.length > preRollLimit) {
        state.preRoll.shift();
      }
      return { rms, flushedChunks: null };
    }
  } else {
    state.utteranceChunks.push(copy);
    state.utteranceSamples += copy.length;
    if (rms >= continueRms) {
      state.trailingSilenceFrames = 0;
      state.speechFrames += 1;
    } else {
      state.trailingSilenceFrames += 1;
    }
  }

  if (state.utteranceSamples >= maxUtteranceSamples) {
    const flushed = state.utteranceChunks;
    state.active = false;
    state.utteranceChunks = [];
    state.utteranceSamples = 0;
    state.trailingSilenceFrames = 0;
    state.speechFrames = 0;
    return { rms, flushedChunks: flushed, reason: "max-duration" };
  }

  if (
    state.trailingSilenceFrames >= silenceFramesToFlush &&
    state.utteranceSamples >= minSpeechSamples &&
    state.speechFrames >= 2
  ) {
    const flushed = state.utteranceChunks;
    state.active = false;
    state.utteranceChunks = [];
    state.utteranceSamples = 0;
    state.trailingSilenceFrames = 0;
    state.speechFrames = 0;
    return { rms, flushedChunks: flushed, reason: "pause" };
  }

  return { rms, flushedChunks: null };
}

export function flushMicVadRemaining(
  state: MicVadState,
  sampleRate = 16000,
  minSpeechSec = 0.3
): Float32Array[] | null {
  if (
    !state.active ||
    state.utteranceChunks.length === 0 ||
    state.utteranceSamples < sampleRate * minSpeechSec ||
    state.speechFrames < 1
  ) {
    state.active = false;
    state.utteranceChunks = [];
    state.utteranceSamples = 0;
    state.trailingSilenceFrames = 0;
    state.speechFrames = 0;
    return null;
  }
  const flushed = state.utteranceChunks;
  state.active = false;
  state.utteranceChunks = [];
  state.utteranceSamples = 0;
  state.trailingSilenceFrames = 0;
  state.speechFrames = 0;
  return flushed;
}

function startVadMicChunkSpeech(
  langMode: SpeechLanguageMode,
  callbacks: SpeechSessionCallbacks,
  sourceLanguage: SourceVoiceLanguage = "auto",
  apiEngine: "whisper" | "flash-lite" = "whisper"
): ActiveSpeechSession {
  let stopped = false;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  const vadState = createMicVadState();
  let inFlight = Promise.resolve();

  const submitBatch = async (batch: Float32Array[]) => {
    if (batch.length === 0) return;
    const rate = audioCtx?.sampleRate || 16000;
    const totalSamples = batch.reduce((acc, c) => acc + c.length, 0);
    const clipDurSec = Number((totalSamples / rate).toFixed(2));
    const { blob } = encodeWavFromFloat32(batch, rate);
    if (!blob) return;

    const srcMeta = resolveSourceLanguageMeta(sourceLanguage);
    callbacks.onInterim(
      sourceLanguage !== "auto"
        ? `កំពុងស្តាប់ (${srcMeta.nativeLabel.split("·")[0].trim()})...`
        : apiEngine === "flash-lite"
        ? "កំពុងស្តាប់ & បំបែកឃ្លា (Flash Lite)..."
        : "កំពុងស្តាប់ & បម្លែងតាម Whisper-Khmer..."
    );
    try {
      const res = await transcribeAudioBlobDetailed(
        blob,
        langMode,
        apiEngine,
        sourceLanguage,
        { durationSec: clipDurSec }
      );
      if (stopped) return;
      callbacks.onInterim("");
      const txt = res.transcript.trim();
      const orig = (res.originalTranscript || txt).trim();
      if (txt || orig) {
        callbacks.onFinal(txt || orig, {
          originalText: orig || txt,
          detectedLanguage: res.detectedLanguage,
          engineUsed:
            res.engineUsed ||
            (apiEngine === "flash-lite" ? "gemini-3.5-flash-lite-clone" : "whisper-keyless"),
        });
      }
    } catch (err) {
      if (!stopped) {
        callbacks.onInterim("");
        callbacks.onError(
          err instanceof Error
            ? err.message
            : apiEngine === "flash-lite"
            ? "មានបញ្ហាក្នុងការស្តាប់ & បំបែកឃ្លា Flash Lite"
            : "មានបញ្ហាក្នុងការបម្លែងសំឡេង Whisper-Khmer"
        );
      }
    }
  };

  const cleanup = () => {
    stopped = true;
    try {
      processor?.disconnect();
    } catch {
      // ignore
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    callbacks.onAudioLevel(0);
    callbacks.onInterim("");
    callbacks.onStatusChange("stopped");
  };

  (async () => {
    try {
      callbacks.onStatusChange("connecting");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (stopped) {
        cleanup();
        return;
      }
      audioCtx = new AudioContext({ sampleRate: 16000 });
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createMediaStreamSource(stream);
      processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      processor.onaudioprocess = (e) => {
        if (stopped) return;
        const channel = e.inputBuffer.getChannelData(0);
        const rate = audioCtx?.sampleRate || 16000;
        const { rms, flushedChunks } = stepMicVadFrame(vadState, channel, rate);
        callbacks.onAudioLevel(Math.min(1, rms * 5));
        if (vadState.active) {
          callbacks.onInterim("កំពុងស្តាប់ឃ្លានិយាយ...");
        }
        if (flushedChunks && flushedChunks.length > 0) {
          inFlight = inFlight.then(() => submitBatch(flushedChunks));
        }
      };

      callbacks.onStatusChange("listening");
    } catch (err) {
      callbacks.onError(
        err instanceof Error
          ? err.message
          : "មិនអាចបើកមីក្រូហ្វូនសម្រាប់ Whisper-Khmer STT បានទេ។"
      );
      cleanup();
    }
  })();

  return {
    stop: () => {
      if (!stopped) {
        const rate = audioCtx?.sampleRate || 16000;
        const remaining = flushMicVadRemaining(vadState, rate);
        inFlight = inFlight
          .then(() => (remaining ? submitBatch(remaining) : undefined))
          .finally(() => cleanup());
      } else {
        cleanup();
      }
    },
  };
}

/**
 * Keyless Whisper-Khmer Microphone Streaming (Pause-based Speech VAD chunking via /api/transcribe-audio?engine=whisper).
 */
export function startKeylessMicChunkSpeech(
  langMode: SpeechLanguageMode,
  callbacks: SpeechSessionCallbacks,
  sourceLanguage: SourceVoiceLanguage = "auto"
): ActiveSpeechSession {
  return startVadMicChunkSpeech(langMode, callbacks, sourceLanguage, "whisper");
}

/**
 * Cloned Gemini 3.5 Flash Lite Listen & Split Microphone Streaming (via /api/transcribe-audio?engine=flash-lite).
 */
export function startFlashLiteMicSpeech(
  langMode: SpeechLanguageMode,
  callbacks: SpeechSessionCallbacks,
  sourceLanguage: SourceVoiceLanguage = "auto"
): ActiveSpeechSession {
  return startVadMicChunkSpeech(langMode, callbacks, sourceLanguage, "flash-lite");
}

export function startGeminiLiveSpeech(
  langMode: SpeechLanguageMode,
  callbacks: SpeechSessionCallbacks,
  sourceLanguage: SourceVoiceLanguage = "auto"
): ActiveSpeechSession {
  let stopped = false;
  let ws: WebSocket | null = null;
  let audioCtx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let stream: MediaStream | null = null;

  const cleanup = () => {
    stopped = true;
    try {
      processor?.disconnect();
    } catch {
      // ignore
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
    ws = null;
    callbacks.onAudioLevel(0);
    callbacks.onInterim("");
    callbacks.onStatusChange("stopped");
  };

  (async () => {
    try {
      callbacks.onStatusChange("connecting");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (stopped) {
        cleanup();
        return;
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const translateFlag = langMode === "translate-km" ? "1" : "0";
      const wsUrl = `${protocol}//${window.location.host}/ws/transcribe?lang=${encodeURIComponent(
        langMode
      )}&sourceLang=${encodeURIComponent(sourceLanguage)}&translateToKm=${translateFlag}`;
      ws = new WebSocket(wsUrl);

      ws.onmessage = (event) => {
        if (stopped) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ready") {
            callbacks.onStatusChange("listening");
          } else if (msg.type === "interim" && typeof msg.text === "string") {
            callbacks.onInterim(msg.text);
          } else if (msg.type === "final" && typeof msg.text === "string") {
            callbacks.onInterim("");
            if (msg.text.trim() || (typeof msg.originalText === "string" && msg.originalText.trim())) {
              callbacks.onFinal(msg.text, {
                originalText:
                  typeof msg.originalText === "string" && msg.originalText.trim()
                    ? msg.originalText
                    : msg.text,
                detectedLanguage:
                  typeof msg.detectedLanguage === "string" ? msg.detectedLanguage : undefined,
                engineUsed: "gemini-live",
              });
            }
          } else if (msg.type === "error") {
            callbacks.onError(msg.message || "ការតភ្ជាប់ Gemini Live មានបញ្ហា។");
            cleanup();
          } else if (msg.type === "closed") {
            cleanup();
          }
        } catch {
          // ignore malformed ws message
        }
      };

      ws.onerror = () => {
        if (!stopped) {
          callbacks.onError("មិនអាចភ្ជាប់ទៅកាន់សេវាកម្មបម្លែងសំឡេងផ្ទាល់បានទេ។");
          cleanup();
        }
      };

      ws.onclose = () => {
        if (!stopped) {
          cleanup();
        }
      };

      audioCtx = new AudioContext({ sampleRate: 16000 });
      const source = audioCtx.createMediaStreamSource(stream);
      processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      processor.onaudioprocess = (e) => {
        if (stopped) return;
        const channel = e.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < channel.length; i++) {
          sum += channel[i] * channel[i];
        }
        const rms = Math.sqrt(sum / channel.length);
        callbacks.onAudioLevel(Math.min(1, rms * 5));
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "audio",
              data: float32ToBase64Pcm16(channel),
            })
          );
        }
      };
    } catch (err) {
      callbacks.onError(
        err instanceof Error ? err.message : "មិនអាចបើកមីក្រូហ្វូនសម្រាប់ Gemini Live បានទេ។"
      );
      cleanup();
    }
  })();

  return {
    stop: cleanup,
  };
}

export interface WavClipRecorder {
  stopAndBuildWav: () => Promise<Blob | null>;
  cancel: () => void;
}

export async function startWavClipRecorder(): Promise<WavClipRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const audioCtx = new AudioContext({ sampleRate: 16000 });
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }
  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;
  const chunks: Float32Array[] = [];
  let finished = false;

  processor.onaudioprocess = (e) => {
    if (finished) return;
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(audioCtx.destination);

  const cleanup = async () => {
    finished = true;
    try {
      processor.disconnect();
      source.disconnect();
      silentGain.disconnect();
    } catch {
      // ignore
    }
    stream.getTracks().forEach((t) => t.stop());
    try {
      await audioCtx.close();
    } catch {
      // ignore
    }
  };

  return {
    stopAndBuildWav: async () => {
      const rate = audioCtx.sampleRate || 16000;
      await cleanup();
      const { blob, reason } = encodeWavFromFloat32(chunks, rate);
      if (!blob) {
        if (reason === "silent") {
          throw new Error(
            "មិនឮសំឡេងពីមីក្រូហ្វូនទេ។ សូមពិនិត្យមីក្រូហ្វូនរបស់អ្នក ហើយនិយាយម្តងទៀត។"
          );
        }
        return null;
      }
      return blob;
    },
    cancel: () => {
      void cleanup();
    },
  };
}

async function blobToBase64AndMime(
  blob: Blob
): Promise<{ base64: string; mimeType: string }> {
  if (!blob || blob.size < 128) {
    throw new Error("ទិន្នន័យសំឡេងទទេ ឬខ្លីពេក។ សូមសាកល្បងថត ឬជ្រើសរើសឯកសារម្តងទៀត។");
  }

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      const raw = (commaIdx >= 0 ? result.slice(commaIdx + 1) : result).trim();
      if (!raw) {
        reject(new Error("ទិន្នន័យសំឡេងទទេ ឬមិនអាចអានបាន។"));
        return;
      }
      resolve(raw);
    };
    reader.onerror = () => reject(new Error("មិនអាចអានឯកសារសំឡេងបានទេ។"));
    reader.readAsDataURL(blob);
  });

  const fileName = blob instanceof File ? blob.name.toLowerCase() : "";
  let resolvedMime = (blob.type || "").split(";")[0].trim().toLowerCase();
  if (!resolvedMime || resolvedMime === "application/octet-stream") {
    if (fileName.endsWith(".mp4")) resolvedMime = "video/mp4";
    else if (fileName.endsWith(".mov")) resolvedMime = "video/quicktime";
    else if (fileName.endsWith(".webm")) resolvedMime = "video/webm";
    else if (fileName.endsWith(".mp3")) resolvedMime = "audio/mp3";
    else if (fileName.endsWith(".wav")) resolvedMime = "audio/wav";
    else if (fileName.endsWith(".m4a")) resolvedMime = "audio/mp4";
    else if (fileName.endsWith(".aac")) resolvedMime = "audio/aac";
    else if (fileName.endsWith(".ogg")) resolvedMime = "audio/ogg";
    else if (fileName.endsWith(".flac")) resolvedMime = "audio/flac";
    else resolvedMime = "audio/wav";
  }

  return { base64, mimeType: resolvedMime };
}

export interface PrecisionTranscriptionOptions {
  precision?: VoiceAnalysisPrecision;
  previousContext?: string;
  glossary?: string;
  durationSec?: number;
  onChunkPhrases?: (
    phrases: TimedPhraseInput[],
    meta: { chunkIndex: number; totalChunks: number; detectedLanguage?: string }
  ) => void;
  onChunkSegments?: (
    segments: SpeakerSegment[],
    meta: { chunkIndex: number; totalChunks: number }
  ) => void;
}

async function transcribeAudioBase64Detailed(
  base64: string,
  mimeType: string,
  languageHint: SpeechLanguageMode,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  options: PrecisionTranscriptionOptions = {}
): Promise<TranscribeAudioResult> {
  const precision: VoiceAnalysisPrecision = options.precision ?? "meticulous";
  const data = await fetchJsonSafe<{
    transcript?: string;
    originalTranscript?: string;
    detectedLanguage?: string;
    engineUsed?: string;
    phrases?: TimedPhraseInput[];
    wordCount?: number;
    precision?: VoiceAnalysisPrecision;
  }>(
    "/api/transcribe-audio",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType,
        languageHint: toApiLanguageHint(languageHint, sourceLanguage),
        sourceLanguage,
        translateToKhmer: languageHint === "translate-km",
        engine,
        precision,
        ...(typeof options.durationSec === "number" && options.durationSec > 0
          ? { durationSec: options.durationSec }
          : {}),
        ...(options.previousContext ? { previousContext: options.previousContext } : {}),
        ...(options.glossary ? { glossary: options.glossary } : {}),
      }),
    },
    { fallbackError: "មិនអាចបម្លែងសំឡេងជាអត្ថបទបានទេ។" }
  );
  const rawPhrases = Array.isArray(data.phrases)
    ? data.phrases
        .map((p, idx) => {
          if (!p) return null;
          const rawOrig = String(p.originalText || "").trim();
          const cleanedOrig =
            idx === 0 && options.previousContext
              ? stripPreviousContextEcho(rawOrig, options.previousContext)
              : sanitizeTranscriptText(rawOrig);
          const cleanedKm =
            typeof p.khmerText === "string" && p.khmerText.trim()
              ? sanitizeTranscriptText(p.khmerText)
              : "";
          if (!cleanedOrig) return null;
          return {
            startSec: Number.isFinite(Number(p.startSec)) ? Math.max(0, Number(p.startSec)) : 0,
            endSec: Number.isFinite(Number(p.endSec)) ? Math.max(0.2, Number(p.endSec)) : 1.5,
            originalText: cleanedOrig,
            ...(cleanedKm ? { khmerText: cleanedKm } : {}),
          };
        })
        .filter((p): p is TimedPhraseInput => p !== null)
    : undefined;
  const phrases = rawPhrases && rawPhrases.length > 0 ? rawPhrases : undefined;
  const fallbackOrig =
    phrases && phrases.length > 0
      ? phrases.map((p) => p.originalText).join("\n")
      : stripPreviousContextEcho(
          data.originalTranscript ?? data.transcript ?? "",
          options.previousContext
        );
  const fallbackTranscript =
    phrases && phrases.length > 0
      ? phrases
          .map((p) => (languageHint === "translate-km" ? p.khmerText || p.originalText : p.originalText))
          .join("\n")
      : sanitizeTranscriptText(data.transcript ?? "") || fallbackOrig;
  const wordCount = computeWordCountSmart(fallbackOrig || fallbackTranscript);
  return {
    transcript: fallbackTranscript,
    originalTranscript: fallbackOrig || undefined,
    detectedLanguage: data.detectedLanguage,
    engineUsed: data.engineUsed,
    phrases,
    wordCount,
    precision: data.precision ?? precision,
  };
}

export async function transcribeAudioBlobDetailed(
  blob: Blob,
  languageHint: SpeechLanguageMode,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  options: PrecisionTranscriptionOptions = {}
): Promise<TranscribeAudioResult> {
  const { base64, mimeType } = await blobToBase64AndMime(blob);
  return transcribeAudioBase64Detailed(
    base64,
    mimeType,
    languageHint,
    engine,
    sourceLanguage,
    options
  );
}

export async function transcribeMediaFileDetailed(
  file: File,
  languageHint: SpeechLanguageMode,
  onProgress?: (stage: string) => void,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  options: PrecisionTranscriptionOptions = {}
): Promise<TranscribeAudioResult> {
  if (!file || file.size < 128) {
    throw new Error("ឯកសារនេះទទេ ឬមានទំហំតូចពេកមិនអាចបម្លែងបានទេ។");
  }

  const precision: VoiceAnalysisPrecision = options.precision ?? "meticulous";
  const isFlashLite = engine === "flash-lite";
  const targetChunkSec = isFlashLite ? 35 : precision === "meticulous" ? 26 : 45;

  try {
    onProgress?.(
      isFlashLite
        ? "កំពុងទាញយកសំឡេង & បែងចែកឃ្លារហ័ស (ស្ទីល Gemini 3.5 Flash Lite)..."
        : precision === "meticulous"
        ? "កំពុងទាញយកសំឡេង & បែងចែកតាមចន្លោះស្ងាត់ (ម្មត់ចត់ ១ពាក្យៗ)..."
        : "កំពុងទាញយកសំឡេងពីឯកសារដើម្បីបម្លែងជាអត្ថបទ..."
    );
    const analysis = await analyzeMediaAudio(file, 35, targetChunkSec);
    if (!analysis.chunks || analysis.chunks.length === 0) {
      throw new Error("មិនមានសំឡេងនិយាយត្រូវបានរកឃើញនៅក្នុងឯកសារនេះទេ។");
    }

    const totalChunks = analysis.chunks.length;
    const transcripts: string[] = [];
    const originals: string[] = [];
    let allPhrases: TimedPhraseInput[] = [];
    let detectedLanguage: string | undefined;
    let engineUsed: string | undefined;
    let previousContext = options.previousContext || "";

    for (let idx = 0; idx < totalChunks; idx++) {
      const chunk = analysis.chunks[idx];
      onProgress?.(
        totalChunks > 1
          ? isFlashLite
            ? `កំពុងស្តាប់ & បំបែកឃ្លា Flash Lite (ភាគ ${idx + 1}/${totalChunks})...`
            : `កំពុងស្ដាប់វិភាគ ១ពាក្យៗ (ភាគ ${idx + 1}/${totalChunks})...`
          : isFlashLite
            ? "កំពុងស្តាប់ & បំបែកឃ្លា (ស្ទីល Gemini 3.5 Flash Lite)..."
            : precision === "meticulous"
            ? "កំពុងស្ដាប់វិភាគសំឡេងដើម ១ពាក្យៗ យ៉ាងម្មត់ចត់..."
            : "កំពុងបម្លែងសំឡេងជាអត្ថបទដើម..."
      );

      const chunkRes = await transcribeAudioBase64Detailed(
        chunk.wavBase64,
        "audio/wav",
        languageHint,
        engine,
        sourceLanguage,
        {
          precision,
          durationSec: chunk.durationSec,
          previousContext,
          glossary: options.glossary,
        }
      );

      if (chunkRes.transcript.trim()) transcripts.push(chunkRes.transcript.trim());
      const chunkOriginal = (chunkRes.originalTranscript || chunkRes.transcript || "").trim();
      if (chunkOriginal) {
        originals.push(chunkOriginal);
        previousContext = extractTailContext(originals.join(" "));
      }

      if (chunkRes.detectedLanguage && !detectedLanguage) {
        detectedLanguage = chunkRes.detectedLanguage;
      }
      if (chunkRes.engineUsed) engineUsed = chunkRes.engineUsed;

      if (chunkRes.phrases && chunkRes.phrases.length > 0) {
        const offsetPhrases: TimedPhraseInput[] = chunkRes.phrases.map((p) => ({
          ...p,
          startSec: Number((p.startSec + chunk.offsetSec).toFixed(2)),
          endSec: Number((p.endSec + chunk.offsetSec).toFixed(2)),
        }));
        allPhrases = deduplicateBoundaryPhrases(allPhrases, offsetPhrases);
        options.onChunkPhrases?.(allPhrases, {
          chunkIndex: idx,
          totalChunks,
          detectedLanguage,
        });
      }
    }

    const combinedTranscript =
      languageHint === "translate-km" && allPhrases.some((p) => p.khmerText?.trim())
        ? allPhrases
            .map((p) => (p.khmerText || p.originalText).trim())
            .filter(Boolean)
            .join("\n")
        : allPhrases.length > 0
          ? allPhrases.map((p) => p.originalText.trim()).filter(Boolean).join("\n")
          : transcripts.join("\n").trim();

    const combinedOriginal =
      allPhrases.length > 0
        ? allPhrases.map((p) => p.originalText.trim()).filter(Boolean).join("\n")
        : originals.join("\n").trim() || undefined;

    return {
      transcript: combinedTranscript || transcripts.join("\n").trim(),
      originalTranscript: combinedOriginal,
      detectedLanguage,
      engineUsed,
      phrases: allPhrases.length > 0 ? allPhrases : undefined,
      wordCount: computeWordCountSmart(combinedOriginal || combinedTranscript),
      precision,
    };
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === "មិនមានសំឡេងនិយាយត្រូវបានរកឃើញនៅក្នុងឯកសារនេះទេ។"
    ) {
      throw err;
    }
    if (file.size > 20 * 1024 * 1024) {
      throw err instanceof Error
        ? err
        : new Error("ឯកសារមានទំហំធំពេក សូមជ្រើសឯកសារតូចជាង 20MB។");
    }
    onProgress?.("កំពុងផ្ញើឯកសារដើម្បីបម្លែងជាអត្ថបទ...");
    return transcribeAudioBlobDetailed(file, languageHint, engine, sourceLanguage, options);
  }
}

export async function polishKhmerText(
  text: string,
  engine: SpeechApiEngine = "auto"
): Promise<string> {
  const data = await fetchJsonSafe<{ polishedText?: string }>(
    "/api/polish-khmer",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, engine }),
    },
    { fallbackError: "មិនអាចកែសម្រួលអក្ខរាវិរុទ្ធបានទេ។" }
  );
  return data.polishedText ?? text;
}

export async function translateTranscriptMultilingual(
  text: string,
  targetLanguages: string[],
  engine: SpeechApiEngine = "auto"
): Promise<TranslatedOutputItem[]> {
  const data = await fetchJsonSafe<{ translations?: TranslatedOutputItem[] }>(
    "/api/translate-multilingual",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, targetLanguages, engine }),
    },
    { fallbackError: "មិនអាចបកប្រែអត្ថបទទៅច្រើនភាសាបានទេ។" }
  );
  return Array.isArray(data.translations) ? data.translations : [];
}

export interface ExistingSpeakerHint {
  speakerId: string;
  speakerLabel: string;
  gender: SpeakerGender;
  ageGroup?: SpeakerAgeGroup;
}

async function analyzeSpeakersBase64(
  base64: string,
  mimeType: string,
  languageHint: SpeechLanguageMode,
  offsetSeconds = 0,
  translateToKhmer = false,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  existingSpeakers?: ExistingSpeakerHint[],
  options: PrecisionTranscriptionOptions = {}
): Promise<SpeakerSegment[]> {
  const precision: VoiceAnalysisPrecision = options.precision ?? "meticulous";
  const data = await fetchJsonSafe<{ segments?: SpeakerSegment[] }>(
    "/api/analyze-speakers",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType,
        languageHint: toApiLanguageHint(languageHint, sourceLanguage),
        sourceLanguage,
        offsetSeconds,
        translateToKhmer,
        engine,
        precision,
        ...(typeof options.durationSec === "number" && options.durationSec > 0
          ? { durationSec: options.durationSec }
          : {}),
        ...(options.previousContext ? { previousContext: options.previousContext } : {}),
        ...(options.glossary ? { glossary: options.glossary } : {}),
        ...(existingSpeakers && existingSpeakers.length > 0
          ? { existingSpeakers }
          : {}),
      }),
    },
    { fallbackError: "មិនអាចវិភាគសំឡេង ប្រុស / ស្រី / ចាស់ / ក្មេង បានទេ។" }
  );
  const rawSegs = Array.isArray(data.segments) ? data.segments : [];
  const cleanedSegs: SpeakerSegment[] = [];
  for (let idx = 0; idx < rawSegs.length; idx++) {
    const seg = rawSegs[idx];
    if (!seg) continue;
    const cleanedText =
      idx === 0 && options.previousContext
        ? stripPreviousContextEcho(String(seg.text || ""), options.previousContext)
        : sanitizeTranscriptText(String(seg.text || ""));
    if (!cleanedText) continue;
    const nextTranslations = seg.translations
      ? Object.fromEntries(
          Object.entries(seg.translations)
            .map(([k, v]) => [k, sanitizeTranscriptText(String(v || ""))])
            .filter(([, v]) => v.length > 0)
        )
      : undefined;
    const nextSeg: SpeakerSegment = {
      id: seg.id,
      speakerId: seg.speakerId,
      speakerLabel: seg.speakerLabel,
      gender: seg.gender,
      ageGroup: normalizeSpeakerAgeGroup(seg.ageGroup, seg.speakerLabel),
      startSec: seg.startSec,
      endSec: seg.endSec,
      text: cleanedText,
      ...(nextTranslations && Object.keys(nextTranslations).length > 0
        ? { translations: nextTranslations }
        : {}),
    };
    cleanedSegs.push(nextSeg);
  }
  return cleanedSegs;
}

export async function analyzeSpeakersInAudioBlob(
  blob: Blob,
  languageHint: SpeechLanguageMode,
  offsetSeconds = 0,
  translateToKhmer = false,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  existingSpeakers?: ExistingSpeakerHint[],
  options: PrecisionTranscriptionOptions = {}
): Promise<SpeakerSegment[]> {
  const { base64, mimeType } = await blobToBase64AndMime(blob);
  return analyzeSpeakersBase64(
    base64,
    mimeType,
    languageHint,
    offsetSeconds,
    translateToKhmer,
    engine,
    sourceLanguage,
    existingSpeakers,
    options
  );
}

export async function analyzeSpeakersInMediaFile(
  file: File,
  languageHint: SpeechLanguageMode,
  onProgress?: (stage: string) => void,
  translateToKhmer = false,
  engine: SpeechApiEngine = "auto",
  sourceLanguage: SourceVoiceLanguage = "auto",
  options: PrecisionTranscriptionOptions = {}
): Promise<SpeakerSegment[]> {
  if (!file || file.size < 128) {
    throw new Error("ឯកសារនេះទទេ ឬមានទំហំតូចពេកមិនអាចវិភាគបានទេ។");
  }
  const isTranslateKh = translateToKhmer || languageHint === "translate-km";
  const precision: VoiceAnalysisPrecision = options.precision ?? "meticulous";
  const isFlashLite = engine === "flash-lite";
  const targetChunkSec = isFlashLite ? 35 : precision === "meticulous" ? 26 : 45;

  try {
    onProgress?.(
      isFlashLite
        ? "កំពុងរៀបចំសំឡេងសម្រាប់បំបែកតួអង្គ ប្រុស/ស្រី/ចាស់/ក្មេង (Gemini 3.5 Flash Lite)..."
        : isTranslateKh
        ? "កំពុងរៀបចំសំឡេងដើម្បីបំបែកតួអង្គ & បកប្រែ ១ពាក្យៗ..."
        : "កំពុងរៀបចំសំឡេងដើម្បីវិភាគតួអង្គ ប្រុស / ស្រី / ចាស់ / ក្មេង យ៉ាងម្មត់ចត់..."
    );
    const analysis = await analyzeMediaAudio(file, 35, targetChunkSec);
    if (!analysis.chunks || analysis.chunks.length === 0) {
      throw new Error("មិនមានសំឡេងនិយាយត្រូវបានរកឃើញនៅក្នុងឯកសារនេះទេ។");
    }

    const totalChunks = analysis.chunks.length;
    let allSegments: SpeakerSegment[] = [];
    const knownSpeakerMap = new Map<string, ExistingSpeakerHint>();
    let previousContext = options.previousContext || "";

    for (let idx = 0; idx < totalChunks; idx++) {
      const chunk = analysis.chunks[idx];
      onProgress?.(
        totalChunks > 1
          ? isFlashLite
            ? `កំពុងស្តាប់ & បំបែកតួអង្គ Flash Lite (ភាគ ${idx + 1}/${totalChunks})...`
            : `កំពុងវិភាគតួអង្គ & ស្រង់សំឡេង ១ពាក្យៗ (ភាគ ${idx + 1}/${totalChunks})...`
          : isFlashLite
            ? "កំពុងស្តាប់ & បំបែកតួអង្គ (ស្ទីល Gemini 3.5 Flash Lite)..."
            : precision === "meticulous"
            ? "កំពុងវិភាគតួអង្គ & ស្រង់សំឡេង ១ពាក្យៗ តាមវិនាទី..."
            : "កំពុងវិភាគសំឡេង ប្រុស / ស្រី / ចាស់ / ក្មេង តាមឃ្លា និងវិនាទី..."
      );
      const chunkSegments = await analyzeSpeakersBase64(
        chunk.wavBase64,
        "audio/wav",
        languageHint,
        chunk.offsetSec,
        isTranslateKh,
        engine,
        sourceLanguage,
        Array.from(knownSpeakerMap.values()),
        {
          precision,
          durationSec: chunk.durationSec,
          previousContext,
          glossary: options.glossary,
        }
      );
      for (const seg of chunkSegments) {
        if (seg.speakerId && !knownSpeakerMap.has(seg.speakerId)) {
          knownSpeakerMap.set(seg.speakerId, {
            speakerId: seg.speakerId,
            speakerLabel: seg.speakerLabel,
            gender: seg.gender,
            ageGroup: seg.ageGroup,
          });
        }
      }
      if (chunkSegments.length > 0) {
        allSegments = deduplicateBoundaryPhrases(allSegments, chunkSegments);
        previousContext = extractTailContext(
          allSegments
            .slice(-3)
            .map((s) => s.text)
            .join(" ")
        );
        options.onChunkSegments?.(
          [...allSegments].sort((a, b) => a.startSec - b.startSec),
          { chunkIndex: idx, totalChunks }
        );
      }
    }

    if (allSegments.length === 0) {
      throw new Error("មិនមានសំឡេងនិយាយត្រូវបានរកឃើញនៅក្នុងឯកសារនេះទេ។");
    }
    return [...allSegments].sort((a, b) => a.startSec - b.startSec);
  } catch (extractErr) {
    if (
      extractErr instanceof Error &&
      extractErr.message === "មិនមានសំឡេងនិយាយត្រូវបានរកឃើញនៅក្នុងឯកសារនេះទេ។"
    ) {
      throw extractErr;
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error("ឯកសារមានទំហំធំជាង 20MB។ សូមសាកល្បងឯកសារតូចជាងនេះ ឬឯកសារ MP3/WAV។");
    }
    return analyzeSpeakersInAudioBlob(
      file,
      languageHint,
      0,
      isTranslateKh,
      engine,
      sourceLanguage,
      undefined,
      options
    );
  }
}

export async function translateSpeakerSegments(
  segments: SpeakerSegment[],
  targetLanguages: string[],
  onProgress?: (stage: string) => void,
  engine: SpeechApiEngine = "auto"
): Promise<SpeakerSegment[]> {
  if (segments.length === 0 || targetLanguages.length === 0) {
    return segments;
  }

  const batchSize = 35;
  const totalBatches = Math.ceil(segments.length / batchSize);
  const mergedTranslations: Record<string, Record<string, string>> = {};

  for (let b = 0; b < totalBatches; b++) {
    const slice = segments.slice(b * batchSize, (b + 1) * batchSize);
    onProgress?.(
      totalBatches > 1
        ? `កំពុងបកប្រែឃ្លាតួអង្គ (${b + 1}/${totalBatches})...`
        : "កំពុងបកប្រែឃ្លាតួអង្គទៅច្រើនភាសា..."
    );
    const data = await fetchJsonSafe<{
      translationsBySegment?: Record<string, Record<string, string>>;
    }>(
      "/api/translate-speaker-segments",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: slice.map((s) => ({
            id: s.id,
            speakerLabel: s.speakerLabel,
            gender: s.gender,
            ageGroup: s.ageGroup || "adult",
            text: s.text,
          })),
          targetLanguages,
          engine,
        }),
      },
      { fallbackError: "មិនអាចបកប្រែឃ្លាសំឡេងតួអង្គបានទេ។" }
    );
    const map = data.translationsBySegment ?? {};
    for (const segId of Object.keys(map)) {
      mergedTranslations[segId] = {
        ...(mergedTranslations[segId] ?? {}),
        ...map[segId],
      };
    }
  }

  return segments.map((s) => ({
    ...s,
    translations: {
      ...(s.translations ?? {}),
      ...(mergedTranslations[s.id] ?? {}),
    },
  }));
}

export function formatTimestampSec(seconds: number): string {
  const safe = Math.max(0, seconds);
  const totalTenths = Math.round(safe * 10);
  const mins = Math.floor(totalTenths / 600);
  const wholeSecs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(mins).padStart(2, "0")}:${String(wholeSecs).padStart(2, "0")}.${tenths}`;
}

export function formatDiarizedScript(
  segments: SpeakerSegment[],
  langMode: "original" | "all" | string = "original"
): string {
  return segments
    .map((s) => {
      const header = `[${formatTimestampSec(s.startSec)} – ${formatTimestampSec(
        s.endSec
      )}] ${s.speakerLabel}:`;
      if (langMode === "original") return `${header} ${s.text}`;
      if (langMode === "all") {
        const trLines = Object.entries(s.translations ?? {})
          .map(([code, txt]) => {
            const meta = TARGET_TRANSLATION_LANGUAGES.find((l) => l.code === code);
            const label = meta ? meta.labelKh : code.toUpperCase();
            return `  - ${label}: ${txt}`;
          })
          .join("\n");
        return trLines ? `${header} ${s.text}\n${trLines}` : `${header} ${s.text}`;
      }
      return `${header} ${s.translations?.[langMode] || s.text}`;
    })
    .join("\n");
}

function toSrtTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function formatDiarizedSrt(
  segments: SpeakerSegment[],
  langMode: "original" | "all" | string = "original"
): string {
  return segments
    .map((s, i) => {
      let body = s.text;
      if (langMode === "all") {
        const extra = Object.values(s.translations ?? {}).filter(Boolean);
        body = [s.text, ...extra].join("\n");
      } else if (langMode !== "original") {
        body = s.translations?.[langMode] || s.text;
      }
      return `${i + 1}\n${toSrtTime(s.startSec)} --> ${toSrtTime(s.endSec)}\n[${
        s.speakerLabel
      }] ${body}\n`;
    })
    .join("\n");
}
