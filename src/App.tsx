import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Check,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FileVideo,
  Film,
  FolderDown,
  FolderOpen,
  FolderUp,
  GripVertical,
  Languages,
  Layers,
  ListVideo,
  Loader2,
  Lock,
  Mic,
  MonitorPlay,
  Music,
  Palette,
  PanelBottom,
  PanelRight,
  Radio,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Subtitles,
  TableProperties,
  Volume2,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  BatchQueuePanel,
  type BatchVideoItem,
} from "./components/BatchQueuePanel";
import { CueInspector } from "./components/CueInspector";
import { DownloadFolderModal } from "./components/DownloadFolderModal";
import { DragStretchTimeline } from "./components/DragStretchTimeline";
import { Export1080Modal } from "./components/Export1080Modal";
import { ScriptTableView } from "./components/ScriptTableView";
import { SettingsModal } from "./components/SettingsModal";
import { Stage1080Player } from "./components/Stage1080Player";
import {
  StoryAnalysisPanel,
  extractVideoKeyframesForStory,
} from "./components/StoryAnalysisPanel";
import { VoiceCastingPanel } from "./components/VoiceCastingPanel";
import { VoiceCloningDashboard } from "./components/VoiceCloningDashboard";
import {
  KhmerVoiceTypingView,
  type AutoCaptureToScriptTablePayload,
} from "./components/KhmerVoiceTypingView";
import SocialVideoDownloaderApp from "./socialDownloader/SocialVideoDownloaderApp";
import {
  getAnchorFromElement,
  ZoomHoverTooltip,
  type ZoomTooltipContent,
} from "./components/ZoomHoverTooltip";
import { GlobalButtonDropletOverlay } from "./components/GlobalButtonDropletOverlay";
import type { AudioMeshListenState } from "./components/AudioMeshWaveOverlay";
import {
  APSARA_VOICES,
  VOICE_PRESETS,
  type ApsaraVoice,
  type EmotionKey,
} from "./data/apsaraCatalog";
import {
  INITIAL_CHARACTERS,
  INITIAL_DRAMA_CUES,
  SAMPLE_DRAMA_DURATION_SEC,
  SAMPLE_SCENE_SLIDES,
} from "./data/sampleDrama";
import {
  APSARA_LOGO_IMAGE_URL,
  DEFAULT_AD_BANNER_CONFIG,
  DEFAULT_LOGO_CONFIG,
  DEFAULT_SUBTITLE_BG,
  DEFAULT_SUBTITLE_TRANSFORM,
  DEFAULT_TEXT_MASK_CONFIG,
  DEFAULT_TITLE_OVERLAY_CONFIG,
  isKeylessVoiceTypingProfile,
  LISTEN_MODEL_PROFILES,
  RESOLUTION_PRESETS,
  resolveRenderDimensions,
  resolveTitleConfigForBatchItem,
  SCRIPT_TRANSLATION_LANGUAGES,
  type AdBannerConfig,
  type CharacterProfile,
  type DramaCue,
  type DramaGenre,
  type DubEngine,
  type ListenModelProfile,
  type LogoOverlayConfig,
  type PlatformFormat,
  type ResolutionTier,
  type ScriptTranslationLangCode,
  type SpeakerAgeGroup,
  type StoryAnalysisResult,
  type StoryNarrationSegment,
  type SubtitleBgStyle,
  type SubtitleTransform,
  type TextMaskConfig,
  type TitleOverlayConfig,
  type TranscribeSpeedMode,
  type VideoFitMode,
  type WorkspaceTab,
} from "./types/drama";
import {
  analyzeMediaAudio,
  buildSyntheticDramaWaveform,
  exportCuesToSrt,
  parseSrtOrVtt,
  type DecodedMediaAnalysis,
} from "./utils/audioMedia";
import { createPlaybackClock } from "./utils/playbackClock";
import {
  filterNonVideoExtractedCues,
  isInitialSampleCueSet,
  sanitizeTranscriptText,
} from "./utils/nonVideoTextFilter";
import {
  resolveAllCueOverlaps,
  smartClampCueDrag,
  stretchCueWithoutOverlap,
} from "./utils/cueTiming";
import {
  collectPendingSynthesisCues,
  cueNeedsKhmerTranslation,
  findCuesToTriggerAtTime,
  isValidSynthesizedCue,
  resolveCueTextToSpeak,
} from "./utils/dubAudioHelpers";
import {
  isAbortError,
  renderVideoToMp4,
  triggerBrowserDownload,
} from "./utils/turboMp4Renderer";
import {
  getActiveFolderDisplayLabel,
  getDownloadFolderPrefs,
  restoreSavedNativeFolderHandle,
  saveDownloadedFile,
  subscribeDownloadFolderPrefs,
  subscribeDownloadSaveResults,
} from "./utils/downloadFolder";
import { fetchBinarySafe, fetchJsonSafe, postSseStream } from "./utils/safeFetchJson";
import {
  startLiveListenSession,
  type LiveListenSessionHandle,
} from "./utils/liveListenClient";
import {
  APSARA_REPO_SLUG,
  mergeSyncedVoicePresets,
  mergeSyncedVoicesWithCatalog,
  type SyncedManifestResponse,
} from "./utils/apsaraRepoSync";
import {
  isBrowserSpeechSupported,
  startBrowserKhmerSpeech,
  startKeylessMicChunkSpeech,
  type ActiveSpeechSession,
} from "./services/khmerSpeech";
import { processKhmerVoiceText } from "./utils/khmerVoiceCommands";
import {
  buildDramaCuesFromDictatedText,
  buildDramaCuesFromSpeakerSegments,
  buildSinglePhraseCueFromVoiceTyping,
  type SpeakerSegment,
} from "./utils/speakerBridge";
import {
  VOXCPM2_KHMER_DEFAULT_MODEL,
  VOXCPM2_KHMER_REPO_SLUG,
  isSupportedVoxCpm2Model,
  mergeVoxCpm2KhmerPresets,
  type VoxCpm2KhmerSyncStatus,
  type VoxCpm2ModelId,
} from "./utils/voxcpm2KhmerRepo";
import aiTextLlmLogoImg from "./assets/images/ai_text_llm_logo_1797012972298.jpg";

type PanelThemeId = "midnight" | "crystal" | "royal" | "cyber" | "emerald";
type ButtonStyleId = "orb3d" | "neon" | "gold" | "minimal" | "square3d";

const PANEL_THEME_OPTIONS: Array<{
  id: PanelThemeId;
  label: string;
  bgPreview: string;
  accentPreview: string;
}> = [
  { id: "midnight", label: "១. រាត្រីស្ទូឌីយោ", bgPreview: "#121722", accentPreview: "#f59e0b" },
  { id: "crystal", label: "២. កញ្ចក់ថ្លា 3D", bgPreview: "#14294a", accentPreview: "#38bdf8" },
  { id: "royal", label: "៣. មាសអង្គរ", bgPreview: "#1d160e", accentPreview: "#fbbf24" },
  { id: "cyber", label: "៤. នេអុងទំនើប", bgPreview: "#161138", accentPreview: "#a855f7" },
  { id: "emerald", label: "៥. ត្បូងមរកត", bgPreview: "#0d261f", accentPreview: "#10b981" },
];

const BUTTON_STYLE_OPTIONS: Array<{
  id: ButtonStyleId;
  label: string;
  previewClass: string;
}> = [
  { id: "orb3d", label: "១. មូល 3D កញ្ចក់ថ្លា", previewClass: "rounded-full border border-white/50 bg-gradient-to-b from-white/35 to-slate-900/70" },
  { id: "neon", label: "២. ភ្លើងនេអុងរត់", previewClass: "rounded-full border border-sky-400 bg-slate-950 shadow-[0_0_8px_rgba(56,189,248,0.8)]" },
  { id: "gold", label: "៣. មាសប្រណីត 3D", previewClass: "rounded-full border border-amber-300 bg-gradient-to-b from-amber-300/60 to-amber-950/90" },
  { id: "minimal", label: "៤. ស្អាតថ្លា Minimal", previewClass: "rounded-full border border-white/30 bg-white/10" },
  { id: "square3d", label: "៥. ជ្រុងមូល 3D កញ្ចក់", previewClass: "rounded-[5px] border border-white/50 bg-gradient-to-b from-white/35 to-slate-900/70" },
];

const STUDIO_SETTINGS_STORAGE_KEY = "apsara_studio_settings_v1";
const CHROME_GEMINI_SHARE_URL = "https://share.gemini.google/R6lFBV74m4z5";
const TIMELINE_DOCK_STORAGE_KEY = "apsara_timeline_dock_placement_v1";
type TimelineDockPlacement = "bottom" | "below-batch";

interface PersistedStudioSettings {
  settingsVersion?: number;
  vocalRemovalMode?: "clean" | "deep" | "karaoke";
  autoRemoveVocalsOnUpload?: boolean;
  originalVolume?: number;
  dubVolume?: number;
  autoDucking?: boolean;
  showSubtitles?: boolean;
  showBilingual?: boolean;
  subtitleStyle?: "kinetic" | "classic";
  antiOverlapEnabled?: boolean;
  dramaGenre?: DramaGenre;
  dubEngine?: DubEngine;
  voxCpm2Model?: VoxCpm2ModelId;
  voxCpm2LocalUrl?: string;
  transcribeSpeed?: TranscribeSpeedMode;
  listenModelProfile?: ListenModelProfile;
  autoExtractOnUpload?: boolean;
  allowKhmerTranslation?: boolean;
  liveMonitorAudio?: boolean;
  platformFormat?: PlatformFormat;
  resolutionTier?: ResolutionTier;
  videoFitMode?: VideoFitMode;
  batchAutoStart?: boolean;
  batchAutoRemoveVocals?: boolean;
  batchAutoRenderFhd?: boolean;
  autoRenderFhdOnDub?: boolean;
  autoCleanupAfterDownload?: boolean;
}

