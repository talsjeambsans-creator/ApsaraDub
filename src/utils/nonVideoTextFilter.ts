export interface WavWindowEnergy {
  rms: number;
  peak: number;
  sampleCount: number;
}

export interface TimedTextCueLike {
  startSec: number;
  endSec: number;
  text?: string;
  originalText?: string;
  chineseText?: string;
  khmerText?: string;
}

const NON_SPEECH_TAG_CONTENT_RE =
  /^(?:music|bgm|background\s*music|instrumental|sound\s*effects?|sfx|audio|blank_?audio|silence|silent|inaudible|unintelligible|noise|static|applause|clapping|cheering|laughter|laughing|laughs|sigh|sighs|groan|scream|crying|sobbing|footsteps|door\s*slam|phone\s*ringing|indistinct|speaking\s+in\s+foreign\s+language|foreign|singing|humming|whistling|intro|outro|credits?|ភ្លេង|ភ្លេងសុទ្ធ|សំឡេងភ្លេង|គ្មានសំឡេងនិយាយ|គ្មានសំឡេង|ស្ងាត់|សំឡេងរំខាន|សើច|ទះដៃ|យំ|ដកដង្ហើម|音乐|纯音乐|背景音乐|音效|掌声|笑声|哭声|沉默|无声|静音|无人声|喘息|叹气|片头|片尾|字幕|♪|♫|🎵|🎶|\s|\d|[-–—_.…~!?])+$/i;

const FULL_PHANTOM_LINE_PATTERNS: RegExp[] = [
  // English Whisper / LLM hallucinated outros, intros, credits, and non-speech messages
  /^(?:thank\s+you(?:\s+(?:very|so)\s+much)?|thanks)\s+for\s+(?:watching|listening|viewing)(?:[!.\s]*please\s+subscribe.*)?[.!?\s]*$/i,
  /^(?:please\s+)?(?:like(?:\s*,?\s*share)?\s+and\s+)?subscribe(?:\s+(?:to\s+)?(?:my|our|the)\s+channel)?[.!?\s]*$/i,
  /^don'?t\s+forget\s+to\s+(?:like|subscribe|hit\s+the\s+bell).*$/i,
  /^see\s+you\s+(?:in\s+the\s+next\s+video|next\s+time)[.!?\s]*$/i,
  /^(?:subtitles?|captions?|subtitled|captioned|transcribed|translated)\s+by\s+.*$/i,
  /^amara\.org(?:\s+community)?[.!?\s]*$/i,
  /^(?:no\s+speech(?:\s+detected)?|there\s+is\s+no\s+(?:spoken\s+)?(?:speech|dialogue|audio)|no\s+spoken\s+(?:words?|dialogue)|music\s+only|only\s+(?:background\s+)?music|background\s+music\s+only|instrumental\s+only|blank\s+audio|audio\s+is\s+silent|silent\s+(?:audio|clip|video)|silence\s+only)[.!?\s]*$/i,

  // Chinese Whisper / LLM hallucinations
  /^(?:非常)?(?:感谢|谢谢)(?:大家|各位)?(?:观看|收看|收听|支持|关注|点赞)(?:[!！。.\s]*请订阅.*)?[!！。.\s]*$/,
  /^(?:请|欢迎)(?:不吝|大家)?(?:点赞|订阅|关注|收藏|转发|分享|一键三连|三连).*$/,
  /^欢迎(?:大家|各位)?(?:收看|收听).*$/,
  /^(?:点赞|订阅|关注|收藏)(?:[、，,\s]*(?:点赞|订阅|关注|转发|分享|收藏))+[!！。.\s]*$/,
  /^(?:敬请期待|下集更精彩|未完待续|本集完|剧终|全剧终)[!！。.\s]*$/,
  /^(?:优优独播剧场|中文字幕|中文配音|字幕制作|后期制作|字幕组|片头曲|片尾曲|插曲).*$/,
  /^字幕\s*(?:by|提供|制作)[:：\s]*.*$/i,
  /^(?:纯音乐|无对话|没有人声|没有说话|没有语音|未检测到语音|仅背景音乐|只有音乐|只有背景音乐|画面静音|静音片段)[!！。.\s]*$/,

  // Khmer hallucinations / non-speech descriptions
  /^(?:សូម)?អរគុណ(?:ច្រើន)?(?:សម្រាប់ការទស្សនា|ដែលបានទស្សនា|សម្រាប់ការតាមដាន)[!។.\s]*$/,
  /^(?:សូមជួយចុច|កុំភ្លេចចុច)\s*(?:Subscribe|Like|Share).*$/i,
  /^ជួបគ្នា(?:នៅ|ក្នុង)វីដេអូ(?:ក្រោយ|បន្ទាប់)[!។.\s]*$/,
  /^(?:មិនមាន|គ្មាន)សំឡេង(?:និយាយ|សន្ទនា)(?:ទេ|ឡើយ)?[!។.\s]*$/,
  /^(?:មានតែភ្លេង(?:សុទ្ធ)?|សំឡេងភ្លេងសុទ្ធ|ភ្លេងសុទ្ធ|ស្ងាត់គ្មានសំឡេង)[!។.\s]*$/,

  // Korean, Japanese, Thai, Vietnamese Whisper outro hallucinations
  /^(?:시청해\s*주셔서\s*감사합니다|구독과\s*좋아요.*|다음\s*영상에서\s*만나요)[!.\s]*$/i,
  /^(?:ご視聴ありがとうございました|ご覧いただきありがとうございました|チャンネル登録.*|高評価.*|字幕制作.*)[!！。\s]*$/,
  /^(?:ขอบคุณที่รับชม|อย่าลืมกด(?:ติดตาม|ไลค์|แชร์).*|ไม่มีเสียงพูด)[!.\s]*$/,
  /^(?:cảm\s+ơn\s+các\s+bạn\s+đã\s+(?:xem|theo\s+dõi)|hãy\s+đăng\s+ký\s+kênh.*|đừng\s+quên\s+like.*|không\s+có\s+giọng\s+nói)[!.\s]*$/i,
];

