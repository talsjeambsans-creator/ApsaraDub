import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  DramaCue,
  SampleSceneSlide,
  SubtitleBgStyle,
  SubtitleTransform,
} from "../types/drama";
import {
  buildFeatheredBackdropCss,
  resolveActiveKineticFrame,
} from "../utils/kineticCaptions";
import type { PlaybackClock } from "../utils/playbackClock";

interface LiveSubtitleOverlayProps {
  cues: DramaCue[];
  fallbackCue: DramaCue | null;
  playbackClock?: PlaybackClock;
  fallbackTime: number;
  showSubtitles: boolean;
  showBilingual: boolean;
  subtitleTransform: SubtitleTransform;
  subtitleBg: SubtitleBgStyle;
  subtitleStyle: "kinetic" | "classic";
  waveformPeaks?: number[];
  peaksPerSec: number;
  subtitleBoxRef: React.RefObject<HTMLDivElement | null>;
  isDraggingOrResizing: boolean;
  dragType?: "move" | "resize";
  onStartMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onStartResize: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const LiveSubtitleOverlay: React.FC<LiveSubtitleOverlayProps> = React.memo(
  ({
    cues,
    fallbackCue,
    playbackClock,
    fallbackTime,
    showSubtitles,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec,
    subtitleBoxRef,
    isDraggingOrResizing,
    dragType,
    onStartMove,
    onStartResize,
  }) => {
    const [clockSnapshot, setClockSnapshot] = useState<{
      cueId: string | null;
      kineticSig: string;
      timeSec: number;
    }>(() => {
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      const initialCue =
        cues.find((c) => t >= c.startSec && t <= c.endSec) || fallbackCue;
      let sig = "";
      if (showSubtitles && subtitleStyle === "kinetic" && initialCue) {
        const kf = resolveActiveKineticFrame(
          initialCue,
          t,
          waveformPeaks,
          peaksPerSec
        );
        if (kf) sig = `${kf.chunk.index}:${kf.activeWordIndex}`;
      }
      return {
        cueId: initialCue?.id ?? null,
        kineticSig: sig,
        timeSec: t,
      };
    });

    const cuesRef = useRef(cues);
    cuesRef.current = cues;
    const showRef = useRef(showSubtitles);
    showRef.current = showSubtitles;
    const styleRef = useRef(subtitleStyle);
    styleRef.current = subtitleStyle;
    const peaksRef = useRef(waveformPeaks);
    peaksRef.current = waveformPeaks;
    const ppsRef = useRef(peaksPerSec);
    ppsRef.current = peaksPerSec;

    useEffect(() => {
      if (!playbackClock) return;
      return playbackClock.subscribe((t) => {
        const list = cuesRef.current;
        let nextCue: DramaCue | null = null;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (t >= c.startSec && t <= c.endSec) {
            nextCue = c;
            break;
          }
        }
        const nextCueId = nextCue?.id ?? null;
        let nextSig = "";
        if (showRef.current && styleRef.current === "kinetic" && nextCue) {
          const kf = resolveActiveKineticFrame(
            nextCue,
            t,
            peaksRef.current,
            ppsRef.current
          );
          if (kf) {
            nextSig = `${kf.chunk.index}:${kf.activeWordIndex}`;
          }
        }
        setClockSnapshot((prev) => {
          if (prev.cueId === nextCueId && prev.kineticSig === nextSig) {
            return prev;
          }
          return {
            cueId: nextCueId,
            kineticSig: nextSig,
            timeSec: t,
          };
        });
      });
    }, [playbackClock]);

    // Sync immediately when cues / style / visibility change while paused
    useEffect(() => {
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      const nextCue = cues.find((c) => t >= c.startSec && t <= c.endSec) || null;
      const nextCueId = nextCue?.id ?? null;
      let nextSig = "";
      if (showSubtitles && subtitleStyle === "kinetic" && nextCue) {
        const kf = resolveActiveKineticFrame(
          nextCue,
          t,
          waveformPeaks,
          peaksPerSec
        );
        if (kf) {
          nextSig = `${kf.chunk.index}:${kf.activeWordIndex}`;
        }
      }
      setClockSnapshot({
        cueId: nextCueId,
        kineticSig: nextSig,
        timeSec: t,
      });
    }, [
      cues,
      showSubtitles,
      subtitleStyle,
      waveformPeaks,
      peaksPerSec,
      playbackClock,
      fallbackTime,
    ]);

    const featheredBgCss = useMemo(
      () => buildFeatheredBackdropCss(subtitleBg.color, subtitleBg.opacity),
      [subtitleBg.color, subtitleBg.opacity]
    );
    const hasFeatheredBg = Boolean(featheredBgCss.background);

    const activeCue = useMemo(() => {
      if (!showSubtitles) return null;
      if (clockSnapshot.cueId) {
        return cues.find((c) => c.id === clockSnapshot.cueId) || null;
      }
      return null;
    }, [showSubtitles, cues, clockSnapshot.cueId]);

    const kineticFrame = useMemo(() => {
      if (!showSubtitles || !activeCue || subtitleStyle !== "kinetic") {
        return null;
      }
      const t = playbackClock ? playbackClock.getTime() : clockSnapshot.timeSec;
      return resolveActiveKineticFrame(activeCue, t, waveformPeaks, peaksPerSec);
    }, [
      showSubtitles,
      activeCue,
      subtitleStyle,
      playbackClock,
      clockSnapshot.timeSec,
      clockSnapshot.kineticSig,
      waveformPeaks,
      peaksPerSec,
    ]);

    if (!showSubtitles || !activeCue) return null;

    return (
      <div
        ref={subtitleBoxRef}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onStartMove}
        style={{
          left: `${subtitleTransform.xPct}%`,
          top: `${subtitleTransform.yPct}%`,
          transform: `translate3d(-50%, -50%, 0) scale(${subtitleTransform.scale})`,
        }}
        className={`group/sub absolute z-30 flex flex-col items-center text-center max-w-[82%] px-3.5 py-2 rounded-xl border transition-colors select-none touch-none cursor-grab active:cursor-grabbing ${
          isDraggingOrResizing
            ? "border-amber-400/85 bg-black/35"
            : "border-transparent hover:border-amber-400/65 hover:bg-black/25"
        }`}
        title="ចាប់អូសដើម្បីផ្លាស់ទី · ទាញជ្រុងទាំង ៤ ដើម្បីបង្រួមឬពង្រីក"
      >
        <div
          onPointerDown={onStartResize}
          title="ទាញដើម្បីបង្រួម/ពង្រីក"
          className={`absolute -top-1.5 -left-1.5 w-3 h-3 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize transition-opacity ${
            isDraggingOrResizing ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100"
          }`}
        />
        <div
          onPointerDown={onStartResize}
          title="ទាញដើម្បីបង្រួម/ពង្រីក"
          className={`absolute -top-1.5 -right-1.5 w-3 h-3 rounded-sm bg-amber-400 border border-slate-950 cursor-nesw-resize transition-opacity ${
            isDraggingOrResizing ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100"
          }`}
        />
        <div
          onPointerDown={onStartResize}
          title="ទាញដើម្បីបង្រួម/ពង្រីក"
          className={`absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-sm bg-amber-400 border border-slate-950 cursor-nesw-resize transition-opacity ${
            isDraggingOrResizing ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100"
          }`}
        />
        <div
          onPointerDown={onStartResize}
          title="ទាញដើម្បីបង្រួម/ពង្រីក"
          className={`absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-sm bg-amber-400 border border-slate-950 cursor-nwse-resize transition-opacity ${
            isDraggingOrResizing ? "opacity-100" : "opacity-0 group-hover/sub:opacity-100"
          }`}
        />

        {isDraggingOrResizing && (
          <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950/95 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap pointer-events-none shadow">
            {dragType === "move"
              ? `X ${Math.round(subtitleTransform.xPct)}% · Y ${Math.round(subtitleTransform.yPct)}%`
              : `ទំហំ ${Math.round(subtitleTransform.scale * 100)}%`}
          </div>
        )}

        <span className="text-xs font-medium tracking-wide text-amber-300/95 mb-1 drop-shadow">
          {activeCue.speakerName}
        </span>

        {subtitleStyle === "kinetic" && kineticFrame ? (
          <div
            key={`${activeCue.id}-chunk-${kineticFrame.chunk.index}`}
            className="animate-kinetic-chunk flex flex-col items-center"
          >
            {showBilingual &&
              Boolean(activeCue.khmerText.trim()) &&
              kineticFrame.chunk.chineseSlice && (
                <p className="text-xs md:text-sm text-slate-200/90 mb-1.5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] whitespace-nowrap">
                  {kineticFrame.chunk.chineseSlice}
                </p>
              )}

            <div className="relative px-8 md:px-11 py-2">
              {hasFeatheredBg && (
                <div
                  aria-hidden="true"
                  style={featheredBgCss}
                  className="absolute inset-0 pointer-events-none"
                />
              )}
              <p className="relative z-10 text-lg md:text-2xl font-bold leading-relaxed tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.98)] whitespace-nowrap">
                {kineticFrame.chunk.words.map((word, wIdx) => {
                  const isCurrent = wIdx === kineticFrame.activeWordIndex;
                  const isSpoken = wIdx < kineticFrame.activeWordIndex;
                  return (
                    <React.Fragment key={`${kineticFrame.chunk.index}-${wIdx}`}>
                      {word.leadingSpace}
                      <span
                        className={
                          isCurrent
                            ? "animate-kinetic-word text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.7)]"
                            : isSpoken
                            ? "text-white"
                            : "text-white/75"
                        }
                      >
                        {word.text}
                      </span>
                    </React.Fragment>
                  );
                })}
              </p>
            </div>
          </div>
        ) : (
          <>
            {showBilingual &&
              Boolean(activeCue.khmerText.trim()) &&
              activeCue.chineseText && (
                <p className="text-xs md:text-sm text-slate-200/90 mb-1.5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                  {activeCue.chineseText}
                </p>
              )}

            <div className="relative px-8 md:px-11 py-2">
              {hasFeatheredBg && (
                <div
                  aria-hidden="true"
                  style={featheredBgCss}
                  className="absolute inset-0 pointer-events-none"
                />
              )}
              <p className="relative z-10 text-lg md:text-2xl font-semibold text-white leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.98)]">
                {activeCue.khmerText || activeCue.chineseText}
              </p>
            </div>
          </>
        )}
      </div>
    );
  }
);
LiveSubtitleOverlay.displayName = "LiveSubtitleOverlay";

