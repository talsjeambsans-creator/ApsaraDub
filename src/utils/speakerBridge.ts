import type { ApsaraVoice } from "../data/apsaraCatalog";
import type { CharacterProfile, DramaCue } from "../types/drama";

export type SpeakerGender = "male" | "female" | "unknown";
export type SpeakerAgeGroup = "child" | "teen" | "adult" | "senior";

export interface SpeakerSegment {
  id: string;
  speakerId: string;
  speakerLabel: string;
  gender: SpeakerGender;
  ageGroup?: SpeakerAgeGroup;
  startSec: number;
  endSec: number;
  text: string;
  translations?: Record<string, string>;
}

const KH_DIGITS = ["១", "២", "៣", "៤", "៥", "៦", "៧", "៨"];

export function inferSpeakerGenderFromLabel(label?: string): SpeakerGender {
  const raw = String(label || "").trim().toLowerCase();
  if (!raw) return "unknown";
  if (
    raw.includes("ប្រុស") ||
    raw.includes("លោកតា") ||
    raw.includes("យុវជន") ||
    raw.includes("មេទ័ព") ||
    raw.includes("ព្រះរាជា") ||
    raw.includes("ព្រះអង្គ") ||
    raw.includes("បុរស") ||
    /\b(male|man|boy|grandpa|grandfather|uncle|father|king|prince)\b/.test(raw)
  ) {
    return "male";
  }
  if (
    raw.includes("ស្រី") ||
    raw.includes("លោកយាយ") ||
    raw.includes("យុវតី") ||
    raw.includes("ព្រះនាង") ||
    raw.includes("មហេសី") ||
    raw.includes("នារី") ||
    /\b(female|woman|girl|grandma|grandmother|aunt|mother|queen|princess)\b/.test(raw)
  ) {
    return "female";
  }
  return "unknown";
}

export function normalizeSpeakerAgeGroup(
  rawAge?: string | null,
  labelHint?: string
): SpeakerAgeGroup {
  const candidates = [String(rawAge || "").trim().toLowerCase(), String(labelHint || "").trim().toLowerCase()];
  for (const val of candidates) {
    if (!val) continue;
    if (
      val === "senior" ||
      val === "elder" ||
      val === "elderly" ||
      val === "old" ||
      val.includes("ចាស់") ||
      val.includes("លោកតា") ||
      val.includes("លោកយាយ") ||
      val.includes("ព្រះអយ្យ") ||
      /\b(senior|elder|elderly|grandpa|grandma|grandfather|grandmother|old\s*(?:man|woman|person))\b/.test(val)
    ) {
      return "senior";
    }
    if (
      val === "teen" ||
      val === "teenager" ||
      val === "youth" ||
      val.includes("ជំទង់") ||
      val.includes("យុវជន") ||
      val.includes("យុវតី") ||
      val.includes("យុវវ័យ") ||
      /\b(teen|teenager|adolescent|youth)\b/.test(val)
    ) {
      return "teen";
    }
    if (
      val === "child" ||
      val === "kid" ||
      val === "toddler" ||
      val.includes("ក្មេងប្រុស") ||
      val.includes("ក្មេងស្រី") ||
      val.includes("កុមារ") ||
      (val.includes("ក្មេង") && !val.includes("ជំទង់")) ||
      /\b(child|kid|boy|girl|toddler)\b/.test(val)
    ) {
      return "child";
    }
    if (val === "adult" || val.includes("ពេញវ័យ") || /\badult\b/.test(val)) {
      return "adult";
    }
  }
  return "adult";
}

export function formatSpeakerAgeKhmerLabel(ageGroup?: SpeakerAgeGroup): string {
  switch (ageGroup) {
    case "child":
      return "ក្មេង";
    case "teen":
      return "ជំទង់";
    case "senior":
      return "ចាស់";
    default:
      return "ពេញវ័យ";
  }
}

export function formatSpeakerGenderKhmerLabel(gender: SpeakerGender): string {
  if (gender === "male") return "ប្រុស";
  if (gender === "female") return "ស្រី";
  return "មិនច្បាស់";
}

export function formatSpeakerRoleBadge(
  gender: SpeakerGender,
  ageGroup?: SpeakerAgeGroup
): string {
  const gText = formatSpeakerGenderKhmerLabel(gender);
  const aText = formatSpeakerAgeKhmerLabel(ageGroup);
  return `${gText} · ${aText}`;
}

export function formatDefaultKhmerSpeakerLabel(
  gender: SpeakerGender,
  ageGroup: SpeakerAgeGroup = "adult",
  indexNumber = 1
): string {
  let base = "តួអង្គ";
  if (ageGroup === "child") {
    base = gender === "male" ? "ក្មេងប្រុស" : gender === "female" ? "ក្មេងស្រី" : "កុមារ";
  } else if (ageGroup === "teen") {
    base = gender === "male" ? "យុវជន" : gender === "female" ? "យុវតី" : "យុវវ័យ";
  } else if (ageGroup === "senior") {
    base = gender === "male" ? "លោកតា" : gender === "female" ? "លោកយាយ" : "មនុស្សចាស់";
  } else {
    base = gender === "male" ? "តួអង្គប្រុស" : gender === "female" ? "តួអង្គស្រី" : "តួអង្គ";
  }
  const suffix = KH_DIGITS[indexNumber - 1] || String(Math.max(1, indexNumber));
  return `${base} ${suffix}`;
}

