export type GeminiStudioModel = "gemini-3.5-flash-lite" | "gemini-4-hydrogen";

export const GEMINI_FLASH_LITE_MODEL: GeminiStudioModel = "gemini-3.5-flash-lite";
export const GEMINI_HYDROGEN_MODEL: GeminiStudioModel = "gemini-4-hydrogen";
export const GEMINI_TRANSCRIBE_MODEL = "gemini-3.5-transcribe" as const;

export const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;

export function isDailyQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /GenerateRequestsPerDay|PerDay|quotaValue":"10"|quotaValue":"20"|retryDelay":"[0-9]{4,}s/i.test(
    msg
  );
}

export function isAuthKeyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /API_KEY_INVALID|PERMISSION_DENIED|API key not valid|GEMINI_API_KEY is missing/i.test(
    msg
  );
}

export function isQuotaOrUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|RESOURCE_EXHAUSTED|quota|503|UNAVAILABLE|ZeroGPU|high demand|504|DEADLINE_EXCEEDED|Deadline expired|timeout|timed out|not configured/i.test(
    msg
  );
}

export function extractQuotaModelName(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : String(err);
  const jsonModelMatch =
    msg.match(/"model"\s*:\s*"([a-z0-9._-]+)"/i) ||
    msg.match(/\\"model\\"\s*:\s*\\"([a-z0-9._-]+)\\"/i) ||
    msg.match(/model:\s*([a-z0-9._-]+)/i);
  return jsonModelMatch?.[1] ? jsonModelMatch[1].trim() : null;
}

export class ModelQuotaTracker {
  private readonly cooldownUntilMs = new Map<string, number>();

  constructor(private readonly defaultCooldownMs = DEFAULT_QUOTA_COOLDOWN_MS) {}

  markDailyQuotaExhausted(
    attemptedModel: string,
    err?: unknown,
    nowMs = Date.now(),
    cooldownMs = this.defaultCooldownMs
  ): void {
    const until = nowMs + Math.max(1000, cooldownMs);
    if (attemptedModel) {
      this.cooldownUntilMs.set(attemptedModel, until);
    }
    const reportedModel = err ? extractQuotaModelName(err) : null;
    if (reportedModel) {
      this.cooldownUntilMs.set(reportedModel, until);
    }
  }

  isCoolingDown(model: string, nowMs = Date.now()): boolean {
    const until = this.cooldownUntilMs.get(model);
    if (!until) return false;
    if (nowMs >= until) {
      this.cooldownUntilMs.delete(model);
      return false;
    }
    return true;
  }

  clear(model?: string): void {
    if (model) {
      this.cooldownUntilMs.delete(model);
    } else {
      this.cooldownUntilMs.clear();
    }
  }
}

export interface StudioFileModelRoute {
  profile: string;
  primaryModel: GeminiStudioModel;
  backupModel: GeminiStudioModel;
  useTranscribePrepass: boolean;
  preferredThinkingLevel: "MINIMAL" | "LOW" | "MEDIUM";
  allGeminiModelsCoolingDown: boolean;
}

export function resolveStudioFileModelRoute(params: {
  modelProfileRaw?: unknown;
  speedModeRaw?: unknown;
  tracker?: ModelQuotaTracker;
  nowMs?: number;
}): StudioFileModelRoute {
  const profile = String(params.modelProfileRaw || "smart_auto");
  const speedMode = String(params.speedModeRaw || "lightning");
  const isAccurate = speedMode === "accurate";
  const nowMs = params.nowMs ?? Date.now();

  let primaryModel: GeminiStudioModel = isAccurate
    ? GEMINI_HYDROGEN_MODEL
    : GEMINI_FLASH_LITE_MODEL;
  let backupModel: GeminiStudioModel = isAccurate
    ? GEMINI_FLASH_LITE_MODEL
    : GEMINI_HYDROGEN_MODEL;
  let useTranscribePrepass = false;
  let preferredThinkingLevel: "MINIMAL" | "LOW" | "MEDIUM" =
    primaryModel === GEMINI_FLASH_LITE_MODEL ? "MINIMAL" : "LOW";

  switch (profile) {
    case "gemini_3_5_transcribe_live":
      useTranscribePrepass = true;
      primaryModel = isAccurate ? GEMINI_HYDROGEN_MODEL : GEMINI_FLASH_LITE_MODEL;
      backupModel = isAccurate ? GEMINI_FLASH_LITE_MODEL : GEMINI_HYDROGEN_MODEL;
      break;
    case "gemini_3_8_live_thinking":
      primaryModel = GEMINI_HYDROGEN_MODEL;
      backupModel = GEMINI_FLASH_LITE_MODEL;
      preferredThinkingLevel = "MEDIUM";
      break;
    case "gemini_4_live":
    case "gemini_4_live_translate":
    case "gemini_3_8_live":
      primaryModel = GEMINI_HYDROGEN_MODEL;
      backupModel = GEMINI_FLASH_LITE_MODEL;
      preferredThinkingLevel = "LOW";
      break;
    case "gemini_3_flash_live":
    case "gemini_3_5_live_translate":
      primaryModel = GEMINI_FLASH_LITE_MODEL;
      backupModel = GEMINI_HYDROGEN_MODEL;
      preferredThinkingLevel = "MINIMAL";
      break;
    case "smart_auto":
    default:
      break;
  }

  const primaryCooling = params.tracker?.isCoolingDown(primaryModel, nowMs) ?? false;
  const backupCooling = params.tracker?.isCoolingDown(backupModel, nowMs) ?? false;

  if (useTranscribePrepass && params.tracker?.isCoolingDown(GEMINI_TRANSCRIBE_MODEL, nowMs)) {
    useTranscribePrepass = false;
  }

  if (primaryCooling && !backupCooling) {
    const prevPrimary = primaryModel;
    primaryModel = backupModel;
    backupModel = prevPrimary;
    if (primaryModel === GEMINI_FLASH_LITE_MODEL) {
      preferredThinkingLevel = "MINIMAL";
    }
  }

  return {
    profile,
    primaryModel,
    backupModel,
    useTranscribePrepass,
    preferredThinkingLevel,
    allGeminiModelsCoolingDown: primaryCooling && backupCooling,
  };
}

