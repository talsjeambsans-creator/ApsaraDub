import type { DramaCue } from "../types/drama";

const SPEAKABLE_RE = /[\p{L}\p{N}]/u;
const KHMER_SCRIPT_RE = /[\u1780-\u17D2]/;

export function hasSpeakableText(text?: string | null): boolean {
  return SPEAKABLE_RE.test(String(text || ""));
}

/**
 * Picks the clearest speakable line for a cue, falling back to original text
 * if khmerText is blank or punctuation-only (e.g. "...").
 */
export function resolveCueTextToSpeak(
  cue: Pick<DramaCue, "khmerText" | "chineseText">
): string {
  const kh = (cue.khmerText || "").trim();
  if (hasSpeakableText(kh)) return kh;
  const zh = (cue.chineseText || "").trim();
  if (hasSpeakableText(zh)) return zh;
  return "";
}

/**
 * True when a cue has original text containing letters/numbers but still has
 * no Cambodian Khmer script letters yet.
 */
export function cueNeedsKhmerTranslation(
  cue: Pick<DramaCue, "khmerText" | "chineseText">
): boolean {
  const zh = (cue.chineseText || "").trim();
  if (!hasSpeakableText(zh)) return false;
  const kh = (cue.khmerText || "").trim();
  if (!hasSpeakableText(kh)) return true;
  if (!KHMER_SCRIPT_RE.test(kh) && kh === zh) return true;
  return !KHMER_SCRIPT_RE.test(kh);
}

/**
 * Validates that a cue with speakable text holds real, non-placeholder dub audio.
 */
export function isValidSynthesizedCue(
  cue: Pick<
    DramaCue,
    "khmerText" | "chineseText" | "dubAudioUrl" | "dubAudioBase64" | "dubEngineUsed"
  >
): boolean {
  const speakable = resolveCueTextToSpeak(cue);
  if (!speakable) return true;
  if (!cue.dubAudioUrl || !cue.dubAudioBase64) return false;
  if (cue.dubAudioBase64.length < 240) return false;
  if (cue.dubEngineUsed === "apsaravox-23-pause") return false;
  return true;
}

/**
 * Computes which cues still require voice synthesis without skipping invalid or
 * placeholder-silent entries.
 */
export function collectPendingSynthesisCues(
  sourceCues: DramaCue[],
  buildSignature: (cue: DramaCue) => string,
  forceAll = false
): DramaCue[] {
  if (forceAll) return sourceCues;
  const pending = sourceCues.filter(
    (c) => !isValidSynthesizedCue(c) || c.lastSynthKey !== buildSignature(c)
  );
  return pending.length > 0 ? pending : sourceCues;
}

/**
 * Finds all dubbed cues that should start playing as the timeline advances from
 * prevTimeSec to curTimeSec, catching micro-cues and overlapping cues without skips.
 */
export function findCuesToTriggerAtTime(
  cues: DramaCue[],
  prevTimeSec: number,
  curTimeSec: number,
  alreadyTriggeredIds: ReadonlySet<string>
): DramaCue[] {
  const candidates: DramaCue[] = [];
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  const sweepStart = Math.max(0, Math.min(prevTimeSec, curTimeSec) - 0.04);

  for (const cue of sorted) {
    if (!cue.dubAudioUrl || alreadyTriggeredIds.has(cue.id)) continue;
    const isInsideCue = curTimeSec >= cue.startSec && curTimeSec <= cue.endSec;
    const wasSweptOver =
      cue.startSec >= sweepStart &&
      cue.startSec <= curTimeSec + 0.02 &&
      curTimeSec - cue.startSec <= 1.5;
    if (isInsideCue || wasSweptOver) {
      candidates.push(cue);
    }
  }
  return candidates;
}
