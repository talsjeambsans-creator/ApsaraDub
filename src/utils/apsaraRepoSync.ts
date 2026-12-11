import type {
  ApsaraVoice,
  PrebuiltGeminiVoice,
  PresetKey,
  VoicePreset,
} from "../data/apsaraCatalog.ts";

export const APSARA_REPO_URL =
  "https://github.com/teyvote-cloud/Khmer-Text-to-Speech.git";
export const APSARA_REPO_SLUG = "teyvote-cloud/Khmer-Text-to-Speech";
export const APSARA_PRIMARY_RAW_BASE =
  "https://raw.githubusercontent.com/teyvote-cloud/Khmer-Text-to-Speech/main";
export const APSARA_LEGACY_SAMPLES_RAW_BASE =
  "https://raw.githubusercontent.com/teyvote-cloud/ApsaraVox-Studio/main";

export const APSARA_MANIFEST_PATHS = {
  voicesManifest: "public/assets/aistudio/voices-manifest_0c1e0dff.json",
  voicePresets: "public/assets/aistudio/voice_presets_d9d76a60.json",
  sampleStoryboard: "public/assets/aistudio/sample_storyboard_e156eaf0.json",
} as const;

export interface RemoteManifestVoice {
  id?: string | number;
  name?: string;
  language?: string;
  gender?: string;
  category?: string;
  format?: string;
  filePath?: string;
  sampleUrl?: string;
  refText?: string;
  recommendedPreset?: string;
}

export interface RemoteVoicePresetEntry {
  style?: string;
  cfg_value?: number;
  inference_timesteps?: number;
  sentence_pause_ms?: number;
}

export interface SyncedManifestResponse {
  synced: boolean;
  repo?: string;
  repoSlug?: string;
  rawBaseUrl?: string;
  voiceCount?: number;
  totalCatalogVoices?: number;
  syncedAt?: string;
  voicesManifest?: {
    voices?: RemoteManifestVoice[];
  };
  voicePresets?: Record<string, RemoteVoicePresetEntry>;
  error?: string;
}

export function sanitizeApsaraAssetFilename(filename: string): string {
  const withoutQuery = String(filename || "").split("?")[0].trim();
  const base = withoutQuery.split(/[\\/]/).pop() || "";
  if (!base || base === "." || base === "..") {
    throw new Error("Invalid ApsaraVox asset filename.");
  }
  return base;
}

/**
 * Primary asset source is teyvote-cloud/Khmer-Text-to-Speech (which hosts the 23 base
 * aistudio voices, manifests, and presets). Custom drama samples/*.wav fall back to the
 * legacy ApsaraVox-Studio assets branch if not present in Khmer-Text-to-Speech.
 */
export function buildApsaraAssetCandidateUrls(
  subFolder: "aistudio" | "samples",
  filename: string
): string[] {
  const safeName = sanitizeApsaraAssetFilename(filename);
  const encoded = encodeURIComponent(safeName);
  const primary = `${APSARA_PRIMARY_RAW_BASE}/public/assets/${subFolder}/${encoded}`;
  const legacy = `${APSARA_LEGACY_SAMPLES_RAW_BASE}/public/assets/${subFolder}/${encoded}`;
  return [primary, legacy];
}

export function buildManifestCandidateUrls(
  relativePath: string
): string[] {
  const clean = relativePath.replace(/^\/+/, "");
  return [
    `${APSARA_PRIMARY_RAW_BASE}/${clean}`,
    `${APSARA_LEGACY_SAMPLES_RAW_BASE}/${clean}`,
  ];
}

export function pickGeminiPrebuiltVoice(
  gender?: string,
  preset?: string
): PrebuiltGeminiVoice {
  if (gender === "male") {
    if (preset === "short_reel") return "Puck";
    if (preset === "news_anchor") return "Fenrir";
    return "Charon";
  }
  if (preset === "storyteller" || preset === "short_reel") return "Zephyr";
  return "Kore";
}

