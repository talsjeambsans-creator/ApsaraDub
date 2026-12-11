import { sanitizeTranscriptText } from "./nonVideoTextFilter.ts";
import {
  formatDefaultKhmerSpeakerLabel,
  inferSpeakerGenderFromLabel,
  isGenericDefaultSpeakerLabel,
  normalizeSpeakerAgeGroup,
  type SpeakerAgeGroup,
} from "./speakerBridge.ts";

export interface RawFlashLitePhraseItem {
  s?: number;
  e?: number;
  txt?: string;
  zh?: string;
  originalText?: string;
  km?: string;
  khmerText?: string;
  n?: string;
  g?: string;
  a?: string;
  speakerId?: string;
  speakerLabel?: string;
  gender?: string;
  ageGroup?: string;
}

export interface NormalizedFlashLitePhrase {
  startSec: number;
  endSec: number;
  originalText: string;
  khmerText?: string;
}

export interface NormalizedFlashLiteSpeakerItem {
  speakerId: string;
  speakerLabel: string;
  gender: "male" | "female" | "unknown";
  ageGroup: SpeakerAgeGroup;
  startSec: number;
  endSec: number;
  text: string;
  khmerTranslation?: string;
}

export interface FlashLitePromptOptions {
  clipDurSec?: number;
  translateToKhmer: boolean;
  withSpeakers: boolean;
  sourceLangRule: string;
  glossaryTerms?: string[];
  previousContext?: string;
  existingSpeakers?: Array<{
    speakerId?: string;
    speakerLabel?: string;
    gender?: string;
    ageGroup?: string;
  }>;
  isVideoInput?: boolean;
}

