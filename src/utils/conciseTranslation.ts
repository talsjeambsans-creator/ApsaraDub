export type TranslationToneStyle = "concise" | "natural";

export function buildTranslationSystemInstruction(params: {
  targetLangCode: string;
  targetLangDesc: string;
  isKhmerTarget: boolean;
  genreGuide: string;
  toneStyle?: string;
}): string {
  const {
    targetLangDesc,
    isKhmerTarget,
    genreGuide,
    toneStyle = "natural",
  } = params;

  const isConcise = toneStyle === "concise";
  const toneGuide = isConcise
    ? [
        "CONCISE FAITHFUL MODE (MANDATORY): Translate each line as SHORT, DIRECT, and COMPACT as natural speech allows (~35-50% shorter than wordy prose) while preserving 100% of the ORIGINAL MEANING (អត្ថន័យដើមនៅដដែល).",
        "STRICT MEANING RULES: Keep every core fact, subject/object, condition, negation, question, tense, and emotional intent intact. NEVER add extra filler words, flowery padding, or explanations, and NEVER drop essential meaning or split one cue into multiple bloated sentences.",
        'CONCISE EXAMPLE: "末将不敢忘却边关誓言，只求公主此生安好。" -> EN: "I keep my frontier oath—I only wish you safe." (short, exact meaning, zero padding).',
      ].join("\n")
    : "Make the dialogue expressive, natural, and deeply dramatic.";

  if (isKhmerTarget) {
    return `Elite Chinese-to-Khmer TV drama translation & dubbing adapter.
${genreGuide}
${toneGuide}
Preserve each "id", translate "chineseText" into fluent pure Khmer ("km"), infer/keep "n" (Khmer speakerName), "g" ("f"|"m"), "a" ("child"|"teen"|"adult"|"senior"), and "m" (natural|happy_laugh|sad_tearful|crying_sobbing|angry_intense|surprised_gasp|whisper_secret|empathetic_comfort).`;
  }

  return `Elite TV drama dialogue translator into ${targetLangDesc}.
${genreGuide}
${toneGuide}
Preserve each "id", translate "chineseText" accurately into ${targetLangDesc} inside "tr", keep/infer "n" (speakerName), "g" ("f"|"m"), "a" ("child"|"teen"|"adult"|"senior"), and "m" (natural|happy_laugh|sad_tearful|crying_sobbing|angry_intense|surprised_gasp|whisper_secret|empathetic_comfort).`;
}

function preserveInitialCase(match: string, replacement: string): string {
  if (!match) return replacement;
  const first = match.charAt(0);
  if (first >= "A" && first <= "Z") {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

const ENGLISH_VERBOSE_PATTERNS: Array<[RegExp, string]> = [
  [/\bin order to\b/gi, "to"],
  [/\bfor the purpose of\b/gi, "for"],
  [/\bdue to the fact that\b/gi, "because"],
  [/\bin spite of the fact that\b/gi, "although"],
  [/\bat this moment in time\b/gi, "now"],
  [/\bat the present time\b/gi, "now"],
  [/\bis able to\b/gi, "can"],
  [/\bare able to\b/gi, "can"],
  [/\bwas able to\b/gi, "could"],
  [/\bwere able to\b/gi, "could"],
  [/\bit is necessary to\b/gi, "must"],
  [/\bhas the ability to\b/gi, "can"],
  [/\bhave the ability to\b/gi, "can"],
];

const KHMER_VERBOSE_PATTERNS: Array<[RegExp, string]> = [
  [/នៅក្នុងពេលបច្ចុប្បន្ននេះ/g, "ឥឡូវនេះ"],
  [/នាពេលបច្ចុប្បន្ននេះ/g, "ឥឡូវនេះ"],
  [/ដោយសារតែមូលហេតុថា/g, "ដោយសារ"],
  [/ក្នុងគោលបំណងដើម្បី/g, "ដើម្បី"],
  [/ដើម្បីធ្វើការ/g, "ដើម្បី"],
  [/ប្រសិនបើមាននរណាម្នាក់/g, "បើមានអ្នកណា"],
  [/ទោះបីជាយ៉ាងណាក៏ដោយ/g, "ទោះយ៉ាងណា"],
];

/**
 * Conservatively tightens redundant filler phrases (especially from literal keyless
 * translation) without stripping names, negations, questions, or core meaning.
 */
export function condenseTranslationPreserveMeaning(
  text: string,
  targetLang = "km"
): string {
  let out = String(text || "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
  if (!out) return "";

  const lang = targetLang.trim().toLowerCase();
  if (lang === "en") {
    for (const [pattern, replacement] of ENGLISH_VERBOSE_PATTERNS) {
      out = out.replace(pattern, (m) => preserveInitialCase(m, replacement));
    }
  } else if (lang === "km" || lang === "khmer") {
    for (const [pattern, replacement] of KHMER_VERBOSE_PATTERNS) {
      out = out.replace(pattern, replacement);
    }
  }

  return out
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}
