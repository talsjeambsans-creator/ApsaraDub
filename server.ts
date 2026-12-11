import dotenv from "dotenv";
dotenv.config({ quiet: true });
import express from "express";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import {
  GoogleGenAI,
  InteractionStatus,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from "@google/genai";
import { WebSocket, WebSocketServer } from "ws";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import {
  analyzeWavWindowAcoustics,
  decodeMediaBufferTo16kPcm,
  detectTextLanguageHint,
  splitTextByWordsLimit,
  transcribeAudioKeyless,
  translateLinesKeylessBatch,
  translateSingleKeyless,
  type SttLanguage,
} from "./src/server/keylessStt.ts";
import {
  executeWithModelAndKeylessFallback,
  GEMINI_FLASH_LITE_MODEL,
  GEMINI_HYDROGEN_MODEL,
  GEMINI_TRANSCRIBE_MODEL,
  isAuthKeyError,
  isDailyQuotaError,
  isQuotaOrUnavailableError,
  ModelQuotaTracker,
  resolveStudioFileModelRoute,
  type GeminiStudioModel,
} from "./src/server/geminiFallback.ts";
import {
  polishKhmerDeterministic,
  stripStrayThaiFromKhmer,
} from "./src/utils/khmerVoiceCommands.ts";
import {
  buildTranslationSystemInstruction,
  condenseTranslationPreserveMeaning,
} from "./src/utils/conciseTranslation.ts";
import {
  computeWordCountSmart,
  evaluateVerbatimCoverage,
  normalizeGlossaryTerms,
  type VoiceAnalysisPrecision,
} from "./src/utils/voiceTypingPrecision.ts";
import {
  buildFlashLiteListenSplitPrompt,
  normalizeFlashLitePhrases,
  normalizeFlashLiteSpeakerSegments,
  type RawFlashLitePhraseItem,
} from "./src/utils/flashLiteSplitStyle.ts";
import {
  formatDefaultKhmerSpeakerLabel,
  inferSpeakerGenderFromLabel,
  isGenericDefaultSpeakerLabel,
  normalizeSpeakerAgeGroup,
  type SpeakerAgeGroup,
} from "./src/utils/speakerBridge.ts";
import {
  isWavWindowSilent,
  measureWavPcmWindowRms,
  sanitizeTranscriptText,
  stripPreviousContextEcho,
} from "./src/utils/nonVideoTextFilter.ts";
import {
  applySpeedAndPitchToWav,
  createCustomClonedVoice,
  deleteCustomVoice,
  getCustomVoiceById,
  getCustomVoicesDir,
  isValidCustomVoiceFilename,
  listCustomVoices,
  prepareCleanCloneSampleWav,
  resolveCustomVoicePath,
  transcodeWavToMp3,
  updateCustomVoiceMetadata,
} from "./src/server/keylessVoiceClone.ts";
import {
  APSARA_MANIFEST_PATHS,
  APSARA_PRIMARY_RAW_BASE,
  APSARA_REPO_SLUG,
  APSARA_REPO_URL,
  buildApsaraAssetCandidateUrls,
  buildManifestCandidateUrls,
  pickGeminiPrebuiltVoice,
  sanitizeApsaraAssetFilename,
  validateLocalVoxBridgeUrl,
} from "./src/utils/apsaraRepoSync.ts";
import {
  analyzePcm16kAcoustics,
  buildAcousticClonePlan,
  hasAudibleWavSignal,
  lookupBuiltinApsara23Profile,
  normalizeWavVoiceClarity,
  resolveTargetVoiceAcousticProfile,
  type PcmAcousticStats,
  type VoiceAcousticProfile,
} from "./src/server/apsaraAcousticProfile.ts";

import {
  DEFAULT_VOXCPM2_KHMER_PRESETS,
  VOXCPM2_KHMER_DEFAULT_MODEL,
  VOXCPM2_KHMER_RAW_BASE,
  VOXCPM2_KHMER_REPO_FILES,
  VOXCPM2_KHMER_REPO_SLUG,
  VOXCPM2_KHMER_REPO_URL,
  buildVoxCpm2RawFileUrl,
  concatenateWavBuffersWithPause,
  isSupportedVoxCpm2Model,
  parseVoxCpm2KhmerScriptMeta,
  resolveVoxCpm2StyleParams,
  sanitizeVoxCpm2RepoFilePath,
  splitKhmerSentences,
  type VoxCpm2KhmerPresetEntry,
  type VoxCpm2KhmerSyncStatus,
  type VoxCpm2ModelId,
} from "./src/utils/voxcpm2KhmerRepo.ts";
import { handleApiRequest as handleSocialDownloaderApiRequest } from "./src/server/socialDownloader/downloader.ts";
import { handleAiThumbnail } from "./src/server/socialDownloader/aiThumbnail.ts";
import { handleTranslateRequest as handleSocialTranslateRequest } from "./src/server/socialDownloader/translation.ts";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";

const APSARA_GITHUB_RAW_BASE = APSARA_PRIMARY_RAW_BASE;
const APSARAVOX_LOCAL_URL = validateLocalVoxBridgeUrl(process.env.APSARAVOX_LOCAL_URL);
const VOXCPM_PRIMARY_URL =
  process.env.VOXCPM_BASE_URL?.replace(/\/+$/, "") ||
  "https://openbmb-voxcpm-demo.hf.space";
const VOXCPM_KHMER_SPACE_URL =
  process.env.VOXCPM_KHMER_SPACE_URL?.replace(/\/+$/, "") ||
  "https://ravuthz-voxcpm-km.hf.space";
const VOXCPM2_VENDOR_DIR = path.join(__dirname, "vendor", "voxcpm2-khmer-tts");
let voxCpmZeroGpuCooldownUntil = 0;
let voxCpmBusyCooldownUntil = 0;

let voxCpm2SyncState: VoxCpm2KhmerSyncStatus = {
  connected: false,
  standalone: true,
  repoUrl: VOXCPM2_KHMER_REPO_URL,
  repoSlug: VOXCPM2_KHMER_REPO_SLUG,
  rawBaseUrl: VOXCPM2_KHMER_RAW_BASE,
  syncMethod: "bundled-fallback",
  commitSha: null,
  syncedAt: "",
  localDir: VOXCPM2_VENDOR_DIR,
  syncedFiles: [],
  presets: { ...DEFAULT_VOXCPM2_KHMER_PRESETS },
  scriptMeta: parseVoxCpm2KhmerScriptMeta(""),
  localPythonReady: false,
  localPythonPath: null,
  localBridgeReady: Boolean(APSARAVOX_LOCAL_URL),
  remoteSpaceUrl: VOXCPM_PRIMARY_URL,
  khmerSpaceUrl: VOXCPM_KHMER_SPACE_URL,
};
let voxCpm2SyncInFlight: Promise<VoxCpm2KhmerSyncStatus> | null = null;

async function detectLocalVoxCpm2Python(): Promise<{
  ready: boolean;
  pythonPath: string | null;
}> {
  const candidates = Array.from(
    new Set(
      [
        process.env.VOXCPM2_PYTHON?.trim(),
        path.join(os.homedir(), "voxcpm2-khmer", ".venv", "bin", "python"),
        path.join(os.homedir(), "voxcpm2-khmer", ".venv", "Scripts", "python.exe"),
        "python3",
        "python",
      ].filter((p): p is string => Boolean(p))
    )
  );
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(
        bin,
        ["-c", "import importlib.util; print('OK' if importlib.util.find_spec('voxcpm') else 'NO')"],
        { timeout: 3500 }
      );
      if (stdout.trim() === "OK") {
        return { ready: true, pythonPath: bin };
      }
    } catch {
      // candidate unavailable
    }
  }
  return { ready: false, pythonPath: null };
}

async function checkLocalBridgeReachable(urlStr: string | null): Promise<boolean> {
  if (!urlStr) return false;
  try {
    const res = await fetch(`${urlStr}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) return true;
  } catch {
    // ignore
  }
  try {
    const res = await fetch(urlStr, { signal: AbortSignal.timeout(1500) });
    return res.status < 500;
  } catch {
    return false;
  }
}

async function syncVoxCpm2KhmerRepo(
  forceSync = false,
  overrideLocalBridgeUrl?: string | null
): Promise<VoxCpm2KhmerSyncStatus> {
  if (!forceSync && voxCpm2SyncState.connected && voxCpm2SyncState.syncedFiles.length > 0) {
    if (overrideLocalBridgeUrl !== undefined) {
      const validBridge = validateLocalVoxBridgeUrl(overrideLocalBridgeUrl) || APSARAVOX_LOCAL_URL;
      const bridgeReady = await checkLocalBridgeReachable(validBridge);
      voxCpm2SyncState = {
        ...voxCpm2SyncState,
        localBridgeReady: bridgeReady,
      };
    }
    return voxCpm2SyncState;
  }
  if (voxCpm2SyncInFlight) return voxCpm2SyncInFlight;

  voxCpm2SyncInFlight = (async () => {
    fs.mkdirSync(path.dirname(VOXCPM2_VENDOR_DIR), { recursive: true });
    let syncMethod: VoxCpm2KhmerSyncStatus["syncMethod"] = "bundled-fallback";
    let commitSha: string | null = null;
    let syncError: string | undefined;

    try {
      const gitDir = path.join(VOXCPM2_VENDOR_DIR, ".git");
      if (fs.existsSync(gitDir)) {
        await execFileAsync(
          "git",
          ["-C", VOXCPM2_VENDOR_DIR, "pull", "--ff-only", "origin", "main"],
          { timeout: 15000 }
        );
        syncMethod = "git-pull";
      } else {
        if (fs.existsSync(VOXCPM2_VENDOR_DIR)) {
          fs.rmSync(VOXCPM2_VENDOR_DIR, { recursive: true, force: true });
        }
        await execFileAsync(
          "git",
          ["clone", "--depth", "1", VOXCPM2_KHMER_REPO_URL, VOXCPM2_VENDOR_DIR],
          { timeout: 20000 }
        );
        syncMethod = "git-clone";
      }
      const { stdout: shaOut } = await execFileAsync(
        "git",
        ["-C", VOXCPM2_VENDOR_DIR, "rev-parse", "--short", "HEAD"],
        { timeout: 4000 }
      );
      commitSha = shaOut.trim() || null;
    } catch (gitErr) {
      // Fallback: pull all repo files over HTTPS raw GitHub directly
      try {
        fs.mkdirSync(VOXCPM2_VENDOR_DIR, { recursive: true });
        let fetchedCount = 0;
        await Promise.all(
          VOXCPM2_KHMER_REPO_FILES.map(async (relPath) => {
            const rawUrl = buildVoxCpm2RawFileUrl(relPath);
            const resp = await fetch(rawUrl, { signal: AbortSignal.timeout(10000) });
            if (!resp.ok) return;
            const text = await resp.text();
            const destPath = path.join(VOXCPM2_VENDOR_DIR, relPath);
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
            fs.writeFileSync(destPath, text, "utf-8");
            fetchedCount++;
          })
        );
        if (fetchedCount > 0) {
          syncMethod = "raw-github";
        } else {
          syncError = gitErr instanceof Error ? gitErr.message : "Failed syncing voxcpm2-khmer-tts";
        }
      } catch (rawErr) {
        syncError = rawErr instanceof Error ? rawErr.message : String(rawErr);
      }
    }

    const syncedFiles: string[] = [];
    for (const relPath of VOXCPM2_KHMER_REPO_FILES) {
      if (fs.existsSync(path.join(VOXCPM2_VENDOR_DIR, relPath))) {
        syncedFiles.push(relPath);
      }
    }

    let presets: Record<string, VoxCpm2KhmerPresetEntry> = {
      ...DEFAULT_VOXCPM2_KHMER_PRESETS,
    };
    const presetsFile = path.join(VOXCPM2_VENDOR_DIR, "resources", "voice_presets.json");
    if (fs.existsSync(presetsFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(presetsFile, "utf-8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          presets = { ...DEFAULT_VOXCPM2_KHMER_PRESETS, ...parsed };
        }
      } catch {
        // keep default presets
      }
    }

    const khmerTtsFile = path.join(VOXCPM2_VENDOR_DIR, "scripts", "khmer_tts.py");
    const pySource = fs.existsSync(khmerTtsFile)
      ? fs.readFileSync(khmerTtsFile, "utf-8")
      : "";
    const scriptMeta = parseVoxCpm2KhmerScriptMeta(pySource);

    const validBridge =
      validateLocalVoxBridgeUrl(overrideLocalBridgeUrl) || APSARAVOX_LOCAL_URL;
    const [pyCheck, bridgeReady] = await Promise.all([
      detectLocalVoxCpm2Python(),
      checkLocalBridgeReachable(validBridge),
    ]);

    voxCpm2SyncState = {
      connected: syncedFiles.length > 0 && !syncError,
      standalone: true,
      repoUrl: VOXCPM2_KHMER_REPO_URL,
      repoSlug: VOXCPM2_KHMER_REPO_SLUG,
      rawBaseUrl: VOXCPM2_KHMER_RAW_BASE,
      syncMethod,
      commitSha,
      syncedAt: new Date().toISOString(),
      localDir: VOXCPM2_VENDOR_DIR,
      syncedFiles,
      presets,
      scriptMeta,
      localPythonReady: pyCheck.ready,
      localPythonPath: pyCheck.pythonPath,
      localBridgeReady: bridgeReady,
      remoteSpaceUrl: VOXCPM_PRIMARY_URL,
      khmerSpaceUrl: VOXCPM_KHMER_SPACE_URL,
      ...(syncError ? { error: syncError } : {}),
    };
    return voxCpm2SyncState;
  })().finally(() => {
    voxCpm2SyncInFlight = null;
  });

  return voxCpm2SyncInFlight;
}

function isZeroGpuQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /ZeroGPU|quota exceeded|runs limit/i.test(msg);
}

function isBackendBusyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /backend is busy|wait for your turn|in the queue|SessionBusy|BackendBusy|concurrent generation/i.test(
    msg
  );
}

function getHfHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = process.env.HF_TOKEN?.trim();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function getGeminiApiKey(): string {
  const direct = (process.env.GEMINI_API_KEY || "").trim();
  if (direct) return direct;
  try {
    dotenv.config({ override: false, quiet: true });
  } catch {
    // ignore missing .env
  }
  return (process.env.GEMINI_API_KEY || "").trim();
}

const MISSING_GEMINI_KEY_ERROR =
  "មិនទាន់បានកំណត់ GEMINI_API_KEY នៅក្នុង AI Studio ទេ។ សូមចូលទៅ AI Studio Settings (⚙️ ខាងលើស្តាំ) > Secrets > បន្ថែម GEMINI_API_KEY។ (GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.)";

let cachedKey = "";
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

function ensureClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI; liveAi: GoogleGenAI } {
  const key = getGeminiApiKey();
  if (!cachedAi || !cachedTtsAi || !cachedLiveAi || key !== cachedKey) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedLiveAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi, liveAi: cachedLiveAi };
}

function getAi(): GoogleGenAI {
  return ensureClients().ai;
}
function getTtsAi(): GoogleGenAI {
  return ensureClients().ttsAi;
}
function getLiveAi(): GoogleGenAI {
  return ensureClients().liveAi;
}

interface GradioFileData {
  path: string;
  meta: { _type: "gradio.FileData" };
}

const uploadedRefCache = new Map<string, GradioFileData>();
const inFlightUploadCache = new Map<string, Promise<GradioFileData>>();
const inFlightAssetCache = new Map<string, Promise<string>>();

class AdaptiveVoxCpmSemaphore {
  private maxConcurrent = 1;
  private active = 0;
  private waiters: Array<() => void> = [];
  private throttledUntil = 0;
  private nextAllowedStartAt = 0;
  private consecutiveSuccesses = 0;

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      const waitMs = this.nextAllowedStartAt - Date.now();
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(waitMs, 4000)));
      }
      return await task();
    } finally {
      this.release();
    }
  }

  reportBusy(extraDelayMs = 2200) {
    const now = Date.now();
    this.throttledUntil = now + 30000;
    this.nextAllowedStartAt = Math.max(this.nextAllowedStartAt, now + extraDelayMs);
    this.consecutiveSuccesses = 0;
    this.maxConcurrent = 1;
  }

  reportSuccess() {
    this.consecutiveSuccesses++;
    if (
      Date.now() > this.throttledUntil &&
      this.consecutiveSuccesses >= 6 &&
      this.maxConcurrent < 2
    ) {
      this.maxConcurrent = 2;
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.waiters.push(() => {
        this.active++;
        resolve();
      });
    });
  }

  private release() {
    this.active = Math.max(0, this.active - 1);
    while (this.active < this.maxConcurrent && this.waiters.length > 0) {
      const next = this.waiters.shift();
      if (next) next();
    }
  }
}

const voxCpmSemaphore = new AdaptiveVoxCpmSemaphore();
let edgeWsCooldownUntil = 0;
let edgeConsecutiveConnErrors = 0;
let edgeConsecutiveStreamDrops = 0;
let geminiTtsCooldownUntil = 0;

const dubSynthCache = new Map<
  string,
  { audioBase64: string; durationSec: number; engineUsed: string }
>();
const MAX_DUB_CACHE_ITEMS = 250;
const activeTempDirs = new Set<string>();

function createManagedTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  activeTempDirs.add(dir);
  return dir;
}

function cleanupManagedTempDir(dir: string) {
  activeTempDirs.delete(dir);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup race
  }
}

function sweepStaleTempDirs(): number {
  let removed = 0;
  try {
    const tmpRoot = os.tmpdir();
    for (const entry of fs.readdirSync(tmpRoot)) {
      if (!entry.startsWith("apsaradub-")) continue;
      const fullPath = path.join(tmpRoot, entry);
      if (activeTempDirs.has(fullPath)) continue;
      try {
        fs.rmSync(fullPath, { recursive: true, force: true });
        removed++;
      } catch {
        // ignore locked files
      }
    }
  } catch {
    // ignore os.tmpdir read failure
  }
  return removed;
}

function setDubCache(
  key: string,
  val: { audioBase64: string; durationSec: number; engineUsed: string }
) {
  if (dubSynthCache.has(key)) dubSynthCache.delete(key);
  dubSynthCache.set(key, val);
  if (dubSynthCache.size > MAX_DUB_CACHE_ITEMS) {
    const oldestKey = dubSynthCache.keys().next().value;
    if (oldestKey) dubSynthCache.delete(oldestKey);
  }
}

const EMOTION_DIRECTIONS: Record<string, string> = {
  natural:
    "Speak in a relaxed, genuine everyday conversational Cambodian tone with warm human presence and soft audible breaths between phrases",
  happy_laugh:
    "Speak with genuine joy, bright audible smile, cheerful upbeat warmth, and natural light laughter",
  sad_tearful:
    "Speak with deep sadness and heartache, low tender trembling tone, heavy audible sighs, and slow fragile pauses",
  crying_sobbing:
    "Speak with a breaking, tear-filled voice as if actively crying with quivering pitch, choked breath catches, and heartfelt grief",
  angry_intense:
    "Speak with sharp, intense genuine anger and frustration, forceful delivery, sharp audible exhales, and urgent emphasis",
  surprised_gasp:
    "Speak with sudden genuine astonishment, quick audible gasp, lifted expressive pitch, and spontaneous breathless reaction",
  whisper_secret:
    "Speak in a close-mic, airy, breathy whisper with delicate consonants, gentle audible breathiness, and hushed intimacy",
  empathetic_comfort:
    "Speak with deep tenderness, gentle compassion, and soothing reassurance with soft warm breaths",
  singing_sweet:
    "Sing softly and melodiously in a sweet, gentle, lyrical singing voice with smooth flowing pitch melody and delicate sustained vowel vibrato",
};

const BREATH_DIRECTIONS: Record<string, string> = {
  subtle: "Include light subtle natural breathing between clauses",
  natural:
    "Include realistic audible human breathing, soft inhales before phrases, and lifelike conversational micro-pauses",
  expressive:
    "Make human breath sounds vivid and emotionally expressive with audible inhales, sighs, and airy vocal texture",
};

function sanitizeTextForSpeech(input: string): string {
  const stripped = input
    .replace(/<(?:breath|sigh|cry|sob)>/gi, " ... ")
    .replace(/<(?:laugh|gasp)>/gi, ", ")
    .replace(/\|[^|]+\|/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (/[\p{L}\p{N}]/u.test(stripped)) {
    return stripped;
  }
  return input
    .replace(/<(?:breath|sigh|cry|sob|laugh|gasp)>/gi, " ")
    .replace(/\|+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildAgeVoiceDirection(
  ageGroup?: string,
  ageYears?: number,
  gender?: string
): string | null {
  const isFemale = gender === "female";
  if (
    typeof ageYears === "number" &&
    Number.isFinite(ageYears) &&
    ageYears >= 5 &&
    ageYears <= 18
  ) {
    if (ageYears <= 11) {
      return isFemale
        ? `Young ${ageYears}-year-old Cambodian girl voice, bright light youthful pitch`
        : `Young ${ageYears}-year-old Cambodian boy voice, clear youthful schoolboy timbre`;
    }
    return `${ageYears}-year-old Cambodian ${isFemale ? "teenage girl" : "teenage boy"} voice, vibrant adolescent cadence`;
  }
  if (
    typeof ageYears === "number" &&
    Number.isFinite(ageYears) &&
    ageYears >= 60 &&
    ageYears <= 100
  ) {
    return isFemale
      ? `Authentic ${ageYears}-year-old Cambodian elder grandmother voice, gentle warm aged vocal texture`
      : `Authentic ${ageYears}-year-old Cambodian elder grandfather voice, dignified seasoned aged vocal grain`;
  }
  if (ageGroup === "child") {
    return "High bright Cambodian child voice ages 5-12, innocent playful tone";
  }
  if (ageGroup === "teen") {
    return "Fresh vibrant Cambodian teenager voice ages 13-18, natural youth timbre";
  }
  if (ageGroup === "senior") {
    return "Authentic elderly Cambodian elder voice ages 60-100, dignified aged grain and unhurried drama cadence";
  }
  if (ageGroup === "singer") {
    return "Melodious, gentle, sweet Cambodian singing voice with smooth flowing musical pitch contour";
  }
  return null;
}

function buildControlInstruction(params: {
  style?: string;
  persona?: string;
  emotion?: string;
  breathLevel?: string;
  ageGroup?: string;
  ageYears?: number;
  gender?: string;
}): string {
  const parts: string[] = [];
  const ageDir = buildAgeVoiceDirection(params.ageGroup, params.ageYears, params.gender);
  if (ageDir) parts.push(ageDir);
  if (params.emotion && EMOTION_DIRECTIONS[params.emotion]) {
    parts.push(EMOTION_DIRECTIONS[params.emotion]);
  }
  if (params.breathLevel && BREATH_DIRECTIONS[params.breathLevel]) {
    parts.push(BREATH_DIRECTIONS[params.breathLevel]);
  } else {
    parts.push(BREATH_DIRECTIONS.natural);
  }
  if (params.persona?.trim()) parts.push(params.persona.trim());
  if (params.style?.trim()) parts.push(params.style.trim());
  parts.push(
    "Authentic spoken Cambodian Khmer drama dubbing with expressive character acting and clear pronunciation"
  );
  return parts.join(". ");
}

function computeCfgValue(preset?: string, emotion?: string): number {
  const baseByPreset: Record<string, number> = {
    news_anchor: 2.0,
    storyteller: 1.85,
    short_reel: 1.95,
    teacher: 1.9,
    singing: 2.0,
  };
  const deltaByEmotion: Record<string, number> = {
    natural: 0,
    happy_laugh: 0.1,
    sad_tearful: -0.1,
    crying_sobbing: -0.15,
    angry_intense: 0.2,
    surprised_gasp: 0.15,
    whisper_secret: -0.2,
    empathetic_comfort: -0.05,
    singing_sweet: 0.15,
  };
  const base = baseByPreset[preset ?? ""] ?? 1.9;
  const delta = deltaByEmotion[emotion ?? ""] ?? 0;
  return Math.min(3.5, Math.max(1.2, Number((base + delta).toFixed(2))));
}

function getWavDurationSec(wavBuffer: Buffer): number {
  try {
    if (wavBuffer.length > 44 && wavBuffer.toString("ascii", 0, 4) === "RIFF") {
      const byteRate = wavBuffer.readUInt32LE(28);
      if (byteRate > 0) {
        let offset = 12;
        while (offset + 8 <= wavBuffer.length) {
          const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
          const chunkSize = wavBuffer.readUInt32LE(offset + 4);
          if (chunkId === "data") {
            return Number((chunkSize / byteRate).toFixed(3));
          }
          offset += 8 + chunkSize;
        }
        return Number(((wavBuffer.length - 44) / byteRate).toFixed(3));
      }
    }
  } catch {
    // fallback below
  }
  return 2.5;
}

function trimWavLeadingTrailingSilence(wavBuffer: Buffer): Buffer {
  try {
    if (wavBuffer.length <= 44 || wavBuffer.toString("ascii", 0, 4) !== "RIFF") {
      return wavBuffer;
    }
    let audioFormat = 1;
    let numChannels = 1;
    let sampleRate = 48000;
    let bitsPerSample = 16;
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

    if (audioFormat !== 1 || bitsPerSample !== 16 || dataOffset < 0 || numChannels < 1) {
      return wavBuffer;
    }

    const frameBytes = numChannels * 2;
    const totalFrames = Math.floor(dataSize / frameBytes);
    const minFrames = Math.ceil(sampleRate * 0.25);
    if (totalFrames <= minFrames) return wavBuffer;

    const threshold = 140; // ~ -47 dBFS (gentle so soft Khmer initial consonants are preserved)
    let firstFrame = -1;
    for (let f = 0; f < totalFrames; f++) {
      const base = dataOffset + f * frameBytes;
      let peak = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const v = Math.abs(wavBuffer.readInt16LE(base + ch * 2));
        if (v > peak) peak = v;
      }
      if (peak >= threshold) {
        firstFrame = f;
        break;
      }
    }
    if (firstFrame === -1) return wavBuffer;

    let lastFrame = firstFrame;
    for (let f = totalFrames - 1; f >= firstFrame; f--) {
      const base = dataOffset + f * frameBytes;
      let peak = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const v = Math.abs(wavBuffer.readInt16LE(base + ch * 2));
        if (v > peak) peak = v;
      }
      if (peak >= threshold) {
        lastFrame = f;
        break;
      }
    }

    const startPad = Math.round(sampleRate * 0.045);
    const endPad = Math.round(sampleRate * 0.075);
    const trimStart = Math.max(0, firstFrame - startPad);
    const trimEnd = Math.min(totalFrames, lastFrame + 1 + endPad);
    const keptFrames = trimEnd - trimStart;
    if (keptFrames < minFrames || (trimStart === 0 && trimEnd === totalFrames)) {
      return wavBuffer;
    }

    const pcmBytes = keptFrames * frameBytes;
    const out = Buffer.allocUnsafe(44 + pcmBytes);
    out.write("RIFF", 0, "ascii");
    out.writeUInt32LE(36 + pcmBytes, 4);
    out.write("WAVE", 8, "ascii");
    out.write("fmt ", 12, "ascii");
    out.writeUInt32LE(16, 16);
    out.writeUInt16LE(1, 20);
    out.writeUInt16LE(numChannels, 22);
    out.writeUInt32LE(sampleRate, 24);
    out.writeUInt32LE(sampleRate * frameBytes, 28);
    out.writeUInt16LE(frameBytes, 32);
    out.writeUInt16LE(16, 34);
    out.write("data", 36, "ascii");
    out.writeUInt32LE(pcmBytes, 40);
    wavBuffer.copy(out, 44, dataOffset + trimStart * frameBytes, dataOffset + trimEnd * frameBytes);
    return out;
  } catch {
    return wavBuffer;
  }
}

async function ensureApsaraAssetCached(
  cacheDir: string,
  subFolder: "aistudio" | "samples",
  filename: string
): Promise<string> {
  const safeName = sanitizeApsaraAssetFilename(filename);
  const targetDir = path.join(cacheDir, subFolder);
  fs.mkdirSync(targetDir, { recursive: true });
  const localPath = path.join(targetDir, safeName);

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 44) {
    return localPath;
  }

  const inflightKey = `${subFolder}::${safeName}`;
  const existing = inFlightAssetCache.get(inflightKey);
  if (existing) return existing;

  const job = (async () => {
    const candidateUrls = buildApsaraAssetCandidateUrls(subFolder, safeName);
    let lastStatus = 404;
    for (const remoteUrl of candidateUrls) {
      try {
        const res = await fetch(remoteUrl, { signal: AbortSignal.timeout(20000) });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 44) {
            fs.writeFileSync(localPath, buf);
            return localPath;
          }
        }
        lastStatus = res.status;
      } catch {
        // try fallback URL
      }
    }
    throw new Error(`Failed fetching ApsaraVox asset (${lastStatus}): ${safeName}`);
  })().finally(() => {
    inFlightAssetCache.delete(inflightKey);
  });

  inFlightAssetCache.set(inflightKey, job);
  return job;
}

async function readUpstreamJsonSafe<T = unknown>(
  res: Response,
  label: string
): Promise<T> {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const text = await res.text();
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<") || ct.includes("text/html")) {
    throw new Error(`${label} returned HTML instead of JSON (${res.status})`);
  }
  try {
    return (trimmed ? JSON.parse(text) : {}) as T;
  } catch {
    throw new Error(`${label} returned invalid JSON (${res.status})`);
  }
}

async function sendValidatedFileStream(
  res: express.Response,
  filePath: string,
  contentType: string,
  minBytes: number,
  disposition?: string
): Promise<void> {
  if (!fs.existsSync(filePath)) {
    throw new Error("Generated media output file is missing.");
  }
  const stat = fs.statSync(filePath);
  if (stat.size < minBytes) {
    throw new Error(`Generated media output is too small (${stat.size} bytes).`);
  }
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", String(stat.size));
  res.setHeader("Cache-Control", "no-store");
  if (disposition) {
    res.setHeader("Content-Disposition", disposition);
  }
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    const cleanup = () => {
      stream.destroy();
    };
    res.once("close", cleanup);
    stream.on("error", (err) => {
      res.removeListener("close", cleanup);
      reject(err);
    });
    stream.on("end", () => {
      res.removeListener("close", cleanup);
      resolve();
    });
    stream.pipe(res);
  });
}

async function uploadAudioToGradioSpace(
  spaceUrl: string,
  absFilePath: string
): Promise<GradioFileData> {
  const cacheKey = `${spaceUrl}::${absFilePath}`;
  const cached = uploadedRefCache.get(cacheKey);
  if (cached) return cached;

  const inflight = inFlightUploadCache.get(cacheKey);
  if (inflight) return inflight;

  const job = (async () => {
    const bytes = fs.readFileSync(absFilePath);
    const ext = path.extname(absFilePath).toLowerCase();
    const mime = ext === ".mp3" ? "audio/mpeg" : "audio/wav";
    const form = new FormData();
    form.append("files", new Blob([bytes], { type: mime }), path.basename(absFilePath));

    const upRes = await fetch(`${spaceUrl}/gradio_api/upload`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    if (!upRes.ok) {
      throw new Error(`VoxCPM2 upload failed (${upRes.status})`);
    }
    const uploaded = await readUpstreamJsonSafe<string[]>(upRes, "VoxCPM2 upload");
    if (!Array.isArray(uploaded) || !uploaded[0]) {
      throw new Error("VoxCPM2 upload returned empty file reference.");
    }
    const fileData: GradioFileData = {
      path: uploaded[0],
      meta: { _type: "gradio.FileData" },
    };
    uploadedRefCache.set(cacheKey, fileData);
    return fileData;
  })().finally(() => {
    inFlightUploadCache.delete(cacheKey);
  });

  inFlightUploadCache.set(cacheKey, job);
  return job;
}

function parseGradioSseResult(sseText: string): { url?: string; path?: string } {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = "";
  for (const line of lines) {
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (currentEvent === "error") {
        throw new Error(`VoxCPM2 synthesis error: ${payload}`);
      }
      if (currentEvent === "complete") {
        let parsed: unknown;
        try {
          parsed = JSON.parse(payload);
        } catch {
          throw new Error("VoxCPM2 stream returned malformed JSON payload.");
        }
        const first = Array.isArray(parsed) ? parsed[0] : parsed;
        if (first && (first.url || first.path)) {
          return { url: first.url, path: first.path };
        }
      }
    }
  }
  throw new Error("VoxCPM2 stream ended without audio output.");
}

async function readGradioSseResultFast(
  sseRes: Response
): Promise<{ url?: string; path?: string }> {
  if (!sseRes.body || typeof sseRes.body.getReader !== "function") {
    return parseGradioSseResult(await sseRes.text());
  }
  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let buffer = "";
  let currentEvent = "";

  const processLine = (rawLine: string): { url?: string; path?: string } | null => {
    const line = rawLine.trimEnd();
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (currentEvent === "error") {
        throw new Error(`VoxCPM2 synthesis error: ${payload}`);
      }
      if (currentEvent === "complete") {
        let parsed: unknown;
        try {
          parsed = JSON.parse(payload);
        } catch {
          throw new Error("VoxCPM2 stream returned malformed JSON payload.");
        }
        const first = Array.isArray(parsed) ? parsed[0] : parsed;
        if (first && (first.url || first.path)) {
          return { url: first.url, path: first.path };
        }
      }
    }
    return null;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        buffer += decoder.decode(value, { stream: true });
        let nl = buffer.indexOf("\n");
        while (nl !== -1) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          const found = processLine(line);
          if (found) {
            void reader.cancel().catch(() => {});
            return found;
          }
          nl = buffer.indexOf("\n");
        }
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        const found = processLine(line);
        if (found) return found;
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
  throw new Error("VoxCPM2 stream ended without audio output.");
}

function is16BitMonoPcmWav(buf: Buffer): boolean {
  try {
    if (buf.length <= 44) return false;
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
      return false;
    }
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString("ascii", offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      const payloadStart = offset + 8;
      if (chunkId === "fmt " && payloadStart + 16 <= buf.length) {
        const audioFormat = buf.readUInt16LE(payloadStart);
        const numChannels = buf.readUInt16LE(payloadStart + 2);
        const bitsPerSample = buf.readUInt16LE(payloadStart + 14);
        return audioFormat === 1 && numChannels === 1 && bitsPerSample === 16;
      }
      offset = payloadStart + chunkSize + (chunkSize % 2);
    }
  } catch {
    return false;
  }
  return false;
}

async function convertAudioBufferTo48kWav(
  inputBuffer: Buffer,
  extHint: string
): Promise<Buffer> {
  if (extHint === ".wav" && is16BitMonoPcmWav(inputBuffer)) {
    return inputBuffer;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-"));
  const inPath = path.join(tmpDir, `in${extHint}`);
  const outPath = path.join(tmpDir, "out.wav");
  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", outPath],
      { timeout: 25000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function isPromptTooLongError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /PromptTooLongError|Prompt too long|token budget|too long|exceeds.*budget|MAX_TARGET_TEXT_CHARS/i.test(
    msg
  );
}

function isVoxCpmRetryableError(err: unknown): boolean {
  if (isZeroGpuQuotaError(err)) return false;
  if (isBackendBusyError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /busy|queue|try again|502|503|504|timeout|ECONNRESET|404|not found|does not exist/i.test(
    msg
  );
}

function estimateTextTokensConservative(text: string): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 128) total += 0.35;
    else if (code >= 0x1780 && code <= 0x17ff) total += 3.2; // Khmer ~2.98 + safety
    else total += 2.2;
  }
  return Math.ceil(total) + 2;
}

async function callVoxCpm2Primary(params: {
  text: string;
  controlInstruction: string;
  refAbsPath?: string;
  refText?: string;
  cfgValue: number;
}): Promise<Buffer> {
  return voxCpmSemaphore.run(async () => {
    let fileData: GradioFileData | null = params.refAbsPath
      ? await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, params.refAbsPath)
      : null;
    const promptText = params.refText?.trim() || "";
    const estimatedUltimateTokens =
      estimateTextTokensConservative(promptText + params.text) + 240;
    let usePromptText =
      Boolean(fileData && promptText) && estimatedUltimateTokens <= 1850;
    const fixedCfg = Math.min(3.0, Math.max(1.2, Number(params.cfgValue) || 2.0));
    const cleanControl = params.controlInstruction?.trim() || "";

    const runPredict = async (
      refObj: GradioFileData | null,
      withPromptText: boolean
    ) => {
      const effectivePrompt = refObj && withPromptText ? promptText : "";
      const effectiveControl =
        refObj && withPromptText ? "" : cleanControl;
      const callRes = await fetch(`${VOXCPM_PRIMARY_URL}/gradio_api/call/generate`, {
        method: "POST",
        headers: getHfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          data: [
            params.text,
            effectiveControl,
            refObj,
            Boolean(refObj && withPromptText && effectivePrompt),
            effectivePrompt,
            fixedCfg,
            false,
            false,
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!callRes.ok) {
        throw new Error(`VoxCPM2 primary request failed (${callRes.status})`);
      }
      const { event_id } = await readUpstreamJsonSafe<{ event_id?: string }>(
        callRes,
        "VoxCPM2 primary"
      );
      if (!event_id) {
        throw new Error("VoxCPM2 primary missing event_id.");
      }
      const sseRes = await fetch(
        `${VOXCPM_PRIMARY_URL}/gradio_api/call/generate/${event_id}`,
        { headers: getHfHeaders(), signal: AbortSignal.timeout(65000) }
      );
      if (!sseRes.ok) {
        throw new Error(`VoxCPM2 stream failed (${sseRes.status})`);
      }
      return readGradioSseResultFast(sseRes);
    };

    let result: { url?: string; path?: string } | null = null;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        result = await runPredict(fileData, usePromptText);
        voxCpmSemaphore.reportSuccess();
        break;
      } catch (err) {
        lastErr = err;
        if (isZeroGpuQuotaError(err)) {
          voxCpmZeroGpuCooldownUntil = Date.now() + 10 * 60 * 1000;
          throw err;
        }
        if (usePromptText && isPromptTooLongError(err)) {
          usePromptText = false;
          continue;
        }
        if (attempt === 5 || !isVoxCpmRetryableError(err)) {
          throw err;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        const isBusy = isBackendBusyError(err);
        if (isBusy) {
          voxCpmSemaphore.reportBusy(2400);
        }
        if (params.refAbsPath && /404|not found|does not exist|upload/i.test(errMsg)) {
          uploadedRefCache.delete(`${VOXCPM_PRIMARY_URL}::${params.refAbsPath}`);
          fileData = await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, params.refAbsPath);
        }
        const backoffMs = isBusy
          ? Math.min(9000, 2600 * attempt + Math.floor(Math.random() * 600))
          : Math.min(5000, 900 * attempt + Math.floor(Math.random() * 450));
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }

    if (!result) {
      throw lastErr || new Error("VoxCPM2 primary failed.");
    }

    const audioUrl =
      result.url ||
      (result.path ? `${VOXCPM_PRIMARY_URL}/gradio_api/file=${result.path}` : "");
    if (!audioUrl) {
      throw new Error("VoxCPM2 returned no audio URL.");
    }
    const audioRes = await fetch(audioUrl, { signal: AbortSignal.timeout(25000) });
    if (!audioRes.ok) {
      throw new Error(`Failed downloading VoxCPM2 audio (${audioRes.status})`);
    }
    const rawBuf = Buffer.from(await audioRes.arrayBuffer());
    if (rawBuf.length <= 44) {
      throw new Error("VoxCPM2 returned empty audio.");
    }
    const extHint = audioUrl.toLowerCase().includes(".mp3") ? ".mp3" : ".wav";
    return convertAudioBufferTo48kWav(rawBuf, extHint);
  });
}

async function callVoxCpm2KhmerSpace(params: {
  text: string;
  refAbsPath?: string;
  refText?: string;
  cfgValue: number;
  inferenceTimesteps: number;
}): Promise<Buffer> {
  return voxCpmSemaphore.run(async () => {
    const fileData: GradioFileData | null = params.refAbsPath
      ? await uploadAudioToGradioSpace(VOXCPM_KHMER_SPACE_URL, params.refAbsPath)
      : null;
    const callRes = await fetch(`${VOXCPM_KHMER_SPACE_URL}/gradio_api/call/generate`, {
      method: "POST",
      headers: getHfHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        data: [
          params.text,
          fileData,
          fileData ? params.refText?.trim() || "" : "",
          Math.min(3.0, Math.max(1.0, Number(params.cfgValue) || 2.0)),
          Math.min(30, Math.max(4, Math.round(params.inferenceTimesteps || 10))),
          false,
          false,
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!callRes.ok) {
      throw new Error(`VoxCPM-KM space request failed (${callRes.status})`);
    }
    const { event_id } = await readUpstreamJsonSafe<{ event_id?: string }>(
      callRes,
      "VoxCPM-KM space"
    );
    if (!event_id) {
      throw new Error("VoxCPM-KM space missing event_id.");
    }
    const sseRes = await fetch(
      `${VOXCPM_KHMER_SPACE_URL}/gradio_api/call/generate/${event_id}`,
      { headers: getHfHeaders(), signal: AbortSignal.timeout(45000) }
    );
    if (!sseRes.ok) {
      throw new Error(`VoxCPM-KM stream failed (${sseRes.status})`);
    }
    const result = await readGradioSseResultFast(sseRes);
    const audioUrl =
      result.url ||
      (result.path ? `${VOXCPM_KHMER_SPACE_URL}/gradio_api/file=${result.path}` : "");
    if (!audioUrl) {
      throw new Error("VoxCPM-KM returned no audio URL.");
    }
    const audioRes = await fetch(audioUrl, { signal: AbortSignal.timeout(20000) });
    if (!audioRes.ok) {
      throw new Error(`Failed downloading VoxCPM-KM audio (${audioRes.status})`);
    }
    const rawBuf = Buffer.from(await audioRes.arrayBuffer());
    if (rawBuf.length <= 44) {
      throw new Error("VoxCPM-KM returned empty audio.");
    }
    const extHint = audioUrl.toLowerCase().includes(".mp3") ? ".mp3" : ".wav";
    return convertAudioBufferTo48kWav(rawBuf, extHint);
  });
}

async function callLocalKhmerTtsPython(params: {
  pythonPath: string;
  text: string;
  modelId: VoxCpm2ModelId;
  preset?: string;
  style?: string | null;
  refAbsPath?: string;
  refText?: string;
  cfgValue: number;
  inferenceTimesteps: number;
  sentencePauseMs: number;
}): Promise<Buffer> {
  const scriptPath = path.join(VOXCPM2_VENDOR_DIR, "scripts", "khmer_tts.py");
  if (!fs.existsSync(scriptPath)) {
    throw new Error("Local scripts/khmer_tts.py not found.");
  }
  const tmpDir = createManagedTempDir("apsaradub-voxcpm2-py-");
  try {
    const outPath = path.join(tmpDir, "out.wav");
    const args: string[] = [
      scriptPath,
      "--text",
      params.text,
      "--model",
      params.modelId,
      "--output",
      outPath,
      "--cfg-value",
      String(params.cfgValue),
      "--inference-timesteps",
      String(params.inferenceTimesteps),
      "--sentence-pause-ms",
      String(params.sentencePauseMs),
    ];
    if (params.preset) {
      args.push("--preset", params.preset);
    }
    if (params.style) {
      args.push("--style", params.style);
    }
    if (params.refAbsPath && fs.existsSync(params.refAbsPath)) {
      const refWavPath = path.join(tmpDir, "ref_48k.wav");
      const rawRef = fs.readFileSync(params.refAbsPath);
      const extHint = path.extname(params.refAbsPath).toLowerCase() || ".wav";
      const wav48 = await convertAudioBufferTo48kWav(rawRef, extHint);
      fs.writeFileSync(refWavPath, wav48);
      if (params.refText?.trim()) {
        args.push("--prompt-wav", refWavPath, "--prompt-text", params.refText.trim());
      } else {
        args.push("--reference-wav", refWavPath);
      }
    }
    await execFileAsync(params.pythonPath, args, { timeout: 120000 });
    const wavBuf = fs.readFileSync(outPath);
    if (wavBuf.length <= 44) {
      throw new Error("khmer_tts.py returned empty WAV output.");
    }
    return convertAudioBufferTo48kWav(wavBuf, ".wav");
  } finally {
    cleanupManagedTempDir(tmpDir);
  }
}

const geminiQuotaTracker = new ModelQuotaTracker();

function isTimeoutOrDeadlineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /504|DEADLINE_EXCEEDED|Deadline expired|timeout|timed out|ETIMEDOUT/i.test(
    msg
  );
}

function isTransientError(err: unknown): boolean {
  if (isDailyQuotaError(err) || isAuthKeyError(err)) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return /500|INTERNAL|503|UNAVAILABLE|high demand|429|RESOURCE_EXHAUSTED|502|504|DEADLINE_EXCEEDED|timeout|timed out|ETIMEDOUT|ECONNRESET|EPIPE|fetch failed|network|socket|UND_ERR|SyntaxError|JSON/i.test(
    msg
  );
}

function parseJsonArrayResilient<T = Record<string, unknown>>(rawText: string): T[] {
  let cleaned = (rawText || "[]").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  if (!cleaned) return [];
  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const startIdx = cleaned.indexOf("[");
    if (startIdx >= 0) {
      const slice = cleaned.slice(startIdx);
      const lastCompleteObj = slice.lastIndexOf("}");
      if (lastCompleteObj > 0) {
        try {
          const recovered = JSON.parse(`${slice.slice(0, lastCompleteObj + 1)}]`);
          if (Array.isArray(recovered)) return recovered;
        } catch {
          // fall through to throw below
        }
      }
    }
    throw new SyntaxError("Invalid JSON array returned by AI model.");
  }
}

function parseJsonObjectResilient<T = Record<string, unknown>>(rawText: string): T {
  let cleaned = (rawText || "{}").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  if (!cleaned) return {} as T;
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as T;
    }
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const recovered = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        if (recovered && typeof recovered === "object" && !Array.isArray(recovered)) {
          return recovered as T;
        }
      } catch {
        // fall through to throw
      }
    }
  }
  throw new SyntaxError("Invalid JSON object returned by AI model.");
}

function resolveSafeThinkingLevel(
  modelName: string,
  preferredLevel?: ThinkingLevel
): ThinkingLevel {
  if (
    modelName === "gemini-3.5-flash-lite" ||
    modelName === "gemini-3.1-flash-lite" ||
    modelName === "gemini-4-live"
  ) {
    if (!preferredLevel) return ThinkingLevel.MINIMAL;
    if (preferredLevel === ThinkingLevel.XHIGH) return ThinkingLevel.HIGH;
    return preferredLevel;
  }
  // gemini-4-hydrogen, gemini-4-neon, gemini-4-argon, gemini-4-carbon do NOT support ThinkingLevel.MINIMAL
  if (!preferredLevel || preferredLevel === ThinkingLevel.MINIMAL) {
    return ThinkingLevel.LOW;
  }
  if (
    preferredLevel === ThinkingLevel.XHIGH &&
    modelName !== "gemini-4-hydrogen" &&
    modelName !== "gemini-4-neon"
  ) {
    return ThinkingLevel.HIGH;
  }
  return preferredLevel;
}

function parseFriendlyApiError(err: unknown): {
  statusCode: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  let code = 500;
  let innerMsg = raw;

  for (let depth = 0; depth < 3; depth++) {
    try {
      const jsonMatch = innerMsg.match(/\{[\s\S]*\}/);
      if (!jsonMatch) break;
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed?.error?.code) code = Number(parsed.error.code) || code;
      if (typeof parsed?.error?.message === "string" && parsed.error.message.trim()) {
        innerMsg = parsed.error.message.trim();
        continue;
      }
      if (typeof parsed?.error === "string" && parsed.error.trim()) {
        innerMsg = parsed.error.trim();
        continue;
      }
      if (typeof parsed?.message === "string" && parsed.message.trim()) {
        innerMsg = parsed.message.trim();
        continue;
      }
      break;
    } catch {
      break;
    }
  }

  if (isZeroGpuQuotaError(err)) {
    return {
      statusCode: 429,
      message:
        "កូតាឥតគិតថ្លៃរបស់ VoxCPM2 ZeroGPU អស់បណ្តោះអាសន្ន — សូមជ្រើសម៉ាស៊ីន ApsaraVox 23 (Auto) ឬ Neural ខ្មែរ។",
    };
  }
  if (isBackendBusyError(err)) {
    return {
      statusCode: 503,
      message:
        "ម៉ាស៊ីន VoxCPM2 កំពុងជាប់រវល់ (Queue Busy) បណ្តោះអាសន្ន — សូមរង់ចាំបន្តិច ហើយព្យាយាមម្តងទៀត ឬជ្រើស ApsaraVox 23 (Auto)។",
    };
  }
  if (code === 503 || /503|UNAVAILABLE|high demand/i.test(raw)) {
    return {
      statusCode: 503,
      message:
        "ម៉ាស៊ីន AI កំពុងមានអ្នកប្រើប្រាស់ច្រើនបណ្តោះអាសន្ន (503 High Demand) — សូមរង់ចាំបន្តិច ហើយចុចព្យាយាមម្តងទៀត។",
    };
  }
  if (code === 504 || isTimeoutOrDeadlineError(err)) {
    return {
      statusCode: 504,
      message:
        "ម៉ាស៊ីន AI ចំណាយពេលលើសកំណត់ (504 Deadline Exceeded) — សូមព្យាយាមម្តងទៀត ឬបន្ថយទំហំវីដេអូ។",
    };
  }
  if (code === 429 || /429|RESOURCE_EXHAUSTED/i.test(raw)) {
    return {
      statusCode: 429,
      message:
        "សំណើទៅកាន់ម៉ាស៊ីន AI លើសកម្រិតកំណត់បណ្តោះអាសន្ន (429) — សូមរង់ចាំបន្តិច ហើយព្យាយាមម្តងទៀត។",
    };
  }
  if (code === 403 || (code === 400 && /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw))) {
    return {
      statusCode: code,
      message:
        "សូមពិនិត្យ GEMINI_API_KEY របស់អ្នកក្នុងផ្ទាំង Settings > Secrets។",
    };
  }
  return { statusCode: code >= 400 && code < 600 ? code : 500, message: innerMsg };
}

async function callWithRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 900,
  skipRetryOnTimeout = false
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (
        isDailyQuotaError(err) ||
        isAuthKeyError(err) ||
        (skipRetryOnTimeout && isTimeoutOrDeadlineError(err)) ||
        !isTransientError(err) ||
        attempt === maxAttempts
      ) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 450);
      const waitMs = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}


function createSilent48kWav(durationSec = 0.45): Buffer {
  const sampleRate = 48000;
  const numSamples = Math.max(4800, Math.round(sampleRate * durationSec));
  const pcmBytes = numSamples * 2;
  const out = Buffer.alloc(44 + pcmBytes);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(36 + pcmBytes, 4);
  out.write("WAVE", 8, "ascii");
  out.write("fmt ", 12, "ascii");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "ascii");
  out.writeUInt32LE(pcmBytes, 40);
  return out;
}

function escapeXmlForSsml(input: string): string {
  return input
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, " ")
    .replace(/&/g, " និង ")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/\s+/g, " ")
    .trim();
}

async function quickTranslateChineseCueToKhmer(chineseText: string): Promise<string> {
  if (!getGeminiApiKey()) {
    return translateSingleKeyless(chineseText, "zh", "km");
  }
  for (const model of [GEMINI_FLASH_LITE_MODEL, GEMINI_HYDROGEN_MODEL] as const) {
    if (geminiQuotaTracker.isCoolingDown(model)) continue;
    try {
      const res = await getAi().models.generateContent({
        model,
        contents: chineseText,
        config: {
          httpOptions: { timeout: 15000 },
          systemInstruction:
            "Translate this single Chinese drama dialogue line into concise natural spoken Cambodian Khmer only. Return only the Khmer translation.",
          thinkingConfig: {
            thinkingLevel: resolveSafeThinkingLevel(model, ThinkingLevel.MINIMAL),
          },
        },
      });
      const out = (res.text || "").trim();
      if (out) return out;
    } catch {
      // try backup model
    }
  }
  return translateSingleKeyless(chineseText, "zh", "km");
}

async function decodeFileTo16kPcmAcoustics(
  absPath: string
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
      "12",
      "-ar",
      "16000",
      "-ac",
      "1",
      "-f",
      "s16le",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 12 * 1024 * 1024, timeout: 10000 }
  );
  const count = Math.floor(stdout.length / 2);
  const pcm = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pcm[i] = stdout.readInt16LE(i * 2) / 32768;
  }
  return analyzePcm16kAcoustics(pcm, "auto", "TtsSource");
}

async function applyAcousticVoiceMatchingFilters(params: {
  inputBuffer: Buffer;
  extHint: string;
  targetProfile: VoiceAcousticProfile;
  targetPitchHz?: number;
  ageGroup?: string;
  ageYears?: number;
  emotion?: string;
  volAdjust?: number;
}): Promise<Buffer> {
  const tmpDir = createManagedTempDir("apsaradub-clone-");
  const inPath = path.join(tmpDir, `in${params.extHint}`);
  const outPath = path.join(tmpDir, "out.wav");
  try {
    fs.writeFileSync(inPath, params.inputBuffer);
    const sourceStats = await decodeFileTo16kPcmAcoustics(inPath);
    const plan = buildAcousticClonePlan({
      source: sourceStats,
      target: params.targetProfile,
      targetPitchHz: params.targetPitchHz,
      ageGroup: params.ageGroup,
      ageYears: params.ageYears,
      emotion: params.emotion,
      volAdjust: params.volAdjust,
    });

    await execFileAsync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-i",
        inPath,
        "-af",
        plan.ffmpegFilterGraph,
        "-ar",
        "48000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { timeout: 22000 }
    );
    const filteredWav = fs.readFileSync(outPath);
    return normalizeWavVoiceClarity(filteredWav);
  } finally {
    cleanupManagedTempDir(tmpDir);
  }
}

async function callLocalVoxCpmServer(params: {
  localUrl: string;
  text: string;
  voiceName: string;
  preset?: string;
  style?: string;
  cfgValue?: number;
  inferenceTimesteps?: number;
  modelId?: string;
  refAbsPath?: string;
  refText?: string;
}): Promise<Buffer> {
  const referenceWavBase64 =
    params.refAbsPath && fs.existsSync(params.refAbsPath)
      ? fs.readFileSync(params.refAbsPath).toString("base64")
      : undefined;
  const res = await fetch(`${params.localUrl}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      voice: params.voiceName,
      preset: params.preset || "storyteller",
      clone_mode: params.refText ? "continuation" : "zeroshot",
      style: params.style || "",
      cfg_value: params.cfgValue ?? 2.0,
      inference_timesteps: params.inferenceTimesteps ?? 10,
      model: params.modelId || VOXCPM2_KHMER_DEFAULT_MODEL,
      prompt_text: params.refText || "",
      ...(referenceWavBase64 ? { reference_wav_base64: referenceWavBase64 } : {}),
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    throw new Error(`Local VoxCPM2 server failed (${res.status})`);
  }
  const rawBuf = Buffer.from(await res.arrayBuffer());
  if (rawBuf.length <= 44) {
    throw new Error("Local VoxCPM2 server returned empty audio.");
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const extHint = ct.includes("mpeg") || ct.includes("mp3") ? ".mp3" : ".wav";
  return convertAudioBufferTo48kWav(rawBuf, extHint);
}

async function synthesizeWithGeminiTtsFallback(params: {
  text: string;
  gender: string;
  ageGroup?: string;
  ageYears?: number;
  emotion?: string;
  preset?: string;
  style?: string;
  targetProfile: VoiceAcousticProfile;
  targetPitchHz?: number;
}): Promise<Buffer> {
  if (!getGeminiApiKey()) {
    throw new Error("GEMINI_API_KEY is missing for TTS fallback.");
  }
  if (Date.now() < geminiTtsCooldownUntil) {
    throw new Error("Gemini TTS quota cooldown active.");
  }
  const geminiVoice = pickGeminiPrebuiltVoice(params.gender, params.preset);
  const styleParts = [
    "Speak naturally in authentic Cambodian Khmer drama dubbing voice with clear Khmer pronunciation",
  ];
  if (params.style?.trim()) {
    styleParts.push(params.style.trim());
  }
  if (params.emotion && EMOTION_DIRECTIONS[params.emotion]) {
    styleParts.push(EMOTION_DIRECTIONS[params.emotion]);
  }
  const cleanStyle = styleParts.join(". ");
  const trimmedText = params.text.trim().slice(0, 1500);
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: "gemini-3.8-flash-lite-tts", delayMs: 0 },
    { model: "gemini-3.8-flash-tts", delayMs: 250 },
  ];

  let lastErr: unknown = null;
  let wavBuf: Buffer | null = null;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
    }
    try {
      const res = await getTtsAi().models.generateContent({
        model: attempt.model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: trimmedText,
                speechMetadata: { style: cleanStyle },
              },
            ],
          },
        ],
        config: {
          httpOptions: { timeout: 25000 },
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: geminiVoice },
            },
          },
        },
      });
      const parts = res.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);
      const base64Audio = audioPart?.inlineData?.data;
      if (!base64Audio) {
        lastErr = new Error(`Gemini TTS (${attempt.model}) returned empty audio.`);
        continue;
      }
      const candidateBuf = Buffer.from(base64Audio, "base64");
      if (candidateBuf.length <= 44) {
        lastErr = new Error(`Gemini TTS (${attempt.model}) returned empty buffer.`);
        continue;
      }
      wavBuf = candidateBuf;
      break;
    } catch (err) {
      lastErr = err;
      if (isDailyQuotaError(err) || isAuthKeyError(err)) {
        geminiTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
        break;
      }
    }
  }
  if (!wavBuf) {
    throw lastErr instanceof Error
      ? lastErr
      : new Error("Gemini TTS fallback returned empty audio.");
  }
  return applyAcousticVoiceMatchingFilters({
    inputBuffer: wavBuf,
    extHint: ".wav",
    targetProfile: params.targetProfile,
    targetPitchHz: params.targetPitchHz,
    ageGroup: params.ageGroup,
    ageYears: params.ageYears,
    emotion: params.emotion,
  });
}

