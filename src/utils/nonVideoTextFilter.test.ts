import test from "node:test";
import assert from "node:assert/strict";
import {
  areBoundaryPhrasesNearDuplicate,
  filterNonVideoExtractedCues,
  hasAcousticActivityInPeaks,
  isInitialSampleCueSet,
  isPhantomNonVideoText,
  isWavWindowSilent,
  measureWavPcmWindowRms,
  sanitizeTranscriptText,
  stripPreviousContextEcho,
} from "./nonVideoTextFilter.ts";

function buildTestWav16(
  durationSec: number,
  sampleRate: number,
  sampleFn: (tSec: number) => number
): Uint8Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const dataByteLen = totalSamples * 2;
  const buf = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataByteLen, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const s = Math.max(-1, Math.min(1, sampleFn(t)));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

test("sanitizeTranscriptText & isPhantomNonVideoText drop non-speech tags and intro/mid/outro hallucinations", () => {
  const phantomSamples = [
    "[Music]",
    "(Background music)",
    "[BLANK_AUDIO]",
    "(គ្មានសំឡេងនិយាយ)",
    "【纯音乐】",
    "♪ ♪ ♪",
    "Thank you for watching.",
    "Thanks for watching! Please subscribe to my channel.",
    "Subtitles by Amara.org",
    "No speech detected.",
    "Music only",
    "谢谢观看",
    "请不吝点赞订阅",
    "下集更精彩",
    "优优独播剧场",
    "សូមអរគុណសម្រាប់ការទស្សនា",
    "មិនមានសំឡេងនិយាយទេ",
    "មានតែភ្លេងសុទ្ធ",
    "시청해 주셔서 감사합니다",
    "ご視聴ありがとうございました",
    "Cảm ơn các bạn đã xem",
    "ขอบคุณที่รับชม",
    "...",
    "嗯嗯嗯嗯嗯嗯嗯嗯嗯",
    "啊哈哈哈哈哈哈哈哈哈",
  ];

  for (const sample of phantomSamples) {
    assert.equal(
      isPhantomNonVideoText(sample),
      true,
      `Expected phantom text to be filtered: ${sample}`
    );
  }
});

test("sanitizeTranscriptText keeps real dialogue and strips inline music markers", () => {
  assert.equal(sanitizeTranscriptText("你好，请问你是谁？"), "你好，请问你是谁？");
  assert.equal(sanitizeTranscriptText("សួស្តី! តើអ្នកសុខសប្បាយទេ?"), "សួស្តី! តើអ្នកសុខសប្បាយទេ?");
  assert.equal(sanitizeTranscriptText("Wait!"), "Wait!");
  assert.equal(sanitizeTranscriptText("បាទ"), "បាទ");
  assert.equal(sanitizeTranscriptText("[Music] 快走吧！ (laughter)"), "快走吧！");
  assert.equal(
    sanitizeTranscriptText("♪ 这件事我一定要查清楚\n谢谢观看"),
    "这件事我一定要查清楚"
  );
});

test("stripPreviousContextEcho drops verbatim echoed previousContext and trims echoed prefix", () => {
  const prevCtx = "ម៉េចក៏បងមកដល់ទីនេះ? យើងត្រូវតែប្រញាប់ចេញទៅ។";
  assert.equal(stripPreviousContextEcho("យើងត្រូវតែប្រញាប់ចេញទៅ។", prevCtx), "");
  assert.equal(
    stripPreviousContextEcho("យើងត្រូវតែប្រញាប់ចេញទៅ កុំឈរនៅទីនេះយូរពេក។", prevCtx),
    "កុំឈរនៅទីនេះយូរពេក។"
  );
  assert.equal(
    stripPreviousContextEcho("តើអ្នកបានឃើញលិខិតនោះទេ?", prevCtx),
    "តើអ្នកបានឃើញលិខិតនោះទេ?"
  );
  assert.equal(
    areBoundaryPhrasesNearDuplicate("谢谢你一直陪在我身边。", "谢谢你一直陪在我身边"),
    true
  );
});