function readStoredStudioSettings(): PersistedStudioSettings {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export default function App() {
  const initialSettings = useMemo(() => readStoredStudioSettings(), []);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [cues, setCues] = useState<DramaCue[]>(INITIAL_DRAMA_CUES);
  const [characters, setCharacters] = useState<CharacterProfile[]>(INITIAL_CHARACTERS);
  const [customVoices, setCustomVoices] = useState<ApsaraVoice[]>([]);
  const [syncedCatalogVoices, setSyncedCatalogVoices] = useState<ApsaraVoice[]>(APSARA_VOICES);
  const [syncedVoicePresets, setSyncedVoicePresets] = useState(VOICE_PRESETS);
  const [syncedRepoSlug, setSyncedRepoSlug] = useState<string>(APSARA_REPO_SLUG);
  const [syncedRepoAt, setSyncedRepoAt] = useState<string | null>(null);
  const [voxCpm2SyncStatus, setVoxCpm2SyncStatus] = useState<VoxCpm2KhmerSyncStatus | null>(null);
  const [isSyncingVoxCpm2, setIsSyncingVoxCpm2] = useState<boolean>(false);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(
    INITIAL_DRAMA_CUES[0].id
  );
  const allVoices = useMemo(
    () => [...customVoices, ...syncedCatalogVoices],
    [customVoices, syncedCatalogVoices]
  );
  const voxCpm2VoicePresets = useMemo(
    () => mergeVoxCpm2KhmerPresets(VOICE_PRESETS, voxCpm2SyncStatus?.presets),
    [voxCpm2SyncStatus]
  );

  const applySyncedManifestData = useCallback((data: SyncedManifestResponse) => {
    if (data.repoSlug) {
      setSyncedRepoSlug(data.repoSlug);
    }
    if (data.syncedAt) {
      setSyncedRepoAt(data.syncedAt);
    }
    const remoteVoices = data.voicesManifest?.voices;
    if (Array.isArray(remoteVoices) && remoteVoices.length > 0) {
      setSyncedCatalogVoices((prev) =>
        mergeSyncedVoicesWithCatalog(prev, remoteVoices).voices
      );
    }
    if (data.voicePresets) {
      setSyncedVoicePresets((prev) =>
        mergeSyncedVoicePresets(prev, data.voicePresets)
      );
    }
  }, []);

  const handleResyncApsaraRepo = useCallback(async (): Promise<string | null> => {
    try {
      const data = await fetchJsonSafe<SyncedManifestResponse>(
        "/api/apsara/manifest",
        {},
        { fallbackError: "មិនអាចភ្ជាប់ GitHub បានទេ" }
      );
      applySyncedManifestData(data);
      const slug = data.repoSlug || APSARA_REPO_SLUG;
      const total = data.totalCatalogVoices ?? 23;
      const msg = `បានភ្ជាប់សាជាថ្មី ${data.voiceCount ?? 23} សំឡេងដើម (សរុប ${total} សំឡេង) ពី ${slug}`;
      setStatusNotice({ type: "success", message: msg });
      return msg;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "មិនអាចភ្ជាប់ GitHub បានទេ";
      setStatusNotice({ type: "error", message: msg });
      return msg;
    }
  }, [applySyncedManifestData]);

  const handleSyncVoxCpm2Repo = useCallback(
    async (forcePull = true): Promise<string | null> => {
      setIsSyncingVoxCpm2(true);
      try {
        const cleanBridge = voxCpm2LocalUrlRef.current.trim();
        const data = await fetchJsonSafe<VoxCpm2KhmerSyncStatus>(
          "/api/voxcpm2/sync",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              force: forcePull,
              ...(cleanBridge ? { localServerUrl: cleanBridge } : {}),
            }),
          },
          { fallbackError: "មិនអាចទាញកូដ voxcpm2-khmer-tts បានទេ" }
        );
        setVoxCpm2SyncStatus(data);
        const fileCount = data.syncedFiles?.length || 0;
        const sha = data.commitSha ? ` · ${data.commitSha.slice(0, 7)}` : "";
        const msg = `VoxCPM2 បានភ្ជាប់ដោយស្វ័យប្រវត្តិជាមួយ ${data.repoSlug || VOXCPM2_KHMER_REPO_SLUG} (${fileCount} files${sha})`;
        setStatusNotice({ type: "success", message: msg });
        return msg;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "មិនអាចទាញកូដ voxcpm2-khmer-tts បានទេ";
        setStatusNotice({ type: "error", message: msg });
        return msg;
      } finally {
        setIsSyncingVoxCpm2(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    void fetchJsonSafe<{ voices?: ApsaraVoice[] }>(
      "/api/voice-clone/list",
      {},
      { fallbackError: "" }
    )
      .then((res) => {
        if (active && Array.isArray(res.voices)) {
          setCustomVoices(res.voices);
        }
      })
      .catch(() => {
        // Ignore if custom voices manifest is empty/unavailable
      });

    void fetchJsonSafe<SyncedManifestResponse>(
      "/api/apsara/manifest",
      {},
      { fallbackError: "" }
    )
      .then((res) => {
        if (active && res?.synced) {
          applySyncedManifestData(res);
        }
      })
      .catch(() => {
        // Ignore silent startup manifest sync failure; bundled catalog remains active
      });

    const initialBridge =
      typeof initialSettings.voxCpm2LocalUrl === "string"
        ? initialSettings.voxCpm2LocalUrl.trim()
        : "";
    const statusUrl = initialBridge
      ? `/api/voxcpm2/status?localServerUrl=${encodeURIComponent(initialBridge)}`
      : "/api/voxcpm2/status";
    void fetchJsonSafe<VoxCpm2KhmerSyncStatus>(
      statusUrl,
      {},
      { fallbackError: "" }
    )
      .then((res) => {
        if (active && res?.repoSlug) {
          setVoxCpm2SyncStatus(res);
        }
      })
      .catch(() => {
        // Ignore silent startup VoxCPM2 repo sync status error
      });

    return () => {
      active = false;
    };
  }, [applySyncedManifestData, initialSettings.voxCpm2LocalUrl]);

  // Media & Timeline state
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [mediaAnalysis, setMediaAnalysis] = useState<DecodedMediaAnalysis | null>(
    null
  );
  const [bgmAudioUrl, setBgmAudioUrl] = useState<string | null>(null);
  const [useBgmOnly, setUseBgmOnly] = useState<boolean>(false);
  const [vocalRemovalMode, setVocalRemovalMode] = useState<"clean" | "deep" | "karaoke">(
    initialSettings.vocalRemovalMode === "deep" || initialSettings.vocalRemovalMode === "karaoke"
      ? initialSettings.vocalRemovalMode
      : "clean"
  );
  const [autoRemoveVocalsOnUpload, setAutoRemoveVocalsOnUpload] = useState<boolean>(
    initialSettings.autoRemoveVocalsOnUpload ?? true
  );
  const [isRemovingVocals, setIsRemovingVocals] = useState<boolean>(false);

  const [duration, setDuration] = useState<number>(SAMPLE_DRAMA_DURATION_SEC);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  // Audio mix & subtitle display
  const [originalVolume, setOriginalVolume] = useState<number>(
    typeof initialSettings.originalVolume === "number" ? initialSettings.originalVolume : 0.25
  );
  const [dubVolume, setDubVolume] = useState<number>(
    typeof initialSettings.dubVolume === "number" ? initialSettings.dubVolume : 1.0
  );
  const [autoDucking, setAutoDucking] = useState<boolean>(
    initialSettings.autoDucking ?? true
  );
  const [showSubtitles, setShowSubtitles] = useState<boolean>(
    initialSettings.showSubtitles ?? true
  );
  const [showBilingual, setShowBilingual] = useState<boolean>(
    initialSettings.showBilingual ?? true
  );
  const [subtitleTransform, setSubtitleTransform] = useState<SubtitleTransform>(
    DEFAULT_SUBTITLE_TRANSFORM
  );
  const [subtitleBg, setSubtitleBg] = useState<SubtitleBgStyle>(DEFAULT_SUBTITLE_BG);
  const [subtitleStyle, setSubtitleStyle] = useState<"kinetic" | "classic">(
    initialSettings.subtitleStyle === "classic" ? "classic" : "kinetic"
  );
  const [antiOverlapEnabled, setAntiOverlapEnabled] = useState<boolean>(
    initialSettings.antiOverlapEnabled ?? true
  );

  // Pipeline & Engine Settings
  const [dramaGenre, setDramaGenre] = useState<DramaGenre>(
    initialSettings.dramaGenre === "wuxia" || initialSettings.dramaGenre === "modern"
      ? initialSettings.dramaGenre
      : "palace"
  );
  const [dubEngine, setDubEngine] = useState<DubEngine>(() => {
    if (initialSettings.dubEngine === "edge") return "edge";
    if (
      initialSettings.dubEngine === "voxcpm2" &&
      initialSettings.settingsVersion === 2
    ) {
      return "voxcpm2";
    }
    return "auto";
  });
  const [voxCpm2Model, setVoxCpm2Model] = useState<VoxCpm2ModelId>(() =>
    isSupportedVoxCpm2Model(initialSettings.voxCpm2Model)
      ? initialSettings.voxCpm2Model
      : VOXCPM2_KHMER_DEFAULT_MODEL
  );
  const [voxCpm2LocalUrl, setVoxCpm2LocalUrl] = useState<string>(
    typeof initialSettings.voxCpm2LocalUrl === "string"
      ? initialSettings.voxCpm2LocalUrl
      : ""
  );
  const [transcribeSpeed, setTranscribeSpeed] = useState<TranscribeSpeedMode>(
    initialSettings.transcribeSpeed === "turbo" ||
      initialSettings.transcribeSpeed === "accurate"
      ? initialSettings.transcribeSpeed
      : "lightning"
  );
  const [listenModelProfile, setListenModelProfile] = useState<ListenModelProfile>(
    initialSettings.listenModelProfile &&
      LISTEN_MODEL_PROFILES.some((p) => p.key === initialSettings.listenModelProfile)
      ? initialSettings.listenModelProfile
      : "smart_auto"
  );
  const [autoExtractOnUpload, setAutoExtractOnUpload] = useState<boolean>(
    initialSettings.autoExtractOnUpload ?? true
  );
  const [allowKhmerTranslation, setAllowKhmerTranslation] = useState<boolean>(
    initialSettings.allowKhmerTranslation ?? true
  );
  const [isAutoPipelineRunning, setIsAutoPipelineRunning] = useState<boolean>(false);
  const [isBatchSynthesizing, setIsBatchSynthesizing] = useState<boolean>(false);
  const [autoProcessingLaneKey, setAutoProcessingLaneKey] = useState<string | null>(null);

  // Live Mic Real-Time Gemini Live State
  const [isLiveMicActive, setIsLiveMicActive] = useState<boolean>(false);
  const [isLiveMicConnecting, setIsLiveMicConnecting] = useState<boolean>(false);
  const [liveRouteLabel, setLiveRouteLabel] = useState<string>("");
  const [liveInterimText, setLiveInterimText] = useState<string>("");
  const [liveTranslatedText, setLiveTranslatedText] = useState<string>("");
  const [liveInteractionStatus, setLiveInteractionStatus] = useState<"IDLE" | "IN_PROGRESS">("IDLE");
  const [liveMonitorAudio, setLiveMonitorAudio] = useState<boolean>(
    initialSettings.liveMonitorAudio ?? false
  );
  const [liveCapturedCount, setLiveCapturedCount] = useState<number>(0);
  const [liveMicLevel, setLiveMicLevel] = useState<number>(0);
  const [fileListenProgress, setFileListenProgress] = useState<{
    phaseLabel: string;
    modelLabel: string;
    completedChunks: number;
    totalChunks: number;
    phrasesFound: number;
    latestSpeakerName?: string;
    latestOriginalText?: string;
    latestKhmerText?: string;
  } | null>(null);
  const [synthOverlayProgress, setSynthOverlayProgress] = useState<{
    phaseLabel: string;
    modelLabel: string;
    completedCues: number;
    totalCues: number;
    isRetry?: boolean;
    latestSpeakerName?: string;
    latestVoiceName?: string;
    latestOriginalText?: string;
    latestKhmerText?: string;
  } | null>(null);
  const [translatingCueId, setTranslatingCueId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "info" | "error" | "success";
    message: string;
  } | null>(null);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [platformFormat, setPlatformFormat] = useState<PlatformFormat>(
    initialSettings.platformFormat &&
      ["auto", "youtube", "tiktok", "facebook", "instagram"].includes(
        initialSettings.platformFormat
      )
      ? initialSettings.platformFormat
      : "auto"
  );
  const [resolutionTier, setResolutionTier] = useState<ResolutionTier>(
    initialSettings.resolutionTier &&
      ["hd", "fhd", "2k", "4k", "8k"].includes(initialSettings.resolutionTier)
      ? initialSettings.resolutionTier
      : "fhd"
  );
  const [videoFitMode, setVideoFitMode] = useState<VideoFitMode>(
    initialSettings.videoFitMode === "crop-fill" ? "crop-fill" : "blur-fit"
  );
  const [logoConfig, setLogoConfig] = useState<LogoOverlayConfig>(DEFAULT_LOGO_CONFIG);
  const [adBannerConfig, setAdBannerConfig] = useState<AdBannerConfig>(
    DEFAULT_AD_BANNER_CONFIG
  );
  const [textMaskConfig, setTextMaskConfig] = useState<TextMaskConfig>(
    DEFAULT_TEXT_MASK_CONFIG
  );
  const [titleOverlayConfig, setTitleOverlayConfig] = useState<TitleOverlayConfig>(
    DEFAULT_TITLE_OVERLAY_CONFIG
  );
  const [sourceVideoSize, setSourceVideoSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Story Analyzer & Context-Aware Khmer Narration State
  const [storyAnalysis, setStoryAnalysis] = useState<StoryAnalysisResult | null>(null);
  const [storyExtraNotes, setStoryExtraNotes] = useState<string>("");
  const [isAnalyzingStory, setIsAnalyzingStory] = useState<boolean>(false);
  const [storyAnalysisError, setStoryAnalysisError] = useState<string | null>(null);

  // Multi-Video Batch Queue State
  const [batchItems, setBatchItems] = useState<BatchVideoItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isBatchPanelOpen, setIsBatchPanelOpen] = useState<boolean>(true);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [batchAutoStart, setBatchAutoStart] = useState<boolean>(
    initialSettings.batchAutoStart ?? true
  );
  const [batchAutoRemoveVocals, setBatchAutoRemoveVocals] = useState<boolean>(
    initialSettings.batchAutoRemoveVocals ?? true
  );
  const [batchAutoRenderFhd, setBatchAutoRenderFhd] = useState<boolean>(
    initialSettings.batchAutoRenderFhd ?? true
  );
  const [autoRenderFhdOnDub, setAutoRenderFhdOnDub] = useState<boolean>(
    initialSettings.autoRenderFhdOnDub ?? true
  );
  const [autoCleanupAfterDownload, setAutoCleanupAfterDownload] = useState<boolean>(
    initialSettings.autoCleanupAfterDownload ?? true
  );
  const [isAutoRenderingFhd, setIsAutoRenderingFhd] = useState<boolean>(false);
  const [autoRenderProgress, setAutoRenderProgress] = useState<number>(0);
  const [renderOverlayProgress, setRenderOverlayProgress] = useState<{
    phaseLabel: string;
    modelLabel: string;
    progressPct: number;
    statusText?: string;
  } | null>(null);
  const [videoPanelPct, setVideoPanelPct] = useState<number>(66);
  const [isResizingStageSplit, setIsResizingStageSplit] = useState<boolean>(false);
  const [timelineDockPlacement, setTimelineDockPlacement] = useState<TimelineDockPlacement>(() => {
    if (typeof window === "undefined") return "bottom";
    return window.localStorage.getItem(TIMELINE_DOCK_STORAGE_KEY) === "below-batch"
      ? "below-batch"
      : "bottom";
  });
  const [timelineAutoOpenSignal, setTimelineAutoOpenSignal] = useState<number>(0);
  const [timelinePanelDrag, setTimelinePanelDrag] = useState<{
    curX: number;
    curY: number;
    hoverTarget: TimelineDockPlacement | null;
  } | null>(null);
  const [hoveredHeaderBtn, setHoveredHeaderBtn] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [mediaMenuAnchor, setMediaMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const mediaMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const mediaMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const mediaMenuCloseTimerRef = useRef<number | null>(null);
  const mediaMenuSuppressHoverRef = useRef(false);
  const [vocalMenuAnchor, setVocalMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const vocalMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const vocalMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const vocalMenuCloseTimerRef = useRef<number | null>(null);
  const vocalMenuSuppressHoverRef = useRef(false);
  const [dubMenuAnchor, setDubMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const dubMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const dubMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const dubMenuCloseTimerRef = useRef<number | null>(null);
  const dubMenuSuppressHoverRef = useRef(false);
  const [exportMenuAnchor, setExportMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const exportMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const exportMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const exportMenuCloseTimerRef = useRef<number | null>(null);
  const exportMenuSuppressHoverRef = useRef(false);
  const [styleMenuAnchor, setStyleMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const styleMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const styleMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const styleMenuCloseTimerRef = useRef<number | null>(null);
  const styleMenuSuppressHoverRef = useRef(false);
  const [chromeMenuAnchor, setChromeMenuAnchor] = useState<{
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);
  const [chromeLinkCopied, setChromeLinkCopied] = useState(false);
  const chromeMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const chromeMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const chromeMenuCloseTimerRef = useRef<number | null>(null);
  const chromeMenuSuppressHoverRef = useRef(false);
  const [cueMenuAnchor, setCueMenuAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const cueMenuBtnRef = useRef<HTMLDivElement | null>(null);
  const cueMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const [panelTheme, setPanelTheme] = useState<PanelThemeId>(() => {
    if (typeof window === "undefined") return "midnight";
    const saved = window.localStorage.getItem("apsara_panel_theme");
    return saved === "crystal" ||
      saved === "royal" ||
      saved === "cyber" ||
      saved === "emerald"
      ? saved
      : "midnight";
  });
  const [buttonStyle, setButtonStyle] = useState<ButtonStyleId>(() => {
    if (typeof window === "undefined") return "orb3d";
    const saved = window.localStorage.getItem("apsara_button_style");
    return saved === "neon" ||
      saved === "gold" ||
      saved === "minimal" ||
      saved === "square3d"
      ? saved
      : "orb3d";
  });
  const [isDownloadFolderModalOpen, setIsDownloadFolderModalOpen] = useState(false);
  const [downloadFolderLabel, setDownloadFolderLabel] = useState<string>(() =>
    getActiveFolderDisplayLabel(getDownloadFolderPrefs())
  );

  useEffect(() => {
    void restoreSavedNativeFolderHandle().then(() => {
      setDownloadFolderLabel(getActiveFolderDisplayLabel(getDownloadFolderPrefs()));
    });
    const unsubPrefs = subscribeDownloadFolderPrefs(() => {
      setDownloadFolderLabel(getActiveFolderDisplayLabel(getDownloadFolderPrefs()));
    });
    const unsubSaves = subscribeDownloadSaveResults((res) => {
      if (res.savedToNativeFolder) {
        setStatusNotice({
          type: "success",
          message: `បានរក្សាទុក «${res.filename}» ចូល Folder កុំព្យូទ័រ «${res.savedToNativeFolder}» រួចរាល់!`,
        });
      } else if (res.savedToWorkspaceFolder) {
        setStatusNotice({
          type: "success",
          message: `បានរក្សាទុក «${res.filename}» ចូល Folder «${res.savedToWorkspaceFolder}» រួចរាល់!`,
        });
      }
    });
    return () => {
      unsubPrefs();
      unsubSaves();
    };
  }, []);

  const renderDims = useMemo(
    () =>
      resolveRenderDimensions(
        platformFormat,
        resolutionTier,
        sourceVideoSize?.width,
        sourceVideoSize?.height
      ),
    [platformFormat, resolutionTier, sourceVideoSize]
  );

  const playbackClock = useMemo(() => createPlaybackClock(0), []);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const batchVideoInputRef = useRef<HTMLInputElement | null>(null);
  const bgmInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const activeDubAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const preloadedDubPoolRef = useRef<Map<string, { url: string; audio: HTMLAudioElement }>>(
    new Map()
  );
  const triggeredPlaybackCueIdsRef = useRef<Set<string>>(new Set());
  const prevPlayheadSecRef = useRef<number>(0);
  const lastBgmSeekAtRef = useRef<number>(0);
  const lastDuckSpeakingRef = useRef<boolean | null>(null);
  const lastPreloadCheckAtRef = useRef<number>(0);
  const liveDubAudioCtxRef = useRef<{
    ctx: AudioContext;
    gain: GainNode;
    compressor: DynamicsCompressorNode;
  } | null>(null);

  const batchItemsRef = useRef<BatchVideoItem[]>([]);
  const activeBatchIdRef = useRef<string | null>(null);
  const batchRunningRef = useRef<boolean>(false);
  const batchStopRequestedRef = useRef<boolean>(false);
  const batchAbortRef = useRef<AbortController | null>(null);
  const batchItemAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const cancelledBatchIdsRef = useRef<Set<string>>(new Set());
  const autoRenderAbortRef = useRef<AbortController | null>(null);
  const stagePipelineAbortRef = useRef<AbortController | null>(null);
  const characterLanesAbortRef = useRef<AbortController | null>(null);
  const singleCueAbortRef = useRef<AbortController | null>(null);
  const autoRenderFhdOnDubRef = useRef<boolean>(true);
  const batchAutoRenderFhdRef = useRef<boolean>(true);
  const autoCleanupAfterDownloadRef = useRef<boolean>(true);
  const dubEngineRef = useRef<DubEngine>(dubEngine);
  const voxCpm2ModelRef = useRef<VoxCpm2ModelId>(voxCpm2Model);
  const voxCpm2LocalUrlRef = useRef<string>(voxCpm2LocalUrl);
  const transcribeSpeedRef = useRef<TranscribeSpeedMode>(transcribeSpeed);
  const listenModelProfileRef = useRef<ListenModelProfile>(listenModelProfile);
  const mediaFileRef = useRef<File | null>(mediaFile);
  const dramaGenreRef = useRef<DramaGenre>(dramaGenre);
  const cuesRef = useRef<DramaCue[]>(cues);
  const charactersRef = useRef<CharacterProfile[]>(characters);
  const durationRef = useRef<number>(duration);
  const autoExtractOnUploadRef = useRef<boolean>(autoExtractOnUpload);
  const allowKhmerTranslationRef = useRef<boolean>(allowKhmerTranslation);
  const liveMicHandleRef = useRef<LiveListenSessionHandle | null>(null);
  const voiceTypingSessionRef = useRef<ActiveSpeechSession | null>(null);
  const pendingVocalRemovalRef = useRef<Promise<{ bgmUrl: string; strategy: string } | null> | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const currentVideoUrlRef = useRef<string | null>(null);
  const studioSplitContainerRef = useRef<HTMLDivElement | null>(null);
  const batchColumnRef = useRef<HTMLDivElement | null>(null);
  const belowBatchDropZoneRef = useRef<HTMLDivElement | null>(null);
  const bottomDropZoneRef = useRef<HTMLDivElement | null>(null);
  const hasManualSplitRef = useRef<boolean>(false);
  const isAutoProcessingLanesRef = useRef<boolean>(false);
  const autoProcessCharacterLanesRef = useRef<
    ((targetLaneKey?: string, explicitCues?: DramaCue[]) => Promise<void>) | null
  >(null);

  useEffect(() => {
    dubEngineRef.current = dubEngine;
  }, [dubEngine]);

  useEffect(() => {
    voxCpm2ModelRef.current = voxCpm2Model;
  }, [voxCpm2Model]);

  useEffect(() => {
    voxCpm2LocalUrlRef.current = voxCpm2LocalUrl;
  }, [voxCpm2LocalUrl]);

  useEffect(() => {
    transcribeSpeedRef.current = transcribeSpeed;
  }, [transcribeSpeed]);

  useEffect(() => {
    listenModelProfileRef.current = listenModelProfile;
  }, [listenModelProfile]);

  useEffect(() => {
    cuesRef.current = cues;
  }, [cues]);

  useEffect(() => {
    charactersRef.current = characters;
  }, [characters]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    autoExtractOnUploadRef.current = autoExtractOnUpload;
  }, [autoExtractOnUpload]);

  useEffect(() => {
    allowKhmerTranslationRef.current = allowKhmerTranslation;
    liveMicHandleRef.current?.setAllowTranslation(true);
  }, [allowKhmerTranslation]);

  useEffect(() => {
    return () => {
      liveMicHandleRef.current?.stop();
      liveMicHandleRef.current = null;
      voiceTypingSessionRef.current?.stop();
      voiceTypingSessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    mediaFileRef.current = mediaFile;
  }, [mediaFile]);

  useEffect(() => {
    dramaGenreRef.current = dramaGenre;
  }, [dramaGenre]);

  useEffect(() => {
    autoRenderFhdOnDubRef.current = autoRenderFhdOnDub;
  }, [autoRenderFhdOnDub]);

  useEffect(() => {
    document.documentElement.dataset.panelTheme = panelTheme;
    try {
      window.localStorage.setItem("apsara_panel_theme", panelTheme);
    } catch {
      // ignore storage errors
    }
  }, [panelTheme]);

  useEffect(() => {
    document.documentElement.dataset.buttonStyle = buttonStyle;
    try {
      window.localStorage.setItem("apsara_button_style", buttonStyle);
    } catch {
      // ignore storage errors
    }
  }, [buttonStyle]);

  useEffect(() => {
    try {
      const payload: PersistedStudioSettings = {
        settingsVersion: 2,
        vocalRemovalMode,
        autoRemoveVocalsOnUpload,
        originalVolume,
        dubVolume,
        autoDucking,
        showSubtitles,
        showBilingual,
        subtitleStyle,
        antiOverlapEnabled,
        dramaGenre,
        dubEngine,
        voxCpm2Model,
        voxCpm2LocalUrl,
        transcribeSpeed,
        listenModelProfile,
        autoExtractOnUpload,
        allowKhmerTranslation,
        liveMonitorAudio,
        platformFormat,
        resolutionTier,
        videoFitMode,
        batchAutoStart,
        batchAutoRemoveVocals,
        batchAutoRenderFhd,
        autoRenderFhdOnDub,
        autoCleanupAfterDownload,
      };
      window.localStorage.setItem(STUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [
    vocalRemovalMode,
    autoRemoveVocalsOnUpload,
    originalVolume,
    dubVolume,
    autoDucking,
    showSubtitles,
    showBilingual,
    subtitleStyle,
    antiOverlapEnabled,
    dramaGenre,
    dubEngine,
    voxCpm2Model,
    voxCpm2LocalUrl,
    transcribeSpeed,
    listenModelProfile,
    autoExtractOnUpload,
    allowKhmerTranslation,
    liveMonitorAudio,
    platformFormat,
    resolutionTier,
    videoFitMode,
    batchAutoStart,
    batchAutoRemoveVocals,
    batchAutoRenderFhd,
    autoRenderFhdOnDub,
    autoCleanupAfterDownload,
  ]);

  const handleToggleKhmerTranslation = useCallback((forcedNext?: boolean) => {
    const next =
      typeof forcedNext === "boolean"
        ? forcedNext
        : !allowKhmerTranslationRef.current;
    allowKhmerTranslationRef.current = next;
    setAllowKhmerTranslation(next);
    liveMicHandleRef.current?.setAllowTranslation(true);

    if (!next) {
      const curCues = cuesRef.current;
      const hasPendingCharWork = curCues.some(
        (c) =>
          (c.chineseText.trim() &&
            (!c.khmerText.trim() ||
              (c.khmerText.trim() === c.chineseText.trim() &&
                /[\u4e00-\u9fff]/.test(c.chineseText)))) ||
          ((c.khmerText || c.chineseText).trim() &&
            (!c.dubAudioUrl || c.lastSynthKey !== buildSynthSignature(c)))
      );
      if (hasPendingCharWork) {
        setStatusNotice({
          type: "info",
          message:
            "បានបិទផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» (ហាមសំឡេងរួម) — កំពុងបកប្រែ និងបង្កើតសំឡេងឱ្យជួរតួអង្គផ្សេងៗដោយស្វ័យប្រវត្តិ...",
        });
        window.setTimeout(() => {
          void autoProcessCharacterLanesRef.current?.();
        }, 0);
        return;
      }
    }

    setStatusNotice({
      type: next ? "success" : "info",
      message: next
        ? "បានបើកផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» និងអនុញ្ញាតការបង្កើតសំឡេងរួមឡើងវិញ។"
        : "បានបិទផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» (ហាមសំឡេងរួម) — ជួរតួអង្គផ្សេងៗនឹងបកប្រែ និងបង្កើតសំឡេងដោយស្វ័យប្រវត្តិ។",
    });
  }, []);

  const handleResetStudioSettings = useCallback(() => {
    setVocalRemovalMode("clean");
    setAutoRemoveVocalsOnUpload(true);
    setOriginalVolume(0.25);
    setDubVolume(1.0);
    setAutoDucking(true);
    setShowSubtitles(true);
    setShowBilingual(true);
    setSubtitleStyle("kinetic");
    setAntiOverlapEnabled(true);
    setDramaGenre("palace");
    setDubEngine("auto");
    setVoxCpm2Model(VOXCPM2_KHMER_DEFAULT_MODEL);
    setVoxCpm2LocalUrl("");
    setTranscribeSpeed("lightning");
    setListenModelProfile("smart_auto");
    setAutoExtractOnUpload(true);
    setAllowKhmerTranslation(true);
    allowKhmerTranslationRef.current = true;
    liveMicHandleRef.current?.setAllowTranslation(true);
    setLiveMonitorAudio(false);
    liveMicHandleRef.current?.setMonitorAudio(false);
    setPlatformFormat("auto");
    setResolutionTier("fhd");
    setVideoFitMode("blur-fit");
    setBatchAutoStart(true);
    setBatchAutoRemoveVocals(true);
    setBatchAutoRenderFhd(true);
    setAutoRenderFhdOnDub(true);
    setAutoCleanupAfterDownload(true);
    setPanelTheme("midnight");
    setButtonStyle("orb3d");
    setStatusNotice({
      type: "info",
      message: "បានកំណត់ Setting ទាំងអស់ត្រឡប់ទៅលំនាំដើមវិញរួចរាល់។",
    });
  }, []);

  useEffect(() => {
    batchAutoRenderFhdRef.current = batchAutoRenderFhd;
  }, [batchAutoRenderFhd]);

  useEffect(() => {
    autoCleanupAfterDownloadRef.current = autoCleanupAfterDownload;
  }, [autoCleanupAfterDownload]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentVideoUrlRef.current = videoUrl;
  }, [videoUrl]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TIMELINE_DOCK_STORAGE_KEY, timelineDockPlacement);
    }
  }, [timelineDockPlacement]);

  const getSmartSplitPct = useCallback(
    (dock: TimelineDockPlacement) => {
      if (dock === "below-batch") {
        if (renderDims.width < renderDims.height) return 48;
        if (renderDims.width === renderDims.height) return 52;
        return 56;
      }
      if (renderDims.width < renderDims.height) return 50;
      if (renderDims.width === renderDims.height) return 56;
      return 66;
    },
    [renderDims.width, renderDims.height]
  );

  // Adapt split width automatically to video orientation & timeline dock placement unless manually dragged
  useEffect(() => {
    if (hasManualSplitRef.current) return;
    setVideoPanelPct(getSmartSplitPct(timelineDockPlacement));
  }, [getSmartSplitPct, timelineDockPlacement]);

  // Global pointer drag & drop listeners for moving DragStretchTimeline panel below Batch or bottom
  const isTimelinePanelDragging = Boolean(timelinePanelDrag);
  useEffect(() => {
    if (!isTimelinePanelDragging) return;
    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    const resolveHoverTarget = (clientX: number, clientY: number): TimelineDockPlacement | null => {
      const belowRect = belowBatchDropZoneRef.current?.getBoundingClientRect();
      if (
        belowRect &&
        clientX >= belowRect.left - 24 &&
        clientX <= belowRect.right + 24 &&
        clientY >= belowRect.top - 36 &&
        clientY <= belowRect.bottom + 36
      ) {
        return "below-batch";
      }

      const batchColRect = batchColumnRef.current?.getBoundingClientRect();
      if (
        batchColRect &&
        clientX >= batchColRect.left - 12 &&
        clientX <= batchColRect.right + 16 &&
        clientY >= batchColRect.top - 16 &&
        clientY <= batchColRect.bottom + 48
      ) {
        return "below-batch";
      }

      const bottomRect = bottomDropZoneRef.current?.getBoundingClientRect();
      if (
        bottomRect &&
        clientX >= bottomRect.left - 20 &&
        clientX <= bottomRect.right + 20 &&
        clientY >= bottomRect.top - 32 &&
        clientY <= bottomRect.bottom + 64
      ) {
        return "bottom";
      }

      const splitRect = studioSplitContainerRef.current?.getBoundingClientRect();
      if (splitRect && clientY > splitRect.bottom - 12) {
        return "bottom";
      }
      return null;
    };

    const handleMove = (e: PointerEvent) => {
      const hoverTarget = resolveHoverTarget(e.clientX, e.clientY);
      setTimelinePanelDrag({
        curX: e.clientX,
        curY: e.clientY,
        hoverTarget,
      });
    };

    const handleUp = (e: PointerEvent) => {
      const target = resolveHoverTarget(e.clientX, e.clientY);
      if (target) {
        hasManualSplitRef.current = false;
        setTimelineDockPlacement((prev) => {
          if (prev !== target) {
            setStatusNotice({
              type: "success",
              message:
                target === "below-batch"
                  ? "បានដាក់ផ្ទាំង «តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ» នៅខាងក្រោម បញ្ជីវីដេអូភាគ (Batch) ជាមួយទំហំឆ្លាតវៃ!"
                  : "បានដាក់ផ្ទាំង «តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ» ទៅពេញទទឹងខាងក្រោមវិញ។",
            });
          }
          return target;
        });
        setTimelineAutoOpenSignal((n) => n + 1);
      }
      setTimelinePanelDrag(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTimelinePanelDrag(null);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTimelinePanelDragging]);

  const handleStartTimelinePanelDrag = useCallback((startX: number, startY: number) => {
    setTimelinePanelDrag({
      curX: startX,
      curY: startY,
      hoverTarget: null,
    });
  }, []);

  const handleToggleTimelineDockPlacement = useCallback(() => {
    hasManualSplitRef.current = false;
    setTimelineDockPlacement((prev) => {
      const next: TimelineDockPlacement = prev === "below-batch" ? "bottom" : "below-batch";
      setStatusNotice({
        type: "success",
        message:
          next === "below-batch"
            ? "បានដាក់ផ្ទាំង «តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ» នៅខាងក្រោម បញ្ជីវីដេអូភាគ (Batch) ជាមួយទំហំឆ្លាតវៃ!"
            : "បានដាក់ផ្ទាំង «តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ» ទៅពេញទទឹងខាងក្រោមវិញ។",
      });
      return next;
    });
    setTimelineAutoOpenSignal((n) => n + 1);
  }, []);

  // Global pointer drag handler for resizing video stage left <-> right
  useEffect(() => {
    if (!isResizingStageSplit) return;
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const handleMove = (e: PointerEvent) => {
      const container = studioSplitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(76, Math.max(34, rawPct));
      hasManualSplitRef.current = true;
      setVideoPanelPct(Number(clamped.toFixed(1)));
    };

    const handleUp = () => {
      setIsResizingStageSplit(false);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [isResizingStageSplit]);

  const updateBatchItems = useCallback(
    (updater: (prev: BatchVideoItem[]) => BatchVideoItem[]) => {
      const next = updater(batchItemsRef.current);
      batchItemsRef.current = next;
      setBatchItems(next);
    },
    []
  );

  const setActiveBatchIdSynced = useCallback((id: string | null) => {
    activeBatchIdRef.current = id;
    setActiveBatchId(id);
  }, []);

  // Compute waveform peaks (real decoded media or synthetic speech envelope)
  const { waveformPeaks, peaksPerSec } = useMemo(() => {
    if (mediaAnalysis && mediaAnalysis.waveformPeaks.length > 0) {
      return {
        waveformPeaks: mediaAnalysis.waveformPeaks,
        peaksPerSec: mediaAnalysis.peaksPerSec,
      };
    }
    return {
      waveformPeaks: buildSyntheticDramaWaveform(cues, duration, 35),
      peaksPerSec: 35,
    };
  }, [mediaAnalysis, cues, duration]);

  const stageSnapshotRef = useRef({
    cues,
    characters,
    mediaFile,
    bgmAudioUrl,
    useBgmOnly,
    duration,
    mediaAnalysis,
    sourceVideoSize,
    platformFormat,
    videoFitMode,
    showSubtitles,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec,
    originalVolume,
    dubVolume,
    autoDucking,
    logoConfig,
    adBannerConfig,
    textMaskConfig,
    titleOverlayConfig,
  });
  stageSnapshotRef.current = {
    cues,
    characters,
    mediaFile,
    bgmAudioUrl,
    useBgmOnly,
    duration,
    mediaAnalysis,
    sourceVideoSize,
    platformFormat,
    videoFitMode,
    showSubtitles,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec,
    originalVolume,
    dubVolume,
    autoDucking,
    logoConfig,
    adBannerConfig,
    textMaskConfig,
    titleOverlayConfig,
  };

  const revokeUrlIfUnusedByBatch = useCallback((url: string | null) => {
    if (!url || !url.startsWith("blob:")) return;
    const stillOwned = batchItemsRef.current.some(
      (it) =>
        it.videoUrl === url ||
        it.bgmAudioUrl === url ||
        it.renderedMp4Url === url
    );
    if (!stillOwned) {
      URL.revokeObjectURL(url);
    }
  }, []);

  const cleanupServerTempFiles = useCallback(() => {
    void fetch("/api/system/cleanup-temp", { method: "POST" }).catch(() => {});
  }, []);

  const stripHeavyAudioFromCues = useCallback(
    (cueList: DramaCue[]): DramaCue[] =>
      cueList.map(
        ({
          dubAudioBase64: _b64,
          dubAudioUrl: _url,
          ...rest
        }) => rest
      ),
    []
  );

  const selectedCue = useMemo(
    () => cues.find((c) => c.id === selectedCueId) || null,
    [cues, selectedCueId]
  );

  const originalVolumeRef = useRef(originalVolume);
  originalVolumeRef.current = originalVolume;
  const autoDuckingRef = useRef(autoDucking);
  autoDuckingRef.current = autoDucking;
  const dubVolumeRef = useRef(dubVolume);
  dubVolumeRef.current = dubVolume;
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const useBgmOnlyRef = useRef(useBgmOnly);
  useBgmOnlyRef.current = useBgmOnly;
  const bgmAudioUrlRef = useRef(bgmAudioUrl);
  bgmAudioUrlRef.current = bgmAudioUrl;

  const syncMediaVolumes = useCallback(
    (timeSec?: number) => {
      const t = typeof timeSec === "number" ? timeSec : playbackClock.getTime();
      const hasCueDub = cuesRef.current.some(
        (c) => Boolean(c.dubAudioUrl) && t >= c.startSec && t <= c.endSec
      );
      const isDubSpeaking = Boolean(
        isPlayingRef.current &&
          (activeDubAudiosRef.current.size > 0 || hasCueDub)
      );
      lastDuckSpeakingRef.current = isDubSpeaking;

      const origVol = originalVolumeRef.current;
      const targetVol =
        autoDuckingRef.current && isDubSpeaking
          ? Math.min(origVol, 0.12)
          : origVol;
      const clampedVol = Math.max(0, Math.min(1, targetVol));
      const speed = playbackSpeedRef.current;
      const shouldMuteVid = Boolean(
        useBgmOnlyRef.current && bgmAudioUrlRef.current
      );

      const vid = videoRef.current;
      if (vid) {
        if (Math.abs(vid.playbackRate - speed) > 0.001) {
          vid.playbackRate = speed;
        }
        if (vid.muted !== shouldMuteVid) {
          vid.muted = shouldMuteVid;
        }
        if (Math.abs(vid.volume - clampedVol) > 0.002) {
          vid.volume = clampedVol;
        }
      }

      const bgm = bgmAudioRef.current;
      if (bgm) {
        if (Math.abs(bgm.playbackRate - speed) > 0.001) {
          bgm.playbackRate = speed;
        }
        if (Math.abs(bgm.volume - clampedVol) > 0.002) {
          bgm.volume = clampedVol;
        }
      }
    },
    [playbackClock]
  );

  const preloadUpcomingDubCues = useCallback((playTimeSec: number) => {
    const pool = preloadedDubPoolRef.current;
    const list = cuesRef.current;
    // Evict expired or stale preloaded entries
    for (const [id, entry] of pool.entries()) {
      const found = list.find((c) => c.id === id);
      if (
        !found ||
        !found.dubAudioUrl ||
        found.dubAudioUrl !== entry.url ||
        found.endSec < playTimeSec - 1
      ) {
        try {
          entry.audio.removeAttribute("src");
        } catch {
          // ignore
        }
        pool.delete(id);
      }
    }

    let queued = 0;
    for (let i = 0; i < list.length && queued < 3; i++) {
      const cue = list[i];
      if (!cue.dubAudioUrl) continue;
      if (cue.endSec < playTimeSec) continue;
      if (cue.startSec > playTimeSec + 14) break;
      if (triggeredPlaybackCueIdsRef.current.has(cue.id)) continue;
      if (activeDubAudiosRef.current.has(cue.id)) continue;
      queued++;
      if (pool.has(cue.id)) continue;
      try {
        const audio = new Audio();
        audio.preload = "auto";
        audio.src = cue.dubAudioUrl;
        audio.load();
        pool.set(cue.id, { url: cue.dubAudioUrl, audio });
      } catch {
        // ignore preload failure
      }
    }
  }, []);

  const stopAllActiveDubPlayers = useCallback(
    (resetTriggered = true) => {
      for (const audio of activeDubAudiosRef.current.values()) {
        try {
          audio.pause();
          audio.removeAttribute("src");
        } catch {
          // ignore audio cleanup error
        }
      }
      activeDubAudiosRef.current.clear();
      if (resetTriggered) {
        triggeredPlaybackCueIdsRef.current.clear();
      }
      syncMediaVolumes();
    },
    [syncMediaVolumes]
  );

  const ensureLiveDubAudioBus = useCallback(() => {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!liveDubAudioCtxRef.current || liveDubAudioCtxRef.current.ctx.state === "closed") {
      try {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 10;
        compressor.ratio.value = 3.2;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.1;

        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, dubVolume * 1.15);
        gain.connect(compressor).connect(ctx.destination);
        liveDubAudioCtxRef.current = { ctx, gain, compressor };
      } catch {
        return null;
      }
    }
    if (liveDubAudioCtxRef.current.ctx.state === "suspended") {
      void liveDubAudioCtxRef.current.ctx.resume().catch(() => {});
    }
    return liveDubAudioCtxRef.current;
  }, [dubVolume]);

  // Sync <video> & Clean BGM <audio> volumes with auto-ducking & playback rate (zero playback re-renders)
  useEffect(() => {
    syncMediaVolumes();
  }, [
    syncMediaVolumes,
    originalVolume,
    autoDucking,
    cues,
    isPlaying,
    playbackSpeed,
    useBgmOnly,
    bgmAudioUrl,
  ]);

  // Manage Clean BGM <audio> play/pause state transitions without per-frame React dependencies
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm || !bgmAudioUrl) return;
    if (isPlaying && useBgmOnly) {
      const liveTime = playbackClock.getTime();
      if (Math.abs(bgm.currentTime - liveTime) > 0.35) {
        bgm.currentTime = liveTime;
        lastBgmSeekAtRef.current = performance.now();
      }
      if (bgm.paused) {
        void bgm.play().catch(() => {});
      }
    } else if (!bgm.paused) {
      bgm.pause();
    }
  }, [isPlaying, useBgmOnly, bgmAudioUrl, playbackClock]);

  // Zero-skip, overlap-safe Khmer Dub Audio volume sync
  useEffect(() => {
    if (liveDubAudioCtxRef.current) {
      liveDubAudioCtxRef.current.gain.gain.value = Math.max(0, dubVolume * 1.15);
    } else {
      for (const audio of activeDubAudiosRef.current.values()) {
        audio.volume = Math.max(0, Math.min(1, dubVolume));
      }
    }
  }, [dubVolume]);

  const triggerDubCuesAtTime = useCallback(
    (playTimeSec: number) => {
      const prevT = prevPlayheadSecRef.current;
      if (playTimeSec < prevT - 0.15) {
        stopAllActiveDubPlayers(true);
      }

      const cuesToStart = findCuesToTriggerAtTime(
        cuesRef.current,
        prevT,
        playTimeSec,
        triggeredPlaybackCueIdsRef.current
      );
      prevPlayheadSecRef.current = playTimeSec;

      if (cuesToStart.length === 0) return;

      const bus = ensureLiveDubAudioBus();
      const curDubVol = dubVolumeRef.current;
      const curSpeed = playbackSpeedRef.current;

      for (const cue of cuesToStart) {
        if (!cue.dubAudioUrl) continue;
        triggeredPlaybackCueIdsRef.current.add(cue.id);

        const preloaded = preloadedDubPoolRef.current.get(cue.id);
        let audio: HTMLAudioElement;
        if (preloaded && preloaded.url === cue.dubAudioUrl) {
          audio = preloaded.audio;
          preloadedDubPoolRef.current.delete(cue.id);
        } else {
          audio = new Audio(cue.dubAudioUrl);
        }

        if (bus) {
          try {
            audio.volume = 1.0;
            const srcNode = bus.ctx.createMediaElementSource(audio);
            srcNode.connect(bus.gain);
          } catch {
            audio.volume = Math.max(0, Math.min(1, curDubVol));
          }
        } else {
          audio.volume = Math.max(0, Math.min(1, curDubVol));
        }

        const cueDur = Math.max(0.4, cue.endSec - cue.startSec);
        const fitRate =
          cue.fitToCue && cue.dubDurationSec
            ? Math.min(1.42, Math.max(0.92, cue.dubDurationSec / cueDur))
            : 1.0;
        const effectiveRate = Math.min(2, Math.max(0.5, curSpeed * fitRate));
        audio.playbackRate = effectiveRate;

        const offsetIntoCue = Math.max(0, playTimeSec - cue.startSec);
        const naturalDur = cue.dubDurationSec || cueDur;
        if (offsetIntoCue > 0.18 && offsetIntoCue * fitRate < naturalDur - 0.08) {
          audio.currentTime = offsetIntoCue * fitRate;
        }

        const cleanupAudio = () => {
          if (activeDubAudiosRef.current.get(cue.id) === audio) {
            activeDubAudiosRef.current.delete(cue.id);
            syncMediaVolumes();
          }
        };
        audio.addEventListener("ended", cleanupAudio, { once: true });
        audio.addEventListener("error", cleanupAudio, { once: true });

        activeDubAudiosRef.current.set(cue.id, audio);
        syncMediaVolumes(playTimeSec);
        void audio.play().catch(cleanupAudio);
      }

      preloadUpcomingDubCues(playTimeSec);
    },
    [ensureLiveDubAudioBus, preloadUpcomingDubCues, stopAllActiveDubPlayers, syncMediaVolumes]
  );

  // Stop active dub players cleanly when paused and preload upcoming cues ahead of playhead
  useEffect(() => {
    if (!isPlaying) {
      stopAllActiveDubPlayers(true);
      const t = playbackClock.getTime();
      prevPlayheadSecRef.current = t;
      setCurrentTime(t);
    } else {
      const t = playbackClock.getTime();
      preloadUpcomingDubCues(t);
      triggerDubCuesAtTime(t);
    }
  }, [
    isPlaying,
    cues,
    playbackClock,
    preloadUpcomingDubCues,
    stopAllActiveDubPlayers,
    triggerDubCuesAtTime,
  ]);

  // Zero-React-Render 60fps Playhead Animation Loop (DOM clock + preloaded dub audio)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTick = performance.now();
    let lastBgmCheckTick = lastTick;

    const step = (now: number) => {
      const dt = (now - lastTick) / 1000;
      lastTick = now;

      const vid = videoRef.current;
      let nextTime = playbackClock.getTime();

      if (videoUrl && vid) {
        if (vid.ended) {
          const endT = Math.min(durationRef.current, vid.currentTime || durationRef.current);
          playbackClock.setTime(endT);
          setCurrentTime(endT);
          setIsPlaying(false);
          return;
        }
        nextTime = vid.currentTime;
      } else {
        const advanced = nextTime + dt * playbackSpeedRef.current;
        if (advanced >= durationRef.current) {
          playbackClock.setTime(0);
          setCurrentTime(0);
          setIsPlaying(false);
          return;
        }
        nextTime = advanced;
      }

      playbackClock.setTime(nextTime);
      triggerDubCuesAtTime(nextTime);

      // Update auto-ducking volume directly on DOM elements only when speaking state changes
      const activeList = cuesRef.current;
      let hasCueDub = false;
      for (let i = 0; i < activeList.length; i++) {
        const c = activeList[i];
        if (nextTime >= c.startSec && nextTime <= c.endSec) {
          if (c.dubAudioUrl) hasCueDub = true;
          break;
        }
      }
      const nextSpeaking = activeDubAudiosRef.current.size > 0 || hasCueDub;
      if (nextSpeaking !== lastDuckSpeakingRef.current) {
        syncMediaVolumes(nextTime);
      }

      // Periodically warm upcoming dub audio clips ahead of playhead
      if (now - lastPreloadCheckAtRef.current >= 1200) {
        lastPreloadCheckAtRef.current = now;
        preloadUpcomingDubCues(nextTime);
      }

      // Gently re-align Clean BGM audio only if drifted noticeably
      if (now - lastBgmCheckTick >= 500) {
        lastBgmCheckTick = now;
        const bgm = bgmAudioRef.current;
        if (
          bgm &&
          bgmAudioUrlRef.current &&
          useBgmOnlyRef.current &&
          !bgm.paused &&
          now - lastBgmSeekAtRef.current >= 1600 &&
          Math.abs(bgm.currentTime - nextTime) > 0.45
        ) {
          bgm.currentTime = nextTime;
          lastBgmSeekAtRef.current = now;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    videoUrl,
    playbackClock,
    preloadUpcomingDubCues,
    syncMediaVolumes,
    triggerDubCuesAtTime,
  ]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(duration, timeSec));
      prevPlayheadSecRef.current = clamped;
      playbackClock.setTime(clamped);
      setCurrentTime(clamped);
      stopAllActiveDubPlayers(true);
      if (videoRef.current && videoUrl) {
        videoRef.current.currentTime = clamped;
      }
      if (bgmAudioRef.current && bgmAudioUrl) {
        bgmAudioRef.current.currentTime = clamped;
        lastBgmSeekAtRef.current = performance.now();
      }
    },
    [duration, videoUrl, bgmAudioUrl, playbackClock, stopAllActiveDubPlayers]
  );

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    const bgm = bgmAudioRef.current;
    const liveTime = playbackClock.getTime();
    if (isPlaying) {
      setIsPlaying(false);
      setCurrentTime(liveTime);
      if (vid && videoUrl) vid.pause();
      if (bgm && bgmAudioUrl) bgm.pause();
    } else {
      setIsPlaying(true);
      if (vid && videoUrl) {
        void vid.play().catch(() => {});
      }
      if (bgm && bgmAudioUrl && useBgmOnly) {
        bgm.currentTime = liveTime;
        lastBgmSeekAtRef.current = performance.now();
        void bgm.play().catch(() => {});
      }
    }
  }, [isPlaying, videoUrl, bgmAudioUrl, useBgmOnly, playbackClock]);

  // Global keyboard shortcuts (Space play/pause when not typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        handleSeek(playbackClock.getTime() - 1);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        handleSeek(playbackClock.getTime() + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleTogglePlay, handleSeek, playbackClock]);

  const handleUpdateCue = useCallback((id: string, patch: Partial<DramaCue>) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const handleUpdateCueTiming = useCallback(
    (id: string, startSec: number, endSec: number) => {
      setCues((prev) =>
        prev.map((c) => (c.id === id ? { ...c, startSec, endSec } : c))
      );
    },
    []
  );

  const handleRunStoryAnalysis = useCallback(
    async (includeVideoFrames: boolean) => {
      if (cues.length === 0 && !storyExtraNotes.trim()) {
        setStoryAnalysisError(
          "សូមមានឃ្លាបកប្រែលើ Timeline ឬបញ្ចូលអត្ថបទសាច់រឿងជាមុនសិន។"
        );
        return;
      }
      setIsAnalyzingStory(true);
      setStoryAnalysisError(null);
      try {
        const videoFrames =
          includeVideoFrames && videoUrl
            ? await extractVideoKeyframesForStory(videoUrl, duration, 4)
            : [];

        const result = await fetchJsonSafe<StoryAnalysisResult>(
          "/api/drama/analyze-story",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cues: cues.map((c) => ({
                id: c.id,
                startSec: c.startSec,
                endSec: c.endSec,
                speakerName: c.speakerName,
                speakerGender: c.speakerGender || "female",
                speakerAgeGroup: c.speakerAgeGroup || "adult",
                emotion: c.emotion,
                chineseText: c.chineseText,
                khmerText: c.khmerText,
              })),
              dramaGenre,
              extraNotes: storyExtraNotes,
              videoFrames,
              durationSec: duration,
              mediaTitle: mediaFile?.name || "",
            }),
          },
          {
            maxHtmlRetries: 1,
            fallbackError: "បរាជ័យក្នុងការវិភាគសាច់រឿង",
          }
        );

        setStoryAnalysis(result);
        setStatusNotice({
          type: "success",
          message: `បានវិភាគសាច់រឿង និងសម្រាយន័យ ${result.refinedCues.length} ឃ្លា + ${result.narrationSegments.length} ផ្នែកសម្រាយរឿងរួចរាល់!`,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "បរាជ័យក្នុងការវិភាគសាច់រឿង";
        setStoryAnalysisError(msg);
      } finally {
        setIsAnalyzingStory(false);
      }
    },
    [cues, storyExtraNotes, videoUrl, duration, dramaGenre, mediaFile]
  );

  const handleApplyStoryRefinedCues = useCallback(
    (updates: Array<{ id: string; khmerText: string; emotion?: EmotionKey }>) => {
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      let updatedCount = 0;
      setCues((prev) =>
        prev.map((c) => {
          const patch = updateMap.get(c.id);
          if (!patch) return c;
          const textChanged = patch.khmerText !== c.khmerText;
          updatedCount++;
          return {
            ...c,
            khmerText: patch.khmerText,
            emotion: patch.emotion || c.emotion,
            ...(textChanged
              ? {
                  dubAudioBase64: undefined,
                  dubAudioUrl: undefined,
                  dubDurationSec: undefined,
                  dubEngineUsed: undefined,
                  lastSynthKey: undefined,
                }
              : {}),
          };
        })
      );
      setStatusNotice({
        type: "success",
        message: `បានអនុវត្តឃ្លាសម្រាយន័យតាមសាច់រឿងចំនួន ${updatedCount} ឃ្លាទៅលើ Timeline!`,
      });
    },
    []
  );

  const handleSendNarrationToTimeline = useCallback(
    (segments: StoryNarrationSegment[], narratorVoiceId: string) => {
      if (segments.length === 0) return;
      const chosenVoice =
        allVoices.find((v) => v.id === narratorVoiceId) || allVoices[0];
      const voiceId = chosenVoice?.id || "apsara-narrator";
      const basePreset = VOICE_PRESETS.storyteller.key;
      const speakerAgeGroup: SpeakerAgeGroup =
        chosenVoice?.ageGroup && chosenVoice.ageGroup !== "singer"
          ? chosenVoice.ageGroup
          : "adult";

      const narratorCues: DramaCue[] = segments.map((seg, idx) => ({
        id: `narr-${Date.now()}-${idx}`,
        startSec: seg.startSec,
        endSec: seg.endSec,
        speakerId: "narrator",
        speakerName: "អ្នកនិទានរឿង",
        speakerGender: chosenVoice?.gender || "male",
        speakerAgeGroup,
        chineseText: seg.title,
        khmerText: seg.narrationKhmer,
        voiceId,
        emotion: seg.emotion || "natural",
        breathLevel: "natural",
        preset: basePreset,
        fitToCue: true,
      }));

      const maxSegEnd = narratorCues.reduce(
        (m, c) => Math.max(m, c.endSec),
        duration
      );
      setCues(narratorCues);
      setSelectedCueId(narratorCues[0]?.id ?? null);
      if (maxSegEnd > duration) setDuration(maxSegEnd);
      setActiveTab("studio");
      setStatusNotice({
        type: "success",
        message: `បានបញ្ជូនអត្ថបទសម្រាយសាច់រឿង ${narratorCues.length} ផ្នែកទៅកាន់ Timeline ជាសំឡេងអ្នកនិទានរឿងរួចរាល់!`,
      });
    },
    [allVoices, duration]
  );

  const handleStretchCueToDub = useCallback(
    (id: string) => {
      let nextDuration = duration;
      setCues((prev) => {
        const res = stretchCueWithoutOverlap(
          prev,
          id,
          duration,
          antiOverlapEnabled,
          0.08
        );
        nextDuration = res.maxEndSec;
        return res.cues;
      });
      if (nextDuration > duration) {
        setDuration(nextDuration);
      }
    },
    [antiOverlapEnabled, duration]
  );

  const handleSmartAutoArrange = useCallback(() => {
    const res = resolveAllCueOverlaps(cues, duration, {
      gapSec: 0.08,
      fitToDubDuration: true,
    });
    setCues(res.cues);
    if (res.maxEndSec > duration) {
      setDuration(res.maxEndSec);
    }
    setStatusNotice({
      type: "success",
      message:
        res.adjustedCount > 0
          ? `បានតម្រៀបឆ្លាតវៃ និងបន្លាយតាមសំឡេងខ្មែរ ApsaraVox ចំនួន ${res.adjustedCount} ឃ្លាដោយមិនជាន់គ្នា!`
          : "ឃ្លានិយាយ និងសំឡេងតួអង្គទាំងអស់ត្រូវបានតម្រៀបស្អាតគ្មានការជាន់គ្នារួចហើយ!",
    });
  }, [cues, duration]);

  // Upload Video or Audio File + Extract Real Waveform + Auto Vocal Removal + Optional Auto-Listen
  const handleVideoFileUpload = async (
    file: File,
    options?: { skipAutoExtract?: boolean }
  ) => {
    stagePipelineAbortRef.current?.abort();
    autoRenderAbortRef.current?.abort();
    const uploadController = new AbortController();
    stagePipelineAbortRef.current = uploadController;

    const willAutoRemove = autoRemoveVocalsOnUpload && !options?.skipAutoExtract;
    setStatusNotice({
      type: "info",
      message: willAutoRemove
        ? `កំពុងវិភាគរលកសំឡេង & ដកសំឡេងនិយាយ (ទុកតែភ្លេង) ពី «${file.name}»...`
        : `កំពុងបំបែកសំឡេង និងវិភាគរលកសំឡេងពី «${file.name}»...`,
    });
    setActiveBatchIdSynced(null);
    revokeUrlIfUnusedByBatch(videoUrl);
    revokeUrlIfUnusedByBatch(bgmAudioUrl);
    setBgmAudioUrl(null);
    setUseBgmOnly(false);
    setMediaFile(file);
    setSourceVideoSize(null);

    // Clear built-in sample drama cues when loading a real user video/audio file so sample lines never appear at intro/mid/outro
    if (isInitialSampleCueSet(cuesRef.current)) {
      cuesRef.current = [];
      setCues([]);
      setSelectedCueId(null);
    }

    const nextUrl = URL.createObjectURL(file);
    currentVideoUrlRef.current = nextUrl;
    setVideoUrl(nextUrl);
    setIsPlaying(false);
    playbackClock.setTime(0);
    setCurrentTime(0);

    // Run server FFmpeg vocal removal in parallel as soon as a new video is loaded
    const vocalRemovalTask = willAutoRemove
      ? (async (): Promise<{ bgmUrl: string; strategy: string } | null> => {
          setIsRemovingVocals(true);
          try {
            const { bgmUrl: nextBgmUrl, strategy } = await requestVocalRemovalForFile(
              file,
              uploadController.signal
            );
            if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) {
              if (nextBgmUrl.startsWith("blob:")) URL.revokeObjectURL(nextBgmUrl);
              return null;
            }
            revokeUrlIfUnusedByBatch(stageSnapshotRef.current.bgmAudioUrl);
            setBgmAudioUrl(nextBgmUrl);
            setUseBgmOnly(true);
            setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
            return { bgmUrl: nextBgmUrl, strategy };
          } catch (err) {
            if (!isAbortError(err)) {
              console.warn("Auto vocal removal skipped:", err);
            }
            return null;
          } finally {
            if (currentVideoUrlRef.current === nextUrl) {
              setIsRemovingVocals(false);
            }
          }
        })()
      : null;

    pendingVocalRemovalRef.current = vocalRemovalTask;
    if (vocalRemovalTask) {
      void vocalRemovalTask.finally(() => {
        if (pendingVocalRemovalRef.current === vocalRemovalTask) {
          pendingVocalRemovalRef.current = null;
        }
      });
    }

    try {
      const analysis = await analyzeMediaAudio(file);
      if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
      setMediaAnalysis(analysis);
      setDuration(Math.max(5, analysis.durationSec));
      if (autoExtractOnUpload && !options?.skipAutoExtract && analysis.chunks.length > 0) {
        await handleAutoTranscribeAndTranslate(analysis, uploadController.signal);
        if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
        if (vocalRemovalTask) {
          await vocalRemovalTask;
        }
      } else {
        if (vocalRemovalTask) {
          setStatusNotice({
            type: "info",
            message: `បានវិភាគរលកសំឡេងរួច (${analysis.durationSec.toFixed(
              1
            )}s) — កំពុងដកសំឡេងនិយាយ (ទុកតែភ្លេងសុទ្ធ)...`,
          });
          const bgmResult = await vocalRemovalTask;
          if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
          if (bgmResult) {
            setStatusNotice({
              type: "success",
              message: `បានផ្ទុកវីដេអូ & ដកសំឡេងនិយាយ (ទុកតែភ្លេងសុទ្ធ) រួចរាល់ (${analysis.durationSec.toFixed(
                1
              )}s)!`,
            });
            return;
          }
        }
        if (uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) return;
        setStatusNotice({
          type: "success",
          message: `បានផ្ទុកវីដេអូ & រលកសំឡេងរួចរាល់ (${analysis.durationSec.toFixed(
            1
          )}s)។ លោកអ្នកអាចចុច «⚡ ស្តាប់ & បំបែកឃ្លា» ឬ «ដកសំឡេងនិយាយ»។`,
        });
      }
    } catch (err) {
      if (isAbortError(err) || uploadController.signal.aborted || currentVideoUrlRef.current !== nextUrl) {
        return;
      }
      setMediaAnalysis(null);
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? `បានផ្ទុកវីដេអូ ប៉ុន្តែមិនអាចដកស្រង់សំឡេងបាន៖ ${err.message}`
            : "មិនអាចវិភាគសំឡេងពីឯកសារនេះបានទេ",
      });
    } finally {
      if (stagePipelineAbortRef.current === uploadController) {
        stagePipelineAbortRef.current = null;
      }
    }
  };

  // Reusable Server FFmpeg DSP Vocal Removal
  const requestVocalRemovalForFile = async (
    fileToProcess: File,
    signal?: AbortSignal
  ): Promise<{ bgmUrl: string; strategy: string }> => {
    const dotIdx = fileToProcess.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? fileToProcess.name.slice(dotIdx) : ".mp4";
    const wavResult = await fetchBinarySafe(
      `/api/audio/remove-vocals?mode=${encodeURIComponent(vocalRemovalMode)}&ext=${encodeURIComponent(ext)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: fileToProcess,
        signal,
      },
      {
        expectedKind: "wav",
        maxRetries: 1,
        fallbackError: "មិនអាចដកសំឡេងនិយាយចេញបានទេ",
      }
    );

    const strategy =
      wavResult.headers.get("X-Vocal-Removal-Strategy") || "multiband-midside";
    return {
      bgmUrl: URL.createObjectURL(wavResult.blob),
      strategy,
    };
  };

  // Clean Vocal Removal: Strip dialogue and keep BGM via server FFmpeg DSP
  const handleRemoveVocals = async (targetFile?: File) => {
    const fileToProcess = targetFile || mediaFile;
    if (!fileToProcess) {
      bgmInputRef.current?.click();
      return;
    }

    setIsRemovingVocals(true);
    setStatusNotice({
      type: "info",
      message: `កំពុងដកសំឡេងនិយាយចេញពី «${fileToProcess.name}» ទុកតែភ្លេងសុទ្ធ...`,
    });

    try {
      const { bgmUrl: nextBgmUrl, strategy } = await requestVocalRemovalForFile(fileToProcess);
      revokeUrlIfUnusedByBatch(bgmAudioUrl);
      setBgmAudioUrl(nextBgmUrl);
      setUseBgmOnly(true);
      setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
      if (activeBatchIdRef.current) {
        const activeId = activeBatchIdRef.current;
        updateBatchItems((prev) =>
          prev.map((it) =>
            it.id === activeId
              ? { ...it, bgmAudioUrl: nextBgmUrl, useBgmOnly: true }
              : it
          )
        );
      }

      setStatusNotice({
        type: "success",
        message: `បានដកសំឡេងនិយាយចេញស្អាតទុកតែភ្លេងរួចរាល់ (${
          strategy === "spectral-mono" ? "Spectral Mono" : "Multi-Band Mid/Side"
        })! ឥឡូវអាចចាក់ភ្លេងសុទ្ធជាមួយសំឡេងខ្មែរ ឬទាញយកភ្លេងបាន។`,
      });
    } catch (err) {
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មានបញ្ហាក្នុងការដកសំឡេងនិយាយចេញ",
      });
    } finally {
      setIsRemovingVocals(false);
    }
  };

  const handleDownloadCleanBgm = () => {
    if (!bgmAudioUrl) return;
    void saveDownloadedFile(bgmAudioUrl, "apsaradub-clean-bgm-48khz.wav");
  };

  const handleDownloadCurrentSrt = () => {
    if (cues.length === 0) return;
    const srt = exportCuesToSrt(cues, showBilingual ? "bilingual" : "khmer");
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const baseName = mediaFile
      ? mediaFile.name.replace(/\.[^.]+$/, "")
      : "apsaradub-subtitles";
    void saveDownloadedFile(
      blob,
      `${baseName}-${showBilingual ? "bilingual" : "khmer"}.srt`
    );
  };

  // Import SRT/VTT File or Text
  const handleImportSrtText = (text: string) => {
    const parsed = parseSrtOrVtt(text)
      .map((p) => ({
        ...p,
        text: sanitizeTranscriptText(p.text),
      }))
      .filter((p) => p.text.length > 0);
    if (parsed.length === 0) {
      setStatusNotice({
        type: "error",
        message: "ទម្រង់ SRT / VTT មិនត្រឹមត្រូវ ឬគ្មានទិន្នន័យ។",
      });
      return;
    }
    const maxEnd = Math.max(...parsed.map((p) => p.endSec));
    const defaultChar = characters[0];
    const importedCues: DramaCue[] = parsed.map((p, i) => ({
      id: `srt_${Date.now()}_${i}`,
      startSec: Number(p.startSec.toFixed(2)),
      endSec: Number(p.endSec.toFixed(2)),
      speakerId: defaultChar.id,
      speakerName: defaultChar.name,
      chineseText: p.text,
      khmerText: "",
      voiceId: defaultChar.defaultVoiceId,
      emotion: "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    }));
    setCues(importedCues);
    setSelectedCueId(importedCues[0].id);
    if (!videoUrl) setDuration(Math.max(20, maxEnd + 2));

    if (!allowKhmerTranslationRef.current || autoExtractOnUploadRef.current) {
      setStatusNotice({
        type: "info",
        message: `បាននាំចូល ${importedCues.length} ឃ្លាពី SRT — កំពុងបកប្រែ និងបង្កើតសំឡេងតួអង្គដោយស្វ័យប្រវត្តិ...`,
      });
      window.setTimeout(() => {
        void autoProcessCharacterLanesRef.current?.(undefined, importedCues);
      }, 0);
    } else {
      setStatusNotice({
        type: "success",
        message: `បាននាំចូល ${importedCues.length} ឃ្លាពី SRT។ ចុច «បកប្រែចិន→ខ្មែរ» ដើម្បីបកប្រែស្វ័យប្រវត្តិ។`,
      });
    }
  };

  // Smart Voice Casting by (Gender + AgeGroup) using ApsaraVox Catalog
  const pickVoiceForSpeaker = useCallback(
    (
      gender: "female" | "male",
      ageGroup: SpeakerAgeGroup,
      usedVoiceIds: Set<string>
    ): string => {
      const pools: Record<string, string[]> = {
        "female:child": ["12966", "40", "91"], // Nita, Bosba, Maly
        "male:child": ["16985", "86", "87"], // Dara, Setha, Rithy
        "female:teen": ["40", "12966", "88"], // Bosba, Nita, Phanin
        "male:teen": ["86", "16985", "36"], // Setha, Dara, Borey
        "female:senior": ["85", "16987", "90"], // Theary, Mey, Neary
        "male:senior": ["89", "95", "16989"], // Oudom, Chanda, Seth
        "female:adult": ["16994", "91", "16991", "85", "40", "16987", "90", "12966", "88"],
        "male:adult": ["16993", "93", "16985", "89", "87", "94", "36", "95", "16989", "86"],
      };
      const candidates = pools[`${gender}:${ageGroup}`] || pools[`${gender}:adult`];
      const unused = candidates.find((id) => !usedVoiceIds.has(id));
      if (unused) return unused;
      return candidates[usedVoiceIds.size % candidates.length];
    },
    []
  );

  const formatKhmerAgeRoleLabel = (
    gender: "female" | "male",
    ageGroup: SpeakerAgeGroup
  ): string => {
    if (ageGroup === "child") return gender === "female" ? "ក្មេងស្រី · កុមារ" : "ក្មេងប្រុស · កុមារ";
    if (ageGroup === "teen") return gender === "female" ? "យុវតី · ក្មេងជំទង់" : "យុវជន · ក្មេងជំទង់";
    if (ageGroup === "senior") return gender === "female" ? "លោកយាយ · មនុស្សចាស់" : "លោកតា · មនុស្សចាស់";
    return gender === "female" ? "តួអង្គស្រី · ពេញវ័យ" : "តួអង្គប្រុស · ពេញវ័យ";
  };

  // Helper to ensure CharacterProfile exists for an AI-detected speaker with exact age & gender matching
  const resolveOrAddCharacter = useCallback(
    (
      speakerName: string,
      gender: "female" | "male",
      ageGroup: SpeakerAgeGroup,
      charPool: CharacterProfile[]
    ): CharacterProfile => {
      const cleanName = speakerName.trim() || formatKhmerAgeRoleLabel(gender, ageGroup);
      const normalized = cleanName.toLowerCase();
      const exactMatch = charPool.find(
        (c) => c.name.trim().toLowerCase() === normalized && c.gender === gender
      );
      if (exactMatch) {
        if (!exactMatch.ageGroup) exactMatch.ageGroup = ageGroup;
        return exactMatch;
      }
      const sameNameOtherGender = charPool.some(
        (c) => c.name.trim().toLowerCase() === normalized && c.gender !== gender
      );
      const uniqueName = sameNameOtherGender
        ? `${cleanName} (${gender === "male" ? "ប្រុស" : "ស្រី"})`
        : cleanName;

      const usedVoiceIds = new Set(charPool.map((c) => c.defaultVoiceId));
      const matchedVoiceId = pickVoiceForSpeaker(gender, ageGroup, usedVoiceIds);
      const matchedVoice =
        allVoices.find((v) => v.id === matchedVoiceId) || allVoices[0];

      const newChar: CharacterProfile = {
        id: `char_${Date.now()}_${charPool.length}`,
        name: uniqueName,
        gender,
        ageGroup,
        roleLabel: formatKhmerAgeRoleLabel(gender, ageGroup),
        defaultVoiceId: matchedVoice.id,
        defaultEmotion: "natural",
      };
      charPool.push(newChar);
      return newChar;
    },
    [allVoices, pickVoiceForSpeaker]
  );

  // Lightning-Fast Streaming Pipeline: Gemini AI Audio Analysis -> Speaker Classification -> Khmer Translation
  const transcribeAndTranslateAnalysis = async (
    analysis: DecodedMediaAnalysis,
    onProgress?: (completed: number, total: number, phrases: number) => void,
    signal?: AbortSignal,
    onPartialResult?: (partial: { cues: DramaCue[]; characters: CharacterProfile[] }) => void
  ): Promise<{
    cues: DramaCue[];
    characters: CharacterProfile[];
    elapsedSec: number;
    modelUsed: string;
    languageUsed?: string;
  }> => {
    const startedAt = performance.now();
    const chunks = analysis.chunks;
    const totalChunks = chunks.length;
    if (totalChunks === 0) {
      return { cues: [], characters: [], elapsedSec: 0, modelUsed: "gemini-3.5-flash-lite" };
    }

    type RawExtractedCue = {
      startSec: number;
      endSec: number;
      speakerName: string;
      speakerGender: "female" | "male";
      speakerAgeGroup: SpeakerAgeGroup;
      emotion: DramaCue["emotion"];
      chineseText: string;
      khmerText: string;
    };

    const chunkResults: RawExtractedCue[][] = Array.from(
      { length: totalChunks },
      () => []
    );
    const knownSpeakers = new Set<string>();
    let completedChunks = 0;
    let runningPhraseCount = 0;
    let detectedModelUsed = "";
    let detectedLanguageUsed: string | undefined;
    const failedChunkIdxs: number[] = [];
    let firstChunkErr: unknown = null;
    const batchStamp = Date.now();
    let lastEmitAt = 0;
    let emitTimer: number | null = null;

    const buildMergedSnapshot = (applyOverlapResolve: boolean) => {
      const sortedRaw = filterNonVideoExtractedCues(chunkResults.flat(), {
        waveformPeaks: analysis.waveformPeaks,
        peaksPerSec: analysis.peaksPerSec,
      }).sort((a, b) => a.startSec - b.startSec);
      if (sortedRaw.length === 0) {
        return { cues: [] as DramaCue[], characters: [] as CharacterProfile[] };
      }
      const nextCharPool: CharacterProfile[] = [];
      const collectedCues: DramaCue[] = sortedRaw.map((item, idx) => {
        const gender = item.speakerGender === "male" ? "male" : "female";
        const ageGroup: SpeakerAgeGroup = item.speakerAgeGroup || "adult";
        const char = resolveOrAddCharacter(
          item.speakerName,
          gender,
          ageGroup,
          nextCharPool
        );
        return {
          id: `ai_${batchStamp}_${idx}`,
          startSec: item.startSec,
          endSec: item.endSec,
          speakerId: char.id,
          speakerName: char.name,
          speakerGender: gender,
          speakerAgeGroup: ageGroup,
          chineseText: item.chineseText,
          khmerText: item.khmerText,
          voiceId: char.defaultVoiceId,
          emotion: item.emotion || "natural",
          breathLevel: "natural",
          preset: "storyteller",
          fitToCue: true,
        };
      });

      if (!applyOverlapResolve) {
        return { cues: collectedCues, characters: nextCharPool };
      }
      const resolved = resolveAllCueOverlaps(collectedCues, analysis.durationSec, {
        gapSec: 0.08,
        fitToDubDuration: false,
      });
      return { cues: resolved.cues, characters: nextCharPool };
    };

    const flushPartialSnapshot = () => {
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
        emitTimer = null;
      }
      if (!onPartialResult || signal?.aborted) return;
      lastEmitAt = performance.now();
      const snap = buildMergedSnapshot(false);
      if (snap.cues.length > 0) {
        onPartialResult(snap);
      }
    };

    const schedulePartialFlush = () => {
      if (!onPartialResult || signal?.aborted) return;
      const now = performance.now();
      if (now - lastEmitAt >= 150) {
        flushPartialSnapshot();
      } else if (emitTimer === null) {
        emitTimer = window.setTimeout(flushPartialSnapshot, 150);
      }
    };

    const processChunkAt = async (idx: number, allowDefer = true) => {
      if (signal?.aborted) {
        throw new DOMException("Cancelled", "AbortError");
      }
      const chunk = chunks[idx];
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (signal?.aborted) {
          throw new DOMException("Cancelled", "AbortError");
        }
        const streamedForChunk: RawExtractedCue[] = [];
        try {
          await postSseStream<
            RawExtractedCue & { count?: number; modelUsed?: string; languageUsed?: string }
          >(
            "/api/drama/transcribe-translate-stream",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: chunk.wavBase64,
                mimeType: "audio/wav",
                durationSec: chunk.durationSec,
                offsetSec: chunk.offsetSec,
                dramaGenre: dramaGenreRef.current,
                speedMode: transcribeSpeedRef.current,
                modelProfile: listenModelProfileRef.current,
                allowTranslation: true,
                useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
                existingSpeakers: Array.from(knownSpeakers),
              }),
              signal,
            },
            (eventName, payload) => {
              if (eventName === "cue" && payload) {
                const filteredList = filterNonVideoExtractedCues([payload], {
                  waveformPeaks: analysis.waveformPeaks,
                  peaksPerSec: analysis.peaksPerSec,
                });
                const safeCue = filteredList[0];
                if (!safeCue) return;
                streamedForChunk.push(safeCue);
                chunkResults[idx] = streamedForChunk;
                const name = String(safeCue.speakerName || "").trim();
                if (name) knownSpeakers.add(name);
                runningPhraseCount++;
                onProgress?.(completedChunks, totalChunks, runningPhraseCount);
                schedulePartialFlush();
              } else if (eventName === "done") {
                if (payload?.modelUsed) detectedModelUsed = String(payload.modelUsed);
                if (payload?.languageUsed && payload.languageUsed !== "auto") {
                  detectedLanguageUsed = String(payload.languageUsed);
                }
              }
            },
            { fallbackError: "ការស្តាប់ & បំបែកឃ្លាបរាជ័យ" }
          );

          chunkResults[idx] = streamedForChunk;
          completedChunks++;
          onProgress?.(completedChunks, totalChunks, runningPhraseCount);
          return;
        } catch (err) {
          if (isAbortError(err) || signal?.aborted) throw err;
          // Subtract any partial streamed counts before retrying this chunk
          if (streamedForChunk.length > 0) {
            runningPhraseCount = Math.max(0, runningPhraseCount - streamedForChunk.length);
            chunkResults[idx] = [];
          }
          lastErr = err;
          if (attempt < 2) {
            try {
              // Fast JSON fallback on retry in case SSE proxy was buffered
              const data = await fetchJsonSafe<{
                cues?: RawExtractedCue[];
                modelUsed?: string;
              }>(
                "/api/drama/transcribe-translate",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    audioBase64: chunk.wavBase64,
                    mimeType: "audio/wav",
                    durationSec: chunk.durationSec,
                    offsetSec: chunk.offsetSec,
                    dramaGenre: dramaGenreRef.current,
                    speedMode: transcribeSpeedRef.current,
                    modelProfile: listenModelProfileRef.current,
                    allowTranslation: true,
                    useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
                    existingSpeakers: Array.from(knownSpeakers),
                  }),
                  signal,
                },
                { maxHtmlRetries: 1, fallbackError: "ការស្តាប់ & បំបែកឃ្លាបរាជ័យ" }
              );
              if (data.modelUsed) detectedModelUsed = data.modelUsed;
              const rawExtracted: RawExtractedCue[] = Array.isArray(data.cues)
                ? data.cues
                : [];
              const extracted = filterNonVideoExtractedCues(rawExtracted, {
                waveformPeaks: analysis.waveformPeaks,
                peaksPerSec: analysis.peaksPerSec,
              });
              for (const item of extracted) {
                const name = String(item.speakerName || "").trim();
                if (name) knownSpeakers.add(name);
              }
              chunkResults[idx] = extracted;
              runningPhraseCount += extracted.length;
              completedChunks++;
              onProgress?.(completedChunks, totalChunks, runningPhraseCount);
              schedulePartialFlush();
              return;
            } catch (fallbackErr) {
              if (isAbortError(fallbackErr) || signal?.aborted) throw fallbackErr;
              lastErr = fallbackErr;
              await new Promise((r) => setTimeout(r, 450));
            }
          }
        }
      }

      if (allowDefer) {
        if (!firstChunkErr) firstChunkErr = lastErr;
        failedChunkIdxs.push(idx);
      } else {
        throw lastErr;
      }
    };

    try {
      const mode = transcribeSpeedRef.current;
      if (mode === "accurate" && totalChunks > 1) {
        await processChunkAt(0, true);
        let cursor = 1;
        const workers = Math.min(4, totalChunks - 1);
        await Promise.all(
          Array.from({ length: workers }, async () => {
            while (!signal?.aborted) {
              const idx = cursor++;
              if (idx >= totalChunks) break;
              await processChunkAt(idx, true);
            }
          })
        );
      } else {
        let cursor = 0;
        const maxWorkers = mode === "lightning" ? 8 : 6;
        const workers = Math.min(maxWorkers, totalChunks);
        await Promise.all(
          Array.from({ length: workers }, async () => {
            while (!signal?.aborted) {
              const idx = cursor++;
              if (idx >= totalChunks) break;
              await processChunkAt(idx, true);
            }
          })
        );
      }

      // Sequential cleanup pass for any chunk that hit burst rate limits
      if (failedChunkIdxs.length > 0 && !signal?.aborted) {
        for (const idx of failedChunkIdxs) {
          if (signal?.aborted) break;
          await new Promise((r) => setTimeout(r, 700));
          try {
            await processChunkAt(idx, false);
          } catch (retryErr) {
            if (isAbortError(retryErr) || signal?.aborted) throw retryErr;
            if (completedChunks === 0) throw retryErr;
          }
        }
      } else if (completedChunks === 0 && firstChunkErr) {
        throw firstChunkErr;
      }
    } finally {
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
        emitTimer = null;
      }
    }

    if (signal?.aborted) {
      throw new DOMException("Cancelled", "AbortError");
    }

    const finalResolved = buildMergedSnapshot(true);
    const elapsedSec = Number(((performance.now() - startedAt) / 1000).toFixed(1));
    return {
      ...finalResolved,
      elapsedSec,
      modelUsed: detectedModelUsed,
      languageUsed: detectedLanguageUsed,
    };
  };

  // Lightning Parallel Streaming Audio Listening -> Phrase Splitting -> Speaker Classification -> Khmer Translation
  const handleAutoTranscribeAndTranslate = async (
    overrideAnalysis?: DecodedMediaAnalysis | null,
    externalSignal?: AbortSignal
  ) => {
    let activeAnalysis = overrideAnalysis ?? mediaAnalysis;
    const ownedController = externalSignal ? null : new AbortController();
    if (ownedController) {
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = ownedController;
    }
    const pipelineSignal = externalSignal ?? ownedController?.signal;
    const entryVideoUrl = currentVideoUrlRef.current;

    setIsAutoPipelineRunning(true);
    const activeProfileMeta =
      LISTEN_MODEL_PROFILES.find((p) => p.key === listenModelProfileRef.current) ||
      LISTEN_MODEL_PROFILES[0];
    try {
      if (
        (!activeAnalysis || activeAnalysis.chunks.length === 0) &&
        (mediaFileRef.current || currentVideoUrlRef.current)
      ) {
        setStatusNotice({
          type: "info",
          message: "កំពុងវិភាគរលកសំឡេងពីវីដេអូមុនពេលស្តាប់ & បំបែកឃ្លា...",
        });
        setFileListenProgress({
          phaseLabel: "កំពុងវិភាគរលកសំឡេងពីវីដេអូ",
          modelLabel: activeProfileMeta.shortLabel,
          completedChunks: 0,
          totalChunks: 0,
          phrasesFound: 0,
        });
        let sourceMedia: Blob | null = mediaFileRef.current;
        if (!sourceMedia && currentVideoUrlRef.current) {
          const mediaResp = await fetch(currentVideoUrlRef.current, {
            signal: pipelineSignal,
          });
          if (!mediaResp.ok) {
            throw new Error("មិនអាចទាញយកសំឡេងពីវីដេអូបានទេ");
          }
          sourceMedia = await mediaResp.blob();
        }
        if (sourceMedia) {
          const sourceFile =
            sourceMedia instanceof File
              ? sourceMedia
              : new File([sourceMedia], "media.mp4", {
                  type: sourceMedia.type || "video/mp4",
                });
          const freshAnalysis = await analyzeMediaAudio(sourceFile);
          if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
            return;
          }
          setMediaAnalysis(freshAnalysis);
          setDuration((prev) => Math.max(prev, freshAnalysis.durationSec, 5));
          activeAnalysis = freshAnalysis;
        }
      }

      if (activeAnalysis && activeAnalysis.chunks.length > 0) {
        const totalChunks = activeAnalysis.chunks.length;
        setStatusNotice({
          type: "info",
          message: `⚡ កំពុងស្តាប់ & បំបែកឃ្លាល្បឿនរន្ទះបាញ់ (0/${totalChunks})...`,
        });
        setFileListenProgress({
          phaseLabel: "ស្តាប់សំឡេង & បំបែកឃ្លា",
          modelLabel: activeProfileMeta.shortLabel,
          completedChunks: 0,
          totalChunks,
          phrasesFound: 0,
        });

        const {
          cues: collectedCues,
          characters: nextCharPool,
          elapsedSec,
          modelUsed,
        } =
          await transcribeAndTranslateAnalysis(
            activeAnalysis,
            (completed, total, phrases) => {
              if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
                return;
              }
              setStatusNotice({
                type: "info",
                message: `⚡ ${activeProfileMeta.shortLabel} កំពុងស្តាប់ & បំបែកឃ្លា (${completed}/${total} · រកឃើញ ${phrases} ឃ្លា)...`,
              });
              setFileListenProgress((prev) => ({
                phaseLabel: "ស្តាប់សំឡេង & បំបែកឃ្លា",
                modelLabel: activeProfileMeta.shortLabel,
                completedChunks: completed,
                totalChunks: total,
                phrasesFound: phrases,
                latestSpeakerName: prev?.latestSpeakerName,
                latestOriginalText: prev?.latestOriginalText,
                latestKhmerText: prev?.latestKhmerText,
              }));
            },
            pipelineSignal,
            (partial) => {
              if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
                return;
              }
              if (partial.characters.length > 0) setCharacters(partial.characters);
              setCues(partial.cues);
              const latestCue = partial.cues[partial.cues.length - 1];
              if (latestCue) {
                setFileListenProgress((prev) =>
                  prev
                    ? {
                        ...prev,
                        phrasesFound: Math.max(prev.phrasesFound, partial.cues.length),
                        latestSpeakerName: latestCue.speakerName,
                        latestOriginalText: latestCue.chineseText,
                        latestKhmerText: latestCue.khmerText,
                      }
                    : null
                );
              }
              if (partial.cues[0]) {
                setSelectedCueId((prev) =>
                  prev && partial.cues.some((c) => c.id === prev)
                    ? prev
                    : partial.cues[0].id
                );
              }
            }
          );

        if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
          return;
        }
        setFileListenProgress(null);

        if (collectedCues.length > 0) {
          setCharacters(nextCharPool);
          setCues(collectedCues);
          setSelectedCueId(collectedCues[0].id);

          const modelTag = modelUsed || activeProfileMeta.shortLabel;
          if (autoExtractOnUpload || !allowKhmerTranslationRef.current) {
            await handleBatchSynthesize(
              collectedCues,
              true,
              allowKhmerTranslationRef.current
                ? `⚡ ${modelTag} ស្តាប់ & បំបែកបាន ${collectedCues.length} ឃ្លា (${nextCharPool.length} តួអង្គ) ក្នុង ${elapsedSec}s`
                : `⚡ ${modelTag} ស្តាប់ & បំបែកបាន ${collectedCues.length} ឃ្លា (${nextCharPool.length} តួអង្គ) · បង្កើតសំឡេងជួរតួអង្គស្វ័យប្រវត្តិ`,
              pipelineSignal,
              { allowCharacterAuto: true }
            );
          } else {
            setStatusNotice({
              type: "success",
              message: `⚡ ${modelTag} ស្តាប់ & បំបែកបាន ${collectedCues.length} ឃ្លា (${nextCharPool.length} តួអង្គ) ក្នុង ${elapsedSec}s!`,
            });
          }
        } else {
          if (currentVideoUrlRef.current && isInitialSampleCueSet(cuesRef.current)) {
            cuesRef.current = [];
            setCues([]);
            setSelectedCueId(null);
          }
          setStatusNotice({
            type: "info",
            message: "មិនបានរកឃើញការសន្ទនាក្នុងឈុតសំឡេងនេះទេ (អាចមានតែភ្លេង ឬស្ងាត់)។",
          });
        }
      } else {
        if (
          currentVideoUrlRef.current &&
          (cuesRef.current.length === 0 || isInitialSampleCueSet(cuesRef.current))
        ) {
          cuesRef.current = [];
          setCues([]);
          setSelectedCueId(null);
          setStatusNotice({
            type: "info",
            message: "មិនបានរកឃើញការសន្ទនាក្នុងឈុតសំឡេងនេះទេ (អាចមានតែភ្លេង ឬស្ងាត់)។",
          });
          return;
        }
        // Text-only batch translate for current cues (SRT or sample lines)
        setStatusNotice({
          type: "info",
          message: "កំពុងបកប្រែអត្ថបទរឿងភាគចិនទៅជាភាសាខ្មែរដោយស្វ័យប្រវត្តិ...",
        });
        setFileListenProgress({
          phaseLabel: "បកប្រែឃ្លារឿងភាគចិន → ខ្មែរ",
          modelLabel: activeProfileMeta.shortLabel,
          completedChunks: 0,
          totalChunks: 0,
          phrasesFound: cues.length,
        });
        const data = await fetchJsonSafe<{
          translations?: Array<{
            id: string;
            khmerText: string;
            emotion?: DramaCue["emotion"];
            speakerGender?: "female" | "male";
            speakerAgeGroup?: SpeakerAgeGroup;
          }>;
        }>(
          "/api/drama/translate-lines",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lines: cues.map((c) => ({
                id: c.id,
                speakerName: c.speakerName,
                chineseText: c.chineseText,
              })),
              dramaGenre: dramaGenreRef.current,
              speedMode: transcribeSpeedRef.current,
              modelProfile: listenModelProfileRef.current,
              allowTranslation: true,
              useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
            }),
            signal: pipelineSignal,
          },
          { fallbackError: "ការបកប្រែបរាជ័យ" }
        );
        if (pipelineSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
          return;
        }

        const map = new Map<
          string,
          {
            khmerText: string;
            emotion?: DramaCue["emotion"];
            speakerGender?: "female" | "male";
            speakerAgeGroup?: SpeakerAgeGroup;
          }
        >();
        for (const item of data.translations || []) {
          map.set(item.id, item);
        }

        const updatedCues = cues.map((c) => {
          const tr = map.get(c.id);
          if (!tr) return c;
          return {
            ...c,
            khmerText: tr.khmerText || c.khmerText,
            emotion: tr.emotion || c.emotion,
            speakerGender: tr.speakerGender || c.speakerGender,
            speakerAgeGroup: tr.speakerAgeGroup || c.speakerAgeGroup,
          };
        });
        setCues(updatedCues);

        if (autoExtractOnUpload || !allowKhmerTranslationRef.current) {
          await handleBatchSynthesize(
            updatedCues,
            true,
            allowKhmerTranslationRef.current
              ? `បានបកប្រែ ${updatedCues.length} ឃ្លា`
              : `បានបកប្រែ ${updatedCues.length} ឃ្លា · បង្កើតសំឡេងជួរតួអង្គស្វ័យប្រវត្តិ`,
            pipelineSignal,
            { allowCharacterAuto: true }
          );
        } else {
          setStatusNotice({
            type: "success",
            message: "បានបកប្រែឃ្លារឿងភាគចិនទាំងអស់ជាភាសាខ្មែររួចរាល់!",
          });
        }
      }
    } catch (err) {
      if (isAbortError(err) || pipelineSignal?.aborted) {
        return;
      }
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មានបញ្ហាក្នុងការបកប្រែស្វ័យប្រវត្តិ",
      });
    } finally {
      if (ownedController && stagePipelineAbortRef.current === ownedController) {
        stagePipelineAbortRef.current = null;
      }
      setFileListenProgress(null);
      setIsAutoPipelineRunning(false);
    }
  };

  // Single cue re-translate
  const handleRetranslateCue = async (cueId: string) => {
    const target = cues.find((c) => c.id === cueId);
    if (!target || !target.chineseText.trim()) return;
    setTranslatingCueId(cueId);
    try {
      const data = await fetchJsonSafe<{
        translations?: Array<{
          khmerText?: string;
          emotion?: DramaCue["emotion"];
        }>;
      }>(
        "/api/drama/translate-lines",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines: [
              {
                id: target.id,
                speakerName: target.speakerName,
                chineseText: target.chineseText,
              },
            ],
            dramaGenre: dramaGenreRef.current,
            speedMode: transcribeSpeedRef.current,
            modelProfile: listenModelProfileRef.current,
            allowTranslation: true,
            useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
          }),
        },
        { fallbackError: "បកប្រែឃ្លាបរាជ័យ" }
      );
      const first = data.translations?.[0];
      if (first?.khmerText) {
        const updatedCue: DramaCue = {
          ...target,
          khmerText: first.khmerText,
          emotion: first.emotion || target.emotion,
        };
        handleUpdateCue(cueId, {
          khmerText: updatedCue.khmerText,
          emotion: updatedCue.emotion,
        });
        if (!allowKhmerTranslationRef.current || autoExtractOnUploadRef.current) {
          void synthesizeCue(updatedCue);
        }
      }
    } catch (err) {
      setStatusNotice({
        type: "error",
        message: err instanceof Error ? err.message : "បកប្រែឃ្លាបរាជ័យ",
      });
    } finally {
      setTranslatingCueId(null);
    }
  };

  const [isScriptLangTranslating, setIsScriptLangTranslating] = useState(false);

  const handleBatchTranslateScriptLanguage = async (
    targetLang: ScriptTranslationLangCode
  ) => {
    const currentCues = cuesRef.current;
    if (currentCues.length === 0) return;
    const langMeta = SCRIPT_TRANSLATION_LANGUAGES.find((l) => l.code === targetLang);
    const labelKh = langMeta?.labelKh || targetLang.toUpperCase();

    setIsScriptLangTranslating(true);
    setStatusNotice({
      type: "info",
      message: `កំពុងបកប្រែខ្លី (រក្សាអត្ថន័យដើម) ${currentCues.length} ឃ្លាទៅជាភាសា${labelKh}...`,
    });
    try {
      const data = await fetchJsonSafe<{
        translations?: Array<{
          id: string;
          khmerText?: string;
          translatedText?: string;
          emotion?: DramaCue["emotion"];
          speakerGender?: "female" | "male";
          speakerAgeGroup?: SpeakerAgeGroup;
        }>;
      }>(
        "/api/drama/translate-lines",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines: currentCues.map((c) => ({
              id: c.id,
              speakerName: c.speakerName,
              chineseText: c.chineseText || c.khmerText,
            })),
            targetLanguage: targetLang,
            toneStyle: "concise",
            dramaGenre: dramaGenreRef.current,
            speedMode: transcribeSpeedRef.current,
            modelProfile: listenModelProfileRef.current,
            allowTranslation: true,
            useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
          }),
        },
        { fallbackError: `ការបកប្រែទៅភាសា${labelKh}បរាជ័យ` }
      );

      const map = new Map<
        string,
        {
          translatedText: string;
          emotion?: DramaCue["emotion"];
        }
      >();
      for (const item of data.translations || []) {
        const txt = String(item.translatedText ?? item.khmerText ?? "").trim();
        if (item.id && txt) {
          map.set(item.id, {
            translatedText: txt,
            emotion: item.emotion,
          });
        }
      }

      const nextCues = cuesRef.current.map((c) => {
        const tr = map.get(c.id);
        if (!tr) return c;
        const nextTranslations = {
          ...(c.translations ?? {}),
          [targetLang]: tr.translatedText,
        };
        return {
          ...c,
          ...(targetLang === "km" ? { khmerText: tr.translatedText } : {}),
          translations: nextTranslations,
          emotion: tr.emotion || c.emotion,
        };
      });

      cuesRef.current = nextCues;
      setCues(nextCues);
      setStatusNotice({
        type: "success",
        message: `បានបកប្រែខ្លី (រក្សាអត្ថន័យដើម) ${map.size} ឃ្លាទៅជាភាសា${labelKh} (${langMeta?.nativeLabel || targetLang}) រួចរាល់!`,
      });
    } catch (err) {
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : `មានបញ្ហាក្នុងការបកប្រែទៅភាសា${labelKh}`,
      });
    } finally {
      setIsScriptLangTranslating(false);
    }
  };

  const appendLiveCueToTimeline = useCallback(
    (payload: {
      originalText: string;
      khmerText: string;
      emotion?: string;
      durationSec?: number;
    }) => {
      const existing = isInitialSampleCueSet(cuesRef.current)
        ? []
        : cuesRef.current;
      const lastEnd =
        existing.length > 0
          ? Math.max(...existing.map((c) => c.endSec))
          : 0;
      const startSec = Number((existing.length > 0 ? lastEnd + 0.12 : 0).toFixed(2));
      const clipDur = Math.max(1.4, Math.min(10, payload.durationSec || 2.8));
      const endSec = Number((startSec + clipDur).toFixed(2));

      const cleanOrig = sanitizeTranscriptText(payload.originalText);
      const cleanKm = sanitizeTranscriptText(payload.khmerText);
      if (!cleanOrig && !cleanKm) return;

      const defaultChar = charactersRef.current[0] || INITIAL_CHARACTERS[0];
      const validEmotions = new Set<DramaCue["emotion"]>([
        "natural",
        "happy_laugh",
        "sad_tearful",
        "crying_sobbing",
        "angry_intense",
        "surprised_gasp",
        "whisper_secret",
        "empathetic_comfort",
      ]);
      const emotion: DramaCue["emotion"] = validEmotions.has(
        payload.emotion as DramaCue["emotion"]
      )
        ? (payload.emotion as DramaCue["emotion"])
        : "natural";

      const newCue: DramaCue = {
        id: `live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        startSec,
        endSec,
        speakerId: defaultChar.id,
        speakerName: defaultChar.name,
        speakerGender: defaultChar.gender,
        speakerAgeGroup: defaultChar.ageGroup || "adult",
        chineseText: cleanOrig || cleanKm,
        khmerText: cleanKm || cleanOrig,
        voiceId: defaultChar.defaultVoiceId,
        emotion,
        breathLevel: "natural",
        preset: "storyteller",
        fitToCue: true,
      };

      const nextBase = isInitialSampleCueSet(cuesRef.current) ? [] : cuesRef.current;
      const nextList = [...nextBase, newCue];
      cuesRef.current = nextList;
      setCues(nextList);
      setSelectedCueId(newCue.id);
      if (endSec + 1 > durationRef.current) {
        setDuration(Math.ceil(endSec + 2));
      }
      setLiveCapturedCount((n) => n + 1);
      setLiveInterimText("");
      setLiveTranslatedText(newCue.khmerText);

      if (
        (autoExtractOnUploadRef.current || !allowKhmerTranslationRef.current) &&
        newCue.khmerText.trim()
      ) {
        void synthesizeCueData(newCue, (id, patch) => {
          setCues((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
        }).then((res) => {
          if (res.ok) {
            setCues((prev) => prev.map((c) => (c.id === res.cue.id ? res.cue : c)));
          }
        });
      }
    },
    []
  );

  const handleStopLiveMic = useCallback(() => {
    liveMicHandleRef.current?.stop();
    liveMicHandleRef.current = null;
    voiceTypingSessionRef.current?.stop();
    voiceTypingSessionRef.current = null;
    setIsLiveMicActive(false);
    setIsLiveMicConnecting(false);
    setLiveMicLevel(0);
    setLiveInteractionStatus("IDLE");
  }, []);

  const handleToggleLiveMic = useCallback(async () => {
    if (isLiveMicActive || isLiveMicConnecting) {
      handleStopLiveMic();
      return;
    }

    setActiveTab("studio");
    setIsLiveMicConnecting(true);
    setLiveInterimText("");
    setLiveTranslatedText("");
    setLiveCapturedCount(0);
    setLiveMicLevel(0);
    setLiveInteractionStatus("IDLE");
    const activeMeta =
      LISTEN_MODEL_PROFILES.find((p) => p.key === listenModelProfileRef.current) ||
      LISTEN_MODEL_PROFILES[0];
    setLiveRouteLabel(activeMeta.label);

    // Replace Gemini Live STT with Khmer Voice Typing / Keyless Whisper Mic when selected
    if (isKeylessVoiceTypingProfile(listenModelProfileRef.current)) {
      const useBrowser =
        listenModelProfileRef.current === "khmer_voice_typing" &&
        isBrowserSpeechSupported();
      const langMode =
        listenModelProfileRef.current === "khmer_voice_typing" ? "km" : "translate-km";
      const callbacks = {
        onInterim: (txt: string) => setLiveInterimText(txt),
        onFinal: (spoken: string, meta?: { originalText?: string }) => {
          const processed = processKhmerVoiceText(spoken, true);
          if (processed.action === "undo" || !processed.text.trim()) return;
          setLiveInteractionStatus("IDLE");
          appendLiveCueToTimeline({
            originalText: meta?.originalText || processed.text,
            khmerText: processed.text,
            emotion: "natural",
            durationSec: Math.max(1.8, Math.min(8, processed.text.length * 0.09)),
          });
        },
        onStatusChange: (st: "connecting" | "listening" | "stopped") => {
          if (st === "connecting") {
            setIsLiveMicConnecting(true);
            setIsLiveMicActive(false);
          } else if (st === "listening") {
            setIsLiveMicConnecting(false);
            setIsLiveMicActive(true);
            setLiveInteractionStatus("IN_PROGRESS");
            setLiveRouteLabel(
              useBrowser
                ? "Khmer Voice Typing · km-KH (ជំនួស Gemini STT)"
                : "Whisper-Khmer Keyless STT (ជំនួស Gemini STT)"
            );
          } else {
            voiceTypingSessionRef.current = null;
            setIsLiveMicActive(false);
            setIsLiveMicConnecting(false);
            setLiveMicLevel(0);
            setLiveInteractionStatus("IDLE");
          }
        },
        onAudioLevel: (lvl: number) => setLiveMicLevel(lvl),
        onError: (msg: string) => {
          setStatusNotice({ type: "error", message: msg });
        },
      };
      voiceTypingSessionRef.current = useBrowser
        ? startBrowserKhmerSpeech(langMode, callbacks)
        : startKeylessMicChunkSpeech(langMode, callbacks);
      return;
    }

    try {
      const handle = await startLiveListenSession({
        profile: listenModelProfileRef.current,
        dramaGenre: dramaGenreRef.current,
        monitorAudio: liveMonitorAudio,
        allowTranslation: true,
        onAudioLevel: (lvl) => {
          setLiveMicLevel(lvl);
        },
        onEvent: (ev) => {
          if (ev.type === "ready") {
            setIsLiveMicConnecting(false);
            setIsLiveMicActive(true);
            setLiveRouteLabel(ev.routeLabel || activeMeta.label);
          } else if (ev.type === "interim") {
            setLiveInterimText(ev.text);
          } else if (ev.type === "transcript") {
            setLiveInterimText(ev.text);
          } else if (ev.type === "output_transcript") {
            setLiveTranslatedText(ev.text);
          } else if (ev.type === "interaction_status") {
            setLiveInteractionStatus(ev.status);
          } else if (ev.type === "cue_final") {
            appendLiveCueToTimeline(ev);
          } else if (ev.type === "error") {
            setStatusNotice({
              type: "error",
              message: ev.message,
            });
            setIsLiveMicConnecting(false);
            setIsLiveMicActive(false);
            setLiveMicLevel(0);
          }
        },
        onClose: () => {
          liveMicHandleRef.current = null;
          setIsLiveMicActive(false);
          setIsLiveMicConnecting(false);
          setLiveMicLevel(0);
          setLiveInteractionStatus("IDLE");
        },
      });
      liveMicHandleRef.current = handle;
    } catch (err) {
      setIsLiveMicConnecting(false);
      setIsLiveMicActive(false);
      setLiveMicLevel(0);
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មិនអាចបើកមីក្រូហ្វូនសម្រាប់ Gemini Live បានទេ។",
      });
    }
  }, [appendLiveCueToTimeline, handleStopLiveMic, isLiveMicActive, isLiveMicConnecting, liveMonitorAudio]);

  const buildSynthSignature = useCallback(
    (cue: DramaCue) =>
      `${resolveCueTextToSpeak(cue)}::${cue.voiceId}::${cue.emotion}::${
        cue.breathLevel
      }::${cue.preset}::${dubEngineRef.current}${
        dubEngineRef.current === "voxcpm2" ? `::${voxCpm2ModelRef.current}` : ""
      }`,
    []
  );

  // Pure cue synthesizer returning updated cue object + invoking optional patch callback
  const synthesizeCueData = async (
    cue: DramaCue,
    onPatch?: (id: string, patch: Partial<DramaCue>) => void,
    signal?: AbortSignal,
    overrideEngine?: DubEngine
  ): Promise<{ cue: DramaCue; ok: boolean; cloned: boolean; aborted?: boolean }> => {
    if (signal?.aborted) {
      return { cue, ok: false, cloned: false, aborted: true };
    }
    const textToSpeak = resolveCueTextToSpeak(cue);
    if (!textToSpeak) return { cue, ok: true, cloned: true };

    const activeEngine = overrideEngine || dubEngineRef.current;
    const activePresets =
      activeEngine === "voxcpm2" ? voxCpm2VoicePresets : syncedVoicePresets;
    const voice =
      allVoices.find((v) => v.id === cue.voiceId) || allVoices[0];
    const presetConfig = activePresets[cue.preset] || activePresets.storyteller;
    const synthKey = buildSynthSignature(cue);
    const activeVoxModel =
      activeEngine === "voxcpm2" ? voxCpm2ModelRef.current : undefined;
    const activeBridgeUrl =
      activeEngine === "voxcpm2" && voxCpm2LocalUrlRef.current.trim()
        ? voxCpm2LocalUrlRef.current.trim()
        : undefined;

    onPatch?.(cue.id, { isSynthesizing: true, synthError: undefined });
    try {
      const data = await fetchJsonSafe<{
        audioBase64: string;
        mimeType?: string;
        durationSec?: number;
        engineUsed?: string;
      }>(
        "/api/dub/synthesize",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: textToSpeak,
            voiceName: voice.name,
            sampleUrl: voice.sampleUrl,
            refText: voice.refText,
            gender: voice.gender,
            ageGroup: voice.ageGroup,
            ageYears: voice.ageYears,
            emotion: cue.emotion,
            breathLevel: cue.breathLevel,
            preset: cue.preset,
            style: presetConfig.style,
            persona: voice.conversationalPersona,
            engine: activeEngine,
            ...(activeVoxModel ? { voxCpm2Model: activeVoxModel } : {}),
            ...(activeBridgeUrl ? { localServerUrl: activeBridgeUrl } : {}),
            targetPitchHz: voice.pitchHz,
          }),
          signal,
        },
        { fallbackError: "ការបង្កើតសំឡេងបរាជ័យ" }
      );

      if (
        !data.audioBase64 ||
        data.audioBase64.length < 240 ||
        data.engineUsed === "apsaravox-23-pause"
      ) {
        throw new Error("សំឡេងដែលបង្កើតមានភាពស្ងាត់ — កំពុងសាកល្បងឡើងវិញ");
      }

      const dataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
      const patch: Partial<DramaCue> = {
        dubAudioBase64: data.audioBase64,
        dubAudioUrl: dataUrl,
        dubDurationSec: data.durationSec,
        dubEngineUsed: data.engineUsed,
        isSynthesizing: false,
        synthError: undefined,
        lastSynthKey: synthKey,
      };
      if (!signal?.aborted) {
        onPatch?.(cue.id, patch);
      }
      return {
        cue: { ...cue, ...patch },
        ok: true,
        cloned: String(data.engineUsed || "").includes("voxcpm2"),
      };
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        return { cue, ok: false, cloned: false, aborted: true };
      }
      const errPatch: Partial<DramaCue> = {
        isSynthesizing: false,
        synthError: err instanceof Error ? err.message : "បង្កើតសំឡេងបរាជ័យ",
      };
      onPatch?.(cue.id, errPatch);
      return { cue: { ...cue, ...errPatch }, ok: false, cloned: false };
    }
  };

  // Reusable lightning-fast SSE batch voice synthesis with guaranteed zero-skip recovery
  const synthesizeCueList = async (
    sourceCues: DramaCue[],
    opts?: {
      forceAll?: boolean;
      onPatch?: (id: string, patch: Partial<DramaCue>) => void;
      onCueDone?: (cue: DramaCue) => void;
      onProgress?: (succeeded: number, total: number, isRetry?: boolean) => void;
      shouldStop?: () => boolean;
      signal?: AbortSignal;
    }
  ): Promise<{
    finalCues: DramaCue[];
    succeeded: number;
    total: number;
    clonedCount: number;
    aborted: boolean;
    elapsedSec: string;
  }> => {
    const startedAt = performance.now();
    if (sourceCues.length === 0) {
      return {
        finalCues: [],
        succeeded: 0,
        total: 0,
        clonedCount: 0,
        aborted: false,
        elapsedSec: "0.0",
      };
    }

    const isStopped = () => Boolean(opts?.signal?.aborted || opts?.shouldStop?.());

    const jobs = collectPendingSynthesisCues(
      sourceCues,
      buildSynthSignature,
      Boolean(opts?.forceAll)
    );
    const total = jobs.length;
    const updatedMap = new Map<string, DramaCue>(sourceCues.map((c) => [c.id, c]));

    const emptyJobs = jobs.filter((c) => !resolveCueTextToSpeak(c));
    let speakableJobs = jobs.filter((c) => Boolean(resolveCueTextToSpeak(c)));

    for (const emptyJob of emptyJobs) {
      if (emptyJob.isSynthesizing || emptyJob.synthError) {
        const cleanPatch: Partial<DramaCue> = {
          isSynthesizing: false,
          synthError: undefined,
        };
        updatedMap.set(emptyJob.id, { ...emptyJob, ...cleanPatch });
        opts?.onPatch?.(emptyJob.id, cleanPatch);
      }
    }

    let succeeded = emptyJobs.length;
    let clonedCount = emptyJobs.length;

    if (speakableJobs.length === 0) {
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      return {
        finalCues: sourceCues,
        succeeded,
        total,
        clonedCount,
        aborted: false,
        elapsedSec,
      };
    }

    if (isStopped()) {
      return {
        finalCues: sourceCues,
        succeeded: 0,
        total,
        clonedCount: 0,
        aborted: true,
        elapsedSec: "0.0",
      };
    }

    // Ensure any untranslated CJK cues get Khmer translation first so no cue speaks garbled or skips
    const cuesToTranslate = speakableJobs.filter((c) => cueNeedsKhmerTranslation(c));
    if (cuesToTranslate.length > 0 && !isStopped()) {
      try {
        const trData = await fetchJsonSafe<{
          translations?: Array<{
            id: string;
            khmerText?: string;
            emotion?: DramaCue["emotion"];
          }>;
        }>(
          "/api/drama/translate-lines",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lines: cuesToTranslate.map((c) => ({
                id: c.id,
                speakerName: c.speakerName,
                chineseText: c.chineseText,
              })),
              dramaGenre: dramaGenreRef.current,
              speedMode: transcribeSpeedRef.current,
              modelProfile: listenModelProfileRef.current,
              allowTranslation: true,
              useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
            }),
            signal: opts?.signal,
          },
          { fallbackError: "translation-precheck" }
        );
        const trMap = new Map(
          (trData.translations || []).map((t) => [t.id, t])
        );
        speakableJobs = speakableJobs.map((c) => {
          const tr = trMap.get(c.id);
          if (!tr?.khmerText?.trim()) return c;
          const patch: Partial<DramaCue> = {
            khmerText: tr.khmerText.trim(),
            ...(tr.emotion ? { emotion: tr.emotion } : {}),
          };
          const merged = { ...c, ...patch };
          updatedMap.set(c.id, merged);
          opts?.onPatch?.(c.id, patch);
          return merged;
        });
      } catch {
        // server-side synthesis will still translate/speak CJK cleanly
      }
    }

    if (isStopped()) {
      return {
        finalCues: sourceCues.map((c) => updatedMap.get(c.id) || c),
        succeeded: 0,
        total,
        clonedCount: 0,
        aborted: true,
        elapsedSec: "0.0",
      };
    }

    const activeEngine = dubEngineRef.current;
    const activePresets =
      activeEngine === "voxcpm2" ? voxCpm2VoicePresets : syncedVoicePresets;
    const activeVoxModel =
      activeEngine === "voxcpm2" ? voxCpm2ModelRef.current : undefined;
    const activeBridgeUrl =
      activeEngine === "voxcpm2" && voxCpm2LocalUrlRef.current.trim()
        ? voxCpm2LocalUrlRef.current.trim()
        : undefined;
    const jobMap = new Map<string, DramaCue>(speakableJobs.map((c) => [c.id, c]));
    const completedIds = new Set<string>();
    const failedErrorMap = new Map<string, string>();

    for (const job of speakableJobs) {
      opts?.onPatch?.(job.id, { isSynthesizing: true, synthError: undefined });
    }
    opts?.onProgress?.(succeeded, total, false);

    const payloadJobs = speakableJobs.map((cue) => {
      const voice =
        allVoices.find((v) => v.id === cue.voiceId) || allVoices[0];
      const presetConfig = activePresets[cue.preset] || activePresets.storyteller;
      return {
        id: cue.id,
        text: resolveCueTextToSpeak(cue),
        voiceName: voice.name,
        sampleUrl: voice.sampleUrl,
        refText: voice.refText,
        gender: voice.gender,
        ageGroup: voice.ageGroup,
        ageYears: voice.ageYears,
        emotion: cue.emotion,
        breathLevel: cue.breathLevel,
        preset: cue.preset,
        style: presetConfig.style,
        persona: voice.conversationalPersona,
        engine: activeEngine,
        ...(activeVoxModel ? { voxCpm2Model: activeVoxModel } : {}),
        ...(activeBridgeUrl ? { localServerUrl: activeBridgeUrl } : {}),
        targetPitchHz: voice.pitchHz,
      };
    });

    const streamController = new AbortController();
    const onParentAbort = () => streamController.abort();
    opts?.signal?.addEventListener("abort", onParentAbort, { once: true });
    const stopPoll = window.setInterval(() => {
      if (isStopped()) {
        streamController.abort();
      }
    }, 200);

    let sseTransportFailed = false;
    try {
      await postSseStream<Record<string, unknown>>(
        "/api/dub/synthesize-batch-stream",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobs: payloadJobs,
            engine: activeEngine,
            ...(activeVoxModel ? { voxCpm2Model: activeVoxModel } : {}),
            ...(activeBridgeUrl ? { localServerUrl: activeBridgeUrl } : {}),
          }),
          signal: streamController.signal,
        },
        (eventName, payload) => {
          if (isStopped()) {
            streamController.abort();
            return;
          }
          if (eventName === "cue" && payload && typeof payload === "object") {
            const cueId = String(payload.id || "");
            const audioBase64 =
              typeof payload.audioBase64 === "string" ? payload.audioBase64 : "";
            const engineUsed =
              typeof payload.engineUsed === "string"
                ? payload.engineUsed
                : undefined;
            const cue = jobMap.get(cueId);
            if (
              !cue ||
              audioBase64.length < 240 ||
              engineUsed === "apsaravox-23-pause" ||
              completedIds.has(cueId)
            ) {
              return;
            }

            completedIds.add(cueId);
            failedErrorMap.delete(cueId);
            const mimeType =
              typeof payload.mimeType === "string" && payload.mimeType
                ? payload.mimeType
                : "audio/wav";
            const durationSec =
              typeof payload.durationSec === "number"
                ? payload.durationSec
                : undefined;
            const synthKey = buildSynthSignature(cue);
            const dataUrl = `data:${mimeType};base64,${audioBase64}`;
            const patch: Partial<DramaCue> = {
              dubAudioBase64: audioBase64,
              dubAudioUrl: dataUrl,
              dubDurationSec: durationSec,
              dubEngineUsed: engineUsed,
              isSynthesizing: false,
              synthError: undefined,
              lastSynthKey: synthKey,
            };
            const updatedCue = { ...cue, ...patch };
            updatedMap.set(cue.id, updatedCue);
            opts?.onPatch?.(cue.id, patch);
            opts?.onCueDone?.(updatedCue);
            succeeded++;
            if (String(engineUsed || "").includes("voxcpm2")) {
              clonedCount++;
            }
            opts?.onProgress?.(succeeded, total, false);
          } else if (
            eventName === "cue_error" &&
            payload &&
            typeof payload === "object"
          ) {
            const cueId = String(payload.id || "");
            if (!cueId || completedIds.has(cueId)) return;
            const errMsg =
              typeof payload.error === "string" && payload.error
                ? payload.error
                : "បង្កើតសំឡេងបរាជ័យ";
            failedErrorMap.set(cueId, errMsg);
          }
        },
        { fallbackError: "ការបង្កើតសំឡេងបរាជ័យ" }
      );
    } catch (err) {
      if (!isAbortError(err) && !isStopped()) {
        sseTransportFailed = true;
      }
    } finally {
      window.clearInterval(stopPoll);
      opts?.signal?.removeEventListener("abort", onParentAbort);
    }

    // Parallel fallback for any unsynthesized cues if SSE dropped or ended early before delivering them
    if (!isStopped()) {
      const remaining = speakableJobs.filter(
        (j) => !completedIds.has(j.id) && (sseTransportFailed || !failedErrorMap.has(j.id))
      );
      if (remaining.length > 0) {
        const fbConcurrency =
          activeEngine === "voxcpm2" ? 1 : Math.min(8, remaining.length);
        let fbIdx = 0;
        const fbWorker = async () => {
          while (fbIdx < remaining.length && !isStopped()) {
            const job = updatedMap.get(remaining[fbIdx++].id) || remaining[fbIdx - 1];
            const res = await synthesizeCueData(job, opts?.onPatch, opts?.signal);
            if (res.aborted || isStopped()) break;
            updatedMap.set(job.id, res.cue);
            if (res.ok && isValidSynthesizedCue(res.cue)) {
              if (!completedIds.has(job.id)) {
                completedIds.add(job.id);
                succeeded++;
                if (res.cloned) clonedCount++;
              }
              failedErrorMap.delete(job.id);
              opts?.onCueDone?.(res.cue);
              opts?.onProgress?.(succeeded, total, false);
            } else {
              failedErrorMap.set(
                job.id,
                res.cue.synthError || "បង្កើតសំឡេងបរាជ័យ"
              );
            }
          }
        };
        await Promise.all(Array.from({ length: fbConcurrency }, () => fbWorker()));
      }
    }

    // Multi-wave guaranteed recovery passes (including final ApsaraVox 23 auto fallback) so ZERO cues are ever skipped
    const recoveryWaves: Array<{
      delayMs: number;
      maxConcurrency: number;
      forceAutoEngine?: boolean;
    }> = [
      { delayMs: 220, maxConcurrency: 6 },
      { delayMs: 550, maxConcurrency: 3 },
      { delayMs: 900, maxConcurrency: 1 },
      { delayMs: 1100, maxConcurrency: 1, forceAutoEngine: true },
    ];
    for (const wave of recoveryWaves) {
      const retryList = speakableJobs.filter((j) => !completedIds.has(j.id));
      if (retryList.length === 0 || isStopped()) break;
      await new Promise((r) => setTimeout(r, wave.delayMs));
      if (isStopped()) break;
      opts?.onProgress?.(succeeded, total, true);
      const retryConcurrency =
        activeEngine === "voxcpm2" && !wave.forceAutoEngine
          ? 1
          : Math.min(wave.maxConcurrency, retryList.length);
      let retryIdx = 0;
      const retryWorker = async () => {
        while (retryIdx < retryList.length && !isStopped()) {
          const baseJob = retryList[retryIdx++];
          const job = updatedMap.get(baseJob.id) || baseJob;
          const res = await synthesizeCueData(
            job,
            opts?.onPatch,
            opts?.signal,
            wave.forceAutoEngine ? "auto" : undefined
          );
          if (res.aborted || isStopped()) break;
          updatedMap.set(job.id, res.cue);
          if (res.ok && isValidSynthesizedCue(res.cue)) {
            if (!completedIds.has(job.id)) {
              completedIds.add(job.id);
              succeeded++;
              if (res.cloned) clonedCount++;
            }
            failedErrorMap.delete(job.id);
            opts?.onCueDone?.(res.cue);
            opts?.onProgress?.(succeeded, total, true);
          } else {
            failedErrorMap.set(
              job.id,
              res.cue.synthError || "បង្កើតសំឡេងបរាជ័យ"
            );
          }
        }
      };
      await Promise.all(Array.from({ length: retryConcurrency }, () => retryWorker()));
    }

    // Clear spinning state for any uncompleted cues
    for (const job of speakableJobs) {
      if (!completedIds.has(job.id)) {
        const errMsg = isStopped()
          ? undefined
          : failedErrorMap.get(job.id) || "បង្កើតសំឡេងបរាជ័យ";
        const patch: Partial<DramaCue> = {
          isSynthesizing: false,
          ...(errMsg ? { synthError: errMsg } : {}),
        };
        updatedMap.set(job.id, { ...(updatedMap.get(job.id) || job), ...patch });
        if (!opts?.signal?.aborted) {
          opts?.onPatch?.(job.id, patch);
        }
      }
    }

    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
    return {
      finalCues: sourceCues.map((c) => updatedMap.get(c.id) || c),
      succeeded,
      total,
      clonedCount,
      aborted: isStopped(),
      elapsedSec,
    };
  };

  const getActiveDubEngineLabel = () =>
    dubEngineRef.current === "voxcpm2"
      ? "VoxCPM2 · Khmer-TTS"
      : dubEngineRef.current === "edge"
      ? "Neural ខ្មែរ"
      : "ApsaraVox 23";

  const resolveCueVoiceName = (voiceId: string) =>
    allVoices.find((v) => v.id === voiceId)?.name || "ApsaraVox";

  // Synthesize Khmer dub audio for one cue via real ApsaraVox 23-voice VoxCPM2 Clone (with Neural fallback)
  const synthesizeCue = async (
    cue: DramaCue
  ): Promise<{ ok: boolean; cloned: boolean }> => {
    const ctrl = new AbortController();
    singleCueAbortRef.current?.abort();
    singleCueAbortRef.current = ctrl;
    setSynthOverlayProgress({
      phaseLabel: "បង្កើតសំឡេង ApsaraVox",
      modelLabel: getActiveDubEngineLabel(),
      completedCues: 0,
      totalCues: 1,
      latestSpeakerName: cue.speakerName,
      latestVoiceName: resolveCueVoiceName(cue.voiceId),
      latestOriginalText: cue.chineseText,
      latestKhmerText: cue.khmerText || cue.chineseText,
    });
    try {
      const res = await synthesizeCueData(cue, handleUpdateCue, ctrl.signal);
      return { ok: res.ok, cloned: res.cloned };
    } finally {
      if (singleCueAbortRef.current === ctrl) {
        singleCueAbortRef.current = null;
      }
      setSynthOverlayProgress(null);
    }
  };

  const handleSynthesizeCueById = (id: string) => {
    const cue = cues.find((c) => c.id === id);
    if (cue) void synthesizeCue(cue);
  };

  // Automatic Chinese->Khmer translation + ApsaraVox synthesis for individual character rows
  const handleAutoProcessCharacterLanes = async (
    targetLaneKey?: string,
    explicitCues?: DramaCue[]
  ) => {
    if (isAutoProcessingLanesRef.current) return;
    const baseCues = explicitCues ?? cuesRef.current;
    if (baseCues.length === 0) return;

    const matchLaneCue = (c: DramaCue) => {
      if (!targetLaneKey) return true;
      const targetChar = charactersRef.current.find(
        (ch) => (ch.id || ch.name.trim().toLowerCase()) === targetLaneKey
      );
      const normName = c.speakerName.trim().toLowerCase();
      if (c.speakerId === targetLaneKey) return true;
      if (targetChar && normName === targetChar.name.trim().toLowerCase()) return true;
      return `spk_${normName || c.id}` === targetLaneKey || `spk_${normName}` === targetLaneKey;
    };

    const initialTargets = baseCues.filter(matchLaneCue);
    if (initialTargets.length === 0) return;

    const needsTranslation = (c: DramaCue) =>
      Boolean(
        c.chineseText.trim() &&
          (!c.khmerText.trim() ||
            (c.khmerText.trim() === c.chineseText.trim() &&
              /[\u4e00-\u9fff]/.test(c.chineseText)))
      );

    isAutoProcessingLanesRef.current = true;
    setAutoProcessingLaneKey(targetLaneKey || "__all__");
    const entryVideoUrl = currentVideoUrlRef.current;
    const laneController = new AbortController();
    characterLanesAbortRef.current?.abort();
    characterLanesAbortRef.current = laneController;

    try {
      let workingCues = [...baseCues];
      let targetCues = workingCues.filter(matchLaneCue);
      const toTranslate = targetCues.filter(needsTranslation);

      if (toTranslate.length > 0) {
        setStatusNotice({
          type: "info",
          message: `កំពុងបកប្រែចិន→ខ្មែរសម្រាប់ជួរតួអង្គ (${toTranslate.length} ឃ្លា)...`,
        });
        const data = await fetchJsonSafe<{
          translations?: Array<{
            id: string;
            khmerText: string;
            emotion?: DramaCue["emotion"];
            speakerGender?: "female" | "male";
            speakerAgeGroup?: SpeakerAgeGroup;
          }>;
        }>(
          "/api/drama/translate-lines",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lines: toTranslate.map((c) => ({
                id: c.id,
                speakerName: c.speakerName,
                chineseText: c.chineseText,
              })),
              dramaGenre: dramaGenreRef.current,
              speedMode: transcribeSpeedRef.current,
              modelProfile: listenModelProfileRef.current,
              allowTranslation: true,
              useKeyless: isKeylessVoiceTypingProfile(listenModelProfileRef.current),
            }),
            signal: laneController.signal,
          },
          { fallbackError: "ការបកប្រែជួរតួអង្គបរាជ័យ" }
        );

        if (laneController.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;

        const trMap = new Map(
          (data.translations || []).map((item) => [item.id, item])
        );
        workingCues = workingCues.map((c) => {
          const tr = trMap.get(c.id);
          if (!tr) return c;
          return {
            ...c,
            khmerText: tr.khmerText || c.khmerText,
            emotion: tr.emotion || c.emotion,
            speakerGender: tr.speakerGender || c.speakerGender,
            speakerAgeGroup: tr.speakerAgeGroup || c.speakerAgeGroup,
          };
        });
        setCues(workingCues);
        targetCues = workingCues.filter(matchLaneCue);
      }

      const pendingVoiceCues = targetCues.filter(
        (c) =>
          Boolean(resolveCueTextToSpeak(c)) &&
          (!isValidSynthesizedCue(c) || c.lastSynthKey !== buildSynthSignature(c))
      );
      const synthQueue =
        pendingVoiceCues.length > 0
          ? pendingVoiceCues
          : targetLaneKey
          ? targetCues
          : [];

      if (synthQueue.length === 0) {
        if (toTranslate.length > 0) {
          setStatusNotice({
            type: "success",
            message: `បានបកប្រែជួរតួអង្គចំនួន ${toTranslate.length} ឃ្លាដោយស្វ័យប្រវត្តិ!`,
          });
        }
        return;
      }

      setStatusNotice({
        type: "info",
        message: `⚡ កំពុងបង្កើតសំឡេងជួរតួអង្គដោយស្វ័យប្រវត្តិ (0/${synthQueue.length})...`,
      });
      const firstQueueCue = synthQueue[0];
      setSynthOverlayProgress({
        phaseLabel: targetLaneKey
          ? `បង្កើតសំឡេងតួអង្គ · ${firstQueueCue?.speakerName || "តួអង្គ"}`
          : "បង្កើតសំឡេងជួរតួអង្គ ApsaraVox",
        modelLabel: getActiveDubEngineLabel(),
        completedCues: 0,
        totalCues: synthQueue.length,
        latestSpeakerName: firstQueueCue?.speakerName,
        latestVoiceName: firstQueueCue ? resolveCueVoiceName(firstQueueCue.voiceId) : undefined,
        latestOriginalText: firstQueueCue?.chineseText,
        latestKhmerText: firstQueueCue?.khmerText || firstQueueCue?.chineseText,
      });

      const synthRes = await synthesizeCueList(synthQueue, {
        forceAll: Boolean(targetLaneKey && pendingVoiceCues.length === 0),
        signal: laneController.signal,
        onPatch: handleUpdateCue,
        onCueDone: (doneCue) => {
          if (laneController.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;
          setSynthOverlayProgress((prev) =>
            prev
              ? {
                  ...prev,
                  latestSpeakerName: doneCue.speakerName,
                  latestVoiceName: resolveCueVoiceName(doneCue.voiceId),
                  latestOriginalText: doneCue.chineseText,
                  latestKhmerText: doneCue.khmerText || doneCue.chineseText,
                }
              : null
          );
        },
        onProgress: (done, total, isRetry) => {
          if (laneController.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;
          setSynthOverlayProgress((prev) =>
            prev
              ? {
                  ...prev,
                  completedCues: done,
                  totalCues: total,
                  isRetry,
                }
              : null
          );
          setStatusNotice({
            type: "info",
            message: `⚡ កំពុងបង្កើតសំឡេងជួរតួអង្គដោយស្វ័យប្រវត្តិ (${done}/${total})...`,
          });
        },
      });
      setSynthOverlayProgress(null);

      if (laneController.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;

      if (synthRes.succeeded > 0) {
        setStatusNotice({
          type: "success",
          message: `⚡ ជួរតួអង្គបានបកប្រែ និងបង្កើតសំឡេង ${synthRes.succeeded}/${synthRes.total} ឃ្លាដោយស្វ័យប្រវត្តិក្នុង ${synthRes.elapsedSec}s!`,
        });
      }
    } catch (err) {
      if (isAbortError(err) || laneController.signal.aborted) {
        return;
      }
      setStatusNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "មានបញ្ហាក្នុងការបកប្រែ និងបង្កើតសំឡេងជួរតួអង្គ",
      });
    } finally {
      if (characterLanesAbortRef.current === laneController) {
        characterLanesAbortRef.current = null;
      }
      setSynthOverlayProgress(null);
      isAutoProcessingLanesRef.current = false;
      setAutoProcessingLaneKey(null);
    }
  };
  autoProcessCharacterLanesRef.current = handleAutoProcessCharacterLanes;

  // Headless Auto-Render FHD (1080p) Turbo MP4 with smart anti-overlap timeline arrangement
  const runAutoRenderFhdForStage = async (
    synthesizedCues: DramaCue[],
    prefixMessage?: string,
    externalSignal?: AbortSignal
  ) => {
    if (externalSignal?.aborted) return;
    const entryVideoUrl = currentVideoUrlRef.current;
    const snapBefore = stageSnapshotRef.current;
    const arranged = resolveAllCueOverlaps(synthesizedCues, snapBefore.duration, {
      gapSec: 0.08,
      fitToDubDuration: true,
    });
    setCues(arranged.cues);
    if (arranged.maxEndSec > snapBefore.duration) {
      setDuration(arranged.maxEndSec);
    }
    if (activeBatchIdRef.current) {
      const activeId = activeBatchIdRef.current;
      updateBatchItems((prev) =>
        prev.map((it) =>
          it.id === activeId
            ? {
                ...it,
                cues: arranged.cues,
                durationSec: arranged.maxEndSec,
                phraseCount: arranged.cues.length,
                voicedCount: arranged.cues.filter((c) => Boolean(c.dubAudioUrl)).length,
              }
            : it
        )
      );
    }

    if (pendingVocalRemovalRef.current) {
      setStatusNotice({
        type: "info",
        message: "កំពុងបញ្ចប់ការដកសំឡេងនិយាយ (ភ្លេងសុទ្ធ) មុនពេល Render FHD Turbo MP4...",
      });
      await pendingVocalRemovalRef.current.catch(() => null);
    }
    if (externalSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;

    const snap = stageSnapshotRef.current;
    const controller = new AbortController();
    autoRenderAbortRef.current?.abort();
    autoRenderAbortRef.current = controller;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

    const fhdRenderDims = resolveRenderDimensions(
      snap.platformFormat,
      "fhd",
      snap.sourceVideoSize?.width,
      snap.sourceVideoSize?.height
    );
    setIsAutoRenderingFhd(true);
    setAutoRenderProgress(0);
    setRenderOverlayProgress({
      phaseLabel: "Render FHD (1080p)",
      modelLabel: `${fhdRenderDims.width}×${fhdRenderDims.height} · Turbo MP4`,
      progressPct: 0,
      statusText: prefixMessage
        ? `${prefixMessage} · រៀបចំស៊ុមវីដេអូ & សំឡេងខ្មែរ...`
        : "បានតម្រៀបឃ្លា — ⚡ កំពុងចាប់ផ្តើម Render FHD Turbo MP4...",
    });
    setStatusNotice({
      type: "info",
      message: `${
        prefixMessage ? `${prefixMessage} · ` : ""
      }បានតម្រៀបឃ្លាកុំឱ្យជាន់គ្នា — ⚡ កំពុង Render FHD (1080p) Turbo MP4 ល្បឿនរន្ទះបាញ់ (0%)...`,
    });

    try {
      const filenamePrefix = snap.mediaFile
        ? snap.mediaFile.name.replace(/\.[^.]+$/, "")
        : "apsaradub";
      const result = await renderVideoToMp4({
        cues: arranged.cues,
        duration: arranged.maxEndSec,
        videoUrl: currentVideoUrlRef.current,
        bgmAudioUrl: snap.bgmAudioUrl,
        useBgmOnly: snap.useBgmOnly,
        sampleSlides: SAMPLE_SCENE_SLIDES,
        showSubtitles: snap.showSubtitles,
        showBilingual: snap.showBilingual,
        subtitleTransform: snap.subtitleTransform,
        subtitleBg: snap.subtitleBg,
        subtitleStyle: snap.subtitleStyle,
        waveformPeaks: snap.waveformPeaks,
        peaksPerSec: snap.peaksPerSec,
        originalVolume: snap.originalVolume,
        dubVolume: snap.dubVolume,
        autoDucking: snap.autoDucking,
        platformFormat: snap.platformFormat,
        resolutionTier: "fhd",
        videoFitMode: snap.videoFitMode,
        sourceVideoSize: snap.sourceVideoSize,
        logoConfig: snap.logoConfig,
        adBannerConfig: snap.adBannerConfig,
        textMaskConfig: snap.textMaskConfig,
        titleOverlayConfig: snap.titleOverlayConfig,
        renderSpeed: "turbo",
        filenamePrefix,
        signal: controller.signal,
        onProgress: (pct) => {
          if (controller.signal.aborted) return;
          setAutoRenderProgress(pct);
          setRenderOverlayProgress((prev) =>
            prev ? { ...prev, progressPct: pct } : null
          );
          setStatusNotice({
            type: "info",
            message: `⚡ កំពុង Render FHD (1080p) Turbo MP4 ល្បឿនរន្ទះបាញ់ (${pct}%)...`,
          });
        },
        onStatus: (msg) => {
          if (controller.signal.aborted) return;
          setRenderOverlayProgress((prev) =>
            prev ? { ...prev, statusText: msg } : null
          );
          setStatusNotice({ type: "info", message: msg });
        },
      });

      if (controller.signal.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;
      triggerBrowserDownload(result.blob, result.filename);
      cleanupServerTempFiles();

      if (autoCleanupAfterDownloadRef.current) {
        const cleanedNotice = {
          type: "success" as const,
          message: `${
            prefixMessage ? `${prefixMessage} — ` : ""
          }⚡ បានទាញយក «${result.filename}» (${result.width}×${result.height}) ក្នុង ${result.elapsedSec}s និងបានលុបឯកសារបណ្តោះអាសន្នចោលរួចរាល់!`,
        };
        if (activeBatchIdRef.current) {
          cleanupBatchItemFilesAfterDownload(activeBatchIdRef.current, result.filename);
        } else {
          resetStageToDefault(cleanedNotice);
        }
        setStatusNotice(cleanedNotice);
        return;
      }

      if (activeBatchIdRef.current) {
        const activeId = activeBatchIdRef.current;
        const cachedUrl = URL.createObjectURL(result.blob);
        updateBatchItems((prev) =>
          prev.map((it) => {
            if (it.id !== activeId) return it;
            if (it.renderedMp4Url?.startsWith("blob:")) {
              URL.revokeObjectURL(it.renderedMp4Url);
            }
            return {
              ...it,
              renderedMp4Url: cachedUrl,
              renderedFilename: result.filename,
            };
          })
        );
      }

      setStatusNotice({
        type: "success",
        message: `${
          prefixMessage ? `${prefixMessage} — ` : ""
        }⚡ បានតម្រៀបឃ្លា និង Render FHD Turbo MP4 (${result.width}×${result.height}) រួចរាល់ក្នុង ${result.elapsedSec} វិនាទី ហើយទាញយកដោយស្វ័យប្រវត្តិ!`,
      });
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        if (currentVideoUrlRef.current === entryVideoUrl) {
          setStatusNotice({
            type: "info",
            message:
              "បានបោះបង់ការ Render FHD Turbo MP4 ស្វ័យប្រវត្តិ (សំឡេង ApsaraVox និង Timeline ត្រូវបានរក្សាទុក)។",
          });
        }
      } else {
        setStatusNotice({
          type: "error",
          message:
            err instanceof Error
              ? `Render FHD ស្វ័យប្រវត្តិមានបញ្ហា៖ ${err.message}`
              : "បរាជ័យក្នុងការ Render FHD Turbo MP4 ស្វ័យប្រវត្តិ",
        });
      }
    } finally {
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (autoRenderAbortRef.current === controller) {
        autoRenderAbortRef.current = null;
      }
      setRenderOverlayProgress(null);
      setIsAutoRenderingFhd(false);
    }
  };

  const handleBatchSynthesize = async (
    targetCues?: DramaCue[],
    forceAll = false,
    prefixMessage?: string,
    externalSignal?: AbortSignal,
    opts?: { allowCharacterAuto?: boolean }
  ) => {
    if (!allowKhmerTranslationRef.current && !opts?.allowCharacterAuto) {
      setStatusNotice({
        type: "error",
        message:
          "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមបង្កើតសំឡេងរួម) — ជួរតួអង្គផ្សេងៗនឹងបកប្រែ និងបង្កើតសំឡេងដោយស្វ័យប្រវត្តិ។",
      });
      return;
    }
    const sourceCues = Array.isArray(targetCues) ? targetCues : cues;
    if (sourceCues.length === 0) return;

    const ownedController = externalSignal ? null : new AbortController();
    if (ownedController) {
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = ownedController;
    }
    const synthSignal = externalSignal ?? ownedController?.signal;
    const entryVideoUrl = currentVideoUrlRef.current;

    setIsBatchSynthesizing(true);
    const firstBatchCue =
      sourceCues.find((c) => (c.khmerText || c.chineseText).trim()) || sourceCues[0];
    setSynthOverlayProgress({
      phaseLabel: prefixMessage || "បង្កើតសំឡេងតួអង្គ ApsaraVox",
      modelLabel: getActiveDubEngineLabel(),
      completedCues: 0,
      totalCues: sourceCues.length,
      latestSpeakerName: firstBatchCue?.speakerName,
      latestVoiceName: firstBatchCue ? resolveCueVoiceName(firstBatchCue.voiceId) : undefined,
      latestOriginalText: firstBatchCue?.chineseText,
      latestKhmerText: firstBatchCue?.khmerText || firstBatchCue?.chineseText,
    });
    setStatusNotice({
      type: "info",
      message: `${
        prefixMessage ? `${prefixMessage} · ` : ""
      }⚡ កំពុងបង្កើតសំឡេង ApsaraVox ល្បឿនរន្ទះបាញ់ (0/${sourceCues.length})...`,
    });

    try {
      const { finalCues, succeeded, total, clonedCount, aborted, elapsedSec } =
        await synthesizeCueList(sourceCues, {
          forceAll,
          signal: synthSignal,
          onPatch: handleUpdateCue,
          onCueDone: (doneCue) => {
            if (synthSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) return;
            setSynthOverlayProgress((prev) =>
              prev
                ? {
                    ...prev,
                    latestSpeakerName: doneCue.speakerName,
                    latestVoiceName: resolveCueVoiceName(doneCue.voiceId),
                    latestOriginalText: doneCue.chineseText,
                    latestKhmerText: doneCue.khmerText || doneCue.chineseText,
                  }
                : null
            );
          },
          onProgress: (done, jobTotal, isRetry) => {
            if (synthSignal?.aborted) return;
            setSynthOverlayProgress((prev) =>
              prev
                ? {
                    ...prev,
                    completedCues: done,
                    totalCues: jobTotal,
                    isRetry,
                  }
                : null
            );
            setStatusNotice({
              type: "info",
              message: isRetry
                ? `⚡ កំពុងព្យាយាមបង្កើតឃ្លាដែលនៅសល់ឡើងវិញ (${done}/${jobTotal})...`
                : `${
                    prefixMessage ? `${prefixMessage} · ` : ""
                  }⚡ កំពុងបង្កើតសំឡេង ApsaraVox (${done}/${jobTotal})...`,
            });
          },
        });

      setSynthOverlayProgress(null);
      setIsBatchSynthesizing(false);

      if (aborted || synthSignal?.aborted || currentVideoUrlRef.current !== entryVideoUrl) {
        return;
      }

      if (succeeded === total && succeeded > 0 && autoRenderFhdOnDubRef.current) {
        await runAutoRenderFhdForStage(finalCues, prefixMessage, synthSignal);
        return;
      }

      if (succeeded === total) {
        const usedFallback = dubEngineRef.current === "voxcpm2" && clonedCount < succeeded;
        setStatusNotice({
          type: usedFallback ? "info" : "success",
          message: usedFallback
            ? `⚡ បានបង្កើតសំឡេង ${succeeded} ឃ្លាក្នុង ${elapsedSec}s (សំឡេង Clone VoxCPM2 ${clonedCount}/${succeeded})។`
            : `${
                prefixMessage ? `${prefixMessage} — ` : ""
              }⚡ បានបង្កើតសំឡេងតួអង្គ ApsaraVox ទាំង ${succeeded}/${total} ឃ្លាគ្រប់ចំនួនក្នុង ${elapsedSec} វិនាទី! ចុច Play ដើម្បីទស្សនា។`,
        });
      } else if (succeeded > 0) {
        setStatusNotice({
          type: "info",
          message: `⚡ បង្កើតសំឡេងបាន ${succeeded}/${total} ឃ្លាក្នុង ${elapsedSec}s (នៅខ្វះ ${
            total - succeeded
          } ឃ្លា) — សូមចុច «⚡ បង្កើតសំឡេង ApsaraVox» ម្តងទៀតដើម្បីបំពេញឱ្យគ្រប់ឃ្លា។`,
        });
      } else {
        setStatusNotice({
          type: "error",
          message: "មិនអាចបង្កើតសំឡេង ApsaraVox បានទេ — សូមពិនិត្យការតភ្ជាប់បណ្តាញ ហើយព្យាយាមម្តងទៀត។",
        });
      }
    } finally {
      if (ownedController && stagePipelineAbortRef.current === ownedController) {
        stagePipelineAbortRef.current = null;
      }
      setSynthOverlayProgress(null);
      setIsBatchSynthesizing(false);
    }
  };

  // Save current Stage edits back into the active Batch item before switching episodes
  const saveCurrentStageToActiveBatch = useCallback(() => {
    const curId = activeBatchIdRef.current;
    if (!curId) return;
    const snap = stageSnapshotRef.current;
    updateBatchItems((prev) =>
      prev.map((it) => {
        if (it.id !== curId) return it;
        const voicedCount = snap.cues.filter((c) => Boolean(c.dubAudioUrl)).length;
        return {
          ...it,
          cues: snap.cues,
          characters: snap.characters,
          bgmAudioUrl: snap.bgmAudioUrl,
          useBgmOnly: snap.useBgmOnly,
          durationSec: snap.duration,
          analysis: snap.mediaAnalysis,
          sourceVideoSize: snap.sourceVideoSize,
          phraseCount: snap.cues.length,
          voicedCount,
        };
      })
    );
  }, [updateBatchItems]);

  const loadBatchItemOntoStage = useCallback(
    (item: BatchVideoItem) => {
      if (item.isCleanedUp || !item.videoUrl) return;
      if (activeBatchIdRef.current === item.id) return;
      if (activeBatchIdRef.current) {
        saveCurrentStageToActiveBatch();
      }
      setActiveBatchIdSynced(item.id);
      setFileListenProgress(null);
      setSynthOverlayProgress(null);
      setRenderOverlayProgress(null);
      setIsPlaying(false);
      playbackClock.setTime(0);
      setCurrentTime(0);
      setMediaFile(item.file);
      currentVideoUrlRef.current = item.videoUrl;
      setVideoUrl(item.videoUrl);
      setBgmAudioUrl(item.bgmAudioUrl);
      setUseBgmOnly(item.useBgmOnly);
      setMediaAnalysis(item.analysis);
      setSourceVideoSize(item.sourceVideoSize);
      setDuration(Math.max(5, item.durationSec || item.analysis?.durationSec || 30));
      setCharacters(
        item.characters.length > 0 ? item.characters : INITIAL_CHARACTERS
      );
      setCues(item.cues);
      setSelectedCueId(item.cues[0]?.id ?? null);
    },
    [saveCurrentStageToActiveBatch, setActiveBatchIdSynced]
  );

  const processSingleBatchItem = async (itemId: string) => {
    const getItem = () =>
      batchItemsRef.current.find((it) => it.id === itemId) || null;
    const initialItem = getItem();
    if (!initialItem || !initialItem.file || cancelledBatchIdsRef.current.has(itemId)) return;

    const itemController = new AbortController();
    batchItemAbortMapRef.current.set(itemId, itemController);
    const isItemCancelled = () =>
      cancelledBatchIdsRef.current.has(itemId) || itemController.signal.aborted;

    const patchItem = (patch: Partial<BatchVideoItem>) => {
      if (isItemCancelled()) return;
      updateBatchItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
    };

    // Show the active processing episode on Stage unless user is playing another video
    if (!isPlayingRef.current || activeBatchIdRef.current === itemId) {
      loadBatchItemOntoStage(initialItem);
    }

    try {
      // 1) Decode audio & extract waveform/chunks
      patchItem({
        status: "analyzing",
        stepLabel: "កំពុងវិភាគរលកសំឡេង...",
        progressPct: 8,
        errorMessage: undefined,
      });
      setStatusNotice({
        type: "info",
        message: `Batch: កំពុងវិភាគសំឡេង «${initialItem.title}»...`,
      });

      const sourceFile = initialItem.file;
      if (!sourceFile) return;

      const analysis =
        initialItem.analysis || (await analyzeMediaAudio(sourceFile));
      if (isItemCancelled()) return;
      const dur = Math.max(5, analysis.durationSec);
      patchItem({ analysis, durationSec: dur, progressPct: 16 });
      if (activeBatchIdRef.current === itemId) {
        setMediaAnalysis(analysis);
        setDuration(dur);
      }
      if (batchStopRequestedRef.current) {
        patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 0 });
        return;
      }

      // 2) Optional clean vocal removal
      if (batchAutoRemoveVocals && !initialItem.bgmAudioUrl) {
        patchItem({
          status: "removing_vocals",
          stepLabel: "កំពុងដកសំឡេងនិយាយ (ភ្លេងសុទ្ធ)...",
          progressPct: 22,
        });
        const { bgmUrl } = await requestVocalRemovalForFile(
          sourceFile,
          itemController.signal
        );
        if (isItemCancelled()) {
          if (bgmUrl.startsWith("blob:")) URL.revokeObjectURL(bgmUrl);
          return;
        }
        patchItem({ bgmAudioUrl: bgmUrl, useBgmOnly: true, progressPct: 28 });
        if (activeBatchIdRef.current === itemId) {
          setBgmAudioUrl(bgmUrl);
          setUseBgmOnly(true);
          setOriginalVolume((v) => (v < 0.35 ? 0.55 : v));
        }
        if (batchStopRequestedRef.current) {
          patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 0 });
          return;
        }
      }

      // 3) Listen, split phrases, classify speakers & translate to Khmer
      let extractedCues: DramaCue[] = [];
      let extractedChars: CharacterProfile[] = [];
      if (analysis.chunks.length > 0) {
        patchItem({
          status: "transcribing",
          stepLabel: `⚡ ស្តាប់ & បំបែកឃ្លា (0/${analysis.chunks.length})`,
          progressPct: 30,
        });
        setStatusNotice({
          type: "info",
          message: `Batch «${initialItem.title}»: ⚡ កំពុងស្តាប់ & បំបែកឃ្លាល្បឿនរន្ទះបាញ់ (0/${analysis.chunks.length})...`,
        });
        if (activeBatchIdRef.current === itemId) {
          setFileListenProgress({
            phaseLabel: `ស្តាប់ & បំបែកឃ្លា · ${initialItem.title}`,
            modelLabel:
              (
                LISTEN_MODEL_PROFILES.find(
                  (p) => p.key === listenModelProfileRef.current
                ) || LISTEN_MODEL_PROFILES[0]
              ).shortLabel,
            completedChunks: 0,
            totalChunks: analysis.chunks.length,
            phrasesFound: 0,
          });
        }

        const res = await transcribeAndTranslateAnalysis(
          analysis,
          (completed, total, phrases) => {
            if (isItemCancelled()) return;
            const pct = 30 + Math.round((completed / Math.max(1, total)) * 28);
            patchItem({
              stepLabel: `⚡ ស្តាប់ & បំបែកឃ្លា (${completed}/${total} · ${phrases} ឃ្លា)`,
              progressPct: pct,
              phraseCount: phrases,
            });
            setStatusNotice({
              type: "info",
              message: `Batch «${initialItem.title}»: ⚡ ស្តាប់ & បំបែកឃ្លា (${completed}/${total} · ${phrases} ឃ្លា)...`,
            });
            if (activeBatchIdRef.current === itemId) {
              setFileListenProgress((prev) => ({
                phaseLabel: `ស្តាប់ & បំបែកឃ្លា · ${initialItem.title}`,
                modelLabel:
                  prev?.modelLabel ||
                  (
                    LISTEN_MODEL_PROFILES.find(
                      (p) => p.key === listenModelProfileRef.current
                    ) || LISTEN_MODEL_PROFILES[0]
                  ).shortLabel,
                completedChunks: completed,
                totalChunks: total,
                phrasesFound: phrases,
                latestSpeakerName: prev?.latestSpeakerName,
                latestOriginalText: prev?.latestOriginalText,
                latestKhmerText: prev?.latestKhmerText,
              }));
            }
          },
          itemController.signal,
          (partial) => {
            if (isItemCancelled() || activeBatchIdRef.current !== itemId) return;
            if (partial.characters.length > 0) setCharacters(partial.characters);
            setCues(partial.cues);
            const latestCue = partial.cues[partial.cues.length - 1];
            if (latestCue) {
              setFileListenProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      phrasesFound: Math.max(prev.phrasesFound, partial.cues.length),
                      latestSpeakerName: latestCue.speakerName,
                      latestOriginalText: latestCue.chineseText,
                      latestKhmerText: latestCue.khmerText,
                    }
                  : null
              );
            }
          }
        );
        if (activeBatchIdRef.current === itemId) {
          setFileListenProgress(null);
        }
        if (isItemCancelled()) return;
        extractedCues = res.cues;
        extractedChars = res.characters;
      }

      patchItem({
        cues: extractedCues,
        characters: extractedChars,
        phraseCount: extractedCues.length,
        voicedCount: 0,
        progressPct: extractedCues.length === 0 ? 100 : 60,
      });

      if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
        if (extractedChars.length > 0) setCharacters(extractedChars);
        setCues(extractedCues);
        setSelectedCueId(extractedCues[0]?.id ?? null);
      }

      if (extractedCues.length === 0) {
        patchItem({
          status: "done",
          stepLabel: "គ្មានការសន្ទនា (0 ឃ្លា)",
          progressPct: 100,
        });
        return;
      }

      if (isItemCancelled()) return;
      if (batchStopRequestedRef.current) {
        patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន", progressPct: 58 });
        return;
      }

      // 4) Auto-Synthesize ApsaraVox voices for all extracted character cues (Lightning SSE batch)
      patchItem({
        status: "synthesizing",
        stepLabel: `⚡ បង្កើតសំឡេង ApsaraVox (0/${extractedCues.length})`,
        progressPct: 62,
      });
      setStatusNotice({
        type: "info",
        message: `Batch «${initialItem.title}»: ⚡ កំពុងបង្កើតសំឡេង ApsaraVox ល្បឿនរន្ទះបាញ់ (0/${extractedCues.length})...`,
      });

      const onBatchCuePatch = (cueId: string, patch: Partial<DramaCue>) => {
        if (isItemCancelled()) return;
        updateBatchItems((prev) =>
          prev.map((it) => {
            if (it.id !== itemId) return it;
            const nextCues = it.cues.map((c) =>
              c.id === cueId ? { ...c, ...patch } : c
            );
            return {
              ...it,
              cues: nextCues,
              voicedCount: nextCues.filter((c) => Boolean(c.dubAudioUrl)).length,
            };
          })
        );
        if (activeBatchIdRef.current === itemId) {
          setCues((prev) =>
            prev.map((c) => (c.id === cueId ? { ...c, ...patch } : c))
          );
        }
      };

      if (activeBatchIdRef.current === itemId) {
        const firstExtracted = extractedCues[0];
        setSynthOverlayProgress({
          phaseLabel: `បង្កើតសំឡេង ApsaraVox · ${initialItem.title}`,
          modelLabel: getActiveDubEngineLabel(),
          completedCues: 0,
          totalCues: extractedCues.length,
          latestSpeakerName: firstExtracted?.speakerName,
          latestVoiceName: firstExtracted
            ? resolveCueVoiceName(firstExtracted.voiceId)
            : undefined,
          latestOriginalText: firstExtracted?.chineseText,
          latestKhmerText: firstExtracted?.khmerText || firstExtracted?.chineseText,
        });
      }

      const synthRes = await synthesizeCueList(extractedCues, {
        forceAll: true,
        signal: itemController.signal,
        onPatch: onBatchCuePatch,
        shouldStop: () => batchStopRequestedRef.current || isItemCancelled(),
        onCueDone: (doneCue) => {
          if (isItemCancelled() || activeBatchIdRef.current !== itemId) return;
          setSynthOverlayProgress((prev) =>
            prev
              ? {
                  ...prev,
                  latestSpeakerName: doneCue.speakerName,
                  latestVoiceName: resolveCueVoiceName(doneCue.voiceId),
                  latestOriginalText: doneCue.chineseText,
                  latestKhmerText: doneCue.khmerText || doneCue.chineseText,
                }
              : null
          );
        },
        onProgress: (done, total, isRetry) => {
          if (isItemCancelled()) return;
          const pct = 62 + Math.round((done / Math.max(1, total)) * 18);
          patchItem({
            stepLabel: isRetry
              ? `⚡ ព្យាយាមបំពេញសំឡេង (${done}/${total})`
              : `⚡ បង្កើតសំឡេង ApsaraVox (${done}/${total})`,
            progressPct: pct,
            voicedCount: done,
          });
          setStatusNotice({
            type: "info",
            message: `Batch «${initialItem.title}»: ⚡ កំពុងបង្កើតសំឡេង ApsaraVox (${done}/${total})...`,
          });
          if (activeBatchIdRef.current === itemId) {
            setSynthOverlayProgress((prev) => ({
              phaseLabel: `បង្កើតសំឡេង ApsaraVox · ${initialItem.title}`,
              modelLabel: prev?.modelLabel || getActiveDubEngineLabel(),
              completedCues: done,
              totalCues: total,
              isRetry,
              latestSpeakerName: prev?.latestSpeakerName,
              latestVoiceName: prev?.latestVoiceName,
              latestOriginalText: prev?.latestOriginalText,
              latestKhmerText: prev?.latestKhmerText,
            }));
          }
        },
      });
      if (activeBatchIdRef.current === itemId) {
        setSynthOverlayProgress(null);
      }

      if (isItemCancelled()) return;
      if (batchStopRequestedRef.current) {
        patchItem({
          status: "queued",
          cues: synthRes.finalCues,
          voicedCount: synthRes.succeeded,
          stepLabel: `ផ្អាក (${synthRes.succeeded}/${synthRes.total} សំឡេង)`,
        });
        return;
      }

      if (synthRes.total > 0 && synthRes.succeeded < synthRes.total) {
        const missingCount = synthRes.total - synthRes.succeeded;
        patchItem({
          status: "error",
          cues: synthRes.finalCues,
          phraseCount: synthRes.finalCues.length,
          voicedCount: synthRes.succeeded,
          progressPct: 78,
          stepLabel: `ខ្វះ ${missingCount}/${synthRes.total} សំឡេង`,
          errorMessage: `បង្កើតសំឡេងបាន ${synthRes.succeeded}/${synthRes.total} ឃ្លា (នៅខ្វះ ${missingCount} ឃ្លា) — មិនអនុញ្ញាតឱ្យរំលងឃ្លាទេ សូមចុចសាកល្បងម្តងទៀត។`,
        });
        if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
          setCues(synthRes.finalCues);
        }
        return;
      }

      if (
        batchAutoRenderFhdRef.current &&
        synthRes.succeeded === synthRes.total &&
        synthRes.succeeded > 0
      ) {
        const arranged = resolveAllCueOverlaps(synthRes.finalCues, dur, {
          gapSec: 0.08,
          fitToDubDuration: true,
        });
        patchItem({
          status: "rendering",
          cues: arranged.cues,
          durationSec: arranged.maxEndSec,
          phraseCount: arranged.cues.length,
          voicedCount: synthRes.succeeded,
          progressPct: 80,
          stepLabel: "⚡ Render FHD Turbo MP4 (0%)",
        });
        if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
          setCues(arranged.cues);
          if (arranged.maxEndSec > dur) setDuration(arranged.maxEndSec);
        }

        const latestItem = getItem() || initialItem;
        const snap = stageSnapshotRef.current;
        batchAbortRef.current = itemController;
        const batchRenderDims = resolveRenderDimensions(
          snap.platformFormat,
          "fhd",
          latestItem.sourceVideoSize?.width,
          latestItem.sourceVideoSize?.height
        );

        if (activeBatchIdRef.current === itemId) {
          setRenderOverlayProgress({
            phaseLabel: `Render FHD · ${initialItem.title}`,
            modelLabel: `${batchRenderDims.width}×${batchRenderDims.height} · Turbo MP4`,
            progressPct: 0,
            statusText: "កំពុងរៀបចំស៊ុមវីដេអូ & សំឡេងខ្មែរ...",
          });
        }

        try {
          const renderRes = await renderVideoToMp4({
            cues: arranged.cues,
            duration: arranged.maxEndSec,
            videoUrl: latestItem.videoUrl,
            bgmAudioUrl: latestItem.bgmAudioUrl,
            useBgmOnly: latestItem.useBgmOnly,
            sampleSlides: SAMPLE_SCENE_SLIDES,
            showSubtitles: snap.showSubtitles,
            showBilingual: snap.showBilingual,
            subtitleTransform: snap.subtitleTransform,
            subtitleBg: snap.subtitleBg,
            subtitleStyle: snap.subtitleStyle,
            waveformPeaks: analysis.waveformPeaks,
            peaksPerSec: analysis.peaksPerSec,
            originalVolume: snap.originalVolume,
            dubVolume: snap.dubVolume,
            autoDucking: snap.autoDucking,
            platformFormat: snap.platformFormat,
            resolutionTier: "fhd",
            videoFitMode: snap.videoFitMode,
            sourceVideoSize: latestItem.sourceVideoSize,
            logoConfig: snap.logoConfig,
            adBannerConfig: snap.adBannerConfig,
            textMaskConfig: snap.textMaskConfig,
            titleOverlayConfig: resolveTitleConfigForBatchItem(
              snap.titleOverlayConfig,
              Math.max(
                0,
                batchItemsRef.current.findIndex((it) => it.id === itemId)
              )
            ),
            renderSpeed: "turbo",
            filenamePrefix: latestItem.title,
            signal: itemController.signal,
            onProgress: (pct) => {
              if (isItemCancelled()) return;
              const overallPct = 80 + Math.round(pct * 0.19);
              patchItem({
                progressPct: overallPct,
                stepLabel: `⚡ Render FHD Turbo MP4 (${pct}%)`,
              });
              setStatusNotice({
                type: "info",
                message: `Batch «${initialItem.title}»: ⚡ កំពុង Render FHD Turbo MP4 ល្បឿនរន្ទះបាញ់ (${pct}%)...`,
              });
              if (activeBatchIdRef.current === itemId) {
                setRenderOverlayProgress((prev) => ({
                  phaseLabel: `Render FHD · ${initialItem.title}`,
                  modelLabel:
                    prev?.modelLabel ||
                    `${batchRenderDims.width}×${batchRenderDims.height} · Turbo MP4`,
                  progressPct: pct,
                  statusText: prev?.statusText,
                }));
              }
            },
            onStatus: (msg) => {
              if (isItemCancelled()) return;
              if (activeBatchIdRef.current === itemId) {
                setRenderOverlayProgress((prev) =>
                  prev ? { ...prev, statusText: msg } : null
                );
              }
            },
          });
          if (activeBatchIdRef.current === itemId) {
            setRenderOverlayProgress(null);
          }

          if (isItemCancelled()) return;
          triggerBrowserDownload(renderRes.blob, renderRes.filename);
          cleanupServerTempFiles();

          if (autoCleanupAfterDownloadRef.current) {
            cleanupBatchItemFilesAfterDownload(
              itemId,
              renderRes.filename,
              arranged.cues,
              arranged.maxEndSec,
              synthRes.succeeded
            );
          } else {
            if (latestItem.renderedMp4Url?.startsWith("blob:")) {
              URL.revokeObjectURL(latestItem.renderedMp4Url);
            }
            const mp4Url = URL.createObjectURL(renderRes.blob);
            patchItem({
              status: "done",
              cues: arranged.cues,
              durationSec: arranged.maxEndSec,
              phraseCount: arranged.cues.length,
              voicedCount: synthRes.succeeded,
              renderedMp4Url: mp4Url,
              renderedFilename: renderRes.filename,
              progressPct: 100,
              stepLabel: `⚡ រួចរាល់ (${renderRes.elapsedSec}s) · FHD ${renderRes.width}×${renderRes.height} MP4`,
            });
            if (activeBatchIdRef.current === itemId) {
              setCues(arranged.cues);
            }
          }
        } catch (renderErr) {
          if (isItemCancelled()) return;
          if (isAbortError(renderErr)) {
            patchItem({
              status: "queued",
              cues: arranged.cues,
              voicedCount: synthRes.succeeded,
              progressPct: 78,
              stepLabel: `ផ្អាក (${synthRes.succeeded}/${synthRes.total} សំឡេង)`,
            });
            return;
          }
          throw renderErr;
        } finally {
          if (activeBatchIdRef.current === itemId) {
            setRenderOverlayProgress(null);
          }
          if (batchAbortRef.current === itemController) {
            batchAbortRef.current = null;
          }
        }
        return;
      }

      patchItem({
        status: "done",
        cues: synthRes.finalCues,
        phraseCount: synthRes.finalCues.length,
        voicedCount: synthRes.succeeded,
        progressPct: 100,
        stepLabel: `រួចរាល់ · ${synthRes.succeeded}/${synthRes.finalCues.length} សំឡេង`,
      });
      if (activeBatchIdRef.current === itemId && !isItemCancelled()) {
        setCues(synthRes.finalCues);
      }
    } catch (err) {
      if (isItemCancelled() || isAbortError(err)) {
        if (!isItemCancelled() && batchStopRequestedRef.current) {
          patchItem({ status: "queued", stepLabel: "ផ្អាកបណ្តោះអាសន្ន" });
        }
        return;
      }
      patchItem({
        status: "error",
        stepLabel: "មានបញ្ហា",
        errorMessage:
          err instanceof Error ? err.message : "បរាជ័យក្នុងការដំណើរការភាគនេះ",
      });
    } finally {
      if (activeBatchIdRef.current === itemId) {
        setFileListenProgress(null);
        setSynthOverlayProgress(null);
        setRenderOverlayProgress(null);
      }
      if (batchItemAbortMapRef.current.get(itemId) === itemController) {
        batchItemAbortMapRef.current.delete(itemId);
      }
      if (batchAbortRef.current === itemController) {
        batchAbortRef.current = null;
      }
    }
  };

  const runBatchQueue = async () => {
    if (batchRunningRef.current) return;
    batchRunningRef.current = true;
    batchStopRequestedRef.current = false;
    setIsBatchRunning(true);

    let processedCount = 0;
    try {
      while (!batchStopRequestedRef.current) {
        const nextItem = batchItemsRef.current.find(
          (it) => it.status === "queued" && !cancelledBatchIdsRef.current.has(it.id)
        );
        if (!nextItem) break;
        await processSingleBatchItem(nextItem.id);
        if (!cancelledBatchIdsRef.current.has(nextItem.id)) {
          processedCount++;
        }

        const remaining = batchItemsRef.current.filter(
          (it) => it.status === "queued"
        ).length;
        if (!batchStopRequestedRef.current && remaining > 0) {
          setStatusNotice({
            type: "info",
            message: `ចប់ភាគ «${nextItem.title}» — កំពុងបន្តទៅរឿងបន្ទាប់ដោយស្វ័យប្រវត្តិ (នៅសល់ ${remaining} ភាគ)...`,
          });
        }
      }

      if (batchStopRequestedRef.current) {
        setStatusNotice({
          type: "info",
          message: "បានផ្អាកដំណើរការបញ្ជីវីដេអូភាគបណ្តោះអាសន្ន។",
        });
      } else if (processedCount > 0) {
        const doneTotal = batchItemsRef.current.filter(
          (it) => it.status === "done"
        ).length;
        if (doneTotal > 0) {
          setStatusNotice({
            type: "success",
            message: `បានបញ្ចប់វីដេអូទាំងអស់ (${doneTotal}/${batchItemsRef.current.length} រឿង) ដោយស្វ័យប្រវត្តិ! ចុចលើភាគណាមួយដើម្បីទស្សនា ឬ Render .MP4។`,
          });
        }
      }
    } finally {
      batchRunningRef.current = false;
      setIsBatchRunning(false);
    }
  };

  const handleAddBatchFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith("video/") ||
        f.type.startsWith("audio/") ||
        /\.(mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac)$/i.test(f.name)
    );
    if (incoming.length === 0) return;

    incoming.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
    );

    const stamp = Date.now();
    const newItems: BatchVideoItem[] = incoming.map((file, idx) => ({
      id: `batch_${stamp}_${idx}`,
      file,
      fileSizeBytes: file.size,
      title: file.name.replace(/\.[^.]+$/, ""),
      videoUrl: URL.createObjectURL(file),
      bgmAudioUrl: null,
      useBgmOnly: false,
      durationSec: 0,
      analysis: null,
      cues: [],
      characters: [],
      sourceVideoSize: null,
      status: "queued",
      stepLabel: "រង់ចាំ",
      progressPct: 0,
      phraseCount: 0,
      voicedCount: 0,
      isCleanedUp: false,
    }));

    updateBatchItems((prev) => [...prev, ...newItems]);
    setIsBatchPanelOpen(true);

    if (batchAutoStart) {
      void runBatchQueue();
    } else {
      setStatusNotice({
        type: "info",
        message: `បានបន្ថែម ${newItems.length} វីដេអូចូលក្នុងបញ្ជី។ ចុច «ដំណើរការតគ្នាស្វ័យប្រវត្តិ» ដើម្បីចាប់ផ្តើម។`,
      });
    }
  };

  const handleStopBatch = () => {
    batchStopRequestedRef.current = true;
    batchAbortRef.current?.abort();
    batchItemAbortMapRef.current.forEach((ctrl) => ctrl.abort());
    setStatusNotice({
      type: "info",
      message: "បានបញ្ឈប់ដំណើរការបញ្ជីវីដេអូភ្លាមៗ។",
    });
  };

  const handleRetryBatchItem = (id: string) => {
    cancelledBatchIdsRef.current.delete(id);
    updateBatchItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              status: "queued",
              stepLabel: "រង់ចាំដំណើរការឡើងវិញ",
              progressPct: 0,
              errorMessage: undefined,
            }
          : it
      )
    );
    if (!batchRunningRef.current) {
      void runBatchQueue();
    }
  };

  const handleRemoveBatchItem = (id: string) => {
    cancelledBatchIdsRef.current.add(id);
    batchItemAbortMapRef.current.get(id)?.abort();
    batchItemAbortMapRef.current.delete(id);

    const target = batchItemsRef.current.find((it) => it.id === id);
    updateBatchItems((prev) => prev.filter((it) => it.id !== id));

    if (target) {
      if (target.videoUrl.startsWith("blob:")) URL.revokeObjectURL(target.videoUrl);
      if (target.bgmAudioUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(target.bgmAudioUrl);
      }
      if (target.renderedMp4Url?.startsWith("blob:")) {
        URL.revokeObjectURL(target.renderedMp4Url);
      }
    }

    if (activeBatchIdRef.current === id) {
      resetStageToDefault({
        type: "info",
        message: target
          ? `បានបោះបង់ និងបិទវីដេអូ «${target.title}» ភ្លាមៗ។`
          : "បានបោះបង់ និងបិទវីដេអូភ្លាមៗ។",
      });
    } else if (target) {
      setStatusNotice({
        type: "info",
        message: `បានបោះបង់ និងបិទវីដេអូ «${target.title}» ភ្លាមៗ។`,
      });
    }
  };

  const handleClearCompletedBatch = () => {
    const toRemove = batchItemsRef.current.filter((it) => it.status === "done");
    for (const it of toRemove) {
      if (it.id === activeBatchIdRef.current) continue;
      if (it.videoUrl.startsWith("blob:")) URL.revokeObjectURL(it.videoUrl);
      if (it.bgmAudioUrl?.startsWith("blob:")) URL.revokeObjectURL(it.bgmAudioUrl);
      if (it.renderedMp4Url?.startsWith("blob:")) URL.revokeObjectURL(it.renderedMp4Url);
    }
    updateBatchItems((prev) =>
      prev.filter((it) => it.status !== "done" || it.id === activeBatchIdRef.current)
    );
  };

  const handleExportBatchItemMp4 = (id: string) => {
    const item = batchItemsRef.current.find((it) => it.id === id);
    if (!item || item.isCleanedUp) return;
    if (item.renderedMp4Url && item.renderedFilename) {
      const downloadedName = item.renderedFilename;
      triggerBrowserDownload(item.renderedMp4Url, downloadedName);
      cleanupServerTempFiles();
      if (autoCleanupAfterDownloadRef.current) {
        window.setTimeout(() => {
          cleanupBatchItemFilesAfterDownload(id, downloadedName);
          setStatusNotice({
            type: "success",
            message: `បានទាញយក «${downloadedName}» រួចរាល់ និងបានលុបឯកសារបណ្តោះអាសន្នចោលកុំឱ្យកម្មវិធីយឺត!`,
          });
        }, 3000);
      } else {
        setStatusNotice({
          type: "success",
          message: `បានទាញយក «${downloadedName}» រួចរាល់!`,
        });
      }
      return;
    }
    loadBatchItemOntoStage(item);
    setIsExportOpen(true);
  };

  const handleDownloadBatchItemSrt = (id: string) => {
    const item = batchItemsRef.current.find((it) => it.id === id);
    if (!item || item.cues.length === 0) return;
    const srt = exportCuesToSrt(item.cues, showBilingual ? "bilingual" : "khmer");
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    void saveDownloadedFile(
      blob,
      `${item.title}-${showBilingual ? "bilingual" : "khmer"}.srt`
    );
  };

  const handleAddCueAtPlayhead = useCallback(() => {
    const curCues = cuesRef.current;
    const curDuration = durationRef.current;
    const char = charactersRef.current[0];
    const playheadTime = playbackClock.getTime();
    const desiredStart = Number(playheadTime.toFixed(2));
    const desiredEnd = Number(
      Math.max(desiredStart + 0.6, Math.min(curDuration, desiredStart + 3.5)).toFixed(2)
    );
    const newId = `cue_${Date.now()}`;
    const placement = antiOverlapEnabled
      ? smartClampCueDrag(
          curCues,
          newId,
          desiredStart,
          desiredEnd,
          "move",
          Math.max(curDuration, desiredEnd + 4),
          0.08
        )
      : { startSec: desiredStart, endSec: desiredEnd };

    const newCue: DramaCue = {
      id: newId,
      startSec: placement.startSec,
      endSec: placement.endSec,
      speakerId: char.id,
      speakerName: char.name,
      chineseText: "",
      khmerText: "ឃ្លាអត្ថបទថ្មី...",
      voiceId: char.defaultVoiceId,
      emotion: "natural",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    };
    setCues((prev) => [...prev, newCue].sort((a, b) => a.startSec - b.startSec));
    if (placement.endSec + 0.5 > curDuration) {
      setDuration(Number((placement.endSec + 0.5).toFixed(2)));
    }
    setSelectedCueId(newCue.id);
  }, [antiOverlapEnabled, playbackClock]);

  const handleSplitCueAtPlayhead = useCallback(() => {
    const curCues = cuesRef.current;
    const playheadTime = playbackClock.getTime();
    const target =
      curCues.find((c) => playheadTime > c.startSec + 0.4 && playheadTime < c.endSec - 0.4) ||
      curCues.find((c) => c.id === selectedCueId) ||
      null;
    if (!target) return;
    const splitAt =
      playheadTime > target.startSec + 0.4 && playheadTime < target.endSec - 0.4
        ? Number(playheadTime.toFixed(2))
        : Number(((target.startSec + target.endSec) / 2).toFixed(2));

    const gapHalf = antiOverlapEnabled ? 0.04 : 0;
    const first: DramaCue = {
      ...target,
      endSec: Number(Math.max(target.startSec + 0.4, splitAt - gapHalf).toFixed(2)),
      dubAudioBase64: undefined,
      dubAudioUrl: undefined,
    };
    const second: DramaCue = {
      ...target,
      id: `cue_${Date.now()}`,
      startSec: Number(Math.min(target.endSec - 0.4, splitAt + gapHalf).toFixed(2)),
      dubAudioBase64: undefined,
      dubAudioUrl: undefined,
    };
    setCues((prev) =>
      prev
        .flatMap((c) => (c.id === target.id ? [first, second] : [c]))
        .sort((a, b) => a.startSec - b.startSec)
    );
    setSelectedCueId(second.id);
  }, [antiOverlapEnabled, playbackClock, selectedCueId]);

  const handleStudioVideoLoadedMetadata = useCallback(
    (width: number, height: number) => {
      const sz = { width, height };
      setSourceVideoSize(sz);
      if (activeBatchIdRef.current) {
        const activeId = activeBatchIdRef.current;
        updateBatchItems((prev) =>
          prev.map((it) =>
            it.id === activeId ? { ...it, sourceVideoSize: sz } : it
          )
        );
      }
    },
    [updateBatchItems]
  );

  const handleTheaterVideoLoadedMetadata = useCallback((width: number, height: number) => {
    setSourceVideoSize({ width, height });
  }, []);

  const handleToggleSubtitles = useCallback(() => setShowSubtitles((s) => !s), []);
  const handleToggleBilingual = useCallback(() => setShowBilingual((b) => !b), []);
  const handleToggleSubtitleStyle = useCallback(
    () => setSubtitleStyle((st) => (st === "kinetic" ? "classic" : "kinetic")),
    []
  );
  const handleToggleAutoDucking = useCallback(() => setAutoDucking((d) => !d), []);
  const handleEnterTheater = useCallback(() => setActiveTab("theater"), []);
  const handleExitTheater = useCallback(() => setActiveTab("studio"), []);
  const handleToggleLiveMonitorAudio = useCallback(() => {
    setLiveMonitorAudio((prev) => {
      const next = !prev;
      liveMicHandleRef.current?.setMonitorAudio(next);
      return next;
    });
  }, []);
  const handleFlushLiveUtterance = useCallback(
    () => liveMicHandleRef.current?.flushUtterance(),
    []
  );
  const handleToggleAntiOverlap = useCallback(
    () => setAntiOverlapEnabled((v) => !v),
    []
  );
  const handleToggleKhmerTranslationBtn = useCallback(
    () => handleToggleKhmerTranslation(),
    [handleToggleKhmerTranslation]
  );
  const handleAutoProcessCharacterLane = useCallback(
    (laneKey?: string) => void autoProcessCharacterLanesRef.current?.(laneKey),
    []
  );

  const handleDeleteCue = (id: string) => {
    setCues((prev) => prev.filter((c) => c.id !== id));
    if (selectedCueId === id) {
      setSelectedCueId(null);
    }
  };

  const handleAssignVoiceToCharacter = (characterId: string, voiceId: string) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === characterId ? { ...c, defaultVoiceId: voiceId } : c))
    );
    const updatedCues = cuesRef.current.map((cue) =>
      cue.speakerId === characterId ? { ...cue, voiceId } : cue
    );
    setCues(updatedCues);
    if (!allowKhmerTranslationRef.current) {
      window.setTimeout(() => {
        void autoProcessCharacterLanesRef.current?.(characterId, updatedCues);
      }, 0);
    }
  };

  const handleAddCharacter = (
    name: string,
    gender: "female" | "male",
    voiceId: string,
    ageGroup: SpeakerAgeGroup = "adult"
  ) => {
    const newChar: CharacterProfile = {
      id: `char_${Date.now()}`,
      name,
      gender,
      ageGroup,
      roleLabel: formatKhmerAgeRoleLabel(gender, ageGroup),
      defaultVoiceId: voiceId,
      defaultEmotion: "natural",
    };
    setCharacters((prev) => [...prev, newChar]);
  };

  const resetStageToDefault = useCallback(
    (nextNotice: { type: "info" | "error" | "success"; message: string } | null = null) => {
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute("src");
        videoRef.current.load();
      }
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause();
        bgmAudioRef.current.removeAttribute("src");
        bgmAudioRef.current.load();
      }
      stopAllActiveDubPlayers(true);
      prevPlayheadSecRef.current = 0;
      pendingVocalRemovalRef.current = null;

      const prevVideoUrl = currentVideoUrlRef.current;
      const prevBgmUrl = stageSnapshotRef.current.bgmAudioUrl;
      setActiveBatchIdSynced(null);
      currentVideoUrlRef.current = null;
      revokeUrlIfUnusedByBatch(prevVideoUrl);
      revokeUrlIfUnusedByBatch(prevBgmUrl);

      setMediaFile(null);
      setSourceVideoSize(null);
      setVideoUrl(null);
      setBgmAudioUrl(null);
      setUseBgmOnly(false);
      setMediaAnalysis(null);
      setDuration(SAMPLE_DRAMA_DURATION_SEC);
      setCues(INITIAL_DRAMA_CUES);
      setCharacters(INITIAL_CHARACTERS);
      setSelectedCueId(INITIAL_DRAMA_CUES[0].id);
      playbackClock.setTime(0);
      setCurrentTime(0);
      setIsPlaying(false);
      setIsRemovingVocals(false);
      setIsAutoPipelineRunning(false);
      setIsBatchSynthesizing(false);
      setIsAutoRenderingFhd(false);
      setAutoRenderProgress(0);
      setRenderOverlayProgress(null);
      setStatusNotice(nextNotice);
    },
    [revokeUrlIfUnusedByBatch, setActiveBatchIdSynced]
  );

  const cleanupBatchItemFilesAfterDownload = useCallback(
    (
      id: string,
      filename?: string,
      latestCues?: DramaCue[],
      latestDurationSec?: number,
      latestVoicedCount?: number
    ) => {
      const target = batchItemsRef.current.find((it) => it.id === id);
      const videoBlobToRevoke = target?.videoUrl || null;
      const bgmBlobToRevoke = target?.bgmAudioUrl || null;
      const mp4BlobToRevoke = target?.renderedMp4Url || null;

      updateBatchItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const cuesForSrt = stripHeavyAudioFromCues(latestCues ?? it.cues);
          return {
            ...it,
            file: null,
            videoUrl: "",
            bgmAudioUrl: null,
            useBgmOnly: false,
            analysis: null,
            cues: cuesForSrt,
            characters: [],
            renderedMp4Url: null,
            renderedFilename: filename ?? it.renderedFilename,
            durationSec: latestDurationSec ?? it.durationSec,
            phraseCount: cuesForSrt.length || it.phraseCount,
            voicedCount: latestVoicedCount ?? it.voicedCount,
            status: "done",
            progressPct: 100,
            isCleanedUp: true,
            stepLabel: "ទាញយក .MP4 រួចរាល់ · បានលុបឯកសារបណ្តោះអាសន្ន",
          };
        })
      );

      if (activeBatchIdRef.current === id) {
        resetStageToDefault(null);
      }
      if (videoBlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(videoBlobToRevoke);
      }
      if (bgmBlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(bgmBlobToRevoke);
      }
      if (mp4BlobToRevoke?.startsWith("blob:")) {
        URL.revokeObjectURL(mp4BlobToRevoke);
      }
    },
    [resetStageToDefault, stripHeavyAudioFromCues, updateBatchItems]
  );

  const handleCleanupAfterModalVideoDownload = useCallback(
    (filename: string) => {
      cleanupServerTempFiles();
      const notice = {
        type: "success" as const,
        message: `បានទាញយក «${filename}» រួចរាល់ និងបានលុបឯកសារបណ្តោះអាសន្នទាំងអស់កុំឱ្យកម្មវិធីយឺត!`,
      };
      if (activeBatchIdRef.current) {
        cleanupBatchItemFilesAfterDownload(activeBatchIdRef.current, filename);
        setStatusNotice(notice);
        return;
      }
      resetStageToDefault(notice);
    },
    [cleanupBatchItemFilesAfterDownload, cleanupServerTempFiles, resetStageToDefault]
  );

  const handleCancelAndCloseCurrentVideo = () => {
    stagePipelineAbortRef.current?.abort();
    stagePipelineAbortRef.current = null;
    autoRenderAbortRef.current?.abort();
    autoRenderAbortRef.current = null;

    if (activeBatchIdRef.current) {
      handleRemoveBatchItem(activeBatchIdRef.current);
      return;
    }

    const closedTitle = mediaFile?.name;
    if (currentVideoUrlRef.current) {
      resetStageToDefault({
        type: "info",
        message: closedTitle
          ? `បានបោះបង់ និងបិទវីដេអូ «${closedTitle}» ភ្លាមៗ។`
          : "បានបោះបង់ និងបិទវីដេអូភ្លាមៗ។",
      });
    } else {
      setIsRemovingVocals(false);
      setIsAutoPipelineRunning(false);
      setFileListenProgress(null);
      characterLanesAbortRef.current?.abort();
      singleCueAbortRef.current?.abort();
      setSynthOverlayProgress(null);
      setIsBatchSynthesizing(false);
      setIsAutoRenderingFhd(false);
      setAutoRenderProgress(0);
      setRenderOverlayProgress(null);
      setStatusNotice({
        type: "info",
        message: "បានបោះបង់ដំណើរការបច្ចុប្បន្នភ្លាមៗ។",
      });
    }
  };

  const listenOverlayState: AudioMeshListenState | null = useMemo(() => {
    if (isLiveMicActive || isLiveMicConnecting) {
      return {
        active: true,
        mode: "live",
        phaseLabel: "ស្តាប់ផ្ទាល់ Gemini Live",
        modelLabel: liveRouteLabel,
        phrasesFound: liveCapturedCount,
        latestOriginalText: liveInterimText,
        latestKhmerText: liveTranslatedText,
        liveLevel: liveMicLevel,
        isConnecting: isLiveMicConnecting,
        isThinking: liveInteractionStatus === "IN_PROGRESS",
      };
    }
    if (fileListenProgress) {
      return {
        active: true,
        mode: "file",
        phaseLabel: fileListenProgress.phaseLabel,
        modelLabel: fileListenProgress.modelLabel,
        completedChunks: fileListenProgress.completedChunks,
        totalChunks: fileListenProgress.totalChunks,
        phrasesFound: fileListenProgress.phrasesFound,
        latestSpeakerName: fileListenProgress.latestSpeakerName,
        latestOriginalText: fileListenProgress.latestOriginalText,
        latestKhmerText: fileListenProgress.latestKhmerText,
      };
    }
    if (synthOverlayProgress) {
      return {
        active: true,
        mode: "synthesize",
        phaseLabel: synthOverlayProgress.phaseLabel,
        modelLabel: synthOverlayProgress.modelLabel,
        completedChunks: synthOverlayProgress.completedCues,
        totalChunks: synthOverlayProgress.totalCues,
        phrasesFound: synthOverlayProgress.totalCues,
        latestSpeakerName: synthOverlayProgress.latestSpeakerName,
        latestVoiceName: synthOverlayProgress.latestVoiceName,
        latestOriginalText: synthOverlayProgress.latestOriginalText,
        latestKhmerText: synthOverlayProgress.latestKhmerText,
        isRetry: synthOverlayProgress.isRetry,
      };
    }
    if (renderOverlayProgress) {
      return {
        active: true,
        mode: "render",
        phaseLabel: renderOverlayProgress.phaseLabel,
        modelLabel: renderOverlayProgress.modelLabel,
        completedChunks: renderOverlayProgress.progressPct,
        totalChunks: 100,
        phrasesFound: cues.length,
        latestKhmerText: renderOverlayProgress.statusText,
      };
    }
    return null;
  }, [
    cues.length,
    fileListenProgress,
    isLiveMicActive,
    isLiveMicConnecting,
    liveCapturedCount,
    liveInteractionStatus,
    liveInterimText,
    liveMicLevel,
    liveRouteLabel,
    liveTranslatedText,
    renderOverlayProgress,
    synthOverlayProgress,
  ]);

  const handleCancelListenOverlay = useCallback(() => {
    if (isLiveMicActive || isLiveMicConnecting) {
      handleStopLiveMic();
      return;
    }
    const activeId = activeBatchIdRef.current;
    if (activeId) {
      const batchCtrl = batchItemAbortMapRef.current.get(activeId);
      if (batchCtrl) {
        batchStopRequestedRef.current = true;
        batchCtrl.abort();
      }
    }
    if (synthOverlayProgress) {
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = null;
      characterLanesAbortRef.current?.abort();
      characterLanesAbortRef.current = null;
      singleCueAbortRef.current?.abort();
      singleCueAbortRef.current = null;
      setSynthOverlayProgress(null);
      setIsBatchSynthesizing(false);
      setStatusNotice({
        type: "info",
        message: "បានបញ្ឈប់ការបង្កើតសំឡេង ApsaraVox។",
      });
      return;
    }
    if (renderOverlayProgress) {
      autoRenderAbortRef.current?.abort();
      autoRenderAbortRef.current = null;
      stagePipelineAbortRef.current?.abort();
      stagePipelineAbortRef.current = null;
      setRenderOverlayProgress(null);
      setIsAutoRenderingFhd(false);
      setStatusNotice({
        type: "info",
        message: "បានបញ្ឈប់ការ Render វីដេអូ MP4 (សំឡេង និង Timeline ត្រូវបានរក្សាទុក)។",
      });
      return;
    }
    stagePipelineAbortRef.current?.abort();
    stagePipelineAbortRef.current = null;
    setFileListenProgress(null);
    setIsAutoPipelineRunning(false);
    setStatusNotice({
      type: "info",
      message: "បានបញ្ឈប់ការស្តាប់ & បំបែកឃ្លា។",
    });
  }, [
    handleStopLiveMic,
    isLiveMicActive,
    isLiveMicConnecting,
    renderOverlayProgress,
    synthOverlayProgress,
  ]);

  const handlePrevCue = () => {
    const liveTime = playbackClock.getTime();
    const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
    const prev = [...sorted].reverse().find((c) => c.startSec < liveTime - 0.3);
    if (prev) {
      handleSeek(prev.startSec);
      setSelectedCueId(prev.id);
    } else {
      handleSeek(0);
    }
  };

  const handleNextCue = () => {
    const liveTime = playbackClock.getTime();
    const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
    const next = sorted.find((c) => c.startSec > liveTime + 0.15);
    if (next) {
      handleSeek(next.startSec);
      setSelectedCueId(next.id);
    }
  };

  const hasAnyPinnedHeaderMenu = () =>
    Boolean(
      mediaMenuAnchor?.pinned ||
        vocalMenuAnchor?.pinned ||
        dubMenuAnchor?.pinned ||
        exportMenuAnchor?.pinned ||
        styleMenuAnchor?.pinned ||
        chromeMenuAnchor?.pinned
    );

  const openMediaMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
      mediaMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (mediaMenuSuppressHoverRef.current) return;
      if (mediaMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      mediaMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setChromeMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setMediaMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseMediaMenu = () => {
    mediaMenuSuppressHoverRef.current = false;
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
    }
    mediaMenuCloseTimerRef.current = window.setTimeout(() => {
      setMediaMenuAnchor((prev) => (prev?.pinned ? prev : null));
      mediaMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseMediaMenu = () => {
    if (mediaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(mediaMenuCloseTimerRef.current);
      mediaMenuCloseTimerRef.current = null;
    }
  };

  const toggleMediaMenuPin = () => {
    cancelCloseMediaMenu();
    if (mediaMenuAnchor?.pinned) {
      mediaMenuSuppressHoverRef.current = true;
      setMediaMenuAnchor(null);
    } else if (mediaMenuBtnRef.current) {
      openMediaMenuFromEl(mediaMenuBtnRef.current, true);
    }
  };

  const openVocalMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
      vocalMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (vocalMenuSuppressHoverRef.current) return;
      if (vocalMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      vocalMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setChromeMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setVocalMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseVocalMenu = () => {
    vocalMenuSuppressHoverRef.current = false;
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
    }
    vocalMenuCloseTimerRef.current = window.setTimeout(() => {
      setVocalMenuAnchor((prev) => (prev?.pinned ? prev : null));
      vocalMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseVocalMenu = () => {
    if (vocalMenuCloseTimerRef.current !== null) {
      window.clearTimeout(vocalMenuCloseTimerRef.current);
      vocalMenuCloseTimerRef.current = null;
    }
  };

  const toggleVocalMenuPin = () => {
    cancelCloseVocalMenu();
    if (vocalMenuAnchor?.pinned) {
      vocalMenuSuppressHoverRef.current = true;
      setVocalMenuAnchor(null);
    } else if (vocalMenuBtnRef.current) {
      openVocalMenuFromEl(vocalMenuBtnRef.current, true);
    }
  };

  const openDubMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
      dubMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (dubMenuSuppressHoverRef.current) return;
      if (dubMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      dubMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setChromeMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setDubMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseDubMenu = () => {
    dubMenuSuppressHoverRef.current = false;
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
    }
    dubMenuCloseTimerRef.current = window.setTimeout(() => {
      setDubMenuAnchor((prev) => (prev?.pinned ? prev : null));
      dubMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseDubMenu = () => {
    if (dubMenuCloseTimerRef.current !== null) {
      window.clearTimeout(dubMenuCloseTimerRef.current);
      dubMenuCloseTimerRef.current = null;
    }
  };

  const toggleDubMenuPin = () => {
    cancelCloseDubMenu();
    if (dubMenuAnchor?.pinned) {
      dubMenuSuppressHoverRef.current = true;
      setDubMenuAnchor(null);
    } else if (dubMenuBtnRef.current) {
      openDubMenuFromEl(dubMenuBtnRef.current, true);
    }
  };

  const openExportMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
      exportMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (exportMenuSuppressHoverRef.current) return;
      if (exportMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      exportMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setStyleMenuAnchor(null);
    setChromeMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setExportMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseExportMenu = () => {
    exportMenuSuppressHoverRef.current = false;
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
    }
    exportMenuCloseTimerRef.current = window.setTimeout(() => {
      setExportMenuAnchor((prev) => (prev?.pinned ? prev : null));
      exportMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseExportMenu = () => {
    if (exportMenuCloseTimerRef.current !== null) {
      window.clearTimeout(exportMenuCloseTimerRef.current);
      exportMenuCloseTimerRef.current = null;
    }
  };

  const toggleExportMenuPin = () => {
    cancelCloseExportMenu();
    if (exportMenuAnchor?.pinned) {
      exportMenuSuppressHoverRef.current = true;
      setExportMenuAnchor(null);
    } else if (exportMenuBtnRef.current) {
      openExportMenuFromEl(exportMenuBtnRef.current, true);
    }
  };

  const openStyleMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
      styleMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (styleMenuSuppressHoverRef.current) return;
      if (styleMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      styleMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setChromeMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setStyleMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseStyleMenu = () => {
    styleMenuSuppressHoverRef.current = false;
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
    }
    styleMenuCloseTimerRef.current = window.setTimeout(() => {
      setStyleMenuAnchor((prev) => (prev?.pinned ? prev : null));
      styleMenuCloseTimerRef.current = null;
    }, 150);
  };

  const cancelCloseStyleMenu = () => {
    if (styleMenuCloseTimerRef.current !== null) {
      window.clearTimeout(styleMenuCloseTimerRef.current);
      styleMenuCloseTimerRef.current = null;
    }
  };

  const toggleStyleMenuPin = () => {
    cancelCloseStyleMenu();
    if (styleMenuAnchor?.pinned) {
      styleMenuSuppressHoverRef.current = true;
      setStyleMenuAnchor(null);
    } else if (styleMenuBtnRef.current) {
      openStyleMenuFromEl(styleMenuBtnRef.current, true);
    }
  };

  const openChromeMenuFromEl = (el: HTMLElement, forcePin = false) => {
    if (chromeMenuCloseTimerRef.current !== null) {
      window.clearTimeout(chromeMenuCloseTimerRef.current);
      chromeMenuCloseTimerRef.current = null;
    }
    if (!forcePin) {
      if (chromeMenuSuppressHoverRef.current) return;
      if (chromeMenuAnchor?.pinned || hasAnyPinnedHeaderMenu()) return;
    } else {
      chromeMenuSuppressHoverRef.current = false;
    }
    setHoveredHeaderBtn(null);
    setMediaMenuAnchor(null);
    setVocalMenuAnchor(null);
    setDubMenuAnchor(null);
    setExportMenuAnchor(null);
    setStyleMenuAnchor(null);
    setCueMenuAnchor(null);
    const anchor = getAnchorFromElement(el);
    setChromeMenuAnchor({ x: anchor.x, y: anchor.y, pinned: forcePin });
  };

  const scheduleCloseChromeMenu = () => {
    chromeMenuSuppressHoverRef.current = false;
    if (chromeMenuCloseTimerRef.current !== null) {
      window.clearTimeout(chromeMenuCloseTimerRef.current);
    }
    chromeMenuCloseTimerRef.current = window.setTimeout(() => {
      setChromeMenuAnchor((prev) => (prev?.pinned ? prev : null));
      chromeMenuCloseTimerRef.current = null;
    }, 160);
  };

  const cancelCloseChromeMenu = () => {
    if (chromeMenuCloseTimerRef.current !== null) {
      window.clearTimeout(chromeMenuCloseTimerRef.current);
      chromeMenuCloseTimerRef.current = null;
    }
  };

  const toggleChromeMenuPin = () => {
    cancelCloseChromeMenu();
    if (chromeMenuAnchor?.pinned) {
      chromeMenuSuppressHoverRef.current = true;
      setChromeMenuAnchor(null);
    } else if (chromeMenuBtnRef.current) {
      openChromeMenuFromEl(chromeMenuBtnRef.current, true);
    }
  };

  useEffect(() => {
    if (!mediaMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (mediaMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        mediaMenuBtnRef.current?.contains(target) ||
        mediaMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setMediaMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [mediaMenuAnchor]);

  useEffect(() => {
    if (!vocalMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (vocalMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        vocalMenuBtnRef.current?.contains(target) ||
        vocalMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setVocalMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [vocalMenuAnchor]);

  useEffect(() => {
    if (!dubMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (dubMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        dubMenuBtnRef.current?.contains(target) ||
        dubMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setDubMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [dubMenuAnchor]);

  useEffect(() => {
    if (!exportMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (exportMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        exportMenuBtnRef.current?.contains(target) ||
        exportMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setExportMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [exportMenuAnchor]);

  useEffect(() => {
    if (!styleMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (styleMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        styleMenuBtnRef.current?.contains(target) ||
        styleMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setStyleMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [styleMenuAnchor]);

  useEffect(() => {
    if (!chromeMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      if (chromeMenuAnchor.pinned) return;
      const target = e.target as Node;
      if (
        chromeMenuBtnRef.current?.contains(target) ||
        chromeMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setChromeMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChromeMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [chromeMenuAnchor]);

  useEffect(() => {
    if (!cueMenuAnchor) return;
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        cueMenuBtnRef.current?.contains(target) ||
        cueMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setCueMenuAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCueMenuAnchor(null);
    };
    window.addEventListener("pointerdown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cueMenuAnchor]);

  const showHeaderTooltip = (id: string, el: HTMLElement) => {
    setMediaMenuAnchor((prev) => (prev?.pinned ? prev : null));
    setVocalMenuAnchor((prev) => (prev?.pinned ? prev : null));
    setDubMenuAnchor((prev) => (prev?.pinned ? prev : null));
    setExportMenuAnchor((prev) => (prev?.pinned ? prev : null));
    setStyleMenuAnchor((prev) => (prev?.pinned ? prev : null));
    setChromeMenuAnchor((prev) => (prev?.pinned ? prev : null));
    const anchor = getAnchorFromElement(el);
    setHoveredHeaderBtn({ id, x: anchor.x, y: anchor.y });
  };

  const hideHeaderTooltip = () => setHoveredHeaderBtn(null);

  const resolveHeaderTooltip = (id: string): ZoomTooltipContent | null => {
    switch (id) {
      case "tab-studio":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "Studio កាត់ត",
          detail: "កែសម្រួលវីដេអូ រលកសំឡេង & Timeline",
          accent: "amber",
          icon: Clapperboard,
        };
      case "tab-clone":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "Voice Cloning (គ្មាន API Key)",
          detail: `Clone សំឡេង ៥–១៥វិនាទី ស្វ័យប្រវត្តិ (${customVoices.length} សំឡេងផ្ទាល់ខ្លួន)`,
          accent: "amber",
          icon: AudioLines,
        };
      case "tab-voices":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "សំឡេង ApsaraVox",
          detail: `ជ្រើសរើស និងចាត់តួអង្គ ${allVoices.length} សំឡេង`,
          accent: "amber",
          icon: Mic,
        };
      case "tab-script":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "តារាងបកប្រែ",
          detail: `${cues.length} ឃ្លាបកប្រែ ចិន → ខ្មែរ`,
          accent: "sky",
          icon: TableProperties,
        };
      case "tab-story":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "វិភាគ & សម្រាយរឿង",
          detail: storyAnalysis
            ? `បានវិភាគសាច់រឿង (${storyAnalysis.refinedCues.length} ឃ្លា · ${storyAnalysis.narrationSegments.length} ផ្នែក)`
            : "វិភាគសាច់រឿង កែឃ្លាឱ្យស៊ីនឹងរឿង & សម្រាយសាច់រឿង",
          accent: "amber",
          icon: BookOpen,
        };
      case "tab-voice-typing":
        return {
          section: "ទំព័រកម្មវិធី",
          title: "Khmer Voice Typing (ជំនួស Gemini STT)",
          detail: isKeylessVoiceTypingProfile(listenModelProfile)
            ? "កំពុងប្រើជំនួស Gemini STT ក្នុង Studio · Dictation + Diarization + វណ្ណយុត្តិខ្មែរ"
            : "សរសេរតាមសំឡេងខ្មែរ, ថត WAV, បំបែកតួអង្គប្រុស/ស្រី និងបញ្ជូនទៅ Timeline",
          accent: "sky",
          icon: FileText,
        };
      case "tab-theater":
        return {
          section: "ទំព័រកម្មវិធី",
          title: `${RESOLUTION_PRESETS[resolutionTier].label} Theater`,
          detail: `ទស្សនាពេញអេក្រង់ ${renderDims.width}×${renderDims.height}`,
          accent: "amber",
          icon: MonitorPlay,
        };
      case "tab-social-downloader":
        return {
          section: "កម្មវិធីទាញយកវីដេអូ",
          title: "Social-Video-Downloader",
          detail: "ទាញយកវីដេអូ TikTok, Douyin, Bilibili, Kuaishou, YouTube & Short Drama គ្មានសញ្ញាទឹក + បញ្ជូនចូល Studio",
          accent: "emerald",
          icon: FolderDown,
        };
      case "cue-inspector":
        return {
          section: "ឃ្លា & សំឡេង",
          title: "កែសម្រួលឃ្លា & សំឡេងតួអង្គ",
          detail: selectedCue
            ? `ឃ្លា #${cues.findIndex((c) => c.id === selectedCue.id) + 1} · ${selectedCue.speakerName} (ចុចដើម្បីបើក)`
            : "ចុចដើម្បីបើកផ្ទាំងកែសម្រួលឃ្លា & សំឡេង",
          accent: "rose",
          icon: SlidersHorizontal,
        };
      case "settings":
        return {
          section: "ការកំណត់ប្រព័ន្ធ",
          title: "Setting · ការកំណត់",
          detail: "កំណត់ម៉ូដែល AI សំឡេង ApsaraVox វីដេអូ & រូបរាង Studio",
          accent: "sky",
          icon: Settings,
        };
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Single-Row Compact Pinned Top Bar: Prominent Pop-Out Logo + Brand + Scrollable Nav & Action Orbs */}
      <header className="sticky top-0 z-[45] h-12 sm:h-[52px] border-b border-white/10 bg-[#0F141E]/95 backdrop-blur-md px-3 md:px-5 flex items-center justify-between gap-2.5 sm:gap-3.5 shrink-0 overflow-visible">
        {/* Brand Wordmark & Prominent Large Pop-Out Apsara 8K Logo */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("studio");
          }}
          className="relative z-50 group font-display tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2.5 sm:gap-3 pr-1"
        >
          <span className="apsara-logo-running-ring apsara-logo-popout relative z-50 flex items-center justify-center w-16 h-16 sm:w-[74px] sm:h-[74px] translate-y-2.5 sm:translate-y-3 group-hover:scale-105 group-hover:translate-y-2 sm:group-hover:translate-y-2.5 shrink-0">
            <span className="relative z-10 w-full h-full rounded-full p-[1.5px] bg-[#0B0E14] ring-1 ring-amber-200/50 overflow-hidden">
              <img
                src={APSARA_LOGO_IMAGE_URL}
                alt="ApsaraDub 8K Logo"
                referrerPolicy="no-referrer"
                className="w-full h-full rounded-full object-cover bg-[#0B0E14]"
              />
            </span>
          </span>
          <span className="flex items-center gap-1.5 sm:gap-2">
            <span className="text-base sm:text-xl font-extrabold tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent">
              ApsaraDub
            </span>
            <span className="px-1.5 py-0.5 rounded bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 text-xs sm:text-sm font-black tracking-wide shadow-[0_0_12px_rgba(245,158,11,0.45)]">
              8K
            </span>
          </span>
        </a>

        <div
          onScroll={() => {
            hideHeaderTooltip();
            setMediaMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setVocalMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setDubMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setExportMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setStyleMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setChromeMenuAnchor((prev) => (prev?.pinned ? prev : null));
            setCueMenuAnchor(null);
          }}
          className="flex-1 min-w-0 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar py-1.5 px-0.5"
        >
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-px h-5 bg-white/10 shrink-0" />

            {/* Workspace Navigation Tabs: 3D Clear Glass Circular Orb Buttons with Running Light Ring */}
            <nav className="flex items-center gap-2 shrink-0" aria-label="ទំព័រកម្មវិធី">
            {(
              [
                [
                  "studio",
                  "Studio កាត់ត",
                  Clapperboard,
                  "",
                  "glass-3d-orb-amber",
                  "text-amber-300",
                  "bg-amber-400",
                ],
                [
                  "clone",
                  "Voice Cloning (គ្មាន API Key)",
                  AudioLines,
                  "running-light-ring-rose",
                  "glass-3d-orb-rose",
                  "text-rose-300",
                  "bg-rose-400",
                ],
                [
                  "voices",
                  "សំឡេង ApsaraVox",
                  Mic,
                  "running-light-ring-emerald",
                  "glass-3d-orb-emerald",
                  "text-emerald-300",
                  "bg-emerald-400",
                ],
                [
                  "script",
                  "តារាងបកប្រែ",
                  TableProperties,
                  "running-light-ring-sky",
                  "glass-3d-orb-sky",
                  "text-sky-300",
                  "bg-sky-400",
                ],
                [
                  "story",
                  "វិភាគ & សម្រាយរឿង",
                  BookOpen,
                  "running-light-ring-amber",
                  "glass-3d-orb-amber",
                  "text-amber-300",
                  "bg-amber-400",
                ],
                [
                  "voice-typing",
                  "Khmer Voice Typing (ជំនួស Gemini STT)",
                  FileText,
                  "running-light-ring-sky",
                  "glass-3d-orb-sky",
                  "text-sky-300",
                  "bg-sky-400",
                ],
                [
                  "theater",
                  `${RESOLUTION_PRESETS[resolutionTier].label} Theater`,
                  MonitorPlay,
                  "running-light-ring-violet",
                  "glass-3d-orb-violet",
                  "text-violet-300",
                  "bg-violet-400",
                ],
                [
                  "social-downloader",
                  "Social-Video-Downloader",
                  FolderDown,
                  "running-light-ring-emerald",
                  "glass-3d-orb-emerald",
                  "text-emerald-300",
                  "bg-emerald-400",
                ],
              ] as Array<
                [
                  WorkspaceTab,
                  string,
                  React.ComponentType<{ className?: string }>,
                  string,
                  string,
                  string,
                  string,
                ]
              >
            ).map(([tab, label, Icon, ringVariant, glassVariant, iconColor, dotColor]) => {
              const isActive = activeTab === tab;
              return (
                <div
                  key={tab}
                  className="relative shrink-0"
                  onMouseEnter={(e) => showHeaderTooltip(`tab-${tab}`, e.currentTarget)}
                  onMouseLeave={hideHeaderTooltip}
                >
                  <div
                    className={`w-8 h-8 sm:w-9 sm:h-9 running-light-ring ${ringVariant} transition-transform duration-150 hover:scale-110 active:scale-95 ${
                      isActive ? "scale-105" : "opacity-90 hover:opacity-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      aria-label={label}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                        isActive ? glassVariant : ""
                      }`}
                    >
                      <Icon
                        className={`relative z-10 w-4 h-4 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)] ${
                          isActive ? iconColor : "text-white/90"
                        }`}
                      />
                    </button>
                  </div>
                  {isActive && (
                    <span
                      className={`pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 z-20 w-2 h-2 rounded-full ${dotColor} border border-[#0F141E] shadow`}
                    />
                  )}
                </div>
              );
            })}
          </nav>
          </div>

          {/* 4 3D Clear Glass Circular Hub Buttons on the Same Row */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Section 1: Single Circular 3D Glass Media Hub Button */}
            <div
              ref={mediaMenuBtnRef}
              onMouseEnter={(e) => openMediaMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseMediaMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleMediaMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(mediaMenuAnchor)}
                  aria-pressed={Boolean(mediaMenuAnchor?.pinned)}
                  aria-label="១. ឯកសារ និងវីដេអូ"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    mediaMenuAnchor ? "glass-3d-orb-amber" : ""
                  }`}
                >
                  {isBatchRunning ||
                  isAutoPipelineRunning ||
                  isBatchSynthesizing ||
                  isAutoRenderingFhd ||
                  isRemovingVocals ? (
                    <Loader2 className="relative z-10 w-4 h-4 animate-spin text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  ) : (
                    <FolderUp className="relative z-10 w-4 h-4 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  )}
                </button>
              </div>
              {batchItems.length > 0 && (
                <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                  {batchItems.length}
                </span>
              )}
            </div>

            {/* Section 2: Single Circular 3D Glass Vocal Removal & Clean BGM Button */}
            <div
              ref={vocalMenuBtnRef}
              onMouseEnter={(e) => openVocalMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseVocalMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-emerald transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleVocalMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(vocalMenuAnchor)}
                  aria-pressed={Boolean(vocalMenuAnchor?.pinned)}
                  aria-label="២. ដកសំឡេង និងភ្លេងសុទ្ធ"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    vocalMenuAnchor || bgmAudioUrl ? "glass-3d-orb-emerald" : ""
                  }`}
                >
                  {isRemovingVocals ? (
                    <Loader2 className="relative z-10 w-4 h-4 animate-spin text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  ) : (
                    <Music className="relative z-10 w-4 h-4 text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  )}
                </button>
              </div>
              {bgmAudioUrl && (
                <span
                  title="ភ្លេងសុទ្ធរួចរាល់"
                  className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0F141E] shadow"
                />
              )}
            </div>

            {/* Section 3: Single Circular 3D Glass AI Translate & ApsaraVox Dubbing Button */}
            <div
              ref={dubMenuBtnRef}
              onMouseEnter={(e) => openDubMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseDubMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-sky transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleDubMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(dubMenuAnchor)}
                  aria-pressed={Boolean(dubMenuAnchor?.pinned)}
                  aria-label="៣. បកប្រែ និងបញ្ចូលសំឡេង ApsaraVox"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    dubMenuAnchor ? "glass-3d-orb-sky" : ""
                  }`}
                >
                  {isAutoPipelineRunning ||
                  isBatchSynthesizing ||
                  isAutoRenderingFhd ||
                  isLiveMicConnecting ? (
                    <Loader2 className="relative z-10 w-4 h-4 animate-spin text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  ) : isLiveMicActive ? (
                    <Radio className="relative z-10 w-4 h-4 text-emerald-300 animate-pulse drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  ) : (
                    <AudioLines className="relative z-10 w-4 h-4 text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  )}
                </button>
              </div>
              {isAutoRenderingFhd ? (
                <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[20px] h-[15px] px-1 rounded-full bg-sky-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                  {autoRenderProgress}%
                </span>
              ) : isLiveMicActive ? (
                <span
                  title="កំពុងស្តាប់ផ្ទាល់ Gemini Live"
                  className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0F141E] shadow"
                />
              ) : cues.some((c) => Boolean(c.dubAudioUrl)) ? (
                <span
                  title="មានសំឡេង ApsaraVox រួចរាល់"
                  className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-2.5 h-2.5 rounded-full bg-sky-400 border-2 border-[#0F141E] shadow"
                />
              ) : null}
            </div>

            {/* Section 4: Single Circular 3D Glass Timeline Arrange & Quick Export Button */}
            <div
              ref={exportMenuBtnRef}
              onMouseEnter={(e) => openExportMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseExportMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-violet transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleExportMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(exportMenuAnchor)}
                  aria-pressed={Boolean(exportMenuAnchor?.pinned)}
                  aria-label="៤. តម្រៀប និងនាំចេញ"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    exportMenuAnchor ? "glass-3d-orb-violet" : ""
                  }`}
                >
                  <Download className="relative z-10 w-4 h-4 text-violet-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                </button>
              </div>
            </div>

            {/* Section 5: App Panel & Button Style Switcher (5 Panel Styles + 5 Button Styles) */}
            <div
              ref={styleMenuBtnRef}
              onMouseEnter={(e) => openStyleMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseStyleMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleStyleMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(styleMenuAnchor)}
                  aria-pressed={Boolean(styleMenuAnchor?.pinned)}
                  aria-label="ជ្រើសរើសស្ទីលផ្ទាំងកម្មវិធី និងប៊ូតុង ៥ ស្ទីល"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    styleMenuAnchor || panelTheme !== "midnight" || buttonStyle !== "orb3d"
                      ? "glass-3d-orb-amber"
                      : ""
                  }`}
                >
                  <Palette className="relative z-10 w-4 h-4 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                </button>
              </div>
            </div>

            {/* Section 6: Cue & Character Voice Inspector Circular Button */}
            <div
              ref={cueMenuBtnRef}
              onMouseEnter={(e) => showHeaderTooltip("cue-inspector", e.currentTarget)}
              onMouseLeave={hideHeaderTooltip}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-rose transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={() => {
                    hideHeaderTooltip();
                    setMediaMenuAnchor(null);
                    setVocalMenuAnchor(null);
                    setDubMenuAnchor(null);
                    setExportMenuAnchor(null);
                    setStyleMenuAnchor(null);
                    setChromeMenuAnchor(null);
                    if (cueMenuAnchor) {
                      setCueMenuAnchor(null);
                    } else if (cueMenuBtnRef.current) {
                      const anchor = getAnchorFromElement(cueMenuBtnRef.current);
                      setCueMenuAnchor({ x: anchor.x, y: anchor.y });
                    }
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={Boolean(cueMenuAnchor)}
                  aria-label="កែសម្រួលឃ្លា និងសំឡេងតួអង្គ"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    cueMenuAnchor ? "glass-3d-orb-rose" : ""
                  }`}
                >
                  <SlidersHorizontal className="relative z-10 w-4 h-4 text-rose-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                </button>
              </div>
              {selectedCue && (
                <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-400 text-slate-950 text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none border border-[#0F141E] shadow">
                  #{Math.max(1, cues.findIndex((c) => c.id === selectedCue.id) + 1)}
                </span>
              )}
            </div>

            {/* Section 7: Setting (SITTING) Button */}
            <div
              onMouseEnter={(e) => showHeaderTooltip("settings", e.currentTarget)}
              onMouseLeave={hideHeaderTooltip}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-sky transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={() => {
                    hideHeaderTooltip();
                    setMediaMenuAnchor(null);
                    setVocalMenuAnchor(null);
                    setDubMenuAnchor(null);
                    setExportMenuAnchor(null);
                    setStyleMenuAnchor(null);
                    setChromeMenuAnchor(null);
                    setCueMenuAnchor(null);
                    setIsSettingsOpen((open) => !open);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={isSettingsOpen}
                  aria-label="Setting · ការកំណត់កម្មវិធី"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center ${
                    isSettingsOpen ? "glass-3d-orb-sky" : ""
                  }`}
                >
                  <Settings className="relative z-10 w-4 h-4 text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                </button>
              </div>
            </div>

            {/* Section 8: AI គូសអក្សរក្នុងរូបភាព & LLM Suite (Hover Pop-Out + Click-1-Pin + Click-2-Close) */}
            <div
              ref={chromeMenuBtnRef}
              onMouseEnter={(e) => openChromeMenuFromEl(e.currentTarget)}
              onMouseLeave={scheduleCloseChromeMenu}
              className="relative shrink-0"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 running-light-ring running-light-ring-emerald transition-transform duration-150 hover:scale-110 active:scale-95">
                <button
                  type="button"
                  onClick={toggleChromeMenuPin}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(chromeMenuAnchor)}
                  aria-pressed={Boolean(chromeMenuAnchor?.pinned)}
                  aria-label="AI គូសអក្សរក្នុងរូបភាព & LLM Suite · បើក Link ក្នុង Google Chrome"
                  className={`relative z-10 w-full h-full glass-3d-orb flex items-center justify-center overflow-hidden p-[1px] ${
                    chromeMenuAnchor ? "glass-3d-orb-emerald" : ""
                  }`}
                >
                  <img
                    src={aiTextLlmLogoImg}
                    alt="AI គូសអក្សរក្នុងរូបភាព & LLM Suite"
                    referrerPolicy="no-referrer"
                    className="relative z-10 w-full h-full rounded-full object-cover scale-[1.24] bg-[#0B1220]"
                  />
                </button>
              </div>
              {chromeMenuAnchor?.pinned && (
                <span
                  title="កំពុងបង្ហាញជាប់រហូត (ចុចម្តងទៀតដើម្បីបិទ)"
                  className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0F141E] shadow"
                />
              )}
            </div>
          </div>
        </div>
      </header>

      <ZoomHoverTooltip
        anchor={hoveredHeaderBtn ? { x: hoveredHeaderBtn.x, y: hoveredHeaderBtn.y } : null}
        content={hoveredHeaderBtn ? resolveHeaderTooltip(hoveredHeaderBtn.id) : null}
      />

      <GlobalButtonDropletOverlay />

      {mediaMenuAnchor && (
        <div
          ref={mediaMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="១. ឯកសារ និងវីដេអូ"
          onMouseEnter={cancelCloseMediaMenu}
          onMouseLeave={scheduleCloseMediaMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 140, Math.max(140, mediaMenuAnchor.x))
                : mediaMenuAnchor.x
            }px`,
            top: `${mediaMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-64 water-droplet-panel water-droplet-amber p-3 space-y-1 animate-tooltip-zoom-out"
        >
          <div className="px-2 py-1 text-[10px] font-medium text-amber-300 border-b border-white/10 flex items-center justify-between">
            <span>១. ឯកសារ &amp; វីដេអូ</span>
            {mediaFile && (
              <span className="text-slate-400 truncate max-w-[120px]">
                {mediaFile.name}
              </span>
            )}
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              if (activeTab !== "studio") setActiveTab("studio");
              videoInputRef.current?.click();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 transition-colors text-left"
          >
            <FileVideo className="w-4 h-4 text-amber-400 shrink-0" />
            <span>ផ្ទុកវីដេអូ / សំឡេងចិន</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              if (activeTab !== "studio") setActiveTab("studio");
              batchVideoInputRef.current?.click();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-amber-500/15 text-xs font-medium text-amber-200 flex items-center gap-2.5 transition-colors text-left"
          >
            <Layers className="w-4 h-4 text-amber-400 shrink-0" />
            <span>ផ្ទុកច្រើន (Batch)</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              setActiveTab("social-downloader");
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 text-xs font-medium text-emerald-200 flex items-center gap-2.5 transition-colors text-left"
          >
            <FolderDown className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Social-Video-Downloader</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              if (activeTab !== "studio") {
                setActiveTab("studio");
              }
              setIsBatchPanelOpen(true);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              {isBatchRunning ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
              ) : (
                <ListVideo className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span>បញ្ជីភាគ</span>
            </span>
            {batchItems.length > 0 && (
              <span className="text-[11px] font-mono-tabular text-amber-300">
                {batchItems.filter((i) => i.status === "done").length}/{batchItems.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMediaMenuAnchor(null);
              srtInputRef.current?.click();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-2.5 transition-colors text-left"
          >
            <Subtitles className="w-4 h-4 text-sky-400 shrink-0" />
            <span>ផ្ទុក SRT / VTT</span>
          </button>

          {(videoUrl ||
            isAutoPipelineRunning ||
            isBatchSynthesizing ||
            isAutoRenderingFhd ||
            isRemovingVocals) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMediaMenuAnchor(null);
                handleCancelAndCloseCurrentVideo();
              }}
              className="w-full px-2.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-xs font-medium text-rose-200 flex items-center gap-2.5 transition-colors text-left"
            >
              <X className="w-4 h-4 text-rose-300 shrink-0" />
              <span>បោះបង់ &amp; បិទវីដេអូ</span>
            </button>
          )}
        </div>
      )}

      {vocalMenuAnchor && (
        <div
          ref={vocalMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="២. ដកសំឡេង និងភ្លេងសុទ្ធ"
          onMouseEnter={cancelCloseVocalMenu}
          onMouseLeave={scheduleCloseVocalMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 150, Math.max(150, vocalMenuAnchor.x))
                : vocalMenuAnchor.x
            }px`,
            top: `${vocalMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-72 water-droplet-panel water-droplet-emerald p-3 space-y-1.5 animate-tooltip-zoom-out"
        >
          <div className="px-1.5 py-1 text-[10px] font-medium text-emerald-300 border-b border-white/10 flex items-center justify-between">
            <span>២. ដកសំឡេង &amp; ភ្លេងសុទ្ធ</span>
            {bgmAudioUrl && (
              <span className="text-[10px] text-emerald-400">ភ្លេងសុទ្ធរួចរាល់</span>
            )}
          </div>

          <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>កម្រិតដកសំឡេង</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["clean", "ស្អាតបំផុត"],
                  ["deep", "ដកខ្លាំង"],
                  ["karaoke", "ភ្លេង & ស្គរ"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={vocalRemovalMode === mode}
                  onClick={() => setVocalRemovalMode(mode)}
                  className={`px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors text-center ${
                    vocalRemovalMode === mode
                      ? "bg-emerald-500/25 border border-emerald-500/50 text-emerald-200"
                      : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoRemoveVocalsOnUpload}
            onClick={() => setAutoRemoveVocalsOnUpload((v) => !v)}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <Wand2
                className={`w-4 h-4 shrink-0 ${
                  autoRemoveVocalsOnUpload ? "text-emerald-400" : "text-slate-400"
                }`}
              />
              <span>ដកស្វ័យប្រវត្តិ</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                autoRemoveVocalsOnUpload
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-white/5 text-slate-400 border border-white/10"
              }`}
            >
              {autoRemoveVocalsOnUpload ? "បើក" : "បិទ"}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={isRemovingVocals}
            onClick={() => {
              setVocalMenuAnchor(null);
              void handleRemoveVocals();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 disabled:opacity-50 text-xs font-medium text-emerald-200 flex items-center gap-2.5 transition-colors text-left"
          >
            {isRemovingVocals ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />
            ) : (
              <Music className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>
              {isRemovingVocals
                ? "កំពុងដកសំឡេងនិយាយ..."
                : "ដកសំឡេងនិយាយ (ទុកតែភ្លេង)"}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!bgmAudioUrl}
            onClick={() => {
              setVocalMenuAnchor(null);
              handleDownloadCleanBgm();
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors text-left ${
              bgmAudioUrl
                ? "hover:bg-emerald-500/15 text-emerald-200"
                : "opacity-45 text-slate-400 cursor-not-allowed"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Download className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>ទាញយកភ្លេង</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">
              {bgmAudioUrl ? "48kHz .WAV" : "មិនទាន់មាន"}
            </span>
          </button>
        </div>
      )}

      {dubMenuAnchor && (
        <div
          ref={dubMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="៣. បកប្រែ និងបញ្ចូលសំឡេង ApsaraVox"
          onMouseEnter={cancelCloseDubMenu}
          onMouseLeave={scheduleCloseDubMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 165, Math.max(165, dubMenuAnchor.x))
                : dubMenuAnchor.x
            }px`,
            top: `${dubMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-80 max-h-[82vh] overflow-y-auto water-droplet-panel water-droplet-sky p-3 space-y-1.5 animate-tooltip-zoom-out"
        >
          <div className="px-1.5 py-1 text-[10px] font-medium text-sky-300 border-b border-white/10 flex items-center justify-between">
            <span>៣. បកប្រែ &amp; បញ្ចូលសំឡេង ApsaraVox</span>
            <span className="text-[10px] font-mono-tabular text-slate-400">
              {cues.length} ឃ្លា
            </span>
          </div>

          {/* 1. ប្រភេទរឿង */}
          <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
              <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>ប្រភេទរឿង</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["palace", "បុរាណ/រាជវាំង"],
                  ["wuxia", "គុននិយម"],
                  ["modern", "សម័យទំនើប"],
                ] as const
              ).map(([genre, label]) => (
                <button
                  key={genre}
                  type="button"
                  role="menuitemradio"
                  aria-checked={dramaGenre === genre}
                  onClick={() => setDramaGenre(genre)}
                  className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                    dramaGenre === genre
                      ? "bg-sky-500/25 border border-sky-500/50 text-sky-200"
                      : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. ម៉ាស៊ីនសំឡេង */}
          <div className="px-1.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
              <AudioLines className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>ម៉ាស៊ីនសំឡេង</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["auto", "ApsaraVox 23"],
                  ["voxcpm2", "VoxCPM2"],
                  ["edge", "Neural ខ្មែរ"],
                ] as const
              ).map(([engine, label]) => (
                <button
                  key={engine}
                  type="button"
                  role="menuitemradio"
                  aria-checked={dubEngine === engine}
                  onClick={() => {
                    setDubEngine(engine);
                    if (engine === "voxcpm2" && !voxCpm2SyncStatus?.connected) {
                      void handleSyncVoxCpm2Repo(false);
                    }
                  }}
                  className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                    dubEngine === engine
                      ? "bg-amber-500/25 border border-amber-500/50 text-amber-200"
                      : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {dubEngine === "voxcpm2" ? (
              <div className="mt-1 p-1.5 rounded-md bg-amber-500/[0.08] border border-amber-500/25 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-medium text-amber-200 truncate">
                    {voxCpm2SyncStatus?.repoSlug || VOXCPM2_KHMER_REPO_SLUG}
                  </span>
                  <button
                    type="button"
                    disabled={isSyncingVoxCpm2}
                    onClick={() => void handleSyncVoxCpm2Repo(true)}
                    className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-[9.5px] font-medium text-amber-100 transition-colors disabled:opacity-60"
                  >
                    <RotateCcw
                      className={`w-2.5 h-2.5 ${isSyncingVoxCpm2 ? "animate-spin" : ""}`}
                    />
                    <span>{isSyncingVoxCpm2 ? "កំពុងទាញ..." : "ទាញកូដ"}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1 text-[9.5px] text-slate-300">
                  <span className="truncate">
                    ភ្ជាប់ស្វ័យប្រវត្តិ · {voxCpm2Model}
                  </span>
                  <span className="shrink-0 font-mono-tabular text-emerald-300">
                    {voxCpm2SyncStatus?.commitSha
                      ? voxCpm2SyncStatus.commitSha.slice(0, 7)
                      : `${voxCpm2SyncStatus?.syncedFiles?.length || 7} files`}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-slate-400 leading-snug">
                ភ្ជាប់សាជាថ្មី · {syncedRepoSlug}
              </p>
            )}
          </div>

          {/* 3. ភ្ជាប់ដ៏ឆ្លាតវៃ (Gemini Live & Transcribe) + ល្បឿន */}
          <div className="px-1.5 py-1.5 rounded-lg bg-sky-500/[0.06] border border-sky-500/25 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-sky-200">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>ភ្ជាប់ដ៏ឆ្លាតវៃ (Gemini Live)</span>
              </span>
              <span className="text-[10px] text-sky-300/80">Auto / Manual</span>
            </div>
            <select
              value={listenModelProfile}
              onChange={(e) =>
                setListenModelProfile(e.target.value as ListenModelProfile)
              }
              aria-label="ជ្រើសម៉ូដែល Gemini Live & Transcribe"
              className="w-full px-2 py-1.5 rounded-md bg-[#0B0E14] border border-white/15 text-[11px] font-medium text-slate-100 focus:outline-none focus:border-sky-400"
            >
              {LISTEN_MODEL_PROFILES.map((prof) => (
                <option key={prof.key} value={prof.key}>
                  {prof.label}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 leading-snug">
              {
                (
                  LISTEN_MODEL_PROFILES.find(
                    (p) => p.key === listenModelProfile
                  ) || LISTEN_MODEL_PROFILES[0]
                ).description
              }
            </p>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["lightning", "⚡ រន្ទះបាញ់"],
                  ["turbo", "Turbo"],
                  ["accurate", "ច្បាស់"],
                ] as const
              ).map(([speed, label]) => (
                <button
                  key={speed}
                  type="button"
                  role="menuitemradio"
                  aria-checked={transcribeSpeed === speed}
                  onClick={() => setTranscribeSpeed(speed)}
                  className={`px-1.5 py-1.5 rounded-md text-[10px] font-medium transition-colors text-center ${
                    transcribeSpeed === speed
                      ? "bg-sky-500/25 border border-sky-500/50 text-sky-200"
                      : "bg-[#0B0E14] border border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. ស្វ័យប្រវត្តិទាំងស្រុង */}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoExtractOnUpload}
            onClick={() => setAutoExtractOnUpload((v) => !v)}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <Zap
                className={`w-4 h-4 shrink-0 ${
                  autoExtractOnUpload ? "text-amber-400" : "text-slate-400"
                }`}
              />
              <span>ស្វ័យប្រវត្តិទាំងស្រុង</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                autoExtractOnUpload
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-white/5 text-slate-400 border border-white/10"
              }`}
            >
              {autoExtractOnUpload ? "បើក" : "បិទ"}
            </span>
          </button>

          {/* 5. Auto Render FHD */}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoRenderFhdOnDub}
            onClick={() => setAutoRenderFhdOnDub((v) => !v)}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <Film
                className={`w-4 h-4 shrink-0 ${
                  autoRenderFhdOnDub ? "text-amber-400" : "text-slate-400"
                }`}
              />
              <span>⚡ Auto Render FHD</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                autoRenderFhdOnDub
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-white/5 text-slate-400 border border-white/10"
              }`}
            >
              {autoRenderFhdOnDub ? "បើក" : "បិទ"}
            </span>
          </button>

          {/* 5b. បិទ/បើក ផ្ទាំង អត្ថបទខ្មែរ (អូស/បន្លាយ) & ហាមបង្កើតសំឡេងរួម */}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={allowKhmerTranslation}
            onClick={() => handleToggleKhmerTranslation()}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              {allowKhmerTranslation ? (
                <Subtitles className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>ផ្ទាំង អត្ថបទខ្មែរ (អូស/បន្លាយ)</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                allowKhmerTranslation
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
              }`}
            >
              {allowKhmerTranslation ? "បើក" : "បិទ · ហាមសំឡេងរួម"}
            </span>
          </button>

          {/* 6. ស្តាប់ & បំបែកឃ្លា (File + Live Mic) */}
          <button
            type="button"
            role="menuitem"
            disabled={
              isAutoPipelineRunning ||
              isBatchSynthesizing ||
              isAutoRenderingFhd ||
              isBatchRunning
            }
            onClick={() => {
              setDubMenuAnchor(null);
              void handleAutoTranscribeAndTranslate();
            }}
            className="w-full px-2.5 py-2 rounded-lg disabled:opacity-50 text-xs font-medium flex items-center justify-between gap-2 transition-colors text-left hover:bg-sky-500/15 text-sky-200"
          >
            <span className="flex items-center gap-2.5">
              {isAutoPipelineRunning ? (
                <Loader2 className="w-4 h-4 animate-spin text-sky-300 shrink-0" />
              ) : (
                <Languages className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              <span>
                {isAutoPipelineRunning
                  ? "⚡ កំពុងស្តាប់ & បំបែកឃ្លា..."
                  : mediaAnalysis || mediaFile || videoUrl
                  ? "⚡ ស្តាប់ & បំបែកឃ្លា (វីដេអូ)"
                  : "⚡ បកប្រែចិន → ខ្មែរ"}
              </span>
            </span>
            <span className="text-[10px] text-sky-300/90 shrink-0">
              {
                (
                  LISTEN_MODEL_PROFILES.find(
                    (p) => p.key === listenModelProfile
                  ) || LISTEN_MODEL_PROFILES[0]
                ).shortLabel
              }
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setDubMenuAnchor(null);
              void handleToggleLiveMic();
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors text-left ${
              isLiveMicActive
                ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-200"
                : "hover:bg-emerald-500/15 text-emerald-200"
            }`}
          >
            <span className="flex items-center gap-2.5">
              {isLiveMicConnecting ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />
              ) : isLiveMicActive ? (
                <Square className="w-3.5 h-3.5 fill-current text-rose-400 shrink-0" />
              ) : (
                <Mic className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span>
                {isLiveMicConnecting
                  ? isKeylessVoiceTypingProfile(listenModelProfile)
                    ? "កំពុងភ្ជាប់ Voice Typing Mic..."
                    : "កំពុងភ្ជាប់ Gemini Live..."
                  : isLiveMicActive
                  ? "បញ្ឈប់ស្តាប់ផ្ទាល់ Mic"
                  : isKeylessVoiceTypingProfile(listenModelProfile)
                  ? "ស្តាប់ផ្ទាល់ Mic (Voice Typing)"
                  : "ស្តាប់ផ្ទាល់ Mic (Gemini Live)"}
              </span>
            </span>
            <span className="text-[10px] text-emerald-300/90 shrink-0">
              {isLiveMicActive
                ? `${liveCapturedCount} ឃ្លា`
                : isKeylessVoiceTypingProfile(listenModelProfile)
                ? "Voice STT"
                : "Live 16kHz"}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setDubMenuAnchor(null);
              setActiveTab("story");
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-amber-500/15 text-xs font-medium text-amber-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <span>វិភាគសាច់រឿង &amp; សម្រាយន័យ</span>
            </span>
            <span className="text-[10px] text-amber-300/90 shrink-0">
              {storyAnalysis ? "រួចរាល់" : "AI"}
            </span>
          </button>

          {/* 7. បង្កើតសំឡេង ApsaraVox */}
          <button
            type="button"
            role="menuitem"
            disabled={
              !allowKhmerTranslation ||
              isBatchSynthesizing ||
              isAutoRenderingFhd ||
              isAutoPipelineRunning ||
              isBatchRunning ||
              cues.length === 0
            }
            title={
              allowKhmerTranslation
                ? "បង្កើតសំឡេង ApsaraVox ទាំងអស់"
                : "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមសំឡេងរួម) — ជួរតួអង្គផ្សេងៗនឹងបកប្រែ និងបង្កើតសំឡេងដោយស្វ័យប្រវត្តិ"
            }
            onClick={() => {
              setDubMenuAnchor(null);
              void handleBatchSynthesize();
            }}
            className={`w-full px-2.5 py-2 rounded-lg disabled:opacity-50 text-xs font-semibold flex items-center justify-between gap-2 transition-colors text-left ${
              !allowKhmerTranslation
                ? "bg-rose-500/15 border border-rose-500/35 text-rose-200 cursor-not-allowed"
                : "bg-amber-500 hover:bg-amber-400 text-slate-950"
            }`}
          >
            <span className="flex items-center gap-2.5">
              {!allowKhmerTranslation ? (
                <Lock className="w-4 h-4 text-rose-300 shrink-0" />
              ) : isBatchSynthesizing || isAutoRenderingFhd ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 shrink-0" />
              )}
              <span>
                {!allowKhmerTranslation
                  ? "ហាមបង្កើតសំឡេងរួម (កំពុងបិទ)"
                  : isAutoRenderingFhd
                  ? `កំពុង Render FHD (${autoRenderProgress}%)`
                  : isBatchSynthesizing
                  ? "⚡ កំពុងបង្កើតសំឡេង..."
                  : "⚡ បង្កើតសំឡេង ApsaraVox"}
              </span>
            </span>
            <span className="text-[10px] font-mono-tabular opacity-80">
              {cues.length} ឃ្លា
            </span>
          </button>
        </div>
      )}

      {exportMenuAnchor && (
        <div
          ref={exportMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="៤. តម្រៀប និងនាំចេញ"
          onMouseEnter={cancelCloseExportMenu}
          onMouseLeave={scheduleCloseExportMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 150, Math.max(150, exportMenuAnchor.x))
                : exportMenuAnchor.x
            }px`,
            top: `${exportMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-72 water-droplet-panel water-droplet-violet p-3 space-y-1.5 animate-tooltip-zoom-out"
        >
          <div className="px-1.5 py-1 text-[10px] font-medium text-violet-300 border-b border-white/10 flex items-center justify-between">
            <span>៤. តម្រៀប &amp; នាំចេញ</span>
            <span className="text-[10px] font-mono-tabular text-slate-400">
              {RESOLUTION_PRESETS[resolutionTier].label}
            </span>
          </div>

          <button
            type="button"
            role="menuitem"
            disabled={cues.length === 0}
            onClick={() => {
              setExportMenuAnchor(null);
              handleSmartAutoArrange();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-sky-500/15 disabled:opacity-50 text-xs font-medium text-sky-200 flex items-center gap-2.5 transition-colors text-left"
          >
            <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
            <span>តម្រៀបកុំឱ្យជាន់</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={cues.length === 0}
            onClick={() => {
              setExportMenuAnchor(null);
              handleDownloadCurrentSrt();
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 disabled:opacity-50 text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <FileText className="w-4 h-4 text-slate-300 shrink-0" />
              <span>នាំចេញ SRT</span>
            </span>
            <span className="text-[10px] text-slate-400">
              {showBilingual ? "ចិន + ខ្មែរ" : "តែខ្មែរ"}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuAnchor(null);
              setIsDownloadFolderModalOpen(true);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-amber-500/15 text-xs font-medium text-amber-200 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate">ជ្រើស Folder រក្សាទុក</span>
            </span>
            <span className="text-[10px] text-slate-400 truncate max-w-[105px]">
              {downloadFolderLabel}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setExportMenuAnchor(null);
              setIsExportOpen(true);
            }}
            className="w-full px-2.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 flex items-center justify-between gap-2 transition-colors text-left"
          >
            <span className="flex items-center gap-2.5">
              <Download className="w-4 h-4 shrink-0" />
              <span>នាំចេញ MP4</span>
            </span>
            <span className="text-[10px] font-mono-tabular opacity-80">
              {renderDims.width}×{renderDims.height}
            </span>
          </button>
        </div>
      )}

      {styleMenuAnchor && (
        <div
          ref={styleMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="ស្ទីលផ្ទាំងកម្មវិធី និងប៊ូតុង ៥ ស្ទីល"
          onMouseEnter={cancelCloseStyleMenu}
          onMouseLeave={scheduleCloseStyleMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 175, Math.max(175, styleMenuAnchor.x))
                : styleMenuAnchor.x
            }px`,
            top: `${styleMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-80 water-droplet-panel water-droplet-amber p-3.5 space-y-3 animate-tooltip-zoom-out"
        >
          <div className="px-1 pb-1.5 text-xs font-semibold text-amber-300 border-b border-white/10 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" />
              <span>ស្ទីលផ្ទាំង &amp; ប៊ូតុង (៥ ស្ទីល)</span>
            </span>
            {(panelTheme !== "midnight" || buttonStyle !== "orb3d") && (
              <button
                type="button"
                onClick={() => {
                  setPanelTheme("midnight");
                  setButtonStyle("orb3d");
                }}
                className="text-[10px] text-slate-300 hover:text-amber-200 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>កំណត់ដើម</span>
              </button>
            )}
          </div>

          {/* 5 App Panel Styles */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-300 px-1">
              ស្ទីលផ្ទាំងកម្មវិធី (៥ ស្ទីល)
            </div>
            <div className="space-y-1">
              {PANEL_THEME_OPTIONS.map((opt) => {
                const active = panelTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => setPanelTheme(opt.id)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-all ${
                      active
                        ? "bg-amber-500/20 border-amber-400/70 text-amber-200 font-semibold"
                        : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-md border border-white/30 shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: opt.bgPreview }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: opt.accentPreview }}
                        />
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5 Button Styles */}
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <div className="text-[11px] font-medium text-slate-300 px-1">
              ស្ទីលប៊ូតុង (៥ ស្ទីល)
            </div>
            <div className="space-y-1">
              {BUTTON_STYLE_OPTIONS.map((opt) => {
                const active = buttonStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => setButtonStyle(opt.id)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-all ${
                      active
                        ? "bg-sky-500/20 border-sky-400/70 text-sky-200 font-semibold"
                        : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`w-4 h-4 shrink-0 ${opt.previewClass}`} />
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {chromeMenuAnchor && (
        <div
          ref={chromeMenuPopoverRef}
          role="menu"
          data-droplet-menu="true"
          aria-label="AI គូសអក្សរក្នុងរូបភាព & LLM Suite"
          onMouseEnter={cancelCloseChromeMenu}
          onMouseLeave={scheduleCloseChromeMenu}
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 175, Math.max(175, chromeMenuAnchor.x))
                : chromeMenuAnchor.x
            }px`,
            top: `${chromeMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-80 water-droplet-panel water-droplet-emerald p-3.5 space-y-2.5 animate-tooltip-zoom-out"
        >
          <div className="px-1 pb-2 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-full overflow-hidden border border-emerald-400/50 shrink-0">
                <img
                  src={aiTextLlmLogoImg}
                  alt="AI គូសអក្សរក្នុងរូបភាព & LLM Suite"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-[1.24] bg-[#0B1220]"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-emerald-200 truncate">
                  AI គូសអក្សរក្នុងរូបភាព &amp; LLM Suite
                </div>
                <div className="text-[10px] text-slate-400">
                  {chromeMenuAnchor.pinned
                    ? "បង្ហាញជាប់រហូត · ចុចប៊ូតុងម្តងទៀតដើម្បីបិទ"
                    : "ចុចប៊ូតុងម្តងដើម្បីទុកផ្ទាំងជាប់រហូត"}
                </div>
              </div>
            </div>
            {chromeMenuAnchor.pinned && (
              <button
                type="button"
                onClick={() => {
                  chromeMenuSuppressHoverRef.current = false;
                  setChromeMenuAnchor(null);
                }}
                aria-label="បិទផ្ទាំង AI គូសអក្សរក្នុងរូបភាព & LLM Suite"
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-200 px-1">
            ភ្ជាប់ទៅកាន់កម្មវិធី AI គូសអក្សរក្នុងរូបភាព និង LLM Suite ក្នុង Google Chrome លើកុំព្យូទ័រដោយស្វ័យប្រវត្តិ។
          </p>

          <div className="px-2.5 py-2 rounded-lg bg-[#0B0E14]/90 border border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-tabular text-sky-300 truncate select-all">
              {CHROME_GEMINI_SHARE_URL}
            </span>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  void navigator.clipboard.writeText(CHROME_GEMINI_SHARE_URL);
                  setChromeLinkCopied(true);
                  window.setTimeout(() => setChromeLinkCopied(false), 1800);
                }
              }}
              className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-medium text-slate-200 flex items-center gap-1 shrink-0 transition-colors"
            >
              {chromeLinkCopied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">បានចម្លង</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-slate-300" />
                  <span>ចម្លង</span>
                </>
              )}
            </button>
          </div>

          <a
            href={CHROME_GEMINI_SHARE_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              setStatusNotice({
                type: "success",
                message: `កំពុងបើក AI គូសអក្សរក្នុងរូបភាព & LLM Suite (${CHROME_GEMINI_SHARE_URL}) ក្នុង Google Chrome...`,
              });
            }}
            className="w-full px-3 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-500/20"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span>បើកក្នុង Google Chrome ដោយស្វ័យប្រវត្តិ</span>
          </a>
        </div>
      )}

      {cueMenuAnchor && (
        <div
          ref={cueMenuPopoverRef}
          role="dialog"
          data-droplet-menu="true"
          aria-label="កែសម្រួលឃ្លា និងសំឡេងតួអង្គ"
          style={{
            left: `${
              typeof window !== "undefined"
                ? Math.min(window.innerWidth - 220, Math.max(220, cueMenuAnchor.x))
                : cueMenuAnchor.x
            }px`,
            top: `${cueMenuAnchor.y + 4}px`,
          }}
          className="fixed z-[125] w-[420px] max-w-[calc(100vw-1.5rem)] max-h-[82vh] flex flex-col water-droplet-panel water-droplet-rose animate-tooltip-zoom-out"
        >
          <div className="overflow-hidden rounded-[25px_25px_36px_36px] flex flex-col max-h-[82vh] relative z-[2]">
            <CueInspector
              cue={selectedCue}
              characters={characters}
              voices={allVoices}
              onUpdateCue={handleUpdateCue}
              onRetranslateCue={handleRetranslateCue}
              onSynthesizeCue={handleSynthesizeCueById}
              onStretchCueToDub={handleStretchCueToDub}
              onDeleteCue={handleDeleteCue}
              isTranslatingCueId={translatingCueId}
              allowKhmerTranslation={allowKhmerTranslation}
              onClose={() => setCueMenuAnchor(null)}
            />
          </div>
        </div>
      )}

      {/* Synchronized Clean BGM Audio Element */}
      <audio ref={bgmAudioRef} src={bgmAudioUrl ?? undefined} className="hidden" />

      {/* Hidden File Inputs */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleVideoFileUpload(file);
          e.target.value = "";
        }}
      />
      <input
        ref={batchVideoInputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddBatchFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />
      <input
        ref={bgmInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleVideoFileUpload(file, { skipAutoExtract: true }).then(() =>
              handleRemoveVocals(file)
            );
          }
          e.target.value = "";
        }}
      />
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void file.text().then((txt) => handleImportSrtText(txt));
          }
          e.target.value = "";
        }}
      />

      {/* Main Content View */}
      {activeTab === "studio" && (
        <main
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const files = e.dataTransfer.files;
            if (!files || files.length === 0) return;
            if (files.length === 1) {
              void handleVideoFileUpload(files[0]);
            } else {
              handleAddBatchFiles(files);
            }
          }}
          className="flex-1 w-full px-2 sm:px-3 md:px-4 pt-6 pb-4 space-y-4"
        >

          {/* Status / Error Notice (hidden during full-frame Listening, ApsaraVox Synthesis, and Render overlays) */}
          {statusNotice &&
            !listenOverlayState?.active &&
            !isAutoPipelineRunning &&
            !isBatchSynthesizing &&
            !isAutoRenderingFhd && (
              <div
                className={`px-4 py-2 rounded-lg border text-xs ${
                  statusNotice.type === "error"
                    ? "bg-rose-500/10 border-rose-500/40 text-rose-300"
                    : statusNotice.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                    : "bg-amber-500/10 border-amber-500/40 text-amber-200"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{statusNotice.message}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isRemovingVocals ? (
                      <button
                        type="button"
                        onClick={handleCancelAndCloseCurrentVideo}
                        className="px-2 py-0.5 rounded border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs flex items-center gap-1 whitespace-nowrap"
                        title="បោះបង់ដំណើរការ និងបិទវីដេអូនេះភ្លាមៗ"
                      >
                        <X className="w-3 h-3" />
                        <span>បោះបង់</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStatusNotice(null)}
                        className="text-slate-400 hover:text-white text-xs shrink-0"
                      >
                        បិទ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

          {/* Video Stage (+ Optional Resizable Batch Queue Column when Open) */}
          <div
            ref={studioSplitContainerRef}
            className={
              isBatchPanelOpen
                ? "flex flex-col lg:flex-row lg:items-start gap-4 lg:gap-0"
                : "w-full"
            }
          >
            <div
              style={
                isBatchPanelOpen
                  ? ({ "--stage-pane-w": `${videoPanelPct}%` } as React.CSSProperties)
                  : undefined
              }
              className={
                isBatchPanelOpen
                  ? "w-full lg:w-[var(--stage-pane-w)] shrink-0 min-w-0"
                  : "w-full min-w-0"
              }
            >
              <Stage1080Player
                videoRef={videoRef}
                videoUrl={videoUrl}
                sampleSlides={SAMPLE_SCENE_SLIDES}
                currentTime={currentTime}
                playbackClock={playbackClock}
                duration={duration}
                isPlaying={isPlaying}
                cues={cues}
                showSubtitles={showSubtitles}
                showBilingual={showBilingual}
                subtitleTransform={subtitleTransform}
                subtitleBg={subtitleBg}
                subtitleStyle={subtitleStyle}
                waveformPeaks={waveformPeaks}
                peaksPerSec={peaksPerSec}
                originalVolume={originalVolume}
                dubVolume={dubVolume}
                autoDucking={autoDucking}
                playbackSpeed={playbackSpeed}
                isTheater={false}
                hasCleanBgm={Boolean(bgmAudioUrl)}
                useBgmOnly={useBgmOnly}
                platformFormat={platformFormat}
                resolutionTier={resolutionTier}
                videoFitMode={videoFitMode}
                sourceVideoSize={sourceVideoSize}
                onChangePlatformFormat={setPlatformFormat}
                onChangeResolutionTier={setResolutionTier}
                onChangeVideoFitMode={setVideoFitMode}
                onVideoLoadedMetadata={handleStudioVideoLoadedMetadata}
                onTogglePlay={handleTogglePlay}
                onSeek={handleSeek}
                onPrevCue={handlePrevCue}
                onNextCue={handleNextCue}
                onToggleSubtitles={handleToggleSubtitles}
                onToggleBilingual={handleToggleBilingual}
                onChangeSubtitleTransform={setSubtitleTransform}
                onChangeSubtitleBg={setSubtitleBg}
                onToggleSubtitleStyle={handleToggleSubtitleStyle}
                onChangeOriginalVolume={setOriginalVolume}
                onChangeDubVolume={setDubVolume}
                onToggleAutoDucking={handleToggleAutoDucking}
                onChangePlaybackSpeed={setPlaybackSpeed}
                onToggleTheater={handleEnterTheater}
                onToggleUseBgmOnly={setUseBgmOnly}
                onDownloadCleanBgm={handleDownloadCleanBgm}
                logoConfig={logoConfig}
                onChangeLogoConfig={setLogoConfig}
                adBannerConfig={adBannerConfig}
                onChangeAdBannerConfig={setAdBannerConfig}
                textMaskConfig={textMaskConfig}
                onChangeTextMaskConfig={setTextMaskConfig}
                titleOverlayConfig={titleOverlayConfig}
                onChangeTitleOverlayConfig={setTitleOverlayConfig}
                videoFilename={mediaFile?.name ?? null}
                listenOverlayState={listenOverlayState}
                onCancelListen={handleCancelListenOverlay}
                liveMonitorAudio={liveMonitorAudio}
                onToggleLiveMonitorAudio={handleToggleLiveMonitorAudio}
                onFlushLiveUtterance={handleFlushLiveUtterance}
              />
            </div>

            {isBatchPanelOpen && (
              <>
                {/* Draggable Left <-> Right Split Handle */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="អូសប្តូរទំហំផ្ទាំងមើលវីដេអូ"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setIsResizingStageSplit(true);
                  }}
                  onDoubleClick={() => {
                    hasManualSplitRef.current = false;
                    setVideoPanelPct(getSmartSplitPct(timelineDockPlacement));
                  }}
                  title="ចាប់អូសពីឆ្វេងទៅស្តាំ ឬពីស្តាំទៅឆ្វេង ដើម្បីកែទំហំផ្ទាំងមើលវីដេអូ (ចុចពីរដងដើម្បីកំណត់ស្តង់ដា)"
                  className="hidden lg:flex w-4 self-stretch cursor-col-resize items-center justify-center relative group select-none shrink-0"
                >
                  <div
                    className={`w-0.5 h-full transition-colors ${
                      isResizingStageSplit
                        ? "bg-amber-400"
                        : "bg-white/10 group-hover:bg-amber-400/70"
                    }`}
                  />
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-12 rounded-full border flex flex-col items-center justify-center gap-1 transition-colors ${
                      isResizingStageSplit
                        ? "bg-amber-500 border-amber-300"
                        : "bg-[#1A2130] border-white/20 group-hover:border-amber-400"
                    }`}
                  >
                    <span className="w-1 h-1 rounded-full bg-white/70" />
                    <span className="w-1 h-1 rounded-full bg-white/70" />
                    <span className="w-1 h-1 rounded-full bg-white/70" />
                  </div>
                  {isResizingStageSplit && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap shadow z-30 pointer-events-none">
                      {Math.round(videoPanelPct)}% · {Math.round(100 - videoPanelPct)}%
                    </div>
                  )}
                </div>

                <div
                  ref={batchColumnRef}
                  className="w-full lg:flex-1 lg:min-w-[300px] flex flex-col gap-3 min-w-0"
                >
                  <BatchQueuePanel
                    items={batchItems}
                    activeItemId={activeBatchId}
                    isRunning={isBatchRunning}
                    autoStartOnAdd={batchAutoStart}
                    autoRemoveVocals={batchAutoRemoveVocals}
                    autoRenderFhd={batchAutoRenderFhd}
                    autoCleanupAfterDownload={autoCleanupAfterDownload}
                    onToggleAutoStartOnAdd={setBatchAutoStart}
                    onToggleAutoRemoveVocals={setBatchAutoRemoveVocals}
                    onToggleAutoRenderFhd={setBatchAutoRenderFhd}
                    onToggleAutoCleanupAfterDownload={setAutoCleanupAfterDownload}
                    onAddFiles={handleAddBatchFiles}
                    onStartBatch={() => void runBatchQueue()}
                    onStopBatch={handleStopBatch}
                    onSelectItem={(id) => {
                      const found = batchItemsRef.current.find((it) => it.id === id);
                      if (found) loadBatchItemOntoStage(found);
                    }}
                    onRetryItem={handleRetryBatchItem}
                    onRemoveItem={handleRemoveBatchItem}
                    onClearCompleted={handleClearCompletedBatch}
                    onExportItemMp4={handleExportBatchItemMp4}
                    onDownloadItemSrt={handleDownloadBatchItemSrt}
                    compactBelowTimeline={timelineDockPlacement === "below-batch"}
                    downloadFolderLabel={downloadFolderLabel}
                    onOpenDownloadFolderModal={() => setIsDownloadFolderModalOpen(true)}
                  />

                  {/* Drop Zone directly below BatchQueuePanel while dragging timeline */}
                  {timelinePanelDrag && (
                    <div
                      ref={belowBatchDropZoneRef}
                      className={`rounded-xl border-2 border-dashed px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5 transition-all ${
                        timelinePanelDrag.hoverTarget === "below-batch"
                          ? "border-amber-400 bg-amber-500/20 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.3)] scale-[1.01]"
                          : "border-emerald-400/55 bg-emerald-500/10 text-emerald-200"
                      }`}
                    >
                      <PanelRight className="w-5 h-5" />
                      <div className="text-xs font-semibold">
                        ទម្លាក់នៅទីនេះ · ដាក់ខាងក្រោម បញ្ជីវីដេអូភាគ (Batch)
                      </div>
                      <div className="text-[10.5px] opacity-85">
                        បត់បែនទំហំឆ្លាតវៃជាប់ខាងស្តាំក្បែរផ្ទាំងវីដេអូ
                      </div>
                    </div>
                  )}

                  {/* Docked Timeline directly underneath BatchQueuePanel */}
                  {timelineDockPlacement === "below-batch" && (
                    <DragStretchTimeline
                      cues={cues}
                      characters={characters}
                      voices={allVoices}
                      selectedCueId={selectedCueId}
                      currentTime={currentTime}
                      playbackClock={playbackClock}
                      duration={duration}
                      waveformPeaks={waveformPeaks}
                      peaksPerSec={peaksPerSec}
                      antiOverlapEnabled={antiOverlapEnabled}
                      allowKhmerTranslation={allowKhmerTranslation}
                      onToggleAntiOverlap={handleToggleAntiOverlap}
                      onToggleKhmerTranslation={handleToggleKhmerTranslationBtn}
                      onSmartAutoArrange={handleSmartAutoArrange}
                      onSelectCue={setSelectedCueId}
                      onUpdateCueTiming={handleUpdateCueTiming}
                      onStretchCueToDub={handleStretchCueToDub}
                      onSeek={handleSeek}
                      onAddCueAtPlayhead={handleAddCueAtPlayhead}
                      onSplitCueAtPlayhead={handleSplitCueAtPlayhead}
                      autoProcessingLaneKey={autoProcessingLaneKey}
                      onAutoProcessCharacterLane={handleAutoProcessCharacterLane}
                      dockPlacement="below-batch"
                      autoOpenSignal={timelineAutoOpenSignal}
                      isPanelDragging={Boolean(timelinePanelDrag)}
                      onStartPanelDrag={handleStartTimelinePanelDrag}
                      onToggleDockPlacement={handleToggleTimelineDockPlacement}
                    />
                  )}
                </div>
              </>
            )}
          </div>

          {/* Drop Zone at full-width bottom while dragging timeline */}
          {timelinePanelDrag && (
            <div
              ref={bottomDropZoneRef}
              className={`rounded-xl border-2 border-dashed px-4 py-4 flex items-center justify-center gap-2 text-center transition-all ${
                timelinePanelDrag.hoverTarget === "bottom"
                  ? "border-sky-400 bg-sky-500/20 text-sky-100 shadow-[0_0_24px_rgba(56,189,248,0.3)] scale-[1.005]"
                  : "border-white/25 bg-white/[0.03] text-slate-300"
              }`}
            >
              <PanelBottom className="w-4 h-4" />
              <span className="text-xs font-semibold">
                ទម្លាក់នៅទីនេះ · ដាក់ពេញទទឹងខាងក្រោម
              </span>
            </div>
          )}

          {/* Full-Width Drag & Stretch Waveform Timeline when docked at bottom */}
          {timelineDockPlacement === "bottom" && (
            <DragStretchTimeline
              cues={cues}
              characters={characters}
              voices={allVoices}
              selectedCueId={selectedCueId}
              currentTime={currentTime}
              playbackClock={playbackClock}
              duration={duration}
              waveformPeaks={waveformPeaks}
              peaksPerSec={peaksPerSec}
              antiOverlapEnabled={antiOverlapEnabled}
              allowKhmerTranslation={allowKhmerTranslation}
              onToggleAntiOverlap={handleToggleAntiOverlap}
              onToggleKhmerTranslation={handleToggleKhmerTranslationBtn}
              onSmartAutoArrange={handleSmartAutoArrange}
              onSelectCue={setSelectedCueId}
              onUpdateCueTiming={handleUpdateCueTiming}
              onStretchCueToDub={handleStretchCueToDub}
              onSeek={handleSeek}
              onAddCueAtPlayhead={handleAddCueAtPlayhead}
              onSplitCueAtPlayhead={handleSplitCueAtPlayhead}
              autoProcessingLaneKey={autoProcessingLaneKey}
              onAutoProcessCharacterLane={handleAutoProcessCharacterLane}
              dockPlacement="bottom"
              autoOpenSignal={timelineAutoOpenSignal}
              isPanelDragging={Boolean(timelinePanelDrag)}
              onStartPanelDrag={handleStartTimelinePanelDrag}
              onToggleDockPlacement={handleToggleTimelineDockPlacement}
            />
          )}

          {/* Floating Drag Ghost Preview */}
          {timelinePanelDrag && (
            <div
              style={{
                left: `${timelinePanelDrag.curX}px`,
                top: `${timelinePanelDrag.curY}px`,
              }}
              className="fixed z-[160] -translate-x-1/2 -translate-y-1/2 pointer-events-none px-3.5 py-2 rounded-xl bg-[#0F141E]/95 border border-amber-400/80 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-md flex items-center gap-2.5 text-xs text-white"
            >
              <GripVertical className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-semibold whitespace-nowrap">
                តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ
              </span>
              {timelinePanelDrag.hoverTarget === "below-batch" ? (
                <span className="px-2 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[10px] font-semibold text-amber-200 whitespace-nowrap">
                  → ខាងក្រោម Batch
                </span>
              ) : timelinePanelDrag.hoverTarget === "bottom" ? (
                <span className="px-2 py-0.5 rounded bg-sky-500/25 border border-sky-400/50 text-[10px] font-semibold text-sky-200 whitespace-nowrap">
                  → ពេញទទឹងខាងក្រោម
                </span>
              ) : null}
            </div>
          )}
        </main>
      )}

      {activeTab === "clone" && (
        <VoiceCloningDashboard
          customVoices={customVoices}
          characters={characters}
          onCustomVoiceCreated={(newVoice) =>
            setCustomVoices((prev) => [newVoice, ...prev.filter((v) => v.id !== newVoice.id)])
          }
          onCustomVoiceDeleted={(deletedId) =>
            setCustomVoices((prev) => prev.filter((v) => v.id !== deletedId))
          }
          onAssignVoiceToCharacter={handleAssignVoiceToCharacter}
          onJumpToStudio={() => setActiveTab("studio")}
          voxCpm2SyncStatus={voxCpm2SyncStatus}
          voxCpm2Model={voxCpm2Model}
          voxCpm2LocalUrl={voxCpm2LocalUrl}
          onResyncVoxCpm2={() => handleSyncVoxCpm2Repo(true)}
        />
      )}

      {activeTab === "voices" && (
        <VoiceCastingPanel
          characters={characters}
          voices={allVoices}
          syncedRepoSlug={syncedRepoSlug}
          syncedAt={syncedRepoAt}
          onManifestSynced={applySyncedManifestData}
          onAssignVoiceToCharacter={handleAssignVoiceToCharacter}
          onAddCharacter={handleAddCharacter}
        />
      )}

      {activeTab === "script" && (
        <ScriptTableView
          cues={cues}
          characters={characters}
          voices={allVoices}
          isBatchTranslating={isAutoPipelineRunning || isScriptLangTranslating}
          isBatchSynthesizing={isBatchSynthesizing || isAutoRenderingFhd}
          allowKhmerTranslation={allowKhmerTranslation}
          onUpdateCue={handleUpdateCue}
          onSelectCueInStudio={(id, startSec) => {
            setSelectedCueId(id);
            handleSeek(startSec);
            setActiveTab("studio");
          }}
          onBatchTranslate={() => void handleAutoTranscribeAndTranslate()}
          onTranslateToLanguage={(lang) =>
            void handleBatchTranslateScriptLanguage(lang)
          }
          onBatchSynthesize={() => void handleBatchSynthesize()}
          onImportSrtText={handleImportSrtText}
          onAddCue={handleAddCueAtPlayhead}
          onOpenVoiceTyping={() => setActiveTab("voice-typing")}
        />
      )}

      {activeTab === "story" && (
        <StoryAnalysisPanel
          cues={cues}
          voices={allVoices}
          dramaGenre={dramaGenre}
          dubEngine={dubEngine}
          videoUrl={videoUrl}
          mediaTitle={mediaFile?.name || ""}
          duration={duration}
          analysis={storyAnalysis}
          extraNotes={storyExtraNotes}
          isAnalyzing={isAnalyzingStory}
          analysisError={storyAnalysisError}
          onChangeDramaGenre={setDramaGenre}
          onChangeExtraNotes={setStoryExtraNotes}
          onChangeAnalysis={setStoryAnalysis}
          onRunAnalysis={(includeFrames) => void handleRunStoryAnalysis(includeFrames)}
          onApplyRefinedCues={handleApplyStoryRefinedCues}
          onSendNarrationToTimeline={handleSendNarrationToTimeline}
        />
      )}

      {activeTab === "voice-typing" && (
        <main className="flex-1 w-full px-2 sm:px-3 md:px-4 pt-6 pb-5">
          <KhmerVoiceTypingView
            activeListenProfile={listenModelProfile}
            onSelectListenProfile={(prof) => {
              setListenModelProfile(prof);
              setStatusNotice({
                type: "success",
                message: isKeylessVoiceTypingProfile(prof)
                  ? "បានបើក Khmer Voice Typing / Keyless Whisper STT ជំនួស Gemini STT ក្នុង Studio រួចរាល់!"
                  : "បានប្តូរម៉ូដែលស្តាប់ទៅ Gemini Smart Auto វិញ។",
              });
            }}
            selectedCueLabel={
              selectedCue
                ? `ឃ្លា #${cues.findIndex((c) => c.id === selectedCue.id) + 1}`
                : null
            }
            scriptCueCount={cues.length}
            hasStudioMedia={Boolean(mediaFile || videoUrl)}
            studioMediaName={mediaFile?.name || (videoUrl ? "Studio Video" : "")}
            onGetStudioMediaFile={async () => {
              if (mediaFileRef.current) return mediaFileRef.current;
              if (currentVideoUrlRef.current) {
                try {
                  const resp = await fetch(currentVideoUrlRef.current);
                  if (!resp.ok) return null;
                  const blob = await resp.blob();
                  if (!blob || blob.size < 128) return null;
                  return new File([blob], "studio-video.mp4", {
                    type: blob.type || "video/mp4",
                  });
                } catch {
                  return null;
                }
              }
              return null;
            }}
            onOpenScriptTable={() => setActiveTab("script")}
            onAutoCaptureToScriptTable={(payload: AutoCaptureToScriptTablePayload) => {
              const targetChar =
                (selectedCue &&
                  charactersRef.current.find((c) => c.id === selectedCue.speakerId)) ||
                charactersRef.current[0] || {
                  id: "vt_default_narrator",
                  name: "អ្នកនិយាយ Voice Typing",
                  gender: "female" as const,
                  ageGroup: "adult" as const,
                  roleLabel: "សំឡេងខ្មែរ",
                  defaultVoiceId: allVoices[0]?.id || "91",
                  defaultEmotion: "natural" as const,
                };

              if (payload.mode === "append-phrase") {
                const isUntouchedSample =
                  cuesRef.current.length > 0 &&
                  cuesRef.current.every((c) => /^cue_[1-6]$/.test(c.id));
                const baseCues = isUntouchedSample ? [] : cuesRef.current;
                const nextCue = buildSinglePhraseCueFromVoiceTyping({
                  originalText: payload.originalText || "",
                  khmerText: payload.khmerText || "",
                  defaultChar: targetChar,
                  existingCues: baseCues,
                });
                if (!nextCue) return;
                const nextCues = [...baseCues, nextCue];
                cuesRef.current = nextCues;
                setCues(nextCues);
                setSelectedCueId(nextCue.id);
                if (nextCue.endSec + 1 > durationRef.current) {
                  setDuration(Math.ceil(nextCue.endSec + 2));
                }
                return;
              }

              if (payload.mode === "replace-from-speakers" && payload.segments) {
                const built = buildDramaCuesFromSpeakerSegments(
                  payload.segments,
                  allVoices,
                  payload.langView || "all"
                );
                if (built.cues.length === 0) return;
                charactersRef.current = built.characters;
                cuesRef.current = built.cues;
                setCharacters(built.characters);
                setCues(built.cues);
                setSelectedCueId(built.cues[0].id);
                const maxEnd = Math.max(...built.cues.map((c) => c.endSec));
                setDuration(Math.max(durationRef.current, Math.ceil(maxEnd + 2), 5));
                if (payload.openTable) {
                  setActiveTab("script");
                }
                if (payload.openTable) {
                  setStatusNotice({
                    type: "success",
                    message: `បានបញ្ជូន ${built.cues.length} ឃ្លាពី Khmer Voice Typing ទៅកាន់ តារាងបកប្រែ!`,
                  });
                }
                return;
              }

              const built = buildDramaCuesFromDictatedText(
                payload.khmerText || "",
                targetChar,
                0,
                {
                  originalText: payload.originalText,
                  phrases: payload.phrases,
                  idPrefix: "vt_script",
                }
              );
              if (built.length === 0) return;
              cuesRef.current = built;
              setCues(built);
              setSelectedCueId(built[0].id);
              const maxEnd = Math.max(...built.map((c) => c.endSec));
              if (maxEnd + 1 > durationRef.current) {
                setDuration(Math.ceil(maxEnd + 2));
              }
              if (payload.openTable) {
                setActiveTab("script");
                setStatusNotice({
                  type: "success",
                  message: `បានបញ្ជូន ${built.length} ឃ្លា (រួមទាំងអត្ថបទដើម) ទៅកាន់ តារាងបកប្រែ!`,
                });
              }
            }}
            onCaptureOriginalFromStudio={async () => {
              const hasUploadedMedia = Boolean(mediaFileRef.current || currentVideoUrlRef.current);
              const hasOnlySampleCues =
                cuesRef.current.length > 0 &&
                cuesRef.current.every((c) => /^cue_[1-6]$/.test(c.id));
              if (hasUploadedMedia && (hasOnlySampleCues || !mediaAnalysis)) {
                await handleAutoTranscribeAndTranslate();
              }
              const latestCues = cuesRef.current;
              const origLines = latestCues
                .map((c) => c.chineseText.trim())
                .filter(Boolean);
              const kmLines = latestCues
                .map((c) => c.khmerText.trim())
                .filter(Boolean);
              const segs: SpeakerSegment[] = latestCues.map((c) => ({
                id: c.id,
                speakerId: c.speakerId,
                speakerLabel: c.speakerName,
                gender: c.speakerGender === "male" ? "male" : "female",
                ageGroup: c.speakerAgeGroup || "adult",
                startSec: c.startSec,
                endSec: c.endSec,
                text: c.chineseText,
                ...(c.khmerText.trim() ? { translations: { km: c.khmerText } } : {}),
              }));
              return {
                originalText: origLines.join("\n"),
                khmerText: kmLines.join("\n"),
                segments: segs,
                sentCount: latestCues.length,
              };
            }}
            onSendTextToTimeline={(dictatedText, originalSourceText, timedPhrases) => {
              const targetChar =
                (selectedCue &&
                  charactersRef.current.find((c) => c.id === selectedCue.speakerId)) ||
                charactersRef.current[0] || {
                  id: "vt_default_narrator",
                  name: "អ្នកនិយាយ Voice Typing",
                  gender: "female" as const,
                  ageGroup: "adult" as const,
                  roleLabel: "សំឡេងខ្មែរ",
                  defaultVoiceId: allVoices[0]?.id || "91",
                  defaultEmotion: "natural" as const,
                };
              const baseCues = isInitialSampleCueSet(cuesRef.current)
                ? []
                : cuesRef.current;
              const lastCueEnd = baseCues.reduce(
                (maxEnd, cue) => Math.max(maxEnd, cue.endSec),
                0
              );
              const built = buildDramaCuesFromDictatedText(
                dictatedText,
                targetChar,
                lastCueEnd > 0 ? Number((lastCueEnd + 0.25).toFixed(2)) : 0,
                { originalText: originalSourceText, phrases: timedPhrases }
              );
              if (built.length === 0) return;
              const nextCues = [...baseCues, ...built];
              const maxEnd = Math.max(...nextCues.map((c) => c.endSec));
              cuesRef.current = nextCues;
              setCues(nextCues);
              setSelectedCueId(built[0].id);
              if (maxEnd + 1 > durationRef.current) {
                setDuration(Math.ceil(maxEnd + 2));
              }
              setActiveTab("studio");
              setStatusNotice({
                type: "success",
                message: `បានបន្ថែម ${built.length} ឃ្លាពី Khmer Voice Typing ទៅលើ Studio Timeline!`,
              });
            }}
            onInsertIntoSelectedCue={(dictatedText) => {
              if (!selectedCue) return;
              handleUpdateCue(selectedCue.id, { khmerText: dictatedText.trim() });
              setActiveTab("studio");
              setStatusNotice({
                type: "success",
                message: "បានបញ្ចូលអត្ថបទពី Khmer Voice Typing ទៅក្នុងឃ្លាបច្ចុប្បន្ន!",
              });
            }}
            onSendSpeakersToTimeline={(segs: SpeakerSegment[], langView: string) => {
              const built = buildDramaCuesFromSpeakerSegments(
                segs,
                allVoices,
                langView
              );
              if (built.cues.length === 0) return;
              charactersRef.current = built.characters;
              cuesRef.current = built.cues;
              setCharacters(built.characters);
              setCues(built.cues);
              setSelectedCueId(built.cues[0].id);
              const maxEnd = Math.max(...built.cues.map((c) => c.endSec));
              setDuration(Math.max(durationRef.current, Math.ceil(maxEnd + 2), 5));
              setActiveTab("studio");
              setStatusNotice({
                type: "success",
                message: `បានបញ្ជូន ${built.cues.length} ឃ្លាតួអង្គពី Khmer Voice Typing ទៅកាន់ Timeline!`,
              });
            }}
          />
        </main>
      )}

      {activeTab === "theater" && (
        <main className="flex-1 w-full px-2 sm:px-3 md:px-4 pt-6 pb-5">
          <Stage1080Player
            videoRef={videoRef}
            videoUrl={videoUrl}
            sampleSlides={SAMPLE_SCENE_SLIDES}
            currentTime={currentTime}
            playbackClock={playbackClock}
            duration={duration}
            isPlaying={isPlaying}
            cues={cues}
            showSubtitles={showSubtitles}
            showBilingual={showBilingual}
            subtitleTransform={subtitleTransform}
            subtitleBg={subtitleBg}
            subtitleStyle={subtitleStyle}
            waveformPeaks={waveformPeaks}
            peaksPerSec={peaksPerSec}
            originalVolume={originalVolume}
            dubVolume={dubVolume}
            autoDucking={autoDucking}
            playbackSpeed={playbackSpeed}
            isTheater={true}
            hasCleanBgm={Boolean(bgmAudioUrl)}
            useBgmOnly={useBgmOnly}
            platformFormat={platformFormat}
            resolutionTier={resolutionTier}
            videoFitMode={videoFitMode}
            sourceVideoSize={sourceVideoSize}
            onChangePlatformFormat={setPlatformFormat}
            onChangeResolutionTier={setResolutionTier}
            onChangeVideoFitMode={setVideoFitMode}
            onVideoLoadedMetadata={handleTheaterVideoLoadedMetadata}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onPrevCue={handlePrevCue}
            onNextCue={handleNextCue}
            onToggleSubtitles={handleToggleSubtitles}
            onToggleBilingual={handleToggleBilingual}
            onChangeSubtitleTransform={setSubtitleTransform}
            onChangeSubtitleBg={setSubtitleBg}
            onToggleSubtitleStyle={handleToggleSubtitleStyle}
            onChangeOriginalVolume={setOriginalVolume}
            onChangeDubVolume={setDubVolume}
            onToggleAutoDucking={handleToggleAutoDucking}
            onChangePlaybackSpeed={setPlaybackSpeed}
            onToggleTheater={handleExitTheater}
            onToggleUseBgmOnly={setUseBgmOnly}
            onDownloadCleanBgm={handleDownloadCleanBgm}
            logoConfig={logoConfig}
            onChangeLogoConfig={setLogoConfig}
            adBannerConfig={adBannerConfig}
            onChangeAdBannerConfig={setAdBannerConfig}
            textMaskConfig={textMaskConfig}
            onChangeTextMaskConfig={setTextMaskConfig}
            titleOverlayConfig={titleOverlayConfig}
            onChangeTitleOverlayConfig={setTitleOverlayConfig}
            videoFilename={mediaFile?.name ?? null}
            listenOverlayState={listenOverlayState}
            onCancelListen={handleCancelListenOverlay}
            liveMonitorAudio={liveMonitorAudio}
            onToggleLiveMonitorAudio={handleToggleLiveMonitorAudio}
            onFlushLiveUtterance={handleFlushLiveUtterance}
          />
        </main>
      )}

      {activeTab === "social-downloader" && (
        <SocialVideoDownloaderApp
          onSendVideoToStudio={(file) => {
            setActiveTab("studio");
            void handleVideoFileUpload(file);
            setStatusNotice({
              type: "success",
              message: `បានបញ្ជូនវីដេអូ «${file.name}» ពី Social-Video-Downloader ចូល Studio កាត់ត & បកប្រែរួចរាល់!`,
            });
          }}
        />
      )}

      <Export1080Modal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        cues={cues}
        duration={duration}
        videoUrl={videoUrl}
        bgmAudioUrl={bgmAudioUrl}
        useBgmOnly={useBgmOnly}
        sampleSlides={SAMPLE_SCENE_SLIDES}
        showSubtitles={showSubtitles}
        onToggleShowSubtitles={setShowSubtitles}
        showBilingual={showBilingual}
        subtitleTransform={subtitleTransform}
        subtitleBg={subtitleBg}
        subtitleStyle={subtitleStyle}
        waveformPeaks={waveformPeaks}
        peaksPerSec={peaksPerSec}
        originalVolume={originalVolume}
        dubVolume={dubVolume}
        autoDucking={autoDucking}
        platformFormat={platformFormat}
        resolutionTier={resolutionTier}
        videoFitMode={videoFitMode}
        sourceVideoSize={sourceVideoSize}
        onChangePlatformFormat={setPlatformFormat}
        onChangeResolutionTier={setResolutionTier}
        onChangeVideoFitMode={setVideoFitMode}
        onDownloadCleanBgm={handleDownloadCleanBgm}
        logoConfig={logoConfig}
        adBannerConfig={adBannerConfig}
        textMaskConfig={textMaskConfig}
        titleOverlayConfig={titleOverlayConfig}
        autoCleanupAfterDownload={autoCleanupAfterDownload}
        onToggleAutoCleanupAfterDownload={setAutoCleanupAfterDownload}
        onAfterVideoDownloaded={handleCleanupAfterModalVideoDownload}
        downloadFolderLabel={downloadFolderLabel}
        onOpenDownloadFolderModal={() => setIsDownloadFolderModalOpen(true)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onResetDefaults={handleResetStudioSettings}
        listenModelProfile={listenModelProfile}
        onChangeListenModelProfile={setListenModelProfile}
        transcribeSpeed={transcribeSpeed}
        onChangeTranscribeSpeed={setTranscribeSpeed}
        dramaGenre={dramaGenre}
        onChangeDramaGenre={setDramaGenre}
        autoExtractOnUpload={autoExtractOnUpload}
        onToggleAutoExtractOnUpload={setAutoExtractOnUpload}
        allowKhmerTranslation={allowKhmerTranslation}
        onToggleAllowKhmerTranslation={(val) => handleToggleKhmerTranslation(val)}
        liveMonitorAudio={liveMonitorAudio}
        onToggleLiveMonitorAudio={(val) => {
          setLiveMonitorAudio(val);
          liveMicHandleRef.current?.setMonitorAudio(val);
        }}
        dubEngine={dubEngine}
        onChangeDubEngine={setDubEngine}
        syncedRepoSlug={syncedRepoSlug}
        onResyncApsaraRepo={handleResyncApsaraRepo}
        voxCpm2SyncStatus={voxCpm2SyncStatus}
        voxCpm2Model={voxCpm2Model}
        onChangeVoxCpm2Model={setVoxCpm2Model}
        voxCpm2LocalUrl={voxCpm2LocalUrl}
        onChangeVoxCpm2LocalUrl={setVoxCpm2LocalUrl}
        onResyncVoxCpm2={() => handleSyncVoxCpm2Repo(true)}
        vocalRemovalMode={vocalRemovalMode}
        onChangeVocalRemovalMode={setVocalRemovalMode}
        autoRemoveVocalsOnUpload={autoRemoveVocalsOnUpload}
        onToggleAutoRemoveVocalsOnUpload={setAutoRemoveVocalsOnUpload}
        autoDucking={autoDucking}
        onToggleAutoDucking={setAutoDucking}
        antiOverlapEnabled={antiOverlapEnabled}
        onToggleAntiOverlapEnabled={setAntiOverlapEnabled}
        originalVolume={originalVolume}
        onChangeOriginalVolume={setOriginalVolume}
        dubVolume={dubVolume}
        onChangeDubVolume={setDubVolume}
        resolutionTier={resolutionTier}
        onChangeResolutionTier={setResolutionTier}
        platformFormat={platformFormat}
        onChangePlatformFormat={setPlatformFormat}
        videoFitMode={videoFitMode}
        onChangeVideoFitMode={setVideoFitMode}
        showSubtitles={showSubtitles}
        onToggleShowSubtitles={setShowSubtitles}
        showBilingual={showBilingual}
        onToggleShowBilingual={setShowBilingual}
        subtitleStyle={subtitleStyle}
        onChangeSubtitleStyle={setSubtitleStyle}
        autoRenderFhdOnDub={autoRenderFhdOnDub}
        onToggleAutoRenderFhdOnDub={setAutoRenderFhdOnDub}
        batchAutoStart={batchAutoStart}
        onToggleBatchAutoStart={setBatchAutoStart}
        batchAutoRemoveVocals={batchAutoRemoveVocals}
        onToggleBatchAutoRemoveVocals={setBatchAutoRemoveVocals}
        batchAutoRenderFhd={batchAutoRenderFhd}
        onToggleBatchAutoRenderFhd={setBatchAutoRenderFhd}
        autoCleanupAfterDownload={autoCleanupAfterDownload}
        onToggleAutoCleanupAfterDownload={setAutoCleanupAfterDownload}
        panelTheme={panelTheme}
        onChangePanelTheme={setPanelTheme}
        buttonStyle={buttonStyle}
        onChangeButtonStyle={setButtonStyle}
        panelThemeOptions={PANEL_THEME_OPTIONS}
        buttonStyleOptions={BUTTON_STYLE_OPTIONS}
        downloadFolderLabel={downloadFolderLabel}
        onOpenDownloadFolderModal={() => setIsDownloadFolderModalOpen(true)}
      />

      <DownloadFolderModal
        isOpen={isDownloadFolderModalOpen}
        onClose={() => setIsDownloadFolderModalOpen(false)}
      />
    </div>
  );
}
