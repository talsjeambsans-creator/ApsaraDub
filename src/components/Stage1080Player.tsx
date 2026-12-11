import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  ImagePlus,
  Maximize2,
  Megaphone,
  Minimize2,
  Minus,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Stamp,
  Subtitles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  AD_BANNER_MOTION_PRESETS,
  AD_LAYOUT_PRESETS,
  AD_MEDIA_ANIMATION_PRESETS,
  AD_POSITION_PRESETS,
  AD_THEME_PRESETS,
  DEFAULT_SUBTITLE_TRANSFORM,
  DEFAULT_TEXT_MASK_CONFIG,
  DEFAULT_TITLE_OVERLAY_CONFIG,
  EPISODE_BADGE_PRESETS,
  LOGO_ANIMATION_PRESETS,
  LOGO_POSITION_PRESETS,
  LOGO_SHAPE_PRESETS,
  PLATFORM_PRESETS,
  RESOLUTION_PRESETS,
  SUBTITLE_BG_PRESETS,
  TEXT_MASK_PRESETS,
  TITLE_ANIMATION_PRESETS,
  TITLE_COLOR_PRESETS,
  TITLE_POSITION_PRESETS,
  TITLE_STYLE_PRESETS,
  extractTitleSuggestionFromFilename,
  formatEpisodeLabel,
  isAdBannerVisibleAt,
  isTitleOverlayVisibleAt,
  resolveRenderDimensions,
  type AdBannerConfig,
  type AdBannerLayoutStyle,
  type AdBannerMotionStyle,
  type AdBannerThemeKey,
  type AdMediaAnimationStyle,
  type DramaCue,
  type LogoAnimationStyle,
  type LogoOverlayConfig,
  type LogoShapeStyle,
  type PlatformFormat,
  type ResolutionTier,
  type SampleSceneSlide,
  type SubtitleBgStyle,
  type SubtitleTransform,
  type TextMaskConfig,
  type TitleAnimationStyle,
  type TitleColorPresetKey,
  type TitleEpisodeBadgeStyle,
  type TitleOverlayConfig,
  type TitleOverlayStyle,
  type VideoFitMode,
} from "../types/drama";
import { formatTimecode } from "../utils/audioMedia";
import type { PlaybackClock } from "../utils/playbackClock";
import { getLogoAnimationClass } from "../utils/logoRenderer";
import {
  getAdBannerMotionClass,
  getAdMediaAnimationClass,
} from "../utils/adBannerRenderer";
import { buildTextMaskEdgeCss } from "../utils/textMaskRenderer";
import { getTitleAnimationClass } from "../utils/titleOverlayRenderer";
import {
  getAnchorFromElement,
  ZoomHoverTooltip,
  type ZoomTooltipContent,
} from "./ZoomHoverTooltip";
import {
  AudioMeshWaveOverlay,
  type AudioMeshListenState,
} from "./AudioMeshWaveOverlay";
import {
  LiveSampleSlideshow,
  LiveStageStripTitle,
  LiveSubtitleOverlay,
  LiveTimedVisibilityGate,
} from "./StageVideoOverlays";

interface Stage1080PlayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoUrl: string | null;
  sampleSlides: SampleSceneSlide[];
  currentTime: number;
  playbackClock?: PlaybackClock;
  duration: number;
  isPlaying: boolean;
  cues?: DramaCue[];
  activeCue?: DramaCue | null;
  showSubtitles: boolean;
  showBilingual: boolean;
  subtitleTransform: SubtitleTransform;
  subtitleBg: SubtitleBgStyle;
  subtitleStyle: "kinetic" | "classic";
  waveformPeaks?: number[];
  peaksPerSec?: number;
  originalVolume: number;
  dubVolume: number;
  autoDucking: boolean;
  playbackSpeed: number;
  isTheater: boolean;
  hasCleanBgm: boolean;
  useBgmOnly: boolean;
  platformFormat: PlatformFormat;
  resolutionTier: ResolutionTier;
  videoFitMode: VideoFitMode;
  sourceVideoSize: { width: number; height: number } | null;
  onChangePlatformFormat: (next: PlatformFormat) => void;
  onChangeResolutionTier: (next: ResolutionTier) => void;
  onChangeVideoFitMode: (next: VideoFitMode) => void;
  onVideoLoadedMetadata?: (width: number, height: number) => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onPrevCue: () => void;
  onNextCue: () => void;
  onToggleSubtitles: () => void;
  onToggleBilingual: () => void;
  onChangeSubtitleTransform: (next: SubtitleTransform) => void;
  onChangeSubtitleBg: (next: SubtitleBgStyle) => void;
  onToggleSubtitleStyle: () => void;
  onChangeOriginalVolume: (vol: number) => void;
  onChangeDubVolume: (vol: number) => void;
  onToggleAutoDucking: () => void;
  onChangePlaybackSpeed: (speed: number) => void;
  onToggleTheater: () => void;
  onToggleUseBgmOnly: (useBgm: boolean) => void;
  onDownloadCleanBgm: () => void;
  logoConfig: LogoOverlayConfig;
  onChangeLogoConfig: (next: LogoOverlayConfig) => void;
  adBannerConfig: AdBannerConfig;
  onChangeAdBannerConfig: (next: AdBannerConfig) => void;
  textMaskConfig: TextMaskConfig;
  onChangeTextMaskConfig: (next: TextMaskConfig) => void;
  titleOverlayConfig: TitleOverlayConfig;
  onChangeTitleOverlayConfig: (next: TitleOverlayConfig) => void;
  videoFilename?: string | null;
  listenOverlayState?: AudioMeshListenState | null;
  onCancelListen?: () => void;
  liveMonitorAudio?: boolean;
  onToggleLiveMonitorAudio?: () => void;
  onFlushLiveUtterance?: () => void;
}

type SubtitleDragState =
  | {
      type: "move";
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origScale: number;
    }
  | {
      type: "resize";
      centerX: number;
      centerY: number;
      origDist: number;
      origScale: number;
      origX: number;
      origY: number;
    };

