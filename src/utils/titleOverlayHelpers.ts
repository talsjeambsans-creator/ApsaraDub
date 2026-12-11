export type TitleOverlayStyle =
  | "imperial_gold"
  | "crimson_drama"
  | "cinema_neon"
  | "glass_modern"
  | "royal_banner"
  | "outline_clean";

export type TitleEpisodeBadgeStyle =
  | "gold_pill"
  | "ribbon_flag"
  | "box_stamp"
  | "neon_tag"
  | "minimal_sep";

export type TitleAnimationStyle =
  | "none"
  | "fade_in"
  | "slide_down"
  | "float"
  | "pulse"
  | "shimmer";

export type TitleColorPresetKey =
  | "gold_amber"
  | "ruby_red"
  | "jade_emerald"
  | "sky_cyan"
  | "royal_purple"
  | "pure_white";

export type TitlePositionPreset =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center"
  | "bottom-left"
  | "bottom-center"
  | "custom";

export type TitleTimingMode = "always" | "intro" | "range";

export interface TitleOverlayConfig {
  enabled: boolean;
  titleText: string;
  subtitleText: string;
  showEpisode: boolean;
  episodePrefix: string;
  episodeNumber: number;
  episodePadDigits: number;
  episodeCustomText: string;
  autoIncrementBatch: boolean;
  style: TitleOverlayStyle;
  episodeBadgeStyle: TitleEpisodeBadgeStyle;
  colorPreset: TitleColorPresetKey;
  animation: TitleAnimationStyle;
  positionPreset: TitlePositionPreset;
  align: "left" | "center" | "right";
  xPct: number;
  yPct: number;
  scale: number;
  strokeWidth: number;
  opacity: number;
  timingMode: TitleTimingMode;
  introSec: number;
  startSec: number;
  endSec: number;
}

export const TITLE_STYLE_PRESETS: Array<{
  key: TitleOverlayStyle;
  label: string;
  desc: string;
}> = [
  { key: "imperial_gold", label: "មាសរាជវាំង", desc: "អក្សរមាសភ្លឺចែងចាំង" },
  { key: "crimson_drama", label: "បូរឿងភាគ", desc: "ផ្ទៃក្រហមទុំស្តង់ដារឿងភាគ" },
  { key: "cinema_neon", label: "ភាពយន្តភ្លឺ", desc: "ពន្លឺ Neon ដិតច្បាស់" },
  { key: "glass_modern", label: "កញ្ចក់ទំនើប", desc: "ផ្ទៃកញ្ចក់ថ្លាទំនើប" },
  { key: "royal_banner", label: "ផ្ទាំងស្តង់ដា", desc: "បន្ទះបញ្ឈរលម្អស្អាត" },
  { key: "outline_clean", label: "អក្សរគ្មានផ្ទៃ", desc: "អក្សរស្អាតគ្មានផ្ទៃក្រោយ" },
];

export const EPISODE_BADGE_PRESETS: Array<{
  key: TitleEpisodeBadgeStyle;
  label: string;
}> = [
  { key: "gold_pill", label: "មូលស្អាត" },
  { key: "ribbon_flag", label: "ទង់ជ្រុង" },
  { key: "box_stamp", label: "ប្រអប់រឹង" },
  { key: "neon_tag", label: "ស៊ុមភ្លឺ" },
  { key: "minimal_sep", label: "បន្ទាត់បំបែក" },
];

export const TITLE_ANIMATION_PRESETS: Array<{
  key: TitleAnimationStyle;
  label: string;
}> = [
  { key: "none", label: "ធម្មតា" },
  { key: "fade_in", label: "ផុសឡើង" },
  { key: "slide_down", label: "រំកិលចុះ" },
  { key: "float", label: "អណ្តែត" },
  { key: "pulse", label: "លោតស្រាល" },
  { key: "shimmer", label: "ភ្លឺរលោង" },
];

export interface TitleColorTheme {
  label: string;
  titleColor: string;
  titleColorEnd: string;
  subtitleColor: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  cardBg: string;
  cardBorder: string;
  glow: string;
  stroke: string;
}

