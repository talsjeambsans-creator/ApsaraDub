import { areBoundaryPhrasesNearDuplicate } from "./nonVideoTextFilter.ts";

export type VoiceAnalysisPrecision = "meticulous" | "standard";

export interface SilenceWindowSlice {
  startSec: number;
  endSec: number;
  valleyEnergy: number;
}

export interface BoundaryPhraseLike {
  startSec: number;
  endSec: number;
  text?: string;
  originalText?: string;
}

/**
 * Normalizes comma/newline/Khmer-comma separated glossary or character names
 * so transcription models receive clean, deduplicated proper-noun hints.
 */
export function normalizeGlossaryTerms(raw: string): string[] {
  if (!raw || typeof raw !== "string") return [];
  const parts = raw
    .split(/[\n,，、;；]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 64);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= 40) break;
  }
  return out;
}

/**
 * Extracts the trailing 1-2 phrases/sentences from the previous chunk
 * to give continuity across silence boundaries without exceeding prompt budget.
 */
export function extractTailContext(text: string, maxChars = 140): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  const tail = clean.slice(-maxChars);
  // Snap forward to the nearest sentence/phrase boundary or space so we don't start mid-word
  const boundaryIdx = tail.search(/[។៕。！？.!?\n\s]/);
  if (boundaryIdx >= 0 && boundaryIdx < tail.length - 12) {
    return tail.slice(boundaryIdx + 1).trim();
  }
  return tail.trim();
}

/**
 * Counts spoken words accurately across Khmer (via Intl.Segmenter), CJK, and space-delimited scripts.
 */