function stripEdgeNonSpeechTags(raw: string): string {
  let text = raw.replace(/\uFFFD/g, "").trim();
  if (!text) return "";

  // Strip musical note wrappers or standalone musical lines
  text = text.replace(/[♪♫🎵🎶]+/g, " ").trim();
  if (!text) return "";

  // Strip bracketed/parenthesized/starred non-speech annotations anywhere if their interior matches non-speech cues
  text = text
    .replace(/\[([^\[\]]{1,80})\]/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    )
    .replace(/\(([^()]{1,80})\)/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    )
    .replace(/（([^（）]{1,80})）/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    )
    .replace(/【([^【】]{1,80})】/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    )
    .replace(/<([^<>]{1,60})>/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    )
    .replace(/\*([^*]{1,60})\*/g, (full, inner) =>
      NON_SPEECH_TAG_CONTENT_RE.test(String(inner).trim()) ? " " : full
    );

  return text.replace(/[ \t]{2,}/g, " ").trim();
}

function isDegenerateRepetitionLoop(text: string): boolean {
  const compact = text.replace(/[\s។៕。！？,.!?…\-–—~]+/g, "");
  if (compact.length < 8) return false;

  // Same single character repeated >= 8 times in a row (e.g. "嗯嗯嗯嗯嗯嗯嗯嗯" or "ああああああああ")
  if (/(.)\1{7,}/u.test(compact)) return true;

  // Short 2-3 char syllable repeated >= 5 times in a row (e.g. "啦啦啦啦啦" / "hahahahaha")
  if (/(.{1,3})\1{5,}/u.test(compact)) return true;

  // Same whitespace-delimited token repeated >= 6 times with >75% dominance
  const tokens = text
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[.,!?។៕。！？]+$/g, ""))
    .filter(Boolean);
  if (tokens.length >= 6) {
    const counts = new Map<string, number>();
    let maxCount = 0;
    for (const tok of tokens) {
      const next = (counts.get(tok) || 0) + 1;
      counts.set(tok, next);
      if (next > maxCount) maxCount = next;
    }
    if (maxCount >= 6 && maxCount / tokens.length >= 0.75) return true;
  }

  return false;
}

/**
 * Cleans non-speech tags and hallucinated intro/outro/BGM phrases from a single line or phrase.
 * Returns "" if the entire text is non-video / hallucinated noise.
 */
export function sanitizeTranscriptText(raw: string): string {
  if (typeof raw !== "string") return "";
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      const stripped = stripEdgeNonSpeechTags(line);
      if (!stripped) return "";
      if (!/[\p{L}\p{N}]/u.test(stripped)) return "";
      for (const pat of FULL_PHANTOM_LINE_PATTERNS) {
        if (pat.test(stripped)) return "";
      }
      if (isDegenerateRepetitionLoop(stripped)) return "";
      return stripped;
    })
    .filter(Boolean);

  return lines.join("\n").trim();
}