interface LiveTimedVisibilityGateProps {
  isVisibleAt: (timeSec: number) => boolean;
  forceShow: boolean;
  playbackClock?: PlaybackClock;
  fallbackTime: number;
  watchKey: string;
  renderContent?: () => React.ReactNode;
  children?: React.ReactNode;
}

export const LiveTimedVisibilityGate: React.FC<LiveTimedVisibilityGateProps> = React.memo(
  ({
    isVisibleAt,
    forceShow,
    playbackClock,
    fallbackTime,
    watchKey,
    renderContent,
    children,
  }) => {
    const isVisibleAtRef = useRef(isVisibleAt);
    isVisibleAtRef.current = isVisibleAt;
    const forceShowRef = useRef(forceShow);
    forceShowRef.current = forceShow;

    const [visible, setVisible] = useState<boolean>(() => {
      if (forceShow) return true;
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      return isVisibleAt(t);
    });

    useEffect(() => {
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      const next = forceShow || isVisibleAtRef.current(t);
      setVisible(next);
    }, [forceShow, watchKey, playbackClock, fallbackTime]);

    useEffect(() => {
      if (!playbackClock) return;
      return playbackClock.subscribe((t) => {
        const next = forceShowRef.current || isVisibleAtRef.current(t);
        setVisible((prev) => (prev === next ? prev : next));
      });
    }, [playbackClock]);

    if (!visible) return null;
    return <>{renderContent ? renderContent() : children}</>;
  }
);
LiveTimedVisibilityGate.displayName = "LiveTimedVisibilityGate";