export const TITLE_COLOR_PRESETS: Record<TitleColorPresetKey, TitleColorTheme> = {
  gold_amber: {
    label: "មាសរាជវាំង",
    titleColor: "#FEF08A",
    titleColorEnd: "#F59E0B",
    subtitleColor: "#FDE68A",
    accentBg: "#D97706",
    accentBorder: "#FDE047",
    accentText: "#0F172A",
    cardBg: "rgba(18, 12, 6, 0.82)",
    cardBorder: "rgba(251, 191, 36, 0.65)",
    glow: "rgba(245, 158, 11, 0.78)",
    stroke: "#241102",
  },
  ruby_red: {
    label: "ក្រហមទុំ",
    titleColor: "#FFFFFF",
    titleColorEnd: "#FDA4AF",
    subtitleColor: "#FECDD3",
    accentBg: "#DC2626",
    accentBorder: "#FB7185",
    accentText: "#FFFFFF",
    cardBg: "rgba(42, 8, 14, 0.86)",
    cardBorder: "rgba(244, 63, 94, 0.72)",
    glow: "rgba(225, 29, 72, 0.8)",
    stroke: "#2C040B",
  },
  jade_emerald: {
    label: "បៃតងមរកត",
    titleColor: "#ECFDF5",
    titleColorEnd: "#6EE7B7",
    subtitleColor: "#A7F3D0",
    accentBg: "#059669",
    accentBorder: "#34D399",
    accentText: "#FFFFFF",
    cardBg: "rgba(6, 26, 20, 0.84)",
    cardBorder: "rgba(52, 211, 153, 0.68)",
    glow: "rgba(16, 185, 129, 0.76)",
    stroke: "#022017",
  },
  sky_cyan: {
    label: "ខៀវភ្លឺ",
    titleColor: "#F0F9FF",
    titleColorEnd: "#7DD3FC",
    subtitleColor: "#BAE6FD",
    accentBg: "#0284C7",
    accentBorder: "#38BDF8",
    accentText: "#FFFFFF",
    cardBg: "rgba(8, 22, 38, 0.84)",
    cardBorder: "rgba(56, 189, 248, 0.68)",
    glow: "rgba(56, 189, 248, 0.8)",
    stroke: "#061828",
  },
  royal_purple: {
    label: "ស្វាយរាជ",
    titleColor: "#FAF5FF",
    titleColorEnd: "#D8B4FE",
    subtitleColor: "#E9D5FF",
    accentBg: "#7C3AED",
    accentBorder: "#C084FC",
    accentText: "#FFFFFF",
    cardBg: "rgba(24, 10, 42, 0.84)",
    cardBorder: "rgba(192, 132, 252, 0.68)",
    glow: "rgba(168, 85, 247, 0.8)",
    stroke: "#18062E",
  },
  pure_white: {
    label: "សស្អាត",
    titleColor: "#FFFFFF",
    titleColorEnd: "#E2E8F0",
    subtitleColor: "#CBD5E1",
    accentBg: "#F8FAFC",
    accentBorder: "#E2E8F0",
    accentText: "#0F172A",
    cardBg: "rgba(11, 14, 20, 0.82)",
    cardBorder: "rgba(248, 250, 252, 0.55)",
    glow: "rgba(255, 255, 255, 0.58)",
    stroke: "#05070B",
  },
};

export const TITLE_POSITION_PRESETS: Array<{
  key: Exclude<TitlePositionPreset, "custom">;
  label: string;
  xPct: number;
  yPct: number;
  align: "left" | "center" | "right";
}> = [
  { key: "top-left", label: "លើឆ្វេង", xPct: 24, yPct: 12, align: "left" },
  { key: "top-center", label: "លើកណ្តាល", xPct: 50, yPct: 12, align: "center" },
  { key: "top-right", label: "លើស្តាំ", xPct: 76, yPct: 12, align: "right" },
  { key: "center", label: "កណ្តាល", xPct: 50, yPct: 48, align: "center" },
  { key: "bottom-left", label: "ក្រោមឆ្វេង", xPct: 24, yPct: 80, align: "left" },
  { key: "bottom-center", label: "ក្រោមកណ្តាល", xPct: 50, yPct: 80, align: "center" },
];