export function isGenericDefaultSpeakerLabel(label?: string): boolean {
  const raw = String(label || "").trim();
  if (!raw) return true;
  if (/^(?:speaker|spk|s)\s*\d*$/i.test(raw)) return true;
  return /^(?:តួអង្គប្រុស|តួអង្គស្រី|តួអង្គ|តួប្រុស|តួស្រី|ក្មេងប្រុស|ក្មេងស្រី|កុមារ|យុវជន|យុវតី|យុវវ័យ|លោកតា|លោកយាយ|មនុស្សចាស់)(?:\s*[០-៩0-9]+)?$/.test(
    raw
  );
}

export function pickVoiceIdForGenderAndAge(
  voices: ApsaraVoice[],
  gender: "male" | "female",
  ageGroup: SpeakerAgeGroup,
  slotIndex = 0
): string {
  const pools: Record<string, string[]> = {
    "female:child": ["12966", "40", "91"],
    "male:child": ["16985", "86", "87"],
    "female:teen": ["40", "12966", "88"],
    "male:teen": ["86", "16985", "36"],
    "female:senior": ["85", "16987", "90"],
    "male:senior": ["89", "95", "16989"],
    "female:adult": ["16994", "91", "16991", "85", "40", "16987", "90", "12966", "88"],
    "male:adult": ["16993", "93", "16985", "89", "87", "94", "36", "95", "16989", "86"],
  };
  const availableIds = new Set(voices.map((v) => v.id));
  const preferredPool = (pools[`${gender}:${ageGroup}`] || pools[`${gender}:adult`] || []).filter((id) =>
    availableIds.has(id)
  );
  if (preferredPool.length > 0) {
    return preferredPool[slotIndex % preferredPool.length];
  }
  const genderVoices = voices.filter((v) => v.gender === gender);
  const pool = genderVoices.length > 0 ? genderVoices : voices;
  return pool[slotIndex % Math.max(1, pool.length)]?.id || voices[0]?.id || "sophon";
}

export type SpeakerTranslationExportMode = "timestamped" | "plain";

