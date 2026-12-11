import {
  TITLE_COLOR_PRESETS,
  formatEpisodeLabel,
  isTitleOverlayVisibleAt,
  type TitleAnimationStyle,
  type TitleOverlayConfig,
} from "./titleOverlayHelpers";

export function getTitleAnimationClass(anim: TitleAnimationStyle): string {
  switch (anim) {
    case "fade_in":
      return "animate-title-fade-in";
    case "slide_down":
      return "animate-title-slide-down";
    case "float":
      return "animate-logo-float";
    case "pulse":
      return "animate-logo-pulse";
    case "shimmer":
      return "animate-logo-shimmer";
    default:
      return "";
  }
}

export function splitKhmerTitleLines(
  text: string,
  maxWidth: number,
  measureFn: (s: string) => number
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const paragraphs = trimmed.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    if (measureFn(clean) <= maxWidth) {
      lines.push(clean);
      continue;
    }

    // Use Intl.Segmenter for Khmer word/grapheme-safe wrapping
    let tokens: string[];
    const SegmenterCtor = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: "word" | "grapheme" }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (SegmenterCtor) {
      const seg = new SegmenterCtor("km", { granularity: "word" });
      tokens = Array.from(seg.segment(clean), (s) => s.segment);
    } else {
      tokens = clean.split(/(\s+)/);
    }

    let current = "";
    for (const tok of tokens) {
      const candidate = current + tok;
      if (current && measureFn(candidate.trimEnd()) > maxWidth) {
        lines.push(current.trim());
        current = tok.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current.trim()) {
      lines.push(current.trim());
    }
  }

  return lines.slice(0, 4);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawRibbonFlagPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  slant: number
) {
  ctx.beginPath();
  ctx.moveTo(x + slant, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - slant, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

export function drawTitleOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  config: TitleOverlayConfig | undefined,
  canvasW: number,
  canvasH: number,
  elapsedSec: number
): void {
  if (!config || !isTitleOverlayVisibleAt(config, elapsedSec)) return;

  const theme = TITLE_COLOR_PRESETS[config.colorPreset] || TITLE_COLOR_PRESETS.gold_amber;
  const unit = Math.min(canvasW, canvasH) / 1080;
  const userScale = Math.min(2.4, Math.max(0.5, config.scale || 1));
  const titleText = config.titleText.trim();
  const subtitleText = config.subtitleText.trim();
  const episodeLabel = formatEpisodeLabel(config);

  if (!titleText && !subtitleText && !episodeLabel) return;

  const centerX = (config.xPct / 100) * canvasW;
  const centerY = (config.yPct / 100) * canvasH;
  const align = config.align || "center";

  // Animation offsets
  const animStart = config.timingMode === "range" ? config.startSec : 0;
  const animT = Math.max(0, elapsedSec - animStart);
  let animAlpha = 1;
  let animDy = 0;
  let animScale = 1;

  if (config.animation === "fade_in") {
    animAlpha = Math.min(1, animT / 0.55);
  } else if (config.animation === "slide_down") {
    const p = Math.min(1, animT / 0.5);
    const eased = 1 - Math.pow(1 - p, 3);
    animAlpha = eased;
    animDy = (1 - eased) * -28 * unit;
  } else if (config.animation === "float") {
    animDy = Math.sin(elapsedSec * 2.2) * 6 * unit;
  } else if (config.animation === "pulse") {
    animScale = 1 + 0.038 * Math.sin(elapsedSec * 3.0);
  }

  const maxTextW = Math.min(canvasW * 0.84, 920 * unit) / userScale;
  const titleFontSize = Math.round(52 * unit);
  const subtitleFontSize = Math.round(25 * unit);
  const epFontSize = Math.round(26 * unit);

  const titleFont = `800 ${titleFontSize}px 'Kantumruy Pro', 'Outfit', sans-serif`;
  const subtitleFont = `600 ${subtitleFontSize}px 'Kantumruy Pro', 'Outfit', sans-serif`;
  const epFont = `800 ${epFontSize}px 'Kantumruy Pro', 'Outfit', sans-serif`;

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.25, config.opacity)) * animAlpha;
  ctx.translate(centerX, centerY + animDy);
  ctx.scale(userScale * animScale, userScale * animScale);

  // Measure lines
  ctx.font = titleFont;
  const titleLines = titleText
    ? splitKhmerTitleLines(titleText, maxTextW, (s) => ctx.measureText(s).width)
    : [];
  const titleLineH = Math.round(titleFontSize * 1.28);
  const titleBlockW = titleLines.reduce(
    (max, ln) => Math.max(max, ctx.measureText(ln).width),
    0
  );

  ctx.font = subtitleFont;
  const subLines = subtitleText
    ? splitKhmerTitleLines(subtitleText, maxTextW, (s) => ctx.measureText(s).width).slice(0, 2)
    : [];
  const subLineH = Math.round(subtitleFontSize * 1.32);
  const subBlockW = subLines.reduce(
    (max, ln) => Math.max(max, ctx.measureText(ln).width),
    0
  );

  ctx.font = epFont;
  const epTextW = episodeLabel ? ctx.measureText(episodeLabel).width : 0;
  const epPadX = 22 * unit;
  const epPadY = 9 * unit;
  const epBadgeH = episodeLabel ? epFontSize + epPadY * 2 : 0;
  const epBadgeW = episodeLabel
    ? epTextW + epPadX * 2 + (config.episodeBadgeStyle === "ribbon_flag" ? 14 * unit : 0)
    : 0;

  const isInlineClean =
    config.episodeBadgeStyle === "minimal_sep" && episodeLabel && titleLines.length > 0;
  const contentInnerW = Math.max(
    titleBlockW,
    subBlockW,
    isInlineClean ? 0 : epBadgeW
  );

  const padX =
    config.style === "outline_clean" || config.style === "imperial_gold"
      ? 24 * unit
      : 32 * unit;
  const padY =
    config.style === "outline_clean" || config.style === "imperial_gold"
      ? 16 * unit
      : 22 * unit;
  const barExtraW = config.style === "royal_banner" ? 16 * unit : 0;

  const epGap = episodeLabel && !isInlineClean ? 14 * unit : 0;
  const subGap = titleLines.length > 0 && subLines.length > 0 ? 10 * unit : 0;

  const totalTextH =
    (isInlineClean ? 0 : epBadgeH + epGap) +
    titleLines.length * titleLineH +
    subGap +
    subLines.length * subLineH;

  const boxW = Math.max(120 * unit, contentInnerW + padX * 2 + barExtraW);
  const boxH = Math.max(60 * unit, totalTextH + padY * 2);
  const boxX = -boxW / 2;
  const boxY = -boxH / 2;

  // Draw Card Backdrop when style is boxed
  const hasCardBackdrop =
    config.style === "crimson_drama" ||
    config.style === "glass_modern" ||
    config.style === "royal_banner";

  if (hasCardBackdrop) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.62)";
    ctx.shadowBlur = 24 * unit;
    ctx.shadowOffsetY = 8 * unit;
    drawRoundedRectPath(
      ctx,
      boxX,
      boxY,
      boxW,
      boxH,
      config.style === "royal_banner" ? 12 * unit : 18 * unit
    );

    if (config.style === "crimson_drama") {
      const bgGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
      bgGrad.addColorStop(0, theme.cardBg);
      bgGrad.addColorStop(1, "rgba(10, 12, 18, 0.88)");
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = Math.max(1.5, 2.2 * unit);
      ctx.strokeStyle = theme.cardBorder;
      ctx.stroke();

      // Top golden/accent filigree line
      ctx.beginPath();
      ctx.moveTo(boxX + 20 * unit, boxY + 2 * unit);
      ctx.lineTo(boxX + boxW - 20 * unit, boxY + 2 * unit);
      ctx.lineWidth = Math.max(1.5, 3 * unit);
      ctx.strokeStyle = theme.accentBorder;
      ctx.stroke();
    } else if (config.style === "glass_modern") {
      ctx.fillStyle = "rgba(12, 17, 29, 0.72)";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = Math.max(1.2, 1.8 * unit);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.stroke();
    } else if (config.style === "royal_banner") {
      ctx.fillStyle = "rgba(9, 13, 22, 0.86)";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.strokeStyle = theme.cardBorder;
      ctx.stroke();

      // Side Accent Bar
      const barW = 9 * unit;
      const barX = align === "right" ? boxX + boxW - barW - 6 * unit : boxX + 6 * unit;
      drawRoundedRectPath(ctx, barX, boxY + 10 * unit, barW, boxH - 20 * unit, 4 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
    }
    ctx.restore();
  }

  // Anchor X based on text alignment inside box
  const innerLeft =
    boxX + padX + (config.style === "royal_banner" && align !== "right" ? barExtraW : 0);
  const innerRight =
    boxX + boxW - padX - (config.style === "royal_banner" && align === "right" ? barExtraW : 0);
  const anchorX =
    align === "left" ? innerLeft : align === "right" ? innerRight : (innerLeft + innerRight) / 2;

  let curY = boxY + padY;

  // Draw Episode Badge above title (unless minimal_sep with title)
  if (episodeLabel && !isInlineClean) {
    const bx =
      align === "left"
        ? innerLeft
        : align === "right"
        ? innerRight - epBadgeW
        : anchorX - epBadgeW / 2;
    const by = curY;

    ctx.save();
    if (config.episodeBadgeStyle === "ribbon_flag") {
      drawRibbonFlagPath(ctx, bx, by, epBadgeW, epBadgeH, 10 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 12 * unit;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = Math.max(1, 1.6 * unit);
      ctx.strokeStyle = theme.accentBorder;
      ctx.stroke();
    } else if (config.episodeBadgeStyle === "box_stamp") {
      drawRoundedRectPath(ctx, bx, by, epBadgeW, epBadgeH, 6 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, 2 * unit);
      ctx.strokeStyle = theme.accentBorder;
      ctx.stroke();
    } else if (config.episodeBadgeStyle === "neon_tag") {
      drawRoundedRectPath(ctx, bx, by, epBadgeW, epBadgeH, 10 * unit);
      ctx.fillStyle = "rgba(10, 15, 28, 0.78)";
      ctx.fill();
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 14 * unit;
      ctx.lineWidth = Math.max(1.5, 2.2 * unit);
      ctx.strokeStyle = theme.accentBorder;
      ctx.stroke();
    } else if (config.episodeBadgeStyle === "minimal_sep") {
      drawRoundedRectPath(ctx, bx, by, epBadgeW, epBadgeH, 4 * unit);
      ctx.fillStyle = "rgba(0,0,0,0.48)";
      ctx.fill();
    } else {
      // gold_pill
      const pillGrad = ctx.createLinearGradient(bx, by, bx + epBadgeW, by + epBadgeH);
      pillGrad.addColorStop(0, theme.accentBorder);
      pillGrad.addColorStop(1, theme.accentBg);
      drawRoundedRectPath(ctx, bx, by, epBadgeW, epBadgeH, epBadgeH / 2);
      ctx.fillStyle = pillGrad;
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 12 * unit;
      ctx.fill();
    }

    ctx.shadowColor = "transparent";
    ctx.font = epFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle =
      config.episodeBadgeStyle === "neon_tag" || config.episodeBadgeStyle === "minimal_sep"
        ? theme.titleColor
        : theme.accentText;
    ctx.fillText(episodeLabel, bx + epBadgeW / 2, by + epBadgeH / 2 + 1 * unit);
    ctx.restore();

    curY += epBadgeH + epGap;
  }

  // Draw Title Lines
  if (titleLines.length > 0) {
    ctx.save();
    ctx.font = titleFont;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";

    const strokePx = Math.max(0, config.strokeWidth) * unit * 1.35;

    for (let i = 0; i < titleLines.length; i++) {
      const line = titleLines[i];
      const ly = curY + i * titleLineH;

      const textGrad = ctx.createLinearGradient(0, ly, 0, ly + titleFontSize);
      if (config.style === "imperial_gold" || config.style === "outline_clean") {
        textGrad.addColorStop(0, theme.titleColor);
        textGrad.addColorStop(1, theme.titleColorEnd);
      } else {
        textGrad.addColorStop(0, "#FFFFFF");
        textGrad.addColorStop(1, theme.titleColor);
      }

      if (config.style === "cinema_neon") {
        ctx.shadowColor = theme.glow;
        ctx.shadowBlur = 22 * unit;
      } else {
        ctx.shadowColor = "rgba(0, 0, 0, 0.88)";
        ctx.shadowBlur = 10 * unit;
        ctx.shadowOffsetY = 3 * unit;
      }

      if (strokePx > 0) {
        ctx.lineWidth = strokePx;
        ctx.strokeStyle = theme.stroke;
        ctx.strokeText(line, anchorX, ly);
      }

      ctx.fillStyle = textGrad;
      ctx.fillText(line, anchorX, ly);

      // Append inline episode tag if minimal_sep on last line
      if (isInlineClean && i === titleLines.length - 1) {
        const lineW = ctx.measureText(line).width;
        const sepX =
          align === "left"
            ? anchorX + lineW + 14 * unit
            : align === "right"
            ? anchorX + 14 * unit
            : anchorX + lineW / 2 + 14 * unit;
        ctx.save();
        ctx.font = epFont;
        ctx.textAlign = "left";
        ctx.fillStyle = theme.accentBorder;
        if (strokePx > 0) {
          ctx.lineWidth = Math.max(1, strokePx * 0.8);
          ctx.strokeStyle = theme.stroke;
          ctx.strokeText(`· ${episodeLabel}`, sepX, ly + 8 * unit);
        }
        ctx.fillText(`· ${episodeLabel}`, sepX, ly + 8 * unit);
        ctx.restore();
      }
    }

    // Ornamental underline for imperial_gold
    if (config.style === "imperial_gold") {
      const ruleW = Math.min(contentInnerW, 320 * unit);
      const rx =
        align === "left"
          ? innerLeft
          : align === "right"
          ? innerRight - ruleW
          : anchorX - ruleW / 2;
      const ry = curY + titleLines.length * titleLineH + 2 * unit;
      const ruleGrad = ctx.createLinearGradient(rx, ry, rx + ruleW, ry);
      ruleGrad.addColorStop(0, align === "right" ? "rgba(255,255,255,0)" : theme.accentBorder);
      ruleGrad.addColorStop(0.5, theme.titleColor);
      ruleGrad.addColorStop(1, align === "left" ? "rgba(255,255,255,0)" : theme.accentBorder);
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 8 * unit;
      ctx.fillStyle = ruleGrad;
      ctx.fillRect(rx, ry, ruleW, Math.max(2, 3 * unit));
    }

    ctx.restore();
    curY += titleLines.length * titleLineH + subGap;
  }

  // Draw Subtitle Lines
  if (subLines.length > 0) {
    ctx.save();
    ctx.font = subtitleFont;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 6 * unit;
    ctx.shadowOffsetY = 2 * unit;

    const subStroke = Math.max(1.5, config.strokeWidth * 0.7) * unit;
    for (let i = 0; i < subLines.length; i++) {
      const sy = curY + i * subLineH;
      if (config.strokeWidth > 0) {
        ctx.lineWidth = subStroke;
        ctx.strokeStyle = theme.stroke;
        ctx.strokeText(subLines[i], anchorX, sy);
      }
      ctx.fillStyle = theme.subtitleColor;
      ctx.fillText(subLines[i], anchorX, sy);
    }
    ctx.restore();
  }

  // Shimmer Sweep Effect
  if (config.animation === "shimmer") {
    const cycle = (elapsedSec % 2.8) / 2.8;
    if (cycle < 0.58) {
      const p = cycle / 0.58;
      ctx.save();
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 16 * unit);
      ctx.clip();
      const sweepW = boxW * 0.45;
      const sx = boxX - sweepW + p * (boxW + sweepW * 2);
      ctx.translate(sx + sweepW / 2, boxY + boxH / 2);
      ctx.transform(1, 0, -0.36, 1, 0, 0);
      const grad = ctx.createLinearGradient(-sweepW / 2, 0, sweepW / 2, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.34)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(-sweepW / 2, -boxH, sweepW, boxH * 2);
      ctx.restore();
    }
  }

  ctx.restore();
}