export const DEFAULT_TITLE_OVERLAY_CONFIG: TitleOverlayConfig = {
  enabled: false,
  titleText: "កំពូលរឿងភាគចិនពិសេស",
  subtitleText: "បកប្រែ និងបញ្ចូលសំឡេងខ្មែរ",
  showEpisode: true,
  episodePrefix: "ភាគទី",
  episodeNumber: 0,
  episodePadDigits: 2,
  episodeCustomText: "",
  autoIncrementBatch: false,
  style: "imperial_gold",
  episodeBadgeStyle: "gold_pill",
  colorPreset: "gold_amber",
  animation: "slide_down",
  positionPreset: "top-left",
  align: "left",
  xPct: 24,
  yPct: 12,
  scale: 1,
  strokeWidth: 4,
  opacity: 0.98,
  timingMode: "always",
  introSec: 8,
  startSec: 0,
  endSec: 12,
};

export function formatEpisodeLabel(
  cfg: Pick<
    TitleOverlayConfig,
    "showEpisode" | "episodePrefix" | "episodeNumber" | "episodePadDigits" | "episodeCustomText"
  >
): string {
  if (!cfg.showEpisode) return "";
  const custom = (cfg.episodeCustomText || "").trim();
  if (custom) return custom;
  const num = Math.max(0, Math.floor(Number.isFinite(cfg.episodeNumber) ? cfg.episodeNumber : 0));
  const pad = Math.min(4, Math.max(1, Math.floor(cfg.episodePadDigits || 2)));
  const prefix = cfg.episodePrefix ?? "ភាគទី";
  return `${prefix}${String(num).padStart(pad, "0")}`;
}

export function isTitleOverlayVisibleAt(
  cfg: TitleOverlayConfig,
  timeSec: number
): boolean {
  if (!cfg.enabled) return false;
  const hasContent = Boolean(
    cfg.titleText.trim() || cfg.subtitleText.trim() || formatEpisodeLabel(cfg)
  );
  if (!hasContent) return false;
  if (cfg.timingMode === "always") return true;
  if (cfg.timingMode === "intro") {
    const limit = Math.max(1, cfg.introSec || 8);
    return timeSec >= 0 && timeSec <= limit;
  }
  return timeSec >= cfg.startSec && timeSec <= Math.max(cfg.startSec + 0.5, cfg.endSec);
}

export function resolveTitleConfigForBatchItem(
  cfg: TitleOverlayConfig,
  batchIndex: number
): TitleOverlayConfig {
  if (!cfg.enabled || !cfg.autoIncrementBatch || batchIndex <= 0) {
    return cfg;
  }
  return {
    ...cfg,
    episodeCustomText: "",
    episodeNumber: Math.max(0, Math.floor(cfg.episodeNumber || 0) + batchIndex),
  };
}

export function extractTitleSuggestionFromFilename(filename: string): {
  titleText: string;
  episodeNumber: number | null;
} {
  const base = filename.replace(/\.[^.]+$/, "").trim();
  const epMatch =
    base.match(/(?:ភាគទី|ភាគ|ep(?:isode)?|e)\s*[-_.]?\s*(\d{1,3})/i) ||
    base.match(/\b(\d{1,2})\b(?=\s*$)/);
  const episodeNumber = epMatch ? Number(epMatch[1]) : null;
  const cleaned = base
    .replace(/(?:ភាគទី|ភាគ|ep(?:isode)?)\s*[-_.]?\s*\d{1,3}/gi, " ")
    .replace(/[_]+/g, " ")
    .replace(/\b(?:1080p|720p|4k|2k|8k|hd|fhd|uhd|x264|x265|h264|hevc|web-dl)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return {
    titleText: cleaned || base,
    episodeNumber: Number.isFinite(episodeNumber) ? episodeNumber : null,
  };
}