interface LiveStageStripTitleProps {
  videoUrl: string | null;
  sampleSlides: SampleSceneSlide[];
  playbackClock?: PlaybackClock;
  fallbackTime: number;
}

export const LiveStageStripTitle: React.FC<LiveStageStripTitleProps> = React.memo(
  ({ videoUrl, sampleSlides, playbackClock, fallbackTime }) => {
    const [sceneTitle, setSceneTitle] = useState<string>(() => {
      if (videoUrl) return "វីដេអូរឿងភាគផ្ទាល់ខ្លួន";
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      const found =
        sampleSlides.find((s) => t >= s.startSec && t < s.endSec) ||
        sampleSlides[sampleSlides.length - 1];
      return found?.sceneTitle || "ឈុតគំរូរឿងភាគចិន";
    });
    const slidesRef = useRef(sampleSlides);
    slidesRef.current = sampleSlides;

    useEffect(() => {
      if (videoUrl) {
        setSceneTitle("វីដេអូរឿងភាគផ្ទាល់ខ្លួន");
        return;
      }
      if (!playbackClock) return;
      return playbackClock.subscribe((t) => {
        const list = slidesRef.current;
        const found =
          list.find((s) => t >= s.startSec && t < s.endSec) ||
          list[list.length - 1];
        const nextTitle = found?.sceneTitle || "ឈុតគំរូរឿងភាគចិន";
        setSceneTitle((prev) => (prev === nextTitle ? prev : nextTitle));
      });
    }, [videoUrl, playbackClock]);

    return <span className="font-medium text-slate-100 truncate">{sceneTitle}</span>;
  }
);
LiveStageStripTitle.displayName = "LiveStageStripTitle";