function formatSpeakerTimestampSec(seconds: number): string {
  const safe = Math.max(0, seconds);
  const totalTenths = Math.round(safe * 10);
  const mins = Math.floor(totalTenths / 600);
  const wholeSecs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(mins).padStart(2, "0")}:${String(wholeSecs).padStart(
    2,
    "0"
  )}.${tenths}`;
}

export function hasTranslatedSpeakerSegments(
  segments: SpeakerSegment[]
): boolean {
  return segments.some(
    (s) =>
      s.translations &&
      Object.values(s.translations).some(
        (v) => typeof v === "string" && v.trim().length > 0
      )
  );
}

export function formatSpeakerTranslationsTxt(
  segments: SpeakerSegment[],
  options: {
    langView?: string;
    mode?: SpeakerTranslationExportMode;
    languageLabels?: Record<string, string>;
  } = {}
): string {
  const validSegments = segments.filter((s) => s.text.trim().length > 0);
  if (validSegments.length === 0) return "";

  const availableLangs = Array.from(
    new Set(
      validSegments.flatMap((s) =>
        Object.entries(s.translations ?? {})
          .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
          .map(([code]) => code)
      )
    )
  );

  const requestedView = options.langView || "all";
  const effectiveLang =
    requestedView === "original" && availableLangs.length > 0
      ? "all"
      : requestedView;
  const mode = options.mode || "timestamped";
  const labels = options.languageLabels ?? {};

  if (mode === "plain") {
    if (effectiveLang !== "all" && effectiveLang !== "original") {
      return validSegments
        .map((s) => s.translations?.[effectiveLang]?.trim() || "")
        .filter(Boolean)
        .join("\n");
    }
    if (availableLangs.length === 0) {
      return validSegments.map((s) => s.text.trim()).join("\n");
    }
    if (availableLangs.length === 1) {
      const code = availableLangs[0];
      return validSegments
        .map((s) => s.translations?.[code]?.trim() || "")
        .filter(Boolean)
        .join("\n");
    }
    return availableLangs
      .map((code) => {
        const label = labels[code] || code.toUpperCase();
        const lines = validSegments
          .map((s) => s.translations?.[code]?.trim() || "")
          .filter(Boolean);
        return lines.length > 0 ? `=== ${label} ===\n${lines.join("\n")}` : "";
      })
      .filter(Boolean)
      .join("\n\n");
  }

  return validSegments
    .map((s) => {
      const genderText = formatSpeakerGenderKhmerLabel(s.gender);
      const ageSuffix =
        s.ageGroup && s.ageGroup !== "adult"
          ? ` · ${formatSpeakerAgeKhmerLabel(s.ageGroup)}`
          : "";
      const header = `[${formatSpeakerTimestampSec(
        s.startSec
      )} – ${formatSpeakerTimestampSec(s.endSec)}] ${
        s.speakerLabel
      } (${genderText}${ageSuffix}):`;

      if (effectiveLang === "original") {
        return `${header} ${s.text.trim()}`;
      }
      if (effectiveLang === "all") {
        const trLines = Object.entries(s.translations ?? {})
          .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
          .map(([code, txt]) => {
            const label = labels[code] || code.toUpperCase();
            return `  - ${label}: ${txt.trim()}`;
          })
          .join("\n");
        return trLines
          ? `${header} ${s.text.trim()}\n${trLines}`
          : `${header} ${s.text.trim()}`;
      }
      const translated = s.translations?.[effectiveLang]?.trim();
      return `${header} ${translated || s.text.trim()}`;
    })
    .join("\n");
}

export type SubtitleExportFormat = "srt" | "vtt";

export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
    2,
    "0"
  )}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function formatVttTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
    2,
    "0"
  )}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

interface TimedSubtitleCue {
  startSec: number;
  endSec: number;
  body: string;
}

function renderTimedCues(
  cues: TimedSubtitleCue[],
  format: SubtitleExportFormat
): string {
  if (cues.length === 0) return "";
  const formatTime = format === "vtt" ? formatVttTimestamp : formatSrtTimestamp;
  const blocks = cues.map((cue, index) => {
    const start = Math.max(0, cue.startSec);
    const end = Math.max(start + 0.2, cue.endSec);
    return `${index + 1}\n${formatTime(start)} --> ${formatTime(end)}\n${cue.body}`;
  });
  return format === "vtt"
    ? `WEBVTT\n\n${blocks.join("\n\n")}\n`
    : `${blocks.join("\n\n")}\n`;
}

export function formatSpeakerTranslationsSubtitle(
  segments: SpeakerSegment[],
  options: {
    format: SubtitleExportFormat;
    langView?: string;
    includeSpeakerLabels?: boolean;
    languageLabels?: Record<string, string>;
  }
): string {
  const validSegments = segments.filter((s) => s.text.trim().length > 0);
  if (validSegments.length === 0) return "";

  const availableLangs = Array.from(
    new Set(
      validSegments.flatMap((s) =>
        Object.entries(s.translations ?? {})
          .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
          .map(([code]) => code)
      )
    )
  );

  const requestedView = options.langView || "all";
  const effectiveLang =
    requestedView === "original" && availableLangs.length > 0
      ? "all"
      : requestedView;
  const labels = options.languageLabels ?? {};
  const includeSpeaker = Boolean(options.includeSpeakerLabels);

  const cues: TimedSubtitleCue[] = [];
  for (const s of validSegments) {
    let body = "";
    if (effectiveLang !== "all" && effectiveLang !== "original") {
      body = s.translations?.[effectiveLang]?.trim() || s.text.trim();
    } else if (effectiveLang === "original") {
      body = s.text.trim();
    } else {
      const trEntries = Object.entries(s.translations ?? {}).filter(
        ([, value]) => typeof value === "string" && value.trim().length > 0
      );
      if (trEntries.length === 1) {
        body = trEntries[0][1].trim();
      } else if (trEntries.length > 1) {
        body = trEntries
          .map(([code, txt]) => {
            const label = labels[code] || code.toUpperCase();
            return `${label}: ${txt.trim()}`;
          })
          .join("\n");
      } else {
        body = s.text.trim();
      }
    }
    if (!body) continue;
    const prefix = includeSpeaker && s.speakerLabel ? `[${s.speakerLabel}] ` : "";
    cues.push({
      startSec: s.startSec,
      endSec: s.endSec,
      body: `${prefix}${body}`,
    });
  }

  return renderTimedCues(cues, options.format);
}

function splitGraphemesSafe(text: string): string[] {
  if (!text) return [];
  try {
    const IntlAny = Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        opts?: { granularity: "word" | "grapheme" | "sentence" }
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

function segmentPhraseUnits(text: string): string[] {
  if (!text) return [];
  // Prefer Khmer word segmentation when Khmer characters are present without dense ASCII spaces
  if (/[\u1780-\u17FF]/.test(text)) {
    try {
      const IntlAny = Intl as unknown as {
        Segmenter?: new (
          locale?: string,
          opts?: { granularity: "word" | "grapheme" | "sentence" }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      };
      if (IntlAny.Segmenter) {
        return Array.from(
          new IntlAny.Segmenter("km", { granularity: "word" }).segment(text),
          (s) => s.segment
        );
      }
    } catch {
      // fallback to grapheme clusters
    }
  }
  if (/\s/.test(text) && !/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(text)) {
    return text.split(/(\s+)/).filter(Boolean);
  }
  return splitGraphemesSafe(text);
}

function packLongClause(clause: string, maxLen: number): string[] {
  const clean = clause.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const units = segmentPhraseUnits(clean);
  const out: string[] = [];
  let current = "";
  for (const unit of units) {
    if (!current) {
      current = unit.trimStart();
      continue;
    }
    if (current.length + unit.length <= maxLen) {
      current += unit;
    } else {
      const trimmed = current.trim();
      if (trimmed) out.push(trimmed);
      current = unit.trimStart();
    }
  }
  const tail = current.trim();
  if (tail) out.push(tail);
  return out;
}

function resolveClauseTargetLength(sample: string): { target: number; maxOverflow: number } {
  const cjkCount = (sample.match(/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g) || []).length;
  if (cjkCount >= Math.max(4, sample.length * 0.35)) {
    return { target: 28, maxOverflow: 8 };
  }
  const kmCount = (sample.match(/[\u1780-\u17FF]/g) || []).length;
  if (kmCount >= Math.max(4, sample.length * 0.3)) {
    return { target: 68, maxOverflow: 12 };
  }
  return { target: 85, maxOverflow: 12 };
}

export function splitTextIntoSubtitleCues(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const rawLines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const sentences: string[] = [];
  for (const line of rawLines) {
    // Split on sentence-ending punctuation (Khmer, CJK, Latin), keeping closing quotes attached
    const sentenceRaw = line
      .replace(/([។៕。！？]+["'”»’」』）)]*)/g, "$1\n")
      .replace(/([.!?]+["'”»’）)]*)(?=\s+|$)/g, "$1\n")
      .replace(/(…+["'”»’」』）)]*)\s+/g, "$1\n")
      .split("\n")
      .map((p) => p.trim())
      .filter(Boolean);

    for (const part of sentenceRaw) {
      const { target, maxOverflow } = resolveClauseTargetLength(part);
      if (part.length <= target + maxOverflow) {
        sentences.push(part);
        continue;
      }

      // Split oversized sentences on clause punctuation (comma, semicolon, colon, dash)
      const clausesRaw = part
        .replace(/([，、；;៖：—–]+)\s*/g, "$1\n")
        .replace(/([,])\s+/g, "$1\n")
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean);

      const mergedClauses: string[] = [];
      for (const cl of clausesRaw) {
        const prev = mergedClauses[mergedClauses.length - 1];
        if (prev && prev.length < 10 && prev.length + 1 + cl.length <= target + maxOverflow) {
          mergedClauses[mergedClauses.length - 1] = `${prev} ${cl}`.replace(/\s+/g, " ").trim();
        } else if (prev && cl.length < 8 && prev.length + 1 + cl.length <= target + maxOverflow) {
          mergedClauses[mergedClauses.length - 1] = `${prev} ${cl}`.replace(/\s+/g, " ").trim();
        } else {
          mergedClauses.push(cl);
        }
      }

      for (const cl of mergedClauses) {
        if (cl.length <= target + maxOverflow) {
          sentences.push(cl);
        } else {
          sentences.push(...packLongClause(cl, target));
        }
      }
    }
  }

  return sentences;
}

export interface TranslationSubtitleSourceItem {
  code: string;
  languageName: string;
  translatedText: string;
}

export function formatTranslatedItemsSubtitle(
  items: TranslationSubtitleSourceItem[],
  options: {
    format: SubtitleExportFormat;
    languageLabels?: Record<string, string>;
  }
): string {
  const validItems = items.filter((item) => item.translatedText.trim().length > 0);
  if (validItems.length === 0) return "";

  const labels = options.languageLabels ?? {};
  const splitPerLang = validItems.map((item) => ({
    code: item.code,
    label: labels[item.code] || item.languageName || item.code.toUpperCase(),
    cues: splitTextIntoSubtitleCues(item.translatedText),
  }));

  const maxCueCount = Math.max(...splitPerLang.map((entry) => entry.cues.length), 0);
  if (maxCueCount === 0) return "";

  const timedCues: TimedSubtitleCue[] = [];
  let cursor = 0;

  for (let i = 0; i < maxCueCount; i++) {
    let body = "";
    let charLength = 0;

    if (splitPerLang.length === 1) {
      body = splitPerLang[0].cues[i] || "";
      charLength = body.length;
    } else {
      const lines = splitPerLang
        .map((entry) => {
          const line = entry.cues[i];
          return line ? `${entry.label}: ${line}` : "";
        })
        .filter(Boolean);
      body = lines.join("\n");
      charLength = splitPerLang.reduce(
        (maxLen, entry) => Math.max(maxLen, (entry.cues[i] || "").length),
        0
      );
    }

    if (!body) continue;
    const duration = Math.max(1.8, Math.min(6.5, Number((charLength / 13).toFixed(2))));
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + duration).toFixed(3));
    timedCues.push({ startSec, endSec, body });
    cursor = Number((endSec + 0.1).toFixed(3));
  }

  return renderTimedCues(timedCues, options.format);
}

export function buildSpeakerTranslationFilename(
  docTitle: string,
  langView: string,
  mode: SpeakerTranslationExportMode
): string {
  const base =
    (docTitle || "khmer-speakers").trim().replace(/[\\/:*?"<>|]+/g, "-") ||
    "khmer-speakers";
  const langPart =
    langView && langView !== "all" && langView !== "original"
      ? `-${langView}`
      : "";
  const modePart = mode === "plain" ? "-translated-plain" : "-translated";
  return `${base}${modePart}${langPart}.txt`;
}

export function buildTranslationSubtitleFilename(
  docTitle: string,
  langCode: string,
  format: SubtitleExportFormat
): string {
  const base =
    (docTitle || "khmer-translations")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-") || "khmer-translations";
  const langPart =
    langCode && langCode !== "all" && langCode !== "original"
      ? `-${langCode}`
      : "";
  return `${base}-translated${langPart}.${format}`;
}

export function containsKhmerScript(text: string): boolean {
  return /[\u1780-\u17FF]/.test(text);
}

export interface TimedPhraseInput {
  startSec: number;
  endSec: number;
  originalText: string;
  khmerText?: string;
  speakerId?: string;
  speakerLabel?: string;
  gender?: SpeakerGender;
  ageGroup?: SpeakerAgeGroup;
}

function alignTwoLineArrays(
  origLines: string[],
  khmerLines: string[]
): Array<{ originalText: string; khmerText: string }> {
  if (origLines.length === 0 && khmerLines.length === 0) return [];
  if (origLines.length === 0) {
    return khmerLines.map((km) => ({ originalText: km, khmerText: km }));
  }
  if (khmerLines.length === 0) {
    return origLines.map((orig) => ({
      originalText: orig,
      khmerText: containsKhmerScript(orig) ? orig : "",
    }));
  }
  if (origLines.length === khmerLines.length) {
    return origLines.map((orig, i) => ({
      originalText: orig,
      khmerText: khmerLines[i],
    }));
  }

  // Group smaller side lines or distribute across anchor lines without leaving trailing empties
  if (origLines.length > khmerLines.length) {
    // Partition origLines into khmerLines.length buckets proportionally by char count, OR if khmerLines are few big blocks, split/distribute
    const totalOrig = Math.max(1, origLines.reduce((s, l) => s + l.length, 0));
    const totalKm = Math.max(1, khmerLines.reduce((s, l) => s + l.length, 0));
    const buckets: string[][] = Array.from({ length: khmerLines.length }, () => []);
    let kmCum = 0;
    const kmStops = khmerLines.map((k) => {
      kmCum += k.length / totalKm;
      return kmCum;
    });
    let origCum = 0;
    let bucketIdx = 0;
    for (let i = 0; i < origLines.length; i++) {
      const midFrac = (origCum + origLines[i].length * 0.5) / totalOrig;
      while (
        bucketIdx < khmerLines.length - 1 &&
        midFrac > kmStops[bucketIdx] &&
        origLines.length - i > khmerLines.length - 1 - bucketIdx
      ) {
        bucketIdx++;
      }
      buckets[bucketIdx].push(origLines[i]);
      origCum += origLines[i].length;
    }
    // Ensure no empty bucket when origLines >= khmerLines
    for (let b = 0; b < buckets.length; b++) {
      if (buckets[b].length === 0) {
        const donor = buckets.findIndex((arr) => arr.length > 1);
        if (donor >= 0) {
          const moved = donor < b ? buckets[donor].pop() : buckets[donor].shift();
          if (moved) buckets[b].push(moved);
        }
      }
    }
    return khmerLines.map((km, b) => ({
      originalText: buckets[b].join(" ").trim() || origLines[Math.min(b, origLines.length - 1)],
      khmerText: km,
    }));
  }

  // khmerLines.length > origLines.length -> align Khmer lines onto each original anchor line
  const totalKm = Math.max(1, khmerLines.reduce((s, l) => s + l.length, 0));
  const totalOrig = Math.max(1, origLines.reduce((s, l) => s + l.length, 0));
  const buckets: string[][] = Array.from({ length: origLines.length }, () => []);
  let origCum = 0;
  const origStops = origLines.map((o) => {
    origCum += o.length / totalOrig;
    return origCum;
  });
  let kmCum = 0;
  let bucketIdx = 0;
  for (let i = 0; i < khmerLines.length; i++) {
    const midFrac = (kmCum + khmerLines[i].length * 0.5) / totalKm;
    while (
      bucketIdx < origLines.length - 1 &&
      midFrac > origStops[bucketIdx] &&
      khmerLines.length - i > origLines.length - 1 - bucketIdx
    ) {
      bucketIdx++;
    }
    buckets[bucketIdx].push(khmerLines[i]);
    kmCum += khmerLines[i].length;
  }
  return origLines.map((orig, b) => ({
    originalText: orig,
    khmerText: buckets[b].join(" ").trim(),
  }));
}

function alignPairedText(
  khmerText: string,
  originalText?: string
): Array<{ originalText: string; khmerText: string }> {
  const cleanKm = khmerText.trim();
  const cleanOrig = (originalText || "").trim();

  if (cleanKm && cleanOrig) {
    const rawOrigLines = cleanOrig.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
    const rawKmLines = cleanKm.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
    if (rawOrigLines.length > 1 && rawOrigLines.length === rawKmLines.length) {
      const pairs: Array<{ originalText: string; khmerText: string }> = [];
      for (let i = 0; i < rawOrigLines.length; i++) {
        const subOrig = splitTextIntoSubtitleCues(rawOrigLines[i]);
        const subKm = splitTextIntoSubtitleCues(rawKmLines[i]);
        pairs.push(...alignTwoLineArrays(subOrig, subKm));
      }
      return pairs;
    }
  }

  const khmerLines = splitTextIntoSubtitleCues(cleanKm);
  const origLines = cleanOrig ? splitTextIntoSubtitleCues(cleanOrig) : [];
  return alignTwoLineArrays(origLines, khmerLines);
}

/**
 * Converts diarized Khmer Voice Typing SpeakerSegment[] directly into ApsaraDub Timeline / Script Table cues + characters.
 */
export function buildDramaCuesFromSpeakerSegments(
  segments: SpeakerSegment[],
  voices: ApsaraVoice[],
  langView: string = "all",
  baseStartSec = 0
): { cues: DramaCue[]; characters: CharacterProfile[] } {
  // First pass: resolve canonical gender, ageGroup & label per speakerId so one character never splits
  const speakerVotes = new Map<
    string,
    {
      male: number;
      female: number;
      ageVotes: Record<SpeakerAgeGroup, number>;
      label: string;
    }
  >();
  for (const seg of segments) {
    const rawId = (seg.speakerId || seg.speakerLabel || "S1").trim();
    const vote = speakerVotes.get(rawId) || {
      male: 0,
      female: 0,
      ageVotes: { child: 0, teen: 0, adult: 0, senior: 0 },
      label: seg.speakerLabel.trim(),
    };
    const segGender =
      seg.gender === "male" || seg.gender === "female"
        ? seg.gender
        : inferSpeakerGenderFromLabel(seg.speakerLabel);
    if (segGender === "male") vote.male += 1;
    else if (segGender === "female") vote.female += 1;
    const segAge = normalizeSpeakerAgeGroup(seg.ageGroup, seg.speakerLabel);
    vote.ageVotes[segAge] += seg.ageGroup ? 2 : 1;
    if (!vote.label && seg.speakerLabel.trim()) vote.label = seg.speakerLabel.trim();
    speakerVotes.set(rawId, vote);
  }

  const pickMajorityAge = (
    ageVotes: Record<SpeakerAgeGroup, number>,
    labelHint?: string
  ): SpeakerAgeGroup => {
    const order: SpeakerAgeGroup[] = ["senior", "child", "teen", "adult"];
    let best: SpeakerAgeGroup = "adult";
    let bestScore = -1;
    for (const age of order) {
      if (ageVotes[age] > bestScore) {
        bestScore = ageVotes[age];
        best = age;
      }
    }
    if (best === "adult" && labelHint) {
      return normalizeSpeakerAgeGroup(undefined, labelHint);
    }
    return best;
  };

  const charBySpeakerId = new Map<string, CharacterProfile>();
  const slotCounterByKey = new Map<string, number>();
  const batchId = Date.now();
  const cues: DramaCue[] = [];

  const sortedSegments = [...segments].sort((a, b) => a.startSec - b.startSec);

  for (let i = 0; i < sortedSegments.length; i++) {
    const seg = sortedSegments[i];
    const orig = seg.text.trim();
    const explicitKm =
      langView !== "original" && langView !== "all"
        ? seg.translations?.[langView]?.trim() || ""
        : seg.translations?.km?.trim() || "";
    const km = explicitKm || (containsKhmerScript(orig) ? orig : "");
    if (!orig && !km) continue;

    const rawId = (seg.speakerId || seg.speakerLabel || `S${i + 1}`).trim();
    const votes = speakerVotes.get(rawId);
    const segInferredGender =
      seg.gender === "male" || seg.gender === "female"
        ? seg.gender
        : inferSpeakerGenderFromLabel(seg.speakerLabel);
    const resolvedGender: "female" | "male" =
      segInferredGender === "male"
        ? "male"
        : segInferredGender === "female"
        ? "female"
        : votes && votes.male > votes.female
        ? "male"
        : "female";
    const resolvedAgeGroup: SpeakerAgeGroup = votes
      ? pickMajorityAge(votes.ageVotes, votes.label || seg.speakerLabel)
      : normalizeSpeakerAgeGroup(seg.ageGroup, seg.speakerLabel);

    let char = charBySpeakerId.get(rawId);
    if (!char) {
      const slotKey = `${resolvedGender}:${resolvedAgeGroup}`;
      const slotIdx = slotCounterByKey.get(slotKey) || 0;
      slotCounterByKey.set(slotKey, slotIdx + 1);
      const assignedVoiceId = pickVoiceIdForGenderAndAge(
        voices,
        resolvedGender,
        resolvedAgeGroup,
        slotIdx
      );
      char = {
        id: `vt_${rawId.replace(/[^a-zA-Z0-9_-]+/g, "_")}_${charBySpeakerId.size + 1}`,
        name:
          votes?.label ||
          seg.speakerLabel.trim() ||
          formatDefaultKhmerSpeakerLabel(resolvedGender, resolvedAgeGroup, slotIdx + 1),
        gender: resolvedGender,
        ageGroup: resolvedAgeGroup,
        roleLabel: formatSpeakerRoleBadge(resolvedGender, resolvedAgeGroup),
        defaultVoiceId: assignedVoiceId,
        defaultEmotion: "natural",
      };
      charBySpeakerId.set(rawId, char);
    }

    const startSec = Number(Math.max(0, baseStartSec + seg.startSec).toFixed(2));
    const rawEnd = baseStartSec + seg.endSec;
    const endSec = Number(Math.max(startSec + 0.6, rawEnd).toFixed(2));
    const segDur = endSec - startSec;

    // Split overly long multi-sentence speaker turns into properly timed phrases
    const shouldSubSplit =
      segDur > 7.2 || orig.length > 95 || km.length > 110;
    const phrasePairs = shouldSubSplit ? alignPairedText(km, orig) : [];

    if (phrasePairs.length > 1) {
      const totalChars = Math.max(
        1,
        phrasePairs.reduce(
          (sum, p) => sum + Math.max(p.originalText.length, p.khmerText.length),
          0
        )
      );
      let cursor = startSec;
      for (let pIdx = 0; pIdx < phrasePairs.length; pIdx++) {
        const pair = phrasePairs[pIdx];
        const basis = Math.max(pair.originalText.length, pair.khmerText.length);
        const share = (basis / totalChars) * segDur;
        const subStart = Number(cursor.toFixed(2));
        const subEnd =
          pIdx === phrasePairs.length - 1
            ? endSec
            : Number(Math.min(endSec - 0.1, Math.max(subStart + 0.65, cursor + share)).toFixed(2));
        cursor = Math.min(endSec, subEnd + 0.05);

        let subKm = pair.khmerText;
        if (
          pair.originalText &&
          subKm === pair.originalText &&
          !containsKhmerScript(subKm)
        ) {
          subKm = "";
        }

        cues.push({
          id: `vt_seg_${batchId}_${cues.length}`,
          startSec: subStart,
          endSec: Math.max(subStart + 0.5, subEnd),
          speakerId: char.id,
          speakerName: char.name,
          speakerGender: char.gender,
          speakerAgeGroup: char.ageGroup || resolvedAgeGroup,
          chineseText: pair.originalText || subKm,
          khmerText: subKm,
          voiceId: char.defaultVoiceId,
          emotion: "natural",
          breathLevel: "natural",
          preset: "storyteller",
          fitToCue: true,
        });
      }
      continue;
    }

    cues.push({
      id: `vt_seg_${batchId}_${cues.length}`,
      startSec,
      endSec,
      speakerId: char.id,
      speakerName: char.name,
      speakerGender: char.gender,
      speakerAgeGroup: char.ageGroup || resolvedAgeGroup,
      chineseText: orig || km,
      khmerText: km,
      voiceId: char.defaultVoiceId,
      emotion: "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    });
  }

  return {
    cues,
    characters: Array.from(charBySpeakerId.values()),
  };
}

export interface DictatedCueOptions {
  originalText?: string;
  idPrefix?: string;
  phrases?: TimedPhraseInput[];
}

export function buildDramaCuesFromTimedPhrases(
  phrases: TimedPhraseInput[],
  defaultChar: CharacterProfile,
  baseStartSec = 0,
  idPrefix = "vt_phrase"
): DramaCue[] {
  const batchId = Date.now();
  const cues: DramaCue[] = [];
  let cursor = Math.max(0, baseStartSec);

  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    const cleanOrig = (p.originalText || "").trim();
    const cleanKmRaw = (p.khmerText || "").trim();
    const resolvedOrig = cleanOrig || cleanKmRaw;
    if (!resolvedOrig) continue;

    let resolvedKm = cleanKmRaw;
    if (!resolvedKm) {
      resolvedKm = containsKhmerScript(resolvedOrig) ? resolvedOrig : "";
    } else if (
      cleanOrig &&
      cleanKmRaw === cleanOrig &&
      !containsKhmerScript(cleanKmRaw)
    ) {
      resolvedKm = "";
    }

    const hasExplicitTiming =
      Number.isFinite(p.startSec) &&
      Number.isFinite(p.endSec) &&
      p.endSec > p.startSec + 0.15;
    const basisLen = Math.max(resolvedOrig.length, resolvedKm.length);
    const estDur = Math.max(1.4, Math.min(6.8, Number((basisLen / 11).toFixed(2))));

    const startSec = hasExplicitTiming
      ? Number(Math.max(cursor, baseStartSec + p.startSec).toFixed(2))
      : Number(cursor.toFixed(2));
    const endSec = hasExplicitTiming
      ? Number(Math.max(startSec + 0.55, baseStartSec + p.endSec).toFixed(2))
      : Number((startSec + estDur).toFixed(2));
    cursor = Number((endSec + 0.08).toFixed(2));

    cues.push({
      id: `${idPrefix}_${batchId}_${i}`,
      startSec,
      endSec,
      speakerId: defaultChar.id,
      speakerName: p.speakerLabel?.trim() || defaultChar.name,
      speakerGender:
        p.gender === "male"
          ? "male"
          : p.gender === "female"
          ? "female"
          : defaultChar.gender,
      speakerAgeGroup: p.ageGroup
        ? normalizeSpeakerAgeGroup(p.ageGroup, p.speakerLabel)
        : defaultChar.ageGroup || "adult",
      chineseText: resolvedOrig,
      khmerText: resolvedKm,
      voiceId: defaultChar.defaultVoiceId,
      emotion: defaultChar.defaultEmotion || "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    });
  }

  return cues;
}

/**
 * Splits Khmer Voice Typing text (and optional original source script) into sequential DramaCue[] entries
 * ready for ApsaraDub តារាងបកប្រែ and Timeline.
 */
export function buildDramaCuesFromDictatedText(
  text: string,
  defaultChar: CharacterProfile,
  baseStartSec = 0,
  options?: DictatedCueOptions
): DramaCue[] {
  if (options?.phrases && options.phrases.length > 0) {
    const phraseCues = buildDramaCuesFromTimedPhrases(
      options.phrases,
      defaultChar,
      baseStartSec,
      options.idPrefix || "vt_txt"
    );
    if (phraseCues.length > 0) return phraseCues;
  }

  const pairs = alignPairedText(text, options?.originalText);
  if (pairs.length === 0) return [];

  const batchId = Date.now();
  const idPrefix = options?.idPrefix || "vt_txt";
  let cursor = Math.max(0, baseStartSec);
  const cues: DramaCue[] = [];

  for (let idx = 0; idx < pairs.length; idx++) {
    const resolvedOrig = pairs[idx].originalText.trim();
    if (!resolvedOrig) continue;

    let resolvedKm = pairs[idx].khmerText.trim();
    if (!resolvedKm) {
      resolvedKm = containsKhmerScript(resolvedOrig) ? resolvedOrig : "";
    } else if (
      resolvedKm === resolvedOrig &&
      !containsKhmerScript(resolvedKm)
    ) {
      resolvedKm = "";
    }

    const basisLen = Math.max(resolvedOrig.length, resolvedKm.length);
    const estDur = Math.max(1.6, Math.min(6.5, Number((basisLen / 11).toFixed(2))));
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((startSec + estDur).toFixed(2));
    cursor = Number((endSec + 0.14).toFixed(2));

    cues.push({
      id: `${idPrefix}_${batchId}_${idx}`,
      startSec,
      endSec,
      speakerId: defaultChar.id,
      speakerName: defaultChar.name,
      speakerGender: defaultChar.gender,
      speakerAgeGroup: defaultChar.ageGroup || "adult",
      chineseText: resolvedOrig,
      khmerText: resolvedKm,
      voiceId: defaultChar.defaultVoiceId,
      emotion: defaultChar.defaultEmotion || "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    });
  }

  return cues;
}

/**
 * Builds a single sequential DramaCue from a live Khmer Voice Typing captured phrase.
 */
export function buildSinglePhraseCueFromVoiceTyping(params: {
  originalText: string;
  khmerText?: string;
  defaultChar: CharacterProfile;
  existingCues: DramaCue[];
  durationSec?: number;
}): DramaCue | null {
  const cleanOrig = params.originalText.trim();
  const cleanKmRaw = (params.khmerText || "").trim();
  const resolvedOrig = cleanOrig || cleanKmRaw;
  if (!resolvedOrig) return null;

  let resolvedKm = cleanKmRaw;
  if (!resolvedKm) {
    resolvedKm = containsKhmerScript(resolvedOrig) ? resolvedOrig : "";
  } else if (
    cleanOrig &&
    cleanKmRaw === cleanOrig &&
    !containsKhmerScript(cleanKmRaw)
  ) {
    resolvedKm = "";
  }

  const lastEnd =
    params.existingCues.length > 0
      ? Math.max(...params.existingCues.map((c) => c.endSec))
      : 0;
  const startSec = Number(
    (params.existingCues.length > 0 ? lastEnd + 0.15 : 0).toFixed(2)
  );
  const basisLen = Math.max(resolvedOrig.length, resolvedKm.length);
  const estDur = Math.max(
    1.6,
    Math.min(8, params.durationSec || Number((basisLen / 11).toFixed(2)))
  );
  const endSec = Number((startSec + estDur).toFixed(2));

  return {
    id: `vt_live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    startSec,
    endSec,
    speakerId: params.defaultChar.id,
    speakerName: params.defaultChar.name,
    speakerGender: params.defaultChar.gender,
    speakerAgeGroup: params.defaultChar.ageGroup || "adult",
    chineseText: resolvedOrig,
    khmerText: resolvedKm,
    voiceId: params.defaultChar.defaultVoiceId,
    emotion: params.defaultChar.defaultEmotion || "natural",
    breathLevel: "natural",
    preset: "storyteller",
    fitToCue: true,
  };
}
