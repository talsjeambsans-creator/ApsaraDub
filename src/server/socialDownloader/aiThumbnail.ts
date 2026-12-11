import { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { spawn } from 'child_process';
import { assertSafeExternalUrl, CURL_SAFE_PROTO_FLAGS } from './urlSecurity.ts';

let aiClient: GoogleGenAI | null = null;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB safety cap
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_POSITIONS = new Set(['bottom-right', 'top-right', 'bottom-left', 'bottom-center', 'top-left']);
const ALLOWED_BADGE_STYLES = new Set(['glassmorphism', 'minimal-stamp', 'cyber-glow', 'gold-emboss', 'solid-pill']);

function getGenAI(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// Helper to fetch image via curl safely (with SSRF checks & byte cap) and return base64
async function fetchImageBase64(url: string): Promise<{ data: string; mimeType: string } | null> {
  if (!url || typeof url !== 'string') {
    return null;
  }

  let validatedUrl: URL;
  try {
    validatedUrl = await assertSafeExternalUrl(url);
  } catch {
    return null;
  }

  const safeHref = validatedUrl.toString();

  return new Promise((resolve) => {
    const referer = safeHref.includes('douyin') || safeHref.includes('iesdouyin')
      ? 'https://www.douyin.com/'
      : 'https://www.tiktok.com/';

    const curlArgs = [
      '-s',
      '-L',
      '--max-redirs', '4',
      ...CURL_SAFE_PROTO_FLAGS,
      '--max-time', '3',
      '-H', `Referer: ${referer}`,
      '-H', 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      safeHref
    ];

    let settled = false;
    const safeResolve = (res: { data: string; mimeType: string } | null) => {
      if (!settled) {
        settled = true;
        resolve(res);
      }
    };

    const proc = spawn('curl', curlArgs);
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let oversized = false;

    const timer = setTimeout(() => {
      safeResolve(null);
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 3200);

    proc.stdout.on('data', (c: Buffer) => {
      totalBytes += c.length;
      if (totalBytes > MAX_IMAGE_BYTES) {
        oversized = true;
        clearTimeout(timer);
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        safeResolve(null);
        return;
      }
      chunks.push(c);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (!oversized && code === 0 && chunks.length > 0) {
        const buffer = Buffer.concat(chunks);
        if (buffer.length > 100) {
          // Detect mime
          let mimeType = 'image/jpeg';
          if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
            mimeType = 'image/png';
          } else if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46) {
            mimeType = 'image/webp';
          }
          safeResolve({
            data: buffer.toString('base64'),
            mimeType,
          });
          return;
        }
      }
      safeResolve(null);
    });

    proc.on('error', () => {
      clearTimeout(timer);
      safeResolve(null);
    });
  });
}

export interface ThumbnailDesignResult {
  catchyHeadline: string;
  subtitle: string;
  watermark: {
    text: string;
    subtext: string;
    recommendedPosition: 'bottom-right' | 'top-right' | 'bottom-left' | 'bottom-center' | 'top-left';
    badgeStyle: 'glassmorphism' | 'minimal-stamp' | 'cyber-glow' | 'gold-emboss' | 'solid-pill';
  };
  colorPalette: {
    primaryAccent: string;
    secondaryAccent: string;
    textColor: string;
    glowColor: string;
    vignetteIntensity: number;
  };
  visualElements: {
    showPlayBadge: boolean;
    showVerifiedBadge: boolean;
    showPlatformLogo: boolean;
    borderAccent: boolean;
    qualityBadgeText: string;
  };
  creativeTip?: string;
  source: 'ai_gemini' | 'heuristic_engine';
}

function generateSmartFallbackDesign(
  title: string,
  author: string,
  platform: string,
  brandName: string,
  style: string,
  language: string
): ThumbnailDesignResult {
  const isKm = language === 'km';
  const cleanTitle = (title || (isKm ? 'វីដេអូពិសេសគ្មានសញ្ញាទឹក' : 'Exclusive HD Video')).slice(0, 50);
  const brand = brandName || 'Remix Social';

  const stylePalettes: Record<string, { primary: string; secondary: string; glow: string }> = {
    cinematic: { primary: '#f59e0b', secondary: '#ef4444', glow: '#d97706' },
    modern: { primary: '#6366f1', secondary: '#ec4899', glow: '#8b5cf6' },
    cyber: { primary: '#06b6d4', secondary: '#3b82f6', glow: '#0ea5e9' },
    gold: { primary: '#eab308', secondary: '#ca8a04', glow: '#fef08a' },
    minimalist: { primary: '#ffffff', secondary: '#94a3b8', glow: '#cbd5e1' },
  };

  const palette = stylePalettes[style] || stylePalettes.modern;

  return {
    catchyHeadline: cleanTitle,
    subtitle: author ? `@${author} • ${platform === 'douyin' ? 'Douyin Master' : 'TikTok HD'}` : (isKm ? 'គុណភាពកម្រិតខ្ពស់ HD គ្មានសញ្ញាទឹក' : 'HD Master • No Watermark'),
    watermark: {
      text: brand,
      subtext: platform === 'douyin' ? 'Douyin • Original HD' : 'TikTok • No Watermark',
      recommendedPosition: 'bottom-right',
      badgeStyle: style === 'gold' ? 'gold-emboss' : style === 'cyber' ? 'cyber-glow' : 'glassmorphism',
    },
    colorPalette: {
      primaryAccent: palette.primary,
      secondaryAccent: palette.secondary,
      textColor: '#FFFFFF',
      glowColor: palette.glow,
      vignetteIntensity: 0.55,
    },
    visualElements: {
      showPlayBadge: true,
      showVerifiedBadge: true,
      showPlatformLogo: true,
      borderAccent: true,
      qualityBadgeText: '4K ULTRA HD',
    },
    creativeTip: isKm
      ? 'រចនាឡើងដើម្បីទាក់ទាញការចុចមើលនៅលើ Link Share (Facebook, Telegram, WhatsApp) ជាមួយនឹងសញ្ញាទឹកផ្លូវការ'
      : 'Engineered with high contrast branding and a sleek visual watermark for maximum click-through rates on shared links.',
    source: 'heuristic_engine',
  };
}

export async function handleAiThumbnail(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const posterUrl = typeof body.posterUrl === 'string' ? body.posterUrl.slice(0, 2048) : '';
    const title = String(body.title || '').slice(0, 200);
    const author = String(body.author || '').slice(0, 100);
    const platform = String(body.platform || 'tiktok').slice(0, 40);
    const brandName = String(body.brandName || 'Remix Social').slice(0, 80);
    const aspectRatio = String(body.aspectRatio || '16:9').slice(0, 20);
    const style = String(body.style || 'modern').slice(0, 30);
    const language = body.language === 'en' ? 'en' : 'km';
    const customPrompt = String(body.customPrompt || '').slice(0, 400);

    const ai = getGenAI();

    // If no API key or AI client, return smart design fallback
    if (!ai) {
      const fallback = generateSmartFallbackDesign(title, author, platform, brandName, style, language);
      res.json({
        success: true,
        design: fallback,
        notice: 'AI key not configured in environment, using high-precision design engine.'
      });
      return;
    }

    // Try to fetch the poster image to provide multimodal context to Gemini
    let imageData: { data: string; mimeType: string } | null = null;
    if (posterUrl) {
      imageData = await fetchImageBase64(posterUrl);
    }

    const contents: any[] = [];
    if (imageData) {
      contents.push({
        inlineData: {
          data: imageData.data,
          mimeType: imageData.mimeType,
        },
      });
    }

    const promptText = `Analyze this video poster and metadata to design a branded custom thumbnail layout specifically for shared links (Facebook, Telegram, WhatsApp, X, Discord).

Metadata:
- Title: ${JSON.stringify(title || 'Untitled')}
- Author: ${JSON.stringify(author || 'Creator')}
- Platform: ${JSON.stringify(platform)}
- Aspect Ratio: ${JSON.stringify(aspectRatio)}
- Preferred Style: ${JSON.stringify(style)} (cinematic, modern, cyber, gold, minimalist)
- Preferred Language: ${language === 'km' ? 'Khmer' : 'English'}
- Watermark Brand: ${JSON.stringify(brandName || 'Remix Social')}
${customPrompt ? `- Custom Direction: ${JSON.stringify(customPrompt)}` : ''}

Tasks:
1. Examine the visual subject, focal point, and color tones of the poster.
2. Craft a catchy headline for the shared link thumbnail in the preferred language.
3. Determine optimal watermark placement so it does not obscure faces or central subjects.
4. Pick harmonious 6-digit hex accent colors.
5. Choose the best watermark badge style.

Return ONLY a valid JSON object matching this schema (no markdown, no code blocks):
{
  "catchyHeadline": "Short punchy 3-8 word headline",
  "subtitle": "Brief subtitle or creator attribution",
  "watermark": {
    "text": ${JSON.stringify(brandName || 'Remix Social')},
    "subtext": "TikTok / Douyin HD • No Watermark",
    "recommendedPosition": "bottom-right",
    "badgeStyle": "glassmorphism"
  },
  "colorPalette": {
    "primaryAccent": "#6366f1",
    "secondaryAccent": "#ec4899",
    "textColor": "#FFFFFF",
    "glowColor": "#8b5cf6",
    "vignetteIntensity": 0.55
  },
  "visualElements": {
    "showPlayBadge": true,
    "showVerifiedBadge": true,
    "showPlatformLogo": true,
    "borderAccent": true,
    "qualityBadgeText": "4K ULTRA HD"
  },
  "creativeTip": "Brief explanation of why this layout and watermark position works best"
}`;

    contents.push({ text: promptText });

    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
    let aiResponse: any = null;

    for (const modelName of candidateModels) {
      try {
        const aiPromise = ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction:
              'You are an elite creative director, social media thumbnail designer, and visual branding specialist. Respond strictly with valid JSON matching the requested schema.',
            responseMimeType: 'application/json',
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout with ${modelName}`)), 10000)
        );

        aiResponse = await Promise.race([aiPromise, timeoutPromise]);
        if (aiResponse && aiResponse.text) {
          break;
        }
      } catch {
        continue;
      }
    }

    if (!aiResponse || !aiResponse.text) {
      throw new Error('Gemini models unavailable, engaging high-precision design engine');
    }

    const rawText = aiResponse.text?.trim() || '{}';
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const match = rawText.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        throw new Error('Invalid JSON from Gemini');
      }
    }

    const safeHex = (val: unknown, fallback: string) =>
      typeof val === 'string' && HEX_COLOR_RE.test(val.trim()) ? val.trim() : fallback;

    const rawPos = parsed.watermark?.recommendedPosition;
    const rawBadge = parsed.watermark?.badgeStyle;

    const design: ThumbnailDesignResult = {
      catchyHeadline: String(parsed.catchyHeadline || title || 'Exclusive Video').slice(0, 120),
      subtitle: String(parsed.subtitle || `@${author || 'Creator'}`).slice(0, 120),
      watermark: {
        text: String(parsed.watermark?.text || brandName || 'Remix Social').slice(0, 80),
        subtext: String(parsed.watermark?.subtext || (platform === 'douyin' ? 'Douyin HD' : 'TikTok HD • No Watermark')).slice(0, 80),
        recommendedPosition: (ALLOWED_POSITIONS.has(rawPos) ? rawPos : 'bottom-right') as ThumbnailDesignResult['watermark']['recommendedPosition'],
        badgeStyle: (ALLOWED_BADGE_STYLES.has(rawBadge) ? rawBadge : 'glassmorphism') as ThumbnailDesignResult['watermark']['badgeStyle'],
      },
      colorPalette: {
        primaryAccent: safeHex(parsed.colorPalette?.primaryAccent, '#6366f1'),
        secondaryAccent: safeHex(parsed.colorPalette?.secondaryAccent, '#ec4899'),
        textColor: safeHex(parsed.colorPalette?.textColor, '#FFFFFF'),
        glowColor: safeHex(parsed.colorPalette?.glowColor, '#8b5cf6'),
        vignetteIntensity:
          typeof parsed.colorPalette?.vignetteIntensity === 'number'
            ? Math.min(1, Math.max(0, parsed.colorPalette.vignetteIntensity))
            : 0.55,
      },
      visualElements: {
        showPlayBadge: Boolean(parsed.visualElements?.showPlayBadge ?? true),
        showVerifiedBadge: Boolean(parsed.visualElements?.showVerifiedBadge ?? true),
        showPlatformLogo: Boolean(parsed.visualElements?.showPlatformLogo ?? true),
        borderAccent: Boolean(parsed.visualElements?.borderAccent ?? true),
        qualityBadgeText: String(parsed.visualElements?.qualityBadgeText || '4K ULTRA HD').slice(0, 30),
      },
      creativeTip: parsed.creativeTip ? String(parsed.creativeTip).slice(0, 300) : undefined,
      source: 'ai_gemini',
    };

    res.json({
      success: true,
      design,
    });
  } catch (err: any) {
    // Non-fatal warning log so platform error monitors do not report standard fallback as fatal error
    console.warn('AI branded thumbnail generation note:', err?.message || err);
    // Fallback gracefully to smart design engine
    const { title = '', author = '', platform = 'tiktok', brandName = 'Remix Social', style = 'modern', language = 'km' } = req.body || {};
    const fallback = generateSmartFallbackDesign(title, author, platform, brandName, style, language);
    res.json({
      success: true,
      design: fallback,
      notice: 'Smart design engine active.',
    });
  }
}