export function computeWordCountSmart(text: string): number {
  const clean = (text || "").trim();
  if (!clean) return 0;

  // Strip standalone punctuation when estimating word counts
  const noPunct = clean.replace(/[។៕។ៗ៖!?.,，。！？；：「」『』（）()«»"'\s]+/g, " ").trim();
  if (!noPunct) return 0;

  if (/[\u1780-\u17FF]/.test(clean)) {
    try {
      const IntlAny = Intl as unknown as {
        Segmenter?: new (
          locale?: string,
          opts?: { granularity: "word" | "grapheme" }
        ) => { segment: (input: string) => Iterable<{ segment: string; isWordLike?: boolean }> };
      };
      if (IntlAny.Segmenter) {
        let count = 0;
        for (const seg of new IntlAny.Segmenter("km", { granularity: "word" }).segment(clean)) {
          if (seg.isWordLike !== false && /[\p{L}\p{N}]/u.test(seg.segment)) {
            count++;
          }
        }
        if (count > 0) return count;
      }
    } catch {
      // fall through
    }
  }

  // Count CJK characters individually as lexical units + space-delimited non-CJK words
  const cjkChars = (clean.match(/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g) || []).length;
  const withoutCjk = clean
    .replace(/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g, " ")
    .replace(/[។៕ៗ៖!?.,，。！？；：「」『』（）()«»"']+/g, " ")
    .trim();
  const latinWords = withoutCjk ? withoutCjk.split(/\s+/).filter(Boolean).length : 0;
  return cjkChars + latinWords;
}

/**
 * Normalizes text for boundary overlap comparison (ignores punctuation and whitespace differences).
 */
function normalizeCompareText(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .replace(/[។៕ៗ៖!?.,，、。！？；：「」『』（）()«»"'\s]+/g, "")
    .trim();
}

/**
 * Deduplicates phrases at chunk boundaries when silence padding causes a short overlap,
 * while preserving legitimate repeated phrases later in the clip.
 */
export function deduplicateBoundaryPhrases<T extends BoundaryPhraseLike>(
  existing: T[],
  incoming: T[],
  timeOverlapToleranceSec = 1.6
): T[] {
  if (incoming.length === 0) return existing;
  if (existing.length === 0) return [...incoming];

  const tailWindow = existing.slice(-3);
  const filteredIncoming: T[] = [];

  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i];
    const itemText = normalizeCompareText(item.originalText ?? item.text ?? "");
    if (!itemText) continue;

    // Only check potential boundary duplicate within first 2 items of incoming chunk
    const isNearBoundary = i < 2;
    const duplicateOfTail =
      isNearBoundary &&
      tailWindow.some((prev) => {
        const rawPrev = prev.originalText ?? prev.text ?? "";
        const prevText = normalizeCompareText(rawPrev);
        if (!prevText) return false;
        const closeInTime = item.startSec <= prev.endSec + timeOverlapToleranceSec;
        if (!closeInTime) return false;
        return (
          prevText === itemText ||
          areBoundaryPhrasesNearDuplicate(
            rawPrev,
            item.originalText ?? item.text ?? ""
          )
        );
      });

    if (!duplicateOfTail) {
      filteredIncoming.push(item);
    }
  }

  return [...existing, ...filteredIncoming];
}

/**
 * Pure silence-boundary chunk planner for meticulous word-by-word transcription.
 * Splits audio into ~26s windows snapped to the quietest valley within +/- searchMarginSec,
 * adding gentle pre/post silence padding so words are never clipped at boundaries.
 */
export function planSilenceBoundaryWindows(
  waveformPeaks: number[],
  peaksPerSec: number,
  totalDurationSec: number,
  options: {
    targetChunkSec?: number;
    minChunkSec?: number;
    searchMarginSec?: number;
    padSec?: number;
    maxDurationSec?: number;
  } = {}
): SilenceWindowSlice[] {
  const targetChunkSec = options.targetChunkSec ?? 26;
  const minChunkSec = options.minChunkSec ?? 8;
  const searchMarginSec = options.searchMarginSec ?? 4.5;
  const padSec = options.padSec ?? 0.25;
  const maxDurationSec = Math.min(totalDurationSec, options.maxDurationSec ?? 1200);

  if (maxDurationSec < 0.35) return [];
  if (!waveformPeaks.length || peaksPerSec <= 0) {
    const slices: SilenceWindowSlice[] = [];
    let c = 0;
    while (c < maxDurationSec - 0.3) {
      const end = Math.min(maxDurationSec, c + targetChunkSec);
      slices.push({
        startSec: Number(Math.max(0, c - (c > 0 ? padSec : 0)).toFixed(2)),
        endSec: Number(Math.min(maxDurationSec, end + padSec).toFixed(2)),
        valleyEnergy: 0,
      });
      c = end;
    }
    return slices;
  }

  const quietHalfBins = Math.max(1, Math.round(0.22 * peaksPerSec));
  const slices: SilenceWindowSlice[] = [];
  let cursorSec = 0;

  while (cursorSec < maxDurationSec - 0.35) {
    const idealEnd = Math.min(maxDurationSec, cursorSec + targetChunkSec);
    let cutEnd = idealEnd;
    let bestValley = 0;

    if (idealEnd < maxDurationSec - 2.0 && idealEnd - cursorSec > minChunkSec) {
      const minBin = Math.max(
        Math.ceil((cursorSec + minChunkSec) * peaksPerSec),
        Math.floor((idealEnd - searchMarginSec) * peaksPerSec)
      );
      const maxBin = Math.min(
        waveformPeaks.length - 1 - quietHalfBins,
        Math.ceil(Math.min(maxDurationSec - 1.0, idealEnd + searchMarginSec) * peaksPerSec)
      );

      let bestBin = -1;
      let lowestMax = Infinity;
      for (let b = minBin; b <= maxBin; b++) {
        let localPeak = 0;
        for (let k = -quietHalfBins; k <= quietHalfBins; k++) {
          const val = waveformPeaks[b + k] ?? 0;
          if (val > localPeak) localPeak = val;
        }
        if (localPeak < lowestMax) {
          lowestMax = localPeak;
          bestBin = b;
        }
      }

      if (bestBin > 0) {
        cutEnd = Math.min(
          maxDurationSec,
          Math.max(cursorSec + minChunkSec, Number((bestBin / peaksPerSec).toFixed(2)))
        );
        bestValley = Number(lowestMax.toFixed(4));
      }
    }

    const paddedStart = Number(Math.max(0, cursorSec - (cursorSec > 0 ? padSec : 0)).toFixed(2));
    const paddedEnd = Number(
      Math.min(maxDurationSec, cutEnd + (cutEnd < maxDurationSec ? padSec : 0)).toFixed(2)
    );
    if (paddedEnd - paddedStart >= 0.35) {
      slices.push({
        startSec: paddedStart,
        endSec: paddedEnd,
        valleyEnergy: bestValley,
      });
    }

    if (cutEnd <= cursorSec + 0.1) break;
    cursorSec = cutEnd;
  }

  return slices;
}

/**
 * Checks whether a structured phrase list dropped too many words compared to the Stage 1 verbatim prepass.
 * Returns coverage ratio in [0, 1] and missing word hint if coverage is unexpectedly low.
 */
export function evaluateVerbatimCoverage(
  prepassTranscript: string,
  phraseTexts: string[]
): {
  prepassWords: number;
  alignedWords: number;
  coverageRatio: number;
  needsRecovery: boolean;
} {
  const prepassWords = computeWordCountSmart(prepassTranscript);
  const alignedWords = computeWordCountSmart(phraseTexts.join(" "));
  if (prepassWords === 0) {
    return {
      prepassWords: 0,
      alignedWords,
      coverageRatio: 1,
      needsRecovery: false,
    };
  }
  const coverageRatio = Number(Math.min(1, alignedWords / prepassWords).toFixed(3));
  // Flag recovery only when substantial words were dropped (< 58% of Stage 1 verbatim words)
  const needsRecovery = prepassWords >= 6 && coverageRatio < 0.58;
  return {
    prepassWords,
    alignedWords,
    coverageRatio,
    needsRecovery,
  };
}
