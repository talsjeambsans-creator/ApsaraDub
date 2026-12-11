export interface VoiceCommandRule {
  triggers: string[];
  replacement: string;
  labelKh: string;
  preview: string;
  isUndo?: boolean;
}

export const KHMER_VOICE_COMMANDS: VoiceCommandRule[] = [
  {
    triggers: ["សញ្ញាខណ្ឌ", "ខណ្ឌ", "ចប់ប្រយោគ"],
    replacement: "។",
    labelKh: "ខណ្ឌ / ចប់ប្រយោគ",
    preview: "។",
  },
  {
    triggers: ["សញ្ញាសួរ"],
    replacement: "?",
    labelKh: "សញ្ញាសួរ",
    preview: "?",
  },
  {
    triggers: ["សញ្ញាឧទាន"],
    replacement: "!",
    labelKh: "សញ្ញាឧទាន",
    preview: "!",
  },
  {
    triggers: ["សញ្ញាក្បៀស", "ក្បៀស"],
    replacement: ",",
    labelKh: "ក្បៀស",
    preview: ",",
  },
  {
    triggers: ["ចំណុចពីរ"],
    replacement: ":",
    labelKh: "ចំណុចពីរ",
    preview: ":",
  },
  {
    triggers: ["បន្ទាត់ថ្មី", "ចុះបន្ទាត់"],
    replacement: "\n",
    labelKh: "ចុះបន្ទាត់ / បន្ទាត់ថ្មី",
    preview: "↵",
  },
  {
    triggers: ["កថាខណ្ឌថ្មី"],
    replacement: "\n\n",
    labelKh: "កថាខណ្ឌថ្មី",
    preview: "¶",
  },
  {
    triggers: ["ដកឃ្លា"],
    replacement: " ",
    labelKh: "ដកឃ្លា",
    preview: "␣",
  },
  {
    triggers: ["លុបពាក្យចុងក្រោយ", "លុបប្រយោគចុងក្រោយ"],
    replacement: "",
    labelKh: "លុបប្រយោគចុងក្រោយ",
    preview: "⌫",
    isUndo: true,
  },
];

export interface ProcessedSpeechResult {
  action: "insert" | "undo";
  text: string;
}

export function stripStrayThaiFromKhmer(text: string): string {
  return text
    .replace(/[\u0E00-\u0E7F]+/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function polishKhmerDeterministic(text: string): string {
  return stripStrayThaiFromKhmer(text)
    .replace(/[，、]/g, ", ")
    .replace(/[。]/g, "។ ")
    .replace(/[！]/g, "!")
    .replace(/[？]/g, "?")
    .replace(/[：]/g, "៖ ")
    .replace(/\s+([។ៗ៖,!?.])/g, "$1")
    .replace(/([។!?])([^\s\n។!?])/g, "$1 $2")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function processKhmerVoiceText(
  rawText: string,
  enableVoiceCommands: boolean
): ProcessedSpeechResult {
  let processed = stripStrayThaiFromKhmer(rawText);
  if (!processed) {
    return { action: "insert", text: "" };
  }

  if (!enableVoiceCommands) {
    return { action: "insert", text: processed };
  }

  const undoRule = KHMER_VOICE_COMMANDS.find((r) => r.isUndo);
  if (undoRule && undoRule.triggers.some((t) => processed === t)) {
    return { action: "undo", text: "" };
  }

  for (const rule of KHMER_VOICE_COMMANDS) {
    if (rule.isUndo) continue;
    for (const trigger of rule.triggers) {
      if (processed === trigger) {
        return { action: "insert", text: rule.replacement };
      }
      const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, "g");
      processed = processed.replace(regex, (_match, prefix) => {
        if (
          rule.replacement === "\n" ||
          rule.replacement === "\n\n" ||
          rule.replacement === "។" ||
          rule.replacement === "?" ||
          rule.replacement === "!" ||
          rule.replacement === "," ||
          rule.replacement === ":"
        ) {
          return rule.replacement;
        }
        return `${prefix}${rule.replacement}`;
      });
    }
  }

  return { action: "insert", text: processed };
}

export function appendKhmerSegment(
  existingText: string,
  segment: string,
  autoSpacePhrases: boolean
): string {
  if (!segment) return existingText;

  if (
    segment === "។" ||
    segment === "?" ||
    segment === "!" ||
    segment === "," ||
    segment === ":" ||
    segment === "\n" ||
    segment === "\n\n" ||
    segment === " "
  ) {
    return existingText.replace(/[ ]+$/, "") + segment;
  }

  if (!existingText) return segment;

  const lastChar = existingText[existingText.length - 1];
  if (
    lastChar === "\n" ||
    lastChar === " " ||
    lastChar === "\t" ||
    lastChar === "(" ||
    lastChar === "«"
  ) {
    return existingText + segment;
  }

  if (autoSpacePhrases) {
    return `${existingText} ${segment}`;
  }

  if (
    lastChar === "។" ||
    lastChar === "?" ||
    lastChar === "!" ||
    lastChar === ":"
  ) {
    return `${existingText} ${segment}`;
  }

  return existingText + segment;
}

export function countKhmerWordsAndChars(text: string): {
  chars: number;
  words: number;
  lines: number;
} {
  const trimmed = text.trim();
  const chars = text.length;
  const lines = text ? text.split(/\r?\n/).length : 0;
  if (!trimmed) return { chars: 0, words: 0, lines: 0 };

  try {
    const IntlAny = Intl as unknown as {
      Segmenter?: new (
        locale: string,
        opts: { granularity: "word" | "grapheme" | "sentence" }
      ) => {
        segment: (
          input: string
        ) => Iterable<{ segment: string; isWordLike?: boolean }>;
      };
    };
    if (IntlAny.Segmenter) {
      const segmenter = new IntlAny.Segmenter("km", { granularity: "word" });
      let wordCount = 0;
      for (const seg of segmenter.segment(trimmed)) {
        if (seg.isWordLike) wordCount += 1;
      }
      return { chars, words: wordCount, lines };
    }
  } catch {
    // Fallback below
  }

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return { chars, words, lines };
}