export interface ExecuteFallbackOptions<T> {
  primaryModel: GeminiStudioModel;
  backupModel: GeminiStudioModel;
  tracker?: ModelQuotaTracker;
  nowMs?: () => number;
  isAborted?: () => boolean;
  canRetryAfterPrimaryError?: () => boolean;
  canFallbackKeylessAfterBackupError?: () => boolean;
  invokeModel: (model: GeminiStudioModel) => Promise<T>;
  runKeylessFallback?: (causeErr?: unknown) => Promise<T>;
  onSwitchModel?: (
    fromModel: GeminiStudioModel,
    toModel: GeminiStudioModel,
    err: unknown
  ) => void;
  onFallbackKeyless?: (lastModel: GeminiStudioModel, err: unknown) => void;
}

export async function executeWithModelAndKeylessFallback<T>(
  opts: ExecuteFallbackOptions<T>
): Promise<{ result: T; modelUsed: string; usedKeylessFallback: boolean }> {
  const now = opts.nowMs ? opts.nowMs() : Date.now();
  const primaryCooling = opts.tracker?.isCoolingDown(opts.primaryModel, now) ?? false;
  const backupCooling = opts.tracker?.isCoolingDown(opts.backupModel, now) ?? false;

  if (primaryCooling && backupCooling && opts.runKeylessFallback) {
    const keylessResult = await opts.runKeylessFallback(
      new Error("All configured Gemini models are temporarily in quota cooldown.")
    );
    return {
      result: keylessResult,
      modelUsed: "keyless-fallback",
      usedKeylessFallback: true,
    };
  }

  const orderedModels: GeminiStudioModel[] =
    primaryCooling && !backupCooling
      ? [opts.backupModel, opts.primaryModel]
      : [opts.primaryModel, opts.backupModel];
  const uniqueModels = Array.from(new Set(orderedModels));

  let lastErr: unknown;
  for (let i = 0; i < uniqueModels.length; i++) {
    const model = uniqueModels[i];
    if (opts.isAborted?.()) {
      throw lastErr instanceof Error ? lastErr : new Error("Aborted");
    }
    try {
      const result = await opts.invokeModel(model);
      return { result, modelUsed: model, usedKeylessFallback: false };
    } catch (err) {
      lastErr = err;
      if (opts.isAborted?.() || isAuthKeyError(err)) {
        throw err;
      }
      if (isDailyQuotaError(err)) {
        opts.tracker?.markDailyQuotaExhausted(
          model,
          err,
          opts.nowMs ? opts.nowMs() : Date.now()
        );
      }

      const hasNextModel = i + 1 < uniqueModels.length;
      if (hasNextModel && (opts.canRetryAfterPrimaryError?.() ?? true)) {
        opts.onSwitchModel?.(model, uniqueModels[i + 1], err);
        continue;
      }

      if (
        opts.runKeylessFallback &&
        isQuotaOrUnavailableError(err) &&
        (opts.canFallbackKeylessAfterBackupError?.() ?? true)
      ) {
        opts.onFallbackKeyless?.(model, err);
        const keylessResult = await opts.runKeylessFallback(err);
        return {
          result: keylessResult,
          modelUsed: "keyless-fallback",
          usedKeylessFallback: true,
        };
      }

      throw err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Model execution failed.");
}