export function buildFlashLiteListenSplitPrompt(opts: FlashLitePromptOptions): {
  promptText: string;
  systemInstruction: string;
} {
  const clipBound =
    typeof opts.clipDurSec === "number" && Number.isFinite(opts.clipDurSec) && opts.clipDurSec > 0
      ? `Clip ${opts.clipDurSec.toFixed(2)}s (0..${opts.clipDurSec.toFixed(2)}s). `
      : "";

  const glossaryHint =
    opts.glossaryTerms && opts.glossaryTerms.length > 0
      ? ` Known names/terms (use only when heard in audio): ${opts.glossaryTerms.join(", ")}.`
      : "";

  const contextHint = opts.previousContext?.trim()
    ? ` Prior context for continuity only (do not repeat unless spoken in this clip): "${opts.previousContext.trim()}"`
    : "";

  const mediaDesc = opts.isVideoInput ? "video clip" : "audio recording";

  const antiHallucinationRule =
    'STRICT RULE: Transcribe ONLY clearly audible human speech from the audio track. NEVER invent or hallucinate intro/middle/outro phrases ("Thank you for watching", "Subscribe", "谢谢观看", "下集更精彩", "សូមអរគុណសម្រាប់ការទស្សនា"), NEVER transcribe on-screen titles/watermarks/credits, and NEVER output [Music], (Silence), (SFX), or music-only descriptions. Omit silent or instrumental regions and return [] if there is no spoken dialogue.';

  if (opts.withSpeakers) {
    const existingHint =
      opts.existingSpeakers && opts.existingSpeakers.length > 0
        ? `Reuse speaker names/genders/ages when the same voice returns: ${opts.existingSpeakers
            .slice(0, 12)
            .map(
              (s) =>
                `${s.speakerLabel || s.speakerId || "S?"}(${s.gender || "unknown"}${
                  s.ageGroup ? `, ${s.ageGroup}` : ""
                })`
            )
            .join(", ")}.`
        : 'Use consistent age- & gender-specific Khmer speaker names like "តួអង្គប្រុស ១", "តួអង្គស្រី ១", "លោកតា ១", "លោកយាយ ១", "ក្មេងប្រុស ១", "ក្មេងស្រី ១", "យុវជន ១", "យុវតី ១" whenever the same voice speaks again.';

    const keysDesc = opts.translateToKhmer
      ? 's(startSec), e(endSec), n(Khmer speakerName), g("f"|"m"), txt(100% verbatim original spoken phrase), a("child"|"teen"|"adult"|"senior"), km(concise natural spoken Khmer Unicode translation, NEVER Thai script)'
      : 's(startSec), e(endSec), n(Khmer speakerName), g("f"|"m"), txt(100% verbatim original spoken phrase in native script), a("child"|"teen"|"adult"|"senior")';

    const speakerClassifierRule =
      'VOICE GENDER & AGE ANALYSIS: Listen carefully to vocal pitch, vocal-tract resonance, raspiness/tremor, speech cadence, AND spoken forms of address/kinship. Classify g="f"|"m" and a="child"|"teen"|"adult"|"senior": use "child" for young children (<12y, bright high timbre), "teen" for adolescents (~12-18y), "senior" for elderly men/women (raspy/gravelly/quavering or weathered slow cadence — never confuse an elderly woman with an adult man, or a young boy with an adult woman), and "adult" otherwise.';

    const promptText = `${clipBound}Listen directly to this ${mediaDesc} using single-pass Gemini 3.5 Flash Lite phrase splitting. Split every spoken phrase tightly by natural pauses/clauses (~1.2–6.0s each) and NEVER merge different speakers. Accurately identify each speaker's gender and age group (male/female, child/teen/adult/senior). Return JSON array with keys ${keysDesc}. Omit silent/music-only regions and return [] if no speech is audible.${glossaryHint}${contextHint}`;

    const systemInstruction = [
      "Lightning-fast single-pass speech listener, tight phrase splitter, and speaker diarizer (Gemini 3.5 Flash Lite style).",
      antiHallucinationRule,
      opts.sourceLangRule,
      speakerClassifierRule,
      existingHint,
      opts.translateToKhmer
        ? 'Keys: s=startSec, e=endSec, n=Khmer speakerName, g="f"|"m", a="child"|"teen"|"adult"|"senior", txt=100% verbatim native-script original speech (keep every spoken word/particle), km=concise natural spoken Cambodian Khmer Unicode (U+1780–U+17FF, strictly NEVER Thai script).'
        : 'Keys: s=startSec, e=endSec, n=Khmer speakerName, g="f"|"m", a="child"|"teen"|"adult"|"senior", txt=100% verbatim native-script original speech without skipping or paraphrasing.',
    ]
      .filter(Boolean)
      .join("\n");

    return { promptText, systemInstruction };
  }

  const keysDesc = opts.translateToKhmer
    ? "s(startSec), e(endSec), txt(100% verbatim original spoken phrase), km(concise natural spoken Khmer Unicode translation, NEVER Thai script)"
    : "s(startSec), e(endSec), txt(100% verbatim original spoken phrase in native script)";

  const promptText = `${clipBound}Listen directly to this ${mediaDesc} using single-pass Gemini 3.5 Flash Lite phrase splitting. Split every spoken phrase/clause tightly at natural pauses (~1.2–6.0s each, chronological from 0). Never skip words and never merge long paragraphs into one cue. Return JSON array with keys ${keysDesc}. Omit silent/music-only regions and return [] if no speech is audible.${glossaryHint}${contextHint}`;

  const systemInstruction = [
    "Lightning-fast single-pass speech listener & tight phrase splitter (Gemini 3.5 Flash Lite style).",
    antiHallucinationRule,
    opts.sourceLangRule,
    opts.translateToKhmer
      ? "Keys: s=startSec, e=endSec, txt=100% verbatim native-script original speech, km=concise natural spoken Cambodian Khmer Unicode (U+1780–U+17FF, strictly NEVER Thai script)."
      : "Keys: s=startSec, e=endSec, txt=100% verbatim native-script original speech (including proper punctuation).",
  ]
    .filter(Boolean)
    .join("\n");

  return { promptText, systemInstruction };
}

export function parseFlashLiteGender(raw?: string, labelHint?: string): "male" | "female" | "unknown" {
  const g = String(raw || "").trim().toLowerCase();
  if (g === "m" || g === "male" || g.includes("ប្រុស")) return "male";
  if (g === "f" || g === "female" || g.includes("ស្រី")) return "female";
  return inferSpeakerGenderFromLabel(labelHint);
}

