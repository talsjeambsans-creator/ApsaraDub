import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Film,
  History,
  Languages,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Subtitles,
  TableProperties,
  Trash2,
  Upload,
  Users,
  Wand2,
  Zap,
} from "lucide-react";
import type { ListenModelProfile } from "../types/drama";
import { isKeylessVoiceTypingProfile } from "../types/drama";
import {
  type ActiveSpeechSession,
  analyzeSpeakersInAudioBlob,
  analyzeSpeakersInMediaFile,
  detectScriptLanguageCode,
  formatDiarizedScript,
  formatDiarizedSrt,
  formatTimestampSec,
  isBrowserSpeechSupported,
  polishKhmerText,
  resolveSourceLanguageMeta,
  SOURCE_VOICE_LANGUAGES,
  type SourceVoiceLanguage,
  type SpeakerAgeGroup,
  type SpeakerGender,
  type SpeakerSegment,
  type SpeechApiEngine,
  type SpeechEngineMode,
  type SpeechLanguageMode,
  startBrowserKhmerSpeech,
  startFlashLiteMicSpeech,
  startGeminiLiveSpeech,
  startKeylessMicChunkSpeech,
  startWavClipRecorder,
  TARGET_TRANSLATION_LANGUAGES,
  type TimedPhraseSegment,
  transcribeAudioBlobDetailed,
  transcribeMediaFileDetailed,
  type TranslatedOutputItem,
  translateSpeakerSegments,
  translateTranscriptMultilingual,
  type VoiceAnalysisPrecision,
  type WavClipRecorder,
} from "../services/khmerSpeech";
import {
  appendKhmerSegment,
  countKhmerWordsAndChars,
  KHMER_VOICE_COMMANDS,
  processKhmerVoiceText,
} from "../utils/khmerVoiceCommands";
import {
  buildSpeakerTranslationFilename,
  buildTranslationSubtitleFilename,
  containsKhmerScript,
  formatDefaultKhmerSpeakerLabel,
  formatSpeakerTranslationsSubtitle,
  formatSpeakerTranslationsTxt,
  formatTranslatedItemsSubtitle,
  hasTranslatedSpeakerSegments,
  isGenericDefaultSpeakerLabel,
  normalizeSpeakerAgeGroup,
  type SpeakerTranslationExportMode,
  type SubtitleExportFormat,
} from "../utils/speakerBridge";
import { computeWordCountSmart } from "../utils/voiceTypingPrecision";
import { ConfirmDialog } from "./ConfirmDialog";
import { LiveAudioMeter } from "./LiveAudioMeter";

type VoiceTypingSubTab = "studio" | "commands" | "history";

interface SavedDraft {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

interface PendingConfirmAction {
  type: "clear-editor" | "delete-draft";
  title: string;
  description: string;
  confirmLabel: string;
  tone: "primary" | "danger";
  payload?: string;
}

export interface AutoCaptureToScriptTablePayload {
  mode: "append-phrase" | "replace-from-text" | "replace-from-speakers";
  originalText?: string;
  khmerText?: string;
  phrases?: TimedPhraseSegment[];
  segments?: SpeakerSegment[];
  langView?: string;
  openTable?: boolean;
}

export interface KhmerVoiceTypingViewProps {
  activeListenProfile: ListenModelProfile;
  onSelectListenProfile: (profile: ListenModelProfile) => void;
  selectedCueLabel?: string | null;
  scriptCueCount?: number;
  hasStudioMedia?: boolean;
  studioMediaName?: string;
  incomingText?: string;
  incomingOriginalText?: string;
  onSendTextToTimeline: (
    text: string,
    originalText?: string,
    phrases?: TimedPhraseSegment[]
  ) => void;
  onInsertIntoSelectedCue?: (text: string) => void;
  onSendSpeakersToTimeline: (segments: SpeakerSegment[], langView: string) => void;
  onAutoCaptureToScriptTable?: (payload: AutoCaptureToScriptTablePayload) => void;
  onGetStudioMediaFile?: () => Promise<File | null>;
  onCaptureOriginalFromStudio?: () => Promise<{
    originalText: string;
    khmerText: string;
    segments?: SpeakerSegment[];
    sentCount?: number;
  } | void>;
  onOpenScriptTable?: () => void;
}

const DRAFT_STORAGE_KEY = "apsaradub_voice_typing_draft_v1";
const HISTORY_STORAGE_KEY = "apsaradub_voice_typing_history_v1";
const AUTO_SCRIPT_STORAGE_KEY = "apsaradub_vt_auto_script_v1";
const SOURCE_LANG_STORAGE_KEY = "apsaradub_vt_source_lang_v1";
const TRANSLATE_KM_STORAGE_KEY = "apsaradub_vt_translate_km_v1";
const PRECISION_STORAGE_KEY = "apsaradub_vt_precision_v1";
const GLOSSARY_STORAGE_KEY = "apsaradub_vt_glossary_v1";
const AUTO_SPEAKERS_STORAGE_KEY = "apsaradub_vt_auto_speakers_v1";

const QUICK_PUNCTUATION = [
  { label: "។", value: "។ ", title: "សញ្ញាខណ្ឌ" },
  { label: "ៗ", value: "ៗ", title: "លេខទោ" },
  { label: "?", value: "? ", title: "សញ្ញាសួរ" },
  { label: "!", value: "! ", title: "សញ្ញាឧទាន" },
  { label: "«»", value: "«»", title: "សញ្ញាអញ្ញប្រកាស" },
  { label: "↵", value: "\n", title: "ចុះបន្ទាត់ថ្មី" },
];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatIsoDate(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("km-KH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

interface OnOffToggleButtonProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
  tone?: "emerald" | "amber" | "indigo";
  compact?: boolean;
}

const OnOffToggleButton: React.FC<OnOffToggleButtonProps> = ({
  checked,
  onToggle,
  label,
  tone = "amber",
  compact = false,
}) => {
  const activeContainer =
    tone === "emerald"
      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/20"
      : tone === "indigo"
      ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-100 hover:bg-indigo-500/20"
      : "border-amber-400/50 bg-amber-500/15 text-amber-100 hover:bg-amber-500/20";

  const activeTrack =
    tone === "emerald"
      ? "bg-emerald-500"
      : tone === "indigo"
      ? "bg-indigo-500"
      : "bg-amber-500";

  const activeBadge =
    tone === "emerald"
      ? "bg-emerald-500/25 text-emerald-200 border-emerald-400/40"
      : tone === "indigo"
      ? "bg-indigo-500/25 text-indigo-200 border-indigo-400/40"
      : "bg-amber-500/25 text-amber-200 border-amber-400/40";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`inline-flex items-center gap-2 rounded-xl border transition-all cursor-pointer select-none ${
        compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
      } font-semibold ${
        checked
          ? activeContainer
          : "border-white/15 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? activeTrack : "bg-slate-700"
        }`}
      >
        <span
          className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-3.5" : "translate-x-0"
          }`}
        />
      </span>
      <span>{label}</span>
      <span
        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-none ${
          checked
            ? activeBadge
            : "border-white/10 bg-slate-800/80 text-slate-400"
        }`}
      >
        {checked ? "បើក" : "បិទ"}
      </span>
    </button>
  );
};