export const Stage1080Player: React.FC<Stage1080PlayerProps> = React.memo(({
  videoRef,
  videoUrl,
  sampleSlides,
  currentTime,
  playbackClock,
  duration,
  isPlaying,
  cues,
  activeCue = null,
  showSubtitles,
  showBilingual,
  subtitleTransform,
  subtitleBg,
  subtitleStyle,
  waveformPeaks,
  peaksPerSec = 35,
  originalVolume,
  dubVolume,
  autoDucking,
  playbackSpeed,
  isTheater,
  hasCleanBgm,
  useBgmOnly,
  platformFormat,
  resolutionTier,
  videoFitMode,
  sourceVideoSize,
  onChangePlatformFormat,
  onChangeResolutionTier,
  onChangeVideoFitMode,
  onVideoLoadedMetadata,
  onTogglePlay,
  onSeek,
  onPrevCue,
  onNextCue,
  onToggleSubtitles,
  onToggleBilingual,
  onChangeSubtitleTransform,
  onChangeSubtitleBg,
  onToggleSubtitleStyle,
  onChangeOriginalVolume,
  onChangeDubVolume,
  onToggleAutoDucking,
  onChangePlaybackSpeed,
  onToggleTheater,
  onToggleUseBgmOnly,
  onDownloadCleanBgm,
  logoConfig,
  onChangeLogoConfig,
  adBannerConfig,
  onChangeAdBannerConfig,
  textMaskConfig,
  onChangeTextMaskConfig,
  titleOverlayConfig,
  onChangeTitleOverlayConfig,
  videoFilename,
  listenOverlayState,
  onCancelListen,
  liveMonitorAudio,
  onToggleLiveMonitorAudio,
  onFlushLiveUtterance,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const subtitleBoxRef = useRef<HTMLDivElement | null>(null);
  const logoBoxRef = useRef<HTMLDivElement | null>(null);
  const adBoxRef = useRef<HTMLDivElement | null>(null);
  const maskBoxRef = useRef<HTMLDivElement | null>(null);
  const titleBoxRef = useRef<HTMLDivElement | null>(null);
  const bgPickerRef = useRef<HTMLDivElement | null>(null);
  const logoPickerRef = useRef<HTMLDivElement | null>(null);
  const adPickerRef = useRef<HTMLDivElement | null>(null);
  const maskPickerRef = useRef<HTMLDivElement | null>(null);
  const titlePickerRef = useRef<HTMLDivElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const adImgInputRef = useRef<HTMLInputElement | null>(null);
  const scrubRangeRef = useRef<HTMLInputElement | null>(null);
  const timecodeRef = useRef<HTMLSpanElement | null>(null);
  const isScrubInputActiveRef = useRef(false);
  const [dragState, setDragState] = useState<SubtitleDragState | null>(null);
  const [logoDragState, setLogoDragState] = useState<
    | {
        type: "move";
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        type: "resize";
        centerX: number;
        centerY: number;
        origDist: number;
        origSizePct: number;
      }
    | null
  >(null);
  const [adDragState, setAdDragState] = useState<
    | {
        type: "move";
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        type: "resize";
        centerX: number;
        centerY: number;
        origDist: number;
        origScale: number;
      }
    | null
  >(null);
  const [maskDragState, setMaskDragState] = useState<{
    mode: "move" | "width" | "height" | "corner";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    signX: number;
    signY: number;
  } | null>(null);
  const [titleDragState, setTitleDragState] = useState<
    | {
        type: "move";
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        type: "resize";
        centerX: number;
        centerY: number;
        origDist: number;
        origScale: number;
      }
    | null
  >(null);
  const [stageDims, setStageDims] = useState<{ width: number; height: number }>({
    width: 960,
    height: 540,
  });
  const [isBgPickerOpen, setIsBgPickerOpen] = useState(false);
  const [isLogoPickerOpen, setIsLogoPickerOpen] = useState(false);
  const [isAdPickerOpen, setIsAdPickerOpen] = useState(false);
  const [isMaskPickerOpen, setIsMaskPickerOpen] = useState(false);
  const [isTitlePickerOpen, setIsTitlePickerOpen] = useState(false);
  const [hoveredStageBtn, setHoveredStageBtn] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);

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

  const isPortraitOrSquare =
    renderDims.resolvedPlatform === "tiktok" ||
    renderDims.resolvedPlatform === "facebook" ||
    renderDims.resolvedPlatform === "instagram";

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setStageDims({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [renderDims.width, renderDims.height]);

  // Update scrubbing slider & live timecode at 60fps without forcing React re-renders
  useEffect(() => {
    if (!playbackClock) return;
    return playbackClock.subscribe((t) => {
      if (timecodeRef.current) {
        timecodeRef.current.textContent = formatTimecode(t);
      }
      if (scrubRangeRef.current && !isScrubInputActiveRef.current) {
        scrubRangeRef.current.value = String(Math.min(Math.max(1, duration), Math.max(0, t)));
      }
    });
  }, [playbackClock, duration]);

  useEffect(() => {
    if (
      !isBgPickerOpen &&
      !isLogoPickerOpen &&
      !isAdPickerOpen &&
      !isMaskPickerOpen &&
      !isTitlePickerOpen
    ) {
      return;
    }
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (isBgPickerOpen && bgPickerRef.current && !bgPickerRef.current.contains(target)) {
        setIsBgPickerOpen(false);
      }
      if (isLogoPickerOpen && logoPickerRef.current && !logoPickerRef.current.contains(target)) {
        setIsLogoPickerOpen(false);
      }
      if (isAdPickerOpen && adPickerRef.current && !adPickerRef.current.contains(target)) {
        setIsAdPickerOpen(false);
      }
      if (isMaskPickerOpen && maskPickerRef.current && !maskPickerRef.current.contains(target)) {
        setIsMaskPickerOpen(false);
      }
      if (isTitlePickerOpen && titlePickerRef.current && !titlePickerRef.current.contains(target)) {
        setIsTitlePickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [isBgPickerOpen, isLogoPickerOpen, isAdPickerOpen, isMaskPickerOpen, isTitlePickerOpen]);

  useEffect(() => {
    if (!maskDragState) return;
    const handleMove = (e: PointerEvent) => {
      const stage = stageContainerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((e.clientX - maskDragState.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - maskDragState.startY) / rect.height) * 100;

      if (maskDragState.mode === "move") {
        let nextX = Math.min(95, Math.max(5, maskDragState.origX + dxPct));
        let nextY = Math.min(96, Math.max(4, maskDragState.origY + dyPct));
        if (Math.abs(nextX - 50) < 1.8) nextX = 50;
        if (Math.abs(nextY - 50) < 1.8) nextY = 50;
        onChangeTextMaskConfig({
          ...textMaskConfig,
          positionPreset: "custom",
          xPct: Number(nextX.toFixed(1)),
          yPct: Number(nextY.toFixed(1)),
        });
      } else {
        let nextW = maskDragState.origW;
        let nextH = maskDragState.origH;
        if (maskDragState.mode === "width" || maskDragState.mode === "corner") {
          nextW = Math.min(
            100,
            Math.max(12, maskDragState.origW + dxPct * 2 * maskDragState.signX)
          );
        }
        if (maskDragState.mode === "height" || maskDragState.mode === "corner") {
          nextH = Math.min(
            45,
            Math.max(4, maskDragState.origH + dyPct * 2 * maskDragState.signY)
          );
        }
        onChangeTextMaskConfig({
          ...textMaskConfig,
          positionPreset: "custom",
          widthPct: Number(nextW.toFixed(1)),
          heightPct: Number(nextH.toFixed(1)),
        });
      }
    };
    const handleUp = () => setMaskDragState(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [maskDragState, textMaskConfig, onChangeTextMaskConfig]);

  useEffect(() => {
    if (!logoDragState) return;
    const handleMove = (e: PointerEvent) => {
      const stage = stageContainerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (logoDragState.type === "move") {
        const dxPct = ((e.clientX - logoDragState.startX) / rect.width) * 100;
        const dyPct = ((e.clientY - logoDragState.startY) / rect.height) * 100;
        let nextX = Math.min(95, Math.max(5, logoDragState.origX + dxPct));
        let nextY = Math.min(94, Math.max(6, logoDragState.origY + dyPct));
        if (Math.abs(nextX - 50) < 1.8) nextX = 50;
        if (Math.abs(nextY - 50) < 1.8) nextY = 50;
        onChangeLogoConfig({
          ...logoConfig,
          positionPreset: "custom",
          xPct: Number(nextX.toFixed(1)),
          yPct: Number(nextY.toFixed(1)),
        });
      } else {
        const currDist = Math.max(
          14,
          Math.hypot(e.clientX - logoDragState.centerX, e.clientY - logoDragState.centerY)
        );
        const ratio = currDist / logoDragState.origDist;
        const nextSize = Math.min(38, Math.max(4, logoDragState.origSizePct * ratio));
        onChangeLogoConfig({
          ...logoConfig,
          sizePct: Number(nextSize.toFixed(1)),
        });
      }
    };
    const handleUp = () => setLogoDragState(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [logoDragState, logoConfig, onChangeLogoConfig]);

  const handleStartLogoMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setLogoDragState({
      type: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: logoConfig.xPct,
      origY: logoConfig.yPct,
    });
  };

  const handleStartLogoResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const box = logoBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const origDist = Math.max(
      14,
      Math.hypot(e.clientX - centerX, e.clientY - centerY)
    );
    setLogoDragState({
      type: "resize",
      centerX,
      centerY,
      origDist,
      origSizePct: logoConfig.sizePct,
    });
  };

  const handleUploadLogoFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (dataUrl) {
        onChangeLogoConfig({
          ...logoConfig,
          enabled: true,
          imageUrl: dataUrl,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!adDragState) return;
    const handleMove = (e: PointerEvent) => {
      const stage = stageContainerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (adDragState.type === "move") {
        const dxPct = ((e.clientX - adDragState.startX) / rect.width) * 100;
        const dyPct = ((e.clientY - adDragState.startY) / rect.height) * 100;
        let nextX = Math.min(92, Math.max(8, adDragState.origX + dxPct));
        let nextY = Math.min(95, Math.max(5, adDragState.origY + dyPct));
        if (Math.abs(nextX - 50) < 1.8) nextX = 50;
        if (Math.abs(nextY - 50) < 1.8) nextY = 50;
        onChangeAdBannerConfig({
          ...adBannerConfig,
          positionPreset: "custom",
          xPct: Number(nextX.toFixed(1)),
          yPct: Number(nextY.toFixed(1)),
        });
      } else {
        const currDist = Math.max(
          20,
          Math.hypot(e.clientX - adDragState.centerX, e.clientY - adDragState.centerY)
        );
        const ratio = currDist / adDragState.origDist;
        const nextScale = Math.min(2.5, Math.max(0.5, adDragState.origScale * ratio));
        onChangeAdBannerConfig({
          ...adBannerConfig,
          scale: Number(nextScale.toFixed(2)),
        });
      }
    };
    const handleUp = () => setAdDragState(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [adDragState, adBannerConfig, onChangeAdBannerConfig]);

  const handleStartAdMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setAdDragState({
      type: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: adBannerConfig.xPct,
      origY: adBannerConfig.yPct,
    });
  };

  const handleStartAdResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const box = adBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const origDist = Math.max(
      20,
      Math.hypot(e.clientX - centerX, e.clientY - centerY)
    );
    setAdDragState({
      type: "resize",
      centerX,
      centerY,
      origDist,
      origScale: adBannerConfig.scale,
    });
  };

  useEffect(() => {
    if (!titleDragState) return;
    const handleMove = (e: PointerEvent) => {
      const stage = stageContainerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (titleDragState.type === "move") {
        const dxPct = ((e.clientX - titleDragState.startX) / rect.width) * 100;
        const dyPct = ((e.clientY - titleDragState.startY) / rect.height) * 100;
        let nextX = Math.min(92, Math.max(8, titleDragState.origX + dxPct));
        let nextY = Math.min(92, Math.max(6, titleDragState.origY + dyPct));
        if (Math.abs(nextX - 50) < 1.8) nextX = 50;
        if (Math.abs(nextY - 50) < 1.8) nextY = 50;
        onChangeTitleOverlayConfig({
          ...titleOverlayConfig,
          positionPreset: "custom",
          xPct: Number(nextX.toFixed(1)),
          yPct: Number(nextY.toFixed(1)),
        });
      } else {
        const currDist = Math.max(
          20,
          Math.hypot(e.clientX - titleDragState.centerX, e.clientY - titleDragState.centerY)
        );
        const ratio = currDist / titleDragState.origDist;
        const nextScale = Math.min(2.4, Math.max(0.5, titleDragState.origScale * ratio));
        onChangeTitleOverlayConfig({
          ...titleOverlayConfig,
          scale: Number(nextScale.toFixed(2)),
        });
      }
    };
    const handleUp = () => setTitleDragState(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [titleDragState, titleOverlayConfig, onChangeTitleOverlayConfig]);

  const handleStartTitleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setTitleDragState({
      type: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: titleOverlayConfig.xPct,
      origY: titleOverlayConfig.yPct,
    });
  };

  const handleStartTitleResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const box = titleBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const origDist = Math.max(
      20,
      Math.hypot(e.clientX - centerX, e.clientY - centerY)
    );
    setTitleDragState({
      type: "resize",
      centerX,
      centerY,
      origDist,
      origScale: titleOverlayConfig.scale,
    });
  };

  const handleUploadAdImage = (file: File) => {
    const prevUrl = adBannerConfig.imageUrl;
    if (file.type.startsWith("video/")) {
      const blobUrl = URL.createObjectURL(file);
      if (prevUrl && prevUrl.startsWith("blob:")) {
        URL.revokeObjectURL(prevUrl);
      }
      onChangeAdBannerConfig({
        ...adBannerConfig,
        enabled: true,
        imageUrl: blobUrl,
        mediaKind: "video",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (dataUrl) {
        if (prevUrl && prevUrl.startsWith("blob:")) {
          URL.revokeObjectURL(prevUrl);
        }
        onChangeAdBannerConfig({
          ...adBannerConfig,
          enabled: true,
          imageUrl: dataUrl,
          mediaKind: "image",
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const checkAdVisibleAt = useCallback(
    (t: number) => isAdBannerVisibleAt(adBannerConfig, t),
    [adBannerConfig]
  );
  const checkTitleVisibleAt = useCallback(
    (t: number) => isTitleOverlayVisibleAt(titleOverlayConfig, t),
    [titleOverlayConfig]
  );
  const effectiveCues = useMemo(
    () => (cues && cues.length > 0 ? cues : activeCue ? [activeCue] : []),
    [cues, activeCue]
  );

  useEffect(() => {
    if (!showSubtitles && dragState) {
      setDragState(null);
    }
  }, [showSubtitles, dragState]);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const stage = stageContainerRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (dragState.type === "move") {
        const dxPct = ((e.clientX - dragState.startX) / rect.width) * 100;
        const dyPct = ((e.clientY - dragState.startY) / rect.height) * 100;
        let nextX = Math.min(92, Math.max(8, dragState.origX + dxPct));
        let nextY = Math.min(92, Math.max(10, dragState.origY + dyPct));

        if (Math.abs(nextX - 50) < 1.8) nextX = 50;
        if (Math.abs(nextY - 50) < 1.8) nextY = 50;

        onChangeSubtitleTransform({
          xPct: Number(nextX.toFixed(1)),
          yPct: Number(nextY.toFixed(1)),
          scale: dragState.origScale,
        });
      } else {
        const currDist = Math.max(
          16,
          Math.hypot(e.clientX - dragState.centerX, e.clientY - dragState.centerY)
        );
        const ratio = currDist / dragState.origDist;
        const nextScale = Math.min(2.4, Math.max(0.55, dragState.origScale * ratio));
        onChangeSubtitleTransform({
          xPct: dragState.origX,
          yPct: dragState.origY,
          scale: Number(nextScale.toFixed(2)),
        });
      }
    };

    const handlePointerUp = () => setDragState(null);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragState, onChangeSubtitleTransform]);

  const handleStartMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setDragState({
      type: "move",
      startX: e.clientX,
      startY: e.clientY,
      origX: subtitleTransform.xPct,
      origY: subtitleTransform.yPct,
      origScale: subtitleTransform.scale,
    });
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const box = subtitleBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const origDist = Math.max(
      20,
      Math.hypot(e.clientX - centerX, e.clientY - centerY)
    );
    setDragState({
      type: "resize",
      centerX,
      centerY,
      origDist,
      origScale: subtitleTransform.scale,
      origX: subtitleTransform.xPct,
      origY: subtitleTransform.yPct,
    });
  };

  const adjustScale = (delta: number) => {
    const next = Math.min(2.4, Math.max(0.55, subtitleTransform.scale + delta));
    onChangeSubtitleTransform({
      ...subtitleTransform,
      scale: Number(next.toFixed(2)),
    });
  };

  const cycleScalePreset = () => {
    const presets = [0.8, 1.0, 1.3, 1.65];
    const next =
      presets.find((p) => p > subtitleTransform.scale + 0.05) ?? presets[0];
    onChangeSubtitleTransform({
      ...subtitleTransform,
      scale: next,
    });
  };

  const isCustomTransform =
    Math.abs(subtitleTransform.xPct - DEFAULT_SUBTITLE_TRANSFORM.xPct) > 0.5 ||
    Math.abs(subtitleTransform.yPct - DEFAULT_SUBTITLE_TRANSFORM.yPct) > 0.5 ||
    Math.abs(subtitleTransform.scale - DEFAULT_SUBTITLE_TRANSFORM.scale) > 0.02;

  const showStageTooltip = (id: string, el: HTMLElement) => {
    const anchor = getAnchorFromElement(el);
    setHoveredStageBtn({ id, x: anchor.x, y: anchor.y });
  };

  const hideStageTooltip = () => setHoveredStageBtn(null);

  const resolveStageTooltip = (id: string): ZoomTooltipContent | null => {
    switch (id) {
      case "fit-mode":
        return {
          section: "ទំហំស៊ុមវីដេអូ",
          title: videoFitMode === "blur-fit" ? "ស៊ុមព្រាល (Blur Fit)" : "កាត់ពេញ (Crop Fill)",
          detail: "ចុចដើម្បីប្តូររបៀបដាក់វីដេអូក្នុងស៊ុម",
          accent: "slate",
          icon: Crop,
        };
      case "subtitles-toggle":
        return {
          section: "អក្សរក្នុងវីដេអូ",
          title: showSubtitles
            ? "បើកអក្សររត់ (Subtitles ON)"
            : "បិទអក្សររត់ (Subtitles OFF)",
          detail: showSubtitles
            ? "ចុចដើម្បីបិទអក្សរខ្មែរ/ចិន/ឈ្មោះតួ ទាំងលើ Stage និងពេល Export MP4"
            : "អក្សរត្រូវបានបិទ (ទាំងលើ Stage និង MP4) · ចុចដើម្បីបើកវិញ",
          accent: showSubtitles ? "amber" : "slate",
          icon: showSubtitles ? Eye : EyeOff,
        };
      case "bilingual":
        return {
          section: "អក្សររត់លើវីដេអូ",
          title: showBilingual ? "បង្ហាញ៖ ចិន + ខ្មែរ" : "បង្ហាញ៖ តែខ្មែរ",
          detail: showSubtitles
            ? "ចុចដើម្បីប្តូរការបង្ហាញអក្សរពីរភាសា"
            : "អក្សរក្នុងវីដេអូកំពុងបិទ (បើកអក្សរសិនដើម្បីមើល)",
          accent: "amber",
          icon: Subtitles,
        };
      case "subtitle-style":
        return {
          section: "ស្ទីលអក្សររត់",
          title: subtitleStyle === "kinetic" ? "អក្សរលោតខ្លីៗតាមសំឡេង" : "អក្សរពេញធម្មតា",
          detail: "ចុចដើម្បីប្តូររវាងអក្សរលោត និងអក្សរធម្មតា",
          accent: "amber",
          icon: Sparkles,
        };
      case "scale-down":
        return {
          section: "ទំហំអក្សររត់",
          title: "បង្រួមទំហំអក្សរ",
          detail: `ទំហំបច្ចុប្បន្ន៖ ${Math.round(subtitleTransform.scale * 100)}%`,
          accent: "slate",
          icon: Minus,
        };
      case "scale-preset":
        return {
          section: "ទំហំអក្សររត់",
          title: `ទំហំអក្សរ ${Math.round(subtitleTransform.scale * 100)}%`,
          detail: "ចុចដើម្បីប្តូរទំហំស្តង់ដា (80% / 100% / 130% / 165%)",
          accent: "amber",
          icon: Sparkles,
        };
      case "scale-up":
        return {
          section: "ទំហំអក្សររត់",
          title: "ពង្រីកទំហំអក្សរ",
          detail: `ទំហំបច្ចុប្បន្ន៖ ${Math.round(subtitleTransform.scale * 100)}%`,
          accent: "slate",
          icon: Plus,
        };
      case "subtitle-bg":
        if (isBgPickerOpen) return null;
        return {
          section: "ផ្ទៃខាងក្រោយអក្សរ",
          title: "ពណ៌ & ស្រមោលថ្លាខាងក្រោយអក្សរ",
          detail: `ភាពថ្លា៖ ${
            subtitleBg.color === "transparent" ? "ថ្លាទាំងស្រុង" : `${Math.round(subtitleBg.opacity * 100)}%`
          }`,
          accent: "amber",
          icon: Palette,
        };
      case "text-mask":
        if (isMaskPickerOpen) return null;
        return {
          section: "លុបអក្សរដើម",
          title: "លុបអក្សរក្នុងវីដេអូដើម",
          detail: textMaskConfig.enabled
            ? `កំពុងបើក · ព្រាល ${textMaskConfig.blurStrength}px`
            : "បិទ · ចុចដើម្បីកំណត់ទីតាំងលុប",
          accent: "emerald",
          icon: Eraser,
        };
      case "logo-overlay":
        if (isLogoPickerOpen) return null;
        return {
          section: "ក្រាហ្វិក & Logo",
          title: "ដាក់ Logo លើវីដេអូ",
          detail: logoConfig.enabled
            ? `កំពុងបើក · ទំហំ ${Math.round(logoConfig.sizePct)}%`
            : "បិទ · ចុចដើម្បីបើក និងបន្ថែម Logo",
          accent: "amber",
          icon: Stamp,
        };
      case "ad-banner":
        if (isAdPickerOpen) return null;
        return {
          section: "ផ្ទាំងពាណិជ្ជកម្ម",
          title: "ដាក់ផ្ទាំងពាណិជ្ជកម្មស្តង់ដា",
          detail: adBannerConfig.enabled
            ? `កំពុងបើក · ${adBannerConfig.headline || "Banner"}`
            : "បិទ · ចុចដើម្បីបង្កើតផ្ទាំងផ្សាយ",
          accent: "amber",
          icon: Megaphone,
        };
      case "title-overlay":
        if (isTitlePickerOpen) return null;
        return {
          section: "ចំណងជើង & ភាគ",
          title: "ដាក់អក្សរចំណងជើងមានស្ទីល & ភាគទី00",
          detail: titleOverlayConfig.enabled
            ? `កំពុងបើក · ${formatEpisodeLabel(titleOverlayConfig) || titleOverlayConfig.titleText || "ចំណងជើង"}`
            : "បិទ · ចុចដើម្បីកំណត់ស្ទីលចំណងជើង និងភាគទី00",
          accent: "violet",
          icon: Type,
        };
      case "reset-center":
        return {
          section: "ទីតាំងអក្សរ",
          title: "កំណត់ទីតាំងអក្សរទៅកណ្តាល",
          detail: "ត្រឡប់ទីតាំង និងទំហំទៅលំនាំដើមវិញ",
          accent: "amber",
          icon: RotateCcw,
        };
      case "theater-toggle":
        return {
          section: "ទិដ្ឋភាពទស្សនា",
          title: isTheater ? "ត្រឡប់ទៅ Studio កាត់ត" : "បើក 1080p Theater",
          detail: `${renderDims.width}×${renderDims.height} (${renderDims.ratioLabel})`,
          accent: "amber",
          icon: isTheater ? Minimize2 : Maximize2,
        };
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
      {/* Clean Slim Title Strip Above Video (All buttons moved neatly below video) */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-white/10 bg-[#0F141E]">
        <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
          <LiveStageStripTitle
            videoUrl={videoUrl}
            sampleSlides={sampleSlides}
            playbackClock={playbackClock}
            fallbackTime={currentTime}
          />
        </div>
        <span className="font-mono-tabular text-[11px] text-amber-300/90 whitespace-nowrap shrink-0">
          {renderDims.width}×{renderDims.height} · {renderDims.ratioLabel}
        </span>
      </div>

      <ZoomHoverTooltip
        anchor={hoveredStageBtn ? { x: hoveredStageBtn.x, y: hoveredStageBtn.y } : null}
        content={hoveredStageBtn ? resolveStageTooltip(hoveredStageBtn.id) : null}
      />

      {/* Responsive Platform & Source Video Aspect-Ratio Stage Container */}
      <div className="w-full bg-black flex items-center justify-center overflow-hidden">
        <div
          ref={stageContainerRef}
          style={{
            aspectRatio: `${renderDims.width} / ${renderDims.height}`,
            maxHeight: isTheater ? "82vh" : "74vh",
            width: `min(100%, calc(${isTheater ? "82vh" : "74vh"} * ${(
              renderDims.width / Math.max(1, renderDims.height)
            ).toFixed(4)}))`,
            contain: "layout paint",
          }}
          className="relative bg-black overflow-hidden select-none cursor-pointer group mx-auto"
          onClick={onTogglePlay}
        >
          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  onVideoLoadedMetadata?.(v.videoWidth, v.videoHeight);
                }
                const resumeT = playbackClock ? playbackClock.getTime() : currentTime;
                if (resumeT > 0.15 && Math.abs(v.currentTime - resumeT) > 0.25) {
                  v.currentTime = Math.min(v.duration || resumeT, resumeT);
                }
                if (isPlaying && v.paused) {
                  void v.play().catch(() => {});
                }
              }}
              style={{
                transform: "translate3d(0, 0, 0)",
                backfaceVisibility: "hidden",
              }}
              className={`w-full h-full bg-black ${
                videoFitMode === "crop-fill" ? "object-cover" : "object-contain"
              }`}
            />
          ) : (
            <LiveSampleSlideshow
              sampleSlides={sampleSlides}
              isPortraitOrSquare={isPortraitOrSquare}
              videoFitMode={videoFitMode}
              playbackClock={playbackClock}
              fallbackTime={currentTime}
            />
          )}

        {/* Magnetic Center Snap Guide Lines while Moving Subtitle, Logo, Ad Banner, Text Mask, or Title */}
        {((dragState?.type === "move" && Math.abs(subtitleTransform.xPct - 50) < 0.2) ||
          (logoDragState?.type === "move" && Math.abs(logoConfig.xPct - 50) < 0.2) ||
          (adDragState?.type === "move" && Math.abs(adBannerConfig.xPct - 50) < 0.2) ||
          (titleDragState?.type === "move" && Math.abs(titleOverlayConfig.xPct - 50) < 0.2) ||
          (maskDragState?.mode === "move" && Math.abs(textMaskConfig.xPct - 50) < 0.2)) && (
          <div className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-amber-400/75 pointer-events-none z-20" />
        )}
        {((dragState?.type === "move" && Math.abs(subtitleTransform.yPct - 50) < 0.2) ||
          (logoDragState?.type === "move" && Math.abs(logoConfig.yPct - 50) < 0.2) ||
          (adDragState?.type === "move" && Math.abs(adBannerConfig.yPct - 50) < 0.2) ||
          (titleDragState?.type === "move" && Math.abs(titleOverlayConfig.yPct - 50) < 0.2) ||
          (maskDragState?.mode === "move" && Math.abs(textMaskConfig.yPct - 50) < 0.2)) && (
          <div className="absolute inset-x-0 top-1/2 h-px border-t border-dashed border-amber-400/75 pointer-events-none z-20" />
        )}

        {/* Interactive Original Video Text Eraser (Blur + Transparent Feathered Edges Around Perimeter) */}
        {textMaskConfig.enabled && (
          <div
            ref={maskBoxRef}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setMaskDragState({
                mode: "move",
                startX: e.clientX,
                startY: e.clientY,
                origX: textMaskConfig.xPct,
                origY: textMaskConfig.yPct,
                origW: textMaskConfig.widthPct,
                origH: textMaskConfig.heightPct,
                signX: 1,
                signY: 1,
              });
            }}
            style={{
              left: `${textMaskConfig.xPct}%`,
              top: `${textMaskConfig.yPct}%`,
              width: `${textMaskConfig.widthPct}%`,
              height: `${textMaskConfig.heightPct}%`,
              transform: "translate(-50%, -50%)",
            }}
            className={`group/eraser absolute z-20 select-none touch-none cursor-grab active:cursor-grabbing rounded-md border transition-colors ${
              maskDragState || isMaskPickerOpen
                ? "border-dashed border-emerald-400/80"
                : "border-transparent hover:border-dashed hover:border-emerald-400/70"
            }`}
            title="អូសដើម្បីតម្រង់លើអក្សរចិនដើម · ទាញគែមឬជ្រុងដើម្បីពង្រីកបង្រួម"
          >
            {/* Feathered-edge blurred interior (100% transparent around all 4 edges) */}
            <div
              aria-hidden="true"
              style={{
                backdropFilter: `blur(${textMaskConfig.blurStrength}px) brightness(0.96)`,
                WebkitBackdropFilter: `blur(${textMaskConfig.blurStrength}px) brightness(0.96)`,
                opacity: textMaskConfig.opacity,
                ...buildTextMaskEdgeCss(textMaskConfig.featherPct),
              }}
              className="w-full h-full pointer-events-none"
            />

            {/* 4 Corner + Edge Resize Handles */}
            {(
              [
                { mode: "corner", signX: -1, signY: -1, cls: "-top-1 -left-1 cursor-nwse-resize" },
                { mode: "corner", signX: 1, signY: -1, cls: "-top-1 -right-1 cursor-nesw-resize" },
                { mode: "corner", signX: -1, signY: 1, cls: "-bottom-1 -left-1 cursor-nesw-resize" },
                { mode: "corner", signX: 1, signY: 1, cls: "-bottom-1 -right-1 cursor-nwse-resize" },
                { mode: "height", signX: 0, signY: -1, cls: "-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize" },
                { mode: "height", signX: 0, signY: 1, cls: "-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize" },
                { mode: "width", signX: -1, signY: 0, cls: "top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize" },
                { mode: "width", signX: 1, signY: 0, cls: "top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize" },
              ] as const
            ).map((h, idx) => (
              <div
                key={idx}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setMaskDragState({
                    mode: h.mode,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: textMaskConfig.xPct,
                    origY: textMaskConfig.yPct,
                    origW: textMaskConfig.widthPct,
                    origH: textMaskConfig.heightPct,
                    signX: h.signX,
                    signY: h.signY,
                  });
                }}
                className={`absolute w-2.5 h-2.5 rounded-sm bg-emerald-400 border border-slate-950 transition-opacity ${h.cls} ${
                  maskDragState || isMaskPickerOpen
                    ? "opacity-100"
                    : "opacity-0 group-hover/eraser:opacity-100"
                }`}
              />
            ))}

            {(maskDragState || isMaskPickerOpen) && (
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/95 border border-emerald-400/60 text-[10px] font-mono-tabular text-emerald-300 whitespace-nowrap pointer-events-none shadow">
                លុបអក្សរដើម · {Math.round(textMaskConfig.widthPct)}%×{Math.round(textMaskConfig.heightPct)}% (ព្រាល {textMaskConfig.blurStrength}px)
              </div>
            )}
          </div>
        )}

        {/* Interactive Draggable, Resizable & Animated Logo Overlay */}
        {logoConfig.enabled && (logoConfig.imageUrl || logoConfig.brandText.trim()) && (() => {
          const logoPx = Math.max(
            24,
            Math.round(
              (logoConfig.sizePct / 100) *
                Math.min(stageDims.width, stageDims.height)
            )
          );
          const animClass = getLogoAnimationClass(logoConfig.animation);
          const trimLabel = logoConfig.brandText.trim();
          const hasImg = Boolean(logoConfig.imageUrl);
          const shapeClass =
            logoConfig.shape === "circle"
              ? "rounded-full border border-white/45 overflow-hidden"
              : logoConfig.shape === "rounded"
              ? "rounded-[22%] border border-white/45 overflow-hidden"
              : logoConfig.shape === "square"
              ? "rounded-none border border-white/45 overflow-hidden"
              : logoConfig.shape === "badge"
              ? "rounded-[28%] border-2 border-amber-400/85 bg-[#0F141E]/80 shadow-xl overflow-hidden"
              : logoConfig.shape === "diamond"
              ? "overflow-hidden"
              : "overflow-hidden";

          return (
            <div
              ref={logoBoxRef}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleStartLogoMove}
              style={{
                left: `${logoConfig.xPct}%`,
                top: `${logoConfig.yPct}%`,
                transform: "translate(-50%, -50%)",
                opacity: logoConfig.opacity,
              }}
              className={`group/logo absolute z-30 flex flex-col items-center select-none touch-none cursor-grab active:cursor-grabbing p-1 rounded-lg border transition-colors ${
                logoDragState
                  ? "border-amber-400/85 bg-black/25"
                  : "border-transparent hover:border-amber-400/60"
              }`}
              title="អូសដើម្បីផ្លាស់ទី Logo · ទាញជ្រុងដើម្បីប្ដូរទំហំ"
            >
              {/* 4 Corner Resize Handles for Logo */}
              <div
                onPointerDown={handleStartLogoResize}
                className={`absolute -top-1 -left-1 w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize transition-opacity ${
                  logoDragState ? "opacity-100" : "opacity-0 group-hover/logo:opacity-100"
                }`}
              />
              <div
                onPointerDown={handleStartLogoResize}
                className={`absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize transition-opacity ${
                  logoDragState ? "opacity-100" : "opacity-0 group-hover/logo:opacity-100"
                }`}
              />

              {logoDragState && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap pointer-events-none shadow">
                  {logoDragState.type === "move"
                    ? `X ${Math.round(logoConfig.xPct)}% · Y ${Math.round(logoConfig.yPct)}%`
                    : `ទំហំ ${Math.round(logoConfig.sizePct)}%`}
                </div>
              )}

              <div
                className={`relative flex flex-col items-center ${
                  logoConfig.animation !== "shimmer" ? animClass : ""
                }`}
              >
                <div
                  style={{
                    width: `${logoPx}px`,
                    height: `${logoPx}px`,
                    clipPath:
                      logoConfig.shape === "diamond"
                        ? "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)"
                        : undefined,
                    padding: logoConfig.shape === "badge" ? `${Math.round(logoPx * 0.1)}px` : undefined,
                  }}
                  className={`relative flex items-center justify-center ${shapeClass} ${
                    !hasImg && logoConfig.shape !== "original" && logoConfig.shape !== "badge"
                      ? "bg-[#0F141E]/75"
                      : ""
                  } ${logoConfig.animation === "shimmer" ? "animate-logo-shimmer" : ""}`}
                >
                  {hasImg ? (
                    <img
                      src={logoConfig.imageUrl!}
                      alt={trimLabel || "Logo"}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className={`w-full h-full ${
                        logoConfig.shape === "original" ? "object-contain drop-shadow-md" : "object-cover"
                      }`}
                    />
                  ) : (
                    <span
                      style={{
                        fontSize: `${Math.max(10, Math.round(logoPx * 0.34))}px`,
                        color: logoConfig.textColor || "#FCD34D",
                      }}
                      className="font-display font-bold tracking-tight drop-shadow"
                    >
                      {trimLabel.slice(0, 3).toUpperCase()}
                    </span>
                  )}

                  {logoConfig.shape === "diamond" && (
                    <svg
                      viewBox="0 0 100 100"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polygon
                        points="50,1 99,50 50,99 1,50"
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="2.5"
                      />
                    </svg>
                  )}
                </div>

                {trimLabel && (hasImg || trimLabel.length > 3) && (
                  <span
                    style={{
                      fontSize: `${Math.max(10, Math.round(logoPx * 0.22))}px`,
                      color: logoConfig.textColor || "#FCD34D",
                    }}
                    className="mt-1 font-bold leading-none whitespace-nowrap drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  >
                    {trimLabel}
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Interactive Draggable, Resizable & Animated Standard Commercial Ad Banner Overlay */}
        <LiveTimedVisibilityGate
          isVisibleAt={checkAdVisibleAt}
          forceShow={Boolean(adBannerConfig.enabled && isAdPickerOpen)}
          playbackClock={playbackClock}
          fallbackTime={currentTime}
          watchKey={`${adBannerConfig.enabled}:${adBannerConfig.timingMode}:${adBannerConfig.startSec}:${adBannerConfig.endSec}:${isAdPickerOpen}`}
          renderContent={() => {
          const theme =
            AD_THEME_PRESETS[adBannerConfig.theme] || AD_THEME_PRESETS.dark_gold;
          const unit = Math.min(stageDims.width, stageDims.height) / 1080;
          const badge = adBannerConfig.sponsorBadge.trim();
          const headline = adBannerConfig.headline.trim();
          const subtext = adBannerConfig.subtext.trim();
          const cta = adBannerConfig.ctaText.trim();
          const isTicker = adBannerConfig.layout === "ticker";
          const isCard = adBannerConfig.layout === "corner_card";
          const isRibbon = adBannerConfig.layout === "top_ribbon";
          const isImageBanner = adBannerConfig.layout === "image_banner";
          const imgScale = Math.min(2.4, Math.max(0.6, adBannerConfig.imageScale ?? 1));
          const hasMedia = Boolean(adBannerConfig.imageUrl);
          const cardImgPx = Math.max(36, Math.round(86 * unit * imgScale));
          const stripThumbPx = Math.max(30, Math.round((isRibbon ? 54 : 76) * unit * imgScale));
          const tickerThumbPx = Math.min(
            Math.max(48, Math.round(130 * unit)),
            Math.max(22, Math.round(48 * unit * imgScale))
          );
          const bannerMaxH = Math.min(
            stageDims.height * 0.78,
            Math.max(96, Math.round(360 * unit * imgScale))
          );

          const boxW = isImageBanner
            ? Math.min(stageDims.width * 0.96, Math.max(200, 860 * unit * imgScale))
            : isTicker
            ? stageDims.width * 0.92
            : isCard
            ? Math.min(
                stageDims.width * 0.72,
                Math.max(180, (470 + Math.max(0, 88 * (imgScale - 1))) * unit)
              )
            : Math.min(stageDims.width * 0.94, Math.max(240, 1320 * unit));

          const bannerMotionCls = getAdBannerMotionClass(
            adBannerConfig.bannerAnimation || "none"
          );
          const mediaAnim = adBannerConfig.imageAnimation || "none";
          const mediaMotionCls = getAdMediaAnimationClass(mediaAnim);
          const isMediaShimmer = mediaAnim === "shimmer";

          const renderProductMedia = (sizeStyle: React.CSSProperties, radiusCls: string) => {
            if (!adBannerConfig.imageUrl) return null;
            return (
              <div
                style={sizeStyle}
                className={`relative overflow-hidden shrink-0 border border-white/15 ${radiusCls} ${
                  isMediaShimmer ? "animate-logo-shimmer" : ""
                }`}
              >
                {adBannerConfig.mediaKind === "video" ? (
                  <video
                    src={adBannerConfig.imageUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${
                      !isMediaShimmer ? mediaMotionCls : ""
                    }`}
                  />
                ) : (
                  <img
                    src={adBannerConfig.imageUrl}
                    alt={headline || "Sponsor"}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className={`w-full h-full object-cover ${
                      !isMediaShimmer ? mediaMotionCls : ""
                    }`}
                  />
                )}
              </div>
            );
          };

          return (
            <div
              ref={adBoxRef}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleStartAdMove}
              style={{
                left: `${adBannerConfig.xPct}%`,
                top: `${adBannerConfig.yPct}%`,
                width: `${Math.round(boxW)}px`,
                transform: `translate(-50%, -50%) scale(${adBannerConfig.scale})`,
                opacity: adBannerConfig.opacity,
              }}
              className={`group/ad absolute z-30 select-none touch-none cursor-grab active:cursor-grabbing rounded-lg border transition-colors ${
                adDragState
                  ? "border-amber-400/90"
                  : "border-transparent hover:border-amber-400/65"
              }`}
              title="អូសដើម្បីផ្លាស់ទីផ្ទាំងពាណិជ្ជកម្ម · ទាញជ្រុងដើម្បីប្ដូរទំហំ"
            >
              <div
                onPointerDown={handleStartAdResize}
                className={`absolute -top-1.5 -left-1.5 w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize z-40 transition-opacity ${
                  adDragState ? "opacity-100" : "opacity-0 group-hover/ad:opacity-100"
                }`}
              />
              <div
                onPointerDown={handleStartAdResize}
                className={`absolute -bottom-1.5 -right-1.5 w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize z-40 transition-opacity ${
                  adDragState ? "opacity-100" : "opacity-0 group-hover/ad:opacity-100"
                }`}
              />

              {adDragState && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap pointer-events-none shadow z-40">
                  {adDragState.type === "move"
                    ? `X ${Math.round(adBannerConfig.xPct)}% · Y ${Math.round(adBannerConfig.yPct)}%`
                    : `ទំហំ ${Math.round(adBannerConfig.scale * 100)}%`}
                </div>
              )}

              <div className={`w-full ${bannerMotionCls}`}>
                {isImageBanner ? (
                  <div
                    style={{
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                      maxHeight: `${Math.round(bannerMaxH)}px`,
                    }}
                    className={`relative w-full rounded-2xl border shadow-2xl overflow-hidden ${
                      adBannerConfig.bannerAnimation === "shimmer" ? "animate-logo-shimmer" : ""
                    }`}
                  >
                    {adBannerConfig.imageUrl ? (
                      <div
                        className={`relative w-full overflow-hidden ${
                          isMediaShimmer ? "animate-logo-shimmer" : ""
                        }`}
                        style={{
                          maxHeight: `${Math.round(bannerMaxH)}px`,
                        }}
                      >
                        {adBannerConfig.mediaKind === "video" ? (
                          <video
                            src={adBannerConfig.imageUrl}
                            autoPlay
                            loop
                            muted
                            playsInline
                            style={{
                              maxHeight: `${Math.round(bannerMaxH)}px`,
                            }}
                            className={`w-full h-auto object-cover block ${
                              !isMediaShimmer ? mediaMotionCls : ""
                            }`}
                          />
                        ) : (
                          <img
                            src={adBannerConfig.imageUrl}
                            alt={headline || "Ad Banner"}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            style={{
                              maxHeight: `${Math.round(bannerMaxH)}px`,
                            }}
                            className={`w-full h-auto object-cover block ${
                              !isMediaShimmer ? mediaMotionCls : ""
                            }`}
                          />
                        )}
                      </div>
                    ) : (
                      <div
                        style={{
                          height: `${Math.min(Math.round(bannerMaxH), Math.max(90, Math.round(240 * unit * imgScale)))}px`,
                        }}
                        className="w-full flex flex-col items-center justify-center px-4 text-center"
                      >
                        <div
                          style={{
                            color: theme.text,
                            fontSize: `${Math.max(12, Math.round(28 * unit))}px`,
                          }}
                          className="font-bold"
                        >
                          {headline || "ផ្ទាំង Banner ពាណិជ្ជកម្ម"}
                        </div>
                        {subtext && (
                          <div
                            style={{
                              color: theme.subtext,
                              fontSize: `${Math.max(10, Math.round(20 * unit))}px`,
                            }}
                            className="mt-1"
                          >
                            {subtext}
                          </div>
                        )}
                      </div>
                    )}

                    {badge && (
                      <span
                        style={{
                          backgroundColor: theme.accentBg,
                          color: theme.accentText,
                          fontSize: `${Math.max(9, Math.round(18 * unit))}px`,
                        }}
                        className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md font-bold shadow whitespace-nowrap"
                      >
                        {badge}
                      </span>
                    )}

                    {cta && (
                      <span
                        style={{
                          backgroundColor: theme.accentBg,
                          color: theme.accentText,
                          fontSize: `${Math.max(10, Math.round(19 * unit))}px`,
                        }}
                        className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg font-bold shadow whitespace-nowrap"
                      >
                        {cta}
                      </span>
                    )}
                  </div>
                ) : isTicker ? (
                  <div
                    style={{
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                      height: `${Math.max(
                        28,
                        Math.round(Math.max(62 * unit, hasMedia ? tickerThumbPx + 14 * unit : 0))
                      )}px`,
                    }}
                    className={`relative w-full rounded-lg border shadow-xl overflow-hidden flex items-center px-2 gap-2 ${
                      adBannerConfig.bannerAnimation === "shimmer" ? "animate-logo-shimmer" : ""
                    }`}
                  >
                    {renderProductMedia(
                      {
                        width: `${tickerThumbPx}px`,
                        height: `${tickerThumbPx}px`,
                      },
                      "rounded-md"
                    )}
                    {badge && (
                      <span
                        style={{
                          backgroundColor: theme.accentBg,
                          color: theme.accentText,
                          fontSize: `${Math.max(10, Math.round(21 * unit))}px`,
                        }}
                        className="px-2 py-0.5 rounded font-bold whitespace-nowrap shrink-0"
                      >
                        {badge}
                      </span>
                    )}
                    <div className="flex-1 overflow-hidden">
                      <div
                        style={{
                          color: theme.text,
                          fontSize: `${Math.max(11, Math.round(24 * unit))}px`,
                        }}
                        className="animate-ad-ticker font-semibold"
                      >
                        {[headline, subtext, cta ? `[ ${cta} ]` : ""]
                          .filter(Boolean)
                          .join("   •   ")}
                      </div>
                    </div>
                  </div>
                ) : isCard ? (
                  <div
                    style={{
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                      padding: `${Math.max(8, Math.round(14 * unit))}px`,
                    }}
                    className={`relative w-full rounded-xl border shadow-2xl overflow-hidden flex items-center gap-2.5 ${
                      adBannerConfig.bannerAnimation === "shimmer" ? "animate-logo-shimmer" : ""
                    }`}
                  >
                    {renderProductMedia(
                      {
                        width: `${cardImgPx}px`,
                        height: `${cardImgPx}px`,
                      },
                      "rounded-lg"
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {badge && (
                        <span
                          style={{
                            backgroundColor: theme.accentBg,
                            color: theme.accentText,
                            fontSize: `${Math.max(9, Math.round(17 * unit))}px`,
                          }}
                          className="inline-block px-1.5 py-0.5 rounded font-bold leading-none"
                        >
                          {badge}
                        </span>
                      )}
                      {headline && (
                        <div
                          style={{
                            color: theme.text,
                            fontSize: `${Math.max(11, Math.round(23 * unit))}px`,
                          }}
                          className="font-bold leading-tight truncate"
                        >
                          {headline}
                        </div>
                      )}
                      {subtext && (
                        <div
                          style={{
                            color: theme.subtext,
                            fontSize: `${Math.max(9, Math.round(18 * unit))}px`,
                          }}
                          className="leading-tight truncate"
                        >
                          {subtext}
                        </div>
                      )}
                      {cta && (
                        <div className="pt-0.5 flex justify-end">
                          <span
                            style={{
                              backgroundColor: theme.accentBg,
                              color: theme.accentText,
                              fontSize: `${Math.max(9, Math.round(17 * unit))}px`,
                            }}
                            className="px-2 py-0.5 rounded font-bold whitespace-nowrap"
                          >
                            {cta}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                      minHeight: `${Math.max(
                        36,
                        Math.round(Math.max((isRibbon ? 74 : 96) * unit, hasMedia ? stripThumbPx + 20 * unit : 0))
                      )}px`,
                      padding: `${Math.max(6, Math.round(10 * unit))}px ${Math.max(
                        10,
                        Math.round(16 * unit)
                      )}px`,
                    }}
                    className={`relative w-full rounded-xl border shadow-2xl overflow-hidden flex items-center gap-3 ${
                      adBannerConfig.bannerAnimation === "shimmer" ? "animate-logo-shimmer" : ""
                    }`}
                  >
                    {renderProductMedia(
                      {
                        width: `${stripThumbPx}px`,
                        height: `${stripThumbPx}px`,
                      },
                      "rounded-lg"
                    )}
                    <div className="min-w-0 flex-1">
                      {isRibbon ? (
                        <div className="flex items-center gap-2 min-w-0">
                          {badge && (
                            <span
                              style={{
                                backgroundColor: theme.accentBg,
                                color: theme.accentText,
                                fontSize: `${Math.max(9, Math.round(19 * unit))}px`,
                              }}
                              className="px-2 py-0.5 rounded font-bold whitespace-nowrap shrink-0"
                            >
                              {badge}
                            </span>
                          )}
                          <span
                            style={{
                              color: theme.text,
                              fontSize: `${Math.max(11, Math.round(24 * unit))}px`,
                            }}
                            className="font-semibold truncate"
                          >
                            {[headline, subtext].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            {badge && (
                              <span
                                style={{
                                  backgroundColor: theme.accentBg,
                                  color: theme.accentText,
                                  fontSize: `${Math.max(9, Math.round(18 * unit))}px`,
                                }}
                                className="px-1.5 py-0.5 rounded font-bold whitespace-nowrap shrink-0"
                              >
                                {badge}
                              </span>
                            )}
                            {headline && (
                              <span
                                style={{
                                  color: theme.text,
                                  fontSize: `${Math.max(11, Math.round(26 * unit))}px`,
                                }}
                                className="font-bold truncate"
                              >
                                {headline}
                              </span>
                            )}
                          </div>
                          {subtext && (
                            <div
                              style={{
                                color: theme.subtext,
                                fontSize: `${Math.max(9, Math.round(20 * unit))}px`,
                              }}
                              className="truncate mt-0.5"
                            >
                              {subtext}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    {cta && (
                      <span
                        style={{
                          backgroundColor: theme.accentBg,
                          color: theme.accentText,
                          fontSize: `${Math.max(10, Math.round((isRibbon ? 20 : 22) * unit))}px`,
                        }}
                        className="px-3 py-1 rounded-lg font-bold whitespace-nowrap shrink-0"
                      >
                        {cta}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        }}
        />

        {/* Interactive Draggable & Resizable Styled Video Title & Episode (ភាគទី00) Overlay */}
        <LiveTimedVisibilityGate
          isVisibleAt={checkTitleVisibleAt}
          forceShow={Boolean(titleOverlayConfig.enabled && isTitlePickerOpen)}
          playbackClock={playbackClock}
          fallbackTime={currentTime}
          watchKey={`${titleOverlayConfig.enabled}:${titleOverlayConfig.timingMode}:${titleOverlayConfig.introSec}:${titleOverlayConfig.startSec}:${titleOverlayConfig.endSec}:${isTitlePickerOpen}`}
          renderContent={() => {
          const theme =
            TITLE_COLOR_PRESETS[titleOverlayConfig.colorPreset] ||
            TITLE_COLOR_PRESETS.gold_amber;
          const unit = Math.min(stageDims.width, stageDims.height) / 1080;
          const titleText = titleOverlayConfig.titleText.trim();
          const subtitleText = titleOverlayConfig.subtitleText.trim();
          const epLabel = formatEpisodeLabel(titleOverlayConfig);
          if (!titleText && !subtitleText && !epLabel) return null;

          const animCls = getTitleAnimationClass(titleOverlayConfig.animation);
          const isShimmer = titleOverlayConfig.animation === "shimmer";
          const align = titleOverlayConfig.align || "center";
          const isInlineClean =
            titleOverlayConfig.episodeBadgeStyle === "minimal_sep" &&
            Boolean(epLabel) &&
            Boolean(titleText);

          const hasCard =
            titleOverlayConfig.style === "crimson_drama" ||
            titleOverlayConfig.style === "glass_modern" ||
            titleOverlayConfig.style === "royal_banner";

          const titleFontPx = Math.max(14, Math.round(52 * unit));
          const subFontPx = Math.max(10, Math.round(25 * unit));
          const epFontPx = Math.max(10, Math.round(26 * unit));
          const strokePx = Math.max(0, titleOverlayConfig.strokeWidth * unit * 0.55);

          const alignItemsCls =
            align === "left"
              ? "items-start text-left"
              : align === "right"
              ? "items-end text-right"
              : "items-center text-center";

          const cardStyleObj: React.CSSProperties =
            titleOverlayConfig.style === "crimson_drama"
              ? {
                  background: `linear-gradient(135deg, ${theme.cardBg}, rgba(10,12,18,0.88))`,
                  borderColor: theme.cardBorder,
                  boxShadow: "0 14px 30px rgba(0,0,0,0.62)",
                }
              : titleOverlayConfig.style === "glass_modern"
              ? {
                  backgroundColor: "rgba(12, 17, 29, 0.72)",
                  borderColor: "rgba(255, 255, 255, 0.24)",
                  boxShadow: "0 14px 30px rgba(0,0,0,0.58)",
                }
              : titleOverlayConfig.style === "royal_banner"
              ? {
                  backgroundColor: "rgba(9, 13, 22, 0.86)",
                  borderColor: theme.cardBorder,
                  boxShadow: "0 14px 30px rgba(0,0,0,0.62)",
                }
              : {};

          const renderEpBadge = () => {
            if (!epLabel || isInlineClean) return null;
            const commonFont: React.CSSProperties = {
              fontSize: `${epFontPx}px`,
              padding: `${Math.max(2, Math.round(7 * unit))}px ${Math.max(8, Math.round(18 * unit))}px`,
              lineHeight: 1.1,
            };
            if (titleOverlayConfig.episodeBadgeStyle === "ribbon_flag") {
              return (
                <span
                  style={{
                    ...commonFont,
                    backgroundColor: theme.accentBg,
                    color: theme.accentText,
                    border: `1.5px solid ${theme.accentBorder}`,
                    boxShadow: `0 0 14px ${theme.glow}`,
                    clipPath: "polygon(8% 0%, 100% 0%, 92% 100%, 0% 100%)",
                    padding: `${Math.max(2, Math.round(7 * unit))}px ${Math.max(12, Math.round(24 * unit))}px`,
                  }}
                  className="inline-block font-extrabold tracking-wide whitespace-nowrap"
                >
                  {epLabel}
                </span>
              );
            }
            if (titleOverlayConfig.episodeBadgeStyle === "box_stamp") {
              return (
                <span
                  style={{
                    ...commonFont,
                    backgroundColor: theme.accentBg,
                    color: theme.accentText,
                    border: `2px solid ${theme.accentBorder}`,
                  }}
                  className="inline-block rounded-md font-extrabold tracking-wide whitespace-nowrap shadow"
                >
                  {epLabel}
                </span>
              );
            }
            if (titleOverlayConfig.episodeBadgeStyle === "neon_tag") {
              return (
                <span
                  style={{
                    ...commonFont,
                    backgroundColor: "rgba(10, 15, 28, 0.78)",
                    color: theme.titleColor,
                    border: `2px solid ${theme.accentBorder}`,
                    boxShadow: `0 0 14px ${theme.glow}`,
                  }}
                  className="inline-block rounded-lg font-extrabold tracking-wide whitespace-nowrap"
                >
                  {epLabel}
                </span>
              );
            }
            if (titleOverlayConfig.episodeBadgeStyle === "minimal_sep") {
              return (
                <span
                  style={{
                    ...commonFont,
                    backgroundColor: "rgba(0, 0, 0, 0.48)",
                    color: theme.titleColor,
                  }}
                  className="inline-block rounded font-bold whitespace-nowrap"
                >
                  {epLabel}
                </span>
              );
            }
            return (
              <span
                style={{
                  ...commonFont,
                  background: `linear-gradient(135deg, ${theme.accentBorder}, ${theme.accentBg})`,
                  color: theme.accentText,
                  boxShadow: `0 0 14px ${theme.glow}`,
                }}
                className="inline-block rounded-full font-extrabold tracking-wide whitespace-nowrap"
              >
                {epLabel}
              </span>
            );
          };

          return (
            <div
              ref={titleBoxRef}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleStartTitleMove}
              style={{
                left: `${titleOverlayConfig.xPct}%`,
                top: `${titleOverlayConfig.yPct}%`,
                maxWidth: `${Math.round(Math.min(stageDims.width * 0.86, 940 * unit))}px`,
                transform: `translate(-50%, -50%) scale(${titleOverlayConfig.scale})`,
                opacity: titleOverlayConfig.opacity,
              }}
              className={`group/title absolute z-30 select-none touch-none cursor-grab active:cursor-grabbing rounded-xl border transition-colors ${
                titleDragState || isTitlePickerOpen
                  ? "border-violet-400/85"
                  : "border-transparent hover:border-violet-400/65"
              }`}
              title="អូសដើម្បីផ្លាស់ទីចំណងជើង · ទាញជ្រុងដើម្បីប្ដូរទំហំ"
            >
              <div
                onPointerDown={handleStartTitleResize}
                className={`absolute -top-1.5 -left-1.5 w-2.5 h-2.5 rounded-sm bg-violet-400 border border-slate-950 cursor-nwse-resize z-40 transition-opacity ${
                  titleDragState ? "opacity-100" : "opacity-0 group-hover/title:opacity-100"
                }`}
              />
              <div
                onPointerDown={handleStartTitleResize}
                className={`absolute -bottom-1.5 -right-1.5 w-2.5 h-2.5 rounded-sm bg-violet-400 border border-slate-950 cursor-nwse-resize z-40 transition-opacity ${
                  titleDragState ? "opacity-100" : "opacity-0 group-hover/title:opacity-100"
                }`}
              />

              {titleDragState && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/95 border border-violet-400/60 text-[10px] font-mono-tabular text-violet-200 whitespace-nowrap pointer-events-none shadow z-40">
                  {titleDragState.type === "move"
                    ? `X ${Math.round(titleOverlayConfig.xPct)}% · Y ${Math.round(titleOverlayConfig.yPct)}%`
                    : `ទំហំ ${Math.round(titleOverlayConfig.scale * 100)}%`}
                </div>
              )}

              <div
                style={{
                  ...cardStyleObj,
                  padding: hasCard
                    ? `${Math.max(8, Math.round(18 * unit))}px ${Math.max(12, Math.round(28 * unit))}px`
                    : `${Math.max(6, Math.round(12 * unit))}px ${Math.max(10, Math.round(20 * unit))}px`,
                }}
                className={`relative flex flex-col ${alignItemsCls} gap-1.5 overflow-hidden ${
                  hasCard ? "rounded-2xl border" : "rounded-xl"
                } ${!isShimmer ? animCls : "animate-logo-shimmer"}`}
              >
                {titleOverlayConfig.style === "crimson_drama" && (
                  <div
                    style={{ backgroundColor: theme.accentBorder }}
                    className="absolute top-0 left-5 right-5 h-[2px] rounded-full opacity-90"
                  />
                )}
                {titleOverlayConfig.style === "royal_banner" && (
                  <div
                    style={{ backgroundColor: theme.accentBg }}
                    className={`absolute top-2.5 bottom-2.5 w-1.5 rounded-full ${
                      align === "right" ? "right-2" : "left-2"
                    }`}
                  />
                )}

                <div
                  className={`flex flex-col ${alignItemsCls} gap-1.5 ${
                    titleOverlayConfig.style === "royal_banner"
                      ? align === "right"
                        ? "pr-3"
                        : "pl-3"
                      : ""
                  }`}
                >
                  {renderEpBadge()}

                  {titleText && (
                    <div
                      style={{
                        fontSize: `${titleFontPx}px`,
                        lineHeight: 1.24,
                        backgroundImage:
                          titleOverlayConfig.style === "imperial_gold" ||
                          titleOverlayConfig.style === "outline_clean"
                            ? `linear-gradient(180deg, ${theme.titleColor}, ${theme.titleColorEnd})`
                            : `linear-gradient(180deg, #FFFFFF, ${theme.titleColor})`,
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        WebkitTextStroke:
                          strokePx > 0 ? `${strokePx}px ${theme.stroke}` : undefined,
                        filter:
                          titleOverlayConfig.style === "cinema_neon"
                            ? `drop-shadow(0 0 12px ${theme.glow}) drop-shadow(0 2px 4px rgba(0,0,0,0.9))`
                            : "drop-shadow(0 3px 6px rgba(0,0,0,0.92))",
                      }}
                      className="font-extrabold tracking-tight whitespace-pre-wrap"
                    >
                      {titleText}
                      {isInlineClean && (
                        <span
                          style={{
                            fontSize: `${epFontPx}px`,
                            color: theme.accentBorder,
                            WebkitTextFillColor: theme.accentBorder,
                          }}
                          className="ml-2 font-extrabold"
                        >
                          · {epLabel}
                        </span>
                      )}
                    </div>
                  )}

                  {titleOverlayConfig.style === "imperial_gold" && titleText && (
                    <div
                      style={{
                        width: `${Math.max(60, Math.round(240 * unit))}px`,
                        height: `${Math.max(2, Math.round(3 * unit))}px`,
                        background: `linear-gradient(90deg, ${
                          align === "right" ? "transparent" : theme.accentBorder
                        }, ${theme.titleColor}, ${
                          align === "left" ? "transparent" : theme.accentBorder
                        })`,
                        boxShadow: `0 0 10px ${theme.glow}`,
                      }}
                      className="rounded-full"
                    />
                  )}

                  {subtitleText && (
                    <div
                      style={{
                        fontSize: `${subFontPx}px`,
                        lineHeight: 1.3,
                        color: theme.subtitleColor,
                        textShadow: `0 2px 6px rgba(0,0,0,0.92)`,
                      }}
                      className="font-semibold whitespace-pre-wrap"
                    >
                      {subtitleText}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        }}
        />

        {/* Interactive Draggable & Resizable Subtitle Overlay (Clock-isolated for zero stage re-renders) */}
        <LiveSubtitleOverlay
          cues={effectiveCues}
          fallbackCue={activeCue}
          playbackClock={playbackClock}
          fallbackTime={currentTime}
          showSubtitles={showSubtitles}
          showBilingual={showBilingual}
          subtitleTransform={subtitleTransform}
          subtitleBg={subtitleBg}
          subtitleStyle={subtitleStyle}
          waveformPeaks={waveformPeaks}
          peaksPerSec={peaksPerSec}
          subtitleBoxRef={subtitleBoxRef}
          isDraggingOrResizing={Boolean(dragState)}
          dragType={dragState?.type}
          onStartMove={handleStartMove}
          onStartResize={handleStartResize}
        />

        {/* Full-Video-Frame Mesh & Lively Signal Wave Overlay while Listening, Synthesizing, or Rendering */}
        {listenOverlayState?.active && (
          <AudioMeshWaveOverlay
            state={listenOverlayState}
            waveformPeaks={waveformPeaks}
            onCancel={onCancelListen}
            liveMonitorAudio={liveMonitorAudio}
            onToggleLiveMonitorAudio={onToggleLiveMonitorAudio}
            onFlushLiveUtterance={onFlushLiveUtterance}
            renderVariant="minimal-glow-ring"
          />
        )}

        {/* Subtle Center Play/Pause Hint on Pause */}
        {!isPlaying && !listenOverlayState?.active && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <div className="w-16 h-16 glass-3d-orb glass-3d-orb-amber flex items-center justify-center text-white shadow-2xl">
              <Play className="w-7 h-7 ml-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" />
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Scrubbing Progress Bar */}
      <div className="px-4 pt-3 pb-1 bg-[#101520]">
        <input
          ref={scrubRangeRef}
          type="range"
          min={0}
          max={Math.max(1, duration)}
          step={0.05}
          defaultValue={Math.min(duration, playbackClock ? playbackClock.getTime() : currentTime)}
          onPointerDown={() => {
            isScrubInputActiveRef.current = true;
          }}
          onPointerUp={() => {
            isScrubInputActiveRef.current = false;
          }}
          onPointerCancel={() => {
            isScrubInputActiveRef.current = false;
          }}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="ទីតាំងវីដេអូ"
          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
        />
      </div>

      {/* Transport & Audio Mixing Console */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 bg-[#101520] border-t border-white/5">
        {/* Playback Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevCue}
            className="w-9 h-9 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
            title="ឃ្លាមុន"
          >
            <SkipBack className="w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className="px-4 py-2 glass-3d-orb glass-3d-orb-amber text-amber-200 font-semibold text-xs flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                <span>ផ្អាក</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                <span>ចាក់មើល</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNextCue}
            className="w-9 h-9 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
            title="ឃ្លាបន្ទាប់"
          >
            <SkipForward className="w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
          </button>

          <div className="ml-2 font-mono-tabular text-xs text-slate-300 whitespace-nowrap">
            <span ref={timecodeRef} className="text-white font-semibold">
              {formatTimecode(playbackClock ? playbackClock.getTime() : currentTime)}
            </span>
            <span className="text-slate-500 mx-1">/</span>
            <span className="text-slate-400">{formatTimecode(duration)}</span>
          </div>
        </div>

        {/* Audio Mixers: Original vs Clean BGM vs Khmer Dub + Speed */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          {hasCleanBgm && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleUseBgmOnly(false)}
                className={`px-3 py-1.5 glass-3d-orb text-[11px] font-medium hover:scale-105 whitespace-nowrap ${
                  !useBgmOnly
                    ? "glass-3d-orb-sky text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <span>សំឡេងដើម</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleUseBgmOnly(true)}
                className={`px-3 py-1.5 glass-3d-orb text-[11px] font-medium flex items-center gap-1 hover:scale-105 whitespace-nowrap ${
                  useBgmOnly
                    ? "glass-3d-orb-emerald text-emerald-200"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Music className="w-3 h-3" />
                <span>ភ្លេងសុទ្ធ</span>
              </button>
              <button
                type="button"
                onClick={onDownloadCleanBgm}
                title="ទាញយកភ្លេងសុទ្ធ (.WAV)"
                className="w-8 h-8 glass-3d-orb text-slate-200 hover:text-amber-300 flex items-center justify-center hover:scale-105"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeOriginalVolume(originalVolume > 0 ? 0 : 0.25)}
              className="w-8 h-8 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
              title="បិទ/បើកសំឡេងដើម ឬភ្លេង"
            >
              {originalVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <span className="text-slate-400 whitespace-nowrap">
              {hasCleanBgm && useBgmOnly ? "ភ្លេង BGM" : "សំឡេងដើម"}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={originalVolume}
              onChange={(e) => onChangeOriginalVolume(Number(e.target.value))}
              className="w-16 accent-slate-400 cursor-pointer"
            />
            <span className="font-mono-tabular w-8 text-right text-slate-400">
              {Math.round(originalVolume * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-amber-300 whitespace-nowrap">សំឡេងខ្មែរ</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={dubVolume}
              onChange={(e) => onChangeDubVolume(Number(e.target.value))}
              className="w-16 accent-amber-500 cursor-pointer"
            />
            <span className="font-mono-tabular w-8 text-right text-amber-300">
              {Math.round(dubVolume * 100)}%
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleAutoDucking}
            className={`px-3 py-1.5 glass-3d-orb text-xs font-medium hover:scale-105 whitespace-nowrap shrink-0 ${
              autoDucking
                ? "glass-3d-orb-emerald text-emerald-200"
                : "text-slate-300"
            }`}
            title="បន្ថយសំឡេងដើមដោយស្វ័យប្រវត្តិពេលសំឡេងខ្មែរកំពុងនិយាយ"
          >
            <span>Auto-Duck {autoDucking ? "ON" : "OFF"}</span>
          </button>

          <select
            value={playbackSpeed}
            onChange={(e) => onChangePlaybackSpeed(Number(e.target.value))}
            aria-label="ល្បឿនចាក់"
            className="px-3 py-1.5 glass-3d-select text-xs font-mono-tabular text-slate-100 cursor-pointer"
          >
            <option value={0.75} className="bg-[#0B0E14] text-white">0.75x</option>
            <option value={1} className="bg-[#0B0E14] text-white">1.0x</option>
            <option value={1.25} className="bg-[#0B0E14] text-white">1.25x</option>
          </select>
        </div>
      </div>

      {/* Organized Studio Controls Dock Below Video (3 Compact Functional Groups) */}
      <div className="px-2 py-1 bg-[#0F141E] border-t border-white/10 flex flex-wrap items-center justify-between gap-1">
        {/* Group 1: Frame Aspect, Resolution & View */}
        <div className="flex items-center gap-1 px-1 py-0.5 rounded-lg bg-white/[0.025] border border-white/[0.06] shrink-0">
          <select
            value={platformFormat}
            onChange={(e) => onChangePlatformFormat(e.target.value as PlatformFormat)}
            aria-label="ទំហំបណ្តាញសង្គម"
            className="h-6 px-1.5 glass-3d-select text-[10px] leading-none text-slate-100 cursor-pointer max-w-[94px] truncate"
          >
            {Object.values(PLATFORM_PRESETS).map((p) => (
              <option key={p.key} value={p.key} className="bg-[#0B0E14] text-white">
                {p.key === "auto"
                  ? `ស្វ័យ (${renderDims.ratioLabel})`
                  : `${p.label} (${p.ratioLabel})`}
              </option>
            ))}
          </select>

          <select
            value={resolutionTier}
            onChange={(e) => onChangeResolutionTier(e.target.value as ResolutionTier)}
            aria-label="កម្រិតច្បាស់"
            className="h-6 px-1.5 glass-3d-select text-[10px] leading-none font-mono-tabular text-amber-300 cursor-pointer max-w-[72px]"
          >
            {Object.values(RESOLUTION_PRESETS).map((r) => (
              <option key={r.key} value={r.key} className="bg-[#0B0E14] text-amber-300">
                {r.label}
              </option>
            ))}
          </select>

          {isPortraitOrSquare && (
            <button
              type="button"
              onClick={() =>
                onChangeVideoFitMode(videoFitMode === "blur-fit" ? "crop-fill" : "blur-fit")
              }
              onMouseEnter={(e) => showStageTooltip("fit-mode", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className="h-6 px-1.5 glass-3d-orb text-[10px] leading-none text-slate-200 hover:text-white whitespace-nowrap shrink-0 flex items-center gap-1 hover:scale-105"
            >
              <Crop className="w-2.5 h-2.5 shrink-0" />
              <span>{videoFitMode === "blur-fit" ? "ស៊ុមព្រាល" : "កាត់ពេញ"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheater}
            onMouseEnter={(e) => showStageTooltip("theater-toggle", e.currentTarget)}
            onMouseLeave={hideStageTooltip}
            className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap shrink-0 flex items-center gap-1 ${
              isTheater
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-200 hover:text-white"
            }`}
          >
            {isTheater ? (
              <>
                <Minimize2 className="w-2.5 h-2.5" />
                <span>បង្រួម</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-2.5 h-2.5" />
                <span>Theater</span>
              </>
            )}
          </button>
        </div>

        {/* Group 2: Subtitle Visibility, Language, Style, Size & Background */}
        <div className="flex items-center gap-1 px-1 py-0.5 rounded-lg bg-white/[0.025] border border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={onToggleSubtitles}
            onMouseEnter={(e) => showStageTooltip("subtitles-toggle", e.currentTarget)}
            onMouseLeave={hideStageTooltip}
            aria-pressed={showSubtitles}
            className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap shrink-0 flex items-center gap-1 ${
              showSubtitles
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {showSubtitles ? (
              <Eye className="w-2.5 h-2.5" />
            ) : (
              <EyeOff className="w-2.5 h-2.5 text-rose-400" />
            )}
            <span>{showSubtitles ? "បើកអក្សរ" : "បិទអក្សរ"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleBilingual}
            onMouseEnter={(e) => showStageTooltip("bilingual", e.currentTarget)}
            onMouseLeave={hideStageTooltip}
            className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap shrink-0 flex items-center gap-1 transition-opacity ${
              !showSubtitles ? "opacity-45" : ""
            } ${
              showBilingual
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-200 hover:text-white"
            }`}
          >
            <Subtitles className="w-2.5 h-2.5" />
            <span>{showBilingual ? "ចិន+ខ្មែរ" : "តែខ្មែរ"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSubtitleStyle}
            onMouseEnter={(e) => showStageTooltip("subtitle-style", e.currentTarget)}
            onMouseLeave={hideStageTooltip}
            className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap shrink-0 flex items-center gap-1 transition-opacity ${
              !showSubtitles ? "opacity-45" : ""
            } ${
              subtitleStyle === "kinetic"
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-200 hover:text-white"
            }`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            <span>{subtitleStyle === "kinetic" ? "អក្សរលោត" : "ធម្មតា"}</span>
          </button>

          {/* Compact Subtitle Size Control (- / % / +) */}
          <div className={`flex items-center gap-0.5 shrink-0 transition-opacity ${!showSubtitles ? "opacity-45" : ""}`}>
            <button
              type="button"
              onClick={() => adjustScale(-0.15)}
              onMouseEnter={(e) => showStageTooltip("scale-down", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className="w-5 h-5 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={cycleScalePreset}
              onMouseEnter={(e) => showStageTooltip("scale-preset", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className="h-5 px-1.5 glass-3d-orb text-[10px] leading-none font-mono-tabular text-slate-100 hover:text-white hover:scale-105 whitespace-nowrap flex items-center"
            >
              <span>{Math.round(subtitleTransform.scale * 100)}%</span>
            </button>
            <button
              type="button"
              onClick={() => adjustScale(0.15)}
              onMouseEnter={(e) => showStageTooltip("scale-up", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className="w-5 h-5 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Subtitle Background Color & Soft Feathered Edge Picker (opens upward) */}
          <div ref={bgPickerRef} className={`relative shrink-0 transition-opacity ${!showSubtitles ? "opacity-45" : ""}`}>
            <button
              type="button"
              onClick={() => {
                hideStageTooltip();
                setIsBgPickerOpen((o) => !o);
              }}
              onMouseEnter={(e) => showStageTooltip("subtitle-bg", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap flex items-center gap-1 ${
                isBgPickerOpen
                  ? "glass-3d-orb-amber text-amber-200"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full border border-white/40 shrink-0"
                style={{
                  backgroundColor:
                    subtitleBg.color === "transparent"
                      ? "transparent"
                      : subtitleBg.color,
                }}
              />
              <Palette className="w-2.5 h-2.5" />
              <span>ផ្ទៃអក្សរ</span>
            </button>

            {isBgPickerOpen && (
              <div className="absolute left-0 sm:left-1/2 sm:-translate-x-1/2 bottom-full mb-2 w-64 max-w-[calc(100vw-2rem)] p-3 rounded-lg bg-[#0F141E] border border-white/15 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    ពណ៌ខាងក្រោយអក្សរ
                  </span>
                  <span className="text-[10px] text-amber-300">
                    គែមខាងៗស្រមោលថ្លា
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {SUBTITLE_BG_PRESETS.map((preset) => {
                    const isActive =
                      subtitleBg.color.toLowerCase() === preset.color.toLowerCase();
                    const isNone = preset.color === "transparent";
                    return (
                      <button
                        key={preset.color}
                        type="button"
                        onClick={() =>
                          onChangeSubtitleBg({
                            color: preset.color,
                            opacity: isNone
                              ? subtitleBg.opacity
                              : Math.max(0.35, subtitleBg.opacity || 0.72),
                          })
                        }
                        title={preset.label}
                        className={`h-7 rounded border text-[10px] font-medium flex items-center justify-center transition-all ${
                          isActive
                            ? "border-amber-400 ring-1 ring-amber-400"
                            : "border-white/20 hover:border-white/50"
                        }`}
                        style={{
                          backgroundColor: isNone ? "#0B0E14" : preset.color,
                        }}
                      >
                        {isNone ? (
                          <span className="text-slate-300">ថ្លា</span>
                        ) : isActive ? (
                          <span className="w-2 h-2 rounded-full bg-amber-300" />
                        ) : null}
                      </button>
                    );
                  })}

                  <label
                    title="ជ្រើសរើសពណ៌ផ្ទាល់ខ្លួន"
                    className="h-7 rounded border border-white/20 hover:border-amber-400/70 bg-white/5 flex items-center justify-center cursor-pointer text-[10px] text-slate-200 overflow-hidden"
                  >
                    <span>ផ្សេង</span>
                    <input
                      type="color"
                      value={
                        subtitleBg.color === "transparent"
                          ? "#000000"
                          : subtitleBg.color
                      }
                      onChange={(e) =>
                        onChangeSubtitleBg({
                          color: e.target.value,
                          opacity: Math.max(0.35, subtitleBg.opacity || 0.72),
                        })
                      }
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>កម្រិតស្រមោលថ្លា</span>
                    <span className="font-mono-tabular text-amber-300">
                      {subtitleBg.color === "transparent"
                        ? "0%"
                        : `${Math.round(subtitleBg.opacity * 100)}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.95}
                    step={0.05}
                    disabled={subtitleBg.color === "transparent"}
                    value={
                      subtitleBg.color === "transparent" ? 0 : subtitleBg.opacity
                    }
                    onChange={(e) =>
                      onChangeSubtitleBg({
                        ...subtitleBg,
                        opacity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>
            )}
          </div>

          {isCustomTransform && (
            <button
              type="button"
              onClick={() => onChangeSubtitleTransform(DEFAULT_SUBTITLE_TRANSFORM)}
              onMouseEnter={(e) => showStageTooltip("reset-center", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className="h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb text-slate-200 hover:text-amber-200 hover:scale-105 whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>កណ្តាល</span>
            </button>
          )}
        </div>

        {/* Group 3: Video Overlays (Text Eraser, Logo, Ad Banner — popovers open upward) */}
        <div className="flex items-center gap-1 px-1 py-0.5 rounded-lg bg-white/[0.025] border border-white/[0.06] shrink-0">
          {/* Original Hardcoded Video Text Eraser (Transparent Feathered Perimeter) */}
          <div ref={maskPickerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                hideStageTooltip();
                setIsMaskPickerOpen((o) => !o);
              }}
              onMouseEnter={(e) => showStageTooltip("text-mask", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap flex items-center gap-1 ${
                textMaskConfig.enabled
                  ? "glass-3d-orb-emerald text-emerald-200"
                  : isMaskPickerOpen
                  ? "glass-3d-orb-sky text-white"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Eraser className="w-2.5 h-2.5" />
              <span>លុបអក្សរដើម</span>
            </button>

            {isMaskPickerOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 bottom-full mb-2 w-80 max-w-[calc(100vw-2rem)] p-3.5 rounded-lg bg-[#0F141E] border border-white/15 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      លុបអក្សរក្នុងវីដេអូដើម
                    </div>
                    <div className="text-[10px] text-emerald-300">
                      គែមខាងៗជុំវិញពណ៌ថ្លា រលាយចូលផ្ទៃវីដេអូ
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTextMaskConfig({
                        ...textMaskConfig,
                        enabled: !textMaskConfig.enabled,
                      })
                    }
                    className={`px-3 py-1 glass-3d-orb text-[11px] font-semibold whitespace-nowrap ${
                      textMaskConfig.enabled
                        ? "glass-3d-orb-emerald text-emerald-200"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    <span>{textMaskConfig.enabled ? "កំពុងបើក" : "បើកលុបអក្សរ"}</span>
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ទីតាំងអក្សរដើម</span>
                    <span className="font-mono-tabular text-slate-400">
                      {Math.round(textMaskConfig.widthPct)}%×{Math.round(textMaskConfig.heightPct)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TEXT_MASK_PRESETS.map((p) => {
                      const active = textMaskConfig.positionPreset === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() =>
                            onChangeTextMaskConfig({
                              ...textMaskConfig,
                              enabled: true,
                              positionPreset: p.key,
                              xPct: p.xPct,
                              yPct: p.yPct,
                              widthPct: p.widthPct,
                              heightPct: p.heightPct,
                            })
                          }
                          className={`px-2 py-1.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-emerald-500 text-slate-950 border-emerald-400 font-semibold"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Blur Strength & Feathered Edge Sliders */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>កម្រិតព្រាល</span>
                      <span className="font-mono-tabular text-emerald-300">
                        {textMaskConfig.blurStrength}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={36}
                      step={2}
                      value={textMaskConfig.blurStrength}
                      onChange={(e) =>
                        onChangeTextMaskConfig({
                          ...textMaskConfig,
                          enabled: true,
                          blurStrength: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>គែមថ្លាជុំវិញ</span>
                      <span className="font-mono-tabular text-emerald-300">
                        {textMaskConfig.featherPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={48}
                      step={2}
                      value={textMaskConfig.featherPct}
                      onChange={(e) =>
                        onChangeTextMaskConfig({
                          ...textMaskConfig,
                          enabled: true,
                          featherPct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Width & Height Sliders */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>ទទឹងតំបន់</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round(textMaskConfig.widthPct)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={1}
                      value={textMaskConfig.widthPct}
                      onChange={(e) =>
                        onChangeTextMaskConfig({
                          ...textMaskConfig,
                          enabled: true,
                          positionPreset: "custom",
                          widthPct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>កម្ពស់តំបន់</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round(textMaskConfig.heightPct)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={45}
                      step={0.5}
                      value={textMaskConfig.heightPct}
                      onChange={(e) =>
                        onChangeTextMaskConfig({
                          ...textMaskConfig,
                          enabled: true,
                          positionPreset: "custom",
                          heightPct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-white/10">
                  <span className="text-[10px] text-slate-400">
                    អូស ឬទាញជ្រុងលើផ្ទាំងវីដេអូដើម្បីតម្រង់
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTextMaskConfig({
                        ...DEFAULT_TEXT_MASK_CONFIG,
                        enabled: textMaskConfig.enabled,
                      })
                    }
                    className="text-[11px] text-amber-300 hover:text-amber-200 whitespace-nowrap"
                  >
                    កំណត់ដើម
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Logo Overlay Studio Picker (opens upward) */}
          <div ref={logoPickerRef} className="relative shrink-0">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadLogoFile(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => {
                hideStageTooltip();
                setIsLogoPickerOpen((o) => !o);
              }}
              onMouseEnter={(e) => showStageTooltip("logo-overlay", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap flex items-center gap-1 ${
                logoConfig.enabled
                  ? "glass-3d-orb-amber text-amber-200"
                  : isLogoPickerOpen
                  ? "glass-3d-orb-sky text-white"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Stamp className="w-2.5 h-2.5" />
              <span>Logo</span>
            </button>

            {isLogoPickerOpen && (
              <div className="absolute right-0 bottom-full mb-2 w-80 max-w-[calc(100vw-2rem)] p-3.5 rounded-lg bg-[#0F141E] border border-white/15 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-xs font-semibold text-white">
                    កម្មវិធីដាក់ Logo លើវីដេអូ
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLogoConfig({
                        ...logoConfig,
                        enabled: !logoConfig.enabled,
                      })
                    }
                    className={`px-3 py-1 glass-3d-orb text-[11px] font-semibold whitespace-nowrap ${
                      logoConfig.enabled
                        ? "glass-3d-orb-amber text-amber-200"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    <span>{logoConfig.enabled ? "កំពុងបើក" : "បើក Logo"}</span>
                  </button>
                </div>

                {/* Upload Logo Image + Brand Text */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="flex-1 px-3 py-1.5 glass-3d-orb text-xs text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {logoConfig.imageUrl ? "ប្តូររូបភាព Logo" : "ផ្ទុករូបភាព Logo"}
                      </span>
                    </button>
                    {logoConfig.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeLogoConfig({ ...logoConfig, imageUrl: null })
                        }
                        title="លុបរូបភាព Logo"
                        className="w-8 h-8 glass-3d-orb glass-3d-orb-rose text-rose-200 hover:text-white flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={logoConfig.brandText}
                      onChange={(e) =>
                        onChangeLogoConfig({
                          ...logoConfig,
                          brandText: e.target.value,
                          enabled: e.target.value.trim() ? true : logoConfig.enabled,
                        })
                      }
                      placeholder="ឈ្មោះឆានែល / អក្សរ Logo"
                      className="flex-1 min-w-0 px-2.5 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      {["#FCD34D", "#FFFFFF", "#38BDF8", "#FB7185"].map((clr) => (
                        <button
                          key={clr}
                          type="button"
                          onClick={() =>
                            onChangeLogoConfig({ ...logoConfig, textColor: clr })
                          }
                          aria-label={`ពណ៌អក្សរ ${clr}`}
                          className={`w-5 h-5 rounded border transition-transform ${
                            logoConfig.textColor === clr
                              ? "border-white scale-110"
                              : "border-white/25"
                          }`}
                          style={{ backgroundColor: clr }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Logo Shape Style */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ស្ទីលរូបរាង Logo
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {LOGO_SHAPE_PRESETS.map((s) => {
                      const active = logoConfig.shape === s.key;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() =>
                            onChangeLogoConfig({
                              ...logoConfig,
                              enabled: true,
                              shape: s.key as LogoShapeStyle,
                            })
                          }
                          className={`px-2 py-1.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500/20 border-amber-400 text-amber-300"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Logo Animation Style */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ស្ទីលចលនា Logo
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {LOGO_ANIMATION_PRESETS.map((a) => {
                      const active = logoConfig.animation === a.key;
                      return (
                        <button
                          key={a.key}
                          type="button"
                          onClick={() =>
                            onChangeLogoConfig({
                              ...logoConfig,
                              enabled: true,
                              animation: a.key as LogoAnimationStyle,
                            })
                          }
                          className={`px-1.5 py-1.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500/20 border-amber-400 text-amber-300"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Logo Position Presets + Custom Drag Hint */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ទីតាំង Logo</span>
                    <span className="font-mono-tabular text-slate-400">
                      X {Math.round(logoConfig.xPct)}% · Y {Math.round(logoConfig.yPct)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {LOGO_POSITION_PRESETS.map((pos) => {
                      const active = logoConfig.positionPreset === pos.key;
                      return (
                        <button
                          key={pos.key}
                          type="button"
                          onClick={() =>
                            onChangeLogoConfig({
                              ...logoConfig,
                              enabled: true,
                              positionPreset: pos.key,
                              xPct: pos.xPct,
                              yPct: pos.yPct,
                            })
                          }
                          className={`px-2 py-1.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Logo Size & Opacity */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>ទំហំ</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(logoConfig.sizePct)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={38}
                      step={0.5}
                      value={logoConfig.sizePct}
                      onChange={(e) =>
                        onChangeLogoConfig({
                          ...logoConfig,
                          sizePct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>ភាពថ្លា</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(logoConfig.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={logoConfig.opacity}
                      onChange={(e) =>
                        onChangeLogoConfig({
                          ...logoConfig,
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Standard Commercial Ad Banner Studio Picker (opens upward) */}
          <div ref={adPickerRef} className="relative shrink-0">
            <input
              ref={adImgInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadAdImage(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => {
                hideStageTooltip();
                setIsAdPickerOpen((o) => !o);
              }}
              onMouseEnter={(e) => showStageTooltip("ad-banner", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap flex items-center gap-1 ${
                adBannerConfig.enabled
                  ? "glass-3d-orb-amber text-amber-200"
                  : isAdPickerOpen
                  ? "glass-3d-orb-sky text-white"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Megaphone className="w-2.5 h-2.5" />
              <span>ពាណិជ្ជកម្ម</span>
            </button>

            {isAdPickerOpen && (
              <div className="absolute right-0 bottom-full mb-2 w-[340px] max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto p-3.5 rounded-lg bg-[#0F141E] border border-white/15 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-xs font-semibold text-white">
                    ផ្ទាំងដាក់ពាណិជ្ជកម្ម ស្តង់ដា
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeAdBannerConfig({
                        ...adBannerConfig,
                        enabled: !adBannerConfig.enabled,
                      })
                    }
                    className={`px-3 py-1 glass-3d-orb text-[11px] font-semibold whitespace-nowrap ${
                      adBannerConfig.enabled
                        ? "glass-3d-orb-amber text-amber-200"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    <span>{adBannerConfig.enabled ? "កំពុងបើក" : "បើកផ្ទាំង"}</span>
                  </button>
                </div>

                {/* Upload Product / Sponsor Image, GIF, or Video */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adImgInputRef.current?.click()}
                    className="flex-1 px-3 py-1.5 glass-3d-orb text-xs text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {adBannerConfig.imageUrl
                        ? "ប្តូររូបភាព / GIF / វីដេអូ"
                        : "ផ្ទុករូបភាព / GIF / វីដេអូ Banner"}
                    </span>
                  </button>
                  {adBannerConfig.imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (adBannerConfig.imageUrl?.startsWith("blob:")) {
                          URL.revokeObjectURL(adBannerConfig.imageUrl);
                        }
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          imageUrl: null,
                          mediaKind: "image",
                        });
                      }}
                      title="លុបរូបភាព/វីដេអូផលិតផល"
                      className="w-8 h-8 glass-3d-orb glass-3d-orb-rose text-rose-200 hover:text-white flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Ad Text Content */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={adBannerConfig.sponsorBadge}
                      onChange={(e) =>
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          sponsorBadge: e.target.value,
                        })
                      }
                      placeholder="ស្លាក (ឧ. ឧបត្ថម្ភដោយ)"
                      className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <input
                      type="text"
                      value={adBannerConfig.ctaText}
                      onChange={(e) =>
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          ctaText: e.target.value,
                        })
                      }
                      placeholder="ប៊ូតុង (ឧ. ទិញឥឡូវ)"
                      className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <input
                    type="text"
                    value={adBannerConfig.headline}
                    onChange={(e) =>
                      onChangeAdBannerConfig({
                        ...adBannerConfig,
                        headline: e.target.value,
                      })
                    }
                    placeholder="ចំណងជើងពាណិជ្ជកម្ម"
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={adBannerConfig.subtext}
                    onChange={(e) =>
                      onChangeAdBannerConfig({
                        ...adBannerConfig,
                        subtext: e.target.value,
                      })
                    }
                    placeholder="ព័ត៌មានទំនាក់ទំនង / លេខទូរស័ព្ទ / Telegram"
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* Standard Ad Layouts */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ទម្រង់ផ្ទាំងពាណិជ្ជកម្មស្តង់ដា
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {AD_LAYOUT_PRESETS.map((lay) => {
                      const active = adBannerConfig.layout === lay.key;
                      return (
                        <button
                          key={lay.key}
                          type="button"
                          onClick={() =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              enabled: true,
                              layout: lay.key as AdBannerLayoutStyle,
                              positionPreset: lay.defaultPos,
                              xPct: lay.xPct,
                              yPct: lay.yPct,
                            })
                          }
                          className={`px-2 py-1.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500/20 border-amber-400 text-amber-300"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          } ${lay.key === "image_banner" ? "col-span-2" : ""}`}
                        >
                          {lay.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Product Image / Banner Motion */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ចលនារូបភាពផលិតផល / Banner
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {AD_MEDIA_ANIMATION_PRESETS.map((m) => {
                      const active = (adBannerConfig.imageAnimation || "none") === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              enabled: true,
                              imageAnimation: m.key as AdMediaAnimationStyle,
                            })
                          }
                          className={`px-1.5 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500/20 border-amber-400 text-amber-300"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Banner Container Motion */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ចលនាផ្ទាំងពាណិជ្ជកម្ម
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {AD_BANNER_MOTION_PRESETS.map((m) => {
                      const active = (adBannerConfig.bannerAnimation || "none") === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              enabled: true,
                              bannerAnimation: m.key as AdBannerMotionStyle,
                            })
                          }
                          className={`px-1 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500/20 border-amber-400 text-amber-300"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Standard Color Themes */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ពណ៌ស្តង់ដា
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(Object.keys(AD_THEME_PRESETS) as AdBannerThemeKey[]).map((key) => {
                      const th = AD_THEME_PRESETS[key];
                      const active = adBannerConfig.theme === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              enabled: true,
                              theme: key,
                            })
                          }
                          title={th.label}
                          className={`h-7 rounded border flex items-center justify-center transition-all ${
                            active
                              ? "border-amber-400 ring-1 ring-amber-400"
                              : "border-white/20 hover:border-white/45"
                          }`}
                          style={{ backgroundColor: th.bg }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: th.accentBg }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Position Presets */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ទីតាំងផ្ទាំង</span>
                    <span className="font-mono-tabular text-slate-400">
                      X {Math.round(adBannerConfig.xPct)}% · Y {Math.round(adBannerConfig.yPct)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {AD_POSITION_PRESETS.map((pos) => {
                      const active = adBannerConfig.positionPreset === pos.key;
                      return (
                        <button
                          key={pos.key}
                          type="button"
                          onClick={() =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              enabled: true,
                              positionPreset: pos.key,
                              xPct: pos.xPct,
                              yPct: pos.yPct,
                            })
                          }
                          className={`px-2 py-1.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Product Image / Banner Size */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>ទំហំរូបភាពផលិតផល / Banner</span>
                    <span className="font-mono-tabular text-amber-300">
                      {Math.round((adBannerConfig.imageScale ?? 1) * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0.7}
                      max={2.2}
                      step={0.05}
                      value={adBannerConfig.imageScale ?? 1}
                      onChange={(e) =>
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          enabled: true,
                          imageScale: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-amber-500 cursor-pointer"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      {[1, 1.4, 1.8, 2.2].map((preset) => {
                        const active = Math.abs((adBannerConfig.imageScale ?? 1) - preset) < 0.03;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              onChangeAdBannerConfig({
                                ...adBannerConfig,
                                enabled: true,
                                imageScale: preset,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular transition-colors whitespace-nowrap ${
                              active
                                ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                                : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                            }`}
                          >
                            {Math.round(preset * 100)}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Overall Scale, Opacity & Schedule */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>ទំហំផ្ទាំងរួម</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(adBannerConfig.scale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={adBannerConfig.scale}
                      onChange={(e) =>
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          scale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>ភាពថ្លា</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(adBannerConfig.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={1}
                      step={0.05}
                      value={adBannerConfig.opacity}
                      onChange={(e) =>
                        onChangeAdBannerConfig({
                          ...adBannerConfig,
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Display Schedule */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ពេលវេលាបង្ហាញ</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeAdBannerConfig({
                            ...adBannerConfig,
                            timingMode: "always",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          adBannerConfig.timingMode === "always"
                            ? "bg-amber-500 text-slate-950 font-semibold"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        បង្ហាញរហូត
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeAdBannerConfig({
                            ...adBannerConfig,
                            timingMode: "range",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          adBannerConfig.timingMode === "range"
                            ? "bg-amber-500 text-slate-950 font-semibold"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        កំណត់វេន
                      </button>
                    </div>
                  </div>
                  {adBannerConfig.timingMode === "range" && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0B0E14] border border-white/10 rounded px-2 py-1">
                        <span>ចាប់ពី (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={Math.max(1, duration)}
                          step={0.5}
                          value={adBannerConfig.startSec}
                          onChange={(e) =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              startSec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-14 bg-transparent text-right font-mono-tabular text-xs text-white focus:outline-none"
                        />
                      </label>
                      <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0B0E14] border border-white/10 rounded px-2 py-1">
                        <span>ដល់ (s)</span>
                        <input
                          type="number"
                          min={0.5}
                          max={Math.max(1, duration)}
                          step={0.5}
                          value={adBannerConfig.endSec}
                          onChange={(e) =>
                            onChangeAdBannerConfig({
                              ...adBannerConfig,
                              endSec: Math.max(
                                adBannerConfig.startSec + 0.5,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-14 bg-transparent text-right font-mono-tabular text-xs text-white focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Styled Video Title & Episode (ភាគទី00) Overlay Picker (opens upward) */}
          <div ref={titlePickerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                hideStageTooltip();
                setIsTitlePickerOpen((o) => !o);
              }}
              onMouseEnter={(e) => showStageTooltip("title-overlay", e.currentTarget)}
              onMouseLeave={hideStageTooltip}
              className={`h-6 px-1.5 text-[10px] leading-none font-medium glass-3d-orb hover:scale-105 whitespace-nowrap flex items-center gap-1 ${
                titleOverlayConfig.enabled
                  ? "glass-3d-orb-violet text-violet-200"
                  : isTitlePickerOpen
                  ? "glass-3d-orb-sky text-white"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Type className="w-2.5 h-2.5" />
              <span>
                {titleOverlayConfig.enabled && formatEpisodeLabel(titleOverlayConfig)
                  ? `ចំណងជើង · ${formatEpisodeLabel(titleOverlayConfig)}`
                  : "ចំណងជើង & ភាគ"}
              </span>
            </button>

            {isTitlePickerOpen && (
              <div className="absolute right-0 bottom-full mb-2 w-[360px] max-w-[calc(100vw-2rem)] max-h-[72vh] overflow-y-auto p-3.5 rounded-lg bg-[#0F141E] border border-white/15 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      ដាក់អក្សរចំណងជើងមានស្ទីល & ភាគទី00
                    </div>
                    <div className="text-[10px] text-violet-300">
                      បង្ហាញលើវីដេអូ និង Render ចូល MP4 ដោយស្វ័យប្រវត្តិ
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTitleOverlayConfig({
                        ...titleOverlayConfig,
                        enabled: !titleOverlayConfig.enabled,
                      })
                    }
                    className={`px-3 py-1 glass-3d-orb text-[11px] font-semibold whitespace-nowrap ${
                      titleOverlayConfig.enabled
                        ? "glass-3d-orb-violet text-violet-200"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    <span>{titleOverlayConfig.enabled ? "កំពុងបើក" : "បើកចំណងជើង"}</span>
                  </button>
                </div>

                {/* Title & Subtitle Inputs */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">អក្សរចំណងជើងរឿង</span>
                    {videoFilename && (
                      <button
                        type="button"
                        onClick={() => {
                          const sug = extractTitleSuggestionFromFilename(videoFilename);
                          onChangeTitleOverlayConfig({
                            ...titleOverlayConfig,
                            enabled: true,
                            titleText: sug.titleText,
                            episodeNumber:
                              sug.episodeNumber !== null
                                ? sug.episodeNumber
                                : titleOverlayConfig.episodeNumber,
                            episodeCustomText: "",
                          });
                        }}
                        className="text-[10px] text-amber-300 hover:text-amber-200 underline underline-offset-2 whitespace-nowrap"
                      >
                        ទាញពីឈ្មោះវីដេអូ
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={titleOverlayConfig.titleText}
                    onChange={(e) =>
                      onChangeTitleOverlayConfig({
                        ...titleOverlayConfig,
                        enabled: true,
                        titleText: e.target.value,
                      })
                    }
                    placeholder="ចំណងជើងវីដេអូ (ឧ. កំពូលរឿងភាគចិនពិសេស)"
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-400"
                  />
                  <input
                    type="text"
                    value={titleOverlayConfig.subtitleText}
                    onChange={(e) =>
                      onChangeTitleOverlayConfig({
                        ...titleOverlayConfig,
                        enabled: true,
                        subtitleText: e.target.value,
                      })
                    }
                    placeholder="ចំណងជើងរង (ស្រេចចិត្ត ឧ. បកប្រែ និងបញ្ចូលសំឡេងខ្មែរ)"
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-violet-400"
                  />
                </div>

                {/* Episode Number & ភាគទី00 Badge Controls */}
                <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        ស្លាកភាគ ({formatEpisodeLabel(titleOverlayConfig) || "បិទ"})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTitleOverlayConfig({
                          ...titleOverlayConfig,
                          enabled: true,
                          showEpisode: !titleOverlayConfig.showEpisode,
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                        titleOverlayConfig.showEpisode
                          ? "bg-violet-500/20 border-violet-400 text-violet-200"
                          : "bg-white/5 border-white/15 text-slate-400"
                      }`}
                    >
                      {titleOverlayConfig.showEpisode ? "កំពុងបង្ហាញ" : "បានបិទ"}
                    </button>
                  </div>

                  {titleOverlayConfig.showEpisode && (
                    <>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={titleOverlayConfig.episodePrefix}
                          onChange={(e) =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              episodePrefix: e.target.value,
                            })
                          }
                          placeholder="ភាគទី"
                          className="w-20 px-2 py-1 rounded bg-[#121722] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-400"
                        />
                        <div className="flex items-center rounded bg-[#121722] border border-white/10 overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTitleOverlayConfig({
                                ...titleOverlayConfig,
                                enabled: true,
                                episodeCustomText: "",
                                episodeNumber: Math.max(0, titleOverlayConfig.episodeNumber - 1),
                              })
                            }
                            className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 text-xs"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={titleOverlayConfig.episodeNumber}
                            onChange={(e) =>
                              onChangeTitleOverlayConfig({
                                ...titleOverlayConfig,
                                enabled: true,
                                episodeCustomText: "",
                                episodeNumber: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-12 bg-transparent text-center font-mono-tabular text-xs text-amber-300 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTitleOverlayConfig({
                                ...titleOverlayConfig,
                                enabled: true,
                                episodeCustomText: "",
                                episodeNumber: titleOverlayConfig.episodeNumber + 1,
                              })
                            }
                            className="px-2 py-1 text-slate-300 hover:text-white hover:bg-white/10 text-xs"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              episodeCustomText: "",
                              episodeNumber: 0,
                              episodePadDigits: 2,
                            })
                          }
                          className="px-2 py-1 rounded bg-[#121722] border border-white/10 hover:border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap"
                          title="កំណត់ទៅ ភាគទី00"
                        >
                          00
                        </button>
                        <input
                          type="text"
                          value={titleOverlayConfig.episodeCustomText}
                          onChange={(e) =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              episodeCustomText: e.target.value,
                            })
                          }
                          placeholder="ឬ ភាគបញ្ចប់"
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-[#121722] border border-white/10 text-[11px] text-slate-200 focus:outline-none focus:border-violet-400"
                        />
                      </div>

                      {/* Episode Badge Styles */}
                      <div className="grid grid-cols-5 gap-1">
                        {EPISODE_BADGE_PRESETS.map((b) => {
                          const active = titleOverlayConfig.episodeBadgeStyle === b.key;
                          return (
                            <button
                              key={b.key}
                              type="button"
                              onClick={() =>
                                onChangeTitleOverlayConfig({
                                  ...titleOverlayConfig,
                                  enabled: true,
                                  episodeBadgeStyle: b.key as TitleEpisodeBadgeStyle,
                                })
                              }
                              className={`px-1 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                                active
                                  ? "bg-violet-500/25 border-violet-400 text-violet-200"
                                  : "bg-[#121722] border-white/10 text-slate-300 hover:border-white/25"
                              }`}
                            >
                              {b.label}
                            </button>
                          );
                        })}
                      </div>

                      <label className="flex items-center gap-2 text-[10px] text-slate-300 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={titleOverlayConfig.autoIncrementBatch}
                          onChange={(e) =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              autoIncrementBatch: e.target.checked,
                            })
                          }
                          className="accent-violet-500 rounded"
                        />
                        <span>បង្កើនលេខភាគ (+1) ស្វ័យប្រវត្តិពេល Render ជា Batch</span>
                      </label>
                    </>
                  )}
                </div>

                {/* Title Visual Styles */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ស្ទីលអក្សរចំណងជើង
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TITLE_STYLE_PRESETS.map((st) => {
                      const active = titleOverlayConfig.style === st.key;
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              style: st.key as TitleOverlayStyle,
                            })
                          }
                          title={st.desc}
                          className={`px-1.5 py-1.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-violet-500/25 border-violet-400 text-violet-200 font-semibold"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Themes */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ពណ៌អក្សរ & ស្លាកភាគ
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {(Object.keys(TITLE_COLOR_PRESETS) as TitleColorPresetKey[]).map((key) => {
                      const th = TITLE_COLOR_PRESETS[key];
                      const active = titleOverlayConfig.colorPreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              colorPreset: key,
                            })
                          }
                          title={th.label}
                          className={`h-7 rounded border flex items-center justify-center transition-all ${
                            active
                              ? "border-violet-400 ring-1 ring-violet-400"
                              : "border-white/20 hover:border-white/45"
                          }`}
                          style={{ backgroundColor: th.cardBg }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/40"
                            style={{
                              background: `linear-gradient(135deg, ${th.titleColor}, ${th.accentBg})`,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Entrance / Ambient Animations */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    ចលនាចំណងជើង
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TITLE_ANIMATION_PRESETS.map((anim) => {
                      const active = titleOverlayConfig.animation === anim.key;
                      return (
                        <button
                          key={anim.key}
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              animation: anim.key as TitleAnimationStyle,
                            })
                          }
                          className={`px-1.5 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-violet-500/25 border-violet-400 text-violet-200"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {anim.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Position & Alignment */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ទីតាំង & តម្រឹមអក្សរ</span>
                    <div className="flex items-center gap-1">
                      {(["left", "center", "right"] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              align: al,
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] ${
                            titleOverlayConfig.align === al
                              ? "bg-violet-500 text-white font-semibold"
                              : "bg-white/10 text-slate-300"
                          }`}
                        >
                          {al === "left" ? "ឆ្វេង" : al === "center" ? "កណ្តាល" : "ស្តាំ"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TITLE_POSITION_PRESETS.map((pos) => {
                      const active = titleOverlayConfig.positionPreset === pos.key;
                      return (
                        <button
                          key={pos.key}
                          type="button"
                          onClick={() =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              enabled: true,
                              positionPreset: pos.key,
                              xPct: pos.xPct,
                              yPct: pos.yPct,
                              align: pos.align,
                            })
                          }
                          className={`px-2 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-violet-500 text-white border-violet-400 font-semibold"
                              : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Scale, Stroke Width & Opacity */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span>ទំហំ</span>
                      <span className="font-mono-tabular text-violet-300">
                        {Math.round(titleOverlayConfig.scale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.2}
                      step={0.05}
                      value={titleOverlayConfig.scale}
                      onChange={(e) =>
                        onChangeTitleOverlayConfig({
                          ...titleOverlayConfig,
                          scale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span>ស៊ុមអក្សរ</span>
                      <span className="font-mono-tabular text-violet-300">
                        {titleOverlayConfig.strokeWidth}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={titleOverlayConfig.strokeWidth}
                      onChange={(e) =>
                        onChangeTitleOverlayConfig({
                          ...titleOverlayConfig,
                          strokeWidth: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span>ភាពថ្លា</span>
                      <span className="font-mono-tabular text-violet-300">
                        {Math.round(titleOverlayConfig.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={1}
                      step={0.05}
                      value={titleOverlayConfig.opacity}
                      onChange={(e) =>
                        onChangeTitleOverlayConfig({
                          ...titleOverlayConfig,
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Display Schedule */}
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">ពេលវេលាបង្ហាញ</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTitleOverlayConfig({
                            ...titleOverlayConfig,
                            timingMode: "always",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          titleOverlayConfig.timingMode === "always"
                            ? "bg-violet-500 text-white font-semibold"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        រហូត
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTitleOverlayConfig({
                            ...titleOverlayConfig,
                            timingMode: "intro",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          titleOverlayConfig.timingMode === "intro"
                            ? "bg-violet-500 text-white font-semibold"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        បើកឆាក
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTitleOverlayConfig({
                            ...titleOverlayConfig,
                            timingMode: "range",
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          titleOverlayConfig.timingMode === "range"
                            ? "bg-violet-500 text-white font-semibold"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        កំណត់វេន
                      </button>
                    </div>
                  </div>
                  {titleOverlayConfig.timingMode === "intro" && (
                    <div className="flex items-center justify-between gap-2 bg-[#0B0E14] border border-white/10 rounded px-2 py-1 text-[10px] text-slate-300">
                      <span>បង្ហាញដំបូង (វិនាទី)</span>
                      <div className="flex items-center gap-1">
                        {[5, 8, 12, 20].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              onChangeTitleOverlayConfig({
                                ...titleOverlayConfig,
                                introSec: sec,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded font-mono-tabular ${
                              titleOverlayConfig.introSec === sec
                                ? "bg-violet-500 text-white font-semibold"
                                : "bg-white/10 text-slate-300"
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {titleOverlayConfig.timingMode === "range" && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0B0E14] border border-white/10 rounded px-2 py-1">
                        <span>ចាប់ពី (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={Math.max(1, duration)}
                          step={0.5}
                          value={titleOverlayConfig.startSec}
                          onChange={(e) =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              startSec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-14 bg-transparent text-right font-mono-tabular text-xs text-white focus:outline-none"
                        />
                      </label>
                      <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0B0E14] border border-white/10 rounded px-2 py-1">
                        <span>ដល់ (s)</span>
                        <input
                          type="number"
                          min={0.5}
                          max={Math.max(1, duration)}
                          step={0.5}
                          value={titleOverlayConfig.endSec}
                          onChange={(e) =>
                            onChangeTitleOverlayConfig({
                              ...titleOverlayConfig,
                              endSec: Math.max(
                                titleOverlayConfig.startSec + 0.5,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-14 bg-transparent text-right font-mono-tabular text-xs text-white focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-white/10">
                  <span className="text-[10px] text-slate-400">
                    អូស ឬទាញជ្រុងលើវីដេអូដើម្បីតម្រង់
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTitleOverlayConfig({
                        ...DEFAULT_TITLE_OVERLAY_CONFIG,
                        enabled: titleOverlayConfig.enabled,
                      })
                    }
                    className="text-[11px] text-amber-300 hover:text-amber-200 whitespace-nowrap"
                  >
                    កំណត់ដើម
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
Stage1080Player.displayName = "Stage1080Player";