interface LiveSampleSlideshowProps {
  sampleSlides: SampleSceneSlide[];
  isPortraitOrSquare: boolean;
  videoFitMode: "blur-fit" | "crop-fill";
  playbackClock?: PlaybackClock;
  fallbackTime: number;
}

export const LiveSampleSlideshow: React.FC<LiveSampleSlideshowProps> = React.memo(
  ({
    sampleSlides,
    isPortraitOrSquare,
    videoFitMode,
    playbackClock,
    fallbackTime,
  }) => {
    const [activeSlideId, setActiveSlideId] = useState<string>(() => {
      const t = playbackClock ? playbackClock.getTime() : fallbackTime;
      return (
        sampleSlides.find((s) => t >= s.startSec && t < s.endSec) ||
        sampleSlides[sampleSlides.length - 1]
      )?.id ?? "";
    });
    const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});
    const slidesRef = useRef(sampleSlides);
    slidesRef.current = sampleSlides;

    useEffect(() => {
      if (!playbackClock) return;
      return playbackClock.subscribe((t) => {
        const list = slidesRef.current;
        const active =
          list.find((s) => t >= s.startSec && t < s.endSec) ||
          list[list.length - 1];
        if (!active) return;
        setActiveSlideId((prev) => (prev === active.id ? prev : active.id));
        const img = imgRefs.current[active.id];
        if (img) {
          const prog = Math.min(
            1,
            Math.max(
              0,
              (t - active.startSec) /
                Math.max(0.5, active.endSec - active.startSec)
            )
          );
          img.style.transform = `scale(${(1 + prog * 0.06).toFixed(
            4
          )}) translate3d(${((prog - 0.5) * -12).toFixed(2)}px, 0, 0)`;
        }
      });
    }, [playbackClock]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-black">
        {sampleSlides.map((slide) => {
          const isCurrent = slide.id === activeSlideId;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-opacity duration-700 ${
                isCurrent ? "opacity-100" : "opacity-0 pointer-events-none"
              }`}
            >
              {isPortraitOrSquare && videoFitMode === "blur-fit" && (
                <img
                  src={slide.imageUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover blur-xl opacity-45 scale-110 pointer-events-none"
                />
              )}
              <img
                ref={(el) => {
                  imgRefs.current[slide.id] = el;
                }}
                src={slide.imageUrl}
                alt={slide.sceneTitle}
                referrerPolicy="no-referrer"
                className={`relative z-10 w-full h-full will-change-transform ${
                  isPortraitOrSquare && videoFitMode === "blur-fit"
                    ? "object-contain"
                    : "object-cover"
                }`}
              />
              <div className="sr-only">{slide.sceneTitle}</div>
            </div>
          );
        })}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35 pointer-events-none z-10" />
      </div>
    );
  }
);
LiveSampleSlideshow.displayName = "LiveSampleSlideshow";