export const KhmerVoiceTypingView: React.FC<KhmerVoiceTypingViewProps> = ({
  activeListenProfile,
  onSelectListenProfile,
  selectedCueLabel,
  scriptCueCount = 0,
  hasStudioMedia = false,
  studioMediaName,
  incomingText,
  incomingOriginalText,
  onSendTextToTimeline,
  onInsertIntoSelectedCue,
  onSendSpeakersToTimeline,
  onAutoCaptureToScriptTable,
  onGetStudioMediaFile,
  onCaptureOriginalFromStudio,
  onOpenScriptTable,
}) => {
  const browserSupported = useMemo(() => isBrowserSpeechSupported(), []);
  const isReplacementActive = isKeylessVoiceTypingProfile(activeListenProfile);

  const [subTab, setSubTab] = useState<VoiceTypingSubTab>("studio");
  const [docTitle, setDocTitle] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) return JSON.parse(saved).title || "អត្ថបទសំឡេងខ្មែរ Studio";
    } catch {
      // ignore
    }
    return "អត្ថបទសំឡេងខ្មែរ Studio";
  });

  const [originalText, setOriginalText] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) return JSON.parse(saved).originalContent || "";
    } catch {
      // ignore
    }
    return "";
  });

  const [text, setText] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) return JSON.parse(saved).content || "";
    } catch {
      // ignore
    }
    return "";
  });

  const [autoSendToScriptTable, setAutoSendToScriptTable] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_SCRIPT_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [isCapturingStudio, setIsCapturingStudio] = useState(false);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [interimText, setInterimText] = useState("");

  useEffect(() => {
    if (incomingText && incomingText.trim()) {
      setText(incomingText);
      setSubTab("studio");
    }
    if (incomingOriginalText && incomingOriginalText.trim()) {
      setOriginalText(incomingOriginalText);
      setSubTab("studio");
    }
  }, [incomingText, incomingOriginalText]);

  const [engineMode, setEngineMode] = useState<SpeechEngineMode>(() => {
    if (activeListenProfile === "khmer_whisper_keyless") return "whisper-keyless";
    if (activeListenProfile === "khmer_voice_typing") {
      return browserSupported ? "browser" : "whisper-keyless";
    }
    return "flash-lite-clone";
  });
  const prevListenProfileRef = useRef<ListenModelProfile>(activeListenProfile);
  useEffect(() => {
    if (prevListenProfileRef.current === activeListenProfile) return;
    prevListenProfileRef.current = activeListenProfile;
    if (activeListenProfile === "khmer_whisper_keyless") {
      setEngineMode("whisper-keyless");
    } else if (activeListenProfile === "khmer_voice_typing") {
      setEngineMode(browserSupported ? "browser" : "whisper-keyless");
    } else {
      setEngineMode("flash-lite-clone");
    }
  }, [activeListenProfile, browserSupported]);

  const [sourceLanguage, setSourceLanguage] = useState<SourceVoiceLanguage>(() => {
    try {
      const saved = localStorage.getItem(SOURCE_LANG_STORAGE_KEY) as SourceVoiceLanguage | null;
      if (saved && SOURCE_VOICE_LANGUAGES.some((l) => l.code === saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return "auto";
  });
  const [translateToKhmerMode, setTranslateToKhmerMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(TRANSLATE_KM_STORAGE_KEY);
      return saved === null ? false : saved === "true";
    } catch {
      return false;
    }
  });
  const [analysisPrecision, setAnalysisPrecision] = useState<VoiceAnalysisPrecision>(() => {
    try {
      const saved = localStorage.getItem(PRECISION_STORAGE_KEY);
      return saved === "standard" ? "standard" : "meticulous";
    } catch {
      return "meticulous";
    }
  });
  const [glossaryInput, setGlossaryInput] = useState<string>(() => {
    try {
      return localStorage.getItem(GLOSSARY_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [showGlossaryBox, setShowGlossaryBox] = useState<boolean>(() => {
    try {
      return Boolean((localStorage.getItem(GLOSSARY_STORAGE_KEY) || "").trim());
    } catch {
      return false;
    }
  });
  const [detectedSourceLang, setDetectedSourceLang] = useState<string | null>(null);
  const effectiveLanguageMode: SpeechLanguageMode = useMemo(() => {
    if (sourceLanguage === "km") return "km";
    if (translateToKhmerMode) return "translate-km";
    return "auto";
  }, [sourceLanguage, translateToKhmerMode]);
  const [enableVoiceCommands, setEnableVoiceCommands] = useState(true);
  const [autoSpacePhrases, setAutoSpacePhrases] = useState(true);
  const [listenStatus, setListenStatus] = useState<"stopped" | "connecting" | "listening">("stopped");
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [isTranscribingClip, setIsTranscribingClip] = useState(false);
  const [mediaProgress, setMediaProgress] = useState<string | null>(null);
  const [isPolishing, setIsPolishing] = useState(false);
  const [isTranslatingOriginal, setIsTranslatingOriginal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Multilingual translation state
  const [selectedTargetLangs, setSelectedTargetLangs] = useState<string[]>(["km", "en"]);
  const [autoTranslateUpload, setAutoTranslateUpload] = useState(false);
  const [translations, setTranslations] = useState<TranslatedOutputItem[]>([]);
  const [isTranslating, setIsTranslating] = useState(false);
  const [copiedLang, setCopiedLang] = useState<string | null>(null);

  // Speaker diarization state
  const [speakerSegments, setSpeakerSegments] = useState<SpeakerSegment[]>([]);
  const [isAnalyzingSpeakers, setIsAnalyzingSpeakers] = useState(false);
  const [isTranslatingSpeakers, setIsTranslatingSpeakers] = useState(false);
  const [speakerProgress, setSpeakerProgress] = useState<string | null>(null);
  const [speakerFilter, setSpeakerFilter] = useState<
    "all" | "male" | "female" | "senior" | "child"
  >("all");
  const [speakerLangView, setSpeakerLangView] = useState<"original" | "all" | string>("original");
  const [autoAnalyzeSpeakers, setAutoAnalyzeSpeakers] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_SPEAKERS_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [speakerExportFormat, setSpeakerExportFormat] = useState<SubtitleExportFormat>("srt");
  const [speakerTxtMode, setSpeakerTxtMode] = useState<SpeakerTranslationExportMode>("timestamped");
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [mediaPreviewIsVideo, setMediaPreviewIsVideo] = useState(false);
  const [mediaPreviewName, setMediaPreviewName] = useState<string>("");
  const [activeSegId, setActiveSegId] = useState<string | null>(null);
  const [speakerCopied, setSpeakerCopied] = useState(false);
  const [capturedPhrases, setCapturedPhrases] = useState<TimedPhraseSegment[]>([]);
  const [hasCurrentMediaSource, setHasCurrentMediaSource] = useState(false);

  const [drafts, setDrafts] = useState<SavedDraft[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [confirmState, setConfirmState] = useState<PendingConfirmAction | null>(null);

  const activeSessionRef = useRef<ActiveSpeechSession | null>(null);
  const wavRecorderRef = useRef<WavClipRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const speakerFileInputRef = useRef<HTMLInputElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const segmentStopTimeRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftAutoSyncTimerRef = useRef<number | null>(null);
  const lastMediaSourceRef = useRef<{ blob: Blob; name: string } | null>(null);
  const capturedPhrasesRef = useRef<TimedPhraseSegment[]>(capturedPhrases);
  capturedPhrasesRef.current = capturedPhrases;

  const textRef = useRef(text);
  textRef.current = text;
  const originalTextRef = useRef(originalText);
  originalTextRef.current = originalText;
  const autoSendToScriptTableRef = useRef(autoSendToScriptTable);
  autoSendToScriptTableRef.current = autoSendToScriptTable;
  const onAutoCaptureRef = useRef(onAutoCaptureToScriptTable);
  onAutoCaptureRef.current = onAutoCaptureToScriptTable;
  const engineModeRef = useRef(engineMode);
  engineModeRef.current = engineMode;
  const languageModeRef = useRef(effectiveLanguageMode);
  languageModeRef.current = effectiveLanguageMode;
  const sourceLanguageRef = useRef(sourceLanguage);
  sourceLanguageRef.current = sourceLanguage;
  const translateToKhmerRef = useRef(translateToKhmerMode);
  translateToKhmerRef.current = translateToKhmerMode;
  const enableCommandsRef = useRef(enableVoiceCommands);
  enableCommandsRef.current = enableVoiceCommands;
  const autoSpaceRef = useRef(autoSpacePhrases);
  autoSpaceRef.current = autoSpacePhrases;

  const scheduleAutoSyncFromDraft = useCallback((nextOrig: string, nextKm: string) => {
    if (draftAutoSyncTimerRef.current !== null) {
      window.clearTimeout(draftAutoSyncTimerRef.current);
      draftAutoSyncTimerRef.current = null;
    }
    if (!autoSendToScriptTableRef.current || !onAutoCaptureRef.current) return;
    const cleanOrig = nextOrig.trim();
    const cleanKmRaw = nextKm.trim();
    if (!cleanOrig && !cleanKmRaw) return;
    const safeKm =
      cleanKmRaw && (containsKhmerScript(cleanKmRaw) || cleanKmRaw !== cleanOrig)
        ? cleanKmRaw
        : "";
    draftAutoSyncTimerRef.current = window.setTimeout(() => {
      draftAutoSyncTimerRef.current = null;
      if (!autoSendToScriptTableRef.current || !onAutoCaptureRef.current) return;
      onAutoCaptureRef.current({
        mode: "replace-from-text",
        originalText: cleanOrig || cleanKmRaw,
        khmerText: safeKm,
        phrases:
          capturedPhrasesRef.current.length > 0
            ? capturedPhrasesRef.current
            : undefined,
        openTable: false,
      });
    }, 450);
  }, []);

  const stats = useMemo(() => countKhmerWordsAndChars(text), [text]);
  const originalWordCount = useMemo(
    () => computeWordCountSmart(originalText || text),
    [originalText, text]
  );
  const apiEngineParam: SpeechApiEngine =
    engineMode === "flash-lite-clone"
      ? "flash-lite"
      : engineMode === "whisper-keyless"
      ? "whisper"
      : "auto";

  useEffect(() => {
    return () => {
      if (draftAutoSyncTimerRef.current !== null) {
        window.clearTimeout(draftAutoSyncTimerRef.current);
      }
      activeSessionRef.current?.stop();
      wavRecorderRef.current?.cancel();
      if (mediaPreviewUrl && mediaPreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(mediaPreviewUrl);
      }
    };
  }, [mediaPreviewUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          title: docTitle,
          content: text,
          originalContent: originalText,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore
    }
  }, [docTitle, text, originalText]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_SCRIPT_STORAGE_KEY, String(autoSendToScriptTable));
    } catch {
      // ignore
    }
  }, [autoSendToScriptTable]);

  useEffect(() => {
    try {
      localStorage.setItem(SOURCE_LANG_STORAGE_KEY, sourceLanguage);
    } catch {
      // ignore
    }
  }, [sourceLanguage]);

  useEffect(() => {
    try {
      localStorage.setItem(TRANSLATE_KM_STORAGE_KEY, String(translateToKhmerMode));
    } catch {
      // ignore
    }
  }, [translateToKhmerMode]);

  useEffect(() => {
    try {
      localStorage.setItem(PRECISION_STORAGE_KEY, analysisPrecision);
    } catch {
      // ignore
    }
  }, [analysisPrecision]);

  useEffect(() => {
    try {
      localStorage.setItem(GLOSSARY_STORAGE_KEY, glossaryInput);
    } catch {
      // ignore
    }
  }, [glossaryInput]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_SPEAKERS_STORAGE_KEY, String(autoAnalyzeSpeakers));
    } catch {
      // ignore
    }
  }, [autoAnalyzeSpeakers]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(drafts));
    } catch {
      // ignore
    }
  }, [drafts]);

  useEffect(() => {
    if (listenStatus !== "listening") return;
    const id = window.setInterval(() => setElapsedSeconds((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [listenStatus]);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4200);
    return () => clearTimeout(t);
  }, [statusNotice]);

  const handleFinalTranscript = useCallback(
    (
      rawSpoken: string,
      options?: {
        rawOriginal?: string;
        detectedLanguage?: string;
        isTranslatedKhmer?: boolean;
        skipAutoSync?: boolean;
      }
    ) => {
      const capturedOrig = (options?.rawOriginal || rawSpoken).trim();
      const detLang =
        options?.detectedLanguage ||
        (sourceLanguageRef.current !== "auto"
          ? sourceLanguageRef.current
          : capturedOrig
          ? detectScriptLanguageCode(capturedOrig)
          : "");
      if (detLang) {
        setDetectedSourceLang(detLang);
      }

      const isKhmerResult =
        Boolean(options?.isTranslatedKhmer) ||
        containsKhmerScript(rawSpoken) ||
        detLang === "km";

      let capturedKm = "";
      if (isKhmerResult) {
        const processed = processKhmerVoiceText(rawSpoken, enableCommandsRef.current);
        if (processed.action === "undo") {
          setUndoStack((prev) => {
            if (prev.length === 0) return prev;
            const previousText = prev[prev.length - 1];
            setText(previousText);
            return prev.slice(0, -1);
          });
          return;
        }
        capturedKm = processed.text.trim();
      }

      if (!capturedKm && !capturedOrig) return;

      const currentOrig = originalTextRef.current;
      if (capturedOrig) {
        const nextOrig = appendKhmerSegment(
          currentOrig,
          capturedOrig,
          autoSpaceRef.current
        );
        setOriginalText(nextOrig);
      }

      const currentText = textRef.current;
      if (capturedKm) {
        const nextText = appendKhmerSegment(
          currentText,
          capturedKm,
          autoSpaceRef.current
        );
        setUndoStack((prev) => [...prev.slice(-29), currentText]);
        setText(nextText);
      }

      if (
        !options?.skipAutoSync &&
        autoSendToScriptTableRef.current &&
        onAutoCaptureRef.current
      ) {
        onAutoCaptureRef.current({
          mode: "append-phrase",
          originalText: capturedOrig || capturedKm,
          khmerText:
            capturedKm && (containsKhmerScript(capturedKm) || capturedKm !== capturedOrig)
              ? capturedKm
              : "",
          openTable: false,
        });
      }
    },
    []
  );

  const stopLiveDictation = useCallback(() => {
    if (activeSessionRef.current) {
      activeSessionRef.current.stop();
      activeSessionRef.current = null;
    }
    setListenStatus("stopped");
    setInterimText("");
    setAudioLevel(0);
  }, []);

  const toggleLiveDictation = () => {
    if (listenStatus !== "stopped") {
      stopLiveDictation();
      return;
    }
    setSpeechError(null);
    setElapsedSeconds(0);
    const callbacks = {
      onInterim: (interim: string) => setInterimText(interim),
      onFinal: (
        spokenText: string,
        meta?: { originalText?: string; detectedLanguage?: string; engineUsed?: string }
      ) => {
        if (
          engineModeRef.current === "browser" &&
          translateToKhmerRef.current &&
          sourceLanguageRef.current !== "km"
        ) {
          const trimmed = spokenText.trim();
          if (!trimmed) return;
          const srcLang =
            sourceLanguageRef.current !== "auto"
              ? sourceLanguageRef.current
              : detectScriptLanguageCode(trimmed);
          void translateTranscriptMultilingual(trimmed, ["km"], apiEngineParam)
            .then((res) => {
              const kmText = res[0]?.translatedText?.trim() || "";
              handleFinalTranscript(kmText || trimmed, {
                rawOriginal: trimmed,
                detectedLanguage: srcLang,
                isTranslatedKhmer: Boolean(kmText && containsKhmerScript(kmText)),
              });
            })
            .catch(() =>
              handleFinalTranscript(trimmed, {
                rawOriginal: trimmed,
                detectedLanguage: srcLang,
                isTranslatedKhmer: false,
              })
            );
          return;
        }
        const rawOrig = (meta?.originalText || spokenText).trim();
        const detLang =
          meta?.detectedLanguage ||
          (sourceLanguageRef.current !== "auto"
            ? sourceLanguageRef.current
            : detectScriptLanguageCode(rawOrig));
        const hasKm =
          containsKhmerScript(spokenText) ||
          (translateToKhmerRef.current &&
            sourceLanguageRef.current !== "km" &&
            Boolean(rawOrig) &&
            spokenText.trim() !== rawOrig);
        handleFinalTranscript(spokenText, {
          rawOriginal: rawOrig,
          detectedLanguage: detLang,
          isTranslatedKhmer: hasKm,
        });
      },
      onStatusChange: (status: "connecting" | "listening" | "stopped") =>
        setListenStatus(status),
      onAudioLevel: (lvl: number) => setAudioLevel(lvl),
      onError: (msg: string) => setSpeechError(msg),
    };

    if (engineMode === "browser") {
      activeSessionRef.current = startBrowserKhmerSpeech(
        effectiveLanguageMode,
        callbacks,
        sourceLanguage
      );
    } else if (engineMode === "whisper-keyless") {
      activeSessionRef.current = startKeylessMicChunkSpeech(
        effectiveLanguageMode,
        callbacks,
        sourceLanguage
      );
    } else if (engineMode === "flash-lite-clone") {
      activeSessionRef.current = startFlashLiteMicSpeech(
        effectiveLanguageMode,
        callbacks,
        sourceLanguage
      );
    } else {
      activeSessionRef.current = startGeminiLiveSpeech(
        effectiveLanguageMode,
        callbacks,
        sourceLanguage
      );
    }
  };

  const attachMediaPreview = useCallback((blob: Blob, name: string) => {
    lastMediaSourceRef.current = { blob, name };
    setHasCurrentMediaSource(true);
    setSpeakerSegments([]);
    setMediaPreviewUrl((prev) => {
      if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev);
      return URL.createObjectURL(blob);
    });
    const isVid =
      blob.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(name);
    setMediaPreviewIsVideo(isVid);
    setMediaPreviewName(name);
    setActiveSegId(null);
  }, []);

  const syncCombinedTranslationsFromSegments = useCallback(
    (segs: SpeakerSegment[], langCodes: string[]) => {
      const items: TranslatedOutputItem[] = [];
      for (const code of langCodes) {
        const meta = TARGET_TRANSLATION_LANGUAGES.find((l) => l.code === code);
        const joined = segs
          .map((s) => s.translations?.[code]?.trim() || "")
          .filter(Boolean)
          .join("\n");
        if (joined) {
          items.push({
            code,
            languageName: meta ? meta.labelKh : code.toUpperCase(),
            translatedText: joined,
          });
        }
      }
      if (items.length > 0) setTranslations(items);
    },
    []
  );

  const runMultilingualTranslation = useCallback(
    async (sourceText: string, langs: string[]): Promise<TranslatedOutputItem[]> => {
      const clean = sourceText.trim();
      if (!clean || langs.length === 0) return [];
      setSpeechError(null);
      setIsTranslating(true);
      try {
        const results = await translateTranscriptMultilingual(clean, langs, apiEngineParam);
        setTranslations(results);
        setStatusNotice(`បានបកប្រែអត្ថបទទៅ ${results.length} ភាសារួចរាល់។`);
        return results;
      } catch (err) {
        setSpeechError(
          err instanceof Error ? err.message : "មិនអាចបកប្រែអត្ថបទទៅច្រើនភាសាបានទេ។"
        );
        return [];
      } finally {
        setIsTranslating(false);
      }
    },
    [apiEngineParam]
  );

  const handleTranslateOriginalToKhmer = useCallback(async () => {
    const cleanOrig = originalTextRef.current.trim();
    if (!cleanOrig) return;
    setIsTranslatingOriginal(true);
    setSpeechError(null);
    try {
      const existingPhrases = capturedPhrasesRef.current;
      const sourceForTranslate =
        existingPhrases.length > 1
          ? existingPhrases.map((p) => p.originalText).join("\n")
          : cleanOrig;
      const results = await translateTranscriptMultilingual(
        sourceForTranslate,
        ["km"],
        apiEngineParam
      );
      const kmText = results.find((r) => r.code === "km")?.translatedText?.trim() || "";
      if (!kmText) {
        setSpeechError("មិនអាចបកប្រែអត្ថបទដើមទៅជាភាសាខ្មែរបានទេ។");
        return;
      }
      setUndoStack((prev) => [...prev.slice(-29), textRef.current]);
      setText(kmText);

      let updatedPhrases: TimedPhraseSegment[] | undefined;
      if (existingPhrases.length > 0) {
        const kmLines = kmText
          .split(/\r?\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (kmLines.length === existingPhrases.length) {
          updatedPhrases = existingPhrases.map((p, idx) => ({
            ...p,
            khmerText: kmLines[idx],
          }));
        } else {
          updatedPhrases = existingPhrases.map((p) => ({ ...p, khmerText: undefined }));
        }
        setCapturedPhrases(updatedPhrases);
      }

      if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
        onAutoCaptureRef.current({
          mode: "replace-from-text",
          originalText: cleanOrig,
          khmerText: kmText,
          phrases: updatedPhrases,
          openTable: false,
        });
      }
      setStatusNotice("បានបកប្រែអត្ថបទដើម → ភាសាខ្មែរ និងធ្វើបច្ចុប្បន្នភាពទៅ តារាងបកប្រែ រួចរាល់!");
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "មិនអាចបកប្រែអត្ថបទដើមទៅជាខ្មែរបានទេ។"
      );
    } finally {
      setIsTranslatingOriginal(false);
    }
  }, [apiEngineParam]);

  const runSpeakerAnalysisOnSource = useCallback(
    async (sourceBlob: Blob, labelName: string, translateToKhmerOverride = false) => {
      const shouldTranslateKm =
        translateToKhmerOverride || effectiveLanguageMode === "translate-km";
      const effectiveMode: SpeechLanguageMode = shouldTranslateKm
        ? "translate-km"
        : effectiveLanguageMode;
      setSpeechError(null);
      setIsAnalyzingSpeakers(true);
      setSpeakerProgress(
        shouldTranslateKm
          ? "កំពុងវិភាគតួអង្គ និងបកប្រែសំឡេងដើម → ខ្មែរ..."
          : "កំពុងវិភាគសំឡេងដើម និងបំបែក ប្រុស / ស្រី / ចាស់ / ក្មេង..."
      );
      try {
        const precisionOpts = {
          precision: analysisPrecision,
          glossary: glossaryInput,
          onChunkSegments: (partialSegs: SpeakerSegment[]) => {
            if (partialSegs.length === 0) return;
            setSpeakerSegments(partialSegs);
            const partialOrig = partialSegs
              .map((s) => s.text.trim())
              .filter(Boolean)
              .join("\n");
            if (partialOrig) setOriginalText(partialOrig);
          },
        };
        let segs =
          sourceBlob instanceof File
            ? await analyzeSpeakersInMediaFile(
                sourceBlob,
                effectiveMode,
                (stage) => setSpeakerProgress(stage),
                shouldTranslateKm,
                apiEngineParam,
                sourceLanguage,
                precisionOpts
              )
            : await analyzeSpeakersInAudioBlob(
                sourceBlob,
                effectiveMode,
                0,
                shouldTranslateKm,
                apiEngineParam,
                sourceLanguage,
                undefined,
                precisionOpts
              );

        setSpeakerFilter("all");
        const origCombined = segs.map((s) => s.text.trim()).filter(Boolean).join("\n");
        if (origCombined) {
          setOriginalText(origCombined);
          const det =
            sourceLanguage !== "auto"
              ? sourceLanguage
              : detectScriptLanguageCode(origCombined);
          setDetectedSourceLang(det);
        }

        const extraLangs = shouldTranslateKm
          ? selectedTargetLangs.filter((c) => c !== "km")
          : selectedTargetLangs;
        if (segs.length > 0 && autoTranslateUpload && extraLangs.length > 0) {
          setSpeakerProgress("កំពុងបកប្រែឃ្លាតួអង្គដោយស្វ័យប្រវត្តិ...");
          segs = await translateSpeakerSegments(
            segs,
            extraLangs,
            (stage) => setSpeakerProgress(stage),
            apiEngineParam
          );
          const syncedLangs = shouldTranslateKm
            ? Array.from(new Set(["km", ...extraLangs]))
            : extraLangs;
          setSpeakerLangView("all");
          syncCombinedTranslationsFromSegments(segs, syncedLangs);
        } else if (shouldTranslateKm && segs.some((s) => Boolean(s.translations?.km?.trim()))) {
          setSpeakerLangView("all");
          syncCombinedTranslationsFromSegments(segs, ["km"]);
        }

        if (segs.length > 0) {
          const kmLines = segs
            .map((s) => {
              const kmTr = s.translations?.km?.trim();
              if (kmTr) return kmTr;
              return containsKhmerScript(s.text) ? s.text.trim() : "";
            })
            .filter(Boolean);
          if (kmLines.length > 0) {
            setUndoStack((prev) => [...prev.slice(-29), textRef.current]);
            setText(kmLines.join("\n"));
          }
        }

        setSpeakerSegments(segs);
        const mappedPhrases: TimedPhraseSegment[] = segs.map((s) => ({
          startSec: s.startSec,
          endSec: s.endSec,
          originalText: s.text,
          ...(s.translations?.km?.trim() ? { khmerText: s.translations.km.trim() } : {}),
          speakerId: s.speakerId,
          speakerLabel: s.speakerLabel,
          gender: s.gender,
          ageGroup: s.ageGroup,
        }));
        setCapturedPhrases(mappedPhrases);
        if (
          segs.length > 0 &&
          autoSendToScriptTableRef.current &&
          onAutoCaptureRef.current
        ) {
          const effectiveLangView =
            shouldTranslateKm || segs.some((s) => Boolean(s.translations?.km?.trim()))
              ? "all"
              : "original";
          onAutoCaptureRef.current({
            mode: "replace-from-speakers",
            segments: segs,
            langView: effectiveLangView,
            openTable: false,
          });
          setStatusNotice(
            `បានចាប់យកអត្ថបទដើម ${segs.length} ឃ្លាពី "${labelName}" និងបញ្ជូនទៅ តារាងបកប្រែ ដោយស្វ័យប្រវត្តិ!`
          );
        } else {
          setStatusNotice(`បានវិភាគឃ្លា ${segs.length} តួអង្គពី "${labelName}" រួចរាល់។`);
        }
      } catch (err) {
        setSpeechError(
          err instanceof Error
            ? err.message
            : "មិនអាចវិភាគសំឡេង ប្រុស / ស្រី / ចាស់ / ក្មេង បានទេ។"
        );
      } finally {
        setIsAnalyzingSpeakers(false);
        setSpeakerProgress(null);
      }
    },
    [
      analysisPrecision,
      apiEngineParam,
      autoTranslateUpload,
      effectiveLanguageMode,
      glossaryInput,
      selectedTargetLangs,
      sourceLanguage,
      syncCombinedTranslationsFromSegments,
    ]
  );

  const handleToggleClipRecord = async () => {
    if (isRecordingClip && wavRecorderRef.current) {
      setIsRecordingClip(false);
      setIsTranscribingClip(true);
      setSpeechError(null);
      try {
        const wavBlob = await wavRecorderRef.current.stopAndBuildWav();
        wavRecorderRef.current = null;
        if (!wavBlob) {
          setSpeechError("សំឡេងខ្លីពេក — សូមនិយាយយ៉ាងតិច ១ វិនាទី រួចចុចឈប់។");
          return;
        }
        attachMediaPreview(wavBlob, "ថតសំឡេងផ្ទាល់ (.wav)");
        if (autoAnalyzeSpeakers) {
          await runSpeakerAnalysisOnSource(
            wavBlob,
            "ថតសំឡេងផ្ទាល់ (.wav)",
            effectiveLanguageMode === "translate-km"
          );
          return;
        }
        const res = await transcribeAudioBlobDetailed(
          wavBlob,
          effectiveLanguageMode,
          apiEngineParam,
          sourceLanguage,
          {
            precision: analysisPrecision,
            glossary: glossaryInput,
          }
        );
        const transcript = res.transcript.trim();
        const origTranscript = (res.originalTranscript || transcript).trim();
        const detLang =
          res.detectedLanguage ||
          (sourceLanguage !== "auto"
            ? sourceLanguage
            : origTranscript
            ? detectScriptLanguageCode(origTranscript)
            : "");
        if (transcript || origTranscript) {
          let autoKmTranslation =
            containsKhmerScript(transcript) ||
            (effectiveLanguageMode === "translate-km" &&
              transcript &&
              transcript !== origTranscript)
              ? transcript
              : "";
          if (effectiveLanguageMode === "translate-km") {
            const kmItem: TranslatedOutputItem = {
              code: "km",
              languageName: "អក្សរខ្មែរ",
              translatedText: transcript,
            };
            const extraLangs = autoTranslateUpload
              ? selectedTargetLangs.filter((c) => c !== "km")
              : [];
            if (extraLangs.length > 0) {
              const extra = await translateTranscriptMultilingual(
                origTranscript || transcript,
                extraLangs,
                apiEngineParam
              );
              setTranslations([kmItem, ...extra]);
            } else {
              setTranslations([kmItem]);
            }
          } else if (autoTranslateUpload && selectedTargetLangs.length > 0) {
            const translatedItems = await runMultilingualTranslation(
              origTranscript || transcript,
              selectedTargetLangs
            );
            const kmFound = translatedItems
              .find((it) => it.code === "km")
              ?.translatedText?.trim();
            if (kmFound && !autoKmTranslation) {
              autoKmTranslation = kmFound;
            }
          }

          const nextOrigCombined = originalTextRef.current.trim()
            ? `${originalTextRef.current.trim()}\n${origTranscript}`
            : origTranscript;
          const nextKmCombined = autoKmTranslation
            ? textRef.current.trim()
              ? `${textRef.current.trim()}\n${autoKmTranslation}`
              : autoKmTranslation
            : textRef.current.trim();

          const baseOffset =
            capturedPhrasesRef.current.length > 0
              ? Number(
                  (
                    capturedPhrasesRef.current[capturedPhrasesRef.current.length - 1].endSec +
                    0.3
                  ).toFixed(2)
                )
              : 0;
          const newPhrases: TimedPhraseSegment[] =
            res.phrases && res.phrases.length > 0
              ? res.phrases.map((p) => ({
                  ...p,
                  startSec: Number((p.startSec + baseOffset).toFixed(2)),
                  endSec: Number((p.endSec + baseOffset).toFixed(2)),
                }))
              : [];
          if (newPhrases.length > 0 && autoKmTranslation) {
            const kmLines = autoKmTranslation
              .split(/\r?\n+/)
              .map((l) => l.trim())
              .filter(Boolean);
            if (kmLines.length === newPhrases.length) {
              for (let idx = 0; idx < newPhrases.length; idx++) {
                if (!newPhrases[idx].khmerText) {
                  newPhrases[idx] = { ...newPhrases[idx], khmerText: kmLines[idx] };
                }
              }
            }
          }
          const combinedPhrases = [...capturedPhrasesRef.current, ...newPhrases];
          setCapturedPhrases(combinedPhrases);

          handleFinalTranscript(autoKmTranslation || origTranscript, {
            rawOriginal: origTranscript,
            detectedLanguage: detLang || undefined,
            isTranslatedKhmer: Boolean(autoKmTranslation),
            skipAutoSync: true,
          });

          if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
            onAutoCaptureRef.current({
              mode: "replace-from-text",
              originalText: nextOrigCombined,
              khmerText: nextKmCombined,
              phrases: combinedPhrases.length > 0 ? combinedPhrases : undefined,
              openTable: false,
            });
            setStatusNotice("បានចាប់យកអត្ថបទដើម និងបញ្ជូនទៅ តារាងបកប្រែ ដោយស្វ័យប្រវត្តិ!");
          } else {
            setStatusNotice("បានបម្លែងសំឡេងថតទុកជាអត្ថបទរួចរាល់។");
          }
        } else {
          setSpeechError("មិនមានអត្ថបទត្រូវបានរកឃើញក្នុងសំឡេងនេះទេ។");
        }
      } catch (err) {
        setSpeechError(
          err instanceof Error ? err.message : "មិនអាចបម្លែងសំឡេងថតទុកបានទេ។"
        );
      } finally {
        setIsTranscribingClip(false);
      }
      return;
    }

    try {
      setSpeechError(null);
      if (listenStatus !== "stopped") stopLiveDictation();
      wavRecorderRef.current = await startWavClipRecorder();
      setIsRecordingClip(true);
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "មិនអាចបើកមីក្រូហ្វូនសម្រាប់ថតសំឡេងបានទេ។"
      );
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsTranscribingClip(true);
    setSpeechError(null);
    setMediaProgress("កំពុងរៀបចំឯកសារ...");
    attachMediaPreview(file, file.name);
    try {
      if (autoAnalyzeSpeakers) {
        await runSpeakerAnalysisOnSource(
          file,
          file.name,
          effectiveLanguageMode === "translate-km"
        );
        return;
      }
      const prevOrigSnapshot = originalTextRef.current.trim();
      const prevKmSnapshot = textRef.current.trim();
      const prevPhrasesSnapshot = capturedPhrasesRef.current;
      const baseOffsetForStream =
        prevPhrasesSnapshot.length > 0
          ? Number(
              (prevPhrasesSnapshot[prevPhrasesSnapshot.length - 1].endSec + 0.3).toFixed(2)
            )
          : 0;

      const res = await transcribeMediaFileDetailed(
        file,
        effectiveLanguageMode,
        (stage) => setMediaProgress(stage),
        apiEngineParam,
        sourceLanguage,
        {
          precision: analysisPrecision,
          glossary: glossaryInput,
          onChunkPhrases: (partialPhrases, meta) => {
            if (meta.totalChunks <= 1 || partialPhrases.length === 0) return;
            const streamOrig = partialPhrases
              .map((p) => p.originalText.trim())
              .filter(Boolean)
              .join("\n");
            if (streamOrig) {
              setOriginalText(
                prevOrigSnapshot ? `${prevOrigSnapshot}\n${streamOrig}` : streamOrig
              );
            }
            const streamKm = partialPhrases
              .map((p) => (p.khmerText || "").trim())
              .filter(Boolean)
              .join("\n");
            if (streamKm) {
              setText(prevKmSnapshot ? `${prevKmSnapshot}\n${streamKm}` : streamKm);
            }
            setCapturedPhrases([
              ...prevPhrasesSnapshot,
              ...partialPhrases.map((p) => ({
                ...p,
                startSec: Number((p.startSec + baseOffsetForStream).toFixed(2)),
                endSec: Number((p.endSec + baseOffsetForStream).toFixed(2)),
              })),
            ]);
          },
        }
      );
      const transcript = res.transcript.trim();
      const origTranscript = (res.originalTranscript || transcript).trim();
      const detLang =
        res.detectedLanguage ||
        (sourceLanguage !== "auto"
          ? sourceLanguage
          : origTranscript
          ? detectScriptLanguageCode(origTranscript)
          : "");
      if (transcript || origTranscript) {
        let resolvedKm =
          containsKhmerScript(transcript) ||
          (effectiveLanguageMode === "translate-km" &&
            transcript &&
            transcript !== origTranscript)
            ? transcript
            : "";
        if (autoTranslateUpload && selectedTargetLangs.length > 0) {
          const translatedItems = await runMultilingualTranslation(
            origTranscript || transcript,
            selectedTargetLangs
          );
          const kmFound = translatedItems
            .find((it) => it.code === "km")
            ?.translatedText?.trim();
          if (kmFound && !resolvedKm) {
            resolvedKm = kmFound;
          }
        }

        const nextOrigCombined = originalTextRef.current.trim()
          ? `${originalTextRef.current.trim()}\n${origTranscript}`
          : origTranscript;
        const nextKmCombined = resolvedKm
          ? textRef.current.trim()
            ? `${textRef.current.trim()}\n${resolvedKm}`
            : resolvedKm
          : textRef.current.trim();

        const baseOffset =
          capturedPhrasesRef.current.length > 0
            ? Number(
                (
                  capturedPhrasesRef.current[capturedPhrasesRef.current.length - 1].endSec + 0.3
                ).toFixed(2)
              )
            : 0;
        const newPhrases: TimedPhraseSegment[] =
          res.phrases && res.phrases.length > 0
            ? res.phrases.map((p) => ({
                ...p,
                startSec: Number((p.startSec + baseOffset).toFixed(2)),
                endSec: Number((p.endSec + baseOffset).toFixed(2)),
              }))
            : [];
        if (newPhrases.length > 0 && resolvedKm) {
          const kmLines = resolvedKm
            .split(/\r?\n+/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (kmLines.length === newPhrases.length) {
            for (let idx = 0; idx < newPhrases.length; idx++) {
              if (!newPhrases[idx].khmerText) {
                newPhrases[idx] = { ...newPhrases[idx], khmerText: kmLines[idx] };
              }
            }
          }
        }
        const combinedPhrases = [...capturedPhrasesRef.current, ...newPhrases];
        setCapturedPhrases(combinedPhrases);

        handleFinalTranscript(resolvedKm || origTranscript, {
          rawOriginal: origTranscript,
          detectedLanguage: detLang || undefined,
          isTranslatedKhmer: Boolean(resolvedKm),
          skipAutoSync: true,
        });

        if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
          onAutoCaptureRef.current({
            mode: "replace-from-text",
            originalText: nextOrigCombined,
            khmerText: nextKmCombined,
            phrases: combinedPhrases.length > 0 ? combinedPhrases : undefined,
            openTable: false,
          });
          setStatusNotice(
            `បានចាប់យកអត្ថបទដើមពី "${file.name}" និងបញ្ជូនទៅ តារាងបកប្រែ ដោយស្វ័យប្រវត្តិ!`
          );
        } else {
          setStatusNotice(`បានបម្លែងឯកសារ "${file.name}" រួចរាល់។`);
        }
      } else {
        setSpeechError("មិនមានអត្ថបទត្រូវបានរកឃើញក្នុងឯកសារនេះទេ។");
      }
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "មិនអាចបម្លែងឯកសារសំឡេង/វីដេអូបានទេ។"
      );
    } finally {
      setIsTranscribingClip(false);
      setMediaProgress(null);
    }
  };

  const handleSpeakerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    attachMediaPreview(file, file.name);
    await runSpeakerAnalysisOnSource(
      file,
      file.name,
      effectiveLanguageMode === "translate-km"
    );
  };

  const handlePolishKhmer = async () => {
    if (!text.trim()) return;
    setIsPolishing(true);
    setSpeechError(null);
    try {
      const polished = await polishKhmerText(text, apiEngineParam);
      if (polished.trim() && polished !== text) {
        setUndoStack((prev) => [...prev.slice(-29), text]);
        setText(polished);
        setStatusNotice("បានសម្រួលអក្ខរាវិរុទ្ធ និងវណ្ណយុត្តិខ្មែររួចរាល់។");
      }
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : "មិនអាចកែសម្រួលអក្ខរាវិរុទ្ធបានទេ។");
    } finally {
      setIsPolishing(false);
    }
  };

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setUndoStack((prev) => [...prev.slice(-29), text]);
      setText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + snippet + text.slice(end);
    setUndoStack((prev) => [...prev.slice(-29), text]);
    setText(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorPos = snippet === "«»" ? start + 1 : start + snippet.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setText(last);
      return prev.slice(0, -1);
    });
  };

  const handleCopyText = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const downloadTextFile = (content: string, filename: string, mime = "text/plain;charset=utf-8") => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToHistory = () => {
    if (!text.trim()) return;
    const entry: SavedDraft = {
      id: `${Date.now()}`,
      title: docTitle.trim() || "អត្ថបទសំឡេងខ្មែរ",
      content: text,
      updatedAt: new Date().toISOString(),
    };
    setDrafts((prev) => [entry, ...prev].slice(0, 25));
    setStatusNotice("បានរក្សាទុកអត្ថបទព្រាងទៅក្នុងប្រវត្តិរួចរាល់។");
  };

  const handleTranslateSpeakerList = async (overrideSegs?: SpeakerSegment[]) => {
    const targets = overrideSegs ?? speakerSegments;
    if (targets.length === 0 || selectedTargetLangs.length === 0) return;
    setIsTranslatingSpeakers(true);
    setSpeakerProgress("កំពុងបកប្រែឃ្លាសំឡេងតួអង្គ...");
    try {
      const updated = await translateSpeakerSegments(
        targets,
        selectedTargetLangs,
        (stage) => setSpeakerProgress(stage),
        apiEngineParam
      );
      setSpeakerSegments(updated);
      setSpeakerLangView("all");
      syncCombinedTranslationsFromSegments(updated, selectedTargetLangs);
      setStatusNotice(`បានបកប្រែ ${updated.length} ឃ្លាទៅ ${selectedTargetLangs.length} ភាសា។`);
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : "ការបកប្រែឃ្លាតួអង្គបរាជ័យ។");
    } finally {
      setIsTranslatingSpeakers(false);
      setSpeakerProgress(null);
    }
  };

  const playTimedClip = (startSec: number, endSec: number, segId: string) => {
    const player = audioPlayerRef.current;
    if (!player || !mediaPreviewUrl) return;
    segmentStopTimeRef.current = endSec;
    setActiveSegId(segId);
    player.currentTime = Math.max(0, startSec);
    void player.play();
  };

  const playSegmentClip = (seg: SpeakerSegment) => {
    playTimedClip(seg.startSec, seg.endSec, seg.id);
  };

  const handleUpdateCapturedPhrase = (
    idx: number,
    field: "originalText" | "khmerText",
    value: string
  ) => {
    setCapturedPhrases((prev) => {
      const next = prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p));
      capturedPhrasesRef.current = next;
      const nextOrig = next
        .map((p) => p.originalText.trim())
        .filter(Boolean)
        .join("\n");
      const nextKm = next
        .map((p) => (p.khmerText || "").trim())
        .filter(Boolean)
        .join("\n");
      setOriginalText(nextOrig);
      if (nextKm) {
        setText(nextKm);
      }
      scheduleAutoSyncFromDraft(nextOrig, nextKm || textRef.current);
      return next;
    });
  };

  const handleUpdateSpeakerSegment = (
    segId: string,
    field: "text" | "khmer",
    value: string
  ) => {
    setSpeakerSegments((prev) => {
      const next = prev.map((seg) => {
        if (seg.id !== segId) return seg;
        if (field === "text") {
          return { ...seg, text: value };
        }
        return {
          ...seg,
          translations: { ...(seg.translations ?? {}), km: value },
        };
      });
      const nextOrig = next
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join("\n");
      const nextKm = next
        .map((s) => (s.translations?.km || "").trim())
        .filter(Boolean)
        .join("\n");
      setOriginalText(nextOrig);
      if (nextKm) {
        setText(nextKm);
      }
      const mappedPhrases: TimedPhraseSegment[] = next.map((s) => ({
        startSec: s.startSec,
        endSec: s.endSec,
        originalText: s.text,
        ...(s.translations?.km?.trim() ? { khmerText: s.translations.km.trim() } : {}),
        speakerId: s.speakerId,
        speakerLabel: s.speakerLabel,
        gender: s.gender,
        ageGroup: s.ageGroup,
      }));
      capturedPhrasesRef.current = mappedPhrases;
      setCapturedPhrases(mappedPhrases);
      if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
        onAutoCaptureRef.current({
          mode: "replace-from-speakers",
          segments: next,
          langView: next.some((s) => Boolean(s.translations?.km?.trim())) ? "all" : "original",
          openTable: false,
        });
      }
      return next;
    });
  };

  const handleUpdateSpeakerProfile = (
    targetSeg: SpeakerSegment,
    updates: { gender?: SpeakerGender; ageGroup?: SpeakerAgeGroup }
  ) => {
    setSpeakerSegments((prev) => {
      const targetKey = targetSeg.speakerId || targetSeg.id;
      const distinctSameRole = new Set(
        prev
          .filter((s) => (s.speakerId || s.id) !== targetKey)
          .map((s) => s.speakerId || s.id)
      );
      const nextGender = updates.gender ?? targetSeg.gender;
      const nextAge =
        updates.ageGroup ??
        normalizeSpeakerAgeGroup(targetSeg.ageGroup, targetSeg.speakerLabel);

      // Compute role index among distinct speakers sharing the same (gender, ageGroup)
      let roleOrdinal = 1;
      const seenOthers = new Set<string>();
      for (const s of prev) {
        const k = s.speakerId || s.id;
        if (k === targetKey || seenOthers.has(k) || !distinctSameRole.has(k)) continue;
        seenOthers.add(k);
        const sAge = normalizeSpeakerAgeGroup(s.ageGroup, s.speakerLabel);
        if (s.gender === nextGender && sAge === nextAge) {
          roleOrdinal++;
        }
      }

      const next = prev.map((seg) => {
        const segKey = seg.speakerId || seg.id;
        if (segKey !== targetKey) return seg;
        const shouldRefreshLabel = isGenericDefaultSpeakerLabel(seg.speakerLabel);
        return {
          ...seg,
          gender: nextGender,
          ageGroup: nextAge,
          speakerLabel: shouldRefreshLabel
            ? formatDefaultKhmerSpeakerLabel(nextGender, nextAge, roleOrdinal)
            : seg.speakerLabel,
        };
      });

      const mappedPhrases: TimedPhraseSegment[] = next.map((s) => ({
        startSec: s.startSec,
        endSec: s.endSec,
        originalText: s.text,
        ...(s.translations?.km?.trim() ? { khmerText: s.translations.km.trim() } : {}),
        speakerId: s.speakerId,
        speakerLabel: s.speakerLabel,
        gender: s.gender,
        ageGroup: s.ageGroup,
      }));
      capturedPhrasesRef.current = mappedPhrases;
      setCapturedPhrases(mappedPhrases);

      if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
        onAutoCaptureRef.current({
          mode: "replace-from-speakers",
          segments: next,
          langView: next.some((s) => Boolean(s.translations?.km?.trim())) ? "all" : "original",
          openTable: false,
        });
      }
      return next;
    });
  };

  const filteredSegments = useMemo(() => {
    if (speakerFilter === "all") return speakerSegments;
    if (speakerFilter === "senior") {
      return speakerSegments.filter(
        (s) => normalizeSpeakerAgeGroup(s.ageGroup, s.speakerLabel) === "senior"
      );
    }
    if (speakerFilter === "child") {
      return speakerSegments.filter((s) => {
        const age = normalizeSpeakerAgeGroup(s.ageGroup, s.speakerLabel);
        return age === "child" || age === "teen";
      });
    }
    return speakerSegments.filter((s) => s.gender === speakerFilter);
  }, [speakerFilter, speakerSegments]);

  const speakerStats = useMemo(() => {
    let male = 0;
    let female = 0;
    let senior = 0;
    let child = 0;
    for (const s of speakerSegments) {
      if (s.gender === "male") male++;
      else if (s.gender === "female") female++;
      const age = normalizeSpeakerAgeGroup(s.ageGroup, s.speakerLabel);
      if (age === "senior") senior++;
      else if (age === "child" || age === "teen") child++;
    }
    return { total: speakerSegments.length, male, female, senior, child };
  }, [speakerSegments]);

  const toggleTargetLang = (code: string) => {
    setSelectedTargetLangs((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const executeConfirmAction = () => {
    if (!confirmState) return;
    if (confirmState.type === "clear-editor") {
      setUndoStack((prev) => [...prev.slice(-29), text]);
      setOriginalText("");
      setText("");
      setInterimText("");
      setDetectedSourceLang(null);
      setCapturedPhrases([]);
    } else if (confirmState.type === "delete-draft" && confirmState.payload) {
      setDrafts((prev) => prev.filter((d) => d.id !== confirmState.payload));
    }
    setConfirmState(null);
  };

  const handleCaptureFromStudioClick = async () => {
    if (!onCaptureOriginalFromStudio && !onGetStudioMediaFile) return;
    setIsCapturingStudio(true);
    setSpeechError(null);
    try {
      const studioFile = onGetStudioMediaFile ? await onGetStudioMediaFile() : null;
      if (studioFile) {
        const displayName = studioFile.name || studioMediaName || "Studio Video";
        attachMediaPreview(studioFile, displayName);

        if (autoAnalyzeSpeakers) {
          await runSpeakerAnalysisOnSource(
            studioFile,
            displayName,
            effectiveLanguageMode === "translate-km"
          );
          return;
        }

        setMediaProgress(
          analysisPrecision === "meticulous"
            ? "កំពុងវិភាគសំឡេងដើមពី Studio ១ពាក្យៗ យ៉ាងម្មត់ចត់..."
            : "កំពុងវិភាគសំឡេងពីវីដេអូ Studio..."
        );
        const res = await transcribeMediaFileDetailed(
          studioFile,
          effectiveLanguageMode,
          (stage) => setMediaProgress(stage),
          apiEngineParam,
          sourceLanguage,
          {
            precision: analysisPrecision,
            glossary: glossaryInput,
            onChunkPhrases: (partialPhrases, meta) => {
              if (meta.totalChunks <= 1 || partialPhrases.length === 0) return;
              const streamOrig = partialPhrases
                .map((p) => p.originalText.trim())
                .filter(Boolean)
                .join("\n");
              if (streamOrig) setOriginalText(streamOrig);
              const streamKm = partialPhrases
                .map((p) => (p.khmerText || "").trim())
                .filter(Boolean)
                .join("\n");
              if (streamKm) setText(streamKm);
              setCapturedPhrases(partialPhrases);
            },
          }
        );
        const transcript = res.transcript.trim();
        const origTranscript = (res.originalTranscript || transcript).trim();
        if (origTranscript || transcript) {
          const detLang =
            res.detectedLanguage ||
            (sourceLanguage !== "auto"
              ? sourceLanguage
              : detectScriptLanguageCode(origTranscript || transcript));
          setDetectedSourceLang(detLang);
          setOriginalText(origTranscript || transcript);
          const hasKm =
            containsKhmerScript(transcript) ||
            (effectiveLanguageMode === "translate-km" &&
              Boolean(transcript) &&
              transcript !== origTranscript);
          if (hasKm) {
            setUndoStack((prev) => [...prev.slice(-29), textRef.current]);
            setText(transcript);
          }
          const phrasesList = res.phrases ?? [];
          setCapturedPhrases(phrasesList);

          if (autoSendToScriptTableRef.current && onAutoCaptureRef.current) {
            onAutoCaptureRef.current({
              mode: "replace-from-text",
              originalText: origTranscript || transcript,
              khmerText: hasKm ? transcript : "",
              phrases: phrasesList.length > 0 ? phrasesList : undefined,
              openTable: false,
            });
            setStatusNotice(
              `បានវិភាគសំឡេងដើម ១ពាក្យៗ (${phrasesList.length || 1} ឃ្លា · ${
                res.wordCount ?? computeWordCountSmart(origTranscript || transcript)
              } ពាក្យ) ពី "${displayName}" និងបញ្ជូនទៅ តារាងបកប្រែ!`
            );
          } else {
            setStatusNotice(
              `បានវិភាគសំឡេងដើម ១ពាក្យៗ ពី "${displayName}" (${
                res.wordCount ?? computeWordCountSmart(origTranscript || transcript)
              } ពាក្យ) រួចរាល់!`
            );
          }
          return;
        }
      }

      if (onCaptureOriginalFromStudio) {
        const captured = await onCaptureOriginalFromStudio();
        if (captured) {
          if (captured.originalText.trim()) {
            setOriginalText(captured.originalText);
            setDetectedSourceLang(detectScriptLanguageCode(captured.originalText));
          }
          if (captured.khmerText.trim()) {
            setUndoStack((prev) => [...prev.slice(-29), textRef.current]);
            setText(captured.khmerText);
          }
          if (Array.isArray(captured.segments) && captured.segments.length > 0) {
            setSpeakerSegments(captured.segments);
            setCapturedPhrases(
              captured.segments.map((s) => ({
                startSec: s.startSec,
                endSec: s.endSec,
                originalText: s.text,
                ...(s.translations?.km?.trim() ? { khmerText: s.translations.km.trim() } : {}),
                speakerId: s.speakerId,
                speakerLabel: s.speakerLabel,
                gender: s.gender,
                ageGroup: s.ageGroup,
              }))
            );
          } else {
            setCapturedPhrases([]);
          }
          setStatusNotice(
            `បានចាប់យកអត្ថបទដើមពី Studio និងបញ្ជូន ${captured.sentCount ?? ""} ឃ្លាទៅ តារាងបកប្រែ ដោយស្វ័យប្រវត្តិ!`
          );
        }
      }
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "មិនអាចចាប់យកអត្ថបទដើមពី Studio បានទេ។"
      );
    } finally {
      setIsCapturingStudio(false);
      setMediaProgress(null);
    }
  };

  return (
    <div className="space-y-4 pb-8 text-slate-100">
      {/* Top Studio Banner + Studio-wide STT Segmented Control */}
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#121826] via-[#0F141E] to-[#0B0E14] p-4 shadow-xl">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300 shadow-lg shadow-amber-500/10">
              <Mic className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 className="text-base font-bold text-white">
                  Khmer Voice Typing Studio
                </h2>
                <span className="text-[11px] font-medium text-slate-400">
                  សរសេរតាមសំឡេង & បំបែកតួអង្គ
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span
                  className={`text-[11px] font-semibold ${
                    isReplacementActive
                      ? "text-emerald-300"
                      : engineMode === "flash-lite-clone"
                      ? "text-violet-300"
                      : "text-sky-300"
                  }`}
                >
                  {isReplacementActive
                    ? "កំពុងប្រើជំនួស Gemini STT ក្នុង Studio"
                    : engineMode === "flash-lite-clone"
                    ? "Gemini 3.5 Flash Lite · ស្តាប់ & បំបែកឃ្លា"
                    : "ម៉ាស៊ីនឯករាជ្យ · ប្រើជំនួស Gemini STT បាន"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                ប្រភព teyvote-cloud/Khmer-Text-to-Speech · គាំទ្រ Flash Lite 3.5, Web Speech km-KH, Whisper Keyless, បំបែកតួអង្គ ប្រុស/ស្រី និងបញ្ជូនផ្ទាល់ទៅ Timeline។
              </p>
            </div>
          </div>

          {/* Grouped Studio-wide STT Profile Switcher */}
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
              ម៉ាស៊ីនទូទាំង Studio៖
            </span>
            <div
              role="group"
              aria-label="ជ្រើសម៉ាស៊ីនស្តាប់ទូទាំង Studio"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0E14] p-1"
            >
              <button
                type="button"
                onClick={() => onSelectListenProfile("smart_auto")}
                title="ប្រើ Gemini Smart Auto ជាទូទៅក្នុង Studio"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeListenProfile === "smart_auto"
                    ? "bg-amber-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                Smart Auto
              </button>
              <button
                type="button"
                onClick={() => onSelectListenProfile("khmer_voice_typing")}
                title="ប្រើ Khmer Voice Typing (km-KH) ជំនួស Gemini STT ទូទាំង Studio"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeListenProfile === "khmer_voice_typing"
                    ? "bg-emerald-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-white/5 hover:text-emerald-200"
                }`}
              >
                {activeListenProfile === "khmer_voice_typing" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Zap className="h-3.5 w-3.5 text-amber-300" />
                )}
                Voice Typing (km-KH)
              </button>
              <button
                type="button"
                onClick={() => onSelectListenProfile("khmer_whisper_keyless")}
                title="ប្រើ Whisper Keyless (Auto) ជំនួស Gemini STT ទូទាំង Studio"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeListenProfile === "khmer_whisper_keyless"
                    ? "bg-sky-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-white/5 hover:text-sky-200"
                }`}
              >
                {activeListenProfile === "khmer_whisper_keyless" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                )}
                Whisper Keyless
              </button>
            </div>
          </div>
        </div>

        {/* Sub-navigation & Tabular Word Counts */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0E14] p-1">
            <button
              type="button"
              onClick={() => setSubTab("studio")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                subTab === "studio"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              វាយអត្ថបទតាមសំឡេង
            </button>
            <button
              type="button"
              onClick={() => setSubTab("commands")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                subTab === "commands"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              ពាក្យបញ្ជាសំឡេង ({KHMER_VOICE_COMMANDS.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("history")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                subTab === "history"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              ប្រវត្តិព្រាង ({drafts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span>ពាក្យដើម: {originalWordCount}</span>
            <span aria-hidden="true">·</span>
            <span>ពាក្យខ្មែរ: {stats.words}</span>
            <span aria-hidden="true">·</span>
            <span>តួអក្សរ: {stats.chars}</span>
            {stats.lines > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>បន្ទាត់: {stats.lines}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Notices & Errors */}
      {statusNotice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-200">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
      {speechError && (
        <div className="flex items-center justify-between rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
          <span>{speechError}</span>
          <button
            type="button"
            onClick={() => setSpeechError(null)}
            className="text-rose-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {subTab === "studio" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left 7 cols: Section 1 (Capture & Audio Settings) + Section 2 (Script Editor) */}
          <div className="space-y-4 lg:col-span-7">
            {/* SECTION 1: ការចាប់យកសំឡេង & ការកំណត់ម៉ាស៊ីន */}
            <div className="rounded-2xl border border-white/10 bg-[#0F141E] divide-y divide-white/10">
              {/* 1A: Primary Capture Action Bar */}
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">
                    ១. ប្រភពសំឡេង & ការចាប់យក (Capture)
                  </span>
                  <LiveAudioMeter
                    level={audioLevel}
                    active={listenStatus === "listening" || isRecordingClip}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleLiveDictation}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 shadow-lg transition-all ${
                      listenStatus === "listening"
                        ? "bg-rose-600 text-white hover:bg-rose-500 shadow-rose-500/25"
                        : listenStatus === "connecting"
                        ? "bg-amber-600 text-white"
                        : "bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110 shadow-amber-500/20"
                    }`}
                  >
                    {listenStatus === "listening" ? (
                      <>
                        <MicOff className="h-4 w-4" />
                        ឈប់ស្តាប់ ({formatDuration(elapsedSeconds)})
                      </>
                    ) : listenStatus === "connecting" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        កំពុងភ្ជាប់មីក្រូហ្វូន...
                      </>
                    ) : (
                      <>
                        <Mic className="h-4 w-4" />
                        ចាប់ផ្តើមនិយាយ (Live)
                      </>
                    )}
                  </button>

                  {/* Grouped File / Clip / Studio Capture Toolbar */}
                  <div
                    role="group"
                    aria-label="ប្រភពឯកសារសំឡេង និងវីដេអូ"
                    className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0E14] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleClipRecord()}
                      disabled={isTranscribingClip}
                      title="ថតសំឡេងពីមីក្រូហ្វូនជា .WAV រួចបម្លែងជាអត្ថបទ"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                        isRecordingClip
                          ? "bg-rose-500/25 text-rose-200 animate-pulse"
                          : "text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      {isRecordingClip ? (
                        <>
                          <Square className="h-3.5 w-3.5" />
                          ឈប់ & បម្លែង WAV
                        </>
                      ) : isTranscribingClip ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          កំពុងបម្លែង...
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5 text-sky-300" />
                          ថត .WAV
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isTranscribingClip}
                      title="បញ្ចូលឯកសារ Audio ឬវីដេអូ MP4 ដើម្បីដកស្រង់អត្ថបទ"
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 text-slate-200 hover:bg-white/10 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5 text-amber-300" />
                      បញ្ចូល Audio/MP4
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,video/*"
                      onChange={handleAudioFileUpload}
                      className="hidden"
                    />

                    {onCaptureOriginalFromStudio && (
                      <button
                        type="button"
                        onClick={() => void handleCaptureFromStudioClick()}
                        disabled={isCapturingStudio || isTranscribingClip}
                        title={
                          hasStudioMedia
                            ? "ចាប់យកអត្ថបទដើមពីវីដេអូក្នុង Studio"
                            : "ចាប់យកអត្ថបទដើមពី Studio"
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        {isCapturingStudio ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Subtitles className="h-3.5 w-3.5 text-emerald-300" />
                        )}
                        ចាប់យកពី Studio
                      </button>
                    )}
                  </div>
                </div>

                {mediaProgress && (
                  <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{mediaProgress}</span>
                  </div>
                )}
              </div>

              {/* 1B: Engine, Source Language & Precision Group */}
              <div className="p-4 space-y-2.5 bg-[#0C1018]/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">
                      ម៉ាស៊ីនស្តាប់៖
                    </span>
                    <div
                      role="group"
                      aria-label="ម៉ាស៊ីនស្តាប់សំឡេង"
                      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (listenStatus !== "stopped") stopLiveDictation();
                          setEngineMode("flash-lite-clone");
                        }}
                        title="Gemini 3.5 Flash Lite (ស្តាប់ & បំបែកឃ្លា ១ ដំណាក់កាល)"
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          engineMode === "flash-lite-clone"
                            ? "bg-violet-500/25 text-violet-100 border border-violet-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        <Sparkles className="h-3 w-3 text-violet-300" />
                        Flash Lite 3.5
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (listenStatus !== "stopped") stopLiveDictation();
                          setEngineMode("browser");
                        }}
                        title={`Browser Web Speech (${sourceLanguage === "auto" ? "km-KH" : resolveSourceLanguageMeta(sourceLanguage).bcp47}) ឥតគិតថ្លៃ`}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          engineMode === "browser"
                            ? "bg-amber-500/20 text-amber-200 border border-amber-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        Web Speech ({sourceLanguage === "auto" ? "km-KH" : resolveSourceLanguageMeta(sourceLanguage).bcp47})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (listenStatus !== "stopped") stopLiveDictation();
                          setEngineMode("whisper-keyless");
                        }}
                        title="Whisper Keyless (Offline/Auto)"
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          engineMode === "whisper-keyless"
                            ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        Whisper Keyless
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (listenStatus !== "stopped") stopLiveDictation();
                          setEngineMode("gemini-live");
                        }}
                        title="Gemini Live WebSocket សម្រាប់និយាយបន្តផ្ទាល់"
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          engineMode === "gemini-live"
                            ? "bg-sky-500/20 text-sky-200 border border-sky-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        Gemini Live WS
                      </button>
                    </div>
                  </div>

                  {/* Precision Segmented Group */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400">
                      កម្រិត៖
                    </span>
                    <div
                      role="group"
                      aria-label="កម្រិតវិភាគសំឡេង"
                      className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setAnalysisPrecision("meticulous")}
                        title="វិភាគសំឡេងម្មត់ចត់ ១ពាក្យៗ (Strict)"
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          analysisPrecision === "meticulous"
                            ? "bg-amber-500/25 text-amber-100 border border-amber-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        ម្មត់ចត់ ១ពាក្យៗ
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnalysisPrecision("standard")}
                        title="វិភាគរហ័ស (Standard)"
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          analysisPrecision === "standard"
                            ? "bg-sky-500/20 text-sky-200 border border-sky-400/50"
                            : "text-slate-300 hover:bg-white/5"
                        }`}
                      >
                        រហ័ស
                      </button>
                    </div>
                  </div>
                </div>

                {/* Unified Source Language Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400">
                      សំឡេងដើម៖
                    </span>
                    <div
                      role="group"
                      aria-label="ជ្រើសភាសាសំឡេងដើមរហ័ស"
                      className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                    >
                      {(["auto", "zh", "km", "en"] as const).map((code) => {
                        const meta = resolveSourceLanguageMeta(code);
                        const active = sourceLanguage === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => {
                              if (listenStatus !== "stopped") stopLiveDictation();
                              setSourceLanguage(code);
                            }}
                            className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/50"
                                : "text-slate-300 hover:bg-white/5"
                            }`}
                          >
                            {code === "auto"
                              ? "ស្វ័យប្រវត្តិ"
                              : code === "zh"
                              ? "ចិន (中文)"
                              : code === "km"
                              ? "ខ្មែរ"
                              : "អង់គ្លេស"}
                            {meta.code !== "auto" && active ? " ✓" : ""}
                          </button>
                        );
                      })}
                    </div>

                    <select
                      value={sourceLanguage}
                      onChange={(e) => {
                        const nextLang = e.target.value as SourceVoiceLanguage;
                        if (listenStatus !== "stopped") stopLiveDictation();
                        setSourceLanguage(nextLang);
                      }}
                      aria-label="កំណត់ភាសាសំឡេងដើម 100%"
                      className="rounded-lg border border-emerald-400/35 bg-[#121722] px-2 py-1 text-[11px] font-semibold text-emerald-200 focus:border-emerald-400 focus:outline-none"
                    >
                      {SOURCE_VOICE_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.labelKh} ({lang.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  {sourceLanguage !== "km" && (
                    <OnOffToggleButton
                      checked={translateToKhmerMode}
                      onToggle={() => setTranslateToKhmerMode((prev) => !prev)}
                      label="បកប្រែ → ខ្មែរផង"
                      tone="amber"
                      compact
                    />
                  )}
                </div>

                {engineMode === "browser" && sourceLanguage === "auto" && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                    សម្គាល់៖ Browser Web Speech ត្រូវការជ្រើសភាសាជាក់លាក់ (ឧ. «ចិន» ឬ «ខ្មែរ») — ឬប្តូរទៅ Whisper Keyless / Gemini Live សម្រាប់ Auto។
                  </div>
                )}
              </div>

              {/* 1C: Automation Toggles & Glossary */}
              <div className="p-3.5 space-y-2.5 bg-[#0A0D14]/70 rounded-b-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">
                    ជម្រើសស្វ័យប្រវត្តិ & ពាក្យគន្លឹះ៖
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowGlossaryBox((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      showGlossaryBox || glossaryInput.trim()
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <span>ពាក្យគន្លឹះ / ឈ្មោះតួអង្គ</span>
                    {glossaryInput.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <OnOffToggleButton
                    checked={autoSendToScriptTable}
                    onToggle={() => setAutoSendToScriptTable((prev) => !prev)}
                    label="បញ្ជូនទៅ តារាងបកប្រែ ស្វ័យប្រវត្តិ"
                    tone="emerald"
                    compact
                  />
                  <OnOffToggleButton
                    checked={autoAnalyzeSpeakers}
                    onToggle={() => setAutoAnalyzeSpeakers((prev) => !prev)}
                    label="បំបែកតួអង្គស្វ័យប្រវត្តិពេល Upload"
                    tone="amber"
                    compact
                  />
                  <OnOffToggleButton
                    checked={enableVoiceCommands}
                    onToggle={() => setEnableVoiceCommands((prev) => !prev)}
                    label={'ពាក្យបញ្ជាសំឡេង ("ខណ្ឌ", "ចុះបន្ទាត់")'}
                    tone="amber"
                    compact
                  />
                  <OnOffToggleButton
                    checked={autoSpacePhrases}
                    onToggle={() => setAutoSpacePhrases((prev) => !prev)}
                    label="ដកឃ្លាស្វ័យប្រវត្តិរវាងឃ្លា"
                    tone="amber"
                    compact
                  />
                </div>

                {showGlossaryBox && (
                  <div className="rounded-xl border border-emerald-500/25 bg-[#0B0E14] px-3 py-2 space-y-1">
                    <label className="block text-[11px] font-medium text-emerald-200/90">
                      បញ្ចូលឈ្មោះតួអង្គ ឬពាក្យពិសេស (បំបែកដោយក្បៀស) ដើម្បីការពារកុំអោយស្តាប់ខុសពាក្យ៖
                    </label>
                    <input
                      type="text"
                      value={glossaryInput}
                      onChange={(e) => setGlossaryInput(e.target.value)}
                      placeholder="ឧ. លីហួរ, ព្រះនាង, សុខា, 李华, Apsara..."
                      className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 2: ប្រអប់អត្ថបទ & កែសម្រួល (Script Editor) */}
            <div className="rounded-2xl border border-white/10 bg-[#0F141E] p-4 space-y-3">
              {/* Header: Document Title + Grouped Utility Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="ចំណងជើងឯកសារ..."
                  className="min-w-[180px] flex-1 rounded-lg border border-white/10 bg-[#121722] px-3 py-1.5 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Edit / Polish Cluster */}
                  <div
                    role="group"
                    aria-label="កែសម្រួលអក្ខរាវិរុទ្ធ"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={handlePolishKhmer}
                      disabled={isPolishing || !text.trim()}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      {isPolishing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      សម្រួលអក្ខរាវិរុទ្ធ
                    </button>
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={undoStack.length === 0}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Undo
                    </button>
                  </div>

                  {/* File / Clipboard / Clear Cluster */}
                  <div
                    role="group"
                    aria-label="រក្សាទុក និងចម្លង"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={handleCopyText}
                      disabled={!text}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "បានចម្លង" : "ចម្លង"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(text, `${docTitle || "khmer-voice-doc"}.txt`)}
                      disabled={!text.trim()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      .TXT
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveToHistory}
                      disabled={!text.trim()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      រក្សាទុក
                    </button>
                    <button
                      type="button"
                      aria-label="សម្អាតអត្ថបទ"
                      title="សម្អាតអត្ថបទទាំងអស់"
                      onClick={() =>
                        setConfirmState({
                          type: "clear-editor",
                          title: "សម្អាតអត្ថបទទាំងអស់?",
                          description: "តើអ្នកពិតជាចង់លុបអត្ថបទទាំងអស់ចេញពីប្រអប់សរសេរមែនទេ?",
                          confirmLabel: "សម្អាតអត្ថបទ",
                          tone: "danger",
                        })
                      }
                      disabled={!text && !originalText}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {interimText && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
                  <span className="font-semibold text-sky-300 mr-1.5">កំពុងស្តាប់៖</span>
                  <span>{interimText}</span>
                </div>
              )}

              {/* Original Script Sub-block */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#0B0E14]/90 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-emerald-300">
                      អត្ថបទដើម (Original)
                    </span>
                    {(detectedSourceLang || sourceLanguage !== "auto") && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="text-[11px] font-medium text-amber-200">
                          {resolveSourceLanguageMeta(detectedSourceLang || sourceLanguage).nativeLabel}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-[11px] text-slate-400">
                      {autoSendToScriptTable ? "បញ្ជូនស្វ័យប្រវត្តិ: បើក" : "បញ្ជូនដោយដៃ"}
                    </span>
                  </div>

                  <div
                    role="group"
                    aria-label="ប្រតិបត្តិការអត្ថបទដើម"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121722] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => void handleTranslateOriginalToKhmer()}
                      disabled={!originalText.trim() || isTranslatingOriginal}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      {isTranslatingOriginal ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Languages className="h-3 w-3" />
                      )}
                      បកប្រែ → ខ្មែរ
                    </button>
                    {onOpenScriptTable && (
                      <button
                        type="button"
                        onClick={onOpenScriptTable}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-sky-200 hover:bg-sky-500/20"
                      >
                        <TableProperties className="h-3 w-3" />
                        តារាងបកប្រែ ({scriptCueCount})
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  aria-label="អត្ថបទដើមដែលចាប់យក"
                  value={originalText}
                  onChange={(e) => {
                    const nextOrig = e.target.value;
                    setOriginalText(nextOrig);
                    setCapturedPhrases([]);
                    if (nextOrig.trim() && sourceLanguage === "auto") {
                      setDetectedSourceLang(detectScriptLanguageCode(nextOrig));
                    }
                    scheduleAutoSyncFromDraft(nextOrig, text);
                  }}
                  rows={4}
                  placeholder="អត្ថបទដើម (ឧ. អក្សរចិន 简体中文 / អង់គ្លេស / ខ្មែរ) ដែលចាប់យកពីសំឡេងនិយាយ ឯកសារ Audio/MP4 ឬវីដេអូ Studio នឹងបង្ហាញតាមភាសាដើម 100% នៅទីនេះ..."
                  className="w-full rounded-lg border border-white/10 bg-[#121722] p-2.5 text-xs leading-relaxed text-slate-200 placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {/* Khmer Dictation & Translation Box + Inline Punctuation Group */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    អត្ថបទខ្មែរ / បកប្រែ (Khmer Dictation & Translation)
                  </span>
                  <div
                    role="group"
                    aria-label="វណ្ណយុត្តិរហ័ស"
                    className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                  >
                    <span className="px-1.5 text-[10px] font-medium text-slate-400">
                      វណ្ណយុត្តិ៖
                    </span>
                    {QUICK_PUNCTUATION.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        title={p.title}
                        onClick={() => insertAtCursor(p.value)}
                        className="rounded-md px-2 py-0.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  ref={textareaRef}
                  value={text}
                  onChange={(e) => {
                    const nextKm = e.target.value;
                    setText(nextKm);
                    setCapturedPhrases([]);
                    scheduleAutoSyncFromDraft(originalText, nextKm);
                  }}
                  rows={7}
                  placeholder="ចុច «ចាប់ផ្តើមនិយាយ (Live)» ដើម្បីវាយអត្ថបទខ្មែរតាមសំឡេង ឬចុច «បកប្រែ → ខ្មែរ» ដើម្បីបំពេញអត្ថបទបកប្រែខ្មែរ រួចបញ្ជូនទៅតារាងបកប្រែ និង Timeline។"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0E14] p-3.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {/* Grouped Destination & Translation Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">
                    បញ្ជូនទៅ៖
                  </span>
                  <div
                    role="group"
                    aria-label="បញ្ជូនអត្ថបទទៅក្នុង Studio"
                    className="inline-flex flex-wrap items-center gap-1.5"
                  >
                    {onAutoCaptureToScriptTable && (
                      <button
                        type="button"
                        onClick={() => {
                          const cleanOrig = originalText.trim();
                          const cleanKm = text.trim();
                          if (!cleanOrig && !cleanKm) return;
                          const safeKm =
                            cleanKm && (containsKhmerScript(cleanKm) || cleanKm !== cleanOrig)
                              ? cleanKm
                              : "";
                          onAutoCaptureToScriptTable({
                            mode: "replace-from-text",
                            originalText: cleanOrig || cleanKm,
                            khmerText: safeKm,
                            phrases:
                              capturedPhrasesRef.current.length > 0
                                ? capturedPhrasesRef.current
                                : undefined,
                            openTable: true,
                          });
                        }}
                        disabled={!originalText.trim() && !text.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 text-slate-950 shadow-md hover:brightness-110 disabled:opacity-40"
                      >
                        <TableProperties className="h-3.5 w-3.5" />
                        តារាងបកប្រែ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!text.trim() && !originalText.trim()) return;
                        onSendTextToTimeline(
                          text.trim() || originalText.trim(),
                          originalText.trim() || undefined,
                          capturedPhrasesRef.current.length > 0
                            ? capturedPhrasesRef.current
                            : undefined
                        );
                        setStatusNotice("បានបញ្ជូនអត្ថបទទៅកាន់ Studio Timeline រួចរាល់!");
                      }}
                      disabled={!text.trim() && !originalText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 text-slate-950 shadow-md hover:brightness-110 disabled:opacity-40"
                    >
                      <Film className="h-3.5 w-3.5" />
                      Studio Timeline (បំបែកឃ្លា)
                    </button>
                    {onInsertIntoSelectedCue && selectedCueLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!text.trim()) return;
                          onInsertIntoSelectedCue(text);
                          setStatusNotice(`បានបញ្ចូលអត្ថបទទៅក្នុង ${selectedCueLabel} រួចរាល់!`);
                        }}
                        disabled={!text.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        {selectedCueLabel}
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void runMultilingualTranslation(
                      text.trim() || originalText.trim(),
                      selectedTargetLangs
                    )
                  }
                  disabled={(!text.trim() && !originalText.trim()) || isTranslating}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40"
                >
                  {isTranslating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Languages className="h-3.5 w-3.5" />
                  )}
                  បកប្រែច្រើនភាសា
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Section 3 (Speaker Diarization) + Section 4 (Multilingual Output) */}
          <div className="space-y-4 lg:col-span-5">
            {/* SECTION 3: វិភាគ & បំបែកសំឡេងតួអង្គ */}
            <div className="rounded-2xl border border-white/10 bg-[#0F141E] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sky-300" />
                  <h3 className="text-sm font-bold text-white">
                    ៣. បំបែកសំឡេងតួអង្គ (ប្រុស · ស្រី · ចាស់ · ក្មេង)
                  </h3>
                </div>
                <div
                  role="group"
                  aria-label="វិភាគតួអង្គពីឯកសារ"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                >
                  {hasCurrentMediaSource && lastMediaSourceRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        const current = lastMediaSourceRef.current;
                        if (!current) return;
                        void runSpeakerAnalysisOnSource(
                          current.blob,
                          current.name,
                          effectiveLanguageMode === "translate-km"
                        );
                      }}
                      disabled={isAnalyzingSpeakers}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      <Users className="h-3.5 w-3.5" />
                      វិភាគឯកសារនេះ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => speakerFileInputRef.current?.click()}
                    disabled={isAnalyzingSpeakers}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    {isAnalyzingSpeakers ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    វិភាគ Audio/MP4
                  </button>
                </div>
                <input
                  ref={speakerFileInputRef}
                  type="file"
                  accept="audio/*,video/*"
                  onChange={handleSpeakerFileUpload}
                  className="hidden"
                />
              </div>

              {speakerProgress && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{speakerProgress}</span>
                </div>
              )}

              {mediaPreviewUrl && (
                <div className="rounded-xl border border-white/10 bg-[#0B0E14] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">{mediaPreviewName}</span>
                    {mediaPreviewIsVideo && <span>MP4 Preview</span>}
                  </div>
                  <audio
                    ref={audioPlayerRef}
                    src={mediaPreviewUrl}
                    controls
                    onTimeUpdate={() => {
                      const p = audioPlayerRef.current;
                      if (
                        p &&
                        segmentStopTimeRef.current !== null &&
                        p.currentTime >= segmentStopTimeRef.current
                      ) {
                        p.pause();
                        segmentStopTimeRef.current = null;
                        setActiveSegId(null);
                      }
                    }}
                    className="h-8 w-full"
                  />
                </div>
              )}

              {speakerSegments.length > 0 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div
                      role="group"
                      aria-label="តម្រងតួអង្គ"
                      className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5 tabular-nums"
                    >
                      {(
                        [
                          { id: "all", label: `ទាំងអស់ (${speakerStats.total})` },
                          { id: "male", label: `ប្រុស (${speakerStats.male})` },
                          { id: "female", label: `ស្រី (${speakerStats.female})` },
                          { id: "senior", label: `ចាស់ (${speakerStats.senior})` },
                          { id: "child", label: `ក្មេង (${speakerStats.child})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSpeakerFilter(f.id)}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            speakerFilter === f.id
                              ? f.id === "female"
                                ? "bg-pink-500 text-slate-950"
                                : f.id === "senior"
                                ? "bg-amber-400 text-slate-950"
                                : f.id === "child"
                                ? "bg-emerald-400 text-slate-950"
                                : "bg-sky-500 text-slate-950"
                              : "text-slate-300 hover:bg-white/5"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSendSpeakersToTimeline(speakerSegments, speakerLangView)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 text-slate-950 hover:bg-emerald-400"
                    >
                      <Film className="h-3 w-3" />
                      បញ្ជូនទៅ Timeline
                    </button>
                  </div>

                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {filteredSegments.map((seg) => {
                      const resolvedAge = normalizeSpeakerAgeGroup(
                        seg.ageGroup,
                        seg.speakerLabel
                      );
                      const ageBadgeClass =
                        resolvedAge === "senior"
                          ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                          : resolvedAge === "child" || resolvedAge === "teen"
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "border-white/15 bg-white/5 text-slate-300";
                      const genderSelectClass =
                        seg.gender === "male"
                          ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                          : seg.gender === "female"
                          ? "border-pink-400/35 bg-pink-500/15 text-pink-200"
                          : "border-white/15 bg-white/5 text-slate-300";

                      return (
                      <div
                        key={seg.id}
                        className={`rounded-xl border p-2.5 text-xs transition-colors ${
                          activeSegId === seg.id
                            ? "border-amber-400/60 bg-amber-500/10"
                            : "border-white/10 bg-[#0B0E14]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                seg.gender === "male"
                                  ? "text-sky-300"
                                  : seg.gender === "female"
                                  ? "text-pink-300"
                                  : "text-slate-300"
                              }`}
                            >
                              {seg.speakerLabel}
                            </span>
                            <select
                              aria-label={`ភេទ ${seg.speakerLabel}`}
                              value={seg.gender}
                              onChange={(e) =>
                                handleUpdateSpeakerProfile(seg, {
                                  gender: e.target.value as SpeakerGender,
                                })
                              }
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none ${genderSelectClass}`}
                            >
                              <option value="male" className="bg-[#121722] text-sky-200">
                                ប្រុស
                              </option>
                              <option value="female" className="bg-[#121722] text-pink-200">
                                ស្រី
                              </option>
                              <option value="unknown" className="bg-[#121722] text-slate-300">
                                មិនច្បាស់
                              </option>
                            </select>
                            <select
                              aria-label={`វ័យ ${seg.speakerLabel}`}
                              value={resolvedAge}
                              onChange={(e) =>
                                handleUpdateSpeakerProfile(seg, {
                                  ageGroup: e.target.value as SpeakerAgeGroup,
                                })
                              }
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none ${ageBadgeClass}`}
                            >
                              <option value="child" className="bg-[#121722] text-emerald-200">
                                ក្មេង
                              </option>
                              <option value="teen" className="bg-[#121722] text-emerald-200">
                                ជំទង់
                              </option>
                              <option value="adult" className="bg-[#121722] text-slate-200">
                                ពេញវ័យ
                              </option>
                              <option value="senior" className="bg-[#121722] text-amber-200">
                                ចាស់
                              </option>
                            </select>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                            <span>{computeWordCountSmart(seg.text)} ពាក្យ</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatTimestampSec(seg.startSec)}–{formatTimestampSec(seg.endSec)}
                            </span>
                            {mediaPreviewUrl && (
                              <button
                                type="button"
                                onClick={() => playSegmentClip(seg)}
                                className="rounded p-1 text-amber-300 hover:bg-white/10"
                                title="ស្តាប់ឃ្លានេះ"
                              >
                                <Play className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="text"
                          aria-label={`អត្ថបទដើម ${seg.speakerLabel}`}
                          value={seg.text}
                          onChange={(e) =>
                            handleUpdateSpeakerSegment(seg.id, "text", e.target.value)
                          }
                          className="mt-1.5 w-full rounded-md border border-white/10 bg-[#121722]/90 px-2 py-1 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                        />
                        {(seg.translations?.km !== undefined || translateToKhmerMode) && (
                          <input
                            type="text"
                            aria-label={`បកប្រែខ្មែរ ${seg.speakerLabel}`}
                            value={seg.translations?.km ?? ""}
                            placeholder="បកប្រែខ្មែរ..."
                            onChange={(e) =>
                              handleUpdateSpeakerSegment(seg.id, "khmer", e.target.value)
                            }
                            className="mt-1 w-full rounded-md border border-amber-500/20 bg-[#121722]/70 px-2 py-1 text-xs text-amber-200 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                        )}
                      </div>
                      );
                    })}
                  </div>

                  {/* Export Diarized Subtitles & Script (Grouped) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                    <div
                      role="group"
                      aria-label="ទាញយកឯកសារបកប្រែតួអង្គ"
                      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                    >
                      <select
                        value={speakerExportFormat}
                        onChange={(e) => setSpeakerExportFormat(e.target.value as SubtitleExportFormat)}
                        className="rounded-md bg-[#121722] px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                      >
                        <option value="srt">.SRT</option>
                        <option value="vtt">.VTT</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const content = hasTranslatedSpeakerSegments(speakerSegments)
                            ? formatSpeakerTranslationsSubtitle(speakerSegments, {
                                format: speakerExportFormat,
                                langView: speakerLangView,
                                includeSpeakerLabels: true,
                              })
                            : formatDiarizedSrt(speakerSegments, speakerLangView);
                          downloadTextFile(
                            content,
                            buildTranslationSubtitleFilename(
                              docTitle,
                              speakerLangView,
                              speakerExportFormat
                            )
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] whitespace-nowrap shrink-0 text-slate-200 hover:bg-white/10"
                      >
                        <Subtitles className="h-3 w-3 text-amber-300" />
                        ទាញយក Sub
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const txt = hasTranslatedSpeakerSegments(speakerSegments)
                            ? formatSpeakerTranslationsTxt(speakerSegments, {
                                langView: speakerLangView,
                                mode: speakerTxtMode,
                              })
                            : formatDiarizedScript(speakerSegments, speakerLangView);
                          downloadTextFile(
                            txt,
                            buildSpeakerTranslationFilename(
                              docTitle,
                              speakerLangView,
                              speakerTxtMode
                            )
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] whitespace-nowrap shrink-0 text-slate-200 hover:bg-white/10"
                      >
                        <Download className="h-3 w-3" />
                        .TXT
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSpeakerTxtMode((prev) =>
                            prev === "timestamped" ? "plain" : "timestamped"
                          )
                        }
                        title="ប្តូររបៀបនាំចេញ .TXT (មានពេល / អត្ថបទសុទ្ធ)"
                        className="rounded-md px-2 py-1 text-[10px] whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10"
                      >
                        {speakerTxtMode === "timestamped" ? "មានពេល" : "អត្ថបទសុទ្ធ"}
                      </button>
                    </div>

                    <div
                      role="group"
                      aria-label="ចម្លង និងបកប្រែឃ្លាតួអង្គ"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            formatDiarizedScript(speakerSegments, speakerLangView)
                          );
                          setSpeakerCopied(true);
                          window.setTimeout(() => setSpeakerCopied(false), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] whitespace-nowrap shrink-0 text-slate-300 hover:bg-white/10"
                      >
                        {speakerCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        ចម្លង
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTranslateSpeakerList()}
                        disabled={isTranslatingSpeakers}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-40"
                      >
                        {isTranslatingSpeakers ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Languages className="h-3 w-3" />
                        )}
                        បកប្រែឃ្លា
                      </button>
                    </div>
                  </div>
                </>
              ) : capturedPhrases.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-semibold text-amber-200">
                      ផ្ទៀងផ្ទាត់ ១ពាក្យៗ តាមឃ្លា ({capturedPhrases.length} ឃ្លា)
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      សរុប {originalWordCount} ពាក្យ · កែផ្ទាល់បាន
                    </span>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {capturedPhrases.map((phrase, idx) => {
                      const clipId = `phrase-${idx}`;
                      return (
                        <div
                          key={clipId}
                          className={`rounded-xl border p-2.5 text-xs transition-colors ${
                            activeSegId === clipId
                              ? "border-amber-400/60 bg-amber-500/10"
                              : "border-white/10 bg-[#0B0E14]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                            <span className="font-semibold text-emerald-300">
                              ឃ្លា #{idx + 1} · {formatTimestampSec(phrase.startSec)}–
                              {formatTimestampSec(phrase.endSec)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span>{computeWordCountSmart(phrase.originalText)} ពាក្យ</span>
                              {mediaPreviewUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    playTimedClip(phrase.startSec, phrase.endSec, clipId)
                                  }
                                  className="rounded p-1 text-amber-300 hover:bg-white/10"
                                  title="ស្តាប់ឃ្លានេះ"
                                >
                                  <Play className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="text"
                            aria-label={`កែអត្ថបទដើមឃ្លា ${idx + 1}`}
                            value={phrase.originalText}
                            onChange={(e) =>
                              handleUpdateCapturedPhrase(idx, "originalText", e.target.value)
                            }
                            className="mt-1.5 w-full rounded-md border border-white/10 bg-[#121722]/90 px-2 py-1 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                          />
                          {(phrase.khmerText !== undefined || translateToKhmerMode) && (
                            <input
                              type="text"
                              aria-label={`កែបកប្រែខ្មែរឃ្លា ${idx + 1}`}
                              value={phrase.khmerText ?? ""}
                              placeholder="បកប្រែខ្មែរ..."
                              onChange={(e) =>
                                handleUpdateCapturedPhrase(idx, "khmerText", e.target.value)
                              }
                              className="mt-1 w-full rounded-md border border-amber-500/20 bg-[#121722]/70 px-2 py-1 text-xs text-amber-200 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-[#0B0E14]/60 p-4 text-center text-xs text-slate-400">
                  បញ្ចូលឯកសារ Audio ឬ MP4 ដើម្បីវិភាគសំឡេង ១ពាក្យៗ បំបែកតួអង្គ ប្រុស / ស្រី និងបញ្ជូនទៅ Studio Timeline ដោយស្វ័យប្រវត្តិ។
                </div>
              )}
            </div>

            {/* SECTION 4: ភាសាបកប្រែច្រើនភាសា (Multilingual) */}
            <div className="rounded-2xl border border-white/10 bg-[#0F141E] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Languages className="h-4 w-4 text-indigo-300" />
                  ៤. ភាសាបកប្រែ (Multilingual)
                </h3>
                <div className="flex items-center gap-2">
                  <OnOffToggleButton
                    checked={autoTranslateUpload}
                    onToggle={() => setAutoTranslateUpload((prev) => !prev)}
                    label="ស្វ័យប្រវត្តិ"
                    tone="indigo"
                    compact
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void runMultilingualTranslation(
                        text.trim() || originalText.trim(),
                        selectedTargetLangs
                      )
                    }
                    disabled={(!text.trim() && !originalText.trim()) || isTranslating}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 text-indigo-100 hover:bg-indigo-500/30 disabled:opacity-40"
                  >
                    {isTranslating ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Languages className="h-3 w-3" />
                    )}
                    បកប្រែឥឡូវ
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TARGET_TRANSLATION_LANGUAGES.map((lang) => {
                  const selected = selectedTargetLangs.includes(lang.code);
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => toggleTargetLang(lang.code)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        selected
                          ? "border-indigo-400/60 bg-indigo-500/20 text-indigo-200"
                          : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
                      }`}
                    >
                      {lang.labelKh}
                    </button>
                  );
                })}
              </div>

              {translations.length > 0 && (
                <div className="space-y-2 pt-1 max-h-60 overflow-y-auto pr-1">
                  {translations.map((item) => (
                    <div
                      key={item.code}
                      className="rounded-xl border border-white/10 bg-[#0B0E14] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-semibold text-indigo-300">
                          {item.languageName} ({item.code})
                        </span>
                        <div className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#121722] p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              downloadTextFile(
                                formatTranslatedItemsSubtitle([item], { format: "srt" }),
                                buildTranslationSubtitleFilename(docTitle, item.code, "srt")
                              );
                            }}
                            className="rounded px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                          >
                            .SRT
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(item.translatedText);
                              setCopiedLang(item.code);
                              window.setTimeout(() => setCopiedLang(null), 1500);
                            }}
                            className="rounded px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                          >
                            {copiedLang === item.code ? "បានចម្លង" : "ចម្លង"}
                          </button>
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-200 leading-relaxed">
                        {item.translatedText}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === "commands" && (
        <div className="rounded-2xl border border-white/10 bg-[#0F141E] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white">
              ពាក្យបញ្ជាសំឡេងខ្មែរ (Khmer Voice Commands)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              និយាយពាក្យទាំងនេះនៅពេលកំពុង Dictation ដើម្បីបញ្ចូលវណ្ណយុត្តិ ចុះបន្ទាត់ ឬលុបឃ្លាចុងក្រោយដោយស្វ័យប្រវត្តិ (ឬចុចលើពាក្យណាមួយដើម្បីបញ្ចូលទៅក្នុងអត្ថបទ)។
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {KHMER_VOICE_COMMANDS.map((cmd) => (
              <div
                key={cmd.triggers[0]}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B0E14] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-amber-300">
                      «{cmd.triggers.join(" / ")}»
                    </span>
                    <span className="rounded-md bg-white/5 px-2 py-0.5 text-xs font-mono text-sky-300">
                      {cmd.preview}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{cmd.labelKh}</p>
                </div>
                {!cmd.isUndo && (
                  <button
                    type="button"
                    onClick={() => {
                      insertAtCursor(cmd.replacement);
                      setSubTab("studio");
                    }}
                    className="mt-3 self-start rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10"
                  >
                    បញ្ចូលទៅក្នុងអត្ថបទ
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "history" && (
        <div className="rounded-2xl border border-white/10 bg-[#0F141E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">ប្រវត្តិអត្ថបទព្រាង (Saved Drafts)</h3>
            <span className="text-xs text-slate-400">{drafts.length} ឯកសារ</span>
          </div>
          {drafts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#0B0E14]/60 p-8 text-center text-xs text-slate-400">
              មិនទាន់មានប្រវត្តិអត្ថបទរក្សាទុកទេ — ចុចប៊ូតុង «រក្សាទុក» នៅលើប្រអប់សរសេរដើម្បីកត់ត្រាទុក។
            </div>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0E14] p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{d.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {formatIsoDate(d.updatedAt)}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-300">{d.content}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDocTitle(d.title);
                        setUndoStack((prev) => [...prev.slice(-29), text]);
                        setText(d.content);
                        setSubTab("studio");
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      បើកឡើងវិញ
                    </button>
                    <button
                      type="button"
                      aria-label={`លុបប្រវត្តិ ${d.title}`}
                      title={`លុបប្រវត្តិ ${d.title}`}
                      onClick={() =>
                        setConfirmState({
                          type: "delete-draft",
                          title: "លុបប្រវត្តិព្រាង?",
                          description: `តើអ្នកចង់លុប "${d.title}" ចេញពីប្រវត្តិមែនទេ?`,
                          confirmLabel: "លុបចោល",
                          tone: "danger",
                          payload: d.id,
                        })
                      }
                      className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ""}
        description={confirmState?.description || ""}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