export function parseFlashLiteAgeGroup(
  raw?: string,
  labelHint?: string
): SpeakerAgeGroup {
  return normalizeSpeakerAgeGroup(raw, labelHint);
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeFlashLitePhrases(
  rawItems: RawFlashLitePhraseItem[],
  opts: {
    clipDurSec?: number;
    translateToKhmer?: boolean;
    detectedLanguage?: string;
  } = {}
): NormalizedFlashLitePhrase[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const maxDur =
    typeof opts.clipDurSec === "number" && Number.isFinite(opts.clipDurSec) && opts.clipDurSec > 0
      ? opts.clipDurSec
      : undefined;

  const out: NormalizedFlashLitePhrase[] = [];
  let prevEnd = 0;

  for (const item of rawItems) {
    if (!item) continue;
    const orig = sanitizeTranscriptText(
      String(item.txt ?? item.originalText ?? item.zh ?? "")
    );
    if (!orig) continue;

    let startSec = Number.isFinite(Number(item.s)) ? Math.max(0, Number(item.s)) : prevEnd;
    if (startSec < prevEnd && prevEnd - startSec < 0.25) {
      startSec = prevEnd;
    }
    if (maxDur !== undefined) {
      startSec = Math.min(startSec, Math.max(0, maxDur - 0.35));
    }

    const estDur = Math.max(1.1, Math.min(5.5, orig.length / 13));
    let endSec = Number.isFinite(Number(item.e))
      ? Math.max(startSec + 0.35, Number(item.e))
      : startSec + estDur;
    if (maxDur !== undefined) {
      endSec = Math.min(maxDur, Math.max(startSec + 0.35, endSec));
    }

    const rawKm = sanitizeTranscriptText(String(item.km ?? item.khmerText ?? ""));
    const khmerText = opts.translateToKhmer
      ? rawKm
      : opts.detectedLanguage === "km"
      ? orig
      : "";

    prevEnd = endSec;
    out.push({
      startSec: roundTwo(startSec),
      endSec: roundTwo(endSec),
      originalText: orig,
      ...(khmerText ? { khmerText } : {}),
    });
  }

  return out.sort((a, b) => a.startSec - b.startSec);
}

const KH_DIGITS = ["១", "២", "៣", "៤", "៥", "៦", "៧", "៨"];

export function normalizeFlashLiteSpeakerSegments(
  rawItems: RawFlashLitePhraseItem[],
  opts: {
    clipDurSec?: number;
    baseOffsetSec?: number;
    translateToKhmer?: boolean;
  } = {}
): NormalizedFlashLiteSpeakerItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const maxDur =
    typeof opts.clipDurSec === "number" && Number.isFinite(opts.clipDurSec) && opts.clipDurSec > 0
      ? opts.clipDurSec
      : undefined;
  const baseOffset =
    typeof opts.baseOffsetSec === "number" && Number.isFinite(opts.baseOffsetSec)
      ? Math.max(0, opts.baseOffsetSec)
      : 0;

  const speakerStats = new Map<
    string,
    {
      id: string;
      maleVotes: number;
      femaleVotes: number;
      ageVotes: Record<SpeakerAgeGroup, number>;
      label: string;
    }
  >();
  let seqId = 0;
  const keyToAssignedId = new Map<string, string>();

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item) continue;
    const cleanTxt = sanitizeTranscriptText(
      String(item.txt ?? item.originalText ?? item.zh ?? "")
    );
    if (!cleanTxt) continue;
    const rawLabel = String(item.n ?? item.speakerLabel ?? "").trim();
    const key = String(item.speakerId || rawLabel || `S${i + 1}`).trim() || `S${i + 1}`;
    if (!keyToAssignedId.has(key)) {
      seqId += 1;
      keyToAssignedId.set(
        key,
        item.speakerId && /^S\d+$/i.test(item.speakerId.trim())
          ? item.speakerId.trim().toUpperCase()
          : `S${seqId}`
      );
    }
    const rec = speakerStats.get(key) || {
      id: keyToAssignedId.get(key) || `S${seqId}`,
      maleVotes: 0,
      femaleVotes: 0,
      ageVotes: { child: 0, teen: 0, adult: 0, senior: 0 },
      label: rawLabel,
    };
    const g = parseFlashLiteGender(item.g ?? item.gender, rawLabel);
    if (g === "male") rec.maleVotes += 1;
    else if (g === "female") rec.femaleVotes += 1;
    const a = parseFlashLiteAgeGroup(item.a ?? item.ageGroup, rawLabel);
    rec.ageVotes[a] += item.a || item.ageGroup ? 2 : 1;
    if (!rec.label && rawLabel) rec.label = rawLabel;
    speakerStats.set(key, rec);
  }

  const roleCounter = new Map<string, number>();
  const resolvedMeta = new Map<
    string,
    {
      speakerId: string;
      speakerLabel: string;
      gender: "male" | "female" | "unknown";
      ageGroup: SpeakerAgeGroup;
    }
  >();

  for (const [key, rec] of speakerStats.entries()) {
    const gender: "male" | "female" | "unknown" =
      rec.maleVotes > rec.femaleVotes
        ? "male"
        : rec.femaleVotes > rec.maleVotes
        ? "female"
        : inferSpeakerGenderFromLabel(rec.label);

    const ageOrder: SpeakerAgeGroup[] = ["senior", "child", "teen", "adult"];
    let ageGroup: SpeakerAgeGroup = "adult";
    let bestScore = -1;
    for (const candidate of ageOrder) {
      if (rec.ageVotes[candidate] > bestScore) {
        bestScore = rec.ageVotes[candidate];
        ageGroup = candidate;
      }
    }
    if (ageGroup === "adult" && rec.label) {
      ageGroup = normalizeSpeakerAgeGroup(undefined, rec.label);
    }

    let label = rec.label;
    const needsDefaultLabel =
      !label ||
      /^(?:speaker|spk|s)\s*\d*$/i.test(label) ||
      (isGenericDefaultSpeakerLabel(label) && ageGroup !== "adult");
    if (needsDefaultLabel) {
      const roleKey = `${gender}:${ageGroup}`;
      const nextCount = (roleCounter.get(roleKey) || 0) + 1;
      roleCounter.set(roleKey, nextCount);
      label = formatDefaultKhmerSpeakerLabel(gender, ageGroup, nextCount);
    }

    resolvedMeta.set(key, {
      speakerId: rec.id,
      speakerLabel: label,
      gender,
      ageGroup,
    });
  }

  const out: NormalizedFlashLiteSpeakerItem[] = [];
  let prevEnd = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item) continue;
    const text = sanitizeTranscriptText(
      String(item.txt ?? item.originalText ?? item.zh ?? "")
    );
    if (!text) continue;

    const rawLabel = String(item.n ?? item.speakerLabel ?? "").trim();
    const key = String(item.speakerId || rawLabel || `S${i + 1}`).trim() || `S${i + 1}`;
    const meta = resolvedMeta.get(key) || {
      speakerId: `S${i + 1}`,
      speakerLabel: `តួអង្គ ${KH_DIGITS[i] || i + 1}`,
      gender: parseFlashLiteGender(item.g ?? item.gender, rawLabel),
      ageGroup: parseFlashLiteAgeGroup(item.a ?? item.ageGroup, rawLabel),
    };

    let localStart = Number.isFinite(Number(item.s)) ? Math.max(0, Number(item.s)) : prevEnd;
    if (maxDur !== undefined) {
      localStart = Math.min(localStart, Math.max(0, maxDur - 0.35));
    }
    const estDur = Math.max(1.1, Math.min(5.5, text.length / 13));
    let localEnd = Number.isFinite(Number(item.e))
      ? Math.max(localStart + 0.35, Number(item.e))
      : localStart + estDur;
    if (maxDur !== undefined) {
      localEnd = Math.min(maxDur, Math.max(localStart + 0.35, localEnd));
    }
    prevEnd = localEnd;

    const kmTr = opts.translateToKhmer
      ? sanitizeTranscriptText(String(item.km ?? item.khmerText ?? ""))
      : "";

    out.push({
      speakerId: meta.speakerId,
      speakerLabel: meta.speakerLabel,
      gender: meta.gender,
      ageGroup: meta.ageGroup,
      startSec: roundTwo(baseOffset + localStart),
      endSec: roundTwo(baseOffset + localEnd),
      text,
      ...(kmTr ? { khmerTranslation: kmTr } : {}),
    });
  }

  return out.sort((a, b) => a.startSec - b.startSec);
}