function splitTextForGoogleTts(text: string, maxLen = 160): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const clauses = clean
    .replace(/([។៕。！？.!?]+)/g, "$1\n")
    .split("\n")
    .map((c) => c.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const clause of clauses) {
    if (clause.length <= maxLen) {
      chunks.push(clause);
      continue;
    }
    const words = clause.split(/\s+/);
    let curr = "";
    for (const w of words) {
      if (w.length > maxLen) {
        if (curr) {
          chunks.push(curr);
          curr = "";
        }
        for (let i = 0; i < w.length; i += maxLen) {
          chunks.push(w.slice(i, i + maxLen));
        }
      } else if (!curr) {
        curr = w;
      } else if (curr.length + 1 + w.length <= maxLen) {
        curr += ` ${w}`;
      } else {
        chunks.push(curr);
        curr = w;
      }
    }
    if (curr) chunks.push(curr);
  }
  return chunks.filter((c) => /[\p{L}\p{N}]/u.test(c));
}

async function fetchGoogleTranslateMp3Buffer(
  text: string,
  lang: "km" | "zh-CN" | "en"
): Promise<Buffer> {
  const chunks = splitTextForGoogleTts(text, 160);
  if (chunks.length === 0) {
    return Buffer.alloc(0);
  }
  const fetchChunk = async (chunk: string): Promise<Buffer> => {
    const clients = ["tw-ob", "gtx"] as const;
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      for (const client of clients) {
        try {
          const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
            lang
          )}&client=${client}&q=${encodeURIComponent(chunk)}`;
          const res = await fetch(url, {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            },
            signal: AbortSignal.timeout(9000),
          });
          if (!res.ok) {
            lastErr = new Error(`Google Translate TTS failed with status ${res.status}`);
            continue;
          }
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length >= 128) {
            return buf;
          }
          lastErr = new Error("Google Translate TTS returned empty audio.");
        } catch (err) {
          lastErr = err;
        }
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 180 + Math.floor(Math.random() * 140)));
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new Error("Google Translate TTS failed.");
  };

  const mp3Parts = await Promise.all(chunks.map((chunk) => fetchChunk(chunk)));
  const combinedMp3 = Buffer.concat(mp3Parts);
  if (combinedMp3.length < 128) {
    throw new Error("Google Translate TTS returned empty audio.");
  }
  return combinedMp3;
}

async function synthesizeWithGoogleTranslateTtsFallback(params: {
  text: string;
  lang: "km" | "zh-CN" | "en";
  targetProfile: VoiceAcousticProfile;
  targetPitchHz?: number;
  ageGroup?: string;
  ageYears?: number;
  emotion?: string;
}): Promise<Buffer> {
  const combinedMp3 = await fetchGoogleTranslateMp3Buffer(params.text, params.lang);
  if (combinedMp3.length < 128) {
    throw new Error("Google Translate TTS returned empty audio.");
  }

  return applyAcousticVoiceMatchingFilters({
    inputBuffer: combinedMp3,
    extHint: ".mp3",
    targetProfile: params.targetProfile,
    targetPitchHz: params.targetPitchHz,
    ageGroup: params.ageGroup,
    ageYears: params.ageYears,
    emotion: params.emotion,
  });
}

function cleanTextForEdgeNeural(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[「」『』【】《》〈〉♪♫★☆•·]/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[。]/g, "។ ")
    .replace(/[！]/g, "! ")
    .replace(/[？]/g, "? ")
    .replace(/[，、]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function runSingleEdgeTtsRequest(params: {
  voiceId: string;
  ssmlSafeText: string;
}): Promise<{ mp3Buf: Buffer | null; err?: unknown; isHandshakeError: boolean }> {
  // Pass plain text without <prosody> tags because Edge km-KH frequently drops streams containing <prosody>;
  // full 23-voice acoustic matching (F0 + vocal-tract formant + 7-band EQ + cadence) is applied locally via FFmpeg.
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 1800, synthesisTimeoutMs: 1600 });
  let handshakeCompleted = false;
  try {
    await tts.setMetadata(params.voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    handshakeCompleted = true;
    const { audioStream } = tts.toStream(params.ssmlSafeText);

    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const combined = Buffer.concat(chunks);
    if (combined.length >= 128) {
      return { mp3Buf: combined, isHandshakeError: false };
    }
    return {
      mp3Buf: null,
      err: new Error("Edge Neural Khmer TTS returned empty audio."),
      isHandshakeError: false,
    };
  } catch (err) {
    return {
      mp3Buf: null,
      err,
      isHandshakeError: !handshakeCompleted,
    };
  } finally {
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

async function synthesizeWithEdgeKhmerTts(params: {
  text: string;
  gender: string;
  ageGroup?: string;
  ageYears?: number;
  voiceName: string;
  emotion?: string;
  preset?: string;
  style?: string;
  targetPitchHz?: number;
  targetProfile?: VoiceAcousticProfile;
}): Promise<Buffer> {
  const isMale = params.gender === "male";
  const rawInput = params.text.trim();

  // Detect untranslated CJK BEFORE converting CJK punctuation ("。") into Khmer ("។")
  const hasKhmerLettersInit = /[\u1780-\u17D2\u17E0-\u17E9]/.test(rawInput);
  const hasLatinInit = /[A-Za-z]/.test(rawInput);
  const hasCjkInit = /[\u4E00-\u9FFF]/.test(rawInput);

  let rawText = rawInput;
  if (hasCjkInit && !hasKhmerLettersInit && !hasLatinInit) {
    try {
      const translated = await quickTranslateChineseCueToKhmer(rawInput);
      rawText = /[\p{L}\p{N}]/u.test(translated) ? translated : rawInput;
    } catch {
      rawText = rawInput;
    }
  } else if (hasCjkInit && hasKhmerLettersInit) {
    const khmerOnly = rawInput.replace(/[\u4E00-\u9FFF]+/g, " ");
    rawText = /[\p{L}\p{N}]/u.test(khmerOnly) ? khmerOnly : rawInput;
  }
  rawText = cleanTextForEdgeNeural(rawText);

  // If line contains only punctuation / pauses (e.g. "..." or "។"), return clean silence instead of failing batch
  if (!/[\p{L}\p{N}]/u.test(rawText)) {
    return createSilent48kWav(0.45);
  }

  const ssmlSafeText = escapeXmlForSsml(rawText);
  if (!ssmlSafeText || !/[\p{L}\p{N}]/u.test(ssmlSafeText)) {
    return createSilent48kWav(0.45);
  }

  const afterHasKhmer = /[\u1780-\u17D2\u17E0-\u17E9]/.test(rawText);
  const afterHasCjk = /[\u4E00-\u9FFF]/.test(rawText);
  const afterHasLatin = /[A-Za-z]/.test(rawText);

  const voiceId =
    !afterHasKhmer && afterHasCjk
      ? isMale
        ? "zh-CN-YunxiNeural"
        : "zh-CN-XiaoxiaoNeural"
      : !afterHasKhmer && afterHasLatin
      ? isMale
        ? "en-US-GuyNeural"
        : "en-US-JennyNeural"
      : isMale
      ? "km-KH-PisethNeural"
      : "km-KH-SreymomNeural";

  const gttsLang: "km" | "zh-CN" | "en" =
    !afterHasKhmer && afterHasCjk
      ? "zh-CN"
      : !afterHasKhmer && afterHasLatin
      ? "en"
      : "km";

  const targetProfile =
    params.targetProfile ||
    lookupBuiltinApsara23Profile(params.voiceName) ||
    (await resolveTargetVoiceAcousticProfile({
      voiceName: params.voiceName,
      gender: params.gender,
    }));

  // Single fast Edge attempt (never stack stalls); trips circuit-breaker after 2 drops so parallel batches run at ~90ms/cue via Google TTS + acoustic matching
  const tryEdgeOnce = async (
    clauseRaw: string
  ): Promise<{ mp3Buf: Buffer | null; err?: unknown }> => {
    const clauseSsml = escapeXmlForSsml(clauseRaw);
    if (!clauseSsml || !/[\p{L}\p{N}]/u.test(clauseSsml) || Date.now() < edgeWsCooldownUntil) {
      return { mp3Buf: null };
    }
    const res = await runSingleEdgeTtsRequest({
      voiceId,
      ssmlSafeText: clauseSsml,
    });
    if (res.mp3Buf) {
      edgeConsecutiveConnErrors = 0;
      edgeConsecutiveStreamDrops = 0;
      return { mp3Buf: res.mp3Buf };
    }
    if (res.isHandshakeError) {
      edgeConsecutiveConnErrors++;
      if (edgeConsecutiveConnErrors >= 2) {
        edgeWsCooldownUntil = Date.now() + 35 * 1000;
      }
    } else {
      edgeConsecutiveStreamDrops++;
      if (edgeConsecutiveStreamDrops >= 2) {
        edgeWsCooldownUntil = Date.now() + 35 * 1000;
      }
    }
    return { mp3Buf: null, err: res.err };
  };

  const edgeClauses =
    rawText.length > 160 ? splitTextForGoogleTts(rawText, 160) : [rawText];

  let mp3Buf: Buffer | null = null;
  let lastEdgeErr: unknown;

  if (edgeClauses.length === 1) {
    const single = await tryEdgeOnce(edgeClauses[0]);
    mp3Buf = single.mp3Buf;
    lastEdgeErr = single.err;
  } else if (edgeClauses.length > 1) {
    const clauseResults = await Promise.all(
      edgeClauses.map(async (clause) => {
        const res = await tryEdgeOnce(clause);
        if (res.mp3Buf) return res.mp3Buf;
        try {
          const gtChunk = await fetchGoogleTranslateMp3Buffer(clause, gttsLang);
          if (gtChunk.length >= 128) return gtChunk;
        } catch {
          // handled below
        }
        if (res.err) lastEdgeErr = res.err;
        return null;
      })
    );
    if (clauseResults.every((b): b is Buffer => Boolean(b && b.length >= 128))) {
      mp3Buf = Buffer.concat(clauseResults);
    }
  }

  if (mp3Buf) {
    try {
      const edgeWav = await applyAcousticVoiceMatchingFilters({
        inputBuffer: mp3Buf,
        extHint: ".mp3",
        targetProfile,
        targetPitchHz: params.targetPitchHz,
        ageGroup: params.ageGroup,
        ageYears: params.ageYears,
        emotion: params.emotion,
      });
      if (hasAudibleWavSignal(edgeWav)) {
        return edgeWav;
      }
      lastEdgeErr = new Error("Edge Neural TTS produced silent output.");
    } catch (filterErr) {
      lastEdgeErr = filterErr;
    }
  }

  let gttsErr: unknown;
  try {
    const gttsWav = await synthesizeWithGoogleTranslateTtsFallback({
      text: rawText,
      lang: gttsLang,
      targetProfile,
      targetPitchHz: params.targetPitchHz,
      ageGroup: params.ageGroup,
      ageYears: params.ageYears,
      emotion: params.emotion,
    });
    if (hasAudibleWavSignal(gttsWav)) {
      return gttsWav;
    }
    gttsErr = new Error("Google Translate TTS produced silent output.");
  } catch (err) {
    gttsErr = err;
  }

  if (getGeminiApiKey() && Date.now() >= geminiTtsCooldownUntil) {
    try {
      const geminiWav = await synthesizeWithGeminiTtsFallback({
        text: rawText,
        gender: params.gender,
        ageGroup: params.ageGroup,
        ageYears: params.ageYears,
        emotion: params.emotion,
        preset: params.preset,
        style: params.style,
        targetProfile,
        targetPitchHz: params.targetPitchHz,
      });
      if (hasAudibleWavSignal(geminiWav)) {
        return geminiWav;
      }
    } catch (geminiErr) {
      throw lastEdgeErr || gttsErr || geminiErr;
    }
  }

  throw lastEdgeErr || gttsErr || new Error("All Khmer TTS engines failed.");
}

function getDramaGenrePrompt(genre: string): string {
  switch (genre) {
    case "palace":
      return "Chinese historical palace/wuxia drama (រឿងភាគបុរាណចិន/រាជវាំង). Use authentic Khmer royal/historical court drama diction where appropriate (e.g., ព្រះអង្គ, ម្ចាស់ក្សត្រី, ទូលបង្គំ, មេទ័ព, លោកគ្រូ) while staying crisp, emotional, and natural for voice dubbing.";
    case "wuxia":
      return "Chinese martial arts wuxia/xianxia drama (រឿងគុននិយម/ទេពអប្សរ). Use poetic yet punchy Khmer martial drama phrasing (e.g., លោកគ្រូ, សិស្សប្អូន, ពិភពគុន, ក្បាច់គុន).";
    case "modern":
      return "Modern Chinese urban/romance drama (រឿងភាគសម័យទំនើប). Use natural, relatable contemporary Cambodian spoken Khmer (e.g., បង, អូន, ឯង, លោកប្រធាន, ហេតុអ្វី, មែនឬអត់).";
    default:
      return "Expressive Cambodian Khmer drama dubbing style matching speaker emotion and lip-sync length.";
  }
}

async function createApp() {
  sweepStaleTempDirs();
  const app = express();
  app.use(express.json({ limit: "35mb" }));

  const cacheDir = path.resolve(__dirname, "public", "assets", "cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const downloadsRootDir = path.resolve(__dirname, "downloads");
  fs.mkdirSync(downloadsRootDir, { recursive: true });
  const DEFAULT_DOWNLOAD_FOLDER = "ApsaraDub-Exports";
  fs.mkdirSync(path.join(downloadsRootDir, DEFAULT_DOWNLOAD_FOLDER), { recursive: true });

  const sanitizeFolderSegment = (raw: unknown): string => {
    const cleaned = String(raw || "")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
      .replace(/\.{2,}/g, "")
      .replace(/^\.+|\.+$/g, "")
      .trim()
      .slice(0, 80);
    return cleaned || DEFAULT_DOWNLOAD_FOLDER;
  };

  const sanitizeDownloadFilename = (raw: unknown): string => {
    const base = path.basename(String(raw || "download.bin").replace(/\0/g, ""));
    const cleaned = base
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
      .replace(/^\.+/, "")
      .trim()
      .slice(0, 140);
    return cleaned || `apsaradub-${Date.now()}.bin`;
  };

  const resolveSafeFolderPath = (folderName: string): string => {
    const safe = sanitizeFolderSegment(folderName);
    const resolved = path.resolve(downloadsRootDir, safe);
    if (!resolved.startsWith(downloadsRootDir + path.sep)) {
      throw new Error("Invalid folder path.");
    }
    return resolved;
  };

  // Clean temporary dub synthesis buffers and any stale FFmpeg temp folders after video download
  app.post("/api/system/cleanup-temp", (_req, res) => {
    const clearedCacheEntries = dubSynthCache.size;
    dubSynthCache.clear();
    const removedTempDirs = sweepStaleTempDirs();
    res.json({
      cleared: true,
      clearedCacheEntries,
      removedTempDirs,
    });
  });

  // List download folders and files inside the active folder
  app.get("/api/downloads/folders", (req, res) => {
    try {
      fs.mkdirSync(downloadsRootDir, { recursive: true });
      fs.mkdirSync(path.join(downloadsRootDir, DEFAULT_DOWNLOAD_FOLDER), { recursive: true });
      const requested = typeof req.query.folder === "string" && req.query.folder.trim()
        ? sanitizeFolderSegment(req.query.folder)
        : DEFAULT_DOWNLOAD_FOLDER;

      const folderEntries = fs.readdirSync(downloadsRootDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => {
          const dirPath = path.join(downloadsRootDir, d.name);
          const stat = fs.statSync(dirPath);
          let fileCount = 0;
          let totalBytes = 0;
          try {
            for (const f of fs.readdirSync(dirPath, { withFileTypes: true })) {
              if (!f.isFile()) continue;
              fileCount++;
              totalBytes += fs.statSync(path.join(dirPath, f.name)).size;
            }
          } catch {
            // ignore unreadable entries
          }
          return {
            name: d.name,
            fileCount,
            totalBytes,
            updatedAt: stat.mtime.toISOString(),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      const activeFolder = folderEntries.some((f) => f.name === requested)
        ? requested
        : folderEntries[0]?.name || DEFAULT_DOWNLOAD_FOLDER;
      const activeDir = resolveSafeFolderPath(activeFolder);
      fs.mkdirSync(activeDir, { recursive: true });

      const files = fs.readdirSync(activeDir, { withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => {
          const stat = fs.statSync(path.join(activeDir, f.name));
          return {
            name: f.name,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
            downloadUrl: `/api/downloads/file?folder=${encodeURIComponent(
              activeFolder
            )}&filename=${encodeURIComponent(f.name)}`,
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      res.json({
        rootPath: downloadsRootDir,
        activeFolder,
        folders: folderEntries,
        files,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed listing download folders.",
      });
    }
  });

  // Create or ensure a download folder
  app.post("/api/downloads/folders", (req, res) => {
    try {
      const safeName = sanitizeFolderSegment(req.body?.name);
      const targetDir = resolveSafeFolderPath(safeName);
      fs.mkdirSync(targetDir, { recursive: true });
      res.json({
        ok: true,
        name: safeName,
        path: targetDir,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed creating folder.",
      });
    }
  });

  // Delete an empty or custom download folder (cannot delete default folder)
  app.delete("/api/downloads/folders/:name", (req, res) => {
    try {
      const safeName = sanitizeFolderSegment(req.params.name);
      if (safeName === DEFAULT_DOWNLOAD_FOLDER) {
        return res.status(400).json({ error: "មិនអាចលុប Folder លំនាំដើមបានទេ។" });
      }
      const targetDir = resolveSafeFolderPath(safeName);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      res.json({ ok: true, deleted: safeName });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed deleting folder.",
      });
    }
  });

  // Save a downloaded file directly into a chosen server/workspace folder
  app.post(
    "/api/downloads/save",
    express.raw({ type: "application/octet-stream", limit: "400mb" }),
    async (req, res) => {
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length === 0) {
          return res.status(400).json({ error: "Empty file payload." });
        }
        const safeFolder = sanitizeFolderSegment(req.query.folder);
        const safeFilename = sanitizeDownloadFilename(req.query.filename);
        const targetDir = resolveSafeFolderPath(safeFolder);
        fs.mkdirSync(targetDir, { recursive: true });
        const targetFile = path.resolve(targetDir, safeFilename);
        if (!targetFile.startsWith(targetDir + path.sep)) {
          return res.status(400).json({ error: "Invalid file path." });
        }
        await fs.promises.writeFile(targetFile, rawBuf);
        req.body = undefined;
        res.json({
          ok: true,
          folder: safeFolder,
          filename: safeFilename,
          sizeBytes: rawBuf.length,
          savedPath: targetFile,
          downloadUrl: `/api/downloads/file?folder=${encodeURIComponent(
            safeFolder
          )}&filename=${encodeURIComponent(safeFilename)}`,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Failed saving file to folder.",
        });
      }
    }
  );

  // Download a file from a workspace folder
  app.get("/api/downloads/file", (req, res) => {
    try {
      const safeFolder = sanitizeFolderSegment(req.query.folder);
      const safeFilename = sanitizeDownloadFilename(req.query.filename);
      const targetDir = resolveSafeFolderPath(safeFolder);
      const targetFile = path.resolve(targetDir, safeFilename);
      if (!targetFile.startsWith(targetDir + path.sep) || !fs.existsSync(targetFile)) {
        return res.status(404).json({ error: "File not found in folder." });
      }
      res.download(targetFile, safeFilename);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed reading file.",
      });
    }
  });

  // Delete a file from a workspace folder
  app.delete("/api/downloads/file", (req, res) => {
    try {
      const safeFolder = sanitizeFolderSegment(req.query.folder);
      const safeFilename = sanitizeDownloadFilename(req.query.filename);
      const targetDir = resolveSafeFolderPath(safeFolder);
      const targetFile = path.resolve(targetDir, safeFilename);
      if (targetFile.startsWith(targetDir + path.sep) && fs.existsSync(targetFile)) {
        fs.unlinkSync(targetFile);
      }
      res.json({ ok: true, deleted: safeFilename });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed deleting file.",
      });
    }
  });

  // Serve & proxy Khmer-Text-to-Speech / ApsaraVox GitHub audio assets with local disk cache
  app.get("/assets/aistudio/:filename", async (req, res) => {
    try {
      const localPath = await ensureApsaraAssetCached(
        cacheDir,
        "aistudio",
        req.params.filename
      );
      res.sendFile(localPath);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : "Asset not found",
      });
    }
  });

  app.get("/assets/samples/:filename", async (req, res) => {
    try {
      const localPath = await ensureApsaraAssetCached(
        cacheDir,
        "samples",
        req.params.filename
      );
      res.sendFile(localPath);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : "Sample not found",
      });
    }
  });

  const buildApsaraDiscoveryPayload = (req: express.Request) => {
    const proto =
      (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ||
      req.protocol ||
      "http";
    const host =
      (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
      req.get("host") ||
      `localhost:${PORT}`;
    const origin = `${proto}://${host}`;
    const geminiReady = Boolean(getGeminiApiKey());
    return {
      service: "ApsaraVox 23 Studio Engine",
      protocolVersion: "1.1.0",
      repository: APSARA_REPO_URL,
      repoSlug: APSARA_REPO_SLUG,
      rawBaseUrl: APSARA_GITHUB_RAW_BASE,
      baseUrl: origin,
      localDefaultUrl: APSARAVOX_LOCAL_URL || "http://127.0.0.1:8765",
      endpoints: {
        discover: `${origin}/.well-known/apsaravox.json`,
        manifest: `${origin}/api/apsara/manifest`,
        ttsPreview: `${origin}/api/tts/listen`,
        dubSynthesize: `${origin}/api/dub/synthesize`,
        dubBatchStream: `${origin}/api/dub/synthesize-batch-stream`,
        voiceTypingClip: `${origin}/api/transcribe-audio`,
        polishKhmer: `${origin}/api/polish-khmer`,
        translateMultilingual: `${origin}/api/translate-multilingual`,
        analyzeSpeakers: `${origin}/api/analyze-speakers`,
        translateSpeakerSegments: `${origin}/api/translate-speaker-segments`,
        liveWsTranscribe: `${origin.replace(/^http/, "ws")}/ws/transcribe`,
        voxcpm2Status: `${origin}/api/voxcpm2/status`,
        voxcpm2Sync: `${origin}/api/voxcpm2/sync`,
        voxcpm2File: `${origin}/api/voxcpm2/file`,
      },
      engines: {
        tts: [
          {
            id: "auto",
            name: "ApsaraVox 23 (VoxCPM2 + Neural ខ្មែរ + Gemini TTS)",
            available: true,
            local: Boolean(APSARAVOX_LOCAL_URL),
          },
          {
            id: "voxcpm2",
            name: "VoxCPM2 · voxcpm2-khmer-tts (Standalone)",
            repository: VOXCPM2_KHMER_REPO_URL,
            repoSlug: VOXCPM2_KHMER_REPO_SLUG,
            standalone: true,
            available:
              voxCpm2SyncState.localPythonReady ||
              voxCpm2SyncState.localBridgeReady ||
              Date.now() >= voxCpmZeroGpuCooldownUntil,
            local: voxCpm2SyncState.localPythonReady || voxCpm2SyncState.localBridgeReady,
          },
          {
            id: "edge",
            name: "ApsaraVox Neural Khmer",
            available: true,
            local: false,
          },
          {
            id: "gemini-tts",
            name: "Gemini TTS Fallback (gemini-3.8-flash-lite-tts / flash-tts)",
            available: geminiReady,
            local: false,
          },
        ],
      },
    };
  };

  app.get("/.well-known/apsaravox.json", (req, res) => {
    res.json(buildApsaraDiscoveryPayload(req));
  });

  app.get("/api/discover", (req, res) => {
    res.json(buildApsaraDiscoveryPayload(req));
  });

  // Quick Khmer TTS preview endpoint (compatible with teyvote-cloud/Khmer-Text-to-Speech)
  app.post("/api/tts/listen", async (req, res) => {
    const { text, gender = "female", preset = "storyteller", style = "", voiceName = "Sota" } =
      req.body ?? {};
    const cleanText = sanitizeTextForSpeech(String(text || ""));
    if (!cleanText) {
      return res.status(400).json({ error: "Text is required for audio synthesis." });
    }
    try {
      const wavBuf = await synthesizeWithEdgeKhmerTts({
        text: cleanText,
        gender: String(gender),
        voiceName: String(voiceName),
        preset: String(preset),
        style: String(style),
      });
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "no-store");
      res.send(wavBuf);
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  // Sync live manifest metadata from https://github.com/teyvote-cloud/Khmer-Text-to-Speech.git
  app.get("/api/apsara/manifest", async (_req, res) => {
    try {
      const fetchFirstOk = async (relPath: string) => {
        const urls = buildManifestCandidateUrls(relPath);
        for (const u of urls) {
          try {
            const resp = await fetch(u, { signal: AbortSignal.timeout(10000) });
            if (resp.ok) return resp;
          } catch {
            // try next candidate
          }
        }
        throw new Error(`Unable to reach ${APSARA_REPO_SLUG} GitHub repository.`);
      };

      const [manifestRes, presetsRes] = await Promise.all([
        fetchFirstOk(APSARA_MANIFEST_PATHS.voicesManifest),
        fetchFirstOk(APSARA_MANIFEST_PATHS.voicePresets),
      ]);
      const voicesManifest = await readUpstreamJsonSafe<{ voices?: unknown[] }>(
        manifestRes,
        "Khmer-Text-to-Speech manifest"
      );
      const voicePresets = await readUpstreamJsonSafe(
        presetsRes,
        "Khmer-Text-to-Speech presets"
      );
      const baseCount = Array.isArray(voicesManifest?.voices)
        ? voicesManifest.voices.length
        : 0;
      res.json({
        synced: true,
        repo: APSARA_REPO_URL,
        repoSlug: APSARA_REPO_SLUG,
        rawBaseUrl: APSARA_GITHUB_RAW_BASE,
        voiceCount: baseCount,
        totalCatalogVoices: baseCount || 23,
        syncedAt: new Date().toISOString(),
        voicesManifest,
        voicePresets,
      });
    } catch (err) {
      res.status(502).json({
        synced: false,
        repo: APSARA_REPO_URL,
        repoSlug: APSARA_REPO_SLUG,
        error: err instanceof Error ? err.message : "GitHub sync failed",
      });
    }
  });

  // Standalone VoxCPM2 + voxcpm2-khmer-tts endpoints (auto-pulls https://github.com/chomroeun123/voxcpm2-khmer-tts-.git)
  app.get("/api/voxcpm2/status", async (req, res) => {
    try {
      const localUrlParam =
        typeof req.query.localUrl === "string" ? req.query.localUrl : undefined;
      const status = await syncVoxCpm2KhmerRepo(false, localUrlParam);
      res.json(status);
    } catch (err) {
      res.status(500).json({
        connected: false,
        standalone: true,
        repoUrl: VOXCPM2_KHMER_REPO_URL,
        repoSlug: VOXCPM2_KHMER_REPO_SLUG,
        error: err instanceof Error ? err.message : "Failed checking voxcpm2-khmer-tts status",
      });
    }
  });

  app.post("/api/voxcpm2/sync", async (req, res) => {
    try {
      const localUrlBody =
        typeof req.body?.localServerUrl === "string"
          ? req.body.localServerUrl
          : undefined;
      const status = await syncVoxCpm2KhmerRepo(true, localUrlBody);
      res.json(status);
    } catch (err) {
      res.status(502).json({
        connected: false,
        standalone: true,
        repoUrl: VOXCPM2_KHMER_REPO_URL,
        repoSlug: VOXCPM2_KHMER_REPO_SLUG,
        error:
          err instanceof Error
            ? err.message
            : "មិនអាចទាញយកកូដពី chomroeun123/voxcpm2-khmer-tts-.git បានទេ",
      });
    }
  });

  app.get("/api/voxcpm2/file", async (req, res) => {
    try {
      const relPath = sanitizeVoxCpm2RepoFilePath(req.query.path);
      if (!relPath) {
        return res.status(400).json({ error: "Invalid voxcpm2-khmer-tts file path." });
      }
      await syncVoxCpm2KhmerRepo(false);
      const absPath = path.join(VOXCPM2_VENDOR_DIR, relPath);
      if (!fs.existsSync(absPath)) {
        return res.status(404).json({ error: `File not found in synced repo: ${relPath}` });
      }
      const content = fs.readFileSync(absPath, "utf-8");
      res.json({
        path: relPath,
        repoUrl: VOXCPM2_KHMER_REPO_URL,
        repoSlug: VOXCPM2_KHMER_REPO_SLUG,
        commitSha: voxCpm2SyncState.commitSha,
        content,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed reading synced file.",
      });
    }
  });

  // Incremental O(N) JSON object extractor for streaming Gemini Type.ARRAY responses
  class JsonArrayStreamExtractor {
    private buffer = "";
    private scanIdx = 0;
    private inString = false;
    private escaped = false;
    private depth = 0;
    private objStart = -1;

    push(chunkText: string): Record<string, unknown>[] {
      if (!chunkText) return [];
      this.buffer += chunkText;
      const out: Record<string, unknown>[] = [];
      const len = this.buffer.length;
      while (this.scanIdx < len) {
        const ch = this.buffer[this.scanIdx];
        if (this.inString) {
          if (this.escaped) {
            this.escaped = false;
          } else if (ch === "\\") {
            this.escaped = true;
          } else if (ch === '"') {
            this.inString = false;
          }
        } else if (ch === '"') {
          this.inString = true;
        } else if (ch === "{") {
          if (this.depth === 0) this.objStart = this.scanIdx;
          this.depth++;
        } else if (ch === "}") {
          if (this.depth > 0) {
            this.depth--;
            if (this.depth === 0 && this.objStart >= 0) {
              const rawObj = this.buffer.slice(this.objStart, this.scanIdx + 1);
              this.objStart = -1;
              try {
                const parsed = JSON.parse(rawObj);
                if (parsed && typeof parsed === "object") {
                  out.push(parsed as Record<string, unknown>);
                }
              } catch {
                // ignore malformed partial object; final pass can recover if needed
              }
            }
          }
        }
        this.scanIdx++;
      }
      return out;
    }

    get fullText(): string {
      return this.buffer;
    }
  }

  const validAgeGroups = new Set(["child", "teen", "adult", "senior"]);

  const extractWavBufferForSilenceCheck = (
    audioBase64: unknown,
    mimeType: unknown
  ): Buffer | null => {
    const m = String(mimeType || "").toLowerCase();
    if (!m.includes("wav") || typeof audioBase64 !== "string" || !audioBase64) {
      return null;
    }
    try {
      const clean = audioBase64.includes(",")
        ? audioBase64.split(",").pop() || ""
        : audioBase64;
      if (!clean) return null;
      return Buffer.from(clean, "base64");
    } catch {
      return null;
    }
  };

  const normalizeExtractedCue = (
    item: Record<string, unknown>,
    idx: number,
    clipDur: number,
    offsetSec: number,
    allowTranslation = true,
    wavBuf: Buffer | null = null
  ) => {
    const rawOriginal = String(
      item.zh ??
        item.chineseText ??
        item.text ??
        item.originalText ??
        item.transcript ??
        ""
    ).trim();
    const chineseText = sanitizeTranscriptText(rawOriginal);
    // If original text was non-empty but stripped completely as a non-speech/outro hallucination, drop the cue
    if (rawOriginal && !chineseText) return null;

    const rawKhmer = allowTranslation
      ? String(item.km ?? item.khmerText ?? "").trim()
      : "";
    const khmerText = allowTranslation ? sanitizeTranscriptText(rawKhmer) : "";
    if (!chineseText && !khmerText) return null;

    const rawStart = Number(item.s ?? item.startSec);
    const rawEnd = Number(item.e ?? item.endSec);
    const start = Math.max(
      0,
      Math.min(clipDur - 0.4, Number.isFinite(rawStart) ? rawStart : idx * 2.5)
    );
    const end = Math.max(
      start + 0.45,
      Math.min(clipDur, Number.isFinite(rawEnd) ? rawEnd : start + 2.5)
    );

    if (wavBuf && isWavWindowSilent(measureWavPcmWindowRms(wavBuf, start, end))) {
      return null;
    }

    const rawGender = String(item.g ?? item.speakerGender ?? "").trim().toLowerCase();
    const speakerGender =
      rawGender === "m" || rawGender === "male" ? "male" : "female";

    const rawAge = String(item.a ?? item.speakerAgeGroup ?? "").trim().toLowerCase();
    const speakerAgeGroup = (
      validAgeGroups.has(rawAge) ? rawAge : "adult"
    ) as "child" | "teen" | "adult" | "senior";

    const rawEmotion = String(item.m ?? item.emotion ?? "natural").trim();
    const emotion = EMOTION_DIRECTIONS[rawEmotion] ? rawEmotion : "natural";
    const speakerName = String(item.n ?? item.speakerName ?? "តួអង្គ ១").trim();

    return {
      startSec: Number((start + offsetSec).toFixed(2)),
      endSec: Number((end + offsetSec).toFixed(2)),
      speakerName: speakerName || "តួអង្គ ១",
      speakerGender,
      speakerAgeGroup,
      emotion,
      chineseText,
      khmerText,
    };
  };

  const compactSinglePassSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        s: { type: Type.NUMBER, description: "startSec" },
        e: { type: Type.NUMBER, description: "endSec" },
        n: { type: Type.STRING, description: "Khmer speaker name" },
        g: { type: Type.STRING, description: "f or m" },
        a: { type: Type.STRING, description: "child|teen|adult|senior" },
        m: { type: Type.STRING, description: "emotion key" },
        zh: { type: Type.STRING, description: "original speech text" },
        km: { type: Type.STRING, description: "concise natural Khmer translation" },
      },
      required: ["s", "e", "n", "g", "a", "m", "zh", "km"],
    },
  };

  const transcribeOnlySchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        s: { type: Type.NUMBER, description: "startSec" },
        e: { type: Type.NUMBER, description: "endSec" },
        n: { type: Type.STRING, description: "Khmer speaker name" },
        g: { type: Type.STRING, description: "f or m" },
        a: { type: Type.STRING, description: "child|teen|adult|senior" },
        m: { type: Type.STRING, description: "emotion key" },
        zh: { type: Type.STRING, description: "verbatim original speech text" },
      },
      required: ["s", "e", "n", "g", "a", "m", "zh"],
    },
  };

  const resolveFileModelsForProfile = (
    modelProfileRaw: unknown,
    speedModeRaw: unknown
  ) => {
    const route = resolveStudioFileModelRoute({
      modelProfileRaw,
      speedModeRaw,
      tracker: geminiQuotaTracker,
    });
    const thinkingLevel =
      route.preferredThinkingLevel === "MEDIUM"
        ? ThinkingLevel.MEDIUM
        : route.preferredThinkingLevel === "LOW"
        ? ThinkingLevel.LOW
        : ThinkingLevel.MINIMAL;

    return {
      profile: route.profile,
      primaryModel: route.primaryModel,
      backupModel: route.backupModel,
      useTranscribePrepass: route.useTranscribePrepass,
      thinkingLevel,
      allGeminiModelsCoolingDown: route.allGeminiModelsCoolingDown,
    };
  };

  const buildTranscribePayload = async (body: Record<string, unknown>) => {
    const {
      audioBase64,
      mimeType = "audio/wav",
      durationSec = 45,
      offsetSec = 0,
      dramaGenre = "palace",
      existingSpeakers = [],
      speedMode = "lightning",
      modelProfile = "smart_auto",
      allowTranslation = true,
    } = body ?? {};

    const allowKhmerTranslation = allowTranslation !== false;
    const clipDur = Math.max(0.5, Number(durationSec) || 45);
    const numOffset = Number(offsetSec) || 0;
    const genreGuide = getDramaGenrePrompt(String(dramaGenre || "palace"));
    const speakerHint =
      Array.isArray(existingSpeakers) && existingSpeakers.length > 0
        ? `Reuse Khmer names when same voice returns: ${existingSpeakers.join(", ")}.`
        : "Use consistent Khmer names (e.g. ព្រះនាង, មេទ័ព, តួស្រី ១, តួប្រុស ១, លោកតា, លោកយាយ, ក្មេងប្រុស, ក្មេងស្រី).";

    const route = resolveFileModelsForProfile(modelProfile, speedMode);
    let verbatimHint = "";
    if (route.useTranscribePrepass) {
      try {
        const sttResp = await getAi().models.generateContent({
          model: GEMINI_TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: String(mimeType || "audio/wav"),
                  data: String(audioBase64),
                },
              },
              {
                text: "Transcribe ONLY clearly audible human dialogue verbatim. NEVER transcribe on-screen titles/watermarks/credits, NEVER invent intro/outro lines (Thank you for watching / Subscribe / 谢谢观看 / 下集更精彩 / [Music]), and return empty text if silent or instrumental music only.",
              },
            ],
          },
          config: { httpOptions: { timeout: 30000 } },
        });
        const verbatim = sanitizeTranscriptText(sttResp.text || "");
        if (verbatim) {
          verbatimHint = `\nReference verbatim transcript from gemini-3.5-transcribe: "${verbatim.slice(0, 1500)}"`;
        }
      } catch (prepassErr) {
        if (isDailyQuotaError(prepassErr)) {
          geminiQuotaTracker.markDailyQuotaExhausted(GEMINI_TRANSCRIBE_MODEL, prepassErr);
        }
        // Proceed with direct multimodal audio analysis if transcribe prepass is unavailable
      }
    }

    const audioContents = {
      parts: [
        {
          inlineData: {
            mimeType: String(mimeType || "audio/wav"),
            data: String(audioBase64),
          },
        },
        {
          text: allowKhmerTranslation
            ? `Clip ${clipDur.toFixed(2)}s. Split every audible spoken phrase tightly (0..${clipDur.toFixed(2)}s, never merge speakers). Omit silent/music-only intro, middle, or outro sections. Return JSON array with keys s(startSec), e(endSec), n(Khmer speakerName), g("f"|"m"), a("child"|"teen"|"adult"|"senior"), m(emotion), zh(original speech), km(concise natural spoken Khmer dubbing). Return [] if silent/music only.${verbatimHint}`
            : `Clip ${clipDur.toFixed(2)}s. Split every audible spoken phrase tightly (0..${clipDur.toFixed(2)}s, never merge speakers). Omit silent/music-only intro, middle, or outro sections. TRANSCRIBE ONLY — DO NOT TRANSLATE INTO KHMER. Return JSON array with keys s(startSec), e(endSec), n(Khmer speakerName), g("f"|"m"), a("child"|"teen"|"adult"|"senior"), m(emotion), zh(verbatim original spoken text). Return [] if silent/music only.${verbatimHint}`,
        },
      ],
    };

    const antiPhantomRule =
      'STRICT ANTI-HALLUCINATION RULE: Transcribe ONLY clearly audible human speech from this audio. NEVER invent or hallucinate intro/middle/outro phrases ("Thank you for watching", "Subscribe", "谢谢观看", "下集更精彩", "សូមអរគុណសម្រាប់ការទស្សនា"), NEVER output [Music]/(Silence) tags, and NEVER invent cues over silent or BGM-only gaps.';

    const systemInstruction = allowKhmerTranslation
      ? `Lightning-fast drama audio splitter & Khmer dubbing translator.
${antiPhantomRule}
${genreGuide}
${speakerHint}
Keys: s=startSec, e=endSec, n=Khmer speakerName, g="f"|"m", a="child"|"teen"|"adult"|"senior", m=natural|happy_laugh|sad_tearful|crying_sobbing|angry_intense|surprised_gasp|whisper_secret|empathetic_comfort, zh=original speech, km=pure spoken Khmer (no Chinese).`
      : `Lightning-fast drama audio splitter & verbatim speech transcriber (TRANSCRIBE ONLY).
${antiPhantomRule}
${genreGuide}
${speakerHint}
CRITICAL: Khmer translation is LOCKED/DISABLED. Do NOT translate into Khmer. Return only the verbatim original speech in "zh".
Keys: s=startSec, e=endSec, n=Khmer speakerName, g="f"|"m", a="child"|"teen"|"adult"|"senior", m=natural|happy_laugh|sad_tearful|crying_sobbing|angry_intense|surprised_gasp|whisper_secret|empathetic_comfort, zh=verbatim original speech.`;

    return {
      clipDur,
      offsetSec: numOffset,
      audioContents,
      systemInstruction,
      responseSchema: allowKhmerTranslation
        ? compactSinglePassSchema
        : transcribeOnlySchema,
      primaryModel: route.primaryModel,
      backupModel: route.backupModel,
      thinkingLevel: route.thinkingLevel,
      usedTranscribePrepass: Boolean(verbatimHint),
      allowTranslation: allowKhmerTranslation,
    };
  };

  const isKeylessSttProfile = (profileRaw: unknown): boolean => {
    const p = String(profileRaw || "");
    return p === "khmer_voice_typing" || p === "khmer_whisper_keyless";
  };

  const extFromAudioMime = (mimeRaw: unknown): string => {
    const m = String(mimeRaw || "").toLowerCase();
    if (m.includes("mp4") || m.includes("m4a")) return ".mp4";
    if (m.includes("webm")) return ".webm";
    if (m.includes("mpeg") || m.includes("mp3")) return ".mp3";
    if (m.includes("ogg")) return ".ogg";
    return ".wav";
  };

  // Lightning SSE Streaming Audio Listening -> Phrase Splitting -> Speaker Classification -> Khmer Translation (Gemini AI or Khmer Voice Typing / Keyless Whisper)
  app.post("/api/drama/transcribe-translate-stream", async (req, res) => {
    const abortCtrl = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abortCtrl.abort();
    });

    try {
      const {
        audioBase64,
        mimeType = "audio/wav",
        durationSec = 45,
        offsetSec = 0,
        modelProfile = "smart_auto",
        speedMode = "lightning",
        allowTranslation = true,
        useKeyless = false,
      } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Audio data is required." });
      }

      const routeCheck = resolveFileModelsForProfile(modelProfile, speedMode);
      const wantKeylessStt =
        Boolean(useKeyless) ||
        isKeylessSttProfile(modelProfile) ||
        !getGeminiApiKey() ||
        routeCheck.allGeminiModelsCoolingDown;

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const writeSse = (event: string, data: unknown) => {
        if (res.writableEnded || abortCtrl.signal.aborted) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const runKeylessStream = async () => {
        const cleanB64 = audioBase64.includes(",")
          ? audioBase64.split(",").pop() || ""
          : audioBase64;
        const audioBuf = Buffer.from(cleanB64, "base64");
        const decoded = await decodeMediaBufferTo16kPcm(audioBuf, extFromAudioMime(mimeType));
        const sttLang: SttLanguage = modelProfile === "khmer_voice_typing" ? "km" : "auto";
        const sttModelMode =
          modelProfile === "khmer_voice_typing"
            ? "khmer"
            : speedMode === "accurate"
            ? "balanced"
            : "fast";
        const allowKhmer = allowTranslation !== false;
        let emittedCount = 0;

        const sttResult = await transcribeAudioKeyless({
          pcm: decoded.pcm,
          durationSec: decoded.durationSec || Math.max(0.5, Number(durationSec) || 45),
          offsetSec: Number(offsetSec) || 0,
          language: sttLang,
          modelMode: sttModelMode,
          diarize: true,
          dramaNaming: true,
          translateTo: allowKhmer ? "km" : "none",
          signal: abortCtrl.signal,
          onSegment: (seg) => {
            const cleanOrig = sanitizeTranscriptText(seg.text);
            if (!cleanOrig) return;
            const cleanKm = allowKhmer
              ? sanitizeTranscriptText(stripStrayThaiFromKhmer(seg.translatedText || cleanOrig))
              : "";
            emittedCount++;
            writeSse("cue", {
              startSec: seg.startSec,
              endSec: seg.endSec,
              speakerName: seg.speakerName,
              speakerGender: seg.speakerGender,
              speakerAgeGroup: seg.speakerAgeGroup,
              emotion: "natural",
              chineseText: cleanOrig,
              khmerText: cleanKm,
            });
          },
        });

        return {
          count: emittedCount,
          modelUsed: `khmer-stt:${sttResult.modelUsed}`,
          languageUsed: sttResult.languageUsed,
        };
      };

      if (wantKeylessStt) {
        const keylessDone = await runKeylessStream();
        writeSse("done", keylessDone);
        if (!res.writableEnded) res.end();
        return;
      }

      const wavCheckBuf = extractWavBufferForSilenceCheck(audioBase64, mimeType);
      const {
        clipDur,
        offsetSec: numOffset,
        audioContents,
        systemInstruction,
        responseSchema,
        primaryModel,
        backupModel,
        thinkingLevel,
        usedTranscribePrepass,
        allowTranslation: allowKhmerTrans,
      } = await buildTranscribePayload(req.body ?? {});

      let streamCueTotal = 0;
      const streamModel = async (modelName: string) => {
        const extractor = new JsonArrayStreamExtractor();
        let emittedCount = 0;

        const streamResp = await getAi().models.generateContentStream({
          model: modelName,
          contents: audioContents,
          config: {
            httpOptions: { timeout: 60000 },
            abortSignal: abortCtrl.signal,
            systemInstruction,
            thinkingConfig: {
              thinkingLevel: resolveSafeThinkingLevel(modelName, thinkingLevel),
            },
            responseMimeType: "application/json",
            responseSchema,
          },
        });

        for await (const chunk of streamResp) {
          if (abortCtrl.signal.aborted) break;
          const textPart = chunk.text ?? "";
          if (!textPart) continue;
          const items = extractor.push(textPart);
          for (const item of items) {
            const normalized = normalizeExtractedCue(
              item,
              emittedCount,
              clipDur,
              numOffset,
              allowKhmerTrans,
              wavCheckBuf
            );
            if (normalized) {
              emittedCount++;
              streamCueTotal++;
              writeSse("cue", normalized);
            }
          }
        }

        // Recover any trailing objects if stream closed slightly before array bracket
        if (emittedCount === 0 && extractor.fullText.trim()) {
          const recovered = parseJsonArrayResilient<Record<string, unknown>>(
            extractor.fullText
          );
          for (const item of recovered) {
            const normalized = normalizeExtractedCue(
              item,
              emittedCount,
              clipDur,
              numOffset,
              allowKhmerTrans,
              wavCheckBuf
            );
            if (normalized) {
              emittedCount++;
              streamCueTotal++;
              writeSse("cue", normalized);
            }
          }
        }

        return {
          count: emittedCount,
          modelUsed: usedTranscribePrepass
            ? `gemini-3.5-transcribe+${modelName}`
            : modelName,
          languageUsed: undefined as string | undefined,
        };
      };

      const outcome = await executeWithModelAndKeylessFallback({
        primaryModel,
        backupModel,
        tracker: geminiQuotaTracker,
        isAborted: () => abortCtrl.signal.aborted,
        canRetryAfterPrimaryError: () => streamCueTotal === 0,
        canFallbackKeylessAfterBackupError: () => streamCueTotal === 0,
        invokeModel: (model) => streamModel(model),
        runKeylessFallback: () => runKeylessStream(),
        onSwitchModel: (fromModel, toModel, err) => {
          console.warn(
            `Switching transcribe-translate-stream from ${fromModel} to ${toModel}:`,
            parseFriendlyApiError(err).message
          );
        },
        onFallbackKeyless: (lastModel, err) => {
          console.warn(
            `Switching transcribe-translate-stream from ${lastModel} to Keyless Whisper fallback:`,
            parseFriendlyApiError(err).message
          );
        },
      });

      writeSse("done", {
        count: outcome.result.count,
        modelUsed: outcome.result.modelUsed,
        ...(outcome.result.languageUsed ? { languageUsed: outcome.result.languageUsed } : {}),
      });
      if (!res.writableEnded) res.end();
    } catch (err) {
      if (abortCtrl.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      console.error("Transcribe-translate-stream error:", err);
      const formatted = parseFriendlyApiError(err);
      if (!res.headersSent) {
        res.status(formatted.statusCode).json({ error: formatted.message });
      } else if (!res.writableEnded) {
        res.write(
          `event: error\ndata: ${JSON.stringify({ error: formatted.message })}\n\n`
        );
        res.end();
      }
    }
  });

  // Ultra-fast Single-Pass Audio Listening -> Phrase Splitting -> Speaker Gender & Age Classification -> Khmer Translation
  app.post("/api/drama/transcribe-translate", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = "audio/wav",
        durationSec = 45,
        offsetSec = 0,
        modelProfile = "smart_auto",
        speedMode = "lightning",
        allowTranslation = true,
        useKeyless = false,
      } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Audio data is required." });
      }

      const routeCheck = resolveFileModelsForProfile(modelProfile, speedMode);
      const wantKeylessStt =
        Boolean(useKeyless) ||
        isKeylessSttProfile(modelProfile) ||
        !getGeminiApiKey() ||
        routeCheck.allGeminiModelsCoolingDown;

      const runKeylessBatch = async () => {
        const cleanB64 = audioBase64.includes(",")
          ? audioBase64.split(",").pop() || ""
          : audioBase64;
        const audioBuf = Buffer.from(cleanB64, "base64");
        const decoded = await decodeMediaBufferTo16kPcm(audioBuf, extFromAudioMime(mimeType));
        const sttLang: SttLanguage = modelProfile === "khmer_voice_typing" ? "km" : "auto";
        const sttModelMode =
          modelProfile === "khmer_voice_typing"
            ? "khmer"
            : speedMode === "accurate"
            ? "balanced"
            : "fast";
        const allowKhmer = allowTranslation !== false;
        const sttResult = await transcribeAudioKeyless({
          pcm: decoded.pcm,
          durationSec: decoded.durationSec || Math.max(0.5, Number(durationSec) || 45),
          offsetSec: Number(offsetSec) || 0,
          language: sttLang,
          modelMode: sttModelMode,
          diarize: true,
          dramaNaming: true,
          translateTo: allowKhmer ? "km" : "none",
        });

        const cues = sttResult.segments
          .map((seg) => {
            const cleanOrig = sanitizeTranscriptText(seg.text);
            if (!cleanOrig) return null;
            const cleanKm = allowKhmer
              ? sanitizeTranscriptText(stripStrayThaiFromKhmer(seg.translatedText || cleanOrig))
              : "";
            return {
              startSec: seg.startSec,
              endSec: seg.endSec,
              speakerName: seg.speakerName,
              speakerGender: seg.speakerGender,
              speakerAgeGroup: seg.speakerAgeGroup,
              emotion: "natural",
              chineseText: cleanOrig,
              khmerText: cleanKm,
            };
          })
          .filter((c): c is NonNullable<typeof c> => c !== null);

        return {
          cues,
          modelUsed: `khmer-stt:${sttResult.modelUsed}`,
          languageUsed: sttResult.languageUsed,
        };
      };

      if (wantKeylessStt) {
        return res.json(await runKeylessBatch());
      }

      const wavCheckBuf = extractWavBufferForSilenceCheck(audioBase64, mimeType);
      const {
        clipDur,
        offsetSec: numOffset,
        audioContents,
        systemInstruction,
        responseSchema,
        primaryModel,
        backupModel,
        thinkingLevel,
        usedTranscribePrepass,
        allowTranslation: allowKhmerTrans,
      } = await buildTranscribePayload(req.body ?? {});

      const runSinglePass = async (modelName: string) =>
        callWithRetry(
          async () => {
            const response = await getAi().models.generateContent({
              model: modelName,
              contents: audioContents,
              config: {
                httpOptions: { timeout: 60000 },
                systemInstruction,
                thinkingConfig: {
                  thinkingLevel: resolveSafeThinkingLevel(modelName, thinkingLevel),
                },
                responseMimeType: "application/json",
                responseSchema,
              },
            });
            const parsed = parseJsonArrayResilient<Record<string, unknown>>(response.text ?? "[]");
            const cues = parsed
              .map((item, idx) =>
                normalizeExtractedCue(
                  item,
                  idx,
                  clipDur,
                  numOffset,
                  allowKhmerTrans,
                  wavCheckBuf
                )
              )
              .filter((c): c is NonNullable<typeof c> => Boolean(c));
            return {
              cues,
              modelUsed: usedTranscribePrepass
                ? `gemini-3.5-transcribe+${modelName}`
                : modelName,
            };
          },
          2,
          400,
          true
        );

      const outcome = await executeWithModelAndKeylessFallback({
        primaryModel,
        backupModel,
        tracker: geminiQuotaTracker,
        invokeModel: (model) => runSinglePass(model),
        runKeylessFallback: () => runKeylessBatch(),
        onSwitchModel: (fromModel, toModel, err) => {
          console.warn(
            `Switching transcribe-translate from ${fromModel} to ${toModel}:`,
            parseFriendlyApiError(err).message
          );
        },
        onFallbackKeyless: (lastModel, err) => {
          console.warn(
            `Switching transcribe-translate from ${lastModel} to Keyless Whisper fallback:`,
            parseFriendlyApiError(err).message
          );
        },
      });

      res.json(outcome.result);
    } catch (err) {
      console.error("Transcribe-translate error:", err);
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  // Batch or single-line Chinese -> Khmer translation (parallel sub-batched via Gemini AI or Keyless fallback)
  app.post("/api/drama/translate-lines", async (req, res) => {
    try {
      const {
        lines,
        dramaGenre = "palace",
        toneStyle = "natural",
        speedMode = "lightning",
        allowTranslation = true,
        useKeyless = false,
        modelProfile = "smart_auto",
        targetLanguage = "km",
      } = req.body ?? {};
      const resolvedTargetLang =
        typeof targetLanguage === "string" && targetLanguage.trim()
          ? targetLanguage.trim().toLowerCase()
          : "km";
      const isKhmerTarget = resolvedTargetLang === "km";

      if (isKhmerTarget && allowTranslation === false) {
        return res.status(403).json({
          error: "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមបកប្រែ) — សូមបើកឡើងវិញជាមុនសិន។",
        });
      }
      if (!Array.isArray(lines) || lines.length === 0) {
        return res.status(400).json({ error: "At least one dialogue line is required." });
      }

      const targetLanguageDescriptions: Record<string, string> = {
        km: "fluent pure Cambodian Khmer Unicode (អក្សរខ្មែរ U+1780–U+17FF, NEVER Thai script)",
        en: "natural expressive English",
        zh: "natural Simplified Chinese (简体中文)",
        ja: "natural Japanese (日本語)",
        th: "natural Thai (ภาษาไทย)",
        ko: "natural Korean (한국어)",
        vi: "natural Vietnamese (Tiếng Việt)",
        tl: "natural Filipino / Tagalog",
        fil: "natural Filipino / Tagalog",
        id: "natural Indonesian (Bahasa Indonesia)",
        ms: "natural Malay (Bahasa Melayu)",
        hi: "natural Hindi (हिन्दी Devanagari script)",
      };
      const targetLangDesc =
        targetLanguageDescriptions[resolvedTargetLang] ||
        `natural ${resolvedTargetLang}`;

      const isAccurate = speedMode === "accurate";
      let primaryModel: GeminiStudioModel = isAccurate
        ? GEMINI_HYDROGEN_MODEL
        : GEMINI_FLASH_LITE_MODEL;
      let backupModel: GeminiStudioModel = isAccurate
        ? GEMINI_FLASH_LITE_MODEL
        : GEMINI_HYDROGEN_MODEL;
      if (
        geminiQuotaTracker.isCoolingDown(primaryModel) &&
        !geminiQuotaTracker.isCoolingDown(backupModel)
      ) {
        const swap = primaryModel;
        primaryModel = backupModel;
        backupModel = swap;
      }

      const translateKeylessSlice = async (
        targetLines: Array<{ id?: string; speakerName?: string; chineseText?: string }>
      ) => {
        const trMap = await translateLinesKeylessBatch(
          targetLines.map((l, i) => ({
            id: String(l?.id || `line_${i}`),
            text: String(l?.chineseText || ""),
          })),
          "auto",
          resolvedTargetLang
        );
        return targetLines.map((l, i) => {
          const id = String(l?.id || `line_${i}`);
          const rawTr = trMap.get(id) || String(l?.chineseText || "");
          const baseSanitized = isKhmerTarget ? stripStrayThaiFromKhmer(rawTr) : rawTr.trim();
          const sanitized =
            toneStyle === "concise"
              ? condenseTranslationPreserveMeaning(baseSanitized, resolvedTargetLang)
              : baseSanitized;
          return {
            id,
            speakerName: String(l?.speakerName || "").trim(),
            speakerGender: "female",
            speakerAgeGroup: "adult",
            emotion: "natural",
            targetLanguage: resolvedTargetLang,
            translatedText: sanitized,
            khmerText: isKhmerTarget ? sanitized : "",
          };
        });
      };

      const wantKeylessTranslate =
        Boolean(useKeyless) ||
        isKeylessSttProfile(modelProfile) ||
        !getGeminiApiKey() ||
        (geminiQuotaTracker.isCoolingDown(primaryModel) &&
          geminiQuotaTracker.isCoolingDown(backupModel));

      if (wantKeylessTranslate) {
        return res.json({
          translations: await translateKeylessSlice(lines),
          modelUsed: "keyless-translate",
        });
      }

      const genreGuide = getDramaGenrePrompt(dramaGenre);
      const systemInstruction = buildTranslationSystemInstruction({
        targetLangCode: resolvedTargetLang,
        targetLangDesc,
        isKhmerTarget,
        genreGuide,
        toneStyle,
      });

      const responseSchema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            n: { type: Type.STRING },
            g: { type: Type.STRING },
            a: { type: Type.STRING },
            m: { type: Type.STRING },
            ...(isKhmerTarget ? { km: { type: Type.STRING } } : { tr: { type: Type.STRING } }),
          },
          required: ["id", "n", "g", "a", "m", isKhmerTarget ? "km" : "tr"],
        },
      };

      let lastUsedModel: string = primaryModel;
      const translateSlice = async (
        slice: Array<{ id: string; chineseText: string; speakerName?: string }>
      ) => {
        const payload = JSON.stringify(
          slice.map((l) => ({
            id: l.id,
            speakerName: l.speakerName || "",
            chineseText: l.chineseText,
          }))
        );
        const invoke = (modelName: string) =>
          callWithRetry(
            async () => {
              const response = await getAi().models.generateContent({
                model: modelName,
                contents: payload,
                config: {
                  httpOptions: { timeout: 45000 },
                  systemInstruction,
                  thinkingConfig: {
                    thinkingLevel: resolveSafeThinkingLevel(modelName, ThinkingLevel.MINIMAL),
                  },
                  responseMimeType: "application/json",
                  responseSchema,
                },
              });
              const rawRows = parseJsonArrayResilient<Record<string, unknown>>(
                response.text ?? "[]"
              );
              return rawRows.map((row) => {
                const rawG = String(row.g ?? row.speakerGender ?? "").trim().toLowerCase();
                const rawA = String(row.a ?? row.speakerAgeGroup ?? "").trim().toLowerCase();
                const rawM = String(row.m ?? row.emotion ?? "natural").trim();
                const rawTr = isKhmerTarget
                  ? String(row.km ?? row.khmerText ?? "").trim()
                  : String(row.tr ?? row.translatedText ?? row.km ?? "").trim();
                const baseTr = isKhmerTarget ? stripStrayThaiFromKhmer(rawTr) : rawTr;
                const cleanTr =
                  toneStyle === "concise"
                    ? condenseTranslationPreserveMeaning(baseTr, resolvedTargetLang)
                    : baseTr;
                return {
                  id: String(row.id || ""),
                  speakerName: String(row.n ?? row.speakerName ?? "").trim(),
                  speakerGender: rawG === "m" || rawG === "male" ? "male" : "female",
                  speakerAgeGroup: validAgeGroups.has(rawA) ? rawA : "adult",
                  emotion: EMOTION_DIRECTIONS[rawM] ? rawM : "natural",
                  targetLanguage: resolvedTargetLang,
                  translatedText: cleanTr,
                  khmerText: isKhmerTarget ? cleanTr : "",
                };
              });
            },
            2,
            400,
            true
          );

        const outcome = await executeWithModelAndKeylessFallback({
          primaryModel,
          backupModel,
          tracker: geminiQuotaTracker,
          invokeModel: (model) => invoke(model),
          runKeylessFallback: () => translateKeylessSlice(slice),
        });
        lastUsedModel = outcome.usedKeylessFallback ? "keyless-translate" : outcome.modelUsed;
        return outcome.result;
      };

      const BATCH_SIZE = 24;
      const slices: Array<Array<{ id: string; chineseText: string; speakerName?: string }>> = [];
      for (let i = 0; i < lines.length; i += BATCH_SIZE) {
        slices.push(lines.slice(i, i + BATCH_SIZE));
      }

      const results = new Array(slices.length);
      let cursor = 0;
      const workerCount = Math.min(8, slices.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            const idx = cursor++;
            if (idx >= slices.length) break;
            results[idx] = await translateSlice(slices[idx]);
          }
        })
      );

      res.json({ translations: results.flat(), modelUsed: lastUsedModel });
    } catch (err) {
      console.error("Translate-lines error:", err);
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  // Analyze drama plot, character relationships, rewrite cues to fit storyline, and generate Khmer story recap narration
  app.post("/api/drama/analyze-story", async (req, res) => {
    try {
      const {
        cues = [],
        dramaGenre = "palace",
        extraNotes = "",
        videoFrames = [],
        durationSec = 30,
        mediaTitle = "",
        allowTranslation = true,
      } = req.body ?? {};

      if (allowTranslation === false) {
        return res.status(403).json({
          error: "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមបកប្រែ) — សូមបើកឡើងវិញជាមុនសិន។",
        });
      }

      const validCues = Array.isArray(cues) ? cues : [];
      const cleanNotes = typeof extraNotes === "string" ? extraNotes.trim() : "";

      if (validCues.length === 0 && !cleanNotes) {
        return res.status(400).json({
          error: "សូមមានឃ្លាបកប្រែលើ Timeline ឬបញ្ចូលអត្ថបទសាច់រឿងជាមុនសិន។",
        });
      }
      if (!getGeminiApiKey()) {
        return res.status(500).json({
          error: MISSING_GEMINI_KEY_ERROR,
        });
      }

      const genreGuide = getDramaGenrePrompt(String(dramaGenre || "palace"));
      const totalDur = Math.max(5, Number(durationSec) || 30);

      const storyAnalysisSchema = {
        type: Type.OBJECT,
        properties: {
          plotSummary: {
            type: Type.STRING,
            description: "Concise Khmer summary of the plot, setting, and conflict.",
          },
          toneAnalysis: {
            type: Type.STRING,
            description: "Khmer description of emotional arc, tension, and speaking register.",
          },
          characters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                role: { type: Type.STRING },
                relationship: { type: Type.STRING },
                honorifics: { type: Type.STRING },
              },
              required: ["name", "role", "relationship", "honorifics"],
            },
          },
          refinedCues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                refinedKhmerText: { type: Type.STRING },
                reason: { type: Type.STRING },
                suggestedEmotion: { type: Type.STRING },
              },
              required: ["id", "refinedKhmerText", "reason", "suggestedEmotion"],
            },
          },
          narrationSegments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                startSec: { type: Type.NUMBER },
                endSec: { type: Type.NUMBER },
                title: { type: Type.STRING },
                narrationKhmer: { type: Type.STRING },
                emotion: { type: Type.STRING },
              },
              required: ["startSec", "endSec", "title", "narrationKhmer", "emotion"],
            },
          },
          fullRecapScript: {
            type: Type.STRING,
            description: "Complete cohesive Khmer story recap narration ready to read aloud.",
          },
        },
        required: [
          "plotSummary",
          "toneAnalysis",
          "characters",
          "refinedCues",
          "narrationSegments",
          "fullRecapScript",
        ],
      };

      const systemInstruction = `You are an elite Cambodian Khmer drama script doctor, literary translator, and story-recap narrator (អ្នកវិភាគសាច់រឿង និងសម្រាយន័យរឿងភាគ).
Active Drama Genre Register:
${genreGuide}

Your mission has 4 synchronized parts (ALL text outputs MUST be in natural, idiomatic Cambodian Khmer):
1. Story & Tone Analysis:
   - Read all timeline cues (Chinese source + current Khmer), optional extra plot notes, and any attached video frames holistically to understand who is speaking to whom, social hierarchy, hidden tension, and plot progression.
   - Write "plotSummary" (3–5 rich sentences in Khmer) and "toneAnalysis" (2–3 sentences describing mood and register).
2. Character Relationship & Honorific Map ("characters"):
   - List key speakers/characters with their Khmer "role", "relationship" to others, and exact Khmer "honorifics" (ពាក្យគោរព/សព្វនាម ដូចជា ព្រះអង្គ/ទូលបង្គំ, លោកគ្រូ/សិស្សប្អូន, ឬ បង/អូន/លោកប្រធាន) matching the active genre.
3. Context-Aware Dialogue Adaptation ("refinedCues"):
   - For EVERY input cue id provided, rewrite/polish the Khmer dialogue ("refinedKhmerText") so it flows naturally with the storyline, fixes literal/robotic phrasing, uses consistent character honorifics, and matches spoken dubbing timing length.
   - Include a concise 1-sentence Khmer "reason" explaining how the meaning was adapted to fit the plot, plus "suggestedEmotion" (one of: natural, happy_laugh, sad_tearful, crying_sobbing, angry_intense, surprised_gasp, whisper_secret, empathetic_comfort).
4. Story Recap Narration ("narrationSegments" & "fullRecapScript"):
   - Create 3 to 8 chronological "narrationSegments" spanning 0 to ${totalDur.toFixed(1)}s that explain and narrate the story smoothly in Khmer ("សម្រាយសាច់រឿង") so a viewer understands every twist and emotion, matching the active genre register.
   - Combine them into a cohesive, engaging "fullRecapScript" ready for voiceover reading.`;

      const compactCues = validCues.slice(0, 140).map((c: Record<string, unknown>) => ({
        id: String(c.id || ""),
        startSec: Number(c.startSec) || 0,
        endSec: Number(c.endSec) || 0,
        speakerName: String(c.speakerName || ""),
        speakerGender: String(c.speakerGender || "female"),
        speakerAgeGroup: String(c.speakerAgeGroup || "adult"),
        emotion: String(c.emotion || "natural"),
        chineseText: String(c.chineseText || ""),
        khmerText: String(c.khmerText || ""),
      }));

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      const safeFrames = Array.isArray(videoFrames) ? videoFrames.slice(0, 4) : [];
      for (const frame of safeFrames) {
        const base64 =
          typeof frame?.imageBase64 === "string"
            ? frame.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, "").trim()
            : "";
        if (base64.length > 32) {
          parts.push({
            text: `Video scene frame at ${Number(frame?.timeSec || 0).toFixed(1)}s:`,
          });
          parts.push({
            inlineData: {
              mimeType:
                typeof frame?.mimeType === "string" && frame.mimeType.startsWith("image/")
                  ? frame.mimeType
                  : "image/jpeg",
              data: base64,
            },
          });
        }
      }

      parts.push({
        text: JSON.stringify({
          mediaTitle: typeof mediaTitle === "string" ? mediaTitle : "",
          dramaGenre: String(dramaGenre || "palace"),
          durationSec: totalDur,
          extraPlotNotesOrScript: cleanNotes,
          timelineCues: compactCues,
        }),
      });

      const runAnalysis = async (modelName: GeminiStudioModel) =>
        callWithRetry(
          async () => {
            const response = await getAi().models.generateContent({
              model: modelName,
              contents: { parts },
              config: {
                httpOptions: { timeout: 75000 },
                systemInstruction,
                thinkingConfig: {
                  thinkingLevel: resolveSafeThinkingLevel(
                    modelName,
                    modelName === GEMINI_FLASH_LITE_MODEL
                      ? ThinkingLevel.MINIMAL
                      : ThinkingLevel.MEDIUM
                  ),
                },
                responseMimeType: "application/json",
                responseSchema: storyAnalysisSchema,
              },
            });
            return parseJsonObjectResilient<Record<string, unknown>>(response.text ?? "{}");
          },
          2,
          500,
          true
        );

      const analysisOutcome = await executeWithModelAndKeylessFallback({
        primaryModel: GEMINI_HYDROGEN_MODEL,
        backupModel: GEMINI_FLASH_LITE_MODEL,
        tracker: geminiQuotaTracker,
        invokeModel: (model) => runAnalysis(model),
        onSwitchModel: (fromModel, toModel) => {
          console.warn(`Switching analyze-story from ${fromModel} to ${toModel}`);
        },
      });
      const rawResult = analysisOutcome.result;
      const modelUsed = analysisOutcome.modelUsed;

      const rawChars = Array.isArray(rawResult.characters) ? rawResult.characters : [];
      const characters = rawChars
        .map((ch) => {
          const obj = (ch && typeof ch === "object" ? ch : {}) as Record<string, unknown>;
          return {
            name: String(obj.name || "").trim(),
            role: String(obj.role || "").trim(),
            relationship: String(obj.relationship || "").trim(),
            honorifics: String(obj.honorifics || "").trim(),
          };
        })
        .filter((ch) => ch.name);

      const rawRefined = Array.isArray(rawResult.refinedCues) ? rawResult.refinedCues : [];
      const refinedCues = rawRefined
        .map((rc) => {
          const obj = (rc && typeof rc === "object" ? rc : {}) as Record<string, unknown>;
          const emo = String(obj.suggestedEmotion || "natural").trim();
          return {
            id: String(obj.id || "").trim(),
            refinedKhmerText: String(obj.refinedKhmerText || "").trim(),
            reason: String(obj.reason || "").trim(),
            suggestedEmotion: EMOTION_DIRECTIONS[emo] ? emo : "natural",
          };
        })
        .filter((rc) => rc.id && rc.refinedKhmerText);

      const rawSegments = Array.isArray(rawResult.narrationSegments)
        ? rawResult.narrationSegments
        : [];
      const narrationSegments = rawSegments
        .map((seg, idx) => {
          const obj = (seg && typeof seg === "object" ? seg : {}) as Record<string, unknown>;
          const emo = String(obj.emotion || "natural").trim();
          const s = Math.max(0, Math.min(totalDur - 0.5, Number(obj.startSec) || idx * 4));
          const e = Math.max(
            s + 0.8,
            Math.min(totalDur, Number(obj.endSec) || s + 4)
          );
          return {
            startSec: Number(s.toFixed(2)),
            endSec: Number(e.toFixed(2)),
            title: String(obj.title || `ផ្នែកទី ${idx + 1}`).trim(),
            narrationKhmer: String(obj.narrationKhmer || "").trim(),
            emotion: EMOTION_DIRECTIONS[emo] ? emo : "natural",
          };
        })
        .filter((seg) => seg.narrationKhmer);

      const fullRecapScript =
        String(rawResult.fullRecapScript || "").trim() ||
        narrationSegments.map((s) => s.narrationKhmer).join("\n\n");

      res.json({
        plotSummary: String(rawResult.plotSummary || "").trim(),
        toneAnalysis: String(rawResult.toneAnalysis || "").trim(),
        characters,
        refinedCues,
        narrationSegments,
        fullRecapScript,
        modelUsed,
      });
    } catch (err) {
      console.error("Analyze-story error:", err);
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  // Pre-warm and upload character reference samples in parallel before batch synthesis
  app.post("/api/dub/warmup", async (req, res) => {
    try {
      const sampleUrls: string[] = Array.isArray(req.body?.sampleUrls)
        ? req.body.sampleUrls
        : [];
      const unique = Array.from(
        new Set(sampleUrls.filter((u): u is string => typeof u === "string" && u.length > 0))
      );

      await Promise.all(
        unique.map(async (sampleUrl) => {
          const cleanUrl = sampleUrl.split("?")[0];
          let localPath: string | undefined;
          if (cleanUrl.includes("/assets/custom-voices/")) {
            localPath = resolveCustomVoicePath(cleanUrl);
          } else if (cleanUrl.includes("/assets/samples/")) {
            localPath = await ensureApsaraAssetCached(cacheDir, "samples", path.basename(cleanUrl));
          } else if (cleanUrl.includes("/assets/aistudio/")) {
            localPath = await ensureApsaraAssetCached(cacheDir, "aistudio", path.basename(cleanUrl));
          }
          if (localPath) {
            await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, localPath);
          }
        })
      );
      res.json({ warmed: unique.length });
    } catch {
      res.json({ warmed: 0 });
    }
  });

  const resolveApsaraRefAudio = async (sampleUrl?: string): Promise<string | undefined> => {
    if (!sampleUrl || typeof sampleUrl !== "string") return undefined;
    const cleanUrl = sampleUrl.split("?")[0];
    if (cleanUrl.includes("/assets/custom-voices/")) {
      return resolveCustomVoicePath(cleanUrl);
    }
    if (cleanUrl.includes("/assets/samples/")) {
      return ensureApsaraAssetCached(cacheDir, "samples", path.basename(cleanUrl));
    }
    if (cleanUrl.includes("/assets/aistudio/")) {
      return ensureApsaraAssetCached(cacheDir, "aistudio", path.basename(cleanUrl));
    }
    return undefined;
  };

  interface SynthesizeCueInput {
    text?: string;
    voiceName?: string;
    sampleUrl?: string;
    refText?: string;
    gender?: string;
    ageGroup?: string;
    ageYears?: number;
    emotion?: string;
    breathLevel?: string;
    preset?: string;
    style?: string;
    persona?: string;
    engine?: string;
    localServerUrl?: string;
    voxCpm2Model?: string;
  }

  const synthesizeSingleCueOnServer = async (params: SynthesizeCueInput) => {
    const {
      text,
      voiceName = "Sota",
      sampleUrl = "",
      refText = "",
      gender = "female",
      ageGroup,
      ageYears,
      emotion = "natural",
      breathLevel = "natural",
      preset = "storyteller",
      style = "",
      persona = "",
      engine = "auto",
      localServerUrl,
      voxCpm2Model,
      targetPitchHz,
    } = params as SynthesizeCueInput & { targetPitchHz?: number };

    const rawInputText = String(text || "").trim();
    const cleanText = sanitizeTextForSpeech(rawInputText);
    if (!cleanText || !/[\p{L}\p{N}]/u.test(cleanText)) {
      const silentBuf = createSilent48kWav(0.45);
      return {
        audioBase64: silentBuf.toString("base64"),
        mimeType: "audio/wav",
        durationSec: 0.45,
        engineUsed: "apsaravox-23-pause",
        voiceName,
      };
    }

    const validLocalUrl = validateLocalVoxBridgeUrl(localServerUrl) || APSARAVOX_LOCAL_URL;
    const selectedModel: VoxCpm2ModelId = isSupportedVoxCpm2Model(voxCpm2Model)
      ? voxCpm2Model
      : VOXCPM2_KHMER_DEFAULT_MODEL;

    const cacheKey = JSON.stringify([
      cleanText,
      voiceName,
      sampleUrl,
      gender,
      ageGroup || "",
      ageYears || "",
      emotion,
      breathLevel,
      preset,
      engine,
      validLocalUrl || "",
      engine === "voxcpm2" ? selectedModel : "",
      targetPitchHz || "",
    ]);
    const cached = dubSynthCache.get(cacheKey);
    if (
      cached &&
      cached.engineUsed !== "apsaravox-23-pause" &&
      cached.durationSec >= 0.08 &&
      cached.audioBase64.length >= 240
    ) {
      return {
        audioBase64: cached.audioBase64,
        mimeType: "audio/wav",
        durationSec: cached.durationSec,
        engineUsed: `${cached.engineUsed}-cached`,
        voiceName,
      };
    }

    const controlInstruction = buildControlInstruction({
      style,
      persona,
      emotion,
      breathLevel,
      ageGroup,
      ageYears,
      gender,
    });

    let wavBuffer: Buffer | null = null;
    let engineUsed = engine === "auto" ? "apsaravox-23-fast" : "apsaravox-neural-km";
    let fallbackReason: string | undefined;

    if (engine === "voxcpm2") {
      // Standalone voxcpm2-khmer-tts pipeline (auto-synced from https://github.com/chomroeun123/voxcpm2-khmer-tts-.git)
      const syncStatus = await syncVoxCpm2KhmerRepo(false, validLocalUrl);
      const resolvedStyle = resolveVoxCpm2StyleParams(
        syncStatus.presets,
        preset,
        style,
        undefined,
        undefined
      );
      const effectiveControl = [resolvedStyle.style, controlInstruction]
        .filter(Boolean)
        .join(". ");
      const refAbsPath = await resolveApsaraRefAudio(sampleUrl).catch(() => undefined);
      const sentencePauseMs = syncStatus.scriptMeta.sentencePauseMs || 180;
      const chunks = splitKhmerSentences(
        cleanText,
        syncStatus.scriptMeta.maxChars || 180
      );

      // Tier 1: Local Python scripts/khmer_tts.py runtime (exact voxcpm2-khmer-tts execution)
      if (!wavBuffer && syncStatus.localPythonReady && syncStatus.localPythonPath) {
        try {
          wavBuffer = await callLocalKhmerTtsPython({
            pythonPath: syncStatus.localPythonPath,
            text: cleanText,
            modelId: selectedModel,
            preset,
            style: effectiveControl,
            refAbsPath,
            refText,
            cfgValue: resolvedStyle.cfgValue,
            inferenceTimesteps: resolvedStyle.inferenceTimesteps,
            sentencePauseMs,
          });
          engineUsed = "voxcpm2-khmer-tts-local-python";
        } catch (pyErr) {
          fallbackReason = pyErr instanceof Error ? pyErr.message : String(pyErr);
        }
      }

      // Tier 2: Local voxcpm2-khmer-tts HTTP bridge (if configured on localhost)
      if (!wavBuffer && validLocalUrl) {
        try {
          const chunkWavs: Buffer[] = [];
          for (const chunkText of chunks) {
            const w = await callLocalVoxCpmServer({
              localUrl: validLocalUrl,
              text: chunkText,
              voiceName,
              preset,
              style: effectiveControl,
              cfgValue: resolvedStyle.cfgValue,
              inferenceTimesteps: resolvedStyle.inferenceTimesteps,
              modelId: selectedModel,
              refAbsPath,
              refText,
            });
            chunkWavs.push(w);
          }
          wavBuffer = concatenateWavBuffersWithPause(chunkWavs, sentencePauseMs);
          engineUsed = "voxcpm2-khmer-tts-local-bridge";
        } catch (localErr) {
          fallbackReason = localErr instanceof Error ? localErr.message : String(localErr);
        }
      }

      // Tier 3: Remote VoxCPM2 Spaces using voxcpm2-khmer-tts sentence chunking + presets
      if (!wavBuffer) {
        const tryKhmerSpaceFirst = selectedModel === "ravuthz/VoxCPM2-khmer";
        if (tryKhmerSpaceFirst) {
          try {
            const chunkWavs: Buffer[] = [];
            for (const chunkText of chunks) {
              const w = await callVoxCpm2KhmerSpace({
                text: chunkText,
                refAbsPath,
                refText,
                cfgValue: resolvedStyle.cfgValue,
                inferenceTimesteps: resolvedStyle.inferenceTimesteps,
              });
              chunkWavs.push(w);
            }
            wavBuffer = concatenateWavBuffersWithPause(chunkWavs, sentencePauseMs);
            engineUsed = "voxcpm2-khmer-tts-ravuthz";
          } catch (kmErr) {
            fallbackReason = kmErr instanceof Error ? kmErr.message : String(kmErr);
          }
        }

        if (!wavBuffer) {
          if (Date.now() < voxCpmZeroGpuCooldownUntil) {
            fallbackReason =
              "កូតា ZeroGPU របស់ VoxCPM2 កំពុងសម្រាកបណ្តោះអាសន្ន — ប្តូរទៅ ApsaraVox 23 ដោយស្វ័យប្រវត្តិ។";
          } else {
            try {
              const chunkWavs: Buffer[] = [];
              for (const chunkText of chunks) {
                const w = await callVoxCpm2Primary({
                  text: chunkText,
                  controlInstruction: effectiveControl,
                  refAbsPath,
                  refText,
                  cfgValue: resolvedStyle.cfgValue,
                });
                chunkWavs.push(w);
              }
              wavBuffer = concatenateWavBuffersWithPause(chunkWavs, sentencePauseMs);
              engineUsed = "voxcpm2-khmer-tts";
            } catch (voxErr) {
              if (isZeroGpuQuotaError(voxErr)) {
                voxCpmZeroGpuCooldownUntil = Date.now() + 10 * 60 * 1000;
              } else if (isBackendBusyError(voxErr)) {
                voxCpmBusyCooldownUntil = Date.now() + 45 * 1000;
              }
              fallbackReason = voxErr instanceof Error ? voxErr.message : String(voxErr);
            }
          }
        }
      }
      if (wavBuffer && !hasAudibleWavSignal(wavBuffer)) {
        fallbackReason = "VoxCPM2 returned silent audio — switching to ApsaraVox 23.";
        wavBuffer = null;
      }
    } else if (engine === "auto" && validLocalUrl) {
      try {
        wavBuffer = await callLocalVoxCpmServer({
          localUrl: validLocalUrl,
          text: cleanText,
          voiceName,
          preset,
          style: controlInstruction,
        });
        if (hasAudibleWavSignal(wavBuffer)) {
          engineUsed = "apsaravox-voxcpm2-local";
        } else {
          wavBuffer = null;
        }
      } catch (localErr) {
        fallbackReason = localErr instanceof Error ? localErr.message : String(localErr);
      }
    }

    if (!wavBuffer) {
      const hasBuiltInProfile = Boolean(lookupBuiltinApsara23Profile(voiceName));
      const refAbsForProfile =
        !hasBuiltInProfile && sampleUrl
          ? await resolveApsaraRefAudio(sampleUrl).catch(() => undefined)
          : undefined;
      const targetProfile = await resolveTargetVoiceAcousticProfile({
        voiceName,
        gender,
        sampleAbsPath: refAbsForProfile,
      });
      wavBuffer = await synthesizeWithEdgeKhmerTts({
        text: cleanText,
        gender,
        ageGroup,
        ageYears: typeof ageYears === "number" ? ageYears : undefined,
        voiceName,
        emotion,
        preset,
        style,
        targetPitchHz: typeof targetPitchHz === "number" ? targetPitchHz : undefined,
        targetProfile,
      });
      engineUsed = engine === "auto" ? "apsaravox-23-fast" : "apsaravox-neural-km";
    }

    wavBuffer = trimWavLeadingTrailingSilence(wavBuffer);
    wavBuffer = normalizeWavVoiceClarity(wavBuffer);
    if (!hasAudibleWavSignal(wavBuffer)) {
      throw new Error("Synthesized audio had no audible speech energy.");
    }
    const durationSec = getWavDurationSec(wavBuffer);
    const audioBase64 = wavBuffer.toString("base64");
    setDubCache(cacheKey, { audioBase64, durationSec, engineUsed });

    return {
      audioBase64,
      mimeType: "audio/wav",
      durationSec,
      engineUsed,
      voiceName,
      fallbackReason,
    };
  };

  // Lightning SSE Batch Synthesis: single request, deduped jobs, 8x server workers for ApsaraVox 23, live streaming cues
  app.post("/api/dub/synthesize-batch-stream", async (req, res) => {
    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) clientClosed = true;
    });

    try {
      const {
        jobs,
        engine = "auto",
        localServerUrl = "",
        voxCpm2Model = "",
      } = req.body ?? {};
      if (!Array.isArray(jobs) || jobs.length === 0) {
        return res.status(400).json({ error: "At least one synthesis job is required." });
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const writeSse = (event: string, data: unknown) => {
        if (res.writableEnded || clientClosed) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      // Pre-warm HuggingFace Gradio samples only when pure VoxCPM2 ZeroGPU cloning is requested
      if (engine === "voxcpm2") {
        const uniqueSampleUrls = Array.from(
          new Set(
            jobs
              .map((j: { sampleUrl?: unknown }) =>
                typeof j?.sampleUrl === "string" ? j.sampleUrl : ""
              )
              .filter(Boolean)
          )
        );
        void Promise.allSettled(
          uniqueSampleUrls.map(async (u) => {
            const localPath = await resolveApsaraRefAudio(u);
            if (localPath) {
              await uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, localPath);
            }
          })
        );
      }

      const dedupInflight = new Map<
        string,
        Promise<Awaited<ReturnType<typeof synthesizeSingleCueOnServer>>>
      >();
      let succeeded = 0;
      let clonedCount = 0;
      let nextIdx = 0;
      const concurrency = engine === "voxcpm2" ? 1 : Math.min(12, jobs.length);

      const worker = async () => {
        while (!clientClosed) {
          const idx = nextIdx++;
          if (idx >= jobs.length) break;
          const job = jobs[idx] as (SynthesizeCueInput & { id?: string; targetPitchHz?: number }) | undefined;
          const cueId = String(job?.id || `job_${idx}`);
          const jobEngine = String(job?.engine || engine || "auto");
          const effectiveLocalServerUrl = String(job?.localServerUrl || localServerUrl || "");
          const effectiveVoxCpm2Model = String(job?.voxCpm2Model || voxCpm2Model || "");
          const sig = JSON.stringify([
            sanitizeTextForSpeech(String(job?.text || "")),
            job?.voiceName || "",
            job?.sampleUrl || "",
            job?.gender || "",
            job?.ageGroup || "",
            job?.ageYears || "",
            job?.emotion || "natural",
            job?.breathLevel || "natural",
            job?.preset || "storyteller",
            jobEngine,
            job?.targetPitchHz || "",
            job?.style || "",
            effectiveLocalServerUrl,
            effectiveVoxCpm2Model,
          ]);

          try {
            let taskPromise = dedupInflight.get(sig);
            if (!taskPromise) {
              taskPromise = synthesizeSingleCueOnServer({
                ...job,
                text: String(job?.text || ""),
                engine: jobEngine,
                localServerUrl: effectiveLocalServerUrl || undefined,
                voxCpm2Model: effectiveVoxCpm2Model || undefined,
              }).catch((err) => {
                dedupInflight.delete(sig);
                throw err;
              });
              dedupInflight.set(sig, taskPromise);
            }
            const result = await taskPromise;
            if (clientClosed) break;
            succeeded++;
            if (String(result.engineUsed || "").includes("voxcpm2")) {
              clonedCount++;
            }
            writeSse("cue", {
              id: cueId,
              ...result,
            });
          } catch (jobErr) {
            if (clientClosed) break;
            const formatted = parseFriendlyApiError(jobErr);
            writeSse("cue_error", {
              id: cueId,
              error: formatted.message,
            });
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      writeSse("done", { succeeded, total: jobs.length, clonedCount });
      if (!res.writableEnded) res.end();
    } catch (err) {
      if (clientClosed) {
        if (!res.writableEnded) res.end();
        return;
      }
      console.error("Dub synthesize batch stream error:", err);
      const formatted = parseFriendlyApiError(err);
      if (!res.headersSent) {
        res.status(formatted.statusCode).json({ error: formatted.message });
      } else if (!res.writableEnded) {
        res.write(
          `event: error\ndata: ${JSON.stringify({ error: formatted.message })}\n\n`
        );
        res.end();
      }
    }
  });

  // Synthesize Khmer dubbing audio via ApsaraVox engines (ApsaraVox 23 fast parallel + VoxCPM2 + Neural Khmer)
  app.post("/api/dub/synthesize", async (req, res) => {
    try {
      const rawText = String(req.body?.text || "").trim();
      if (!rawText) {
        return res.status(400).json({ error: "Khmer text cannot be empty." });
      }
      const result = await synthesizeSingleCueOnServer(req.body ?? {});
      res.json(result);
    } catch (err) {
      const explicitCode = (err as { statusCode?: number })?.statusCode;
      const formatted = parseFriendlyApiError(err);
      const status = explicitCode || formatted.statusCode;
      if (status === 429 || status === 503) {
        console.warn("Dub synthesize upstream busy/quota:", formatted.message);
      } else {
        console.error("Dub synthesize error:", err);
      }
      res.status(status).json({ error: formatted.message });
    }
  });

  // Export timeline-aligned master 48kHz WAV dubbing track via ffmpeg
  app.post("/api/dub/export-wav", async (req, res) => {
    const tmpDir = createManagedTempDir("apsaradub-export-");
    try {
      const { segments, totalDurationSec = 30 } = req.body ?? {};
      if (!Array.isArray(segments) || segments.length === 0) {
        return res.status(400).json({ error: "No dubbed audio segments to export." });
      }

      const inputs: string[] = [
        "-f",
        "lavfi",
        "-t",
        String(Math.max(1, Number(totalDurationSec) || 30)),
        "-i",
        "anullsrc=r=48000:cl=mono",
      ];

      const filterParts: string[] = [];
      const mixLabels: string[] = ["[0:a]"];

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (!seg?.audioBase64) continue;
        const segPath = path.join(tmpDir, `seg_${i}.wav`);
        fs.writeFileSync(segPath, Buffer.from(seg.audioBase64, "base64"));
        inputs.push("-i", segPath);

        const inputIdx = mixLabels.length;
        const delayMs = Math.max(0, Math.round((Number(seg.startSec) || 0) * 1000));
        const rate = Math.min(2.0, Math.max(0.5, Number(seg.playbackRate) || 1.0));
        const atempoFilter =
          Math.abs(rate - 1.0) > 0.02 ? `atempo=${rate.toFixed(3)},` : "";
        const label = `[a${inputIdx}]`;
        filterParts.push(
          `[${inputIdx}:a]aresample=48000,${atempoFilter}adelay=${delayMs}|${delayMs}${label}`
        );
        mixLabels.push(label);
      }

      req.body = undefined;

      if (mixLabels.length === 1) {
        return res.status(400).json({ error: "No valid audio segments provided." });
      }

      const outPath = path.join(tmpDir, "master_khmer_dub.wav");
      const filterComplex = `${filterParts.join(";")};${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:normalize=0,alimiter=limit=0.94[out]`;

      await execFileAsync(
        "ffmpeg",
        ["-y", ...inputs, "-filter_complex", filterComplex, "-map", "[out]", "-c:a", "pcm_s16le", outPath],
        { timeout: 45000 }
      );

      await sendValidatedFileStream(
        res,
        outPath,
        "audio/wav",
        44,
        'attachment; filename="apsaradub-khmer-master-48khz.wav"'
      );
    } catch (err) {
      console.error("WAV export error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Failed exporting master WAV track.",
        });
      }
    } finally {
      cleanupManagedTempDir(tmpDir);
    }
  });

  // Clean Vocal Removal: Strip spoken dialogue and keep background music (BGM) via FFmpeg Multi-Band DSP
  app.post(
    "/api/audio/remove-vocals",
    express.raw({ type: "application/octet-stream", limit: "200mb" }),
    async (req, res) => {
      const tmpDir = createManagedTempDir("apsaradub-bgm-");
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 128) {
          return res.status(400).json({ error: "សូមផ្ទុកឯកសារវីដេអូ ឬសំឡេងជាមុនសិន។" });
        }

        const modeParam = String(req.query.mode || "clean");
        const extParam = String(req.query.ext || ".mp4").replace(/[^a-zA-Z0-9.]/g, "");
        const safeExt = extParam.startsWith(".") ? extParam : `.${extParam}`;
        const inPath = path.join(tmpDir, `source${safeExt || ".mp4"}`);
        const outPath = path.join(tmpDir, "clean_bgm.wav");
        fs.writeFileSync(inPath, rawBuf);
        req.body = undefined;

        // Probe audio stream channels
        let channels = 2;
        try {
          const { stdout } = await execFileAsync(
            "ffprobe",
            [
              "-v",
              "error",
              "-select_streams",
              "a:0",
              "-show_entries",
              "stream=channels",
              "-of",
              "default=noprint_wrappers=1:nokey=1",
              inPath,
            ],
            { timeout: 15000 }
          );
          const parsedCh = parseInt(stdout.trim(), 10);
          if (Number.isFinite(parsedCh) && parsedCh > 0) channels = parsedCh;
        } catch {
          // fallback to assuming 2 channels
        }

        // Measure stereo side-channel energy (L-R) to avoid silence on pseudo-stereo mono sources
        let hasStereoSideEnergy = channels >= 2;
        if (channels >= 2) {
          try {
            const { stderr } = await execFileAsync(
              "ffmpeg",
              [
                "-v",
                "info",
                "-i",
                inPath,
                "-t",
                "12",
                "-af",
                "pan=mono|c0=0.5*c0-0.5*c1,astats=metadata=0:reset=0",
                "-f",
                "null",
                "-",
              ],
              { timeout: 20000 }
            );
            const rmsMatch = stderr.match(/RMS level dB:\s*([-\d.inf]+)/i);
            if (rmsMatch) {
              const val = rmsMatch[1].toLowerCase();
              if (val.includes("inf") || parseFloat(val) < -58) {
                hasStereoSideEnergy = false;
              }
            }
          } catch {
            // keep default
          }
        }

        let filterGraph = "";
        let strategy = "multiband-midside";

        if (!hasStereoSideEnergy) {
          strategy = "spectral-mono";
          // Mono / pseudo-stereo fallback: suppress spoken vocal formant bands (280Hz-3600Hz) while preserving warm bass & high strings
          filterGraph =
            modeParam === "deep"
              ? "asplit=2[low][high];[low]lowpass=f=200,volume=1.05[l];[high]highpass=f=200,bandreject=f=650:t=q:w=0.9,bandreject=f=1500:t=q:w=0.8,bandreject=f=2800:t=q:w=0.9,equalizer=f=4800:t=q:w=1.4:g=3.5[h];[l][h]amix=inputs=2:normalize=0,afftdn=nf=-25,dynaudnorm=f=150:g=9"
              : "asplit=2[low][high];[low]lowpass=f=210,volume=1.02[l];[high]highpass=f=210,bandreject=f=1100:t=q:w=0.75,bandreject=f=2400:t=q:w=0.85,equalizer=f=420:t=q:w=1.2:g=-7,equalizer=f=4500:t=q:w=1.4:g=2.5[h];[l][h]amix=inputs=2:normalize=0,afftdn=nf=-26,dynaudnorm=f=150:g=9";
        } else if (modeParam === "deep") {
          // Aggressive Dialogue Strip: tighter center suppression + vocal presence notch + bass preserved
          filterGraph =
            "asplit=2[low][high];[low]lowpass=f=145,volume=0.78[l];[high]highpass=f=145,stereotools=mode=lr>lr:mlev=0.015625:slev=1.35,bandreject=f=950:t=q:w=1.5,equalizer=f=2100:t=q:w=1.2:g=-6,equalizer=f=3400:t=q:w=1.4:g=-4[h];[l][h]amix=inputs=2:normalize=0,afftdn=nf=-25,dynaudnorm=f=140:g=10";
        } else if (modeParam === "karaoke") {
          // Warm BGM + Drums & Strings preserved
          filterGraph =
            "asplit=2[low][high];[low]lowpass=f=210,volume=0.95[l];[high]highpass=f=210,stereotools=mode=lr>lr:mlev=0.045:slev=1.20[h];[l][h]amix=inputs=2:normalize=0,afftdn=nf=-30,dynaudnorm=f=160:g=8";
        } else {
          // Clean Balanced Studio Vocal Removal
          filterGraph =
            "asplit=2[low][high];[low]lowpass=f=175,volume=0.88[l];[high]highpass=f=175,stereotools=mode=lr>lr:mlev=0.025:slev=1.25,equalizer=f=1150:t=q:w=1.1:g=-4,equalizer=f=2500:t=q:w=1.3:g=-3.5[h];[l][h]amix=inputs=2:normalize=0,afftdn=nf=-28,dynaudnorm=f=150:g=9";
        }

        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-i",
            inPath,
            "-vn",
            "-af",
            filterGraph,
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            outPath,
          ],
          { timeout: 90000 }
        );

        try {
          fs.rmSync(inPath, { force: true });
        } catch {
          // ignore
        }

        res.setHeader("X-Vocal-Removal-Strategy", strategy);
        await sendValidatedFileStream(
          res,
          outPath,
          "audio/wav",
          44,
          'attachment; filename="apsaradub-clean-bgm-48khz.wav"'
        );
      } catch (err) {
        console.error("Vocal removal error:", err);
        if (!res.headersSent) {
          res.status(500).json({
            error:
              err instanceof Error
                ? `មិនអាចដកសំឡេងនិយាយចេញបាន៖ ${err.message}`
                : "Vocal removal failed.",
          });
        }
      } finally {
        cleanupManagedTempDir(tmpDir);
      }
    }
  );

  // Fallback WAV audio extraction when browser decodeAudioData fails on exotic containers (e.g. MKV/HEVC)
  app.post(
    "/api/audio/extract-wav",
    express.raw({ type: "application/octet-stream", limit: "400mb" }),
    async (req, res) => {
      const tmpDir = createManagedTempDir("apsaradub-wav-");
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 128) {
          return res.status(400).json({ error: "Empty media payload." });
        }
        const inPath = path.join(tmpDir, "source.media");
        const outPath = path.join(tmpDir, "audio.wav");
        fs.writeFileSync(inPath, rawBuf);
        req.body = undefined;

        try {
          await execFileAsync(
            "ffmpeg",
            [
              "-y",
              "-i",
              inPath,
              "-vn",
              "-ar",
              "48000",
              "-ac",
              "2",
              "-c:a",
              "pcm_s16le",
              outPath,
            ],
            { timeout: 120000 }
          );
        } catch {
          return res.status(204).end();
        }

        try {
          fs.rmSync(inPath, { force: true });
        } catch {
          // ignore
        }

        if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 64) {
          return res.status(204).end();
        }

        await sendValidatedFileStream(res, outPath, "audio/wav", 64);
      } catch (err) {
        console.error("Extract WAV error:", err);
        if (!res.headersSent) {
          res.status(500).json({ error: "Audio extraction failed." });
        }
      } finally {
        cleanupManagedTempDir(tmpDir);
      }
    }
  );

  // Ultra-fast MP4 muxer for WebCodecs H.264 stream + 48kHz mixed WAV (zero re-encode at HD/FHD)
  // Body format: [4-byte uint32LE videoByteLength][video.mp4 bytes][audio.wav bytes]
  app.post(
    "/api/video/mux-fast",
    express.raw({ type: "application/octet-stream", limit: "400mb" }),
    async (req, res) => {
      const tmpDir = createManagedTempDir("apsaradub-mux-");
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 16) {
          return res.status(400).json({ error: "Mux payload is invalid." });
        }

        const videoLen = rawBuf.readUInt32LE(0);
        if (videoLen < 64 || 4 + videoLen > rawBuf.length) {
          return res.status(400).json({ error: "Invalid video segment length." });
        }

        const videoSlice = rawBuf.subarray(4, 4 + videoLen);
        const audioSlice = rawBuf.subarray(4 + videoLen);

        const clampEven = (val: number) => {
          const clamped = Math.max(360, Math.min(7680, Math.round(val)));
          return clamped % 2 === 0 ? clamped : clamped + 1;
        };
        const targetW = clampEven(Number(req.query.w) || 1920);
        const targetH = clampEven(Number(req.query.h) || 1080);
        const canvasW = clampEven(Number(req.query.cw) || targetW);
        const canvasH = clampEven(Number(req.query.ch) || targetH);
        const tier = String(req.query.tier || "fhd").toLowerCase();
        const speed = String(req.query.speed || "turbo").toLowerCase() === "standard" ? "standard" : "turbo";
        const fps = Math.max(24, Math.min(60, Math.round(Number(req.query.fps) || 30)));

        const videoPath = path.join(tmpDir, "video.mp4");
        const audioPath = path.join(tmpDir, "audio.wav");
        const outPath = path.join(tmpDir, "export.mp4");
        fs.writeFileSync(videoPath, videoSlice);
        const hasAudio = audioSlice.length > 44;
        if (hasAudio) {
          fs.writeFileSync(audioPath, audioSlice);
        }
        req.body = undefined;

        const exactDimensions = canvasW === targetW && canvasH === targetH;
        const args: string[] = ["-y", "-i", videoPath];
        if (hasAudio) {
          args.push("-i", audioPath, "-map", "0:v:0", "-map", "1:a:0");
        } else {
          args.push("-map", "0:v:0");
        }

        if (exactDimensions) {
          // Stream copy video directly — takes ~0.2s without touching pixels
          args.push("-c:v", "copy");
        } else {
          const is8k = tier === "8k" || targetW >= 4320 || targetH >= 4320;
          const scaleFlag = speed === "turbo" ? "bilinear" : is8k ? "bicubic" : "lanczos";
          const vf =
            speed === "standard" && !is8k
              ? `scale=${targetW}:${targetH}:flags=${scaleFlag},unsharp=3:3:0.3:3:3:0.0`
              : `scale=${targetW}:${targetH}:flags=${scaleFlag}`;
          args.push(
            "-vf",
            vf,
            "-vsync",
            "cfr",
            "-r",
            String(fps),
            "-g",
            String(fps * 2),
            "-c:v",
            "libx264",
            "-preset",
            speed === "turbo" ? "ultrafast" : "veryfast",
            ...(speed === "turbo" ? ["-tune", "zerolatency"] : []),
            "-crf",
            speed === "turbo" ? "20" : "18",
            "-threads",
            "0",
            "-pix_fmt",
            "yuv420p"
          );
        }

        if (hasAudio) {
          args.push("-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest");
        }
        args.push("-movflags", "+faststart", outPath);

        await execFileAsync("ffmpeg", args, { timeout: 180000 });

        try {
          fs.rmSync(videoPath, { force: true });
          if (hasAudio) fs.rmSync(audioPath, { force: true });
        } catch {
          // ignore
        }

        await sendValidatedFileStream(
          res,
          outPath,
          "video/mp4",
          256,
          `attachment; filename="apsaradub-${tier}-${targetW}x${targetH}.mp4"`
        );
      } catch (err) {
        console.error("Fast MP4 mux error:", err);
        if (!res.headersSent) {
          res.status(500).json({
            error: err instanceof Error ? err.message : "Fast MP4 mux failed.",
          });
        }
      } finally {
        cleanupManagedTempDir(tmpDir);
      }
    }
  );

  // Transcode & upscale browser-rendered MediaRecorder fallback video to crisp MP4 (H.264 + AAC 48kHz)
  app.post(
    "/api/video/transcode",
    express.raw({ type: "application/octet-stream", limit: "400mb" }),
    async (req, res) => {
      const tmpDir = createManagedTempDir("apsaradub-mp4-");
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 256) {
          return res.status(400).json({ error: "Video payload is empty." });
        }

        const rawW = Number(req.query.w) || 1920;
        const rawH = Number(req.query.h) || 1080;
        const clampEven = (val: number) => {
          const clamped = Math.max(360, Math.min(7680, Math.round(val)));
          return clamped % 2 === 0 ? clamped : clamped + 1;
        };
        const targetW = clampEven(rawW);
        const targetH = clampEven(rawH);
        const tier = String(req.query.tier || "fhd").toLowerCase();
        const speed = String(req.query.speed || "turbo").toLowerCase() === "standard" ? "standard" : "turbo";
        const fps = Math.max(24, Math.min(60, Math.round(Number(req.query.fps) || 30)));
        const is8k = tier === "8k" || targetW >= 4320 || targetH >= 4320;
        const is4k = !is8k && (tier === "4k" || targetW >= 2160 || targetH >= 2160);
        const is2k = !is8k && !is4k && (tier === "2k" || targetW >= 1440 || targetH >= 1440);

        const inPath = path.join(tmpDir, "render.media");
        const outPath = path.join(tmpDir, "export.mp4");
        fs.writeFileSync(inPath, rawBuf);
        req.body = undefined;

        let srcW = 0;
        let srcH = 0;
        try {
          const { stdout } = await execFileAsync(
            "ffprobe",
            [
              "-v",
              "error",
              "-select_streams",
              "v:0",
              "-show_entries",
              "stream=width,height",
              "-of",
              "csv=p=0",
              inPath,
            ],
            { timeout: 10000 }
          );
          const parts = stdout.trim().split(",");
          srcW = Number(parts[0]) || 0;
          srcH = Number(parts[1]) || 0;
        } catch {
          // Proceed with transcode if ffprobe fails
        }

        const exactSize = srcW === targetW && srcH === targetH;
        const args: string[] = ["-y", "-i", inPath];

        if (!exactSize) {
          const scaleFlag =
            speed === "turbo" ? "bilinear" : is8k ? "bicubic" : "lanczos";
          const vf =
            speed === "standard" && (is2k || is4k)
              ? `scale=${targetW}:${targetH}:flags=${scaleFlag},unsharp=3:3:0.3:3:3:0.0`
              : `scale=${targetW}:${targetH}:flags=${scaleFlag}`;
          args.push("-vf", vf);
        }
        const preset =
          speed === "turbo"
            ? "ultrafast"
            : is8k || is4k
            ? "ultrafast"
            : "veryfast";
        const crf = speed === "turbo" || is8k ? "20" : "18";
        args.push(
          "-vsync",
          "cfr",
          "-r",
          String(fps),
          "-g",
          String(fps * 2),
          "-c:v",
          "libx264",
          "-preset",
          preset,
          ...(speed === "turbo" ? ["-tune", "zerolatency"] : []),
          "-crf",
          crf,
          "-threads",
          "0",
          "-pix_fmt",
          "yuv420p"
        );

        args.push(
          "-movflags",
          "+faststart",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-ar",
          "48000",
          outPath
        );

        await execFileAsync("ffmpeg", args, { timeout: 180000 });

        try {
          fs.rmSync(inPath, { force: true });
        } catch {
          // ignore
        }

        await sendValidatedFileStream(
          res,
          outPath,
          "video/mp4",
          256,
          `attachment; filename="apsaradub-${tier}-${targetW}x${targetH}.mp4"`
        );
      } catch (err) {
        console.error("Video MP4 transcode error:", err);
        if (!res.headersSent) {
          res.status(500).json({
            error: err instanceof Error ? err.message : "MP4 transcode failed.",
          });
        }
      } finally {
        cleanupManagedTempDir(tmpDir);
      }
    }
  );

  // Keyless Batch Translation for Voice Cloning reference text
  app.post("/api/stt/translate", async (req, res) => {
    try {
      const { lines, sourceLang = "auto", targetLang = "km" } = req.body ?? {};
      if (!Array.isArray(lines) || lines.length === 0) {
        return res.status(400).json({ error: "Transcript lines are required." });
      }
      const map = await translateLinesKeylessBatch(
        lines.map((l: { id?: string; text?: string }) => ({
          id: String(l.id || ""),
          text: String(l.text || ""),
        })),
        String(sourceLang || "auto"),
        String(targetLang || "km")
      );
      res.json({
        translations: Array.from(map.entries()).map(([id, translatedText]) => ({
          id,
          translatedText,
        })),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Translation failed.",
      });
    }
  });

  // Serve persisted Custom Cloned Voice WAV samples safely
  app.get("/assets/custom-voices/:filename", (req, res) => {
    const filename = String(req.params.filename || "");
    if (!isValidCustomVoiceFilename(filename)) {
      return res.status(400).json({ error: "Invalid voice filename." });
    }
    const absPath = path.join(getCustomVoicesDir(), filename);
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ error: "Custom voice audio not found." });
    }
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(absPath).pipe(res);
  });

  // Kiri-Style Keyless Voice Cloning: List saved custom cloned voices
  app.get("/api/voice-clone/list", (_req, res) => {
    try {
      res.json({ voices: listCustomVoices() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed listing custom cloned voices.",
      });
    }
  });

  // Kiri-Style Keyless Voice Cloning: Analyze uploaded/recorded sample (waveform, acoustic gender/pitch, preview WAV)
  app.post(
    "/api/voice-clone/analyze-sample",
    express.raw({ type: "application/octet-stream", limit: "150mb" }),
    async (req, res) => {
      try {
        const rawBuf = req.body;
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 64) {
          return res.status(400).json({ error: "Empty audio sample payload." });
        }
        const ext = String(req.query.ext || ".wav").replace(/[^a-zA-Z0-9.]/g, "") || ".wav";
        const prepared = await prepareCleanCloneSampleWav({
          inputBuffer: rawBuf,
          extHint: ext,
          maxDurationSec: 60,
        });
        req.body = undefined;
        res.json({
          durationSec: prepared.durationSec,
          waveformPeaks: prepared.waveformPeaks,
          pitchHz: prepared.pitchHz,
          detectedGender: prepared.detectedGender,
          detectedAgeGroup: prepared.detectedAgeGroup,
          wavBase64: prepared.wavBuffer.toString("base64"),
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Failed analyzing voice sample.",
        });
      }
    }
  );

  // Kiri-Style Keyless Voice Cloning: Create & persist custom voice clone (automatic Whisper refText + 48kHz clean WAV + background VoxCPM2 upload)
  app.post(
    "/api/voice-clone/create",
    express.raw({ type: "application/octet-stream", limit: "150mb" }),
    async (req, res) => {
      try {
        let rawBuf: Buffer;
        let ext = ".wav";
        let name = "";
        let gender: "auto" | "female" | "male" = "auto";
        let ageGroup: "auto" | "child" | "teen" | "adult" | "senior" = "auto";
        let languageHint: SttLanguage = "auto";
        let refText = "";
        let trimStartSec: number | undefined;
        let trimEndSec: number | undefined;
        let autoTranscribe = true;

        if (Buffer.isBuffer(req.body)) {
          rawBuf = req.body;
          ext = String(req.query.ext || ".wav").replace(/[^a-zA-Z0-9.]/g, "") || ".wav";
          name = String(req.query.name || "").trim();
          const g = String(req.query.gender || "auto");
          gender = g === "female" || g === "male" ? g : "auto";
          const a = String(req.query.ageGroup || "auto");
          ageGroup =
            a === "child" || a === "teen" || a === "adult" || a === "senior" ? a : "auto";
          languageHint = (String(req.query.language || "auto") as SttLanguage) || "auto";
          refText = String(req.query.refText || "").trim();
          const ts = Number(req.query.trimStartSec);
          const te = Number(req.query.trimEndSec);
          if (Number.isFinite(ts) && ts >= 0) trimStartSec = ts;
          if (Number.isFinite(te) && te > 0) trimEndSec = te;
          autoTranscribe = String(req.query.autoTranscribe ?? "true") !== "false";
          req.body = undefined;
        } else {
          const body = (req.body ?? {}) as Record<string, unknown>;
          const b64 = String(body.audioBase64 || "");
          if (!b64) {
            return res.status(400).json({ error: "Audio sample payload is required." });
          }
          rawBuf = Buffer.from(b64, "base64");
          ext = String(body.ext || ".wav");
          name = String(body.name || "").trim();
          const g = String(body.gender || "auto");
          gender = g === "female" || g === "male" ? g : "auto";
          const a = String(body.ageGroup || "auto");
          ageGroup =
            a === "child" || a === "teen" || a === "adult" || a === "senior" ? a : "auto";
          languageHint = (String(body.language || "auto") as SttLanguage) || "auto";
          refText = String(body.refText || "").trim();
          if (typeof body.trimStartSec === "number") trimStartSec = body.trimStartSec;
          if (typeof body.trimEndSec === "number") trimEndSec = body.trimEndSec;
          autoTranscribe = body.autoTranscribe !== false;
        }

        if (rawBuf.length < 128) {
          return res.status(400).json({ error: "Audio sample is empty." });
        }

        const record = await createCustomClonedVoice({
          inputBuffer: rawBuf,
          extHint: ext,
          name,
          gender,
          ageGroup,
          languageHint,
          refText,
          trimStartSec,
          trimEndSec,
          autoTranscribe,
        });

        // Pre-warm upload onto VoxCPM2 Zero-Shot server in background so first generation is instant
        const absWavPath = resolveCustomVoicePath(record.sampleUrl);
        if (absWavPath) {
          void uploadAudioToGradioSpace(VOXCPM_PRIMARY_URL, absWavPath).catch(() => {});
        }

        res.json({ voice: record });
      } catch (err) {
        console.error("Voice clone create error:", err);
        res.status(500).json({
          error: err instanceof Error ? err.message : "Failed creating cloned voice.",
        });
      }
    }
  );

  // Update saved custom cloned voice metadata
  app.patch("/api/voice-clone/:id", (req, res) => {
    const id = String(req.params.id || "");
    const updated = updateCustomVoiceMetadata(id, req.body ?? {});
    if (!updated) {
      return res.status(404).json({ error: "Cloned voice not found." });
    }
    res.json({ voice: updated });
  });

  // Delete saved custom cloned voice
  app.delete("/api/voice-clone/:id", (req, res) => {
    const id = String(req.params.id || "");
    const removed = deleteCustomVoice(id);
    if (!removed) {
      return res.status(404).json({ error: "Cloned voice not found." });
    }
    res.json({ deleted: true, id });
  });

  // Kiri-Style Keyless Voice Cloning: Synthesize speech from cloned voice (WAV or MP3 + speed/pitch control)
  app.post("/api/voice-clone/generate", async (req, res) => {
    try {
      const {
        voiceId = "",
        voiceName = "Cloned Voice",
        sampleUrl = "",
        refText = "",
        gender = "female",
        ageGroup = "adult",
        ageYears,
        text = "",
        emotion = "natural",
        breathLevel = "natural",
        preset = "storyteller",
        style = "",
        persona = "",
        engine = "auto",
        localServerUrl = "",
        voxCpm2Model = "",
        speedRate = 1.0,
        pitchSemitones = 0,
        outputFormat = "mp3",
      } = req.body ?? {};

      const cleanText = sanitizeTextForSpeech(String(text || ""));
      if (!cleanText) {
        return res.status(400).json({ error: "សូមបញ្ចូលអត្ថបទដើម្បីបង្កើតសំឡេង។" });
      }

      const customVoice = voiceId ? getCustomVoiceById(String(voiceId)) : undefined;
      const effectiveSampleUrl = customVoice?.sampleUrl || String(sampleUrl || "");
      const effectiveRefText = customVoice?.refText || String(refText || "");
      const effectiveVoiceName = customVoice?.name || String(voiceName || "Custom Clone");
      const effectiveGender = customVoice?.gender || String(gender || "female");
      const effectiveAgeGroup = customVoice?.ageGroup || String(ageGroup || "adult");

      const synthResult = await (async () => {
        const result = await synthesizeSingleCueOnServer({
          text: cleanText,
          voiceName: effectiveVoiceName,
          sampleUrl: effectiveSampleUrl,
          refText: effectiveRefText,
          gender: effectiveGender,
          ageGroup: effectiveAgeGroup,
          ageYears: customVoice?.ageYears ?? ageYears,
          emotion,
          breathLevel,
          preset,
          style,
          persona: customVoice?.conversationalPersona || persona,
          engine,
          localServerUrl: localServerUrl ? String(localServerUrl) : undefined,
          voxCpm2Model: voxCpm2Model ? String(voxCpm2Model) : undefined,
          targetPitchHz: customVoice?.pitchHz,
        } as SynthesizeCueInput & { targetPitchHz?: number });
        return result;
      })();

      let finalWavBuf: Buffer = Buffer.from(synthResult.audioBase64, "base64");
      const numSpeed = Number(speedRate) || 1.0;
      const numPitch = Number(pitchSemitones) || 0;
      if (Math.abs(numSpeed - 1.0) >= 0.015 || Math.abs(numPitch) >= 0.15) {
        finalWavBuf = await applySpeedAndPitchToWav(finalWavBuf, numSpeed, numPitch);
      }

      const finalDurationSec = getWavDurationSec(finalWavBuf);
      const wantMp3 = String(outputFormat).toLowerCase() === "mp3";
      if (wantMp3) {
        const mp3Buf = await transcodeWavToMp3(finalWavBuf);
        return res.json({
          audioBase64: mp3Buf.toString("base64"),
          mimeType: "audio/mpeg",
          format: "mp3",
          wavBase64: finalWavBuf.toString("base64"),
          durationSec: finalDurationSec,
          engineUsed: synthResult.engineUsed,
          voiceName: effectiveVoiceName,
          fallbackReason: synthResult.fallbackReason,
        });
      }

      res.json({
        audioBase64: finalWavBuf.toString("base64"),
        mimeType: "audio/wav",
        format: "wav",
        durationSec: finalDurationSec,
        engineUsed: synthResult.engineUsed,
        voiceName: effectiveVoiceName,
        fallbackReason: synthResult.fallbackReason,
      });
    } catch (err) {
      const explicitCode = (err as { statusCode?: number })?.statusCode;
      const formatted = parseFriendlyApiError(err);
      const status = explicitCode || formatted.statusCode;
      if (status === 429 || status === 503) {
        console.warn("Voice clone generate upstream busy/quota:", formatted.message);
      } else {
        console.error("Voice clone generate error:", err);
      }
      res.status(status).json({ error: formatted.message });
    }
  });

  // ---------------------------------------------------------------------------
  // Khmer Voice Typing & Keyless/Gemini Speech-to-Text Endpoints (teyvote-cloud/Khmer-Text-to-Speech)
  // ---------------------------------------------------------------------------

  const THAI_IN_KHMER_REGEX = /[\u0E00-\u0E7F]/;

  const enforcePureKhmerViaGemini = async (mixedText: string): Promise<string> => {
    const clean = mixedText.trim();
    if (!clean) return "";
    if (!THAI_IN_KHMER_REGEX.test(clean) || !getGeminiApiKey()) {
      return stripStrayThaiFromKhmer(clean);
    }
    try {
      const resp = await getAi().models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: clean,
        config: {
          httpOptions: { timeout: 15000 },
          systemInstruction:
            "Convert any stray Thai script or Thai words (U+0E00–U+0E7F) into proper natural Khmer Unicode words (U+1780–U+17FF) matching context, or remove stray Thai fragments. NEVER output Thai characters. Return ONLY the clean pure Khmer text.",
        },
      });
      return stripStrayThaiFromKhmer((resp.text ?? "").trim()) || stripStrayThaiFromKhmer(clean);
    } catch {
      return stripStrayThaiFromKhmer(clean);
    }
  };

  const normalizeSourceSttLanguage = (raw: unknown): SttLanguage => {
    const val = String(raw || "").trim().toLowerCase();
    if (!val || val === "auto" || val === "translate-km") return "auto";
    if (val === "zh" || val.startsWith("zh-") || val === "cmn" || val === "chinese") return "zh";
    if (val === "km" || val.startsWith("km-") || val === "khmer") return "km";
    if (val === "en" || val.startsWith("en-") || val === "english") return "en";
    if (val === "th" || val.startsWith("th-") || val === "thai") return "th";
    if (val === "vi" || val.startsWith("vi-") || val === "vietnamese") return "vi";
    if (val === "ja" || val.startsWith("ja-") || val === "japanese") return "ja";
    if (val === "ko" || val.startsWith("ko-") || val === "korean") return "ko";
    return "auto";
  };

  const buildSourceLanguageInstruction = (lang: SttLanguage): string => {
    switch (lang) {
      case "zh":
        return "SOURCE AUDIO LANGUAGE LOCKED TO MANDARIN CHINESE (中文). Transcribe 100% verbatim in standard Simplified Chinese characters (简体中文汉字). NEVER output Pinyin, Romanization, English, or Khmer inside originalTranscript/text.";
      case "km":
        return "SOURCE AUDIO LANGUAGE LOCKED TO CAMBODIAN KHMER (ភាសាខ្មែរ). Transcribe 100% verbatim in pure standard Khmer Unicode script (U+1780–U+17FF) with proper Khmer punctuation (។ ? !). NEVER output Thai script (U+0E00–U+0E7F).";
      case "en":
        return "SOURCE AUDIO LANGUAGE LOCKED TO ENGLISH. Transcribe 100% verbatim in natural English with clean punctuation.";
      case "th":
        return "SOURCE AUDIO LANGUAGE LOCKED TO THAI (ภาษาไทย). Transcribe 100% verbatim in standard Thai Unicode script (U+0E00–U+0E7F).";
      case "vi":
        return "SOURCE AUDIO LANGUAGE LOCKED TO VIETNAMESE (Tiếng Việt). Transcribe 100% verbatim in standard Vietnamese Unicode with proper diacritics.";
      case "ja":
        return "SOURCE AUDIO LANGUAGE LOCKED TO JAPANESE (日本語). Transcribe 100% verbatim in standard Japanese script (漢字・ひらがな・カタカナ). NEVER output Romaji.";
      case "ko":
        return "SOURCE AUDIO LANGUAGE LOCKED TO KOREAN (한국어). Transcribe 100% verbatim in standard Korean Hangul (한글). NEVER output Romanization.";
      default:
        return "Accurately detect the exact spoken language (use ISO code: zh, km, en, th, vi, ja, ko). Transcribe 100% verbatim in the EXACT native script of the spoken audio (e.g., if Chinese is spoken, originalText/originalTranscript MUST be Chinese characters 汉字 — NEVER Pinyin and NEVER translated).";
    }
  };

  const fetchVerbatimPrepassHint = async (
    mimeType: string,
    cleanBase64: string,
    effectiveSourceLang: SttLanguage,
    options: {
      meticulous?: boolean;
      glossaryTerms?: string[];
      previousContext?: string;
    } = {}
  ): Promise<string> => {
    if (mimeType.startsWith("video/") || !getGeminiApiKey()) return "";
    const isMeticulous = options.meticulous !== false;
    const glossaryTerms = options.glossaryTerms || [];
    const prevContext = (options.previousContext || "").trim();
    try {
      const langDesc =
        effectiveSourceLang !== "auto"
          ? `${effectiveSourceLang} native script`
          : "the exact spoken language's native script";
      const promptParts = [
        isMeticulous
          ? `Listen word-by-word with extreme precision. Transcribe ONLY clearly audible human speech 100% verbatim in ${langDesc} with natural sentence punctuation — including particles, filler words, numbers, proper nouns, repeated words, and short interjections. NEVER summarize, paraphrase, skip words, translate, read on-screen titles/watermarks/credits, output [Music]/(Silence), or invent intro/outro lines ("Thank you for watching", "Subscribe", "谢谢观看", "下集更精彩"). Return empty string if silent or music-only.`
          : `Transcribe ONLY clearly audible spoken words verbatim in ${langDesc} with sentence punctuation. Never output [Music]/(Silence) or intro/outro credits; return empty string if silent or music-only.`,
      ];
      if (glossaryTerms.length > 0) {
        promptParts.push(
          `Known names/terms (apply spelling ONLY when phonetically matching spoken audio): ${glossaryTerms.join(", ")}.`
        );
      }
      if (prevContext) {
        promptParts.push(
          `Prior clip context for continuity ONLY (do NOT repeat these earlier words unless spoken again in this clip): "${prevContext}".`
        );
      }
      const sttResp = await getAi().models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            { inlineData: { mimeType, data: cleanBase64 } },
            { text: promptParts.join(" ") },
          ],
        },
        config: { httpOptions: { timeout: isMeticulous ? 32000 : 25000 } },
      });
      return sanitizeTranscriptText(String(sttResp.text || ""));
    } catch {
      return "";
    }
  };

  app.post("/api/transcribe-audio", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType,
        languageHint,
        sourceLanguage,
        translateToKhmer,
        durationSec,
        engine = "auto",
        precision = "meticulous",
        previousContext = "",
        glossary = "",
      } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "សូមផ្ញើទិន្នន័យសំឡេងជាមុនសិន។" });
      }

      const cleanBase64 = audioBase64.includes(",")
        ? audioBase64.split(",").pop() || ""
        : audioBase64;
      if (!cleanBase64 || cleanBase64.length < 32) {
        return res.status(400).json({ error: "ឯកសារសំឡេងទទេ ឬខ្លីពេក។" });
      }

      const resolvedPrecision: VoiceAnalysisPrecision =
        precision === "standard" ? "standard" : "meticulous";
      const isMeticulous = resolvedPrecision === "meticulous";
      const glossaryTerms = normalizeGlossaryTerms(
        typeof glossary === "string" ? glossary : ""
      );
      const prevContextTrimmed =
        typeof previousContext === "string" ? previousContext.trim().slice(-200) : "";

      const normalizedMime = String(mimeType || "audio/wav").split(";")[0].trim() || "audio/wav";
      const effectiveSourceLang = normalizeSourceSttLanguage(
        sourceLanguage && sourceLanguage !== "auto"
          ? sourceLanguage
          : languageHint !== "translate-km"
          ? languageHint
          : "auto"
      );
      const isTranslateToKhmer =
        Boolean(translateToKhmer) || languageHint === "translate-km";
      const isVideoInput = normalizedMime.startsWith("video/");
      const wantWhisper = engine === "whisper" || engine === "keyless" || !getGeminiApiKey();

      const runWhisperFallback = async () => {
        const buf = Buffer.from(cleanBase64, "base64");
        const decoded = await decodeMediaBufferTo16kPcm(buf, extFromAudioMime(normalizedMime));
        const sttLang: SttLanguage =
          effectiveSourceLang !== "auto"
            ? effectiveSourceLang
            : languageHint === "km"
            ? "km"
            : "auto";
        const sttMode = sttLang === "km" ? "khmer" : isMeticulous ? "accurate" : "balanced";
        const stt = await transcribeAudioKeyless({
          pcm: decoded.pcm,
          durationSec: decoded.durationSec || 5,
          language: sttLang,
          modelMode: sttMode,
          diarize: false,
          meticulous: isMeticulous,
          translateTo: isTranslateToKhmer ? "km" : "none",
        });
        const resolvedLang =
          stt.languageUsed && stt.languageUsed !== "auto"
            ? stt.languageUsed
            : detectTextLanguageHint(stt.segments.map((s) => s.text).join(" "));
        const phrases = stt.segments
          .map((s) => {
            const orig =
              resolvedLang === "km" ? stripStrayThaiFromKhmer(s.text) : s.text.trim();
            const km = isTranslateToKhmer
              ? stripStrayThaiFromKhmer(s.translatedText || (resolvedLang === "km" ? orig : ""))
              : resolvedLang === "km"
              ? orig
              : "";
            return {
              startSec: s.startSec,
              endSec: s.endSec,
              originalText: orig,
              ...(km ? { khmerText: km } : {}),
            };
          })
          .filter((p) => p.originalText.length > 0);
        const joiner = phrases.length > 1 ? "\n" : " ";
        const origText = phrases.map((p) => p.originalText).join(joiner).trim();
        const kmText = isTranslateToKhmer
          ? phrases.map((p) => p.khmerText || p.originalText).filter(Boolean).join(joiner).trim()
          : origText;
        return {
          transcript: kmText || origText,
          originalTranscript: origText,
          detectedLanguage: resolvedLang,
          phrases,
          wordCount: computeWordCountSmart(origText),
          precision: resolvedPrecision,
          engineUsed: stt.modelUsed,
        };
      };

      if (wantWhisper) {
        return res.json(await runWhisperFallback());
      }

      const sourceLangRule = buildSourceLanguageInstruction(effectiveSourceLang);

      // Cloned Studio Gemini 3.5 Flash Lite single-pass Listen & Split Phrases style
      if (engine === "flash-lite") {
        const clipDur =
          Number.isFinite(Number(durationSec)) && Number(durationSec) > 0
            ? Number(durationSec)
            : undefined;
        const { promptText: flPrompt, systemInstruction: flSysInst } =
          buildFlashLiteListenSplitPrompt({
            clipDurSec: clipDur,
            translateToKhmer: isTranslateToKhmer,
            withSpeakers: false,
            sourceLangRule,
            glossaryTerms,
            previousContext: prevContextTrimmed,
            isVideoInput,
          });
        const flItemProps: Record<string, { type: Type; description?: string }> = {
          s: { type: Type.NUMBER, description: "startSec" },
          e: { type: Type.NUMBER, description: "endSec" },
          txt: { type: Type.STRING, description: "100% verbatim original spoken phrase" },
        };
        const flRequired = ["s", "e", "txt"];
        if (isTranslateToKhmer) {
          flItemProps.km = {
            type: Type.STRING,
            description: "concise natural spoken Khmer translation",
          };
          flRequired.push("km");
        }
        const flSchema = {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: flItemProps,
            required: flRequired,
          },
        };
        const flContents = {
          parts: [
            { inlineData: { mimeType: normalizedMime, data: cleanBase64 } },
            { text: flPrompt },
          ],
        };

        const outcome = await executeWithModelAndKeylessFallback<unknown>({
          primaryModel: GEMINI_FLASH_LITE_MODEL,
          backupModel: GEMINI_HYDROGEN_MODEL,
          tracker: geminiQuotaTracker,
          invokeModel: (modelName) =>
            callWithRetry(
              () =>
                getAi().models.generateContent({
                  model: modelName,
                  contents: flContents,
                  config: {
                    httpOptions: { timeout: 34000 },
                    systemInstruction: flSysInst,
                    thinkingConfig: {
                      thinkingLevel: resolveSafeThinkingLevel(
                        modelName,
                        ThinkingLevel.MINIMAL
                      ),
                    },
                    responseMimeType: "application/json",
                    responseSchema: flSchema,
                  },
                }),
              2,
              400,
              true
            ),
          runKeylessFallback: async () => runWhisperFallback(),
        });

        if (outcome.usedKeylessFallback) {
          return res.json(outcome.result);
        }

        const resp = outcome.result as { text?: string };
        const rawItems = parseJsonArrayResilient<RawFlashLitePhraseItem>(resp.text || "[]");
        const prelimText = rawItems
          .map((item) => String(item.txt ?? item.originalText ?? item.zh ?? "").trim())
          .filter(Boolean)
          .join(" ");
        const detectedLanguage: SttLanguage =
          effectiveSourceLang !== "auto"
            ? effectiveSourceLang
            : detectTextLanguageHint(prelimText);

        const wavCheckBuf = extractWavBufferForSilenceCheck(cleanBase64, normalizedMime);
        const normBase = normalizeFlashLitePhrases(rawItems, {
          clipDurSec: clipDur,
          translateToKhmer: isTranslateToKhmer,
          detectedLanguage,
        });

        const cleaned = (
          await Promise.all(
            normBase.map(async (p, pIdx) => {
              let orig =
                pIdx === 0 && prevContextTrimmed
                  ? stripPreviousContextEcho(p.originalText, prevContextTrimmed)
                  : sanitizeTranscriptText(p.originalText);
              if (!orig) return null;
              if (
                wavCheckBuf &&
                isWavWindowSilent(
                  measureWavPcmWindowRms(wavCheckBuf, p.startSec, p.endSec)
                )
              ) {
                return null;
              }
              if (detectedLanguage === "km" && /[\u1780-\u17FF]/.test(orig)) {
                orig = await enforcePureKhmerViaGemini(orig);
              }
              let km = p.khmerText ? sanitizeTranscriptText(p.khmerText) : "";
              if (isTranslateToKhmer && km) {
                km = await enforcePureKhmerViaGemini(km);
              } else if (detectedLanguage === "km") {
                km = orig;
              }
              return {
                startSec: p.startSec,
                endSec: p.endSec,
                originalText: orig,
                ...(km ? { khmerText: km } : {}),
              };
            })
          )
        ).filter((p): p is NonNullable<typeof p> => p !== null);

        // Enforce tight phrase boundaries (>6.5s or >85 chars split cleanly)
        const phrases: typeof cleaned = [];
        for (const p of cleaned) {
          if (p.endSec - p.startSec > 6.5 || p.originalText.length > 85) {
            const subOrig = splitTextByWordsLimit(
              p.originalText,
              p.startSec,
              p.endSec,
              14
            );
            if (subOrig.length > 1) {
              const subKm = p.khmerText
                ? splitTextByWordsLimit(p.khmerText, p.startSec, p.endSec, 14)
                : [];
              for (let i = 0; i < subOrig.length; i++) {
                const subText = subOrig[i].text;
                let matchedKm: string | undefined;
                if (detectedLanguage === "km") {
                  matchedKm = subText;
                } else if (subKm.length === subOrig.length) {
                  matchedKm = subKm[i].text;
                } else if (subKm.length > 0) {
                  const kmStart = Math.floor((i * subKm.length) / subOrig.length);
                  const kmEnd = Math.floor(((i + 1) * subKm.length) / subOrig.length);
                  matchedKm =
                    kmEnd > kmStart
                      ? subKm
                          .slice(kmStart, kmEnd)
                          .map((x) => x.text)
                          .join(" ")
                      : "";
                }
                phrases.push({
                  startSec: subOrig[i].startSec,
                  endSec: subOrig[i].endSec,
                  originalText: subText,
                  ...(matchedKm ? { khmerText: matchedKm } : {}),
                });
              }
              continue;
            }
          }
          phrases.push(p);
        }

        const joiner = phrases.length > 1 ? "\n" : "";
        const originalTranscript = phrases.map((p) => p.originalText).join(joiner).trim();
        const kmJoined = isTranslateToKhmer
          ? phrases.map((p) => p.khmerText || p.originalText).filter(Boolean).join(joiner).trim()
          : originalTranscript;

        return res.json({
          transcript: kmJoined || originalTranscript,
          originalTranscript,
          detectedLanguage,
          phrases,
          wordCount: computeWordCountSmart(originalTranscript),
          precision: resolvedPrecision,
          engineUsed:
            outcome.modelUsed === GEMINI_FLASH_LITE_MODEL
              ? "gemini-3.5-flash-lite-clone"
              : outcome.modelUsed,
        });
      }

      const verbatimHint = await fetchVerbatimPrepassHint(
        normalizedMime,
        cleanBase64,
        effectiveSourceLang,
        {
          meticulous: isMeticulous,
          glossaryTerms,
          previousContext: prevContextTrimmed,
        }
      );
      const hintParts: string[] = [];
      if (verbatimHint) {
        hintParts.push(
          `Stage 1 Verbatim Transcript (verify word-by-word against audio — restore any missed words & fix any misheard characters against the audio): "${verbatimHint.slice(
            0,
            6000
          )}"`
        );
      }
      if (glossaryTerms.length > 0) {
        hintParts.push(
          `Known glossary / character names (use ONLY when phonetically matching the audio): ${glossaryTerms.join(
            ", "
          )}`
        );
      }
      if (prevContextTrimmed) {
        hintParts.push(
          `Preceding audio context for continuity ONLY (do NOT include these prior words in output unless spoken again in this clip): "${prevContextTrimmed}"`
        );
      }
      const anchorSuffix = hintParts.length > 0 ? `\n${hintParts.join("\n")}` : "";
      const strictAuditRule = isMeticulous
        ? " STRICT WORD-BY-WORD AUDIT: Listen carefully word by word, including particles, numbers, names, repeated words, and short interjections. NEVER skip, paraphrase, merge, or summarize spoken words."
        : "";

      const promptText = isTranslateToKhmer
        ? `${sourceLangRule}\n${
            isVideoInput
              ? "Watch and listen closely to all spoken words in this video clip."
              : "Listen closely to this audio recording."
          }${strictAuditRule} Segment every spoken sentence/clause chronologically in \`phrases\` with accurate startSec/endSec, 100% verbatim native-script \`originalText\`, and natural spoken Cambodian Khmer Unicode (អក្សរខ្មែរ U+1780–U+17FF) matching every phrase in \`khmerText\` (NEVER Thai script).${anchorSuffix}`
        : `${sourceLangRule}\n${
            isVideoInput
              ? "Watch and listen closely to all spoken words in this video clip."
              : "Listen closely to this audio recording."
          }${strictAuditRule} Segment every spoken sentence/clause chronologically in \`phrases\` with accurate startSec/endSec and 100% verbatim native-script \`originalText\` (including proper punctuation ។ ? ! / 。 ，).${anchorSuffix}`;

      const phraseItemProps: Record<string, { type: Type }> = {
        startSec: { type: Type.NUMBER },
        endSec: { type: Type.NUMBER },
        originalText: { type: Type.STRING },
      };
      const phraseReq = ["startSec", "endSec", "originalText"];
      if (isTranslateToKhmer) {
        phraseItemProps.khmerText = { type: Type.STRING };
        phraseReq.push("khmerText");
      }

      const schema = {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          phrases: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: phraseItemProps,
              required: phraseReq,
            },
          },
        },
        required: ["detectedLanguage", "phrases"],
      };

      const runStructuredTranscribePass = async (extraDirective = "") => {
        const contentsPayload = {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: cleanBase64,
              },
            },
            { text: extraDirective ? `${promptText}\n${extraDirective}` : promptText },
          ],
        };
        const invoke = (modelName: string) =>
          callWithRetry(
            () =>
              getAi().models.generateContent({
                model: modelName,
                contents: contentsPayload,
                config: {
                  httpOptions: { timeout: isMeticulous ? 60000 : 50000 },
                  systemInstruction: sourceLangRule,
                  thinkingConfig: {
                    thinkingLevel: resolveSafeThinkingLevel(
                      modelName,
                      isMeticulous ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW
                    ),
                  },
                  responseMimeType: "application/json",
                  responseSchema: schema,
                },
              }),
            2,
            500,
            true
          );

        let resp;
        try {
          resp = await invoke("gemini-4-hydrogen");
        } catch (err) {
          if (isAuthKeyError(err)) throw err;
          resp = await invoke("gemini-3.5-flash-lite");
        }
        return parseJsonObjectResilient<{
          detectedLanguage?: string;
          phrases?: Array<{
            startSec?: number;
            endSec?: number;
            originalText?: string;
            khmerText?: string;
          }>;
        }>(resp.text || "{}");
      };

      const wavCheckBuf = extractWavBufferForSilenceCheck(cleanBase64, normalizedMime);
      const normalizeParsedPhrases = async (
        rawPhrases: Array<{
          startSec?: number;
          endSec?: number;
          originalText?: string;
          khmerText?: string;
        }>,
        detectedLanguage: SttLanguage
      ) => {
        return (
          await Promise.all(
            rawPhrases.map(async (p, pIdx) => {
              let orig =
                pIdx === 0 && prevContextTrimmed
                  ? stripPreviousContextEcho(String(p.originalText || ""), prevContextTrimmed)
                  : sanitizeTranscriptText(String(p.originalText || ""));
              if (!orig) return null;
              const s = Number.isFinite(Number(p.startSec))
                ? Math.max(0, Number(p.startSec))
                : 0;
              const e = Number.isFinite(Number(p.endSec))
                ? Math.max(s + 0.35, Number(p.endSec))
                : Number((s + Math.max(1.4, orig.length / 12)).toFixed(2));
              if (
                wavCheckBuf &&
                isWavWindowSilent(measureWavPcmWindowRms(wavCheckBuf, s, e))
              ) {
                return null;
              }
              if (detectedLanguage === "km" && /[\u1780-\u17FF]/.test(orig)) {
                orig = await enforcePureKhmerViaGemini(orig);
              }
              let km = "";
              if (isTranslateToKhmer) {
                km = await enforcePureKhmerViaGemini(
                  sanitizeTranscriptText(String(p.khmerText || ""))
                );
              } else if (detectedLanguage === "km") {
                km = orig;
              }
              return {
                startSec: Math.round(s * 100) / 100,
                endSec: Math.round(e * 100) / 100,
                originalText: orig,
                ...(km ? { khmerText: km } : {}),
              };
            })
          )
        ).filter((p): p is NonNullable<typeof p> => p !== null);
      };

      try {
        const parsed = await runStructuredTranscribePass();
        const rawPhrases = Array.isArray(parsed.phrases) ? parsed.phrases : [];
        const prelimText = rawPhrases.map((p) => String(p.originalText || "")).join(" ");
        const detectedLanguage =
          effectiveSourceLang !== "auto"
            ? effectiveSourceLang
            : normalizeSourceSttLanguage(parsed.detectedLanguage) !== "auto"
            ? normalizeSourceSttLanguage(parsed.detectedLanguage)
            : detectTextLanguageHint(prelimText || verbatimHint);

        let rawNormalizedPhrases = await normalizeParsedPhrases(rawPhrases, detectedLanguage);

        // Coverage audit: in meticulous mode, recover omitted words if Stage 2 dropped >42% of Stage 1 verbatim words
        if (isMeticulous && verbatimHint && rawPhrases.length > 0) {
          const coverage = evaluateVerbatimCoverage(
            verbatimHint,
            rawNormalizedPhrases.map((p) => p.originalText)
          );
          if (coverage.needsRecovery) {
            try {
              const recoveryParsed = await runStructuredTranscribePass(
                `COVERAGE RECOVERY AUDIT: Your previous phrase segmentation only captured ${coverage.alignedWords} of ${coverage.prepassWords} verbatim spoken words from the Stage 1 transcript. Re-check the audio and Stage 1 transcript carefully and output EVERY clearly audible spoken word chronologically without hallucinating intro/outro credits or silent sections.`
              );
              const recoveredRaw = Array.isArray(recoveryParsed.phrases)
                ? recoveryParsed.phrases
                : [];
              const recoveredNorm = await normalizeParsedPhrases(
                recoveredRaw,
                detectedLanguage
              );
              const currentWords = computeWordCountSmart(
                rawNormalizedPhrases.map((p) => p.originalText).join(" ")
              );
              const recoveredWords = computeWordCountSmart(
                recoveredNorm.map((p) => p.originalText).join(" ")
              );
              if (recoveredWords > currentWords && recoveredNorm.length > 0) {
                rawNormalizedPhrases = recoveredNorm;
              }
            } catch {
              // keep original normalized phrases if recovery request fails
            }
          }
        }

        // Only recover from verbatimHint if Stage 2 returned zero raw items AND audio actually has speech energy (never re-inject after filtering out hallucinations)
        const wholeClipHasAudio =
          !wavCheckBuf ||
          !isWavWindowSilent(
            measureWavPcmWindowRms(wavCheckBuf, 0, Number(durationSec) || 60, 0)
          );
        const sanitizedHint = stripPreviousContextEcho(verbatimHint, prevContextTrimmed);
        if (rawPhrases.length === 0 && rawNormalizedPhrases.length === 0 && sanitizedHint && wholeClipHasAudio) {
          const cleanOrig =
            detectedLanguage === "km"
              ? await enforcePureKhmerViaGemini(sanitizedHint)
              : sanitizedHint;
          const estEnd = Math.max(1.5, Number((cleanOrig.length / 12).toFixed(2)));
          const hintChunks = splitTextByWordsLimit(cleanOrig, 0, estEnd, 14);
          for (const hc of hintChunks) {
            const cleanChunk = sanitizeTranscriptText(hc.text);
            if (!cleanChunk) continue;
            rawNormalizedPhrases.push({
              startSec: hc.startSec,
              endSec: hc.endSec,
              originalText: cleanChunk,
              ...(detectedLanguage === "km" ? { khmerText: cleanChunk } : {}),
            });
          }
        }

        // Sub-split long single phrases (>7.2s or >95 chars) into crisp Khmer-safe clauses without dropping words
        const phrases: typeof rawNormalizedPhrases = [];
        for (const p of rawNormalizedPhrases) {
          if (p.endSec - p.startSec > 7.2 || p.originalText.length > 95) {
            const subOrig = splitTextByWordsLimit(
              p.originalText,
              p.startSec,
              p.endSec,
              14
            );
            if (subOrig.length > 1) {
              const subKm = p.khmerText
                ? splitTextByWordsLimit(p.khmerText, p.startSec, p.endSec, 14)
                : [];
              for (let i = 0; i < subOrig.length; i++) {
                const subText = subOrig[i].text;
                let matchedKm: string | undefined;
                if (detectedLanguage === "km") {
                  matchedKm = subText;
                } else if (subKm.length === subOrig.length) {
                  matchedKm = subKm[i].text;
                } else if (subKm.length > 0) {
                  const kmStart = Math.floor((i * subKm.length) / subOrig.length);
                  const kmEnd = Math.floor(((i + 1) * subKm.length) / subOrig.length);
                  matchedKm =
                    kmEnd > kmStart
                      ? subKm
                          .slice(kmStart, kmEnd)
                          .map((x) => x.text)
                          .join(" ")
                      : "";
                }
                phrases.push({
                  startSec: subOrig[i].startSec,
                  endSec: subOrig[i].endSec,
                  originalText: subText,
                  ...(matchedKm ? { khmerText: matchedKm } : {}),
                });
              }
              continue;
            }
          }
          phrases.push(p);
        }

        const joiner = phrases.length > 1 ? "\n" : "";
        const originalTranscript = phrases.map((p) => p.originalText).join(joiner).trim();
        const kmJoined = isTranslateToKhmer
          ? phrases.map((p) => p.khmerText || p.originalText).filter(Boolean).join(joiner).trim()
          : originalTranscript;

        return res.json({
          transcript: kmJoined || originalTranscript,
          originalTranscript,
          detectedLanguage,
          phrases,
          wordCount: computeWordCountSmart(originalTranscript),
          precision: resolvedPrecision,
          engineUsed: verbatimHint ? "gemini-3.5-transcribe+gemini-4-hydrogen" : "gemini",
        });
      } catch (gemErr) {
        if (engine !== "gemini" && isQuotaOrUnavailableError(gemErr)) {
          return res.json(await runWhisperFallback());
        }
        throw gemErr;
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post("/api/polish-khmer", async (req, res) => {
    try {
      const { text, engine = "auto" } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "មិនមានអត្ថបទសម្រាប់កែសម្រួលទេ។" });
      }

      if (engine === "whisper" || engine === "keyless" || !getGeminiApiKey()) {
        return res.json({
          polishedText: polishKhmerDeterministic(text),
          engineUsed: "khmer-rules-keyless",
        });
      }

      const polishInstruction =
        "You are a careful Khmer language editor for voice-dictated text. Preserve line breaks between phrases/sentences, clean up Khmer Unicode spelling mistakes caused by speech recognition, fix zero-width/word spacing naturally, and add proper Khmer punctuation (។, ?, !, ៗ) while keeping the speaker’s exact words, tone, and meaning intact. CRITICAL STRICT RULE: Strictly NEVER mix Thai script or Thai words (U+0E00–U+0E7F) into Khmer text. Output only the polished Khmer text.";

      const polishPrimary =
        engine === "flash-lite" ? GEMINI_FLASH_LITE_MODEL : GEMINI_HYDROGEN_MODEL;
      const polishBackup =
        engine === "flash-lite" ? GEMINI_HYDROGEN_MODEL : GEMINI_FLASH_LITE_MODEL;
      const invokePolish = (modelName: string) =>
        callWithRetry(
          () =>
            getAi().models.generateContent({
              model: modelName,
              contents: text.trim(),
              config: {
                httpOptions: { timeout: 30000 },
                systemInstruction: polishInstruction,
                thinkingConfig: {
                  thinkingLevel: resolveSafeThinkingLevel(
                    modelName,
                    engine === "flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW
                  ),
                },
              },
            }),
          2,
          450,
          true
        );

      try {
        let resp;
        try {
          resp = await invokePolish(polishPrimary);
        } catch (err) {
          if (isAuthKeyError(err)) throw err;
          resp = await invokePolish(polishBackup);
        }
        const polished = await enforcePureKhmerViaGemini((resp.text || "").trim());
        return res.json({
          polishedText: polished || polishKhmerDeterministic(text),
          engineUsed: engine === "flash-lite" ? "gemini-3.5-flash-lite-clone" : "gemini",
        });
      } catch {
        return res.json({
          polishedText: polishKhmerDeterministic(text),
          engineUsed: "khmer-rules-fallback",
        });
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post("/api/translate-multilingual", async (req, res) => {
    try {
      const { text, targetLanguages, engine = "auto" } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "មិនមានអត្ថបទសម្រាប់បកប្រែទេ។" });
      }
      if (!Array.isArray(targetLanguages) || targetLanguages.length === 0) {
        return res.status(400).json({ error: "សូមជ្រើសរើសយ៉ាងហោចណាស់ ១ ភាសាសម្រាប់បកប្រែ។" });
      }
      const sanitizedLangs = targetLanguages
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .slice(0, 12);
      if (sanitizedLangs.length === 0) {
        return res.status(400).json({ error: "ភាសាគោលដៅមិនត្រឹមត្រូវ។" });
      }

      const langLabels: Record<string, string> = {
        km: "Khmer (អក្សរខ្មែរ)",
        en: "English (អង់គ្លេស)",
        zh: "Chinese Simplified (ចិន)",
        ja: "Japanese (ជប៉ុន)",
        th: "Thai (ថៃ)",
        ko: "Korean (កូរ៉េ)",
        vi: "Vietnamese (វៀតណាម)",
        tl: "Filipino / Tagalog (ហ្វីលីពីន)",
        fil: "Filipino / Tagalog (ហ្វីលីពីន)",
        id: "Indonesian (ឥណ្តូនេស៊ី)",
        ms: "Malay (ម៉ាឡេស៊ី)",
        hi: "Hindi (ឥណ្ឌា · हिन्दी)",
        fr: "French (បារាំង)",
        es: "Spanish (អេស្ប៉ាញ)",
      };

      const runKeylessMultilingual = async () => {
        const srcHint = detectTextLanguageHint(text.trim());
        const rawLines = text
          .trim()
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const items = await Promise.all(
          sanitizedLangs.map(async (code) => {
            let translated = "";
            if (rawLines.length > 1) {
              const mapped = await translateLinesKeylessBatch(
                rawLines.map((line, i) => ({ id: `${code}_${i}`, text: line })),
                srcHint,
                code
              );
              translated = rawLines
                .map((_, i) => mapped.get(`${code}_${i}`) || "")
                .filter(Boolean)
                .join("\n");
            } else {
              translated = await translateSingleKeyless(text.trim(), srcHint, code);
            }
            if (code === "km") {
              translated = stripStrayThaiFromKhmer(translated);
            } else if (code === "th") {
              translated = translated.replace(/[\u1780-\u17FF]+/g, "").trim();
            }
            return {
              code,
              languageName: langLabels[code] || code.toUpperCase(),
              translatedText: translated,
            };
          })
        );
        return { translations: items, engineUsed: "keyless-translate" };
      };

      if (engine === "whisper" || engine === "keyless" || !getGeminiApiKey()) {
        return res.json(await runKeylessMultilingual());
      }

      const requestedList = sanitizedLangs
        .map((c) => `${c}: ${langLabels[c] || c}`)
        .join(", ");
      const hasMultiLines = /\r?\n/.test(text.trim());
      const promptBody = `Translate the following text accurately into each requested target language: [${requestedList}].${
        hasMultiLines
          ? " IMPORTANT: Preserve the exact line breaks (1 output line per input line) so each phrase stays aligned."
          : ""
      }\n\nSource transcript:\n${text.trim()}`;
      const sysInst =
        "You are a professional multilingual translator specializing in Khmer and international languages. Return natural standard Unicode output for every language code. NEVER mix Thai script (U+0E00–U+0E7F) into Khmer (U+1780–U+17FF) or vice versa.";
      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            code: { type: Type.STRING },
            languageName: { type: Type.STRING },
            translatedText: { type: Type.STRING },
          },
          required: ["code", "languageName", "translatedText"],
        },
      };

      const trPrimary =
        engine === "flash-lite" ? GEMINI_FLASH_LITE_MODEL : GEMINI_HYDROGEN_MODEL;
      const trBackup =
        engine === "flash-lite" ? GEMINI_HYDROGEN_MODEL : GEMINI_FLASH_LITE_MODEL;

      try {
        const invoke = (modelName: string) =>
          callWithRetry(
            () =>
              getAi().models.generateContent({
                model: modelName,
                contents: promptBody,
                config: {
                  httpOptions: { timeout: 35000 },
                  systemInstruction: sysInst,
                  thinkingConfig: {
                    thinkingLevel: resolveSafeThinkingLevel(
                      modelName,
                      engine === "flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW
                    ),
                  },
                  responseMimeType: "application/json",
                  responseSchema: schema,
                },
              }),
            2,
            450,
            true
          );

        let resp;
        try {
          resp = await invoke(trPrimary);
        } catch (err) {
          if (isAuthKeyError(err)) throw err;
          resp = await invoke(trBackup);
        }
        const rawItems = parseJsonArrayResilient<{
          code?: string;
          languageName?: string;
          translatedText?: string;
        }>(resp.text || "[]");
        const sanitized = await Promise.all(
          rawItems.map(async (item) => {
            let txt = String(item.translatedText ?? "");
            if (item.code === "km") {
              txt = await enforcePureKhmerViaGemini(txt);
            } else if (item.code === "th") {
              txt = txt.replace(/[\u1780-\u17FF]+/g, "").replace(/[ \t]{2,}/g, " ").trim();
            }
            return {
              code: String(item.code || ""),
              languageName: String(item.languageName || langLabels[String(item.code || "")] || ""),
              translatedText: txt,
            };
          })
        );
        sanitized.sort((a, b) => {
          const ia = sanitizedLangs.indexOf(a.code);
          const ib = sanitizedLangs.indexOf(b.code);
          return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        });
        return res.json({ translations: sanitized, engineUsed: "gemini" });
      } catch (gemErr) {
        if (engine !== "gemini" && isQuotaOrUnavailableError(gemErr)) {
          return res.json(await runKeylessMultilingual());
        }
        throw gemErr;
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post("/api/analyze-speakers", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType,
        languageHint,
        sourceLanguage,
        offsetSeconds = 0,
        durationSec,
        translateToKhmer = false,
        engine = "auto",
        existingSpeakers,
        precision = "meticulous",
        previousContext = "",
        glossary = "",
      } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "សូមផ្ញើទិន្នន័យសំឡេងជាមុនសិន។" });
      }

      const cleanBase64 = audioBase64.includes(",")
        ? audioBase64.split(",").pop() || ""
        : audioBase64;
      if (!cleanBase64 || cleanBase64.length < 32) {
        return res.status(400).json({ error: "ឯកសារសំឡេងទទេ ឬខ្លីពេក។" });
      }

      const resolvedPrecision: VoiceAnalysisPrecision =
        precision === "standard" ? "standard" : "meticulous";
      const isMeticulous = resolvedPrecision === "meticulous";
      const glossaryTerms = normalizeGlossaryTerms(
        typeof glossary === "string" ? glossary : ""
      );
      const prevContextTrimmed =
        typeof previousContext === "string" ? previousContext.trim().slice(-200) : "";

      const normalizedMime = String(mimeType || "audio/wav").split(";")[0].trim() || "audio/wav";
      const baseOffset = Number.isFinite(Number(offsetSeconds)) ? Math.max(0, Number(offsetSeconds)) : 0;
      const effectiveSourceLang = normalizeSourceSttLanguage(
        sourceLanguage && sourceLanguage !== "auto"
          ? sourceLanguage
          : languageHint !== "translate-km"
          ? languageHint
          : "auto"
      );
      const shouldTranslateToKhmer =
        Boolean(translateToKhmer) || languageHint === "translate-km";

      const runWhisperDiarize = async () => {
        const buf = Buffer.from(cleanBase64, "base64");
        const decoded = await decodeMediaBufferTo16kPcm(buf, extFromAudioMime(normalizedMime));
        const sttLang: SttLanguage =
          effectiveSourceLang !== "auto"
            ? effectiveSourceLang
            : languageHint === "km"
            ? "km"
            : "auto";
        const stt = await transcribeAudioKeyless({
          pcm: decoded.pcm,
          durationSec: decoded.durationSec || 5,
          offsetSec: baseOffset,
          language: sttLang,
          modelMode: sttLang === "km" ? "khmer" : isMeticulous ? "accurate" : "balanced",
          diarize: true,
          dramaNaming: false,
          meticulous: isMeticulous,
          translateTo: shouldTranslateToKhmer ? "km" : "none",
        });
        const segments = stt.segments.map((s) => ({
          id: s.id,
          speakerId: s.speakerId,
          speakerLabel: s.speakerName,
          gender: s.speakerGender,
          ageGroup: s.speakerAgeGroup,
          startSec: s.startSec,
          endSec: s.endSec,
          text: stt.languageUsed === "km" ? stripStrayThaiFromKhmer(s.text) : s.text,
          ...(s.translatedText
            ? { translations: { km: stripStrayThaiFromKhmer(s.translatedText) } }
            : {}),
        }));
        return {
          segments,
          detectedLanguage: stt.languageUsed,
          wordCount: computeWordCountSmart(segments.map((s) => s.text).join(" ")),
          precision: resolvedPrecision,
          engineUsed: stt.modelUsed,
        };
      };

      if (engine === "whisper" || engine === "keyless" || !getGeminiApiKey()) {
        return res.json(await runWhisperDiarize());
      }

      const sourceLangRule = buildSourceLanguageInstruction(effectiveSourceLang);

      // Cloned Studio Gemini 3.5 Flash Lite single-pass Listen, Diarize & Split Phrases
      if (engine === "flash-lite") {
        const clipDur =
          Number.isFinite(Number(durationSec)) && Number(durationSec) > 0
            ? Number(durationSec)
            : undefined;
        const { promptText: flPrompt, systemInstruction: flSysInst } =
          buildFlashLiteListenSplitPrompt({
            clipDurSec: clipDur,
            translateToKhmer: shouldTranslateToKhmer,
            withSpeakers: true,
            sourceLangRule,
            glossaryTerms,
            previousContext: prevContextTrimmed,
            existingSpeakers: Array.isArray(existingSpeakers) ? existingSpeakers : undefined,
            isVideoInput: normalizedMime.startsWith("video/"),
          });
        const flSpeakerProps: Record<string, { type: Type; description?: string }> = {
          s: { type: Type.NUMBER, description: "startSec" },
          e: { type: Type.NUMBER, description: "endSec" },
          n: { type: Type.STRING, description: "Khmer speaker label" },
          g: { type: Type.STRING, description: "f or m" },
          a: { type: Type.STRING, description: "child, teen, adult, or senior" },
          txt: { type: Type.STRING, description: "100% verbatim original spoken phrase" },
        };
        const flSpeakerReq = ["s", "e", "n", "g", "a", "txt"];
        if (shouldTranslateToKhmer) {
          flSpeakerProps.km = {
            type: Type.STRING,
            description: "concise natural spoken Khmer translation",
          };
          flSpeakerReq.push("km");
        }
        const flSpeakerSchema = {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: flSpeakerProps,
            required: flSpeakerReq,
          },
        };
        const flContents = {
          parts: [
            { inlineData: { mimeType: normalizedMime, data: cleanBase64 } },
            { text: flPrompt },
          ],
        };

        const outcome = await executeWithModelAndKeylessFallback<unknown>({
          primaryModel: GEMINI_FLASH_LITE_MODEL,
          backupModel: GEMINI_HYDROGEN_MODEL,
          tracker: geminiQuotaTracker,
          invokeModel: (modelName) =>
            callWithRetry(
              () =>
                getAi().models.generateContent({
                  model: modelName,
                  contents: flContents,
                  config: {
                    httpOptions: { timeout: 36000 },
                    systemInstruction: flSysInst,
                    thinkingConfig: {
                      thinkingLevel: resolveSafeThinkingLevel(
                        modelName,
                        ThinkingLevel.MINIMAL
                      ),
                    },
                    responseMimeType: "application/json",
                    responseSchema: flSpeakerSchema,
                  },
                }),
              2,
              400,
              true
            ),
          runKeylessFallback: async () => runWhisperDiarize(),
        });

        if (outcome.usedKeylessFallback) {
          return res.json(outcome.result);
        }

        const wavCheckBuf = extractWavBufferForSilenceCheck(cleanBase64, normalizedMime);
        const resp = outcome.result as { text?: string };
        const rawItems = parseJsonArrayResilient<RawFlashLitePhraseItem>(resp.text || "[]");
        const normSegs = normalizeFlashLiteSpeakerSegments(rawItems, {
          clipDurSec: clipDur,
          baseOffsetSec: baseOffset,
          translateToKhmer: shouldTranslateToKhmer,
        });

        // Acoustic cross-check per speakerId when raw WAV buffer is available
        const flSpeakerOverride = new Map<
          string,
          { gender: "male" | "female" | "unknown"; ageGroup: SpeakerAgeGroup; speakerLabel: string }
        >();
        if (wavCheckBuf && normSegs.length > 0) {
          const bySpk = new Map<string, typeof normSegs>();
          for (const seg of normSegs) {
            const arr = bySpk.get(seg.speakerId) || [];
            arr.push(seg);
            bySpk.set(seg.speakerId, arr);
          }
          let spkSlot = 0;
          for (const [spkId, list] of bySpk.entries()) {
            spkSlot++;
            const first = list[0];
            let nextGender = first.gender;
            let nextAge = first.ageGroup;
            const acSamples = list
              .slice(0, 4)
              .map((s) =>
                analyzeWavWindowAcoustics(
                  wavCheckBuf,
                  Math.max(0, s.startSec - baseOffset),
                  Math.max(0.35, s.endSec - baseOffset)
                )
              )
              .filter((a): a is NonNullable<typeof a> => a !== null);
            if (acSamples.length > 0) {
              const highConf = acSamples.sort((a, b) => b.confidence - a.confidence)[0];
              if (nextGender === "unknown" && highConf.confidence >= 0.58) {
                nextGender = highConf.gender;
              } else if (
                nextAge === "adult" &&
                highConf.confidence >= 0.88 &&
                ((highConf.medianPitchHz < 126 && nextGender === "female") ||
                  (highConf.medianPitchHz > 210 && nextGender === "male"))
              ) {
                nextGender = highConf.gender;
              }
              if (
                nextAge === "adult" &&
                ((highConf.ageGroup === "child" && highConf.medianPitchHz >= 275 && highConf.confidence >= 0.85) ||
                  (highConf.ageGroup === "senior" && highConf.confidence >= 0.78))
              ) {
                nextAge = highConf.ageGroup;
              }
            }
            const nextLabel =
              isGenericDefaultSpeakerLabel(first.speakerLabel) &&
              (nextGender !== first.gender || nextAge !== first.ageGroup)
                ? formatDefaultKhmerSpeakerLabel(nextGender, nextAge, spkSlot)
                : first.speakerLabel;
            flSpeakerOverride.set(spkId, {
              gender: nextGender,
              ageGroup: nextAge,
              speakerLabel: nextLabel,
            });
          }
        }

        const cleanedSegs = (
          await Promise.all(
            normSegs.map(async (seg, idx) => {
              let txt =
                idx === 0 && prevContextTrimmed
                  ? stripPreviousContextEcho(seg.text, prevContextTrimmed)
                  : sanitizeTranscriptText(seg.text);
              if (!txt) return null;
              const localStart = Math.max(0, seg.startSec - baseOffset);
              const localEnd = Math.max(localStart + 0.35, seg.endSec - baseOffset);
              if (
                wavCheckBuf &&
                isWavWindowSilent(
                  measureWavPcmWindowRms(wavCheckBuf, localStart, localEnd)
                )
              ) {
                return null;
              }
              if (
                effectiveSourceLang === "km" ||
                (effectiveSourceLang === "auto" && /[\u1780-\u17FF]/.test(txt))
              ) {
                txt = await enforcePureKhmerViaGemini(txt);
              }
              const kmTr =
                shouldTranslateToKhmer && seg.khmerTranslation
                  ? await enforcePureKhmerViaGemini(
                      sanitizeTranscriptText(seg.khmerTranslation)
                    )
                  : "";
              const refined = flSpeakerOverride.get(seg.speakerId);
              return {
                id: `seg-${Math.round(baseOffset)}-${idx}-${Date.now()}`,
                speakerId: seg.speakerId,
                speakerLabel: await enforcePureKhmerViaGemini(
                  refined?.speakerLabel || seg.speakerLabel
                ),
                gender: refined?.gender || seg.gender,
                ageGroup: refined?.ageGroup || seg.ageGroup,
                startSec: seg.startSec,
                endSec: seg.endSec,
                text: txt,
                ...(kmTr ? { translations: { km: kmTr } } : {}),
              };
            })
          )
        ).filter((s): s is NonNullable<typeof s> => s !== null);

        const segments: typeof cleanedSegs = [];
        for (const seg of cleanedSegs) {
          if (seg.endSec - seg.startSec > 6.5 || seg.text.length > 85) {
            const subOrig = splitTextByWordsLimit(seg.text, seg.startSec, seg.endSec, 14);
            if (subOrig.length > 1) {
              const kmSource = seg.translations?.km?.trim() || "";
              const subKm = kmSource
                ? splitTextByWordsLimit(kmSource, seg.startSec, seg.endSec, 14)
                : [];
              for (let i = 0; i < subOrig.length; i++) {
                let subKmTxt: string | undefined;
                if (subKm.length === subOrig.length) {
                  subKmTxt = subKm[i].text;
                } else if (subKm.length > 0) {
                  const kmStart = Math.floor((i * subKm.length) / subOrig.length);
                  const kmEnd = Math.floor(((i + 1) * subKm.length) / subOrig.length);
                  subKmTxt =
                    kmEnd > kmStart
                      ? subKm
                          .slice(kmStart, kmEnd)
                          .map((x) => x.text)
                          .join(" ")
                      : undefined;
                }
                segments.push({
                  ...seg,
                  id: `${seg.id}-${i}`,
                  startSec: subOrig[i].startSec,
                  endSec: subOrig[i].endSec,
                  text: subOrig[i].text,
                  ...(subKmTxt ? { translations: { km: subKmTxt } } : {}),
                });
              }
              continue;
            }
          }
          segments.push(seg);
        }

        return res.json({
          segments,
          detectedLanguage:
            effectiveSourceLang !== "auto"
              ? effectiveSourceLang
              : detectTextLanguageHint(segments.map((s) => s.text).join(" ")),
          wordCount: computeWordCountSmart(segments.map((s) => s.text).join(" ")),
          precision: resolvedPrecision,
          engineUsed:
            outcome.modelUsed === GEMINI_FLASH_LITE_MODEL
              ? "gemini-3.5-flash-lite-clone"
              : outcome.modelUsed,
        });
      }

      const verbatimHint = await fetchVerbatimPrepassHint(
        normalizedMime,
        cleanBase64,
        effectiveSourceLang,
        {
          meticulous: isMeticulous,
          glossaryTerms,
          previousContext: prevContextTrimmed,
        }
      );
      const knownSpeakerHint =
        Array.isArray(existingSpeakers) && existingSpeakers.length > 0
          ? `Reuse these exact existing speakerId/speakerLabel/gender/ageGroup tuples whenever the same voice speaks again: ${JSON.stringify(
              existingSpeakers.slice(0, 12)
            )}.`
          : "Assign consistent IDs (`S1`, `S2`, `S3`...) and age/gender-matched Khmer `speakerLabel` values (`តួអង្គប្រុស ១`, `តួអង្គស្រី ១`, `លោកតា ១`, `លោកយាយ ១`, `ក្មេងប្រុស ១`, `ក្មេងស្រី ១`, `យុវជន ១`, `យុវតី ១`) whenever the same voice speaks again.";

      const sysInst = [
        "You are an expert audio/video speech diarization, phrase-splitting, and word-by-word transcription assistant.",
        'STRICT ANTI-HALLUCINATION RULE: Transcribe ONLY clearly audible human speech from the audio track. NEVER invent intro/middle/outro credits or CTAs ("Thank you for watching", "Please subscribe", "谢谢观看", "下集更精彩", "សូមអរគុណសម្រាប់ការទស្សនា"), NEVER transcribe on-screen titles/watermarks, NEVER output [Music]/(Silence), and omit silent or music-only regions (return [] if no speech is audible).',
        sourceLangRule,
        "1) Separate distinct speakers chronologically turn-by-turn — NEVER merge two different speakers into one segment even if their pause is short.",
        "2) Split long monologues into natural short phrases (1–2 sentences or clauses, ~1.5–6.5 seconds each) with accurate `startSec` and `endSec` in seconds from 0.",
        "3) Classify BOTH vocal gender (`male` | `female`, `unknown` only if indistinguishable) AND `ageGroup` (`child` | `teen` | `adult` | `senior`) using pitch, vocal-tract resonance, raspiness/tremor, cadence, and spoken forms of address/kinship. Distinguish elderly voices (`senior`), young children (`child`), teenagers (`teen`), and adults (`adult`) — never confuse an elderly woman with an adult man or a young boy with an adult woman.",
        `4) ${knownSpeakerHint}`,
        shouldTranslateToKhmer
          ? "5) Keep 100% verbatim native-script spoken text in `text` (NEVER translate `text`, NEVER omit particles, numbers, names, or repeated words) AND put pure standard Khmer Unicode translation in `khmerTranslation` (never Thai script)."
          : "5) Transcribe 100% verbatim spoken text in `text` using the exact native script of the audio — EVERY word, particle, number, and name accurately without skipping or paraphrasing.",
      ].join(" ");

      const segProps: Record<string, { type: Type }> = {
        speakerId: { type: Type.STRING },
        speakerLabel: { type: Type.STRING },
        gender: { type: Type.STRING },
        ageGroup: { type: Type.STRING },
        startSec: { type: Type.NUMBER },
        endSec: { type: Type.NUMBER },
        text: { type: Type.STRING },
      };
      const reqFields = [
        "speakerId",
        "speakerLabel",
        "gender",
        "ageGroup",
        "startSec",
        "endSec",
        "text",
      ];
      if (shouldTranslateToKhmer) {
        segProps.khmerTranslation = { type: Type.STRING };
        reqFields.push("khmerTranslation");
      }
      const schema = {
        type: Type.OBJECT,
        properties: {
          segments: {
            type: Type.ARRAY,
            items: { type: Type.OBJECT, properties: segProps, required: reqFields },
          },
        },
        required: ["segments"],
      };

      const promptExtraHints: string[] = [];
      if (isMeticulous) {
        promptExtraHints.push(
          "STRICT WORD-BY-WORD AUDIT: Compare the audio directly against the Stage 1 verbatim transcript. Verify every word, particle, number, and proper noun one-by-one. Restore any missed words and fix any misheard characters against the actual audio."
        );
      }
      if (glossaryTerms.length > 0) {
        promptExtraHints.push(
          `Known glossary / character names (apply spelling ONLY when phonetically matching spoken audio): ${glossaryTerms.join(
            ", "
          )}`
        );
      }
      if (prevContextTrimmed) {
        promptExtraHints.push(
          `Preceding clip context for continuity ONLY (do NOT repeat unless spoken again in this clip): "${prevContextTrimmed}"`
        );
      }
      if (verbatimHint) {
        promptExtraHints.push(
          `Stage 1 Verbatim Transcript reference (preserve every spoken word across exact speakers & phrases): "${verbatimHint.slice(
            0,
            6000
          )}"`
        );
      }

      const basePromptText = `${
        shouldTranslateToKhmer
          ? "Analyze speakers (gender: male/female & ageGroup: child/teen/adult/senior), split every spoken turn phrase-by-phrase with accurate startSec/endSec, 100% verbatim original spoken script in `text`, and natural Khmer translation in `khmerTranslation`."
          : "Analyze speakers (gender: male/female & ageGroup: child/teen/adult/senior), split every spoken turn phrase-by-phrase with accurate startSec/endSec and 100% verbatim native-script transcript in `text`."
      }${promptExtraHints.length > 0 ? `\n${promptExtraHints.join("\n")}` : ""}`;

      const runSpeakerPass = async (extraDirective = "") => {
        const contentsPayload = {
          parts: [
            { inlineData: { mimeType: normalizedMime, data: cleanBase64 } },
            { text: extraDirective ? `${basePromptText}\n${extraDirective}` : basePromptText },
          ],
        };
        const invoke = (modelName: string) =>
          callWithRetry(
            () =>
              getAi().models.generateContent({
                model: modelName,
                contents: contentsPayload,
                config: {
                  httpOptions: { timeout: isMeticulous ? 72000 : 65000 },
                  systemInstruction: sysInst,
                  thinkingConfig: {
                    thinkingLevel: resolveSafeThinkingLevel(
                      modelName,
                      isMeticulous ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW
                    ),
                  },
                  responseMimeType: "application/json",
                  responseSchema: schema,
                },
              }),
            2,
            500,
            true
          );

        let resp;
        try {
          resp = await invoke("gemini-4-hydrogen");
        } catch (err) {
          if (isAuthKeyError(err)) throw err;
          resp = await invoke("gemini-3.5-flash-lite");
        }
        return parseJsonObjectResilient<{
          segments?: Array<{
            speakerId?: string;
            speakerLabel?: string;
            gender?: string;
            ageGroup?: string;
            startSec?: number;
            endSec?: number;
            text?: string;
            khmerTranslation?: string;
          }>;
        }>(resp.text || "{}");
      };

      const wavCheckBuf = extractWavBufferForSilenceCheck(cleanBase64, normalizedMime);
      const resolveRawSegments = async (
        rawSegs: Array<{
          speakerId?: string;
          speakerLabel?: string;
          gender?: string;
          ageGroup?: string;
          startSec?: number;
          endSec?: number;
          text?: string;
          khmerTranslation?: string;
        }>
      ) => {
        const speakerNormMap = new Map<
          string,
          {
            id: string;
            maleVotes: number;
            femaleVotes: number;
            ageVotes: Record<SpeakerAgeGroup, number>;
            label: string;
            windows: Array<{ startSec: number; endSec: number }>;
          }
        >();
        const parseRawGender = (rawG?: string, labelHint?: string): "male" | "female" | "unknown" => {
          const gRaw = String(rawG || "").trim().toLowerCase();
          if (gRaw === "male" || gRaw === "m" || gRaw.includes("ប្រុស")) return "male";
          if (gRaw === "female" || gRaw === "f" || gRaw.includes("ស្រី")) return "female";
          return inferSpeakerGenderFromLabel(labelHint);
        };
        for (let idx = 0; idx < rawSegs.length; idx++) {
          const seg = rawSegs[idx];
          if (!sanitizeTranscriptText(String(seg.text || ""))) continue;
          const cleanLabel = stripStrayThaiFromKhmer(String(seg.speakerLabel || "").trim());
          const key =
            String(seg.speakerId || cleanLabel || `S${idx + 1}`).trim() ||
            `S${idx + 1}`;
          const rec = speakerNormMap.get(key) || {
            id: key,
            maleVotes: 0,
            femaleVotes: 0,
            ageVotes: { child: 0, teen: 0, adult: 0, senior: 0 },
            label: cleanLabel,
            windows: [],
          };
          const g = parseRawGender(seg.gender, cleanLabel);
          if (g === "male") rec.maleVotes += 1;
          else if (g === "female") rec.femaleVotes += 1;
          const a = normalizeSpeakerAgeGroup(seg.ageGroup, cleanLabel);
          rec.ageVotes[a] += seg.ageGroup ? 2 : 1;
          if (!rec.label && cleanLabel) {
            rec.label = cleanLabel;
          }
          const sVal = Number.isFinite(Number(seg.startSec)) ? Math.max(0, Number(seg.startSec)) : 0;
          const eVal = Number.isFinite(Number(seg.endSec)) ? Math.max(sVal + 0.35, Number(seg.endSec)) : sVal + 1.5;
          rec.windows.push({ startSec: sVal, endSec: eVal });
          speakerNormMap.set(key, rec);
        }

        const roleCounter = new Map<string, number>();
        const resolvedSpeakerMeta = new Map<
          string,
          {
            speakerId: string;
            speakerLabel: string;
            gender: "male" | "female" | "unknown";
            ageGroup: SpeakerAgeGroup;
          }
        >();
        for (const [key, rec] of speakerNormMap.entries()) {
          let gender: "male" | "female" | "unknown" =
            rec.maleVotes > rec.femaleVotes
              ? "male"
              : rec.femaleVotes > rec.maleVotes
              ? "female"
              : inferSpeakerGenderFromLabel(rec.label);

          const ageOrder: SpeakerAgeGroup[] = ["senior", "child", "teen", "adult"];
          let ageGroup: SpeakerAgeGroup = "adult";
          let bestAgeScore = -1;
          for (const candidate of ageOrder) {
            if (rec.ageVotes[candidate] > bestAgeScore) {
              bestAgeScore = rec.ageVotes[candidate];
              ageGroup = candidate;
            }
          }
          if (ageGroup === "adult" && rec.label) {
            ageGroup = normalizeSpeakerAgeGroup(undefined, rec.label);
          }

          if (wavCheckBuf && rec.windows.length > 0) {
            const acSamples = rec.windows
              .slice(0, 4)
              .map((w) => analyzeWavWindowAcoustics(wavCheckBuf, w.startSec, w.endSec))
              .filter((a): a is NonNullable<typeof a> => a !== null);
            if (acSamples.length > 0) {
              const highConf = acSamples.sort((a, b) => b.confidence - a.confidence)[0];
              if (gender === "unknown" && highConf.confidence >= 0.58) {
                gender = highConf.gender;
              } else if (
                ageGroup === "adult" &&
                highConf.confidence >= 0.88 &&
                ((highConf.medianPitchHz < 126 && gender === "female") ||
                  (highConf.medianPitchHz > 210 && gender === "male"))
              ) {
                gender = highConf.gender;
              }
              if (
                ageGroup === "adult" &&
                ((highConf.ageGroup === "child" && highConf.medianPitchHz >= 275 && highConf.confidence >= 0.85) ||
                  (highConf.ageGroup === "senior" && highConf.confidence >= 0.78))
              ) {
                ageGroup = highConf.ageGroup;
              }
            }
          }

          let label = rec.label;
          if (
            !label ||
            /^(?:speaker|spk|s)\s*\d*$/i.test(label) ||
            (isGenericDefaultSpeakerLabel(label) && ageGroup !== "adult")
          ) {
            const roleKey = `${gender}:${ageGroup}`;
            const count = (roleCounter.get(roleKey) || 0) + 1;
            roleCounter.set(roleKey, count);
            label = formatDefaultKhmerSpeakerLabel(gender, ageGroup, count);
          }
          resolvedSpeakerMeta.set(key, {
            speakerId: rec.id,
            speakerLabel: label,
            gender,
            ageGroup,
          });
        }

        return (
          await Promise.all(
            rawSegs.map(async (seg, idx) => {
              const cleanLabel = stripStrayThaiFromKhmer(String(seg.speakerLabel || "").trim());
              const key =
                String(seg.speakerId || cleanLabel || `S${idx + 1}`).trim() ||
                `S${idx + 1}`;
              const meta = resolvedSpeakerMeta.get(key) || {
                speakerId: key,
                speakerLabel: `តួអង្គ ${idx + 1}`,
                gender: parseRawGender(seg.gender, cleanLabel),
                ageGroup: normalizeSpeakerAgeGroup(seg.ageGroup, cleanLabel),
              };
              let text =
                idx === 0 && prevContextTrimmed
                  ? stripPreviousContextEcho(String(seg.text || ""), prevContextTrimmed)
                  : sanitizeTranscriptText(String(seg.text || ""));
              if (!text) return null;
              const startVal = Number.isFinite(Number(seg.startSec))
                ? Math.max(0, Number(seg.startSec))
                : 0;
              const endVal = Number.isFinite(Number(seg.endSec))
                ? Math.max(startVal + 0.35, Number(seg.endSec))
                : startVal + Math.max(1.2, text.length / 12);
              if (
                wavCheckBuf &&
                isWavWindowSilent(measureWavPcmWindowRms(wavCheckBuf, startVal, endVal))
              ) {
                return null;
              }
              if (
                effectiveSourceLang === "km" ||
                (effectiveSourceLang === "auto" && /[\u1780-\u17FF]/.test(text))
              ) {
                text = await enforcePureKhmerViaGemini(text);
              }
              const kmTr =
                shouldTranslateToKhmer && seg.khmerTranslation
                  ? await enforcePureKhmerViaGemini(
                      sanitizeTranscriptText(String(seg.khmerTranslation))
                    )
                  : "";
              return {
                id: `seg-${Math.round(baseOffset)}-${idx}-${Date.now()}`,
                speakerId: meta.speakerId,
                speakerLabel: meta.speakerLabel,
                gender: meta.gender,
                ageGroup: meta.ageGroup,
                startSec: Math.round((baseOffset + startVal) * 100) / 100,
                endSec: Math.round((baseOffset + endVal) * 100) / 100,
                text,
                ...(kmTr ? { translations: { km: kmTr } } : {}),
              };
            })
          )
        )
          .filter((s): s is NonNullable<typeof s> => s !== null && s.text.length > 0)
          .sort((a, b) => a.startSec - b.startSec);
      };

      try {
        const parsed = await runSpeakerPass();
        const rawSegs = Array.isArray(parsed.segments) ? parsed.segments : [];
        let rawResolvedSegments = await resolveRawSegments(rawSegs);

        if (isMeticulous && verbatimHint) {
          const coverage = evaluateVerbatimCoverage(
            verbatimHint,
            rawResolvedSegments.map((s) => s.text)
          );
          if (coverage.needsRecovery) {
            try {
              const recoveryParsed = await runSpeakerPass(
                `COVERAGE RECOVERY AUDIT: Your previous speaker breakdown only captured ${coverage.alignedWords} of ${coverage.prepassWords} verbatim words from the Stage 1 transcript. Re-examine the audio and Stage 1 transcript carefully and output EVERY spoken word chronologically across exact speakers without dropping clauses.`
              );
              const recoveredRaw = Array.isArray(recoveryParsed.segments)
                ? recoveryParsed.segments
                : [];
              const recoveredResolved = await resolveRawSegments(recoveredRaw);
              const curWords = computeWordCountSmart(
                rawResolvedSegments.map((s) => s.text).join(" ")
              );
              const recWords = computeWordCountSmart(
                recoveredResolved.map((s) => s.text).join(" ")
              );
              if (recWords > curWords && recoveredResolved.length > 0) {
                rawResolvedSegments = recoveredResolved;
              }
            } catch {
              // keep original resolved segments
            }
          }
        }

        // Sub-split long monologues (>7.2s or >95 chars) into crisp turns without dropping Khmer translation words
        const segments: typeof rawResolvedSegments = [];
        for (const seg of rawResolvedSegments) {
          if (seg.endSec - seg.startSec > 7.2 || seg.text.length > 95) {
            const subOrig = splitTextByWordsLimit(seg.text, seg.startSec, seg.endSec, 14);
            if (subOrig.length > 1) {
              const kmSource = seg.translations?.km?.trim() || "";
              const subKm = kmSource
                ? splitTextByWordsLimit(kmSource, seg.startSec, seg.endSec, 14)
                : [];
              for (let i = 0; i < subOrig.length; i++) {
                let subKmTxt: string | undefined;
                if (subKm.length === subOrig.length) {
                  subKmTxt = subKm[i].text;
                } else if (subKm.length > 0) {
                  const kmStart = Math.floor((i * subKm.length) / subOrig.length);
                  const kmEnd = Math.floor(((i + 1) * subKm.length) / subOrig.length);
                  subKmTxt =
                    kmEnd > kmStart
                      ? subKm
                          .slice(kmStart, kmEnd)
                          .map((x) => x.text)
                          .join(" ")
                      : undefined;
                }
                segments.push({
                  ...seg,
                  id: `${seg.id}-${i}`,
                  startSec: subOrig[i].startSec,
                  endSec: subOrig[i].endSec,
                  text: subOrig[i].text,
                  ...(subKmTxt ? { translations: { km: subKmTxt } } : {}),
                });
              }
              continue;
            }
          }
          segments.push(seg);
        }

        return res.json({
          segments,
          detectedLanguage:
            effectiveSourceLang !== "auto"
              ? effectiveSourceLang
              : detectTextLanguageHint(segments.map((s) => s.text).join(" ")),
          wordCount: computeWordCountSmart(segments.map((s) => s.text).join(" ")),
          precision: resolvedPrecision,
          engineUsed: verbatimHint ? "gemini-3.5-transcribe+gemini-4-hydrogen" : "gemini",
        });
      } catch (gemErr) {
        if (engine !== "gemini" && isQuotaOrUnavailableError(gemErr)) {
          return res.json(await runWhisperDiarize());
        }
        throw gemErr;
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post("/api/translate-speaker-segments", async (req, res) => {
    try {
      const { segments, targetLanguages, engine = "auto" } = req.body ?? {};
      if (!Array.isArray(segments) || segments.length === 0) {
        return res.status(400).json({ error: "មិនមានឃ្លាសំឡេងតួអង្គសម្រាប់បកប្រែទេ។" });
      }
      if (!Array.isArray(targetLanguages) || targetLanguages.length === 0) {
        return res.status(400).json({ error: "សូមជ្រើសរើសយ៉ាងហោចណាស់ ១ ភាសាគោលដៅ។" });
      }
      const sanitizedLangs = targetLanguages
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .slice(0, 12);

      const runKeylessSegments = async () => {
        const bySegmentId: Record<string, Record<string, string>> = {};
        for (const seg of segments) {
          bySegmentId[String(seg?.id || "")] = {};
        }
        for (const lang of sanitizedLangs) {
          const translatedMap = await translateLinesKeylessBatch(
            segments.map((s: { id?: string; text?: string }, i: number) => ({
              id: String(s?.id || `seg_${i}`),
              text: String(s?.text || ""),
            })),
            "auto",
            lang
          );
          for (const [segId, txt] of translatedMap.entries()) {
            if (!bySegmentId[segId]) bySegmentId[segId] = {};
            bySegmentId[segId][lang] =
              lang === "km" ? stripStrayThaiFromKhmer(txt) : txt;
          }
        }
        return { translationsBySegment: bySegmentId, engineUsed: "keyless-translate" };
      };

      if (engine === "whisper" || engine === "keyless" || !getGeminiApiKey()) {
        return res.json(await runKeylessSegments());
      }

      const compactInput = segments.slice(0, 60).map((s: Record<string, unknown>, idx: number) => ({
        id: typeof s?.id === "string" ? s.id : `seg-${idx}`,
        speakerLabel: typeof s?.speakerLabel === "string" ? s.speakerLabel : "",
        gender: typeof s?.gender === "string" ? s.gender : "unknown",
        ageGroup: typeof s?.ageGroup === "string" ? s.ageGroup : "adult",
        text: typeof s?.text === "string" ? s.text : "",
      }));

      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            translations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  code: { type: Type.STRING },
                  translatedText: { type: Type.STRING },
                },
                required: ["code", "translatedText"],
              },
            },
          },
          required: ["id", "translations"],
        },
      };

      const segTrPrimary =
        engine === "flash-lite" ? GEMINI_FLASH_LITE_MODEL : GEMINI_HYDROGEN_MODEL;
      const segTrBackup =
        engine === "flash-lite" ? GEMINI_HYDROGEN_MODEL : GEMINI_FLASH_LITE_MODEL;

      try {
        const invoke = (modelName: string) =>
          callWithRetry(
            () =>
              getAi().models.generateContent({
                model: modelName,
                contents: `Translate each segment's text into target language codes [${sanitizedLangs.join(", ")}]. Preserve speaker tone, gender pronouns, and age-appropriate honorifics/register (polite elder forms for senior, youthful tone for child/teen).\n\nSegments JSON:\n${JSON.stringify(compactInput)}`,
                config: {
                  httpOptions: { timeout: 45000 },
                  systemInstruction:
                    "You are an expert dialogue translator. Return pure standard Unicode for every target language. NEVER output Thai script (U+0E00–U+0E7F) inside Khmer translations (km).",
                  thinkingConfig: {
                    thinkingLevel: resolveSafeThinkingLevel(
                      modelName,
                      engine === "flash-lite" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW
                    ),
                  },
                  responseMimeType: "application/json",
                  responseSchema: schema,
                },
              }),
            2,
            450,
            true
          );

        let resp;
        try {
          resp = await invoke(segTrPrimary);
        } catch (err) {
          if (isAuthKeyError(err)) throw err;
          resp = await invoke(segTrBackup);
        }
        const rawList = parseJsonArrayResilient<{
          id?: string;
          translations?: Array<{ code?: string; translatedText?: string }>;
        }>(resp.text || "[]");
        const bySegmentId: Record<string, Record<string, string>> = {};
        for (const entry of rawList) {
          const segId = String(entry.id || "");
          if (!segId) continue;
          const map: Record<string, string> = {};
          for (const t of entry.translations || []) {
            const code = String(t.code || "").trim();
            let txt = String(t.translatedText || "").trim();
            if (!code || !txt) continue;
            if (code === "km") txt = await enforcePureKhmerViaGemini(txt);
            else if (code === "th") txt = txt.replace(/[\u1780-\u17FF]+/g, "").trim();
            map[code] = txt;
          }
          bySegmentId[segId] = map;
        }
        return res.json({ translationsBySegment: bySegmentId, engineUsed: "gemini" });
      } catch (gemErr) {
        if (engine !== "gemini" && isQuotaOrUnavailableError(gemErr)) {
          return res.json(await runKeylessSegments());
        }
        throw gemErr;
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  // Social-Video-Downloader API routes (TikTok, Douyin, Bilibili, Kuaishou, YouTube, ShortDrama)
  app.post("/api/ai/branded-thumbnail", (req, res) => {
    void handleAiThumbnail(req, res);
  });
  app.post("/api/translate", (req, res) => {
    void handleSocialTranslateRequest(req, res);
  });
  app.use(async (req, res, next) => {
    if (req.url && req.url.startsWith("/api/")) {
      try {
        const handled = await handleSocialDownloaderApiRequest(req, res);
        if (handled) return;
      } catch (err) {
        next(err);
        return;
      }
    }
    next();
  });

  // Never let unmatched /api routes or Express body-parser errors return HTML <!doctype ...>
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api")) {
        if (res.headersSent) return;
        const errObj = err as { status?: number; statusCode?: number };
        const status = Number(errObj?.status || errObj?.statusCode || 500);
        const message =
          err instanceof Error ? err.message : "Internal API error";
        res
          .status(status >= 400 && status < 600 ? status : 500)
          .json({ error: message });
        return;
      }
      next(err);
    }
  );

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        allowedHosts: true,
        ws: {
          server: httpServer,
          path: "/__vite_ws",
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const wss = new WebSocketServer({ noServer: true });
  const wsTranscribeWss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname === "/api/live-listen") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
        return;
      }
      if (url.pathname === "/ws/transcribe") {
        wsTranscribeWss.handleUpgrade(req, socket, head, (ws) => {
          wsTranscribeWss.emit("connection", ws, req);
        });
        return;
      }
      if (url.pathname.startsWith("/__vite_ws")) {
        return;
      }
    } catch {
      // ignore malformed URL
    }
    socket.destroy();
  });

  wsTranscribeWss.on("connection", async (clientWs, req) => {
    const sendMsg = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };
    if (!getGeminiApiKey()) {
      sendMsg({ type: "error", message: MISSING_GEMINI_KEY_ERROR });
      clientWs.close();
      return;
    }
    const reqUrl = new URL(req.url ?? "/ws/transcribe", "http://localhost");
    const langParam = reqUrl.searchParams.get("lang") ?? "km";
    const sourceLangParam = normalizeSourceSttLanguage(
      reqUrl.searchParams.get("sourceLang") || (langParam === "km" ? "km" : "auto")
    );
    const translateToKm =
      reqUrl.searchParams.get("translateToKm") === "1" || langParam === "translate-km";
    let session: Awaited<ReturnType<ReturnType<typeof getLiveAi>["live"]["connect"]>> | null = null;
    let closed = false;

    const connectSession = async (languageCodes: string[]) =>
      getLiveAi().live.connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: { languageCodes },
        },
        callbacks: {
          onopen: () => {
            if (!closed) sendMsg({ type: "ready" });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              const rawInterim = content.interimInputTranscription.text;
              const safeInterim =
                sourceLangParam === "km"
                  ? stripStrayThaiFromKhmer(rawInterim)
                  : rawInterim.trim();
              if (safeInterim) sendMsg({ type: "interim", text: safeInterim });
            }
            if (content?.inputTranscription?.text) {
              const rawFinal = content.inputTranscription.text.trim();
              if (!rawFinal) return;
              const detected =
                sourceLangParam !== "auto"
                  ? sourceLangParam
                  : detectTextLanguageHint(rawFinal);
              const cleanOrig =
                detected === "km" ? stripStrayThaiFromKhmer(rawFinal) : rawFinal;
              if (!cleanOrig) return;

              if (translateToKm && detected !== "km") {
                const finishKm = async () => {
                  try {
                    const tr = await translateLivePhraseToKhmer(cleanOrig, "palace");
                    const cleanKm = stripStrayThaiFromKhmer(tr.khmerText) || "";
                    if (cleanKm && cleanKm !== cleanOrig) return cleanKm;
                  } catch {
                    // fallback to keyless translation below
                  }
                  const fallback = await translateSingleKeyless(cleanOrig, detected, "km");
                  return stripStrayThaiFromKhmer(fallback) || cleanOrig;
                };
                void finishKm()
                  .then((cleanKm) => {
                    if (!closed) {
                      sendMsg({
                        type: "final",
                        text: cleanKm,
                        originalText: cleanOrig,
                        detectedLanguage: detected,
                      });
                    }
                  })
                  .catch(() => {
                    if (!closed) {
                      sendMsg({
                        type: "final",
                        text: cleanOrig,
                        originalText: cleanOrig,
                        detectedLanguage: detected,
                      });
                    }
                  });
              } else {
                sendMsg({
                  type: "final",
                  text: cleanOrig,
                  originalText: cleanOrig,
                  detectedLanguage: detected,
                });
              }
            }
          },
          onerror: (err) => {
            if (!closed) {
              sendMsg({
                type: "error",
                message: err instanceof Error ? err.message : "Gemini Live stream error",
              });
            }
          },
          onclose: () => {
            if (!closed) {
              sendMsg({ type: "closed" });
              clientWs.close();
            }
          },
        },
      });

    try {
      const wsCodeMap: Record<string, string[]> = {
        zh: ["cmn-Hans-CN", "zh-CN"],
        km: ["km-KH"],
        en: ["en-US"],
        th: ["th-TH"],
        vi: ["vi-VN"],
        ja: ["ja-JP"],
        ko: ["ko-KR"],
      };
      const preferredCodes = wsCodeMap[sourceLangParam] || [];
      try {
        session = await connectSession(preferredCodes);
      } catch {
        session = await connectSession([]);
      }
      if (closed) {
        session.close();
        return;
      }
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      sendMsg({ type: "error", message: formatted.message });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (closed || !session) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; data?: string; audio?: string };
        const audioData = msg.data || msg.audio;
        if (msg.type === "audio" && audioData) {
          session.sendRealtimeInput({
            audio: { data: audioData, mimeType: "audio/pcm;rate=16000" },
          });
        }
      } catch {
        // ignore invalid frames
      }
    });

    clientWs.on("close", () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore
      }
      session = null;
    });
  });

  const translateLivePhraseToKhmer = async (
    text: string,
    genre: string
  ): Promise<{ khmerText: string; emotion: string }> => {
    const clean = text.trim();
    if (!clean) return { khmerText: "", emotion: "natural" };
    try {
      const resp = await getAi().models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: clean,
        config: {
          httpOptions: { timeout: 15000 },
          systemInstruction: `Translate this spoken drama phrase into concise natural spoken Cambodian Khmer dubbing dialogue (${getDramaGenrePrompt(
            genre
          )}). Return JSON { "km": string, "m": "natural"|"happy_laugh"|"sad_tearful"|"angry_intense"|"surprised_gasp" }.`,
          thinkingConfig: {
            thinkingLevel: resolveSafeThinkingLevel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL),
          },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              km: { type: Type.STRING },
              m: { type: Type.STRING },
            },
            required: ["km", "m"],
          },
        },
      });
      const parsed = JSON.parse(resp.text || "{}") as { km?: string; m?: string };
      return {
        khmerText: String(parsed.km || clean).trim(),
        emotion: EMOTION_DIRECTIONS[String(parsed.m || "")] ? String(parsed.m) : "natural",
      };
    } catch {
      return { khmerText: clean, emotion: "natural" };
    }
  };

  wss.on("connection", async (clientWs, req) => {
    const sendWs = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!getGeminiApiKey()) {
      sendWs({
        type: "error",
        message: MISSING_GEMINI_KEY_ERROR,
      });
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url || "/api/live-listen", "http://localhost");
    const profile = String(reqUrl.searchParams.get("profile") || "smart_auto");
    const genre = String(reqUrl.searchParams.get("genre") || "palace");
    let monitorAudio = reqUrl.searchParams.get("monitorAudio") === "true";
    let allowTranslation = reqUrl.searchParams.get("allowTranslation") !== "false";

    type LiveSpec = {
      model: "gemini-4-live" | "gemini-4-live-translate" | "gemini-3.5-transcribe-live";
      routeLabel: string;
      config: Record<string, unknown>;
    };

    const buildLiveSpec = (targetProfile: string): LiveSpec => {
      if (!allowTranslation) {
        return {
          model: "gemini-3.5-transcribe-live",
          routeLabel: "Gemini 3.5 Transcribe Live · ហាមបកប្រែ",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: [],
            },
          },
        };
      }
      switch (targetProfile) {
        case "gemini_3_5_transcribe_live":
          return {
            model: "gemini-3.5-transcribe-live",
            routeLabel: "Gemini 3.5 Transcribe Live",
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: [],
              },
            },
          };
        case "gemini_4_live_translate":
        case "gemini_3_5_live_translate":
          return {
            model: "gemini-4-live-translate",
            routeLabel:
              targetProfile === "gemini_3_5_live_translate"
                ? "Gemini 3.5 Live Translate"
                : "Gemini 4 Live Translate",
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              translationConfig: {
                targetLanguageCode: "km",
                echoTargetLanguage: false,
              },
            },
          };
        case "gemini_3_8_live_thinking":
          return {
            model: "gemini-4-live",
            routeLabel: "Gemini 3.8 Live Extended Thinking",
            config: {
              responseModalities: [Modality.AUDIO],
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction: `You are a Khmer drama live listening & dubbing assistant (${getDramaGenrePrompt(
                genre
              )}). Listen carefully and respond briefly with natural spoken Cambodian Khmer dubbing translation.`,
            },
          };
        case "gemini_4_live":
        case "gemini_3_8_live":
        case "gemini_3_flash_live":
          return {
            model: "gemini-4-live",
            routeLabel:
              targetProfile === "gemini_3_flash_live"
                ? "Gemini 3 Flash Live"
                : targetProfile === "gemini_3_8_live"
                ? "Gemini 3.8 Live"
                : "Gemini 4 Live",
            config: {
              responseModalities: [Modality.AUDIO],
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction: `Listen to incoming speech and translate each phrase concisely into natural spoken Cambodian Khmer dubbing (${getDramaGenrePrompt(
                genre
              )}).`,
            },
          };
        case "smart_auto":
        default:
          return monitorAudio
            ? {
                model: "gemini-4-live-translate",
                routeLabel: "Smart Auto · Gemini 4 Live Translate",
                config: {
                  responseModalities: [Modality.AUDIO],
                  inputAudioTranscription: {},
                  outputAudioTranscription: {},
                  translationConfig: {
                    targetLanguageCode: "km",
                    echoTargetLanguage: false,
                  },
                },
              }
            : {
                model: "gemini-3.5-transcribe-live",
                routeLabel: "Smart Auto · Gemini 3.5 Transcribe Live",
                config: {
                  responseModalities: [Modality.TEXT],
                  inputAudioTranscription: {
                    languageCodes: [],
                  },
                },
              };
      }
    };

    let activeSession: Awaited<ReturnType<ReturnType<typeof getLiveAi>["live"]["connect"]>> | null = null;
    let isDisposed = false;
    let pendingInputText = "";
    let pendingOutputText = "";
    let phraseTimer: ReturnType<typeof setTimeout> | null = null;
    let phraseStartMs = Date.now();
    let activeSpec = buildLiveSpec(profile);

    const commitBufferedPhrase = async () => {
      if (phraseTimer) {
        clearTimeout(phraseTimer);
        phraseTimer = null;
      }
      const orig = pendingInputText.trim();
      const out = pendingOutputText.trim();
      pendingInputText = "";
      pendingOutputText = "";
      if (!orig && !out) return;

      const durSec = Math.max(1.2, Math.min(12, (Date.now() - phraseStartMs) / 1000));
      phraseStartMs = Date.now();

      if (!allowTranslation) {
        sendWs({
          type: "cue_final",
          originalText: orig || out,
          khmerText: "",
          durationSec: Number(durSec.toFixed(2)),
          resolvedModel: activeSpec.model,
        });
        return;
      }

      if (out) {
        sendWs({
          type: "cue_final",
          originalText: orig || out,
          khmerText: out,
          durationSec: Number(durSec.toFixed(2)),
          resolvedModel: activeSpec.model,
        });
        return;
      }

      const translated = await translateLivePhraseToKhmer(orig, genre);
      sendWs({
        type: "cue_final",
        originalText: orig,
        khmerText: translated.khmerText || orig,
        emotion: translated.emotion,
        durationSec: Number(durSec.toFixed(2)),
        resolvedModel: activeSpec.model,
      });
    };

    const schedulePhraseCommit = () => {
      if (phraseTimer) clearTimeout(phraseTimer);
      phraseTimer = setTimeout(() => {
        void commitBufferedPhrase();
      }, 1450);
    };

    const connectLive = async (spec: LiveSpec) => {
      return getLiveAi().live.connect({
        model: spec.model,
        config: spec.config,
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isDisposed) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              if (!pendingInputText) phraseStartMs = Date.now();
              sendWs({
                type: "interim",
                text: `${pendingInputText} ${content.interimInputTranscription.text}`.trim(),
              });
            }
            if (content?.inputTranscription?.text) {
              if (!pendingInputText) phraseStartMs = Date.now();
              pendingInputText = `${pendingInputText} ${content.inputTranscription.text}`.trim();
              sendWs({
                type: "transcript",
                text: pendingInputText,
              });
              schedulePhraseCommit();
            }
            if (content?.outputTranscription?.text && allowTranslation) {
              pendingOutputText = `${pendingOutputText} ${content.outputTranscription.text}`.trim();
              sendWs({
                type: "output_transcript",
                text: pendingOutputText,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data && monitorAudio && allowTranslation) {
                sendWs({ type: "audio", data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              sendWs({ type: "interrupted" });
            }
            const status = content?.interactionStatus;
            if (status === InteractionStatus.IN_PROGRESS || status === InteractionStatus.IDLE) {
              sendWs({
                type: "interaction_status",
                status: status === InteractionStatus.IN_PROGRESS ? "IN_PROGRESS" : "IDLE",
              });
            }
            if (
              content?.turnComplete &&
              (pendingInputText || (allowTranslation && pendingOutputText))
            ) {
              if (
                !status ||
                status === InteractionStatus.IDLE
              ) {
                void commitBufferedPhrase();
              }
            }
          },
          onerror: (errEvent) => {
            if (isDisposed) return;
            const msg =
              errEvent instanceof Error
                ? errEvent.message
                : (errEvent as { message?: string })?.message || "Gemini Live stream error.";
            sendWs({ type: "error", message: msg });
          },
          onclose: () => {
            if (!isDisposed) {
              void commitBufferedPhrase();
            }
          },
        },
      });
    };

    try {
      try {
        activeSession = await connectLive(activeSpec);
      } catch (primaryErr) {
        if (
          (profile === "smart_auto" || !allowTranslation) &&
          activeSpec.model !== "gemini-4-live"
        ) {
          activeSpec = {
            model: "gemini-4-live",
            routeLabel: allowTranslation
              ? "Smart Auto · Gemini 4 Live"
              : "Gemini 4 Live · ហាមបកប្រែ",
            config: allowTranslation
              ? {
                  responseModalities: [Modality.AUDIO],
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  inputAudioTranscription: {},
                  outputAudioTranscription: {},
                  systemInstruction: `Listen to incoming speech and translate each phrase concisely into natural spoken Cambodian Khmer dubbing (${getDramaGenrePrompt(
                    genre
                  )}).`,
                }
              : {
                  responseModalities: [Modality.TEXT],
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  inputAudioTranscription: {},
                  systemInstruction:
                    "Listen and transcribe spoken dialogue accurately in the original language only. Do NOT translate into Khmer.",
                },
          };
          activeSession = await connectLive(activeSpec);
        } else {
          throw primaryErr;
        }
      }

      if (isDisposed) {
        activeSession.close();
        return;
      }

      sendWs({
        type: "ready",
        profile,
        resolvedModel: activeSpec.model,
        routeLabel: activeSpec.routeLabel,
      });
    } catch (err) {
      const formatted = parseFriendlyApiError(err);
      sendWs({ type: "error", message: formatted.message });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (isDisposed || !activeSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          monitorAudio?: boolean;
          allowTranslation?: boolean;
        };
        if (msg.type === "audio" && msg.audio) {
          activeSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "config") {
          if (typeof msg.monitorAudio === "boolean") {
            monitorAudio = msg.monitorAudio;
          }
          if (typeof msg.allowTranslation === "boolean") {
            allowTranslation = msg.allowTranslation;
            if (!allowTranslation) {
              pendingOutputText = "";
            }
          }
        } else if (msg.type === "flush") {
          void commitBufferedPhrase();
        }
      } catch {
        // ignore invalid client frames
      }
    });

    clientWs.on("close", () => {
      isDisposed = true;
      if (phraseTimer) {
        clearTimeout(phraseTimer);
        phraseTimer = null;
      }
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // ignore
        }
        activeSession = null;
      }
    });
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`ApsaraDub 8K Studio running on http://0.0.0.0:${PORT}`);
    // Automatically pull & connect standalone voxcpm2-khmer-tts from chomroeun123/voxcpm2-khmer-tts-.git
    void syncVoxCpm2KhmerRepo(false)
      .then((status) => {
        console.log(
          `[VoxCPM2] Auto-synced ${status.repoSlug} (${status.syncMethod}${
            status.commitSha ? ` @ ${status.commitSha}` : ""
          }, ${status.syncedFiles.length} files)`
        );
      })
      .catch((err) => {
        console.warn(
          "[VoxCPM2] Background auto-sync skipped:",
          err instanceof Error ? err.message : String(err)
        );
      });
  });
}

createApp();
