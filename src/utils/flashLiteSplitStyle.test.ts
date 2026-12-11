import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFlashLiteListenSplitPrompt,
  normalizeFlashLitePhrases,
  normalizeFlashLiteSpeakerSegments,
  parseFlashLiteGender,
} from "./flashLiteSplitStyle";

test("buildFlashLiteListenSplitPrompt generates compact single-pass phrase-splitting prompt", () => {
  const res = buildFlashLiteListenSplitPrompt({
    clipDurSec: 18.5,
    translateToKhmer: true,
    withSpeakers: false,
    sourceLangRule: "Detect spoken language automatically.",
    glossaryTerms: ["លីហួរ", "ព្រះនាង"],
    previousContext: "សួស្តី",
  });

  assert.match(res.promptText, /Clip 18\.50s/);
  assert.match(res.promptText, /single-pass Gemini 3\.5 Flash Lite phrase splitting/);
  assert.match(res.promptText, /keys s\(startSec\), e\(endSec\), txt\(/);
  assert.match(res.promptText, /km\(/);
  assert.match(res.promptText, /លីហួរ, ព្រះនាង/);
  assert.match(res.promptText, /សួស្តី/);
  assert.match(res.systemInstruction, /Gemini 3\.5 Flash Lite style/);
});

test("buildFlashLiteListenSplitPrompt supports speaker diarization mode", () => {
  const res = buildFlashLiteListenSplitPrompt({
    translateToKhmer: false,
    withSpeakers: true,
    sourceLangRule: "Transcribe Chinese verbatim.",
    existingSpeakers: [{ speakerId: "S1", speakerLabel: "មេទ័ព", gender: "male" }],
    isVideoInput: true,
  });

  assert.match(res.promptText, /video clip/);
  assert.match(res.promptText, /n\(Khmer speakerName\), g\("f"\|"m"\), txt\(/);
  assert.doesNotMatch(res.promptText, /km\(/);
  assert.match(res.systemInstruction, /មេទ័ព\(male\)/);
});

test("normalizeFlashLitePhrases handles empty/silent arrays and clamps timestamps", () => {
  assert.deepEqual(normalizeFlashLitePhrases([]), []);

  const phrases = normalizeFlashLitePhrases(
    [
      { s: -1, e: 2.1, txt: "你好世界", km: "សួស្តីពិភពលោក" },
      { s: 2.0, e: 2.1, txt: "我来了", km: "ខ្ញុំមកដល់ហើយ" },
      { s: 4.5, e: 25.0, txt: "   " },
      { s: 4.2, e: 14.0, txt: "请进吧", km: "សូមអញ្ជើញចូល" },
    ],
    { clipDurSec: 8.5, translateToKhmer: true }
  );

  assert.equal(phrases.length, 3);
  assert.deepEqual(phrases[0], {
    startSec: 0,
    endSec: 2.1,
    originalText: "你好世界",
    khmerText: "សួស្តីពិភពលោក",
  });
  // Slight overlap snapped forward to prevEnd and min duration 0.35s enforced
  assert.equal(phrases[1].startSec, 2.1);
  assert.equal(phrases[1].endSec, 2.45);
  // Clamped to clipDurSec 8.5
  assert.equal(phrases[2].startSec, 4.2);
  assert.equal(phrases[2].endSec, 8.5);
});

test("normalizeFlashLiteSpeakerSegments normalizes gender, labels, and offsets", () => {
  assert.equal(parseFlashLiteGender("f"), "female");
  assert.equal(parseFlashLiteGender("ប្រុស"), "male");
  assert.equal(parseFlashLiteGender(""), "unknown");

  const segs = normalizeFlashLiteSpeakerSegments(
    [
      { s: 0.4, e: 2.3, n: "Speaker 1", g: "m", txt: "Who goes there?", km: "អ្នកណានៅទីនោះ?" },
      { s: 2.5, e: 4.1, n: "ព្រះនាង", g: "f", txt: "It is me.", km: "គឺខ្ញុំទេ។" },
      { s: 4.3, e: 6.2, n: "Speaker 1", g: "m", txt: "Enter.", km: "ចូលមក។" },
    ],
    { clipDurSec: 7.0, baseOffsetSec: 12.0, translateToKhmer: true }
  );

  assert.equal(segs.length, 3);
  assert.equal(segs[0].speakerId, "S1");
  assert.equal(segs[0].speakerLabel, "តួអង្គប្រុស ១");
  assert.equal(segs[0].gender, "male");
  assert.equal(segs[0].startSec, 12.4);
  assert.equal(segs[0].endSec, 14.3);
  assert.equal(segs[0].khmerTranslation, "អ្នកណានៅទីនោះ?");

  assert.equal(segs[1].speakerId, "S2");
  assert.equal(segs[1].speakerLabel, "ព្រះនាង");
  assert.equal(segs[1].gender, "female");

  // Reuses same speaker S1
  assert.equal(segs[2].speakerId, "S1");
  assert.equal(segs[2].speakerLabel, "តួអង្គប្រុស ១");
  assert.equal(segs[2].ageGroup, "adult");
});

test("normalizeFlashLiteSpeakerSegments detects senior, child, and teen age groups and refreshes generic labels", () => {
  const segs = normalizeFlashLiteSpeakerSegments([
    { s: 0, e: 2.0, n: "Speaker 1", g: "m", a: "senior", txt: "Slow down." },
    { s: 2.2, e: 4.0, n: "តួអង្គស្រី ១", g: "f", a: "child", txt: "Look mom!" },
    { s: 4.2, e: 6.0, n: "Speaker 3", g: "f", a: "senior", txt: "Come here child." },
    { s: 6.2, e: 8.0, n: "Speaker 4", g: "m", a: "teen", txt: "On my way!" },
  ]);

  assert.equal(segs[0].ageGroup, "senior");
  assert.equal(segs[0].gender, "male");
  assert.equal(segs[0].speakerLabel, "លោកតា ១");

  assert.equal(segs[1].ageGroup, "child");
  assert.equal(segs[1].gender, "female");
  assert.equal(segs[1].speakerLabel, "ក្មេងស្រី ១");

  assert.equal(segs[2].ageGroup, "senior");
  assert.equal(segs[2].gender, "female");
  assert.equal(segs[2].speakerLabel, "លោកយាយ ១");

  assert.equal(segs[3].ageGroup, "teen");
  assert.equal(segs[3].gender, "male");
  assert.equal(segs[3].speakerLabel, "យុវជន ១");
});