export function validateLocalVoxBridgeUrl(raw?: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host === "127.0.0.1" || host === "localhost" || host === "::1") {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function mergeSyncedVoicesWithCatalog(
  baseCatalog: ApsaraVoice[],
  remoteVoices: RemoteManifestVoice[]
): {
  voices: ApsaraVoice[];
  updatedCount: number;
  addedCount: number;
} {
  if (!Array.isArray(remoteVoices) || remoteVoices.length === 0) {
    return { voices: baseCatalog, updatedCount: 0, addedCount: 0 };
  }

  const byId = new Map<string, RemoteManifestVoice>();
  const byName = new Map<string, RemoteManifestVoice>();
  for (const rv of remoteVoices) {
    if (rv?.id !== undefined && rv.id !== null) {
      byId.set(String(rv.id), rv);
    }
    if (typeof rv?.name === "string" && rv.name.trim()) {
      byName.set(rv.name.trim().toLowerCase(), rv);
    }
  }

  const matchedKeys = new Set<RemoteManifestVoice>();
  let updatedCount = 0;

  const nextVoices = baseCatalog.map((voice) => {
    if (voice.isCustomClone) return voice;
    const match =
      byId.get(String(voice.id)) ||
      byName.get(voice.name.trim().toLowerCase());
    if (!match) return voice;

    matchedKeys.add(match);
    const nextRefText =
      typeof match.refText === "string" && match.refText.trim()
        ? match.refText.trim()
        : voice.refText;
    const nextFormat: "mp3" | "wav" =
      match.format === "wav" || match.format === "mp3"
        ? match.format
        : voice.format;
    const nextGender: "female" | "male" =
      match.gender === "male" || match.gender === "female"
        ? match.gender
        : voice.gender;
    const nextLanguage: ApsaraVoice["language"] =
      match.language === "English" ||
      match.language === "Chinese" ||
      match.language === "Khmer"
        ? match.language
        : voice.language;
    const nextFilePath =
      typeof match.filePath === "string" && match.filePath.trim()
        ? match.filePath.trim()
        : voice.filePath;
    const nextSampleUrl =
      typeof match.sampleUrl === "string" && match.sampleUrl.trim().startsWith("/")
        ? match.sampleUrl.trim()
        : voice.sampleUrl;

    if (
      nextRefText !== voice.refText ||
      nextFormat !== voice.format ||
      nextGender !== voice.gender ||
      nextLanguage !== voice.language ||
      nextFilePath !== voice.filePath ||
      nextSampleUrl !== voice.sampleUrl
    ) {
      updatedCount++;
      return {
        ...voice,
        refText: nextRefText,
        format: nextFormat,
        gender: nextGender,
        language: nextLanguage,
        filePath: nextFilePath,
        sampleUrl: nextSampleUrl,
        category:
          typeof match.category === "string" && match.category.trim()
            ? match.category.trim()
            : voice.category,
      };
    }
    return voice;
  });

  let addedCount = 0;
  for (const rv of remoteVoices) {
    if (matchedKeys.has(rv)) continue;
    const name = typeof rv?.name === "string" ? rv.name.trim() : "";
    if (!name) continue;
    const id =
      rv.id !== undefined && rv.id !== null && String(rv.id).trim()
        ? String(rv.id).trim()
        : `gh_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const format: "mp3" | "wav" = rv.format === "wav" ? "wav" : "mp3";
    const filePath =
      typeof rv.filePath === "string" && rv.filePath.trim()
        ? rv.filePath.trim()
        : `${name}.${format}`;
    const gender: "female" | "male" = rv.gender === "male" ? "male" : "female";
    const preset: PresetKey =
      rv.recommendedPreset === "news_anchor" ||
      rv.recommendedPreset === "short_reel" ||
      rv.recommendedPreset === "teacher" ||
      rv.recommendedPreset === "singing"
        ? rv.recommendedPreset
        : "storyteller";

    addedCount++;
    nextVoices.push({
      id,
      name,
      language:
        rv.language === "English" || rv.language === "Chinese"
          ? rv.language
          : "Khmer",
      gender,
      category:
        typeof rv.category === "string" && rv.category.trim()
          ? rv.category.trim()
          : "Standard",
      format,
      filePath,
      sampleUrl:
        typeof rv.sampleUrl === "string" && rv.sampleUrl.trim()
          ? rv.sampleUrl.trim()
          : `/assets/aistudio/${encodeURIComponent(filePath)}`,
      refText:
        typeof rv.refText === "string" && rv.refText.trim()
          ? rv.refText.trim()
          : "",
      recommendedPreset: preset,
      khmerRole: `តួអង្គ ${name} (ApsaraVox GitHub)`,
      conversationalPersona: `Natural ${gender} ApsaraVox speaker (${name})`,
      conversationalSample:
        typeof rv.refText === "string" && rv.refText.trim()
          ? rv.refText.trim()
          : `សួស្តី នេះជាសំឡេង ${name} ពី ApsaraVox ។`,
      prebuiltVoice: pickGeminiPrebuiltVoice(gender, preset),
      ageGroup: "adult",
      origin: "apsara",
    });
  }

  return {
    voices: nextVoices,
    updatedCount,
    addedCount,
  };
}

export function mergeSyncedVoicePresets(
  basePresets: Record<PresetKey, VoicePreset>,
  remotePresets?: Record<string, RemoteVoicePresetEntry>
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