/**
 * Returns true when the text represents non-speech tags, intro/outro hallucinations, or pure punctuation.
 */
export function isPhantomNonVideoText(raw: string): boolean {
  return sanitizeTranscriptText(raw).length === 0;
}

function normalizeForEchoCompare(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .replace(/[។៕ៗ៖!?.,，、。！？；：「」『』（）()«»"'\s\-–—…]+/g, "")
    .trim();
}

/**
 * Removes chunk-boundary echoes when a model repeats `previousContext` at the start of the next chunk.
 */
export function stripPreviousContextEcho(
  text: string,
  previousContext?: string
): string {
  const clean = sanitizeTranscriptText(text);
  if (!clean) return "";
  const ctxClean = sanitizeTranscriptText(previousContext || "");
  if (!ctxClean) return clean;

  const normText = normalizeForEchoCompare(clean);
  const normCtx = normalizeForEchoCompare(ctxClean);
  if (!normText || !normCtx) return clean;

  // Exact match or contained verbatim tail of previousContext (>= 6 chars to avoid false-positives on "ok"/"yes")
  if (
    normText === normCtx ||
    (normText.length >= 6 && normCtx.endsWith(normText))
  ) {
    return "";
  }

  // Check if the incoming line starts with a full trailing sentence from previousContext followed by new speech
  const ctxClauses = ctxClean
    .split(/[។៕。！？.!?\n]+/)
    .map((c) => c.trim())
    .filter((c) => normalizeForEchoCompare(c).length >= 8);

  for (let i = ctxClauses.length - 1; i >= 0; i--) {
    const clause = ctxClauses[i];
    if (clean.startsWith(clause) && clean.length > clause.length + 2) {
      const remainder = clean
        .slice(clause.length)
        .replace(/^[\s។៕。！？.,!?、，:：\-–—]+/, "")
        .trim();
      return sanitizeTranscriptText(remainder);
    }
  }

  return clean;
}

/**
 * Checks whether two adjacent boundary phrases are near-duplicates (ignoring punctuation/trailing overlap).
 */
export function areBoundaryPhrasesNearDuplicate(
  prevRaw: string,
  incomingRaw: string
): boolean {
  const prev = normalizeForEchoCompare(prevRaw);
  const inc = normalizeForEchoCompare(incomingRaw);
  if (!prev || !inc) return false;
  if (prev === inc) return true;
  const minLen = Math.min(prev.length, inc.length);
  if (minLen >= 10 && (prev.endsWith(inc) || inc.startsWith(prev))) {
    return true;
  }
  return false;
}

/**
 * Measures RMS and Peak amplitude inside [startSec, endSec] of a 16-bit PCM WAV byte buffer.
 * Returns null if the buffer is not an uncompressed 16-bit PCM WAV (e.g., MP4/WebM/MP3).
 */
export function measureWavPcmWindowRms(
  wavBytes: Uint8Array,
  startSec: number,
  endSec: number,
  padSec = 0.15
): WavWindowEnergy | null {
  if (!wavBytes || wavBytes.byteLength < 44) return null;
  const view = new DataView(
    wavBytes.buffer,
    wavBytes.byteOffset,
    wavBytes.byteLength
  );

  // Verify RIFF / WAVE header
  if (
    view.getUint32(0, false) !== 0x52494646 ||
    view.getUint32(8, false) !== 0x57415645
  ) {
    return null;
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let pos = 12;
  while (pos + 8 <= wavBytes.byteLength) {
    const chunkId = view.getUint32(pos, false);
    const chunkSize = view.getUint32(pos + 4, true);
    const bodyStart = pos + 8;

    if (chunkId === 0x666d7420 && bodyStart + 16 <= wavBytes.byteLength) {
      // "fmt "
      audioFormat = view.getUint16(bodyStart, true);
      numChannels = view.getUint16(bodyStart + 2, true);
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 0x64617461) {
      // "data"
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, wavBytes.byteLength - bodyStart);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    const nextPos = bodyStart + paddedSize;
    if (nextPos <= pos) break;
    pos = nextPos;
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    numChannels < 1 ||
    sampleRate <= 0 ||
    dataOffset < 0 ||
    dataSize < 2
  ) {
    return null;
  }

  const bytesPerFrame = numChannels * 2;
  const totalFrames = Math.floor(dataSize / bytesPerFrame);
  if (totalFrames <= 0) return null;

  const totalDur = totalFrames / sampleRate;
  const safeStart = Math.max(0, Math.min(totalDur, startSec - padSec));
  const safeEnd = Math.max(safeStart, Math.min(totalDur, endSec + padSec));

  const startFrame = Math.max(0, Math.floor(safeStart * sampleRate));
  const endFrame = Math.min(totalFrames, Math.ceil(safeEnd * sampleRate));
  if (endFrame <= startFrame) {
    return { rms: 0, peak: 0, sampleCount: 0 };
  }

  let sumSq = 0;
  let peak = 0;
  let count = 0;

  for (let f = startFrame; f < endFrame; f++) {
    const frameByte = dataOffset + f * bytesPerFrame;
    let mono = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      mono += view.getInt16(frameByte + ch * 2, true) / 32768;
    }
    mono /= numChannels;
    const abs = mono < 0 ? -mono : mono;
    if (abs > peak) peak = abs;
    sumSq += mono * mono;
    count++;
  }

  return {
    rms: count > 0 ? Math.sqrt(sumSq / count) : 0,
    peak,
    sampleCount: count,
  };
}

/**
 * Returns true if the audio waveform window [startSec - marginSec, endSec + marginSec] contains real acoustic energy
 * rather than pure digital silence.
 */
export function hasAcousticActivityInPeaks(
  peaks: number[] | undefined,
  peaksPerSec: number | undefined,
  startSec: number,
  endSec: number,
  marginSec = 0.25
): boolean {
  if (!peaks || peaks.length === 0 || !peaksPerSec || peaksPerSec <= 0) {
    return true;
  }
  const sBin = Math.max(0, Math.floor((startSec - marginSec) * peaksPerSec));
  const eBin = Math.min(peaks.length - 1, Math.ceil((endSec + marginSec) * peaksPerSec));
  if (eBin < sBin) return true;

  let windowPeak = 0;
  for (let b = sBin; b <= eBin; b++) {
    const v = peaks[b] ?? 0;
    if (v > windowPeak) windowPeak = v;
  }

  // `analyzeMediaAudio` floors waveformPeaks at 0.02; <= 0.0205 means pure zero/near-zero silence
  if (windowPeak <= 0.0205) return false;

  // If the overall video has clear speech (>= 0.06) and this cue window is essentially floor noise (<= 0.022), reject it
  let globalPeak = 0;
  const step = Math.max(1, Math.floor(peaks.length / 400));
  for (let i = 0; i < peaks.length; i += step) {
    if (peaks[i] > globalPeak) globalPeak = peaks[i];
  }
  if (globalPeak >= 0.06 && windowPeak <= 0.022) {
    return false;
  }

  return true;
}

/**
 * Returns true when WAV window energy indicates digital dead silence / zero-speech hallucination.
 */
export function isWavWindowSilent(energy: WavWindowEnergy | null): boolean {
  if (!energy) return false;
  return energy.peak < 0.004 && energy.rms < 0.0012;
}

/**
 * Detects untouched built-in sample drama cues (`cue_1`..`cue_6`).
 */
export function isInitialSampleCueSet(
  cues: ReadonlyArray<{ id: string }>
): boolean {
  return cues.length > 0 && cues.every((c) => /^cue_[1-6]$/.test(c.id));
}

/**
 * Filters extracted cues/phrases using text hallucination sanitation plus optional acoustic waveform peak validation.
 */
export function filterNonVideoExtractedCues<T extends TimedTextCueLike>(
  items: T[],
  options: {
    waveformPeaks?: number[];
    peaksPerSec?: number;
    previousContext?: string;
  } = {}
): T[] {
  const out: T[] = [];
  for (const item of items) {
    if (!item) continue;
    const rawPrimary = item.chineseText ?? item.originalText ?? item.text ?? "";
    const cleanedPrimary = stripPreviousContextEcho(
      rawPrimary,
      options.previousContext
    );
    const cleanedKhmer = item.khmerText
      ? sanitizeTranscriptText(item.khmerText)
      : "";

    if (!cleanedPrimary && !cleanedKhmer) continue;

    if (
      !hasAcousticActivityInPeaks(
        options.waveformPeaks,
        options.peaksPerSec,
        item.startSec,
        item.endSec
      )
    ) {
      continue;
    }

    const updated: T = { ...item };
    if (typeof item.chineseText === "string") {
      updated.chineseText = cleanedPrimary;
    }
    if (typeof item.originalText === "string") {
      updated.originalText = cleanedPrimary;
    }
    if (typeof item.text === "string") {
      updated.text = cleanedPrimary;
    }
    if (typeof item.khmerText === "string") {
      updated.khmerText = cleanedKhmer;
    }
    out.push(updated);
  }
  return out;
}