test("measureWavPcmWindowRms separates silent intro/mid/outro from active speech windows", () => {
  // 10s WAV: silent 0..2s, active 2..4s, silent 4..6s, active 6..8s, silent 8..10s
  const wav = buildTestWav16(10, 16000, (t) => {
    if ((t >= 2 && t <= 4) || (t >= 6 && t <= 8)) {
      return 0.25 * Math.sin(2 * Math.PI * 220 * t);
    }
    return 0;
  });

  assert.equal(isWavWindowSilent(measureWavPcmWindowRms(wav, 0.1, 1.5)), true);
  assert.equal(isWavWindowSilent(measureWavPcmWindowRms(wav, 2.2, 3.8)), false);
  assert.equal(isWavWindowSilent(measureWavPcmWindowRms(wav, 4.3, 5.7)), true);
  assert.equal(isWavWindowSilent(measureWavPcmWindowRms(wav, 6.2, 7.8)), false);
  assert.equal(isWavWindowSilent(measureWavPcmWindowRms(wav, 8.3, 9.8)), true);

  // Non-WAV bytes safely return null
  assert.equal(measureWavPcmWindowRms(new Uint8Array([0, 1, 2, 3]), 0, 1), null);
});

test("hasAcousticActivityInPeaks & filterNonVideoExtractedCues drop phantom cues in silent regions", () => {
  const peaksPerSec = 10;
  const peaks = new Array<number>(100).fill(0.02); // 10s floored digital silence
  for (let i = 25; i < 45; i++) peaks[i] = 0.42; // speech from 2.5s..4.5s
  for (let i = 65; i < 80; i++) peaks[i] = 0.38; // speech from 6.5s..8.0s

  assert.equal(hasAcousticActivityInPeaks(peaks, peaksPerSec, 0.2, 1.5), false);
  assert.equal(hasAcousticActivityInPeaks(peaks, peaksPerSec, 2.6, 4.2), true);
  assert.equal(hasAcousticActivityInPeaks(peaks, peaksPerSec, 4.9, 5.9), false);
  assert.equal(hasAcousticActivityInPeaks(peaks, peaksPerSec, 8.5, 9.8), false);

  const filtered = filterNonVideoExtractedCues(
    [
      { startSec: 0.2, endSec: 1.5, chineseText: "欢迎收看本期视频", khmerText: "សូមស្វាគមន៍" },
      { startSec: 2.6, endSec: 4.2, chineseText: "快把圣旨拿来！", khmerText: "ប្រញាប់យករាជសារមក!" },
      { startSec: 4.9, endSec: 5.9, chineseText: "这个声音是什么？", khmerText: "សំឡេងនេះជាអ្វី?" },
      { startSec: 6.6, endSec: 7.9, chineseText: "别说话，有人来了。", khmerText: "កុំមាត់ មានមនុស្សមកហើយ។" },
      { startSec: 8.6, endSec: 9.7, chineseText: "感谢观看，下期再见", khmerText: "អរគុណសម្រាប់ការទស្សនា" },
    ],
    { waveformPeaks: peaks, peaksPerSec }
  );

  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].chineseText, "快把圣旨拿来！");
  assert.equal(filtered[1].chineseText, "别说话，有人来了。");
});

test("isInitialSampleCueSet detects default cue_1..cue_6 sample cues accurately", () => {
  assert.equal(
    isInitialSampleCueSet([
      { id: "cue_1" },
      { id: "cue_2" },
      { id: "cue_3" },
      { id: "cue_4" },
      { id: "cue_5" },
      { id: "cue_6" },
    ]),
    true
  );
  assert.equal(isInitialSampleCueSet([{ id: "ai_123_0" }]), false);
  assert.equal(isInitialSampleCueSet([]), false);
});
