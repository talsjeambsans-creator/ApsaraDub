import React, { useEffect, useRef } from "react";
import { AudioLines, Film, Radio, Square, Volume2, VolumeX, Waves } from "lucide-react";

export interface AudioMeshListenState {
  active: boolean;
  mode: "file" | "live" | "synthesize" | "render";
  phaseLabel: string;
  modelLabel?: string;
  completedChunks?: number;
  totalChunks?: number;
  phrasesFound: number;
  latestSpeakerName?: string;
  latestVoiceName?: string;
  latestOriginalText?: string;
  latestKhmerText?: string;
  liveLevel?: number;
  isConnecting?: boolean;
  isThinking?: boolean;
  isRetry?: boolean;
}

interface AudioMeshWaveOverlayProps {
  state: AudioMeshListenState;
  waveformPeaks?: number[];
  onCancel?: () => void;
  liveMonitorAudio?: boolean;
  onToggleLiveMonitorAudio?: () => void;
  onFlushLiveUtterance?: () => void;
  renderVariant?: "default" | "minimal-glow-ring";
}

export const AudioMeshWaveOverlay: React.FC<AudioMeshWaveOverlayProps> = ({
  state,
  waveformPeaks,
  onCancel,
  liveMonitorAudio,
  onToggleLiveMonitorAudio,
  onFlushLiveUtterance,
  renderVariant = "default",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const peaksRef = useRef(waveformPeaks);
  const renderVariantRef = useRef(renderVariant);

  stateRef.current = state;
  peaksRef.current = waveformPeaks;
  renderVariantRef.current = renderVariant;

  const drawStaticRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!state.active) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let width = Math.max(320, container.clientWidth || 640);
    let height = Math.max(180, container.clientHeight || 360);
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        width = rect.width;
        height = rect.height;
      }
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    };

    syncCanvasSize();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    ro?.observe(container);

    let rafId = 0;
    let smoothedEnergy = 0.32;
    let smoothedProgress = 0;
    let phaseTime = 0;
    let lastTs = performance.now();

    const drawMeshFrame = (nowTs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      if (!reducedMotion) {
        phaseTime += dt;
      }

      const cur = stateRef.current;
      const peaks = peaksRef.current;
      const isLive = cur.mode === "live";
      const isSynth = cur.mode === "synthesize";
      const isRender = cur.mode === "render";

      const targetProgress =
        cur.totalChunks && cur.totalChunks > 0
          ? Math.min(1, Math.max(0, (cur.completedChunks ?? 0) / cur.totalChunks))
          : (phaseTime * 0.14) % 1;

      let targetEnergy = 0.3;
      if (isLive) {
        const micLvl = Math.min(1, Math.max(0, cur.liveLevel ?? 0));
        targetEnergy = 0.2 + micLvl * 0.95;
      } else if (isRender) {
        const signalPulse =
          0.54 +
          0.24 * Math.sin(phaseTime * 3.4) +
          0.16 * Math.cos(phaseTime * 6.2);
        let peakFactor = 0.15;
        if (peaks && peaks.length > 0) {
          const pIdx = Math.floor(targetProgress * (peaks.length - 1));
          peakFactor = (peaks[pIdx] ?? 0.2) * 0.34;
        }
        targetEnergy = Math.min(1, Math.max(0.38, signalPulse + peakFactor));
      } else if (isSynth) {
        const formantPulse =
          0.48 +
          0.24 * Math.sin(phaseTime * 2.5) +
          0.14 * Math.cos(phaseTime * 4.3);
        let peakFactor = 0;
        if (peaks && peaks.length > 0) {
          const pIdx = Math.floor(targetProgress * (peaks.length - 1));
          peakFactor = (peaks[pIdx] ?? 0) * 0.32;
        }
        targetEnergy = Math.min(1, Math.max(0.3, formantPulse + peakFactor));
      } else if (peaks && peaks.length > 0) {
        const centerIdx = Math.floor(targetProgress * (peaks.length - 1));
        let sum = 0;
        let cnt = 0;
        for (let off = -6; off <= 6; off++) {
          const idx = (centerIdx + off + peaks.length) % peaks.length;
          sum += peaks[idx] ?? 0;
          cnt++;
        }
        const localPeak = cnt > 0 ? sum / cnt : 0.25;
        targetEnergy = 0.24 + Math.min(1, localPeak * 1.45) * 0.76;
      } else {
        targetEnergy = 0.34 + 0.18 * Math.sin(phaseTime * 2.1);
      }

      smoothedEnergy += (targetEnergy - smoothedEnergy) * (reducedMotion ? 1 : 0.16);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (isSynth) {
        // Circular Water-Wave + Orbital Liquid Streams across the full video canvas (Aqua Cyan + Apsara Gold)
        const cx = width * 0.5;
        const cy = height * 0.51;
        const minDim = Math.min(width, height);
        const maxRadius = Math.hypot(width, height) * 0.6;
        const minRippleRadius = minDim * 0.13;
        const hasChunkProgress =
          typeof cur.totalChunks === "number" && cur.totalChunks > 0;
        const rawProgress = hasChunkProgress
          ? Math.min(1, Math.max(0.03, (cur.completedChunks ?? 0) / Math.max(1, cur.totalChunks!)))
          : 0;
        smoothedProgress += (rawProgress - smoothedProgress) * (reducedMotion ? 1 : 0.14);
        const pctProgress = smoothedProgress;

        // 1. Deep Aqua-Cyan + Apsara Gold Center Water Glow
        const waterAura = ctx.createRadialGradient(
          cx,
          cy,
          minDim * 0.04,
          cx,
          cy,
          maxRadius * 0.96
        );
        waterAura.addColorStop(
          0,
          `rgba(34, 211, 238, ${(0.17 + smoothedEnergy * 0.12).toFixed(3)})`
        );
        waterAura.addColorStop(
          0.32,
          `rgba(56, 189, 248, ${(0.11 + smoothedEnergy * 0.07).toFixed(3)})`
        );
        waterAura.addColorStop(
          0.56,
          `rgba(251, 191, 36, ${(0.07 + smoothedEnergy * 0.05).toFixed(3)})`
        );
        waterAura.addColorStop(1, "rgba(3, 10, 20, 0)");
        ctx.fillStyle = waterAura;
        ctx.fillRect(0, 0, width, height);

        // Helper to draw a closed smooth harmonic circle using quadratic midpoint interpolation
        const traceHarmonicRing = (
          baseRadius: number,
          segments: number,
          calcRadius: (theta: number, u: number) => number
        ) => {
          const ptsX = new Float32Array(segments);
          const ptsY = new Float32Array(segments);
          for (let s = 0; s < segments; s++) {
            const u = s / segments;
            const theta = u * Math.PI * 2;
            const r = Math.max(4, calcRadius(theta, u));
            ptsX[s] = cx + Math.cos(theta) * r;
            ptsY[s] = cy + Math.sin(theta) * r;
          }
          ctx.beginPath();
          const startMidX = (ptsX[segments - 1] + ptsX[0]) * 0.5;
          const startMidY = (ptsY[segments - 1] + ptsY[0]) * 0.5;
          ctx.moveTo(startMidX, startMidY);
          for (let s = 0; s < segments; s++) {
            const next = (s + 1) % segments;
            const midX = (ptsX[s] + ptsX[next]) * 0.5;
            const midY = (ptsY[s] + ptsY[next]) * 0.5;
            ctx.quadraticCurveTo(ptsX[s], ptsY[s], midX, midY);
          }
          ctx.closePath();
          return { ptsX, ptsY, baseRadius };
        };

        // 2. Full-Frame Concentric Expanding Water Ripples (reach all edges & corners of the video)
        const rippleCount = 12;
        const rippleSegments = 108;
        for (let i = 0; i < rippleCount; i++) {
          const life = reducedMotion
            ? i / rippleCount
            : (phaseTime * 0.22 + i / rippleCount) % 1;
          const easedLife = Math.pow(life, 0.92);
          const rBase = minRippleRadius + easedLife * (maxRadius - minRippleRadius);

          const fadeIn = Math.min(1, life * 4.5);
          const fadeOut = Math.pow(1 - life, 1.18);
          const lifeAlpha = fadeIn * fadeOut;
          if (lifeAlpha < 0.015) continue;

          const isGoldAccentRing = i % 3 === 1;
          const waveAmp =
            minDim * (0.012 + smoothedEnergy * 0.024) * (0.45 + life * 0.9);

          traceHarmonicRing(rBase, rippleSegments, (theta, u) => {
            let audioPeak = 0.22;
            if (peaks && peaks.length > 0) {
              const pIdx = Math.floor(((u + targetProgress * 0.45) % 1) * peaks.length);
              audioPeak = peaks[pIdx] ?? 0.22;
            }
            const h1 = Math.sin(theta * 5 - phaseTime * 2.1 + life * 7.2);
            const h2 = Math.cos(theta * 9 + phaseTime * 1.5 - life * 4.8);
            const h3 = Math.sin(theta * 14 - phaseTime * 3.2 + i);
            const harmonic = h1 * 0.5 + h2 * 0.32 + h3 * 0.18;
            return rBase + harmonic * waveAmp * (0.72 + audioPeak * 0.75);
          });

          // Soft water refraction wake underneath each crest
          ctx.lineWidth = 4.5 + (1 - life) * 2.5;
          ctx.strokeStyle = isGoldAccentRing
            ? `rgba(251, 191, 36, ${(lifeAlpha * 0.11).toFixed(3)})`
            : `rgba(34, 211, 238, ${(lifeAlpha * 0.14).toFixed(3)})`;
          ctx.stroke();

          // Crisp luminous ripple edge
          const ringGrad = ctx.createLinearGradient(
            cx - rBase,
            cy - rBase * 0.6,
            cx + rBase,
            cy + rBase * 0.6
          );
          if (isGoldAccentRing) {
            ringGrad.addColorStop(0, `rgba(56, 189, 248, ${(lifeAlpha * 0.34).toFixed(3)})`);
            ringGrad.addColorStop(0.5, `rgba(253, 224, 71, ${(lifeAlpha * 0.56).toFixed(3)})`);
            ringGrad.addColorStop(1, `rgba(34, 211, 238, ${(lifeAlpha * 0.36).toFixed(3)})`);
          } else {
            ringGrad.addColorStop(0, `rgba(34, 211, 238, ${(lifeAlpha * 0.48).toFixed(3)})`);
            ringGrad.addColorStop(0.5, `rgba(165, 243, 252, ${(lifeAlpha * 0.62).toFixed(3)})`);
            ringGrad.addColorStop(1, `rgba(251, 191, 36, ${(lifeAlpha * 0.32).toFixed(3)})`);
          }
          ctx.lineWidth = 1.1 + (1 - life) * 1.1;
          ctx.strokeStyle = ringGrad;
          ctx.stroke();
        }

        // 3. Flowing Counter-Rotating Orbital Water Streams Encircling the Center HUD
        const streamSpecs = [
          {
            radiusRatio: 0.245,
            ampRatio: 0.022,
            lobes: 4,
            spin: 0.75,
            freq: 2.8,
            phase: 0.2,
            widthPx: 2.3,
            glowAlpha: 0.2,
            palette: "aquaGold",
          },
          {
            radiusRatio: 0.285,
            ampRatio: 0.026,
            lobes: 5,
            spin: -0.58,
            freq: 2.3,
            phase: 1.5,
            widthPx: 2.0,
            glowAlpha: 0.18,
            palette: "goldAqua",
          },
          {
            radiusRatio: 0.33,
            ampRatio: 0.03,
            lobes: 6,
            spin: 0.46,
            freq: 3.1,
            phase: 2.9,
            widthPx: 1.8,
            glowAlpha: 0.16,
            palette: "crystal",
          },
          {
            radiusRatio: 0.38,
            ampRatio: 0.028,
            lobes: 7,
            spin: -0.4,
            freq: 2.1,
            phase: 4.1,
            widthPx: 1.5,
            glowAlpha: 0.14,
            palette: "aquaGold",
          },
          {
            radiusRatio: 0.435,
            ampRatio: 0.024,
            lobes: 5,
            spin: 0.32,
            freq: 1.9,
            phase: 5.3,
            widthPx: 1.3,
            glowAlpha: 0.12,
            palette: "goldAqua",
          },
        ];

        const streamSegments = 128;
        for (const stream of streamSpecs) {
          const baseR = minDim * stream.radiusRatio;
          const ampPx = minDim * stream.ampRatio * (0.72 + smoothedEnergy * 0.68);
          const { ptsX, ptsY } = traceHarmonicRing(baseR, streamSegments, (theta, u) => {
            const rotTheta = theta - phaseTime * stream.spin;
            const s1 = Math.sin(rotTheta * stream.lobes - phaseTime * stream.freq + stream.phase);
            const s2 = Math.cos(rotTheta * (stream.lobes + 3) + phaseTime * (stream.freq * 0.65));
            let peakLift = 0;
            if (peaks && peaks.length > 0) {
              const pIdx = Math.floor(((u + targetProgress) % 1) * peaks.length);
              peakLift = (peaks[pIdx] ?? 0) * minDim * 0.015;
            }
            return baseR + (s1 * 0.68 + s2 * 0.32) * ampPx + peakLift;
          });

          // Translucent liquid stream halo
          ctx.lineWidth = stream.widthPx * 3.1;
          ctx.strokeStyle =
            stream.palette === "goldAqua"
              ? `rgba(251, 191, 36, ${stream.glowAlpha.toFixed(3)})`
              : `rgba(34, 211, 238, ${stream.glowAlpha.toFixed(3)})`;
          ctx.stroke();

          // Sharp gradient liquid filament
          const gradAngle = phaseTime * stream.spin * 0.65 + stream.phase;
          const gx = Math.cos(gradAngle) * baseR;
          const gy = Math.sin(gradAngle) * baseR;
          const streamGrad = ctx.createLinearGradient(cx - gx, cy - gy, cx + gx, cy + gy);
          if (stream.palette === "goldAqua") {
            streamGrad.addColorStop(0, "rgba(253, 224, 71, 0.85)");
            streamGrad.addColorStop(0.45, "rgba(56, 189, 248, 0.72)");
            streamGrad.addColorStop(0.75, "rgba(34, 211, 238, 0.82)");
            streamGrad.addColorStop(1, "rgba(245, 158, 11, 0.85)");
          } else if (stream.palette === "crystal") {
            streamGrad.addColorStop(0, "rgba(165, 243, 252, 0.85)");
            streamGrad.addColorStop(0.5, "rgba(34, 211, 238, 0.65)");
            streamGrad.addColorStop(1, "rgba(251, 191, 36, 0.72)");
          } else {
            streamGrad.addColorStop(0, "rgba(34, 211, 238, 0.88)");
            streamGrad.addColorStop(0.5, "rgba(103, 232, 249, 0.78)");
            streamGrad.addColorStop(1, "rgba(253, 224, 71, 0.84)");
          }
          ctx.lineWidth = stream.widthPx;
          ctx.strokeStyle = streamGrad;
          ctx.stroke();

          // Drifting luminous water droplet beads along stream crests
          const beadStep = 16;
          for (let b = 0; b < streamSegments; b += beadStep) {
            const bx = ptsX[b];
            const by = ptsY[b];
            const distPulse = 0.5 + 0.5 * Math.sin(phaseTime * 3.4 + b * 0.7 + stream.phase);
            if (distPulse < 0.35) continue;
            const beadR = 1.1 + distPulse * 1.9;
            ctx.beginPath();
            ctx.arc(bx, by, beadR, 0, Math.PI * 2);
            ctx.fillStyle =
              b % (beadStep * 2) === 0
                ? `rgba(254, 240, 138, ${(0.38 + distPulse * 0.52).toFixed(3)})`
                : `rgba(165, 243, 252, ${(0.38 + distPulse * 0.54).toFixed(3)})`;
            ctx.fill();
          }
        }

        // 4. Sweeping Liquid Arc Currents Orbiting the Outer Frame
        const arcCount = 5;
        for (let a = 0; a < arcCount; a++) {
          const arcR = minDim * (0.29 + a * 0.055);
          const dir = a % 2 === 0 ? 1 : -1;
          const startAng =
            phaseTime * (0.55 + a * 0.12) * dir + a * ((Math.PI * 2) / arcCount);
          const spanAng = Math.PI * (0.34 + 0.14 * Math.sin(phaseTime * 1.4 + a));
          ctx.beginPath();
          const arcSteps = 28;
          for (let k = 0; k <= arcSteps; k++) {
            const f = k / arcSteps;
            const ang = startAng + f * spanAng;
            const waveOffset =
              Math.sin(f * Math.PI * 3 - phaseTime * 3.6 + a) *
              minDim *
              0.012 *
              Math.sin(f * Math.PI);
            const r = arcR + waveOffset;
            const px = cx + Math.cos(ang) * r;
            const py = cy + Math.sin(ang) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const headX = cx + Math.cos(startAng + spanAng) * arcR;
          const headY = cy + Math.sin(startAng + spanAng) * arcR;
          const tailX = cx + Math.cos(startAng) * arcR;
          const tailY = cy + Math.sin(startAng) * arcR;
          const arcGrad = ctx.createLinearGradient(tailX, tailY, headX, headY);
          arcGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
          arcGrad.addColorStop(0.65, "rgba(103, 232, 249, 0.78)");
          arcGrad.addColorStop(1, "rgba(253, 224, 71, 0.95)");
          ctx.lineWidth = 2.1;
          ctx.lineCap = "round";
          ctx.strokeStyle = arcGrad;
          ctx.stroke();
        }

        // 5. Circular Progress Ring Halo Around Center HUD
        const haloR = minDim * 0.215;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(103, 232, 249, 0.16)";
        ctx.stroke();

        const arcStart = hasChunkProgress
          ? -Math.PI / 2
          : -Math.PI / 2 + phaseTime * 1.4;
        const arcEnd = hasChunkProgress
          ? arcStart + pctProgress * Math.PI * 2
          : arcStart + Math.PI * 0.65;

        const haloGrad = ctx.createLinearGradient(
          cx - haloR,
          cy - haloR,
          cx + haloR,
          cy + haloR
        );
        haloGrad.addColorStop(0, "rgba(34, 211, 238, 0.95)");
        haloGrad.addColorStop(0.55, "rgba(165, 243, 252, 0.95)");
        haloGrad.addColorStop(1, "rgba(251, 191, 36, 0.98)");

        ctx.beginPath();
        ctx.arc(cx, cy, haloR, arcStart, arcEnd);
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.strokeStyle = haloGrad;
        ctx.stroke();

        // Luminous golden-aqua droplet tip at the active progress arc head
        const tipX = cx + Math.cos(arcEnd) * haloR;
        const tipY = cy + Math.sin(arcEnd) * haloR;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(253, 224, 71, 0.95)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tipX, tipY, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(34, 211, 238, 0.25)";
        ctx.fill();
      } else if (isRender && renderVariantRef.current === "minimal-glow-ring") {
        // Minimal Glow Ring (Cyan & Gold) centered around the large percentage readout
        const cx = width * 0.5;
        const cy = height * 0.46;
        const minDim = Math.min(width, height);
        const twoPi = Math.PI * 2;
        const hasChunkProgress =
          typeof cur.totalChunks === "number" && cur.totalChunks > 0;
        const rawProgress = hasChunkProgress
          ? Math.min(
              1,
              Math.max(0.01, (cur.completedChunks ?? 0) / Math.max(1, cur.totalChunks!))
            )
          : 0;
        smoothedProgress += (rawProgress - smoothedProgress) * (reducedMotion ? 1 : 0.16);

        const ringR = Math.max(70, Math.min(168, minDim * 0.245));
        const outerHaloR = ringR * 1.15;
        const innerHairR = ringR * 0.85;

        // 1. Subtle Cyan + Gold Ambient Radial Glow behind the Ring
        const ambientGlow = ctx.createRadialGradient(
          cx,
          cy,
          ringR * 0.35,
          cx,
          cy,
          ringR * 2.15
        );
        ambientGlow.addColorStop(
          0,
          `rgba(34, 211, 238, ${(0.16 + smoothedEnergy * 0.08).toFixed(3)})`
        );
        ambientGlow.addColorStop(
          0.48,
          `rgba(251, 191, 36, ${(0.07 + smoothedEnergy * 0.04).toFixed(3)})`
        );
        ambientGlow.addColorStop(1, "rgba(2, 6, 14, 0)");
        ctx.fillStyle = ambientGlow;
        ctx.fillRect(0, 0, width, height);

        // 2. Clean Dark Translucent Inner Disc for High-Contrast Percentage Readout
        ctx.beginPath();
        ctx.arc(cx, cy, ringR - 6, 0, twoPi);
        ctx.fillStyle = "rgba(5, 11, 22, 0.68)";
        ctx.fill();

        // 3. Outer Soft Guide Halo & Inner Fine Hairline Ring
        ctx.beginPath();
        ctx.arc(cx, cy, outerHaloR, 0, twoPi);
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(103, 232, 249, 0.14)";
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, innerHairR, 0, twoPi);
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.14)";
        ctx.stroke();

        // 4. Primary Base Track Ring
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, twoPi);
        ctx.lineWidth = 6;
        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.stroke();

        // 5. Active Cyan-to-Gold Progress Arc
        const startAng = -Math.PI / 2;
        const progressSweep = hasChunkProgress
          ? Math.max(0.04, smoothedProgress) * twoPi
          : Math.PI * 0.72;
        const endAng = startAng + progressSweep;

        const progressGrad = ctx.createLinearGradient(
          cx - ringR,
          cy - ringR,
          cx + ringR,
          cy + ringR
        );
        progressGrad.addColorStop(0, "rgba(34, 211, 238, 0.96)");
        progressGrad.addColorStop(0.5, "rgba(103, 232, 249, 0.98)");
        progressGrad.addColorStop(1, "rgba(251, 191, 36, 0.98)");

        // Soft bloom beneath progress arc
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, startAng, endAng);
        ctx.lineWidth = 13;
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
        ctx.stroke();
        ctx.restore();

        // Crisp foreground progress arc
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, startAng, endAng);
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.strokeStyle = progressGrad;
        ctx.stroke();

        // 6. Continuous Orbiting Running Light Sweep (Cyan -> Aqua -> Gold Head)
        const runnerHeadAng = reducedMotion
          ? endAng
          : -Math.PI / 2 + phaseTime * 2.25;
        const runnerTailSpan = Math.PI * 0.46;
        const runnerSlices = 28;

        for (let s = 0; s < runnerSlices; s++) {
          const f0 = s / runnerSlices;
          const f1 = (s + 1) / runnerSlices;
          const a0 = runnerHeadAng - runnerTailSpan * (1 - f0);
          const a1 = runnerHeadAng - runnerTailSpan * (1 - f1);
          const alpha = Math.pow(f1, 2.1);

          ctx.beginPath();
          ctx.arc(cx, cy, ringR, a0, a1);
          ctx.lineWidth = 4.5 + f1 * 3.5;
          ctx.lineCap = "round";
          ctx.strokeStyle =
            f1 > 0.72
              ? `rgba(253, 224, 71, ${(alpha * 0.95).toFixed(3)})`
              : `rgba(103, 232, 249, ${(alpha * 0.85).toFixed(3)})`;
          ctx.stroke();
        }

        // Secondary subtle counter-orbiting gold highlight along outer halo ring
        const outerHeadAng = reducedMotion
          ? Math.PI * 0.25
          : Math.PI * 0.5 - phaseTime * 1.15;
        const outerTailSpan = Math.PI * 0.28;
        const outerSlices = 16;
        for (let s = 0; s < outerSlices; s++) {
          const f0 = s / outerSlices;
          const f1 = (s + 1) / outerSlices;
          const a0 = outerHeadAng + outerTailSpan * (1 - f0);
          const a1 = outerHeadAng + outerTailSpan * (1 - f1);
          const alpha = Math.pow(f1, 2.0) * 0.65;
          ctx.beginPath();
          ctx.arc(cx, cy, outerHaloR, a0, a1);
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.strokeStyle = `rgba(251, 191, 36, ${alpha.toFixed(3)})`;
          ctx.stroke();
        }

        // Glowing Head Bead on Main Ring
        const headX = cx + Math.cos(runnerHeadAng) * ringR;
        const headY = cy + Math.sin(runnerHeadAng) * ringR;
        const headAura = ctx.createRadialGradient(headX, headY, 0, headX, headY, 16);
        headAura.addColorStop(0, "rgba(254, 249, 195, 0.98)");
        headAura.addColorStop(0.35, "rgba(251, 191, 36, 0.62)");
        headAura.addColorStop(0.7, "rgba(34, 211, 238, 0.28)");
        headAura.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.beginPath();
        ctx.arc(headX, headY, 16, 0, twoPi);
        ctx.fillStyle = headAura;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(headX, headY, 3.8, 0, twoPi);
        ctx.fillStyle = "#fef9c3";
        ctx.fill();
      } else if (isRender) {
        // Lively Full-Frame Zoom-Out Radar Signal Visualization
        const cx = width * 0.5;
        const cy = height * 0.51;
        const minDim = Math.min(width, height);
        const maxRadius = Math.hypot(width, height) * 0.62;
        const hasChunkProgress =
          typeof cur.totalChunks === "number" && cur.totalChunks > 0;
        const rawProgress = hasChunkProgress
          ? Math.min(1, Math.max(0.01, (cur.completedChunks ?? 0) / Math.max(1, cur.totalChunks!)))
          : 0;
        smoothedProgress += (rawProgress - smoothedProgress) * (reducedMotion ? 1 : 0.16);

        // 1. Deep Tactical Cyan-Indigo Radar Aura
        const radarAura = ctx.createRadialGradient(
          cx,
          cy,
          minDim * 0.03,
          cx,
          cy,
          maxRadius * 0.95
        );
        radarAura.addColorStop(
          0,
          `rgba(34, 211, 238, ${(0.18 + smoothedEnergy * 0.14).toFixed(3)})`
        );
        radarAura.addColorStop(
          0.36,
          `rgba(56, 189, 248, ${(0.1 + smoothedEnergy * 0.07).toFixed(3)})`
        );
        radarAura.addColorStop(
          0.66,
          `rgba(99, 102, 241, ${(0.08 + smoothedEnergy * 0.04).toFixed(3)})`
        );
        radarAura.addColorStop(1, "rgba(2, 6, 14, 0)");
        ctx.fillStyle = radarAura;
        ctx.fillRect(0, 0, width, height);

        // 2. Full-Frame Radial Azimuth Spokes & Crosshairs
        const spokeCount = 16;
        const innerSpokeR = minDim * 0.06;
        for (let s = 0; s < spokeCount; s++) {
          const ang = (s / spokeCount) * Math.PI * 2 + (reducedMotion ? 0 : phaseTime * 0.03);
          const isCardinal = s % 4 === 0;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * innerSpokeR, cy + Math.sin(ang) * innerSpokeR);
          ctx.lineTo(cx + Math.cos(ang) * maxRadius, cy + Math.sin(ang) * maxRadius);
          ctx.lineWidth = isCardinal ? 1.0 : 0.65;
          ctx.setLineDash(isCardinal ? [] : [4, 7]);
          ctx.strokeStyle = isCardinal
            ? "rgba(103, 232, 249, 0.22)"
            : "rgba(99, 102, 241, 0.14)";
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // 3. Zoom-Out Concentric Range Rings (rings enter from outer frame and recede inward continuously)
        const zoomRingCount = 10;
        for (let i = 0; i < zoomRingCount; i++) {
          const life = reducedMotion
            ? i / zoomRingCount
            : (phaseTime * 0.29 + i / zoomRingCount) % 1;
          const zoomScale = Math.pow(0.05, life); // Exponential optical Zoom-Out perspective
          const r = maxRadius * 1.06 * zoomScale;
          if (r < 6) continue;

          const fadeIn = Math.min(1, life * 5.2);
          const fadeOut = Math.min(1, (1 - life) * 3.6);
          const alpha = fadeIn * fadeOut;
          if (alpha < 0.015) continue;

          const isDashed = i % 3 === 1;
          const isEmeraldLock = i % 3 === 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          if (isDashed) {
            const dashLen = Math.max(3, 14 * zoomScale);
            ctx.setLineDash([dashLen, dashLen * 1.35]);
          } else {
            ctx.setLineDash([]);
          }
          ctx.lineWidth = Math.max(0.7, 2.0 * zoomScale + 0.55);
          ctx.strokeStyle = isEmeraldLock
            ? `rgba(52, 211, 153, ${(alpha * 0.42).toFixed(3)})`
            : isDashed
            ? `rgba(129, 140, 248, ${(alpha * 0.44).toFixed(3)})`
            : `rgba(34, 211, 238, ${(alpha * 0.56).toFixed(3)})`;
          ctx.stroke();

          // Calibrated range tick notches along solid rings that shrink with zoom-out
          if (!isDashed && r > minDim * 0.14) {
            ctx.setLineDash([]);
            const tickSize = Math.max(2.5, 9 * zoomScale);
            for (let t = 0; t < 4; t++) {
              const tAng = t * (Math.PI * 0.5) + phaseTime * (i % 2 === 0 ? 0.15 : -0.12);
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(tAng) * (r - tickSize), cy + Math.sin(tAng) * (r - tickSize));
              ctx.lineTo(cx + Math.cos(tAng) * (r + tickSize), cy + Math.sin(tAng) * (r + tickSize));
              ctx.lineWidth = 1.2;
              ctx.strokeStyle = `rgba(165, 243, 252, ${(alpha * 0.55).toFixed(3)})`;
              ctx.stroke();
            }
          }
        }
        ctx.setLineDash([]);

        // 4. Lively 360° Rotating Radar Sweep Beam (Trailing Phosphor Cone + Leading Laser Ray)
        const sweepAngle = reducedMotion
          ? -Math.PI * 0.25
          : phaseTime * 1.85 - Math.PI * 0.5;
        const trailSpan = 1.18;
        const wedgeSlices = 20;
        for (let w = 0; w < wedgeSlices; w++) {
          const f0 = w / wedgeSlices;
          const f1 = (w + 1) / wedgeSlices;
          const a0 = sweepAngle - trailSpan * (1 - f0);
          const a1 = sweepAngle - trailSpan * (1 - f1);
          const sliceAlpha = Math.pow(f1, 2.1) * (0.14 + smoothedEnergy * 0.09);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxRadius, a0, a1);
          ctx.closePath();
          ctx.fillStyle = `rgba(34, 211, 238, ${sliceAlpha.toFixed(3)})`;
          ctx.fill();
        }

        // Crisp Leading Radar Scan Ray
        const rayEndX = cx + Math.cos(sweepAngle) * maxRadius;
        const rayEndY = cy + Math.sin(sweepAngle) * maxRadius;
        const rayGrad = ctx.createLinearGradient(cx, cy, rayEndX, rayEndY);
        rayGrad.addColorStop(0, "rgba(165, 243, 252, 0.25)");
        rayGrad.addColorStop(0.35, "rgba(34, 211, 238, 0.92)");
        rayGrad.addColorStop(0.8, "rgba(52, 211, 153, 0.72)");
        rayGrad.addColorStop(1, "rgba(34, 211, 238, 0.15)");
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rayEndX, rayEndY);
        ctx.lineWidth = 2.1;
        ctx.strokeStyle = rayGrad;
        ctx.stroke();

        // 5. Zooming-Out Radar Target Blips & Sweep-Triggered Echo Pings
        const blipCount = 16;
        const twoPi = Math.PI * 2;
        const normSweep = ((sweepAngle % twoPi) + twoPi) % twoPi;
        for (let b = 0; b < blipCount; b++) {
          const blipLife = reducedMotion
            ? (b / blipCount)
            : (phaseTime * 0.2 + b * 0.0625) % 1;
          const bZoom = Math.pow(0.075, blipLife);
          const br = maxRadius * 0.98 * bZoom;
          if (br < minDim * 0.1) continue;

          const bAng = ((b * 2.399963 + phaseTime * 0.045) % twoPi + twoPi) % twoPi;
          const bx = cx + Math.cos(bAng) * br;
          const by = cy + Math.sin(bAng) * br;

          const lifeFade =
            Math.min(1, blipLife * 5) * Math.min(1, (1 - blipLife) * 3.5);
          if (lifeFade < 0.02) continue;

          const angBehindSweep = ((normSweep - bAng) % twoPi + twoPi) % twoPi;
          const echoWindow = 2.35;
          const echoStrength =
            angBehindSweep < echoWindow
              ? Math.pow(1 - angBehindSweep / echoWindow, 2.0)
              : 0.08;

          const coreR = Math.max(1.4, (2.2 + echoStrength * 2.8) * (0.45 + bZoom * 0.65));
          ctx.beginPath();
          ctx.arc(bx, by, coreR, 0, twoPi);
          ctx.fillStyle =
            echoStrength > 0.55
              ? `rgba(224, 242, 254, ${(lifeFade * (0.4 + echoStrength * 0.6)).toFixed(3)})`
              : `rgba(52, 211, 153, ${(lifeFade * (0.28 + echoStrength * 0.55)).toFixed(3)})`;
          ctx.fill();

          // Expanding ping echo ring & corner target lock bracket right after beam sweeps across
          if (echoStrength > 0.18) {
            const pingProgress = Math.min(1, angBehindSweep / echoWindow);
            const echoR = coreR + pingProgress * (10 + 18 * bZoom);
            ctx.beginPath();
            ctx.arc(bx, by, echoR, 0, twoPi);
            ctx.lineWidth = 1.25;
            ctx.strokeStyle = `rgba(34, 211, 238, ${(lifeFade * echoStrength * 0.72).toFixed(3)})`;
            ctx.stroke();

            if (echoStrength > 0.48 && bZoom > 0.22) {
              const brk = 6 + 6 * bZoom;
              const arm = brk * 0.45;
              ctx.lineWidth = 1.1;
              ctx.strokeStyle = `rgba(165, 243, 252, ${(lifeFade * echoStrength * 0.75).toFixed(3)})`;
              ctx.beginPath();
              // Top-left & bottom-right mini reticle corners
              ctx.moveTo(bx - brk, by - brk + arm);
              ctx.lineTo(bx - brk, by - brk);
              ctx.lineTo(bx - brk + arm, by - brk);
              ctx.moveTo(bx + brk - arm, by + brk);
              ctx.lineTo(bx + brk, by + brk);
              ctx.lineTo(bx + brk, by + brk - arm);
              ctx.stroke();
            }
          }
        }

        // 6. Outer Rotating Compass Caliper & Live Signal Equalizer Ring
        const compassR = minDim * 0.345;
        const tickCount = 72;
        for (let k = 0; k < tickCount; k++) {
          const u = k / tickCount;
          const ang = u * twoPi + (reducedMotion ? 0 : phaseTime * 0.14);
          let peakAmp = 0.25;
          if (peaks && peaks.length > 0) {
            const pIdx = Math.floor(((u + targetProgress * 0.4) % 1) * peaks.length);
            peakAmp = peaks[pIdx] ?? 0.25;
          } else {
            peakAmp = 0.35 + 0.35 * Math.sin(u * twoPi * 6 - phaseTime * 4.2);
          }
          const isMajor = k % 6 === 0;
          const tickLen =
            (isMajor ? 7 : 3) + peakAmp * minDim * (0.018 + smoothedEnergy * 0.022);
          const rIn = compassR - tickLen * 0.35;
          const rOut = compassR + tickLen * 0.65;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
          ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
          ctx.lineWidth = isMajor ? 1.6 : 1.0;
          ctx.strokeStyle = isMajor
            ? `rgba(165, 243, 252, ${(0.35 + peakAmp * 0.45).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.22 + peakAmp * 0.35).toFixed(3)})`;
          ctx.stroke();
        }

        // Counter-rotating dual HUD caliper arcs around compass
        for (let cArc = 0; cArc < 3; cArc++) {
          const aStart = -phaseTime * 0.42 + cArc * ((twoPi) / 3);
          ctx.beginPath();
          ctx.arc(cx, cy, minDim * 0.28, aStart, aStart + Math.PI * 0.38);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = "rgba(129, 140, 248, 0.42)";
          ctx.stroke();
        }

        // 7. Center Circular Render Progress Ring Halo
        const haloR = minDim * 0.215;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, twoPi);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(34, 211, 238, 0.16)";
        ctx.stroke();

        const arcStart = hasChunkProgress
          ? -Math.PI / 2
          : -Math.PI / 2 + phaseTime * 1.6;
        const arcEnd = hasChunkProgress
          ? arcStart + smoothedProgress * twoPi
          : arcStart + Math.PI * 0.7;

        const haloGrad = ctx.createLinearGradient(
          cx - haloR,
          cy - haloR,
          cx + haloR,
          cy + haloR
        );
        haloGrad.addColorStop(0, "rgba(34, 211, 238, 0.96)");
        haloGrad.addColorStop(0.55, "rgba(52, 211, 153, 0.95)");
        haloGrad.addColorStop(1, "rgba(129, 140, 248, 0.96)");

        ctx.beginPath();
        ctx.arc(cx, cy, haloR, arcStart, arcEnd);
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.strokeStyle = haloGrad;
        ctx.stroke();

        const tipX = cx + Math.cos(arcEnd) * haloR;
        const tipY = cy + Math.sin(arcEnd) * haloR;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 4.0, 0, twoPi);
        ctx.fillStyle = "rgba(224, 242, 254, 0.98)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tipX, tipY, 8.5, 0, twoPi);
        ctx.fillStyle = "rgba(34, 211, 238, 0.28)";
        ctx.fill();
      } else {
        // Subtle atmospheric center glow under the wave field for file and live modes
        const aura = ctx.createRadialGradient(
          width * 0.5,
          height * 0.52,
          Math.min(width, height) * 0.05,
          width * 0.5,
          height * 0.52,
          Math.max(width, height) * 0.7
        );
        if (isLive) {
          aura.addColorStop(
            0,
            `rgba(16, 185, 129, ${(0.14 + smoothedEnergy * 0.12).toFixed(3)})`
          );
          aura.addColorStop(0.45, "rgba(56, 189, 248, 0.08)");
          aura.addColorStop(1, "rgba(4, 8, 16, 0)");
        } else {
          aura.addColorStop(
            0,
            `rgba(56, 189, 248, ${(0.15 + smoothedEnergy * 0.12).toFixed(3)})`
          );
          aura.addColorStop(0.48, "rgba(245, 158, 11, 0.07)");
          aura.addColorStop(1, "rgba(4, 8, 16, 0)");
        }
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, width, height);

        // Full-frame 3D-projected woven mesh / signal field covering the entire video canvas
        const isPortrait = height > width;
        const cols = isPortrait ? 22 : 36;
        const rows = isPortrait ? 24 : 18;
        const scanPos = isLive
          ? 0.5 + 0.36 * Math.sin(phaseTime * 0.85)
          : 0.12 + targetProgress * 0.76;

        const pointsX = new Float32Array((rows + 1) * (cols + 1));
        const pointsY = new Float32Array((rows + 1) * (cols + 1));
        const pointsAmp = new Float32Array((rows + 1) * (cols + 1));

        const minDim = Math.min(width, height);
        const maxWaveLift = minDim * (0.045 + smoothedEnergy * 0.095);

        for (let r = 0; r <= rows; r++) {
          const vNorm = r / rows; // 0 (top) -> 1 (bottom)
          const persp = 0.84 + vNorm * 0.32;
          const baseY = -height * 0.04 + vNorm * height * 1.08;
          const centerBandWeight = Math.exp(-Math.pow((vNorm - 0.52) / 0.44, 2));

          for (let c = 0; c <= cols; c++) {
            const uNorm = c / cols; // 0 (left) -> 1 (right)
            const centeredU = uNorm - 0.5;
            const baseX = width * 0.5 + centeredU * width * 1.12 * persp;

            let peakSample = 0.25;
            if (!isLive && peaks && peaks.length > 0) {
              const peakWindowStart = Math.max(0, Math.floor(targetProgress * 0.7 * peaks.length));
              const span = Math.max(12, Math.floor(peaks.length * 0.35));
              const pIdx = Math.min(
                peaks.length - 1,
                (peakWindowStart + Math.floor(uNorm * span)) % peaks.length
              );
              peakSample = peaks[pIdx] ?? 0.2;
            } else if (isLive) {
              peakSample =
                0.22 +
                (cur.liveLevel ?? 0) *
                  (0.55 + 0.45 * Math.sin(uNorm * Math.PI * 3 + phaseTime * 4.2));
            }

            const distToScan = Math.abs(uNorm - scanPos);
            const scanFocus = Math.exp(-Math.pow(distToScan / 0.18, 2));

            // Multi-harmonic standing + traveling wave
            const wave1 = Math.sin(uNorm * 8.8 - phaseTime * 2.3 + vNorm * 3.1);
            const wave2 = Math.cos(uNorm * 5.2 + phaseTime * 1.55 - vNorm * 4.6);
            const wave3 = Math.sin((uNorm + vNorm) * 11.4 - phaseTime * 3.1) * 0.45;
            const ripple =
              Math.sin(Math.hypot(uNorm - scanPos, vNorm - 0.52) * 16 - phaseTime * 4.6) *
              scanFocus *
              0.75;

            const harmonic = (wave1 * 0.48 + wave2 * 0.34 + wave3 * 0.18 + ripple) * 0.68;
            const elevationFactor =
              (0.32 + centerBandWeight * 0.68) * (0.45 + peakSample * 0.95 + scanFocus * 0.35);

            const dy = harmonic * maxWaveLift * elevationFactor;
            const dx = wave2 * minDim * 0.009 * (0.4 + smoothedEnergy * 0.6);

            const idx = r * (cols + 1) + c;
            pointsX[idx] = baseX + dx;
            pointsY[idx] = baseY - dy;
            pointsAmp[idx] = Math.min(
              1,
              Math.max(0, Math.abs(harmonic) * 0.55 * elevationFactor + scanFocus * 0.45)
            );
          }
        }

        // 1. Subtle diagonal mesh micro-facets in high-energy zones
        ctx.lineWidth = 0.75;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const i00 = r * (cols + 1) + c;
            const i11 = (r + 1) * (cols + 1) + (c + 1);
            const cellAmp = (pointsAmp[i00] + pointsAmp[i11]) * 0.5;
            if (cellAmp < 0.24) continue;
            ctx.beginPath();
            ctx.moveTo(pointsX[i00], pointsY[i00]);
            ctx.lineTo(pointsX[i11], pointsY[i11]);
            ctx.strokeStyle = isLive
              ? `rgba(52, 211, 153, ${(cellAmp * 0.15).toFixed(3)})`
              : `rgba(56, 189, 248, ${(cellAmp * 0.14).toFixed(3)})`;
            ctx.stroke();
          }
        }

        // 2. Longitude (Vertical / Depth) Strands
        for (let c = 0; c <= cols; c++) {
          const uNorm = c / cols;
          const distToScan = Math.abs(uNorm - scanPos);
          const scanHighlight = Math.exp(-Math.pow(distToScan / 0.14, 2));
          ctx.beginPath();
          for (let r = 0; r <= rows; r++) {
            const idx = r * (cols + 1) + c;
            if (r === 0) ctx.moveTo(pointsX[idx], pointsY[idx]);
            else ctx.lineTo(pointsX[idx], pointsY[idx]);
          }
          const alpha = 0.08 + scanHighlight * 0.22 + smoothedEnergy * 0.06;
          ctx.lineWidth = 0.75 + scanHighlight * 0.75;
          ctx.strokeStyle = isLive
            ? `rgba(110, 231, 183, ${alpha.toFixed(3)})`
            : scanHighlight > 0.42
            ? `rgba(251, 191, 36, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
          ctx.stroke();
        }

        // 3. Latitude (Horizontal) Wave Strands with Gradient Luminance
        for (let r = 0; r <= rows; r++) {
          const vNorm = r / rows;
          const bandFocus = Math.exp(-Math.pow((vNorm - 0.52) / 0.42, 2));
          ctx.beginPath();
          for (let c = 0; c <= cols; c++) {
            const idx = r * (cols + 1) + c;
            if (c === 0) {
              ctx.moveTo(pointsX[idx], pointsY[idx]);
            } else {
              const prevIdx = idx - 1;
              const midX = (pointsX[prevIdx] + pointsX[idx]) * 0.5;
              const midY = (pointsY[prevIdx] + pointsY[idx]) * 0.5;
              ctx.quadraticCurveTo(pointsX[prevIdx], pointsY[prevIdx], midX, midY);
              if (c === cols) {
                ctx.lineTo(pointsX[idx], pointsY[idx]);
              }
            }
          }
          const grad = ctx.createLinearGradient(0, 0, width, 0);
          const baseAlpha = 0.1 + bandFocus * 0.24 + smoothedEnergy * 0.08;
          const crestAlpha = Math.min(0.88, baseAlpha + 0.36);
          const scanLeft = Math.max(0, scanPos - 0.18);
          const scanRight = Math.min(1, scanPos + 0.18);

          if (isLive) {
            grad.addColorStop(0, `rgba(56, 189, 248, ${(baseAlpha * 0.7).toFixed(3)})`);
            grad.addColorStop(scanLeft, `rgba(52, 211, 153, ${baseAlpha.toFixed(3)})`);
            grad.addColorStop(scanPos, `rgba(167, 243, 208, ${crestAlpha.toFixed(3)})`);
            grad.addColorStop(scanRight, `rgba(52, 211, 153, ${baseAlpha.toFixed(3)})`);
            grad.addColorStop(1, `rgba(56, 189, 248, ${(baseAlpha * 0.7).toFixed(3)})`);
          } else {
            grad.addColorStop(0, `rgba(56, 189, 248, ${(baseAlpha * 0.72).toFixed(3)})`);
            grad.addColorStop(scanLeft, `rgba(125, 211, 252, ${baseAlpha.toFixed(3)})`);
            grad.addColorStop(scanPos, `rgba(251, 191, 36, ${crestAlpha.toFixed(3)})`);
            grad.addColorStop(scanRight, `rgba(125, 211, 252, ${baseAlpha.toFixed(3)})`);
            grad.addColorStop(1, `rgba(56, 189, 248, ${(baseAlpha * 0.72).toFixed(3)})`);
          }

          ctx.lineWidth = 0.9 + bandFocus * 0.9;
          ctx.strokeStyle = grad;
          ctx.stroke();
        }

        // 4. Luminous Crest Nodes
        for (let r = 1; r < rows; r += 2) {
          for (let c = 1; c < cols; c += 2) {
            const idx = r * (cols + 1) + c;
            const amp = pointsAmp[idx];
            if (amp < 0.34) continue;
            const radius = 1.1 + amp * 1.9;
            ctx.beginPath();
            ctx.arc(pointsX[idx], pointsY[idx], radius, 0, Math.PI * 2);
            ctx.fillStyle = isLive
              ? `rgba(167, 243, 208, ${(0.25 + amp * 0.65).toFixed(3)})`
              : amp > 0.56
              ? `rgba(253, 224, 71, ${(0.3 + amp * 0.62).toFixed(3)})`
              : `rgba(186, 230, 253, ${(0.22 + amp * 0.5).toFixed(3)})`;
            ctx.fill();
          }
        }
      }

      ctx.restore();

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawMeshFrame);
      }
    };

    drawStaticRef.current = () => {
      if (reducedMotion) {
        drawMeshFrame(performance.now());
      }
    };

    rafId = window.requestAnimationFrame(drawMeshFrame);

    return () => {
      drawStaticRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [state.active, state.mode]);

  useEffect(() => {
    if (state.active) {
      drawStaticRef.current?.();
    }
  }, [state.active, state.completedChunks, state.totalChunks, renderVariant]);

  if (!state.active) return null;

  const isSynth = state.mode === "synthesize";
  const isRender = state.mode === "render";
  const isMinimalGlowRender =
    isRender && renderVariant === "minimal-glow-ring";
  const hasProgress =
    typeof state.totalChunks === "number" && state.totalChunks > 0;
  const pct = hasProgress
    ? Math.min(
        100,
        Math.max(
          isMinimalGlowRender ? 0 : isRender ? 1 : 4,
          Math.round(
            ((state.completedChunks ?? 0) / Math.max(1, state.totalChunks!)) * 100
          )
        )
      )
    : 0;

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-0 z-[25] pointer-events-none select-none overflow-hidden"
    >
      {/* Measured translucent radial scrim so full-frame visuals & Khmer copy stay crisp over any video */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 ${
          isSynth
            ? "bg-[radial-gradient(ellipse_at_center,rgba(4,14,26,0.44)_0%,rgba(3,8,16,0.86)_100%)]"
            : isMinimalGlowRender
            ? "bg-[radial-gradient(ellipse_at_center,rgba(4,10,22,0.52)_0%,rgba(2,6,14,0.88)_100%)]"
            : isRender
            ? "bg-[radial-gradient(ellipse_at_center,rgba(3,10,22,0.42)_0%,rgba(2,6,14,0.88)_100%)]"
            : "bg-[radial-gradient(ellipse_at_center,rgba(6,11,20,0.48)_0%,rgba(4,8,15,0.86)_100%)]"
        }`}
      />

      {/* Full-Video-Frame Acoustic / Circular Water-Wave / Minimal Glow Ring Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full block"
      />

      {/* Top Row: Clean Unboxed Status Metadata + Stop Control */}
      <div className="relative z-10 flex items-start justify-between gap-3 px-4 pt-3.5 md:px-5 md:pt-4">
        <div className="flex items-center gap-2 text-xs text-slate-200 min-w-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
          {state.mode === "live" ? (
            <Radio className="w-4 h-4 text-emerald-300 shrink-0" />
          ) : isRender ? (
            <Film className="w-4 h-4 text-cyan-300 shrink-0" />
          ) : isSynth ? (
            <AudioLines className="w-4 h-4 text-cyan-300 shrink-0" />
          ) : (
            <Waves className="w-4 h-4 text-sky-300 shrink-0" />
          )}
          <span className="font-semibold text-white truncate">
            {state.phaseLabel}
          </span>
          {state.modelLabel && (
            <>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span
                className={`truncate ${
                  isMinimalGlowRender
                    ? "text-amber-200/95"
                    : isRender
                    ? "text-cyan-200/95"
                    : isSynth
                    ? "text-cyan-200/95"
                    : "text-sky-200/90"
                }`}
              >
                {state.modelLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {state.mode === "live" && onToggleLiveMonitorAudio && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleLiveMonitorAudio();
              }}
              className={`pointer-events-auto px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 backdrop-blur-md transition-colors whitespace-nowrap shrink-0 ${
                liveMonitorAudio
                  ? "bg-sky-500/25 border-sky-400/60 text-sky-100"
                  : "bg-slate-950/75 border-white/20 text-slate-200 hover:text-white"
              }`}
            >
              {liveMonitorAudio ? (
                <Volume2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>សំឡេង Live</span>
            </button>
          )}
          {state.mode === "live" && onFlushLiveUtterance && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFlushLiveUtterance();
              }}
              className="pointer-events-auto px-2.5 py-1.5 rounded-lg border border-amber-400/45 bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium text-amber-100 backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
            >
              បញ្ចូលឃ្លាឥឡូវ
            </button>
          )}
          {onCancel && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancel();
              }}
              className="pointer-events-auto px-3 py-1.5 rounded-lg border border-white/20 bg-slate-950/75 hover:bg-rose-950/80 hover:border-rose-400/55 text-xs font-medium text-slate-100 hover:text-rose-100 flex items-center gap-1.5 backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3 h-3 fill-current text-rose-400 shrink-0" />
              <span>បញ្ឈប់</span>
            </button>
          )}
        </div>
      </div>

      {/* Minimal Glow Ring HUD (Main Stage Player Render Only) */}
      {isMinimalGlowRender ? (
        <>
          <div className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center justify-center text-center">
            <div className="font-mono-tabular font-bold leading-none tracking-tight text-4xl sm:text-5xl md:text-6xl text-white drop-shadow-[0_4px_18px_rgba(34,211,238,0.45)] flex items-baseline justify-center">
              <span>{pct}</span>
              <span className="text-xl sm:text-2xl md:text-3xl font-semibold text-amber-300 ml-0.5">
                %
              </span>
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-3.5 md:bottom-6 z-10 flex flex-col items-center gap-1 px-4 text-center">
            <div className="text-sm md:text-base font-semibold text-white tracking-wide [text-wrap:balance] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              កំពុង Render វីដេអូ MP4
            </div>
            {(state.latestKhmerText || state.phrasesFound > 0) && (
              <div className="max-w-lg w-full flex items-center justify-center gap-2 text-xs text-cyan-100/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {state.latestKhmerText && (
                  <span className="truncate">{state.latestKhmerText}</span>
                )}
                {state.latestKhmerText && state.phrasesFound > 0 && (
                  <span className="text-slate-400 shrink-0" aria-hidden="true">
                    ·
                  </span>
                )}
                {state.phrasesFound > 0 && (
                  <span className="font-mono-tabular text-amber-200/95 whitespace-nowrap shrink-0">
                    {state.phrasesFound} ឃ្លា
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        /* Default Center Floating HUD */
        <div className="relative z-10 h-[calc(100%-3.25rem)] flex flex-col items-center justify-center px-5 pb-5 text-center">
          <div className="max-w-xl w-full flex flex-col items-center gap-2">
            <div className="text-base md:text-xl font-bold text-white tracking-wide [text-wrap:balance] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              {state.mode === "live"
                ? state.isConnecting
                  ? "កំពុងភ្ជាប់សំឡេងផ្ទាល់..."
                  : state.isThinking
                  ? "កំពុងស្តាប់ & វិភាគអត្ថន័យ..."
                  : "កំពុងស្តាប់សំឡេងផ្ទាល់ & បំបែកឃ្លា"
                : isRender
                ? "កំពុង Render វីដេអូ MP4"
                : isSynth
                ? state.isRetry
                  ? "កំពុងព្យាយាមបង្កើតសំឡេង ApsaraVox ដែលនៅសល់..."
                  : "កំពុងបង្កើតសំឡេង ApsaraVox"
                : "កំពុងស្តាប់សំឡេង & បំបែកឃ្លា"}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {isRender ? (
                <>
                  <span className="font-mono-tabular font-semibold text-cyan-300">
                    {pct}%
                  </span>
                  {state.phrasesFound > 0 && (
                    <>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-slate-200">
                        {state.phrasesFound} ឃ្លា
                      </span>
                    </>
                  )}
                </>
              ) : isSynth ? (
                <>
                  <span className="font-mono-tabular font-semibold text-cyan-300">
                    បង្កើតបាន {state.completedChunks ?? 0}/
                    {state.totalChunks ?? state.phrasesFound} ឃ្លា
                  </span>
                  {hasProgress && (
                    <>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-amber-300 font-semibold">
                        {pct}%
                      </span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span className="font-mono-tabular font-semibold text-amber-300">
                    រកឃើញ {state.phrasesFound} ឃ្លា
                  </span>
                  {hasProgress && (
                    <>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-sky-200">
                        ផ្នែក {state.completedChunks ?? 0}/{state.totalChunks}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-white font-semibold">
                        {pct}%
                      </span>
                    </>
                  )}
                </>
              )}
            </div>

            {hasProgress && (
              <div className="w-60 md:w-80 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-300 ease-out ${
                    isRender
                      ? "bg-gradient-to-r from-cyan-400 via-sky-300 to-indigo-400"
                      : isSynth
                      ? "bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-400"
                      : "bg-gradient-to-r from-sky-400 via-amber-300 to-amber-400"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}

            {(state.latestOriginalText || state.latestKhmerText) && (
              <div
                className={`mt-2 w-full max-w-lg px-4 py-2.5 rounded-xl border bg-slate-950/65 backdrop-blur-md text-left space-y-1 ${
                  isSynth ? "border-cyan-400/25" : "border-white/15"
                }`}
              >
                {(state.latestSpeakerName || state.latestVoiceName) && (
                  <div className="text-[11px] font-medium text-amber-300 truncate">
                    <span>{state.latestSpeakerName || "តួអង្គ"}</span>
                    {state.latestVoiceName && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">
                          {" "}
                          ·{" "}
                        </span>
                        <span
                          className={
                            isSynth ? "text-cyan-200/95" : "text-amber-100/90"
                          }
                        >
                          {state.latestVoiceName}
                        </span>
                      </>
                    )}
                  </div>
                )}
                {state.latestOriginalText && (
                  <div className="text-xs text-slate-200 truncate">
                    {state.latestOriginalText}
                  </div>
                )}
                {state.latestKhmerText && (
                  <div className="text-xs md:text-sm font-medium text-white truncate">
                    {state.latestKhmerText}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
