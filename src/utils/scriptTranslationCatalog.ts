export type ScriptTranslationLangCode =
  | "km"
  | "en"
  | "zh"
  | "ja"
  | "th"
  | "ko"
  | "vi"
  | "tl"
  | "id"
  | "ms"
  | "hi";

export interface ScriptTranslationLanguageMeta {
  code: ScriptTranslationLangCode;
  labelKh: string;
  nativeLabel: string;
  shortTag: string;
}

export const SCRIPT_TRANSLATION_LANGUAGES: ScriptTranslationLanguageMeta[] = [
  { code: "km", labelKh: "ខ្មែរ", nativeLabel: "ភាសាខ្មែរ", shortTag: "KM" },
  { code: "en", labelKh: "អង់គ្លេស", nativeLabel: "English", shortTag: "EN" },
  { code: "zh", labelKh: "ចិន", nativeLabel: "中文", shortTag: "ZH" },
  { code: "ja", labelKh: "ជប៉ុន", nativeLabel: "日本語", shortTag: "JA" },
  { code: "th", labelKh: "ថៃ", nativeLabel: "ภาษาไทย", shortTag: "TH" },
  { code: "ko", labelKh: "កូរ៉េ", nativeLabel: "한국어", shortTag: "KO" },
  { code: "vi", labelKh: "វៀតណាម", nativeLabel: "Tiếng Việt", shortTag: "VI" },
  { code: "tl", labelKh: "ហ្វីលីពីន", nativeLabel: "Filipino", shortTag: "FIL" },
  { code: "id", labelKh: "ឥណ្តូនេស៊ី", nativeLabel: "Bahasa Indonesia", shortTag: "ID" },
  { code: "ms", labelKh: "ម៉ាឡេស៊ី", nativeLabel: "Bahasa Melayu", shortTag: "MS" },
  { code: "hi", labelKh: "ឥណ្ឌា", nativeLabel: "हिन्दी", shortTag: "HI" },
];
